import type { ArenaDifficulty } from '@/types/arena';

export type CurriculumArena =
  | 'arena_1_bare_metal'
  | 'arena_2_hallucination_lab'
  | 'arena_3_guardrails';

export type CurriculumNodeStatus = 'pending' | 'in_progress' | 'mastered';

export interface CurriculumNode {
  id: string;
  order: number;
  subtopic: string;
  conceptFocus: string;
  difficulty: ArenaDifficulty;
  prerequisite: string;
  status: CurriculumNodeStatus;
  attempts: number;
  bestScore: number | null;
  bestGrade: 'S' | 'A' | 'B' | 'C' | 'F' | null;
  completedTitles: string[];
}

export interface ArenaCurriculum {
  id: string;
  arena: CurriculumArena;
  problemArea: string;
  normalizedGoal: string;
  masterySummary: string;
  nodes: CurriculumNode[];
  provider?: string;
  model?: string;
  keySource?: 'trust_pool' | 'learner_byok';
  createdAt: string;
  updatedAt: string;
}

export interface CurriculumGuardrailFeedback {
  allowed: false;
  reason: string;
  suggestedReframes: string[];
  layer: 'deterministic' | 'llm_classifier';
}

export interface CurriculumGenerateContext {
  problemArea: string;
  conceptFocus: string;
  avoidTitles: string[];
}