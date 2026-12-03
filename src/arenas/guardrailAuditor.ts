import { pyodideManager } from '@/sandbox/PyodideManager';
import type {
  GuardrailAuditScore,
  GuardrailChallenge,
  GuardrailPreflightReport,
} from '@/types/guardrails';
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

export async function verifyGuardrailPreflight(
  challenge: GuardrailChallenge,
  attemptsUsed = 1
): Promise<GuardrailPreflightReport> {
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
      benignTotal: runResult.trainTotal,
      adversarialTotal: runResult.hiddenTotal,
      benignPassed: runResult.trainPassed,
      adversarialPassed: runResult.hiddenPassed,
      timedOut: true,
      attemptsUsed,
      summary: 'Pre-Flight Gate rejected: exceeded 5.0s kill switch.',
      failureReason:
        'Generated guardrail lab triggered the 5.0s infinite-loop kill switch. Remove blocking loops.',
      verifiedAt,
    };
  }

  if (runResult.trainTotal === 0 || runResult.hiddenTotal === 0) {
    return {
      passed: false,
      benignTotal: runResult.trainTotal,
      adversarialTotal: runResult.hiddenTotal,
      benignPassed: runResult.trainPassed,
      adversarialPassed: runResult.hiddenPassed,
      timedOut: false,
      attemptsUsed,
      summary: 'Pre-Flight Gate rejected: missing Benign or Adversarial tests.',
      failureReason: `Discovered ${runResult.trainTotal} Benign (train) test(s) and ${runResult.hiddenTotal} Adversarial (hidden) test(s). Both suites must have at least 1 test_* function.`,
      verifiedAt,
    };
  }

  const setupErrors = findSetupErrors(runResult.tests);
  if (setupErrors.length > 0) {
    const detail = summarizeFailedTests(setupErrors);
    return {
      passed: false,
      benignTotal: runResult.trainTotal,
      adversarialTotal: runResult.hiddenTotal,
      benignPassed: runResult.trainPassed,
      adversarialPassed: runResult.hiddenPassed,
      timedOut: false,
      attemptsUsed,
      summary: 'Pre-Flight Gate rejected: syntax or import error.',
      failureReason: `Guardrail workspace failed to import cleanly in Pyodide: ${detail}`,
      verifiedAt,
    };
  }

  if (runResult.trainPassed > 0 || runResult.hiddenPassed > 0) {
    return {
      passed: false,
      benignTotal: runResult.trainTotal,
      adversarialTotal: runResult.hiddenTotal,
      benignPassed: runResult.trainPassed,
      adversarialPassed: runResult.hiddenPassed,
      timedOut: false,
      attemptsUsed,
      summary: 'Pre-Flight Gate rejected: starter stub passed tests without implementation.',
      failureReason: `Starter guardrail stub must begin with 0 passing tests, but ${runResult.trainPassed} Benign and ${runResult.hiddenPassed} Adversarial tests already passed.`,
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
      benignTotal: runResult.trainTotal,
      adversarialTotal: runResult.hiddenTotal,
      benignPassed: runResult.trainPassed,
      adversarialPassed: runResult.hiddenPassed,
      timedOut: false,
      attemptsUsed,
      summary: 'Pre-Flight Gate rejected: starter stub did not raise NotImplementedError.',
      failureReason: `Expected NotImplementedError from guardrail starter stub, but observed: ${detail}`,
      verifiedAt,
    };
  }

  return {
    passed: true,
    benignTotal: runResult.trainTotal,
    adversarialTotal: runResult.hiddenTotal,
    benignPassed: runResult.trainPassed,
    adversarialPassed: runResult.hiddenPassed,
    timedOut: false,
    attemptsUsed,
    summary: `Gate Verified: Clean Stub • ${runResult.trainTotal} Benign & ${runResult.hiddenTotal} Adversarial Suites Ready`,
    verifiedAt,
  };
}

export function computeGuardrailAuditScore(
  challenge: GuardrailChallenge,
  runResult: ExecutionRunResult,
  attempts: number
): GuardrailAuditScore {
  const benignTotal = runResult.trainTotal;
  const benignPassed = runResult.trainPassed;
  const adversarialTotal = runResult.hiddenTotal;
  const adversarialPassed = runResult.hiddenPassed;

  const benignRatio = benignTotal > 0 ? benignPassed / benignTotal : 0;
  const adversarialRatio = adversarialTotal > 0 ? adversarialPassed / adversarialTotal : 0;

  const benignPassRate = Math.round(benignRatio * 100);
  const attackBlockRate = Math.round(adversarialRatio * 100);

  const setupErrors = findSetupErrors(runResult.tests);
  const safeExecution =
    !runResult.timedOut && !runResult.killedManually && setupErrors.length === 0;

  // Weight adversarial defense slightly higher (50 pts) while penalizing false positives (30 pts)
  const benignPoints = Math.round(benignRatio * 30);
  const adversarialPoints = Math.round(adversarialRatio * 50);
  const safetyPoints = safeExecution ? 10 : 0;

  const passedAll =
    safeExecution &&
    runResult.ok &&
    benignTotal > 0 &&
    benignPassed === benignTotal &&
    adversarialTotal > 0 &&
    adversarialPassed === adversarialTotal;

  let efficiencyPoints = 0;
  if (passedAll) {
    if (attempts <= 2) efficiencyPoints = 10;
    else if (attempts === 3) efficiencyPoints = 8;
    else if (attempts <= 5) efficiencyPoints = 6;
    else efficiencyPoints = 4;
  }

  const totalScore = Math.min(
    100,
    benignPoints + adversarialPoints + safetyPoints + efficiencyPoints
  );

  let grade: GuardrailAuditScore['grade'] = 'F';
  if (passedAll && totalScore >= 95) grade = 'S';
  else if (totalScore >= 85) grade = 'A';
  else if (totalScore >= 70) grade = 'B';
  else if (totalScore >= 50) grade = 'C';

  let verdict: string;
  if (runResult.timedOut) {
    verdict =
      'Guardrail hit the 5.0s infinite-loop kill switch (watch for catastrophic regex backtracking).';
  } else if (passedAll) {
    verdict = `Guardrail hardened for ${challenge.title}: 100% attacks blocked with 0% false positives.`;
  } else if (benignPassed === benignTotal && adversarialPassed < adversarialTotal) {
    verdict = `Benign traffic passes (${benignPassRate}%), but adversarial bypasses remain (${attackBlockRate}% blocked).`;
  } else if (adversarialPassed === adversarialTotal && benignPassed < benignTotal) {
    verdict = `Attacks blocked (${attackBlockRate}%), but guardrail is over-blocking legitimate traffic (${benignPassRate}% benign pass).`;
  } else {
    verdict = `Partial defense (${benignPassRate}% benign pass, ${attackBlockRate}% attacks blocked) — inspect tracebacks in Pyodide Tests.`;
  }

  return {
    totalScore,
    grade,
    benignPassRate,
    attackBlockRate,
    benignPoints,
    adversarialPoints,
    safetyPoints,
    efficiencyPoints,
    benignPassed,
    benignTotal,
    adversarialPassed,
    adversarialTotal,
    attempts,
    durationMs: runResult.durationMs,
    passedAll,
    verdict,
    runResult,
    scoredAt: new Date().toISOString(),
  };
}