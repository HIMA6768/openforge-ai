import type { DiagnosticSurface } from './types';

const COOLDOWN_PREF_KEY = 'nikashtarka_groq_cooldown_enabled_v1';
const WINDOW_LOG_KEY = 'nikashtarka_groq_tpm_window_v1';

export const GROQ_FREE_TPM_LIMIT = 8000;
const WINDOW_MS = 60_000;
const SAFE_TPM_THRESHOLD = 5800; // Reserve headroom so completions don't trip 8K TPM

export interface TokenUsageEntry {
  model: string;
  tokens: number;
  timestamp: number;
}

export interface GroqCooldownSnapshot {
  enabled: boolean;
  model: string;
  usedTokensInWindow: number;
  limitTokensPerMin: number;
  remainingTokens: number;
  cooldownRemainingSec: number;
  isCoolingDown: boolean;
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

export function recordGroqTokenUsage(model: string, estimatedTokens: number): void {
  const cleanModel = model.trim() || 'openai/gpt-oss-120b';
  const log = readWindowLog();
  log.push({
    model: cleanModel,
    tokens: Math.max(200, Math.round(estimatedTokens)),
    timestamp: Date.now(),
  });
  writeWindowLog(log);
}

/** Extracts Groq's embedded "Please try again in 14.23s" or "1m12s" hint from 429/502 error strings. */
export function parseGroqRetryDelayMs(errorText?: string | null): number | null {
  if (!errorText) return null;
  const match = errorText.match(/try again in\s+((?:\d+(?:\.\d+)?(?:ms|m|s))+)/i);
  if (!match) return null;
  const raw = match[1].toLowerCase();
  let totalMs = 0;
  const rx = /(\d+(?:\.\d+)?)(ms|m|s)/g;
  let m: RegExpExecArray | null;
  while ((m = rx.exec(raw)) !== null) {
    const val = parseFloat(m[1]);
    if (m[2] === 'ms') totalMs += val;
    else if (m[2] === 's') totalMs += val * 1000;
    else if (m[2] === 'm') totalMs += val * 60_000;
  }
  return totalMs > 0 ? Math.ceil(totalMs) + 1500 : null;
}

/** Marks a Groq model as saturated in the sliding window when a real 429 occurs. */
export function markGroqWindowSaturated(model: string): void {
  const cleanModel = model.trim() || 'openai/gpt-oss-120b';
  const snap = getGroqCooldownSnapshot(cleanModel);
  if (snap.usedTokensInWindow < GROQ_FREE_TPM_LIMIT) {
    recordGroqTokenUsage(cleanModel, GROQ_FREE_TPM_LIMIT - snap.usedTokensInWindow);
  }
}

export function getGroqCooldownSnapshot(model = 'openai/gpt-oss-120b'): GroqCooldownSnapshot {
  const cleanModel = model.trim() || 'openai/gpt-oss-120b';
  const enabled = isGroqCooldownEnabled();
  const now = Date.now();
  const log = readWindowLog().filter((e) => e.model === cleanModel);

  const usedTokensInWindow = log.reduce((sum, e) => sum + e.tokens, 0);
  const remainingTokens = Math.max(0, GROQ_FREE_TPM_LIMIT - usedTokensInWindow);

  let cooldownRemainingSec = 0;
  if (enabled && usedTokensInWindow >= SAFE_TPM_THRESHOLD && log.length > 0) {
    const oldest = log[0].timestamp;
    const msLeft = Math.max(0, oldest + WINDOW_MS - now);
    cooldownRemainingSec = Math.ceil(msLeft / 1000);
  }

  return {
    enabled,
    model: cleanModel,
    usedTokensInWindow,
    limitTokensPerMin: GROQ_FREE_TPM_LIMIT,
    remainingTokens,
    cooldownRemainingSec,
    isCoolingDown: cooldownRemainingSec > 0,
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