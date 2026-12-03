interface Env {
  GROQ_API_KEY?: string;
  OPENROUTER_API_KEY?: string;
  INTEGRITY_VAULT_SECRET?: string;
  APP_ENV?: string;
}

interface ModelCatalogItem {
  id: string;
  label: string;
  provider: 'auto' | 'groq' | 'openrouter';
  providerLabel: string;
  description: string;
  available: boolean;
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
  const groqReady = hasSecret(env.GROQ_API_KEY);
  const openrouterReady = hasSecret(env.OPENROUTER_API_KEY);
  const anyReady = groqReady || openrouterReady;

  const models: ModelCatalogItem[] = [
    {
      id: 'auto',
      label: 'Auto Failover (Trust Free Pool)',
      provider: 'auto',
      providerLabel: 'Groq / OpenRouter',
      description: 'Automatically routes to fastest healthy open-weight provider',
      available: anyReady,
    },
    {
      id: 'groq:openai/gpt-oss-20b',
      label: 'GPT-OSS 20B (Groq Fast)',
      provider: 'groq',
      providerLabel: 'Groq',
      description: 'Low-latency open-weight reasoning model on Groq free tier',
      available: groqReady,
    },
    {
      id: 'groq:llama-3.3-70b-versatile',
      label: 'Llama 3.3 70B Versatile (Groq)',
      provider: 'groq',
      providerLabel: 'Groq',
      description: 'High-capability 70B open-weight model with automatic fallback',
      available: groqReady,
    },
    {
      id: 'openrouter:openrouter/free',
      label: 'OpenRouter Free Auto-Router',
      provider: 'openrouter',
      providerLabel: 'OpenRouter',
      description: 'Self-healing router across active $0 open-weight models',
      available: openrouterReady,
    },
  ];

  return jsonResponse({
    ok: true,
    environment: env.APP_ENV || 'production',
    vaultSealed: hasSecret(env.INTEGRITY_VAULT_SECRET),
    providers: {
      groq: groqReady,
      openrouter: openrouterReady,
    },
    models,
  });
};