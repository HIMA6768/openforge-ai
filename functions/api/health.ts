interface Env {
  GROQ_API_KEY?: string;
  CEREBRAS_API_KEY?: string;
  OPENROUTER_API_KEY?: string;
  INTEGRITY_VAULT_SECRET?: string;
  APP_ENV?: string;
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
    },
  });
}

function hasSecret(value?: string): boolean {
  if (!value) return false;
  const trimmed = value.trim();
  const lower = trimmed.toLowerCase();
  return (
    trimmed.length > 8 &&
    !lower.startsWith('your_') &&
    !lower.startsWith('replace_with_') &&
    !lower.startsWith('paste_your_')
  );
}

export const onRequestGet: PagesFunction<Env> = async ({ env }) => {
  const providers = {
    groq: hasSecret(env.GROQ_API_KEY),
    cerebras: hasSecret(env.CEREBRAS_API_KEY),
    openrouter: hasSecret(env.OPENROUTER_API_KEY),
  };

  const activeProviderCount = Object.values(providers).filter(Boolean).length;

  return jsonResponse({
    status: 'ok',
    architecture: 'layer-1-non-profit-dpi',
    budgetTier: '$0.00/mo',
    environment: env.APP_ENV || 'production',
    timestamp: new Date().toISOString(),
    vaultSealed: hasSecret(env.INTEGRITY_VAULT_SECRET),
    providers,
    activeProviderCount,
  });
};