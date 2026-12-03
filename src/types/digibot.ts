import type { MistakeTag } from '@/types/telemetry';

export type VideoSceneAccent = 'sky' | 'amber' | 'rose' | 'emerald';

export interface WeaknessMetric {
  tag: MistakeTag;
  label: string;
  description: string;
  count: number;
  severity: 'low' | 'medium' | 'high';
  masteryScore: number;
  lastSeenAt?: string;
}

export interface CognitiveWeaknessProfile {
  totalEvents: number;
  totalTestRuns: number;
  passRate: number;
  topWeakness: WeaknessMetric | null;
  metrics: WeaknessMetric[];
  recentErrors: string[];
  generatedAt: string;
}

export interface VideoStoryboardScene {
  title: string;
  subtitle: string;
  codeSnippet: string;
  narration: string;
  durationSec: number;
  accent: VideoSceneAccent;
}

export interface DigibotCoachingPayload {
  diagnosis: string;
  socraticQuestion: string;
  microConcept: string;
  nextExperiment: string;
  targetWeakness: string;
  videoStoryboard: VideoStoryboardScene[];
}

export interface DigibotTurn {
  id: string;
  role: 'learner' | 'digibot';
  prompt?: string;
  coaching?: DigibotCoachingPayload;
  provider?: string;
  model?: string;
  keySource?: 'trust_pool' | 'learner_byok';
  latencyMs?: number;
  repaired?: boolean;
  source?: 'live_ai' | 'offline_socratic';
  createdAt: string;
}