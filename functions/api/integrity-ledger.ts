interface Env {
  INTEGRITY_VAULT_SECRET?: string;
  OPENFORGE_VAULT_SECRET?: string;
  VAULT_SECRET?: string;
}

type IntegrityArena =
  | 'arena_1_bare_metal'
  | 'arena_2_hallucination_lab'
  | 'arena_3_guardrails';

interface IntegrityClaim {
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
  workspaceHash: string;
  issuedAt: string;
}

interface IntegrityReceipt {
  receiptId: string;
  schemaVersion: '1.0';
  algorithm: 'HMAC-SHA256';
  vaultKeyId: string;
  claim: IntegrityClaim;
  signature: string;
}

const VALID_ARENAS = new Set<string>([
  'arena_1_bare_metal',
  'arena_2_hallucination_lab',
  'arena_3_guardrails',
]);

const VALID_GRADES = new Set<string>(['S', 'A', 'B', 'C', 'F']);

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
    },
  });
}

function resolveVaultSecret(env: Env): string | null {
  const candidates = [
    env.INTEGRITY_VAULT_SECRET,
    env.OPENFORGE_VAULT_SECRET,
    env.VAULT_SECRET,
  ];
  for (const raw of candidates) {
    if (!raw) continue;
    const trimmed = raw.trim();
    const lower = trimmed.toLowerCase();
    if (
      trimmed.length >= 12 &&
      !lower.startsWith('your_') &&
      !lower.startsWith('replace_with_') &&
      !lower.startsWith('paste_your_')
    ) {
      return trimmed;
    }
  }
  return null;
}

function toArrayBuffer(text: string): ArrayBuffer {
  const encoded = new TextEncoder().encode(text);
  const copy = new Uint8Array(encoded.byteLength);
  copy.set(encoded);
  return copy.buffer;
}

function bytesToBase64Url(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function base64UrlToArrayBuffer(b64url: string): ArrayBuffer | null {
  try {
    const padded = b64url.replace(/-/g, '+').replace(/_/g, '/');
    const padLen = (4 - (padded.length % 4)) % 4;
    const binary = atob(padded + '='.repeat(padLen));
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) {
      bytes[i] = binary.charCodeAt(i);
    }
    return bytes.buffer;
  } catch {
    return null;
  }
}

async function computeVaultKeyId(secret: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', toArrayBuffer(secret));
  const hex = Array.from(new Uint8Array(digest))
    .slice(0, 4)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
  return `vault_${hex}`;
}

async function importHmacKey(secret: string): Promise<CryptoKey> {
  return crypto.subtle.importKey(
    'raw',
    toArrayBuffer(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign', 'verify']
  );
}

function canonicalizeClaim(claim: IntegrityClaim): string {
  // Deterministic key order guarantees identical HMAC bytes on sign and verify
  return JSON.stringify({
    arena: claim.arena,
    attempts: claim.attempts,
    challengeId: claim.challengeId,
    challengeTitle: claim.challengeTitle,
    durationMs: claim.durationMs,
    grade: claim.grade,
    hiddenPassed: claim.hiddenPassed,
    hiddenTotal: claim.hiddenTotal,
    issuedAt: claim.issuedAt,
    learnerHandle: claim.learnerHandle,
    score: claim.score,
    sessionId: claim.sessionId,
    trainPassed: claim.trainPassed,
    trainTotal: claim.trainTotal,
    workspaceHash: claim.workspaceHash,
  });
}

function validateClaim(raw: unknown): { valid: boolean; claim?: IntegrityClaim; error?: string } {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { valid: false, error: 'Claim payload must be a JSON object.' };
  }

  const r = raw as Record<string, unknown>;
  const sessionId = typeof r.sessionId === 'string' ? r.sessionId.trim().slice(0, 64) : '';
  const learnerHandle =
    typeof r.learnerHandle === 'string' && r.learnerHandle.trim()
      ? r.learnerHandle.trim().slice(0, 64)
      : 'anonymous-engineer';
  const arena = typeof r.arena === 'string' ? r.arena : '';
  const challengeId = typeof r.challengeId === 'string' ? r.challengeId.trim().slice(0, 80) : '';
  const challengeTitle =
    typeof r.challengeTitle === 'string' ? r.challengeTitle.trim().slice(0, 120) : '';
  const grade = typeof r.grade === 'string' ? r.grade : '';
  const workspaceHash =
    typeof r.workspaceHash === 'string' ? r.workspaceHash.trim().toLowerCase() : '';
  const issuedAt =
    typeof r.issuedAt === 'string' && !Number.isNaN(Date.parse(r.issuedAt))
      ? r.issuedAt
      : new Date().toISOString();

  const score = typeof r.score === 'number' ? Math.round(r.score) : -1;
  const trainPassed = typeof r.trainPassed === 'number' ? Math.round(r.trainPassed) : -1;
  const trainTotal = typeof r.trainTotal === 'number' ? Math.round(r.trainTotal) : -1;
  const hiddenPassed = typeof r.hiddenPassed === 'number' ? Math.round(r.hiddenPassed) : -1;
  const hiddenTotal = typeof r.hiddenTotal === 'number' ? Math.round(r.hiddenTotal) : -1;
  const attempts = typeof r.attempts === 'number' ? Math.max(1, Math.round(r.attempts)) : 1;
  const durationMs = typeof r.durationMs === 'number' ? Math.max(0, Math.round(r.durationMs)) : 0;

  if (!sessionId || !challengeId || !challengeTitle) {
    return { valid: false, error: 'Missing sessionId, challengeId, or challengeTitle.' };
  }
  if (!VALID_ARENAS.has(arena)) {
    return { valid: false, error: 'Invalid arena identifier.' };
  }
  if (!VALID_GRADES.has(grade)) {
    return { valid: false, error: 'Invalid grade value.' };
  }
  if (score < 0 || score > 100) {
    return { valid: false, error: 'Score must be between 0 and 100.' };
  }
  if (
    trainTotal < 1 ||
    hiddenTotal < 1 ||
    trainPassed < 0 ||
    trainPassed > trainTotal ||
    hiddenPassed < 0 ||
    hiddenPassed > hiddenTotal
  ) {
    return { valid: false, error: 'Invalid Train/Hidden test counts.' };
  }
  if (!/^[a-f0-9]{64}$/.test(workspaceHash)) {
    return { valid: false, error: 'workspaceHash must be a valid 64-char SHA-256 hex digest.' };
  }

  return {
    valid: true,
    claim: {
      sessionId,
      learnerHandle,
      arena: arena as IntegrityArena,
      challengeId,
      challengeTitle,
      score,
      grade: grade as IntegrityClaim['grade'],
      trainPassed,
      trainTotal,
      hiddenPassed,
      hiddenTotal,
      attempts,
      durationMs,
      workspaceHash,
      issuedAt,
    },
  };
}

export const onRequestPost: PagesFunction<Env> = async ({ request, env }) => {
  const secret = resolveVaultSecret(env);
  if (!secret) {
    return jsonResponse(
      {
        ok: false,
        code: 'VAULT_UNSEALED',
        error:
          'Private Integrity Vault secret is not configured on the server (set INTEGRITY_VAULT_SECRET).',
      },
      503
    );
  }

  let body: { action?: unknown; claim?: unknown; receipt?: unknown };
  try {
    body = (await request.json()) as { action?: unknown; claim?: unknown; receipt?: unknown };
  } catch {
    return jsonResponse({ ok: false, error: 'Invalid JSON request payload.' }, 400);
  }

  const action = body.action;
  const vaultKeyId = await computeVaultKeyId(secret);
  const key = await importHmacKey(secret);

  if (action === 'sign') {
    const check = validateClaim(body.claim);
    if (!check.valid || !check.claim) {
      return jsonResponse({ ok: false, error: check.error || 'Invalid claim.' }, 400);
    }

    const canonical = canonicalizeClaim(check.claim);
    const sigBuffer = await crypto.subtle.sign('HMAC', key, toArrayBuffer(canonical));
    const signature = bytesToBase64Url(sigBuffer);
    const receiptId = `rcpt_${crypto.randomUUID().replace(/-/g, '').slice(0, 14)}`;

    const receipt: IntegrityReceipt = {
      receiptId,
      schemaVersion: '1.0',
      algorithm: 'HMAC-SHA256',
      vaultKeyId,
      claim: check.claim,
      signature,
    };

    return jsonResponse({ ok: true, receipt });
  }

  if (action === 'verify') {
    const rawReceipt = body.receipt as Partial<IntegrityReceipt> | undefined;
    if (!rawReceipt || typeof rawReceipt !== 'object' || typeof rawReceipt.signature !== 'string') {
      return jsonResponse(
        {
          ok: true,
          valid: false,
          reason: 'Receipt object or signature is missing.',
          verifiedAt: new Date().toISOString(),
        },
        200
      );
    }

    const check = validateClaim(rawReceipt.claim);
    if (!check.valid || !check.claim) {
      return jsonResponse({
        ok: true,
        valid: false,
        reason: `Malformed claim: ${check.error}`,
        verifiedAt: new Date().toISOString(),
      });
    }

    const sigBytes = base64UrlToArrayBuffer(rawReceipt.signature);
    if (!sigBytes) {
      return jsonResponse({
        ok: true,
        valid: false,
        reason: 'Signature is not valid Base64URL encoding.',
        verifiedAt: new Date().toISOString(),
      });
    }

    const canonical = canonicalizeClaim(check.claim);
    const matches = await crypto.subtle.verify('HMAC', key, sigBytes, toArrayBuffer(canonical));

    return jsonResponse({
      ok: true,
      valid: matches,
      vaultKeyId,
      reason: matches
        ? `Authentic HMAC-SHA256 signature verified against ${vaultKeyId}.`
        : 'Tamper detected: signature does not match claim contents or vault key.',
      verifiedAt: new Date().toISOString(),
    });
  }

  return jsonResponse({ ok: false, error: 'Unsupported action. Use "sign" or "verify".' }, 400);
};