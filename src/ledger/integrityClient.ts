import type {
  IntegrityClaim,
  IntegrityReceipt,
  IntegrityVerifyResult,
} from '@/types/ledger';

const LOCAL_RECEIPTS_KEY = 'openforge_integrity_receipts_v1';
const MAX_LOCAL_RECEIPTS = 50;

function toArrayBuffer(text: string): ArrayBuffer {
  const encoded = new TextEncoder().encode(text);
  const copy = new Uint8Array(encoded.byteLength);
  copy.set(encoded);
  return copy.buffer;
}

/**
 * Deterministically hashes all virtual workspace files (sorted by path)
 * into a 64-char SHA-256 hex digest using browser-native Web Crypto.
 */
export async function computeWorkspaceHash(
  files: Record<string, string>
): Promise<string> {
  const sortedPaths = Object.keys(files).sort();
  const canonicalPayload = sortedPaths
    .map((path) => `${path}\n${files[path] ?? ''}`)
    .join('\n---OPENFORGE-FILE-BOUNDARY---\n');

  const digest = await crypto.subtle.digest('SHA-256', toArrayBuffer(canonicalPayload));
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export function loadLocalReceipts(): IntegrityReceipt[] {
  try {
    const raw = window.localStorage.getItem(LOCAL_RECEIPTS_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is IntegrityReceipt =>
        Boolean(item) &&
        typeof item === 'object' &&
        typeof (item as IntegrityReceipt).receiptId === 'string' &&
        typeof (item as IntegrityReceipt).signature === 'string'
    );
  } catch {
    return [];
  }
}

export function saveLocalReceipts(receipts: IntegrityReceipt[]): void {
  try {
    window.localStorage.setItem(
      LOCAL_RECEIPTS_KEY,
      JSON.stringify(receipts.slice(0, MAX_LOCAL_RECEIPTS))
    );
  } catch {
    // Ignore storage quota errors
  }
}

export async function signIntegrityClaim(
  claim: IntegrityClaim
): Promise<{ ok: true; receipt: IntegrityReceipt } | { ok: false; error: string }> {
  try {
    const response = await fetch('/api/integrity-ledger', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'sign', claim }),
    });
    const data = (await response.json()) as {
      ok?: boolean;
      receipt?: IntegrityReceipt;
      error?: string;
    };

    if (!response.ok || !data.ok || !data.receipt) {
      return {
        ok: false,
        error: data.error || `Ledger signing failed (HTTP ${response.status}).`,
      };
    }

    return { ok: true, receipt: data.receipt };
  } catch (err) {
    return {
      ok: false,
      error:
        err instanceof Error
          ? err.message
          : 'Network error contacting /api/integrity-ledger.',
    };
  }
}

export async function verifyIntegrityReceiptApi(
  receipt: unknown
): Promise<IntegrityVerifyResult> {
  try {
    const response = await fetch('/api/integrity-ledger', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'verify', receipt }),
    });
    const data = (await response.json()) as {
      ok?: boolean;
      valid?: boolean;
      reason?: string;
      vaultKeyId?: string;
      verifiedAt?: string;
      error?: string;
    };

    if (!response.ok || !data.ok) {
      return {
        valid: false,
        reason: data.error || `Verification failed (HTTP ${response.status}).`,
        verifiedAt: new Date().toISOString(),
      };
    }

    return {
      valid: Boolean(data.valid),
      reason: data.reason || (data.valid ? 'Verified.' : 'Signature mismatch.'),
      vaultKeyId: data.vaultKeyId,
      verifiedAt: data.verifiedAt || new Date().toISOString(),
    };
  } catch (err) {
    return {
      valid: false,
      reason:
        err instanceof Error
          ? err.message
          : 'Network error contacting /api/integrity-ledger.',
      verifiedAt: new Date().toISOString(),
    };
  }
}