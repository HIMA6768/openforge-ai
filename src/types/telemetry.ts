export const TELEMETRY_SCHEMA_VERSION = '1.0' as const;

export type TelemetryArena =
  | 'studio'
  | 'arena_1_bare_metal'
  | 'arena_2_hallucination_lab'
  | 'arena_3_guardrails'
  | 'showdown';

export type TelemetryEventType =
  | 'file_created'
  | 'file_renamed'
  | 'file_deleted'
  | 'file_opened'
  | 'edit_diff'
  | 'test_run'
  | 'ai_relay_call'
  | 'guardrail_check'
  | 'layout_changed';

export type MistakeTag =
  | 'syntax_error'
  | 'off_by_one'
  | 'edge_case_miss'
  | 'silent_hallucination'
  | 'infinite_loop'
  | 'missing_guardrail'
  | 'schema_violation';

export interface EditDiffPayload {
  charsBefore: number;
  charsAfter: number;
  lineDelta: number;
  addedLines: number;
  removedLines: number;
  preview: string;
}

export interface TestRunPayload {
  suite: 'train' | 'hidden' | 'all';
  passed: number;
  failed: number;
  durationMs: number;
  timedOut: boolean;
}

export interface AiRelayPayload {
  provider: string;
  model: string;
  keySource: 'trust_pool' | 'learner_byok';
  latencyMs: number;
  repaired: boolean;
  ok: boolean;
}

export interface FileActionPayload {
  nodeType: 'file' | 'folder';
  previousPath?: string;
}

export interface LayoutChangedPayload {
  presetId: string;
  panelCount: number;
}

export type TelemetryPayload =
  | EditDiffPayload
  | TestRunPayload
  | AiRelayPayload
  | FileActionPayload
  | LayoutChangedPayload
  | Record<string, unknown>;

export interface TelemetryEvent {
  id: string;
  schemaVersion: typeof TELEMETRY_SCHEMA_VERSION;
  sessionId: string;
  arena: TelemetryArena;
  eventType: TelemetryEventType;
  filePath?: string;
  mistakeTags: MistakeTag[];
  payload: TelemetryPayload;
  createdAt: string;
}