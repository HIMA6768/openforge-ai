import type { CircuitRecord, FailoverTraceEntry } from './types';

const STORAGE_KEY = 'nikashtarka_circuit_breaker_v1';
const DEFAULT_QUOTA_COOLDOWN_MS = 90_000; // 90s for 429s without Retry-After
const DEFAULT_UPSTREAM_COOLDOWN_MS = 180_000; // 3m for 5xx / AbortError / empty content

function safeRead(): Record<string, CircuitRecord> {
  try {
    const raw = sessionStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, CircuitRecord>;
    const now = Date.now();
    const active: Record<string, CircuitRecord> = {};
    for (const [k, rec] of Object.entries(parsed)) {
      if (rec && typeof rec.expiresAt === 'number' && rec.expiresAt > now) {
        active[k] = rec;
      }
    }
    return active;
  } catch {
    return {};
  }
}

function safeWrite(map: Record<string, CircuitRecord>): void {
  try {
    sessionStorage.setItem(STORAGE_KEY, JSON.stringify(map));
  } catch {
    // Ignore storage quota errors in restricted browser contexts
  }
}

/** Parses Groq/OpenRouter reset durations like "7.66s", "2m59.56s", "450ms", or plain seconds. */
export function parseResetDurationMs(raw?: string | null): number | null {
  if (!raw) return null;
  const trimmed = raw.trim().toLowerCase();
  if (!trimmed) return null;

  if (/^\d+(\.\d+)?$/.test(trimmed)) {
    return Math.ceil(parseFloat(trimmed) * 1000);
  }

  let totalMs = 0;
  let matched = false;
  const rx = /(\d+(?:\.\d+)?)(ms|h|m|s)/g;
  let m: RegExpExecArray | null;
  while ((m = rx.exec(trimmed)) !== null) {
    matched = true;
    const val = parseFloat(m[1]);
    const unit = m[2];
    if (unit === 'ms') totalMs += val;
    else if (unit === 's') totalMs += val * 1000;
    else if (unit === 'm') totalMs += val * 60_000;
    else if (unit === 'h') totalMs += val * 3_600_000;
  }

  return matched ? Math.ceil(totalMs) : null;
}

export function tripCircuit(
  model: string,
  provider: string,
  reason: string,
  cooldownMs?: number
): CircuitRecord {
  const cleanModel = model.trim();
  const map = safeRead();
  const now = Date.now();
  const prev = map[cleanModel];
  const isQuota = /429|rate.?limit|tpm|rpm|quota|shared_pool/i.test(reason);
  const baseMs = cooldownMs ?? (isQuota ? DEFAULT_QUOTA_COOLDOWN_MS : DEFAULT_UPSTREAM_COOLDOWN_MS);
  const clampedMs = Math.max(10_000, Math.min(baseMs, 10 * 60_000));

  const record: CircuitRecord = {
    model: cleanModel,
    provider: provider || 'unknown',
    trippedAt: now,
    expiresAt: now + clampedMs,
    reason: reason.slice(0, 180),
    hitCount: (prev?.hitCount ?? 0) + 1,
  };

  map[cleanModel] = record;
  safeWrite(map);
  return record;
}

export function ingestFailoverTrace(
  trace?: FailoverTraceEntry[],
  retryAfterMs?: number | null
): CircuitRecord[] {
  if (!Array.isArray(trace) || trace.length === 0) return [];
  const tripped: CircuitRecord[] = [];
  for (const item of trace) {
    if (!item?.model || !item?.reason) continue;
    const shouldTrip =
      /HTTP 429|HTTP 5\d\d|aborted|Empty completion content|Provider returned error/i.test(
        item.reason
      );
    if (shouldTrip) {
      tripped.push(tripCircuit(item.model, item.provider, item.reason, retryAfterMs ?? undefined));
    }
  }
  return tripped;
}

export function getActiveCircuits(): CircuitRecord[] {
  return Object.values(safeRead());
}

export function getExcludedModels(): string[] {
  return getActiveCircuits().map((c) => c.model);
}

export function getExcludedModelsHeader(): string {
  return getExcludedModels().join(',');
}

export function clearAllCircuits(): void {
  try {
    sessionStorage.removeItem(STORAGE_KEY);
  } catch {
    // no-op
  }
}