import type { DiagnosticSurface } from './types';

const COOLDOWN_PREF_KEY = 'nikashtarka_groq_cooldown_enabled_v1';
const WINDOW_LOG_KEY = 'nikashtarka_groq_tpm_window_v1';
const DAILY_LOG_KEY = 'nikashtarka_groq_daily_usage_v1';

export const GROQ_FREE_TPM_LIMIT = 8000;
const WINDOW_MS = 60_000;

export interface GroqModelQuota {
  rpm: number;
  tpm: number;
  rpd: number;
  tpd: number;
}

const DEFAULT_QUOTA: GroqModelQuota = {
  rpm: 30,
  tpm: 8000,
  rpd: 1000,
  tpd: 200_000,
};

const MODEL_QUOTAS: Record<string, GroqModelQuota> = {
  'openai/gpt-oss-120b': { rpm: 30, tpm: 8000, rpd: 1000, tpd: 200_000 },
  'openai/gpt-oss-20b': { rpm: 30, tpm: 8000, rpd: 1000, tpd: 200_000 },
  'qwen/qwen3.8-27b': { rpm: 30, tpm: 8000, rpd: 1000, tpd: 200_000 },
  'meta-llama/llama-3.3-70b-versatile': { rpm: 30, tpm: 12000, rpd: 1000, tpd: 100_000 },
  'meta-llama/llama-3.1-8b-instant': { rpm: 30, tpm: 6000, rpd: 14400, tpd: 500_000 },
};

export function getGroqModelQuota(model: string): GroqModelQuota {
  return MODEL_QUOTAS[model.trim()] ?? DEFAULT_QUOTA;
}

export interface TokenUsageEntry {
  model: string;
  tokens: number;
  timestamp: number;
}

interface DailyUsageRecord {
  utcDay: string; // YYYY-MM-DD (Groq resets RPD/TPD at 00:00 UTC)
  requests: number;
  tokens: number;
  exhausted: boolean;
}

export type LimitingFactor = 'none' | 'tpm' | 'rpm' | 'tpd' | 'rpd';

export interface GroqCooldownSnapshot {
  enabled: boolean;
  model: string;
  usedTokensInWindow: number;
  limitTokensPerMin: number;
  remainingTokens: number;
  usedRequestsInWindow: number;
  limitRequestsPerMin: number;
  usedTokensToday: number;
  limitTokensPerDay: number;
  usedRequestsToday: number;
  limitRequestsPerDay: number;
  limitingFactor: LimitingFactor;
  cooldownRemainingSec: number;
  isCoolingDown: boolean;
  isDailyExhausted: boolean;
}

export interface DiagnosticsPacingState {
  active: boolean;
  surface: DiagnosticSurface;
  message: string;
  remainingSec: number;
  attempt: number;
  maxAttempts: number;
}

let currentPacingState: DiagnosticsPacingState | null = null;

function getUtcDayKey(): string {
  return new Date().toISOString().slice(0, 10);
}

export function getMsUntilUtcMidnight(): number {
  const now = new Date();
  const nextMidnight = Date.UTC(
    now.getUTCFullYear(),
    now.getUTCMonth(),
    now.getUTCDate() + 1,
    0,
    0,
    5
  );
  return Math.max(60_000, nextMidnight - now.getTime());
}

export function getDiagnosticsPacingState(): DiagnosticsPacingState | null {
  return currentPacingState;
}

export function emitDiagnosticsPacing(state: DiagnosticsPacingState | null): void {
  currentPacingState = state;
  try {
    window.dispatchEvent(new CustomEvent('nikash-diagnostics-pacing', { detail: state }));
  } catch {
    // ignore outside browser
  }
}

export function isGroqCooldownEnabled(): boolean {
  try {
    const raw = localStorage.getItem(COOLDOWN_PREF_KEY);
    return raw === null ? true : raw === 'true';
  } catch {
    return true;
  }
}

export function setGroqCooldownEnabled(enabled: boolean): void {
  try {
    localStorage.setItem(COOLDOWN_PREF_KEY, String(enabled));
    window.dispatchEvent(new CustomEvent('nikash-groq-cooldown-update'));
  } catch {
    // ignore storage errors
  }
}

function readWindowLog(): TokenUsageEntry[] {
  try {
    const raw = localStorage.getItem(WINDOW_LOG_KEY);
    if (!raw) return [];
    const now = Date.now();
    const parsed = JSON.parse(raw) as TokenUsageEntry[];
    return parsed.filter((e) => e && now - e.timestamp < WINDOW_MS);
  } catch {
    return [];
  }
}

function writeWindowLog(entries: TokenUsageEntry[]): void {
  try {
    localStorage.setItem(WINDOW_LOG_KEY, JSON.stringify(entries));
    window.dispatchEvent(new CustomEvent('nikash-groq-cooldown-update'));
  } catch {
    // ignore storage errors
  }
}

function readDailyMap(): Record<string, DailyUsageRecord> {
  const today = getUtcDayKey();
  try {
    const raw = localStorage.getItem(DAILY_LOG_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, DailyUsageRecord>;
    const active: Record<string, DailyUsageRecord> = {};
    for (const [model, rec] of Object.entries(parsed)) {
      if (rec && rec.utcDay === today) {
        active[model] = rec;
      }
    }
    return active;
  } catch {
    return {};
  }
}

function writeDailyMap(map: Record<string, DailyUsageRecord>): void {
  try {
    localStorage.setItem(DAILY_LOG_KEY, JSON.stringify(map));
    window.dispatchEvent(new CustomEvent('nikash-groq-cooldown-update'));
  } catch {
    // ignore storage errors
  }
}

export function recordGroqTokenUsage(model: string, estimatedTokens: number): void {
  const cleanModel = model.trim() || 'openai/gpt-oss-120b';
  const tokens = Math.max(200, Math.round(estimatedTokens));

  // 1. Update 60s sliding window (RPM + TPM)
  const log = readWindowLog();
  log.push({ model: cleanModel, tokens, timestamp: Date.now() });
  writeWindowLog(log);

  // 2. Update UTC daily ledger (RPD + TPD)
  const today = getUtcDayKey();
  const dailyMap = readDailyMap();
  const prev = dailyMap[cleanModel] ?? {
    utcDay: today,
    requests: 0,
    tokens: 0,
    exhausted: false,
  };
  dailyMap[cleanModel] = {
    utcDay: today,
    requests: prev.requests + 1,
    tokens: prev.tokens + tokens,
    exhausted: prev.exhausted,
  };
  writeDailyMap(dailyMap);
}

/** Syncs local daily RPD counter with Groq's live x-ratelimit-*-requests headers when present. */
export function syncGroqRateLimitHeaders(model: string, headers: Headers): void {
  const cleanModel = model.trim() || 'openai/gpt-oss-120b';
  const limitReq = Number(headers.get('x-ratelimit-limit-requests'));
  const remReq = Number(headers.get('x-ratelimit-remaining-requests'));

  if (Number.isFinite(limitReq) && limitReq > 0 && Number.isFinite(remReq) && remReq >= 0) {
    const today = getUtcDayKey();
    const dailyMap = readDailyMap();
    const prev = dailyMap[cleanModel] ?? {
      utcDay: today,
      requests: 0,
      tokens: 0,
      exhausted: false,
    };
    dailyMap[cleanModel] = {
      ...prev,
      requests: Math.max(prev.requests, limitReq - remReq),
      exhausted: prev.exhausted || remReq === 0,
    };
    writeDailyMap(dailyMap);
  }
}

/** Extracts Groq's embedded "Please try again in 14.23s" or "1m12s" hint from 429/502 error strings. */
export function parseGroqRetryDelayMs(errorText?: string | null): number | null {
  if (!errorText) return null;
  const match = errorText.match(/try again in\s+((?:\d+(?:\.\d+)?(?:ms|h|m|s))+)/i);
  if (!match) return null;
  const raw = match[1].toLowerCase();
  let totalMs = 0;
  const rx = /(\d+(?:\.\d+)?)(ms|h|m|s)/g;
  let m: RegExpExecArray | null;
  while ((m = rx.exec(raw)) !== null) {
    const val = parseFloat(m[1]);
    if (m[2] === 'ms') totalMs += val;
    else if (m[2] === 's') totalMs += val * 1000;
    else if (m[2] === 'm') totalMs += val * 60_000;
    else if (m[2] === 'h') totalMs += val * 3_600_000;
  }
  return totalMs > 0 ? Math.ceil(totalMs) + 1500 : null;
}

/** Returns true if a 429 error indicates daily RPD/TPD exhaustion rather than a 60s RPM/TPM burst. */
export function isDailyRateLimitError(
  errorText?: string | null,
  retryAfterMs?: number | null
): boolean {
  if (retryAfterMs && retryAfterMs > 120_000) return true;
  if (!errorText) return false;
  return /tokens per day|requests per day|\bTPD\b|\bRPD\b|daily.*limit/i.test(errorText);
}

/** Marks a Groq model as saturated in the 60s sliding window when a minute-level 429 occurs. */
export function markGroqWindowSaturated(model: string): void {
  const cleanModel = model.trim() || 'openai/gpt-oss-120b';
  const quota = getGroqModelQuota(cleanModel);
  const snap = getGroqCooldownSnapshot(cleanModel);
  if (snap.usedTokensInWindow < quota.tpm) {
    const log = readWindowLog();
    log.push({
      model: cleanModel,
      tokens: quota.tpm - snap.usedTokensInWindow,
      timestamp: Date.now(),
    });
    writeWindowLog(log);
  }
}

/** Marks a Groq model as exhausted for the rest of the UTC day (RPD/TPD reached). */
export function markGroqDailyExhausted(model: string): void {
  const cleanModel = model.trim() || 'openai/gpt-oss-120b';
  const quota = getGroqModelQuota(cleanModel);
  const today = getUtcDayKey();
  const dailyMap = readDailyMap();
  const prev = dailyMap[cleanModel] ?? {
    utcDay: today,
    requests: 0,
    tokens: 0,
    exhausted: true,
  };
  dailyMap[cleanModel] = {
    utcDay: today,
    requests: Math.max(prev.requests, quota.rpd),
    tokens: Math.max(prev.tokens, quota.tpd),
    exhausted: true,
  };
  writeDailyMap(dailyMap);
}

export function getGroqCooldownSnapshot(model = 'openai/gpt-oss-120b'): GroqCooldownSnapshot {
  const cleanModel = model.trim() || 'openai/gpt-oss-120b';
  const quota = getGroqModelQuota(cleanModel);
  const enabled = isGroqCooldownEnabled();
  const now = Date.now();

  const log = readWindowLog().filter((e) => e.model === cleanModel);
  const usedTokensInWindow = log.reduce((sum, e) => sum + e.tokens, 0);
  const usedRequestsInWindow = log.length;
  const remainingTokens = Math.max(0, quota.tpm - usedTokensInWindow);

  const daily = readDailyMap()[cleanModel];
  const usedTokensToday = daily?.tokens ?? 0;
  const usedRequestsToday = daily?.requests ?? 0;

  const tpdHit = Boolean(daily?.exhausted) || usedTokensToday >= quota.tpd;
  const rpdHit = Boolean(daily?.exhausted) || usedRequestsToday >= quota.rpd;
  const isDailyExhausted = tpdHit || rpdHit;

  // Reserve ~28% headroom on TPM and 2 slots on RPM so completions don't trip 429
  const safeTpmThreshold = Math.floor(quota.tpm * 0.72);
  const safeRpmThreshold = Math.max(1, quota.rpm - 2);
  const tpmTight = usedTokensInWindow >= safeTpmThreshold;
  const rpmTight = usedRequestsInWindow >= safeRpmThreshold;

  let limitingFactor: LimitingFactor = 'none';
  if (tpdHit) limitingFactor = 'tpd';
  else if (rpdHit) limitingFactor = 'rpd';
  else if (tpmTight) limitingFactor = 'tpm';
  else if (rpmTight) limitingFactor = 'rpm';

  let cooldownRemainingSec = 0;
  if (enabled && !isDailyExhausted && (tpmTight || rpmTight) && log.length > 0) {
    const oldest = log[0].timestamp;
    const msLeft = Math.max(0, oldest + WINDOW_MS - now);
    cooldownRemainingSec = Math.ceil(msLeft / 1000);
  }

  return {
    enabled,
    model: cleanModel,
    usedTokensInWindow,
    limitTokensPerMin: quota.tpm,
    remainingTokens,
    usedRequestsInWindow,
    limitRequestsPerMin: quota.rpm,
    usedTokensToday,
    limitTokensPerDay: quota.tpd,
    usedRequestsToday,
    limitRequestsPerDay: quota.rpd,
    limitingFactor,
    cooldownRemainingSec,
    isCoolingDown: cooldownRemainingSec > 0,
    isDailyExhausted,
  };
}

/** Sleeps while emitting 1-second UI countdown ticks so the user knows diagnostics is pacing Groq. */
export async function sleepWithDiagnosticsPacing(
  waitMs: number,
  surface: DiagnosticSurface,
  reason: string,
  attempt: number,
  maxAttempts: number
): Promise<void> {
  const clampedMs = Math.max(2000, Math.min(waitMs, 65_000));
  const targetTime = Date.now() + clampedMs;

  while (true) {
    const remainingMs = targetTime - Date.now();
    if (remainingMs <= 0) break;
    const remainingSec = Math.ceil(remainingMs / 1000);
    emitDiagnosticsPacing({
      active: true,
      surface,
      message: reason,
      remainingSec,
      attempt,
      maxAttempts,
    });
    await new Promise((resolve) => window.setTimeout(resolve, Math.min(1000, remainingMs)));
  }

  emitDiagnosticsPacing(null);
}