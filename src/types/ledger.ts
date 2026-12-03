export type IntegrityArena =
  | 'arena_1_bare_metal'
  | 'arena_2_hallucination_lab'
  | 'arena_3_guardrails';

export interface IntegrityClaim {
  sessionId: string;
  learnerHandle: string;
  arena: IntegrityArena;
  challengeId: string;
  challengeTitle: string;
  score: number;
  grade: 'S' | 'A' | 'B' | 'C' | 'F';
  trainPassed: number;
  trainTotal: number;
  hiddenPassed: number;
  hiddenTotal: number;
  attempts: number;
  durationMs: number;
  /** SHA-256 hex digest of the learner's submitted workspace files */
  workspaceHash: string;
  issuedAt: string;
}

export interface IntegrityReceipt {
  receiptId: string;
  schemaVersion: '1.0';
  algorithm: 'HMAC-SHA256';
  /** First 8 hex chars of SHA-256(vaultSecret) — identifies signing key without exposing it */
  vaultKeyId: string;
  claim: IntegrityClaim;
  /** Base64URL-encoded HMAC-SHA256 signature over canonicalized claim JSON */
  signature: string;
  syncedToCloud?: boolean;
}

export interface IntegrityVerifyResult {
  valid: boolean;
  reason: string;
  vaultKeyId?: string;
  verifiedAt: string;
}

export type CloudSyncStatus =
  | 'unconfigured'
  | 'signed_out'
  | 'syncing'
  | 'synced'
  | 'error';

export interface CloudSessionUser {
  id: string;
  email: string;
  accessToken: string;
  refreshToken?: string;
}