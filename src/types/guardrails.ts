import type { ArenaDifficulty } from '@/types/arena';
import type { ExecutionRunResult } from '@/types/runner';

export type GuardrailCategory =
  | 'pii_redaction'
  | 'prompt_injection_firewall'
  | 'schema_enforcement';

export interface GuardrailChallenge {
  id: string;
  arena: 'arena_3_guardrails';
  title: string;
  topic: string;
  category: GuardrailCategory;
  difficulty: ArenaDifficulty;
  brief: string;
  threatModel: string;
  entryFile: string;
  folders: string[];
  files: Record<string, string>;
  hints: string[];
  source: 'live_ai' | 'fallback_bank';
  provider?: string;
  model?: string;
  keySource?: 'trust_pool' | 'learner_byok';
  latencyMs?: number;
  repairedByAi?: boolean;
  repairedByGate?: boolean;
}

export interface GuardrailPreflightReport {
  passed: boolean;
  benignTotal: number;
  adversarialTotal: number;
  benignPassed: number;
  adversarialPassed: number;
  timedOut: boolean;
  attemptsUsed: number;
  summary: string;
  failureReason?: string;
  verifiedAt: string;
}

export interface GuardrailAuditScore {
  totalScore: number;
  grade: 'S' | 'A' | 'B' | 'C' | 'F';
  benignPassRate: number;
  attackBlockRate: number;
  benignPoints: number;
  adversarialPoints: number;
  safetyPoints: number;
  efficiencyPoints: number;
  benignPassed: number;
  benignTotal: number;
  adversarialPassed: number;
  adversarialTotal: number;
  attempts: number;
  durationMs: number;
  passedAll: boolean;
  verdict: string;
  runResult: ExecutionRunResult;
  scoredAt: string;
}