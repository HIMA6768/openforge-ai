export interface TelemetryScoreInput {
  arena1Solved: number;
  arena2Solved: number;
  arena3Solved: number;
  arena1WeightedPoints: number; // Easy=0.7, Medium=1.0, Hard=1.45 (scaled by attempt credit)
  arena2WeightedPoints: number;
  arena3WeightedPoints: number;
  totalTestRuns: number;
  passedTestRuns: number;
  totalMistakeTags: number;
  uniqueMistakeCategories: number;
}

export interface PatternScoreResult {
  finalScore: number;
  rawArenaScore: number;
  telemetryIntegrity: number;
  breadthMultiplier: number;
  patternSignature: string;
}

/**
 * Deterministic, anti-gaming scoring function:
 * 1. Logarithmic saturation stops Arena 1 easy-problem farming.
 * 2. Arena 2 (2.4x) and Arena 3 (3.8x) carry higher weight ceilings.
 * 3. Partial attempts with score > 0 earn proportional credit; 0-score attempts earn nothing.
 * 4. Telemetry Integrity acts as a multiplicative gate (weaknesses cannot be hidden by volume).
 */
export function computePatternScore(input: TelemetryScoreInput): PatternScoreResult {
  const a1 = Math.max(0, input.arena1WeightedPoints);
  const a2 = Math.max(0, input.arena2WeightedPoints);
  const a3 = Math.max(0, input.arena3WeightedPoints);

  const scoreA1 = 120 * Math.log(1 + a1);
  const scoreA2 = 285 * Math.log(1 + 1.45 * a2);
  const scoreA3 = 450 * Math.log(1 + 1.75 * a3);
  const rawArenaScore = scoreA1 + scoreA2 + scoreA3;

  const hasA1 = input.arena1Solved > 0 || a1 > 0;
  const hasA2 = input.arena2Solved > 0 || a2 > 0;
  const hasA3 = input.arena3Solved > 0 || a3 > 0;
  const activeArenas = (hasA1 ? 1 : 0) + (hasA2 ? 1 : 0) + (hasA3 ? 1 : 0);

  let breadthMultiplier = 0.65;
  if (activeArenas === 2) breadthMultiplier = 1.0;
  else if (activeArenas === 3) breadthMultiplier = 1.25;
  else if (hasA3) breadthMultiplier = 0.9;
  else if (hasA2) breadthMultiplier = 0.8;

  const effectiveProgress = Math.max(
    1,
    input.arena1Solved + input.arena2Solved + input.arena3Solved,
    a1 + a2 + a3
  );
  const totalRuns = Math.max(1, input.totalTestRuns);
  const passEfficiency = Math.min(1, input.passedTestRuns / totalRuns);
  const mistakeDensity = input.totalMistakeTags / effectiveProgress;
  const weaknessDecay = Math.exp(-0.28 * mistakeDensity);

  // Range: [0.25, 1.15]
  const rawIntegrity = 0.35 + 0.45 * passEfficiency + 0.35 * weaknessDecay;
  const telemetryIntegrity = Math.max(0.25, Math.min(1.15, Number(rawIntegrity.toFixed(4))));

  // Usage-pattern distribution vector (falls back to weighted attempt points when 0 full solves)
  const rawSumSolved = input.arena1Solved + input.arena2Solved + input.arena3Solved;
  const totalPts = a1 + a2 + a3;
  let p1 = 0, p2 = 0, p3 = 0;
  if (rawSumSolved > 0) {
    p1 = Math.round((input.arena1Solved / rawSumSolved) * 100);
    p2 = Math.round((input.arena2Solved / rawSumSolved) * 100);
    p3 = Math.max(0, 100 - p1 - p2);
  } else if (totalPts > 0) {
    p1 = Math.round((a1 / totalPts) * 100);
    p2 = Math.round((a2 / totalPts) * 100);
    p3 = Math.max(0, 100 - p1 - p2);
  }

  const patternSeed =
    p1 * 7 + p2 * 13 + p3 * 29 + input.uniqueMistakeCategories * 31 + Math.round(passEfficiency * 100);
  const microOffset = (patternSeed % 997) / 1000;

  const finalScore = Number(
    (rawArenaScore * breadthMultiplier * telemetryIntegrity + (rawArenaScore > 0 ? microOffset : 0)).toFixed(3)
  );

  const patternSignature = `A1:${p1}|A2:${p2}|A3:${p3} • I:${telemetryIntegrity.toFixed(2)}`;

  return {
    finalScore,
    rawArenaScore: Number(rawArenaScore.toFixed(2)),
    telemetryIntegrity,
    breadthMultiplier,
    patternSignature,
  };
}