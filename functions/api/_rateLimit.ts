export type GovernedAction =
  | 'curriculum'
  | 'arena_generate'
  | 'guardrail_generate'
  | 'arena_monitor'
  | 'digibot_tutor';

export interface QuotaSnapshot {
  tokensLastMinute: number;
  maxTokensPerMinute: number;
  tokensLast15Min: number;
  maxTokensPer15Min: number;
  requestsLastMinute: number;
  maxRequestsPerMinute: number;
  retryAfterSec: number;
}

export interface RateLimitCheckResult {
  allowed: boolean;
  bypassedByok: boolean;
  reason?: string;
  retryAfterSec: number;
  quota: QuotaSnapshot;
}

interface UsageEntry {
  ts: number;
  tokens: number;
  action: GovernedAction;
}

interface ClientBucket {
  entries: UsageEntry[];
  lastHeavyTs: number;
}

const ONE_MINUTE_MS = 60_000;
const FIFTEEN_MINUTES_MS = 15 * 60_000;

const LIMITS = {
  maxTokensPerMinute: 6500,
  maxTokensPer15Min: 24000,
  maxRequestsPerMinute: 3,
  heavyCooldownMs: 10_000,
  // Monitor passes get a slightly higher ceiling so an active self-heal can finish
  monitorBonusTokensPerMin: 2500,
};

const ACTION_ESTIMATED_TOKENS: Record<GovernedAction, number> = {
  curriculum: 1800,
  arena_generate: 2800,
  guardrail_generate: 2800,
  arena_monitor: 2200,
  digibot_tutor: 900,
};

const HEAVY_ACTIONS = new Set<GovernedAction>([
  'curriculum',
  'arena_generate',
  'guardrail_generate',
]);

// Ephemeral per-isolate sliding-window store (stops burst TPM drain at $0)
const ipBuckets = new Map<string, ClientBucket>();

function getClientKey(request: Request): string {
  const cfIp = request.headers.get('CF-Connecting-IP')?.trim();
  if (cfIp) return cfIp;
  const xff = request.headers.get('X-Forwarded-For')?.split(',')[0]?.trim();
  if (xff) return xff;
  return 'local-dev-client';
}

function pruneBucket(bucket: ClientBucket, now: number): void {
  const cutoff = now - FIFTEEN_MINUTES_MS;
  bucket.entries = bucket.entries.filter((e) => e.ts >= cutoff);
}

function pruneStaleBuckets(now: number): void {
  if (ipBuckets.size < 250) return;
  const cutoff = now - FIFTEEN_MINUTES_MS;
  for (const [key, bucket] of ipBuckets.entries()) {
    bucket.entries = bucket.entries.filter((e) => e.ts >= cutoff);
    if (bucket.entries.length === 0 && now - bucket.lastHeavyTs > FIFTEEN_MINUTES_MS) {
      ipBuckets.delete(key);
    }
  }
}

export function getEstimatedTokens(action: GovernedAction): number {
  return ACTION_ESTIMATED_TOKENS[action];
}

export function checkTrustPoolRateLimit(
  request: Request,
  action: GovernedAction,
  isByok: boolean
): RateLimitCheckResult {
  const now = Date.now();
  const estimatedTokens = ACTION_ESTIMATED_TOKENS[action];

  if (isByok) {
    return {
      allowed: true,
      bypassedByok: true,
      retryAfterSec: 0,
      quota: {
        tokensLastMinute: 0,
        maxTokensPerMinute: LIMITS.maxTokensPerMinute,
        tokensLast15Min: 0,
        maxTokensPer15Min: LIMITS.maxTokensPer15Min,
        requestsLastMinute: 0,
        maxRequestsPerMinute: LIMITS.maxRequestsPerMinute,
        retryAfterSec: 0,
      },
    };
  }

  pruneStaleBuckets(now);

  const clientKey = getClientKey(request);
  let bucket = ipBuckets.get(clientKey);
  if (!bucket) {
    bucket = { entries: [], lastHeavyTs: 0 };
    ipBuckets.set(clientKey, bucket);
  }
  pruneBucket(bucket, now);

  const oneMinCutoff = now - ONE_MINUTE_MS;
  const recent1Min = bucket.entries.filter((e) => e.ts >= oneMinCutoff);
  const tokensLastMinute = recent1Min.reduce((sum, e) => sum + e.tokens, 0);
  const tokensLast15Min = bucket.entries.reduce((sum, e) => sum + e.tokens, 0);
  const heavyRequestsLastMinute = recent1Min.filter((e) =>
    HEAVY_ACTIONS.has(e.action)
  ).length;

  const isHeavy = HEAVY_ACTIONS.has(action);
  const isMonitor = action === 'arena_monitor';

  const effectiveMinuteCap = isMonitor
    ? LIMITS.maxTokensPerMinute + LIMITS.monitorBonusTokensPerMin
    : LIMITS.maxTokensPerMinute;

  const baseQuota: QuotaSnapshot = {
    tokensLastMinute,
    maxTokensPerMinute: LIMITS.maxTokensPerMinute,
    tokensLast15Min,
    maxTokensPer15Min: LIMITS.maxTokensPer15Min,
    requestsLastMinute: heavyRequestsLastMinute,
    maxRequestsPerMinute: LIMITS.maxRequestsPerMinute,
    retryAfterSec: 0,
  };

  // 1. Cooldown check for heavy generation bursts
  if (isHeavy && bucket.lastHeavyTs > 0) {
    const elapsed = now - bucket.lastHeavyTs;
    if (elapsed < LIMITS.heavyCooldownMs) {
      const retryAfterSec = Math.max(1, Math.ceil((LIMITS.heavyCooldownMs - elapsed) / 1000));
      return {
        allowed: false,
        bypassedByok: false,
        reason: `Generation cooldown active. Wait ${retryAfterSec}s before starting another AI synthesis.`,
        retryAfterSec,
        quota: { ...baseQuota, retryAfterSec },
      };
    }
  }

  // 2. Heavy requests-per-minute check
  if (isHeavy && heavyRequestsLastMinute >= LIMITS.maxRequestsPerMinute) {
    const oldestHeavy = recent1Min.find((e) => HEAVY_ACTIONS.has(e.action));
    const waitMs = oldestHeavy ? ONE_MINUTE_MS - (now - oldestHeavy.ts) : ONE_MINUTE_MS;
    const retryAfterSec = Math.max(1, Math.ceil(waitMs / 1000));
    return {
      allowed: false,
      bypassedByok: false,
      reason: `Trust Pool burst limit reached (${LIMITS.maxRequestsPerMinute} generations/min). Retry in ${retryAfterSec}s, use Offline mode, or add a free BYOK key.`,
      retryAfterSec,
      quota: { ...baseQuota, retryAfterSec },
    };
  }

  // 3. Sliding 1-minute token budget check
  if (tokensLastMinute + estimatedTokens > effectiveMinuteCap) {
    const oldest = recent1Min[0];
    const waitMs = oldest ? ONE_MINUTE_MS - (now - oldest.ts) : 30_000;
    const retryAfterSec = Math.max(1, Math.ceil(waitMs / 1000));
    return {
      allowed: false,
      bypassedByok: false,
      reason: `1-minute token budget reached (${tokensLastMinute}/${LIMITS.maxTokensPerMinute} tok). Wait ${retryAfterSec}s to avoid provider rate-limit errors.`,
      retryAfterSec,
      quota: { ...baseQuota, retryAfterSec },
    };
  }

  // 4. Sliding 15-minute token budget check
  if (!isMonitor && tokensLast15Min + estimatedTokens > LIMITS.maxTokensPer15Min) {
    const oldest = bucket.entries[0];
    const waitMs = oldest ? FIFTEEN_MINUTES_MS - (now - oldest.ts) : 60_000;
    const retryAfterSec = Math.max(1, Math.ceil(waitMs / 1000));
    return {
      allowed: false,
      bypassedByok: false,
      reason: `15-minute Trust Pool budget reached (${tokensLast15Min}/${LIMITS.maxTokensPer15Min} tok). Wait ${retryAfterSec}s, use Offline mode (0 tokens), or enable BYOK.`,
      retryAfterSec,
      quota: { ...baseQuota, retryAfterSec },
    };
  }

  // Reserve estimated budget up front so parallel tabs cannot race past the cap
  bucket.entries.push({ ts: now, tokens: estimatedTokens, action });
  if (isHeavy) {
    bucket.lastHeavyTs = now;
  }

  return {
    allowed: true,
    bypassedByok: false,
    retryAfterSec: 0,
    quota: {
      ...baseQuota,
      tokensLastMinute: tokensLastMinute + estimatedTokens,
      tokensLast15Min: tokensLast15Min + estimatedTokens,
      requestsLastMinute: isHeavy ? heavyRequestsLastMinute + 1 : heavyRequestsLastMinute,
    },
  };
}

export function buildRateLimitResponse(result: RateLimitCheckResult): Response {
  return new Response(
    JSON.stringify({
      ok: false,
      code: 'RATE_LIMITED',
      error: result.reason || 'Rate limit exceeded. Please wait briefly before retrying.',
      retryAfterSec: result.retryAfterSec,
      quota: result.quota,
    }),
    {
      status: 429,
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'no-store',
        'Retry-After': String(result.retryAfterSec),
      },
    }
  );
}