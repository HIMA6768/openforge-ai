import { getActiveCircuits, getExcludedModels } from './circuitBreaker';
import { getLastTrace, getRecentTraces } from './networkTap';
import type {
  CanaryPromptRule,
  DiagnosticBundle,
  DiagnosticSurface,
  DigibotNormalizedPayload,
  FailureClass,
  HealDecision,
} from './types';

const CANARY_RULES_KEY = 'nikashtarka_canary_rules_v1';
const LAST_BUNDLE_KEY = 'nikashtarka_last_diagnostic_bundle_v1';

// ---------------------------------------------------------------------------
// 1. Deterministic Tier-1 Sanitizers (Zero LLM Calls, <5ms)
// ---------------------------------------------------------------------------

export function stripPythonCodeFences(raw: string): string {
  const normalized = raw.replace(/\r\n/g, '\n').trim();
  const fenced = normalized.match(/^(?:[^\n]*\n)?```(?:python|py)?\s*\n([\s\S]*?)\n?```$/i);
  if (fenced) return fenced[1].trim();

  const lines = normalized.split('\n');
  if (
    lines.length >= 2 &&
    /^```(?:python|py)?\s*$/i.test(lines[1].trim()) &&
    !/^\s*(?:import|from|def|class|#|@)/.test(lines[0])
  ) {
    lines.splice(0, 2);
  } else if (lines.length >= 1 && /^```(?:python|py)?\s*$/i.test(lines[0].trim())) {
    lines.shift();
  }
  if (lines.length >= 1 && /^```\s*$/.test(lines[lines.length - 1].trim())) {
    lines.pop();
  }
  return lines.join('\n').trim();
}

export function normalizeTopLevelPyTests(raw: string): string {
  const clean = stripPythonCodeFences(raw);
  if (/^def\s+test_[a-zA-Z0-9_]*\s*\(\s*\)\s*(?:->\s*None)?\s*:/m.test(clean)) {
    return clean;
  }

  const lines = clean.split('\n');
  const out: string[] = [];
  let inClass = false;

  for (const line of lines) {
    if (/^\s*(?:import|from)\s+unittest\b/.test(line)) continue;
    if (/^class\s+Test\w*\s*\([^)]*\)\s*:/.test(line)) {
      inClass = true;
      continue;
    }
    if (/^if\s+__name__\s*==\s*['"]__main__['"]\s*:/.test(line)) break;

    let next = inClass ? line.replace(/^ {1,4}/, '') : line;
    next = next.replace(/^def\s+(test_[a-zA-Z0-9_]*)\s*\(\s*self\s*\)\s*:/, 'def $1():');
    next = next.replace(/self\.assertEqual\((.+),\s*(.+)\)/, 'assert ($1) == ($2)');
    next = next.replace(/self\.assertTrue\((.+)\)/, 'assert bool($1)');
    next = next.replace(/self\.assertFalse\((.+)\)/, 'assert not bool($1)');
    out.push(next);
  }

  return out.join('\n').trim();
}

export function repairArenaFilesLocally(
  files: Record<string, string>,
  hints?: string[]
): { changed: boolean; files: Record<string, string>; hints: string[] } {
  let changed = false;
  const repaired: Record<string, string> = {};

  for (const [path, content] of Object.entries(files)) {
    if (!path.endsWith('.py')) {
      repaired[path] = content;
      continue;
    }
    const isTest = path.includes('test_');
    const next = isTest ? normalizeTopLevelPyTests(content) : stripPythonCodeFences(content);
    if (next !== content) changed = true;
    repaired[path] = next;
  }

  const cleanHints = (hints || []).map((h) => h.trim()).filter(Boolean);
  if (cleanHints.length === 0) {
    changed = true;
    cleanHints.push(
      'Trace the failing test input step by step against the core algorithmic invariant.',
      'Compare the passing baseline tests in tests/test_train.py against the failing edge cases.'
    );
  }

  return { changed, files: repaired, hints: cleanHints };
}

/** Prevents Digibot from dropping to "Offline Socratic" when a model returns a flat string or partial JSON. */
export function repairDigibotPayloadLocally(raw: unknown): DigibotNormalizedPayload | null {
  if (typeof raw === 'string' && raw.trim().length > 0) {
    const cleaned = raw.replace(/^```(?:json)?\s*|\s*```$/gi, '').trim();
    if (cleaned.startsWith('{')) {
      try {
        return repairDigibotPayloadLocally(JSON.parse(cleaned));
      } catch {
        // Fall through to plain-string wrapping
      }
    }
    return {
      message: cleaned,
      socraticQuestion: 'What happens to your state or invariant on the smallest boundary input?',
      hintLevel: 1,
      repairedLocally: true,
    };
  }

  if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
    const rec = raw as Record<string, unknown>;
    const message =
      (typeof rec.message === 'string' && rec.message.trim()) ||
      (typeof rec.reply === 'string' && rec.reply.trim()) ||
      (typeof rec.coaching === 'string' && rec.coaching.trim()) ||
      (typeof rec.content === 'string' && rec.content.trim()) ||
      '';

    if (!message) return null;

    const socraticQuestion =
      (typeof rec.socraticQuestion === 'string' && rec.socraticQuestion.trim()) ||
      (typeof rec.question === 'string' && rec.question.trim()) ||
      'Which single line in your current implementation could violate this invariant?';

    const hintLevel =
      typeof rec.hintLevel === 'number' && Number.isFinite(rec.hintLevel)
        ? Math.max(1, Math.min(3, Math.round(rec.hintLevel)))
        : 1;

    return {
      message,
      socraticQuestion,
      hintLevel,
      codeFocus: typeof rec.codeFocus === 'string' ? rec.codeFocus : undefined,
      nextStep: typeof rec.nextStep === 'string' ? rec.nextStep : undefined,
      repairedLocally: typeof rec.message !== 'string' || typeof rec.socraticQuestion !== 'string',
    };
  }

  return null;
}

/** Normalizes Video Studio JSON scenes/scripts and blocks unsafe external URLs before CSP fails. */
export function repairVideoPayloadLocally(raw: unknown): {
  changed: boolean;
  payload: Record<string, unknown> | null;
} {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { changed: false, payload: null };
  }
  const rec = { ...(raw as Record<string, unknown>) };
  let changed = false;

  if (typeof rec.script === 'string' && /```/.test(rec.script)) {
    rec.script = rec.script.replace(/```[\w]*\n?/g, '').trim();
    changed = true;
  }

  if (Array.isArray(rec.scenes)) {
    rec.scenes = rec.scenes.map((scene, idx) => {
      if (!scene || typeof scene !== 'object') {
        changed = true;
        return { id: `scene_${idx + 1}`, narration: String(scene || ''), durationSec: 5 };
      }
      const s = { ...(scene as Record<string, unknown>) };
      if (typeof s.durationSec !== 'number' || s.durationSec <= 0) {
        s.durationSec = 6;
        changed = true;
      }
      // Strip non-HTTPS / javascript: asset URLs that trigger CSP blocks
      if (typeof s.assetUrl === 'string' && !/^https:\/\/|^data:image\/|^blob:/i.test(s.assetUrl)) {
        delete s.assetUrl;
        changed = true;
      }
      return s;
    });
  }

  return { changed, payload: rec };
}

// ---------------------------------------------------------------------------
// 2. Evidence Extractor & 5-State Classifier
// ---------------------------------------------------------------------------

export function extractFailingLineEvidence(
  errorText: string,
  files?: Record<string, string>
): string | undefined {
  if (!files) return undefined;
  const lineMatch = errorText.match(/\(([^(),]+\.py),\s*line\s+(\d+)\)/i);
  if (!lineMatch) return undefined;

  const fileName = lineMatch[1].trim();
  const lineNum = parseInt(lineMatch[2], 10);
  const entry = Object.entries(files).find(
    ([path]) => path === fileName || path.endsWith(`/${fileName}`)
  );
  if (!entry || !Number.isFinite(lineNum)) return undefined;

  const lines = entry[1].split('\n');
  const start = Math.max(0, lineNum - 4);
  const end = Math.min(lines.length, lineNum + 3);
  const snippet = lines
    .slice(start, end)
    .map((l, idx) => `${start + idx + 1 === lineNum ? '>>' : '  '} ${start + idx + 1}: ${l}`)
    .join('\n');

  return `File ${entry[0]} around line ${lineNum}:\n${snippet}`;
}

export function classifyFailure(errorText: string, status?: number): FailureClass {
  const combined = `${status ?? ''} ${errorText}`;

  if (/content security policy|csp|refused to load|blocked by csp|mediaelement/i.test(combined)) {
    return 'csp_media_violation';
  }
  if (/429|rate.?limit|502|503|504|aborted|timeout|networkerror|failed to fetch/i.test(combined)) {
    return 'transport_quota';
  }
  if (/empty completion content|finish_reason.*length|reasoning/i.test(combined)) {
    return 'reasoning_starvation';
  }
  if (/```|unittest\.TestCase|Socratic hints|schema mismatch|flat string|not a JSON object/i.test(combined)) {
    return 'wire_format_pollution';
  }
  if (/syntaxerror|indentationerror|modulenotfounderror|importerror|nameerror/i.test(combined)) {
    return 'static_runtime_error';
  }
  if (/hidden.*passed on the initial code|notimplementederror|pre-flight gate/i.test(combined)) {
    return 'semantic_gate_failure';
  }
  return 'unknown';
}

// ---------------------------------------------------------------------------
// 3. Canary-Verified Prompt Rule Ledger (Prevents Prompt Drift)
// ---------------------------------------------------------------------------

function loadCanaryRules(): CanaryPromptRule[] {
  try {
    const raw = localStorage.getItem(CANARY_RULES_KEY);
    return raw ? (JSON.parse(raw) as CanaryPromptRule[]) : [];
  } catch {
    return [];
  }
}

function saveCanaryRules(rules: CanaryPromptRule[]): void {
  try {
    localStorage.setItem(CANARY_RULES_KEY, JSON.stringify(rules.slice(-24)));
  } catch {
    // no-op
  }
}

/** Stages a learnedPromptRule without activating it until Pyodide/schema actually passes. */
export function stageCanaryRule(surface: DiagnosticSurface, rule: string): string | null {
  const clean = rule.trim();
  if (!clean) return null;
  // Block known hallucinated Python 3.8 rules permanently
  if (/generic type syntax|typing module aliases|list\[int\]/i.test(clean)) {
    return null;
  }

  const rules = loadCanaryRules();
  const id = `rule_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  rules.push({
    id,
    surface,
    rule: clean.slice(0, 220),
    status: 'staged',
    createdAt: Date.now(),
    verifiedPasses: 0,
    correlatedFailures: 0,
  });
  saveCanaryRules(rules);
  return id;
}

/** Call ONLY after the repaired artifact passes Pyodide / schema validation. */
export function verifyCanaryRule(ruleId: string | null): void {
  if (!ruleId) return;
  const rules = loadCanaryRules();
  const target = rules.find((r) => r.id === ruleId);
  if (!target) return;
  target.status = 'verified';
  target.verifiedPasses += 1;
  saveCanaryRules(rules);
}

/** Evicts rules that correlate with repeated failures on the same surface. */
export function recordSurfaceFailureForRules(surface: DiagnosticSurface): void {
  const rules = loadCanaryRules();
  let mutated = false;
  for (const r of rules) {
    if (r.surface === surface && r.status === 'verified') {
      r.correlatedFailures += 1;
      if (r.correlatedFailures >= 2 && r.correlatedFailures > r.verifiedPasses) {
        r.status = 'evicted';
        mutated = true;
      }
    }
  }
  if (mutated) saveCanaryRules(rules);
}

export function getVerifiedAdaptiveRules(surface: DiagnosticSurface): string[] {
  return loadCanaryRules()
    .filter((r) => r.surface === surface && r.status === 'verified')
    .slice(-6)
    .map((r) => r.rule);
}

// ---------------------------------------------------------------------------
// 4. Main Closed-Loop Entry Point + Black-Box Bundle Exporter
// ---------------------------------------------------------------------------

export function saveDiagnosticBundle(
  surface: DiagnosticSurface,
  failureClass: FailureClass,
  triggerReason: string,
  evidenceSnippet?: string
): DiagnosticBundle {
  const bundle: DiagnosticBundle = {
    bundleId: `diag_${Date.now()}`,
    capturedAt: new Date().toISOString(),
    surface,
    failureClass,
    triggerReason: triggerReason.slice(0, 500),
    activeCircuits: getActiveCircuits(),
    recentTraces: getRecentTraces(surface).slice(-6),
    evidenceSnippet,
    verifiedRulesCount: getVerifiedAdaptiveRules(surface).length,
  };
  try {
    localStorage.setItem(LAST_BUNDLE_KEY, JSON.stringify(bundle));
  } catch {
    // no-op
  }
  return bundle;
}

export function getLastDiagnosticBundle(): DiagnosticBundle | null {
  try {
    const raw = localStorage.getItem(LAST_BUNDLE_KEY);
    return raw ? (JSON.parse(raw) as DiagnosticBundle) : null;
  } catch {
    return null;
  }
}

export interface HealInput {
  surface: DiagnosticSurface;
  errorText: string;
  attempt: number; // 1-based silent healing attempt (capped at 2)
  files?: Record<string, string>;
  hints?: string[];
  rawDigibotResponse?: unknown;
  rawVideoResponse?: unknown;
}

/**
 * Evaluates any failure across Arenas 1-3, Digibot, or Video Studio
 * and returns a bounded, deterministic-first self-healing action.
 */
export function evaluateAndHeal(input: HealInput): HealDecision {
  const lastTrace = getLastTrace(input.surface);
  const failureClass = classifyFailure(input.errorText, lastTrace?.status);
  const evidenceSnippet = extractFailingLineEvidence(input.errorText, input.files);

  // Tier 1: Zero-cost local repairs (always tried first)
  if (input.surface === 'digibot' && input.rawDigibotResponse !== undefined) {
    const fixed = repairDigibotPayloadLocally(input.rawDigibotResponse);
    if (fixed) {
      return {
        failureClass: 'wire_format_pollution',
        tier: 1,
        action: 'local_repair_applied',
        reason: 'Normalized Digibot response into DigibotCoachingPayload locally.',
        repairedDigibot: fixed,
      };
    }
  }

  if (input.surface === 'video_studio') {
    if (failureClass === 'csp_media_violation') {
      const bundle = saveDiagnosticBundle(input.surface, failureClass, input.errorText);
      return {
        failureClass,
        tier: 1,
        action: 'surface_csp_warning',
        reason: 'Blocked by browser CSP or media policy; retrying LLM will not resolve CSP.',
        bundleId: bundle.bundleId,
      };
    }
    if (input.rawVideoResponse !== undefined) {
      const fixed = repairVideoPayloadLocally(input.rawVideoResponse);
      if (fixed.changed && fixed.payload) {
        return {
          failureClass: 'wire_format_pollution',
          tier: 1,
          action: 'local_repair_applied',
          reason: 'Stripped markdown fences / invalid asset URLs from Video Studio payload locally.',
          repairedVideoPayload: fixed.payload,
        };
      }
    }
  }

  if (input.files && Object.keys(input.files).length > 0) {
    const localFix = repairArenaFilesLocally(input.files, input.hints);
    if (localFix.changed) {
      return {
        failureClass: 'wire_format_pollution',
        tier: 1,
        action: 'local_repair_applied',
        reason: 'Stripped markdown fences, filename headers, or unittest wrappers locally (<5ms).',
        repairedFiles: localFix.files,
        repairedHints: localFix.hints,
      };
    }
  }

  // Hard retry budget cap (prevents runaway BYOK quota burn)
  if (input.attempt >= 2) {
    recordSurfaceFailureForRules(input.surface);
    const bundle = saveDiagnosticBundle(
      input.surface,
      failureClass,
      input.errorText,
      evidenceSnippet
    );
    return {
      failureClass,
      tier: 3,
      action: 'fallback_with_bundle',
      reason: 'Autonomous healing budget (2 cycles) exhausted; diagnostic bundle saved.',
      evidenceSnippet,
      bundleId: bundle.bundleId,
    };
  }

  // Tier 2: Automated retry with circuit breaker or evidence-locked monitor escalation
  if (failureClass === 'transport_quota' || failureClass === 'reasoning_starvation') {
    return {
      failureClass,
      tier: 2,
      action: 'retry_with_circuit_breaker',
      reason:
        failureClass === 'reasoning_starvation'
          ? 'Model exhausted token budget on reasoning; retrying with reduced reasoning effort.'
          : 'Upstream model rate-limited or aborted; retrying with tripped models excluded.',
      excludeModels: getExcludedModels(),
      reasoningOverride: failureClass === 'reasoning_starvation' ? 'none' : 'minimal',
    };
  }

  if (
    (failureClass === 'static_runtime_error' || failureClass === 'semantic_gate_failure') &&
    (input.surface === 'arena_1_bare_metal' ||
      input.surface === 'arena_2_hallucination_lab' ||
      input.surface === 'arena_3_guardrails')
  ) {
    return {
      failureClass,
      tier: 2,
      action: 'escalate_evidence_locked_monitor',
      reason: 'Escalating to /api/arena-monitor with exact failing-line evidence and canary rule staging.',
      excludeModels: getExcludedModels(),
      evidenceSnippet,
    };
  }

  const bundle = saveDiagnosticBundle(input.surface, failureClass, input.errorText, evidenceSnippet);
  return {
    failureClass,
    tier: 3,
    action: 'fallback_with_bundle',
    reason: 'Unclassified failure; captured sanitized diagnostic bundle.',
    evidenceSnippet,
    bundleId: bundle.bundleId,
  };
}