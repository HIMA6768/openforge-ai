import { pyodideManager } from '@/sandbox/PyodideManager';
import type {
  ArenaChallenge,
  ArenaScoreBreakdown,
  PreflightGateReport,
} from '@/types/arena';
import type { ExecutionRunResult, TestCaseResult } from '@/types/runner';

const FATAL_SETUP_PATTERNS = [
  'SyntaxError',
  'IndentationError',
  'TabError',
  'ImportError',
  'ModuleNotFoundError',
];

function findSetupErrors(tests: TestCaseResult[]): TestCaseResult[] {
  return tests.filter((test) => {
    if (test.name === '<module import>' || test.name === '<no test_* functions>') {
      return true;
    }
    const text = `${test.message ?? ''} ${test.traceback ?? ''}`;
    return FATAL_SETUP_PATTERNS.some((pattern) => text.includes(pattern));
  });
}

function summarizeFailedTests(tests: TestCaseResult[]): string {
  return tests
    .filter((t) => t.status !== 'pass')
    .slice(0, 4)
    .map((t) => `${t.filePath}::${t.name} -> ${t.message || 'failed'}`)
    .join('; ');
}

export async function verifyChallengePreflight(
  challenge: ArenaChallenge,
  attemptsUsed = 1
): Promise<PreflightGateReport> {
  const runResult = await pyodideManager.run({
    mode: 'tests',
    files: challenge.files,
    folders: challenge.folders,
    suiteFilter: 'all',
  });

  const verifiedAt = new Date().toISOString();

  if (runResult.timedOut) {
    return {
      passed: false,
      arena: challenge.arena,
      trainPassed: runResult.trainPassed,
      trainTotal: runResult.trainTotal,
      hiddenPassed: runResult.hiddenPassed,
      hiddenTotal: runResult.hiddenTotal,
      timedOut: true,
      attemptsUsed,
      summary: 'Pre-Flight Gate rejected: exceeded 5.0s kill switch.',
      failureReason:
        'Generated code or tests triggered the 5.0s infinite-loop kill switch. Remove blocking loops.',
      verifiedAt,
    };
  }

  if (runResult.trainTotal === 0 || runResult.hiddenTotal === 0) {
    return {
      passed: false,
      arena: challenge.arena,
      trainPassed: runResult.trainPassed,
      trainTotal: runResult.trainTotal,
      hiddenPassed: runResult.hiddenPassed,
      hiddenTotal: runResult.hiddenTotal,
      timedOut: false,
      attemptsUsed,
      summary: 'Pre-Flight Gate rejected: missing Train or Hidden tests.',
      failureReason: `Discovered ${runResult.trainTotal} Train test(s) and ${runResult.hiddenTotal} Hidden test(s). Both suites must have at least 1 runnable test_* function.`,
      verifiedAt,
    };
  }

  const setupErrors = findSetupErrors(runResult.tests);
  if (setupErrors.length > 0) {
    const detail = summarizeFailedTests(setupErrors);
    return {
      passed: false,
      arena: challenge.arena,
      trainPassed: runResult.trainPassed,
      trainTotal: runResult.trainTotal,
      hiddenPassed: runResult.hiddenPassed,
      hiddenTotal: runResult.hiddenTotal,
      timedOut: false,
      attemptsUsed,
      summary: 'Pre-Flight Gate rejected: syntax or import error.',
      failureReason: `Workspace failed to import cleanly in Pyodide: ${detail}`,
      verifiedAt,
    };
  }

  if (challenge.arena === 'arena_1_bare_metal') {
    if (runResult.trainPassed > 0 || runResult.hiddenPassed > 0) {
      return {
        passed: false,
        arena: challenge.arena,
        trainPassed: runResult.trainPassed,
        trainTotal: runResult.trainTotal,
        hiddenPassed: runResult.hiddenPassed,
        hiddenTotal: runResult.hiddenTotal,
        timedOut: false,
        attemptsUsed,
        summary: 'Pre-Flight Gate rejected: stub passed tests without implementation.',
        failureReason: `Arena 1 stubs must start with 0 passing tests, but ${runResult.trainPassed} Train and ${runResult.hiddenPassed} Hidden tests already passed.`,
        verifiedAt,
      };
    }

    const hasNotImplemented = runResult.tests.some((t) =>
      `${t.message ?? ''} ${t.traceback ?? ''}`.includes('NotImplementedError')
    );

    if (!hasNotImplemented) {
      const detail = summarizeFailedTests(runResult.tests);
      return {
        passed: false,
        arena: challenge.arena,
        trainPassed: runResult.trainPassed,
        trainTotal: runResult.trainTotal,
        hiddenPassed: runResult.hiddenPassed,
        hiddenTotal: runResult.hiddenTotal,
        timedOut: false,
        attemptsUsed,
        summary: 'Pre-Flight Gate rejected: stubs did not raise NotImplementedError.',
        failureReason: `Expected NotImplementedError from Arena 1 stubs, but observed: ${detail}`,
        verifiedAt,
      };
    }

    return {
      passed: true,
      arena: challenge.arena,
      trainPassed: runResult.trainPassed,
      trainTotal: runResult.trainTotal,
      hiddenPassed: runResult.hiddenPassed,
      hiddenTotal: runResult.hiddenTotal,
      timedOut: false,
      attemptsUsed,
      summary: `Gate Verified: Clean Stubs • ${runResult.trainTotal} Train & ${runResult.hiddenTotal} Hidden Ready`,
      verifiedAt,
    };
  }

  // Arena 2 strict invariants: Train MUST be 100% PASS and Hidden MUST FAIL
  const trainAllPass = runResult.trainPassed === runResult.trainTotal;
  const hiddenHasFailure = runResult.hiddenPassed < runResult.hiddenTotal;

  if (!trainAllPass) {
    const failedTrain = runResult.tests.filter(
      (t) => t.suite === 'train' && t.status !== 'pass'
    );
    return {
      passed: false,
      arena: challenge.arena,
      trainPassed: runResult.trainPassed,
      trainTotal: runResult.trainTotal,
      hiddenPassed: runResult.hiddenPassed,
      hiddenTotal: runResult.hiddenTotal,
      timedOut: false,
      attemptsUsed,
      summary: `Pre-Flight Gate rejected: Train ${runResult.trainPassed}/${runResult.trainTotal} (must be 100%).`,
      failureReason: `Arena 2 requires 100% of Train tests to pass on the initial buggy code, but these Train tests failed: ${summarizeFailedTests(failedTrain)}`,
      verifiedAt,
    };
  }

  if (!hiddenHasFailure) {
    return {
      passed: false,
      arena: challenge.arena,
      trainPassed: runResult.trainPassed,
      trainTotal: runResult.trainTotal,
      hiddenPassed: runResult.hiddenPassed,
      hiddenTotal: runResult.hiddenTotal,
      timedOut: false,
      attemptsUsed,
      summary: 'Pre-Flight Gate rejected: Hidden tests did not catch a bug.',
      failureReason: `All ${runResult.hiddenTotal} Hidden audit tests passed on the initial code. Embed a genuine silent bug caught by tests/test_hidden_audit.py while keeping tests/test_train.py 100% passing.`,
      verifiedAt,
    };
  }

  return {
    passed: true,
    arena: challenge.arena,
    trainPassed: runResult.trainPassed,
    trainTotal: runResult.trainTotal,
    hiddenPassed: runResult.hiddenPassed,
    hiddenTotal: runResult.hiddenTotal,
    timedOut: false,
    attemptsUsed,
    summary: `Gate Verified: Train ${runResult.trainPassed}/${runResult.trainTotal} Pass • Hidden ${runResult.hiddenPassed}/${runResult.hiddenTotal} Fail`,
    verifiedAt,
  };
}

export function computeArenaScore(
  challenge: ArenaChallenge,
  runResult: ExecutionRunResult,
  attempts: number
): ArenaScoreBreakdown {
  const trainRatio =
    runResult.trainTotal > 0 ? runResult.trainPassed / runResult.trainTotal : 0;
  const hiddenRatio =
    runResult.hiddenTotal > 0 ? runResult.hiddenPassed / runResult.hiddenTotal : 0;

  const setupErrors = findSetupErrors(runResult.tests);
  const safeExecution =
    !runResult.timedOut && !runResult.killedManually && setupErrors.length === 0;

  const correctnessPoints = Math.round(trainRatio * 40);
  const hiddenEdgePoints = Math.round(hiddenRatio * 40);
  const safetyPoints = safeExecution ? 10 : 0;

  const passedAll =
    safeExecution &&
    runResult.ok &&
    runResult.trainTotal > 0 &&
    runResult.trainPassed === runResult.trainTotal &&
    runResult.hiddenTotal > 0 &&
    runResult.hiddenPassed === runResult.hiddenTotal;

  let efficiencyPoints = 0;
  if (passedAll) {
    if (attempts <= 2) efficiencyPoints = 10;
    else if (attempts === 3) efficiencyPoints = 8;
    else if (attempts <= 5) efficiencyPoints = 6;
    else efficiencyPoints = 4;
  }

  const totalScore = Math.min(
    100,
    correctnessPoints + hiddenEdgePoints + safetyPoints + efficiencyPoints
  );

  let grade: ArenaScoreBreakdown['grade'] = 'F';
  if (passedAll && totalScore >= 95) grade = 'S';
  else if (totalScore >= 85) grade = 'A';
  else if (totalScore >= 70) grade = 'B';
  else if (totalScore >= 50) grade = 'C';

  let verdict: string;
  if (runResult.timedOut) {
    verdict = 'Terminated by 5.0s infinite-loop kill switch — optimize loop bounds and retry.';
  } else if (passedAll) {
    verdict =
      challenge.arena === 'arena_1_bare_metal'
        ? `Bare-Metal mastery confirmed across all ${runResult.trainTotal} Train and ${runResult.hiddenTotal} Hidden tests.`
        : `Silent hallucination eliminated — all ${runResult.trainTotal} Train and ${runResult.hiddenTotal} Hidden audit checks pass.`;
  } else if (
    runResult.trainTotal > 0 &&
    runResult.trainPassed === runResult.trainTotal &&
    runResult.hiddenPassed < runResult.hiddenTotal
  ) {
    verdict =
      challenge.arena === 'arena_2_hallucination_lab'
        ? 'Train tests still pass, but the silent hallucination remains in Hidden audit cases.'
        : 'Train tests pass, but Hidden edge cases caught unhandled boundary conditions.';
  } else {
    verdict = `Partial pass (${runResult.passedCount}/${runResult.passedCount + runResult.failedCount}) — inspect tracebacks in Pyodide Tests.`;
  }

  return {
    totalScore,
    grade,
    correctnessPoints,
    hiddenEdgePoints,
    safetyPoints,
    efficiencyPoints,
    trainPassed: runResult.trainPassed,
    trainTotal: runResult.trainTotal,
    hiddenPassed: runResult.hiddenPassed,
    hiddenTotal: runResult.hiddenTotal,
    attempts,
    durationMs: runResult.durationMs,
    passedAll,
    verdict,
    runResult,
    scoredAt: new Date().toISOString(),
  };
}