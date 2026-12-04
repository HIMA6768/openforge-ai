export type BudgetAction =
  | 'curriculum'
  | 'arena_generate'
  | 'guardrail_generate'
  | 'arena_monitor'
  | 'digibot_tutor';

interface LedgerEntry {
  ts: number;
  tokens: number;
  action: BudgetAction;
  byok: boolean;
}

interface StoredBudgetState {
  entries: LedgerEntry[];
  lastHeavyTs: number;
  serverBlockedUntilTs: number;
}

export interface TokenBudgetSnapshot {
  tokensLastMinute: number;
  maxTokensPerMinute: number;
  tokensLast15Min: number;
  maxTokensPer15Min: number;
  tokensToday: number;
  maxTokensPerDay: number;
  requestsLastMinute: number;
  maxRequestsPerMinute: number;
  cooldownRemainingSec: number;
  isThrottled: boolean;
  throttleReason: string | null;
}

export interface ClientBudgetCheck {
  allowed: boolean;
  retryAfterSec: number;
  reason?: string;
  snapshot: TokenBudgetSnapshot;
}

const STORAGE_KEY = 'openforge_token_budget_v1';

const ONE_MIN_MS = 60_000;
const FIFTEEN_MIN_MS = 15 * 60_000;
const ONE_DAY_MS = 24 * 60 * 60_000;

export const CLIENT_TOKEN_LIMITS = {
  maxTokensPerMinute: 6500,
  maxTokensPer15Min: 24000,
  maxTokensPerDay: 80000,
  maxRequestsPerMinute: 3,
  heavyCooldownMs: 10_000,
};

export const ACTION_TOKEN_COST: Record<BudgetAction, number> = {
  curriculum: 1800,
  arena_generate: 2800,
  guardrail_generate: 2800,
  arena_monitor: 2200,
  digibot_tutor: 900,
};

const HEAVY_ACTIONS = new Set<BudgetAction>([
  'curriculum',
  'arena_generate',
  'guardrail_generate',
]);

function loadState(): StoredBudgetState {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      return { entries: [], lastHeavyTs: 0, serverBlockedUntilTs: 0 };
    }
    const parsed = JSON.parse(raw) as Partial<StoredBudgetState>;
    const now = Date.now();
    const entries = Array.isArray(parsed.entries)
      ? parsed.entries.filter(
          (e): e is LedgerEntry =>
            Boolean(e) &&
            typeof e.ts === 'number' &&
            typeof e.tokens === 'number' &&
            now - e.ts <= ONE_DAY_MS
        )
      : [];
    return {
      entries,
      lastHeavyTs: typeof parsed.lastHeavyTs === 'number' ? parsed.lastHeavyTs : 0,
      serverBlockedUntilTs:
        typeof parsed.serverBlockedUntilTs === 'number' ? parsed.serverBlockedUntilTs : 0,
    };
  } catch {
    return { entries: [], lastHeavyTs: 0, serverBlockedUntilTs: 0 };
  }
}

function saveState(state: StoredBudgetState): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage quota errors
  }
}

export function getTokenBudgetSnapshot(isByok = false): TokenBudgetSnapshot {
  const now = Date.now();
  const state = loadState();
  const trustEntries = state.entries.filter((e) => !e.byok);

  const recent1Min = trustEntries.filter((e) => now - e.ts <= ONE_MIN_MS);
  const recent15Min = trustEntries.filter((e) => now - e.ts <= FIFTEEN_MIN_MS);

  const tokensLastMinute = recent1Min.reduce((sum, e) => sum + e.tokens, 0);
  const tokensLast15Min = recent15Min.reduce((sum, e) => sum + e.tokens, 0);
  const tokensToday = trustEntries.reduce((sum, e) => sum + e.tokens, 0);
  const requestsLastMinute = recent1Min.filter((e) => HEAVY_ACTIONS.has(e.action)).length;

  let cooldownMs = 0;
  let throttleReason: string | null = null;

  if (!isByok) {
    if (state.serverBlockedUntilTs > now) {
      cooldownMs = Math.max(cooldownMs, state.serverBlockedUntilTs - now);
      throttleReason = 'Edge rate-limit cooldown active.';
    }

    if (state.lastHeavyTs > 0 && now - state.lastHeavyTs < CLIENT_TOKEN_LIMITS.heavyCooldownMs) {
      const remain = CLIENT_TOKEN_LIMITS.heavyCooldownMs - (now - state.lastHeavyTs);
      if (remain > cooldownMs) {
        cooldownMs = remain;
        throttleReason = 'Short cooldown between AI generations to protect Trust Pool TPM.';
      }
    }

    if (requestsLastMinute >= CLIENT_TOKEN_LIMITS.maxRequestsPerMinute) {
      const oldestHeavy = recent1Min.find((e) => HEAVY_ACTIONS.has(e.action));
      const remain = oldestHeavy ? ONE_MIN_MS - (now - oldestHeavy.ts) : ONE_MIN_MS;
      if (remain > cooldownMs) {
        cooldownMs = remain;
        throttleReason = `Burst cap (${CLIENT_TOKEN_LIMITS.maxRequestsPerMinute}/min) reached.`;
      }
    }

    if (tokensLastMinute >= CLIENT_TOKEN_LIMITS.maxTokensPerMinute) {
      const oldest = recent1Min[0];
      const remain = oldest ? ONE_MIN_MS - (now - oldest.ts) : 30_000;
      if (remain > cooldownMs) {
        cooldownMs = remain;
        throttleReason = '1-minute token budget full — waiting for window reset.';
      }
    }

    if (tokensLast15Min >= CLIENT_TOKEN_LIMITS.maxTokensPer15Min) {
      const oldest = recent15Min[0];
      const remain = oldest ? FIFTEEN_MIN_MS - (now - oldest.ts) : 60_000;
      if (remain > cooldownMs) {
        cooldownMs = remain;
        throttleReason = '15-minute Trust Pool budget reached — use Offline mode or BYOK.';
      }
    }

    if (tokensToday >= CLIENT_TOKEN_LIMITS.maxTokensPerDay) {
      cooldownMs = Math.max(cooldownMs, 60_000);
      throttleReason = 'Daily Trust Pool cap reached — use Offline mode or your free BYOK key.';
    }
  }

  const cooldownRemainingSec = Math.max(0, Math.ceil(cooldownMs / 1000));

  return {
    tokensLastMinute,
    maxTokensPerMinute: CLIENT_TOKEN_LIMITS.maxTokensPerMinute,
    tokensLast15Min,
    maxTokensPer15Min: CLIENT_TOKEN_LIMITS.maxTokensPer15Min,
    tokensToday,
    maxTokensPerDay: CLIENT_TOKEN_LIMITS.maxTokensPerDay,
    requestsLastMinute,
    maxRequestsPerMinute: CLIENT_TOKEN_LIMITS.maxRequestsPerMinute,
    cooldownRemainingSec,
    isThrottled: !isByok && cooldownRemainingSec > 0,
    throttleReason,
  };
}

export function checkClientBudget(
  action: BudgetAction,
  isByok: boolean
): ClientBudgetCheck {
  const snapshot = getTokenBudgetSnapshot(isByok);
  if (isByok) {
    return { allowed: true, retryAfterSec: 0, snapshot };
  }

  const cost = ACTION_TOKEN_COST[action];
  const isHeavy = HEAVY_ACTIONS.has(action);

  if (snapshot.cooldownRemainingSec > 0 && isHeavy) {
    return {
      allowed: false,
      retryAfterSec: snapshot.cooldownRemainingSec,
      reason:
        snapshot.throttleReason ||
        `Wait ${snapshot.cooldownRemainingSec}s before generating again.`,
      snapshot,
    };
  }

  if (
    action !== 'arena_monitor' &&
    snapshot.tokensLastMinute + cost > CLIENT_TOKEN_LIMITS.maxTokensPerMinute
  ) {
    const retryAfterSec = Math.max(snapshot.cooldownRemainingSec, 15);
    return {
      allowed: false,
      retryAfterSec,
      reason: `1-minute token budget (${snapshot.tokensLastMinute}/${CLIENT_TOKEN_LIMITS.maxTokensPerMinute} tok) would be exceeded. Retry in ${retryAfterSec}s or use Offline mode.`,
      snapshot,
    };
  }

  if (
    action !== 'arena_monitor' &&
    snapshot.tokensLast15Min + cost > CLIENT_TOKEN_LIMITS.maxTokensPer15Min
  ) {
    const retryAfterSec = Math.max(snapshot.cooldownRemainingSec, 60);
    return {
      allowed: false,
      retryAfterSec,
      reason: `15-minute Trust Pool budget (${snapshot.tokensLast15Min}/${CLIENT_TOKEN_LIMITS.maxTokensPer15Min} tok) reached. Use Offline mode (0 tokens) or enable BYOK.`,
      snapshot,
    };
  }

  if (snapshot.tokensToday + cost > CLIENT_TOKEN_LIMITS.maxTokensPerDay) {
    return {
      allowed: false,
      retryAfterSec: 60,
      reason: `Daily Trust Pool token cap (${CLIENT_TOKEN_LIMITS.maxTokensPerDay.toLocaleString()} tok) reached. Use Offline mode or add a free BYOK key.`,
      snapshot,
    };
  }

  return { allowed: true, retryAfterSec: 0, snapshot };
}

export function recordClientTokenUsage(
  action: BudgetAction,
  isByok: boolean,
  overrideTokens?: number
): TokenBudgetSnapshot {
  const now = Date.now();
  const state = loadState();
  const tokens = overrideTokens ?? ACTION_TOKEN_COST[action];

  state.entries.push({ ts: now, tokens, action, byok: isByok });
  if (!isByok && HEAVY_ACTIONS.has(action)) {
    state.lastHeavyTs = now;
  }
  saveState(state);
  return getTokenBudgetSnapshot(isByok);
}

export function applyServerRetryAfter(retryAfterSec: number, isByok = false): TokenBudgetSnapshot {
  if (isByok || retryAfterSec <= 0) return getTokenBudgetSnapshot(isByok);
  const state = loadState();
  state.serverBlockedUntilTs = Math.max(
    state.serverBlockedUntilTs,
    Date.now() + retryAfterSec * 1000
  );
  saveState(state);
  return getTokenBudgetSnapshot(isByok);
}

export function resetClientTokenBudget(): TokenBudgetSnapshot {
  saveState({ entries: [], lastHeavyTs: 0, serverBlockedUntilTs: 0 });
  return getTokenBudgetSnapshot(false);
}