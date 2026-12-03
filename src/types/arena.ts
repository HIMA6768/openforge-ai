import type { ExecutionRunResult } from '@/types/runner';

export type ArenaMode =
  | 'studio'
  | 'arena_1_bare_metal'
  | 'arena_2_hallucination_lab'
  | 'arena_3_guardrails';

export type ArenaDifficulty = 'foundations' | 'intermediate' | 'hard';

export interface ArenaChallenge {
  id: string;
  arena: 'arena_1_bare_metal' | 'arena_2_hallucination_lab';
  title: string;
  topic: string;
  difficulty: ArenaDifficulty;
  brief: string;
  entryFile: string;
  folders: string[];
  files: Record<string, string>;
  hints: string[];
  /** Arena 2 only: observable symptom shown to the learner without spoiling the fix */
  bugSymptom?: string;
  /** Arena 2 only: semantic bug class logged to Telemetry */
  hallucinationCategory?: string;
  /** Provenance metadata */
  source: 'live_ai' | 'fallback_bank';
  provider?: string;
  model?: string;
  keySource?: 'trust_pool' | 'learner_byok';
  latencyMs?: number;
  repairedByAi?: boolean;
  repairedByGate?: boolean;
}

export interface PreflightGateReport {
  passed: boolean;
  arena: 'arena_1_bare_metal' | 'arena_2_hallucination_lab';
  trainPassed: number;
  trainTotal: number;
  hiddenPassed: number;
  hiddenTotal: number;
  timedOut: boolean;
  attemptsUsed: number;
  summary: string;
  failureReason?: string;
  verifiedAt: string;
}

export interface ArenaScoreBreakdown {
  totalScore: number;
  grade: 'S' | 'A' | 'B' | 'C' | 'F';
  correctnessPoints: number;
  hiddenEdgePoints: number;
  safetyPoints: number;
  efficiencyPoints: number;
  trainPassed: number;
  trainTotal: number;
  hiddenPassed: number;
  hiddenTotal: number;
  attempts: number;
  durationMs: number;
  passedAll: boolean;
  verdict: string;
  runResult: ExecutionRunResult;
  scoredAt: string;
}