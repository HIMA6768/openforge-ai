export type ByokPersistenceMode = 'device' | 'session';

const DEVICE_STORAGE_KEY = 'nikash_byok_device_v1';
const SESSION_STORAGE_KEY = 'nikash_byok_session_v1';
const PKCE_VERIFIER_KEY = 'nikash_openrouter_pkce_verifier';
const PKCE_MODE_KEY = 'nikash_openrouter_pkce_mode';

export interface StoredByokPayload<T> {
  mode: ByokPersistenceMode;
  config: T;
}

export interface OpenRouterOAuthResult {
  ok: boolean;
  key?: string;
  mode: ByokPersistenceMode;
  error?: string;
}

let inFlightOAuthExchange: Promise<OpenRouterOAuthResult | null> | null = null;

function toBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

async function createPkcePair(): Promise<{ verifier: string; challenge: string }> {
  const randomBytes = new Uint8Array(32);
  crypto.getRandomValues(randomBytes);
  const verifier = toBase64Url(randomBytes);
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier));
  const challenge = toBase64Url(new Uint8Array(digest));
  return { verifier, challenge };
}

function extractOAuthCodeFromUrl(): string | null {
  const searchParams = new URLSearchParams(window.location.search);
  const fromSearch = searchParams.get('code');
  if (fromSearch) return fromSearch;

  // Fallback if provider appended ?code= after hash
  const hashQueryIdx = window.location.hash.indexOf('?');
  if (hashQueryIdx !== -1) {
    const hashParams = new URLSearchParams(window.location.hash.slice(hashQueryIdx + 1));
    return hashParams.get('code');
  }
  return null;
}

/**
 * Synchronous check used on initial render so App.tsx opens Studio directly
 * instead of flashing the Landing Page during an OpenRouter OAuth return.
 */
export function hasPendingOpenRouterCallback(): boolean {
  try {
    return Boolean(
      extractOAuthCodeFromUrl() && window.sessionStorage.getItem(PKCE_VERIFIER_KEY)
    );
  } catch {
    return false;
  }
}

export async function startOpenRouterPkce(mode: ByokPersistenceMode): Promise<void> {
  const { verifier, challenge } = await createPkcePair();
  window.sessionStorage.setItem(PKCE_VERIFIER_KEY, verifier);
  window.sessionStorage.setItem(PKCE_MODE_KEY, mode);

  // Clean origin + pathname (no #hash) so OpenRouter appends ?code=... reliably
  const callbackUrl = `${window.location.origin}${window.location.pathname}`;
  const authUrl = new URL('https://openrouter.ai/auth');
  authUrl.searchParams.set('callback_url', callbackUrl);
  authUrl.searchParams.set('code_challenge', challenge);
  authUrl.searchParams.set('code_challenge_method', 'S256');

  window.location.assign(authUrl.toString());
}

/**
 * StrictMode-safe OAuth code exchange: caches the single in-flight promise so
 * double-invoked React effects both receive the exchanged key instead of losing it.
 */
export function consumeOpenRouterCallback(): Promise<OpenRouterOAuthResult | null> {
  if (inFlightOAuthExchange) {
    return inFlightOAuthExchange;
  }

  const code = extractOAuthCodeFromUrl();
  const verifier = window.sessionStorage.getItem(PKCE_VERIFIER_KEY);
  if (!code || !verifier) {
    return Promise.resolve(null);
  }

  const storedMode = window.sessionStorage.getItem(PKCE_MODE_KEY);
  const mode: ByokPersistenceMode = storedMode === 'session' ? 'session' : 'device';

  window.sessionStorage.removeItem(PKCE_VERIFIER_KEY);
  window.sessionStorage.removeItem(PKCE_MODE_KEY);

  // Move URL cleanly to #studio immediately
  const cleanUrl = `${window.location.pathname}#studio`;
  window.history.replaceState(null, '', cleanUrl);

  inFlightOAuthExchange = (async (): Promise<OpenRouterOAuthResult> => {
    try {
      const response = await fetch('https://openrouter.ai/api/v1/auth/keys', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          code,
          code_verifier: verifier,
          code_challenge_method: 'S256',
        }),
      });

      const data = (await response.json()) as { key?: string; error?: { message?: string } };
      if (!response.ok || !data.key) {
        return {
          ok: false,
          mode,
          error: data.error?.message || `OpenRouter key exchange failed (${response.status}).`,
        };
      }

      return { ok: true, key: data.key, mode };
    } catch (err) {
      return {
        ok: false,
        mode,
        error: err instanceof Error ? err.message : 'Network error during OpenRouter OAuth exchange.',
      };
    }
  })();

  return inFlightOAuthExchange;
}

export function detectProviderFromKey(rawKey: string): 'groq' | 'openrouter' | null {
  const key = rawKey.trim();
  if (key.startsWith('gsk_')) return 'groq';
  if (key.startsWith('sk-or-')) return 'openrouter';
  return null;
}

export function maskApiKey(rawKey: string): string {
  const trimmed = rawKey.trim();
  if (trimmed.length <= 6) return '••••';
  return `••••${trimmed.slice(-4)}`;
}

export function saveByokToStorage<T>(config: T, mode: ByokPersistenceMode): void {
  try {
    if (mode === 'device') {
      window.localStorage.setItem(DEVICE_STORAGE_KEY, JSON.stringify(config));
      window.sessionStorage.removeItem(SESSION_STORAGE_KEY);
    } else {
      window.sessionStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(config));
      window.localStorage.removeItem(DEVICE_STORAGE_KEY);
    }
  } catch {
    // Ignore private-mode storage errors
  }
}

export function loadByokFromStorage<T>(): StoredByokPayload<T> | null {
  try {
    const sessionRaw = window.sessionStorage.getItem(SESSION_STORAGE_KEY);
    if (sessionRaw) {
      return { mode: 'session', config: JSON.parse(sessionRaw) as T };
    }
    const deviceRaw = window.localStorage.getItem(DEVICE_STORAGE_KEY);
    if (deviceRaw) {
      return { mode: 'device', config: JSON.parse(deviceRaw) as T };
    }
  } catch {
    // Ignore malformed storage entries
  }
  return null;
}

export function clearByokStorage(): void {
  try {
    window.localStorage.removeItem(DEVICE_STORAGE_KEY);
    window.sessionStorage.removeItem(SESSION_STORAGE_KEY);
  } catch {
    // Ignore storage errors
  }
}