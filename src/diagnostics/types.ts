export type DiagnosticSurface =
  | 'arena_1_bare_metal'
  | 'arena_2_hallucination_lab'
  | 'arena_3_guardrails'
  | 'digibot'
  | 'video_studio';

export type FailureClass =
  | 'transport_quota'
  | 'reasoning_starvation'
  | 'wire_format_pollution'
  | 'static_runtime_error'
  | 'semantic_gate_failure'
  | 'csp_media_violation'
  | 'unknown';

export interface FailoverTraceEntry {
  provider: string;
  model: string;
  reason: string;
}

export interface NetworkTraceEntry {
  id: string;
  timestamp: number;
  surface: DiagnosticSurface;
  endpoint: string;
  method: string;
  status: number;
  ok: boolean;
  latencyMs: number;
  provider?: string;
  model?: string;
  retryAfterSec?: number;
  rateLimitResetTokens?: string;
  failoverTrace?: FailoverTraceEntry[];
  errorSummary?: string;
  /** Sanitized response snippet (API keys and huge blobs stripped) */
  responsePreview?: string;
}

export interface CircuitRecord {
  model: string;
  provider: string;
  trippedAt: number;
  expiresAt: number;
  reason: string;
  hitCount: number;
}

export interface CanaryPromptRule {
  id: string;
  surface: DiagnosticSurface;
  rule: string;
  status: 'staged' | 'verified' | 'evicted';
  createdAt: number;
  verifiedPasses: number;
  correlatedFailures: number;
}

export interface DigibotNormalizedPayload {
  message: string;
  socraticQuestion: string;
  hintLevel: number;
  codeFocus?: string;
  nextStep?: string;
  repairedLocally?: boolean;
}

export interface HealDecision {
  failureClass: FailureClass;
  tier: 1 | 2 | 3;
  action:
    | 'local_repair_applied'
    | 'retry_with_circuit_breaker'
    | 'escalate_evidence_locked_monitor'
    | 'surface_csp_warning'
    | 'fallback_with_bundle';
  reason: string;
  repairedFiles?: Record<string, string>;
  repairedHints?: string[];
  repairedDigibot?: DigibotNormalizedPayload;
  repairedVideoPayload?: Record<string, unknown>;
  excludeModels?: string[];
  reasoningOverride?: 'minimal' | 'none';
  evidenceSnippet?: string;
  bundleId?: string;
}

export interface DiagnosticBundle {
  bundleId: string;
  capturedAt: string;
  surface: DiagnosticSurface;
  failureClass: FailureClass;
  triggerReason: string;
  activeCircuits: CircuitRecord[];
  recentTraces: NetworkTraceEntry[];
  evidenceSnippet?: string;
  verifiedRulesCount: number;
}