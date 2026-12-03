import type { CloudSessionUser, IntegrityClaim, IntegrityReceipt } from '@/types/ledger';
import type { TelemetryEvent } from '@/types/telemetry';

const CLOUD_SESSION_KEY = 'openforge_supabase_session_v1';

interface SupabaseConfig {
  url: string;
  anonKey: string;
}

function getSupabaseConfig(): SupabaseConfig | null {
  const rawUrl = (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.trim() || '';
  const rawKey = (import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined)?.trim() || '';

  if (
    !rawUrl.startsWith('https://') ||
    rawKey.length < 20 ||
    rawUrl.toLowerCase().includes('your_') ||
    rawKey.toLowerCase().includes('your_')
  ) {
    return null;
  }

  return {
    url: rawUrl.replace(/\/+$/, ''),
    anonKey: rawKey,
  };
}

export function isSupabaseConfigured(): boolean {
  return getSupabaseConfig() !== null;
}

export function loadStoredCloudSession(): CloudSessionUser | null {
  try {
    const raw = window.localStorage.getItem(CLOUD_SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<CloudSessionUser>;
    if (
      typeof parsed.id === 'string' &&
      typeof parsed.email === 'string' &&
      typeof parsed.accessToken === 'string'
    ) {
      return {
        id: parsed.id,
        email: parsed.email,
        accessToken: parsed.accessToken,
        refreshToken: typeof parsed.refreshToken === 'string' ? parsed.refreshToken : undefined,
      };
    }
    return null;
  } catch {
    return null;
  }
}

export function saveStoredCloudSession(user: CloudSessionUser | null): void {
  try {
    if (!user) {
      window.localStorage.removeItem(CLOUD_SESSION_KEY);
    } else {
      window.localStorage.setItem(CLOUD_SESSION_KEY, JSON.stringify(user));
    }
  } catch {
    // Ignore storage errors
  }
}

interface AuthResponse {
  access_token?: string;
  refresh_token?: string;
  user?: {
    id?: string;
    email?: string;
  };
  error_description?: string;
  msg?: string;
  message?: string;
}

export async function supabaseSignIn(
  email: string,
  password: string
): Promise<{ ok: true; user: CloudSessionUser } | { ok: false; error: string }> {
  const cfg = getSupabaseConfig();
  if (!cfg) {
    return {
      ok: false,
      error: 'Supabase is not configured (set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY).',
    };
  }

  try {
    const res = await fetch(`${cfg.url}/auth/v1/token?grant_type=password`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        apikey: cfg.anonKey,
      },
      body: JSON.stringify({ email: email.trim(), password }),
    });

    const data = (await res.json()) as AuthResponse;
    if (!res.ok || !data.access_token || !data.user?.id) {
      return {
        ok: false,
        error:
          data.error_description ||
          data.msg ||
          data.message ||
          `Sign-in failed (HTTP ${res.status}).`,
      };
    }

    const user: CloudSessionUser = {
      id: data.user.id,
      email: data.user.email || email.trim(),
      accessToken: data.access_token,
      refreshToken: data.refresh_token,
    };
    saveStoredCloudSession(user);
    return { ok: true, user };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Network error during Supabase sign-in.',
    };
  }
}

export async function supabaseSignUp(
  email: string,
  password: string
): Promise<
  | { ok: true; user: CloudSessionUser | null; message: string }
  | { ok: false; error: string }
> {
  const cfg = getSupabaseConfig();
  if (!cfg) {
    return {
      ok: false,
      error: 'Supabase is not configured (set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY).',
    };
  }

  try {
    const res = await fetch(`${cfg.url}/auth/v1/signup`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        apikey: cfg.anonKey,
      },
      body: JSON.stringify({ email: email.trim(), password }),
    });

    const data = (await res.json()) as AuthResponse;
    if (!res.ok) {
      return {
        ok: false,
        error:
          data.error_description ||
          data.msg ||
          data.message ||
          `Sign-up failed (HTTP ${res.status}).`,
      };
    }

    if (data.access_token && data.user?.id) {
      const user: CloudSessionUser = {
        id: data.user.id,
        email: data.user.email || email.trim(),
        accessToken: data.access_token,
        refreshToken: data.refresh_token,
      };
      saveStoredCloudSession(user);
      return { ok: true, user, message: 'Account created and signed in.' };
    }

    return {
      ok: true,
      user: null,
      message: 'Account created — check your email to confirm, then sign in.',
    };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Network error during Supabase sign-up.',
    };
  }
}

export async function supabaseSignOut(user: CloudSessionUser | null): Promise<void> {
  saveStoredCloudSession(null);
  const cfg = getSupabaseConfig();
  if (!cfg || !user) return;
  try {
    await fetch(`${cfg.url}/auth/v1/logout`, {
      method: 'POST',
      headers: {
        apikey: cfg.anonKey,
        Authorization: `Bearer ${user.accessToken}`,
      },
    });
  } catch {
    // Local session already cleared
  }
}

export async function pushReceiptToCloud(
  user: CloudSessionUser,
  receipt: IntegrityReceipt
): Promise<{ ok: boolean; error?: string }> {
  const cfg = getSupabaseConfig();
  if (!cfg) return { ok: false, error: 'Supabase not configured.' };

  try {
    const res = await fetch(
      `${cfg.url}/rest/v1/openforge_receipts?on_conflict=receipt_id`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          apikey: cfg.anonKey,
          Authorization: `Bearer ${user.accessToken}`,
          Prefer: 'resolution=ignore-duplicates,return=minimal',
        },
        body: JSON.stringify({
          receipt_id: receipt.receiptId,
          user_id: user.id,
          arena: receipt.claim.arena,
          challenge_id: receipt.claim.challengeId,
          challenge_title: receipt.claim.challengeTitle,
          score: receipt.claim.score,
          grade: receipt.claim.grade,
          workspace_hash: receipt.claim.workspaceHash,
          vault_key_id: receipt.vaultKeyId,
          signature: receipt.signature,
          claim_json: receipt.claim,
        }),
      }
    );

    if (!res.ok) {
      const detail = await res.text();
      return { ok: false, error: `Cloud receipt sync failed (${res.status}): ${detail.slice(0, 120)}` };
    }
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Network error syncing receipt.',
    };
  }
}

interface CloudReceiptRow {
  receipt_id: string;
  vault_key_id: string;
  signature: string;
  claim_json: IntegrityClaim;
}

export async function pullReceiptsFromCloud(
  user: CloudSessionUser
): Promise<{ ok: true; receipts: IntegrityReceipt[] } | { ok: false; error: string }> {
  const cfg = getSupabaseConfig();
  if (!cfg) return { ok: false, error: 'Supabase not configured.' };

  try {
    const res = await fetch(
      `${cfg.url}/rest/v1/openforge_receipts?select=receipt_id,vault_key_id,signature,claim_json&order=created_at.desc&limit=50`,
      {
        headers: {
          apikey: cfg.anonKey,
          Authorization: `Bearer ${user.accessToken}`,
        },
      }
    );

    if (!res.ok) {
      const detail = await res.text();
      return { ok: false, error: `Failed to fetch cloud receipts (${res.status}): ${detail.slice(0, 120)}` };
    }

    const rows = (await res.json()) as CloudReceiptRow[];
    const receipts: IntegrityReceipt[] = rows.map((row) => ({
      receiptId: row.receipt_id,
      schemaVersion: '1.0',
      algorithm: 'HMAC-SHA256',
      vaultKeyId: row.vault_key_id,
      claim: row.claim_json,
      signature: row.signature,
      syncedToCloud: true,
    }));

    return { ok: true, receipts };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Network error fetching cloud receipts.',
    };
  }
}

export async function pushTelemetrySnapshotToCloud(
  user: CloudSessionUser,
  sessionId: string,
  passRate: number,
  topWeakness: string | null,
  events: TelemetryEvent[]
): Promise<{ ok: boolean; error?: string }> {
  const cfg = getSupabaseConfig();
  if (!cfg) return { ok: false, error: 'Supabase not configured.' };

  try {
    const res = await fetch(
      `${cfg.url}/rest/v1/openforge_telemetry_snapshots?on_conflict=id`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          apikey: cfg.anonKey,
          Authorization: `Bearer ${user.accessToken}`,
          Prefer: 'resolution=merge-duplicates,return=minimal',
        },
        body: JSON.stringify({
          id: `${user.id}_${sessionId}`,
          user_id: user.id,
          session_id: sessionId,
          event_count: events.length,
          pass_rate: passRate,
          top_weakness: topWeakness,
          events_json: events.slice(0, 120),
          updated_at: new Date().toISOString(),
        }),
      }
    );

    if (!res.ok) {
      const detail = await res.text();
      return {
        ok: false,
        error: `Telemetry cloud sync failed (${res.status}): ${detail.slice(0, 120)}`,
      };
    }
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Network error syncing telemetry.',
    };
  }
}