import type {
  CognitiveWeaknessProfile,
  DigibotCoachingPayload,
  WeaknessMetric,
} from '@/types/digibot';
import type { ExecutionRunResult } from '@/types/runner';
import type { MistakeTag, TelemetryEvent, TestRunPayload } from '@/types/telemetry';

interface TagMeta {
  label: string;
  description: string;
  concept: string;
  question: string;
}

const MISTAKE_CATALOG: Record<MistakeTag, TagMeta> = {
  edge_case_miss: {
    label: 'Boundary & Edge Cases',
    description: 'Train cases pass, but empty, negative, or boundary inputs fail Hidden suites.',
    concept: 'Explicitly trace minimum, maximum, empty, and equality boundary conditions before returning.',
    question: 'Which exact boundary value (0, empty input, negative number, or exact threshold) changes your branch condition?',
  },
  silent_hallucination: {
    label: 'Silent Semantic Drift',
    description: 'Plausible code passes happy-path tests while violating documented invariants.',
    concept: 'Read the specification line-by-line and check every operator, cap, and mutable reference against the docstring.',
    question: 'Where does the current implementation quietly diverge from a specific guarantee stated in the docstring?',
  },
  missing_guardrail: {
    label: 'Guardrail & Security Gaps',
    description: 'Adversarial payloads bypass validation or benign inputs trigger false positives.',
    concept: 'Validate types, allowlists, and exact boundaries defensively—never trust raw untrusted strings or booleans.',
    question: 'What adversarial input could slip past your current check without triggering a rejection or redaction?',
  },
  infinite_loop: {
    label: 'Non-Terminating Loops',
    description: 'Execution hit the 5.0s Web Worker kill switch due to stalled loop progress.',
    concept: 'Every loop iteration must strictly advance a loop invariant toward a reachable termination condition.',
    question: 'Which state variable is supposed to move closer to the exit condition on every iteration, and can it stall?',
  },
  syntax_error: {
    label: 'Syntax & Indentation',
    description: 'Python parser rejected indentation, colons, brackets, or block structure.',
    concept: 'Verify matching delimiters, trailing colons on compound statements, and consistent 4-space indentation.',
    question: 'Look one line above the reported syntax line—is there an unclosed parenthesis, quote, or missing colon?',
  },
  off_by_one: {
    label: 'Off-by-One Indexing',
    description: 'Slice bounds or inclusive/exclusive comparisons are shifted by 1.',
    concept: 'Check whether Python range(start, stop) and comparison operators (< vs <=) include the endpoint.',
    question: 'Test your condition manually with a tiny 1-element and 2-element input—does your index land on the right element?',
  },
  schema_violation: {
    label: 'Schema & Contract Drift',
    description: 'Structured output keys or types did not match the strict contract.',
    concept: 'Enforce exact key sets and explicit runtime type checks (remembering bool is a subclass of int in Python).',
    question: 'Which required key or value type in your returned dictionary does not match the exact schema contract?',
  },
};

const ALL_TAGS: MistakeTag[] = [
  'edge_case_miss',
  'silent_hallucination',
  'missing_guardrail',
  'infinite_loop',
  'syntax_error',
  'off_by_one',
  'schema_violation',
];

export function buildWeaknessProfile(
  events: TelemetryEvent[],
  lastRun: ExecutionRunResult | null
): CognitiveWeaknessProfile {
  const counts = new Map<MistakeTag, number>();
  const lastSeen = new Map<MistakeTag, string>();

  for (const tag of ALL_TAGS) {
    counts.set(tag, 0);
  }

  let totalTestRuns = 0;
  let passedRuns = 0;

  for (const event of events) {
    if (event.eventType === 'test_run') {
      totalTestRuns += 1;
      const payload = event.payload as Partial<TestRunPayload>;
      if ((payload.failed ?? 0) === 0 && !payload.timedOut && (payload.passed ?? 0) > 0) {
        passedRuns += 1;
      }
    }

    for (const tag of event.mistakeTags) {
      if (!counts.has(tag)) continue;
      counts.set(tag, (counts.get(tag) ?? 0) + 1);
      if (!lastSeen.has(tag)) {
        lastSeen.set(tag, event.createdAt);
      }
    }
  }

  const metrics: WeaknessMetric[] = ALL_TAGS.map((tag) => {
    const count = counts.get(tag) ?? 0;
    const meta = MISTAKE_CATALOG[tag];
    const severity: WeaknessMetric['severity'] =
      count >= 3 ? 'high' : count >= 1 ? 'medium' : 'low';
    const masteryScore = Math.max(20, 100 - count * 18);

    return {
      tag,
      label: meta.label,
      description: meta.description,
      count,
      severity,
      masteryScore,
      lastSeenAt: lastSeen.get(tag),
    };
  }).sort((a, b) => b.count - a.count || a.masteryScore - b.masteryScore);

  const topWeakness = metrics.find((m) => m.count > 0) ?? null;

  const recentErrors: string[] = [];
  if (lastRun) {
    if (lastRun.timedOut) {
      recentErrors.push('5.0s infinite-loop kill switch triggered');
    }
    for (const test of lastRun.tests) {
      if (test.status !== 'pass') {
        recentErrors.push(`${test.name}: ${test.message || 'assertion failed'}`);
      }
    }
    if (recentErrors.length === 0 && lastRun.errorSummary) {
      recentErrors.push(lastRun.errorSummary);
    }
  }

  const passRate =
    totalTestRuns > 0 ? Math.round((passedRuns / totalTestRuns) * 100) : 100;

  return {
    totalEvents: events.length,
    totalTestRuns,
    passRate,
    topWeakness,
    metrics,
    recentErrors: recentErrors.slice(0, 4),
    generatedAt: new Date().toISOString(),
  };
}

export function buildOfflineSocraticFallback(
  profile: CognitiveWeaknessProfile,
  activeFilePath: string | null,
  activeFileContent: string,
  lastRun: ExecutionRunResult | null
): DigibotCoachingPayload {
  const focusTag: MistakeTag = profile.topWeakness?.tag ?? 'edge_case_miss';
  const meta = MISTAKE_CATALOG[focusTag];
  const fileLabel = activeFilePath || 'src/main.py';

  const snippetLines = activeFileContent
    .split('\n')
    .slice(0, 8)
    .join('\n')
    .trim();

  const firstFailure =
    profile.recentErrors[0] ||
    (lastRun && !lastRun.ok ? lastRun.errorSummary || 'Failing test case' : 'No failing tests yet');

  return {
    diagnosis: `Telemetry points to "${meta.label}" in ${fileLabel}. Latest signal: ${firstFailure}.`,
    socraticQuestion: meta.question,
    microConcept: meta.concept,
    nextExperiment:
      'Pick one failing Hidden test input, trace your function line-by-line on paper for that exact input, then re-run Ctrl+Enter.',
    targetWeakness: meta.label,
    videoStoryboard: [
      {
        title: `Weakness Spotlight: ${meta.label}`,
        subtitle: `Detected from live Telemetry in ${fileLabel}`,
        codeSnippet: snippetLines || '# Select a Python file to inspect code context',
        narration: `Your recent telemetry highlighted ${meta.label}. Let us inspect what happened in ${fileLabel} without spoiling the answer.`,
        durationSec: 5,
        accent: 'rose',
      },
      {
        title: 'Why This Pattern Breaks',
        subtitle: 'Core Mental Model',
        codeSnippet: `# Signal observed:\n# ${firstFailure}\n\n# Rule of thumb:\n# ${meta.concept}`,
        narration: meta.concept,
        durationSec: 5,
        accent: 'amber',
      },
      {
        title: 'Your Next Socratic Step',
        subtitle: 'Verify With One Targeted Test',
        codeSnippet: `# Ask yourself:\n# ${meta.question}\n\n# Then press Ctrl+Enter to verify in Pyodide.`,
        narration: `${meta.question} Run Pyodide tests after testing your hypothesis.`,
        durationSec: 5,
        accent: 'emerald',
      },
    ],
  };
}