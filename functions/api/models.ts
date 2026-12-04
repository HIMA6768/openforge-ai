interface Env {
  GROQ_API_KEY?: string;
  OPENROUTER_API_KEY?: string;
}

interface ModelCatalogItem {
  id: string;
  label: string;
  provider: 'auto' | 'groq' | 'openrouter';
  providerLabel: string;
  model: string;
  tier: 'trust_pool_free';
  available: boolean;
  description: string;
}

function hasSecret(value?: string | null): value is string {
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
  const openRouterReady = hasSecret(env.OPENROUTER_API_KEY);
  const vaultSealed = groqReady || openRouterReady;

  const models: ModelCatalogItem[] = [
    {
      id: 'auto',
      label: 'Auto (Nikash Trust Pool — 20B First)',
      provider: 'auto',
      providerLabel: 'Groq / OpenRouter',
      model: 'openai/gpt-oss-20b',
      tier: 'trust_pool_free',
      available: vaultSealed,
      description:
        'Routes Groq openai/gpt-oss-20b first for speed and TPM headroom, failing over to 120B and OpenRouter Free.',
    },
    {
      id: 'groq:openai/gpt-oss-20b',
      label: 'Groq • GPT-OSS 20B (Fast Strict JSON)',
      provider: 'groq',
      providerLabel: 'Groq',
      model: 'openai/gpt-oss-20b',
      tier: 'trust_pool_free',
      available: groqReady,
      description: 'Primary low-latency open-weight model with strict JSON schema support.',
    },
    {
      id: 'groq:openai/gpt-oss-120b',
      label: 'Groq • GPT-OSS 120B (Deep Reasoning)',
      provider: 'groq',
      providerLabel: 'Groq',
      model: 'openai/gpt-oss-120b',
      tier: 'trust_pool_free',
      available: groqReady,
      description: 'High-capacity failover model for complex edge-case synthesis.',
    },
    {
      id: 'openrouter:openrouter/free',
      label: 'OpenRouter • Free Auto Router',
      provider: 'openrouter',
      providerLabel: 'OpenRouter',
      model: 'openrouter/free',
      tier: 'trust_pool_free',
      available: openRouterReady,
      description: 'Zero-cost fallback router across free open-weight endpoints.',
    },
  ];

  return new Response(
    JSON.stringify({
      ok: true,
      brand: 'Nikash Tarka',
      vaultSealed,
      providers: {
        groq: groqReady,
        openrouter: openRouterReady,
      },
      defaultModelId: 'auto',
      models,
    }),
    {
      status: 200,
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'no-store',
      },
    }
  );
};