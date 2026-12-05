import {
  clearAllCircuits,
  getExcludedModelsHeader,
  ingestFailoverTrace,
  parseResetDurationMs,
  tripCircuit,
} from './circuitBreaker';
import {
  emitDiagnosticsPacing,
  getGroqCooldownSnapshot,
  isGroqCooldownEnabled,
  markGroqWindowSaturated,
  parseGroqRetryDelayMs,
  recordGroqTokenUsage,
  sleepWithDiagnosticsPacing,
} from './groqCooldown';
import type { DiagnosticSurface, FailoverTraceEntry, NetworkTraceEntry } from './types';

const MAX_RING_SIZE = 15;
const MAX_COOLDOWN_CYCLES = 3;
const ringBuffer: NetworkTraceEntry[] = [];

function pushTrace(entry: NetworkTraceEntry): void {
  ringBuffer.push(entry);
  if (ringBuffer.length > MAX_RING_SIZE) {
    ringBuffer.shift();
  }
}

export function getRecentTraces(surface?: DiagnosticSurface): NetworkTraceEntry[] {
  if (!surface) return [...ringBuffer];
  return ringBuffer.filter((t) => t.surface === surface);
}

export function getLastTrace(surface?: DiagnosticSurface): NetworkTraceEntry | undefined {
  const list = getRecentTraces(surface);
  return list.length > 0 ? list[list.length - 1] : undefined;
}

export function clearTraces(): void {
  ringBuffer.length = 0;
}

function sanitizeJsonPreview(text: string): string {
  return text
    .replace(/("apiKey"\s*:\s*)"[^"]*"/gi, '$1"[REDACTED]"')
    .replace(/(gsk_|sk-or-v1-|sk-)[A-Za-z0-9_-]{8,}/g, '[REDACTED_KEY]')
    .slice(0, 1200);
}

function isGroqRateLimitFailure(
  status: number,
  errorSummary?: string,
  failoverTrace?: FailoverTraceEntry[]
): boolean {
  if (status === 429) return true;
  const combined = [
    errorSummary || '',
    ...(failoverTrace || []).map((t) => t.reason || ''),
  ].join(' ');
  return /HTTP 429|rate.?limit|tokens per minute|TPM|try again in/i.test(combined);
}

export interface TracedFetchOptions extends RequestInit {
  surface: DiagnosticSurface;
  reasoningOverride?: 'minimal' | 'none';
  skipCircuitExclude?: boolean;
}

/**
 * Drop-in fetch wrapper for Nikash Tarka /api/* routes.
 * Proactively paces Groq 8K TPM cooldowns and retries across simultaneous cooldown windows
 * so users receive valid output (with a transparent delay) instead of premature fallback banners.
 */
export async function tracedFetch(
  input: string,
  options: TracedFetchOptions
): Promise<Response> {
  const { surface, reasoningOverride, skipCircuitExclude, headers: rawHeaders, ...rest } = options;

  const baseHeaders = new Headers(rawHeaders || {});
  const isGroqByok = baseHeaders.get('X-OpenForge-BYOK-Provider')?.toLowerCase() === 'groq';
  const requestedModel = baseHeaders.get('X-OpenForge-BYOK-Model')?.trim() || 'openai/gpt-oss-120b';
  const pacingEnabled = isGroqByok && isGroqCooldownEnabled();
  const maxCycles = pacingEnabled ? MAX_COOLDOWN_CYCLES : 1;

  for (let cycle = 1; cycle <= maxCycles; cycle += 1) {
    // 1. Proactive pre-flight pacing if the active Groq model is already in cooldown
    if (pacingEnabled) {
      const snap = getGroqCooldownSnapshot(requestedModel);
      if (snap.isCoolingDown && snap.cooldownRemainingSec > 0) {
        await sleepWithDiagnosticsPacing(
          (snap.cooldownRemainingSec + 1) * 1000,
          surface,
          `Groq 8K TPM window cooling down (${snap.usedTokensInWindow}/${snap.limitTokensPerMin} tok) — resuming automatically`,
          cycle,
          maxCycles
        );
      }
    }

    const headers = new Headers(rawHeaders || {});
    if (!skipCircuitExclude) {
      const excluded = getExcludedModelsHeader();
      if (excluded) {
        headers.set('X-OpenForge-Exclude-Models', excluded);
      }
    }
    if (reasoningOverride) {
      headers.set('X-OpenForge-Reasoning-Override', reasoningOverride);
    }

    const startedAt = performance.now();
    const id = `tr_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;

    try {
      const response = await fetch(input, { ...rest, headers });
      const latencyMs = Math.round(performance.now() - startedAt);

      const retryAfterRaw = response.headers.get('retry-after');
      const resetTokensRaw = response.headers.get('x-ratelimit-reset-tokens') || undefined;
      const retryAfterMs = parseResetDurationMs(retryAfterRaw);

      let parsedBody: Record<string, unknown> | null = null;
      let rawText = '';

      try {
        rawText = await response.clone().text();
        if (rawText.trim().startsWith('{')) {
          parsedBody = JSON.parse(rawText) as Record<string, unknown>;
        }
      } catch {
        // Non-JSON response
      }

      const failoverTrace = Array.isArray(parsedBody?.failoverTrace)
        ? (parsedBody.failoverTrace as FailoverTraceEntry[])
        : undefined;

      const provider = typeof parsedBody?.provider === 'string' ? parsedBody.provider : undefined;
      const model = typeof parsedBody?.model === 'string' ? parsedBody.model : undefined;
      const errorSummary =
        typeof parsedBody?.error === 'string'
          ? parsedBody.error
          : !response.ok
            ? `HTTP ${response.status} ${response.statusText}`
            : undefined;

      if (isGroqByok) {
        const estTokens = surface === 'digibot' ? 1400 : 2800;
        recordGroqTokenUsage(model || requestedModel, estTokens);
      }

      const rateLimited = isGroqRateLimitFailure(response.status, errorSummary, failoverTrace);

      // 2. Cross-cooldown autonomous recovery: wait out Groq's reset window and retry
      if (pacingEnabled && rateLimited && cycle < maxCycles) {
        markGroqWindowSaturated(model || requestedModel);

        const parsedHintMs =
          retryAfterMs ??
          parseResetDurationMs(resetTokensRaw) ??
          parseGroqRetryDelayMs(errorSummary) ??
          parseGroqRetryDelayMs(failoverTrace?.map((t) => t.reason).join(' ')) ??
          (cycle === 1 ? 18_000 : 32_000);

        pushTrace({
          id,
          timestamp: Date.now(),
          surface,
          endpoint: input,
          method: (rest.method || 'GET').toUpperCase(),
          status: response.status,
          ok: false,
          latencyMs,
          provider,
          model,
          retryAfterSec: Math.ceil(parsedHintMs / 1000),
          rateLimitResetTokens: resetTokensRaw,
          failoverTrace,
          errorSummary: `Auto-pacing across Groq cooldown (cycle ${cycle}/${maxCycles}): ${errorSummary || '429'}`,
        });

        await sleepWithDiagnosticsPacing(
          parsedHintMs,
          surface,
          `Groq rate-limited across pool — Diagnostics waiting for reset & retrying automatically`,
          cycle,
          maxCycles
        );

        // Clear tripped circuits after waiting out the cooldown so fresh models can run
        clearAllCircuits();
        continue;
      }

      // Feed non-recovered upstream failures into circuit breaker
      if (failoverTrace && failoverTrace.length > 0) {
        ingestFailoverTrace(failoverTrace, retryAfterMs);
      } else if ((response.status === 429 || response.status >= 500) && model) {
        tripCircuit(
          model,
          provider || 'upstream',
          errorSummary || `HTTP ${response.status}`,
          retryAfterMs ?? undefined
        );
      }

      pushTrace({
        id,
        timestamp: Date.now(),
        surface,
        endpoint: input,
        method: (rest.method || 'GET').toUpperCase(),
        status: response.status,
        ok: response.ok && parsedBody?.ok !== false,
        latencyMs,
        provider,
        model,
        retryAfterSec: retryAfterMs ? Math.ceil(retryAfterMs / 1000) : undefined,
        rateLimitResetTokens: resetTokensRaw,
        failoverTrace,
        errorSummary: errorSummary?.slice(0, 400),
        responsePreview: rawText ? sanitizeJsonPreview(rawText) : undefined,
      });

      emitDiagnosticsPacing(null);
      return response;
    } catch (err) {
      const latencyMs = Math.round(performance.now() - startedAt);
      const msg = err instanceof Error ? err.message : 'Network fetch failed';
      pushTrace({
        id,
        timestamp: Date.now(),
        surface,
        endpoint: input,
        method: (rest.method || 'GET').toUpperCase(),
        status: 0,
        ok: false,
        latencyMs,
        errorSummary: msg.slice(0, 400),
      });
      emitDiagnosticsPacing(null);
      throw err;
    }
  }

  emitDiagnosticsPacing(null);
  throw new Error('Diagnostics exhausted all Groq cooldown pacing cycles.');
}