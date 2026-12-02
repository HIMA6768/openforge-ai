interface Env {
  GROQ_API_KEY?: string;
  CEREBRAS_API_KEY?: string;
  OPENROUTER_API_KEY?: string;
}

interface ProviderConfig {
  id: 'groq' | 'cerebras' | 'openrouter';
  label: string;
  url: string;
  model: string;
  apiKey?: string;
  extraHeaders?: Record<string, string>;
  extraBody?: Record<string, unknown>;
}

interface DiagnosticPayload {
  message: string;
  readinessCheck: string;
  tip: string;
}

interface FailoverTrace {
  provider: string;
  model: string;
  reason: string;
}

interface ChatCompletionResponse {
  model?: string;
  choices?: Array<{
    message?: {
      content?: string | null;
    };
  }>;
}

const SYSTEM_PROMPT = [
  'You are the OpenForge AI Layer-1 Diagnostics Engine.',
  'Respond ONLY with a valid JSON object matching this exact schema:',
  '{"message":"short 1-2 sentence answer to the user prompt","readinessCheck":"1 short sentence confirming the open-weight relay is healthy","tip":"1 concise coding habit tip"}',
  'Do not wrap the JSON in markdown code fences. Do not add extra keys.',
].join(' ');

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

function cleanModelOutput(raw: string): string {
  const withoutThink = raw.replace(/<think>[\s\S]*?<\/think>/gi, '').trim();
  const fenced = withoutThink.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  return fenced ? fenced[1].trim() : withoutThink;
}

function validateDiagnosticPayload(rawText: string): {
  valid: boolean;
  data?: DiagnosticPayload;
  error?: string;
} {
  try {
    const cleaned = cleanModelOutput(rawText);
    const parsed: unknown = JSON.parse(cleaned);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return { valid: false, error: 'Output is not a JSON object.' };
    }

    const record = parsed as Record<string, unknown>;
    const message = typeof record.message === 'string' ? record.message.trim() : '';
    const readinessCheck =
      typeof record.readinessCheck === 'string' ? record.readinessCheck.trim() : '';
    const tip = typeof record.tip === 'string' ? record.tip.trim() : '';

    if (!message || !readinessCheck || !tip) {
      return {
        valid: false,
        error: 'Missing required non-empty string fields: message, readinessCheck, tip.',
      };
    }

    return {
      valid: true,
      data: { message, readinessCheck, tip },
    };
  } catch (err) {
    return {
      valid: false,
      error: err instanceof Error ? err.message : 'Invalid JSON syntax.',
    };
  }
}

async function extractErrorDetail(response: Response): Promise<string> {
  try {
    const text = await response.text();
    if (!text) return '';
    try {
      const parsed = JSON.parse(text) as { error?: { message?: string }; message?: string };
      const msg = parsed.error?.message || parsed.message || text;
      return msg.replace(/\s+/g, ' ').trim().slice(0, 140);
    } catch {
      return text.replace(/\s+/g, ' ').trim().slice(0, 140);
    }
  } catch {
    return '';
  }
}

async function callOpenAICompatible(
  provider: ProviderConfig,
  messages: Array<{ role: 'system' | 'user' | 'assistant'; content: string }>
): Promise<{ content: string; resolvedModel: string }> {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 20000);

  try {
    const response = await fetch(provider.url, {
      method: 'POST',
      signal: controller.signal,
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${provider.apiKey}`,
        ...(provider.extraHeaders || {}),
      },
      body: JSON.stringify({
        model: provider.model,
        temperature: 0.2,
        messages,
        ...(provider.extraBody || {}),
      }),
    });

    if (!response.ok) {
      const detail = await extractErrorDetail(response);
      throw new Error(
        `HTTP ${response.status} from ${provider.label}${detail ? `: ${detail}` : ''}`
      );
    }

    const payload = (await response.json()) as ChatCompletionResponse;
    const content = payload.choices?.[0]?.message?.content;
    if (!content || typeof content !== 'string') {
      throw new Error('Empty completion content returned by model.');
    }

    return {
      content,
      resolvedModel: payload.model || provider.model,
    };
  } finally {
    clearTimeout(timeoutId);
  }
}

export const onRequestPost: PagesFunction<Env> = async ({ request, env }) => {
  let userPrompt =
    'Confirm OpenForge AI relay connectivity and share one clean Python debugging tip.';

  try {
    const body = (await request.json()) as { prompt?: unknown };
    if (typeof body.prompt === 'string' && body.prompt.trim().length > 0) {
      userPrompt = body.prompt.trim().slice(0, 500);
    }
  } catch {
    // Allow empty POST body with default diagnostic prompt.
  }

  const allProviders: ProviderConfig[] = [
    {
      id: 'groq',
      label: 'Groq',
      url: 'https://api.groq.com/openai/v1/chat/completions',
      model: 'openai/gpt-oss-20b',
      apiKey: env.GROQ_API_KEY,
      extraBody: {
        max_completion_tokens: 1024,
        reasoning_effort: 'low',
      },
    },
    {
      id: 'cerebras',
      label: 'Cerebras',
      url: 'https://api.cerebras.ai/v1/chat/completions',
      model: 'llama3.1-8b',
      apiKey: env.CEREBRAS_API_KEY,
      extraBody: {
        max_tokens: 512,
      },
    },
    {
      id: 'openrouter',
      label: 'OpenRouter',
      url: 'https://openrouter.ai/api/v1/chat/completions',
      model: 'openrouter/free',
      apiKey: env.OPENROUTER_API_KEY,
      extraHeaders: {
        'HTTP-Referer': 'https://openforge-ai.pages.dev',
        'X-Title': 'OpenForge AI Stage 1 Relay',
      },
      extraBody: {
        max_tokens: 1024,
      },
    },
  ];

  const providerPool: ProviderConfig[] = allProviders.filter((p) =>
    hasSecret(p.apiKey)
  );

  if (providerPool.length === 0) {
    return jsonResponse(
      {
        ok: false,
        code: 'NO_PROVIDERS_CONFIGURED',
        error:
          'No free-tier AI provider keys are configured on the server yet. Add at least one key in .dev.vars (local) or Cloudflare Pages Secrets (production) during Batch 3.',
      },
      503
    );
  }

  const failoverTrace: FailoverTrace[] = [];

  for (const provider of providerPool) {
    const startedAt = Date.now();
    try {
      const initial = await callOpenAICompatible(provider, [
        { role: 'system', content: SYSTEM_PROMPT },
        { role: 'user', content: userPrompt },
      ]);

      const firstCheck = validateDiagnosticPayload(initial.content);
      if (firstCheck.valid && firstCheck.data) {
        return jsonResponse({
          ok: true,
          provider: provider.label,
          model: initial.resolvedModel,
          latencyMs: Date.now() - startedAt,
          repaired: false,
          failoverTrace,
          data: firstCheck.data,
        });
      }

      // Mandatory 1 automatic self-repair retry for malformed LLM JSON
      const repair = await callOpenAICompatible(provider, [
        { role: 'system', content: SYSTEM_PROMPT },
        { role: 'user', content: userPrompt },
        { role: 'assistant', content: initial.content },
        {
          role: 'user',
          content: `Your previous reply failed JSON validation (${firstCheck.error}). Return ONLY a valid raw JSON object with non-empty string keys "message", "readinessCheck", and "tip".`,
        },
      ]);

      const secondCheck = validateDiagnosticPayload(repair.content);
      if (secondCheck.valid && secondCheck.data) {
        return jsonResponse({
          ok: true,
          provider: provider.label,
          model: repair.resolvedModel,
          latencyMs: Date.now() - startedAt,
          repaired: true,
          failoverTrace,
          data: secondCheck.data,
        });
      }

      failoverTrace.push({
        provider: provider.label,
        model: repair.resolvedModel,
        reason: `Schema validation failed after self-repair: ${secondCheck.error}`,
      });
    } catch (err) {
      failoverTrace.push({
        provider: provider.label,
        model: provider.model,
        reason: err instanceof Error ? err.message : 'Upstream provider request failed.',
      });
    }
  }

  return jsonResponse(
    {
      ok: false,
      code: 'ALL_PROVIDERS_FAILED',
      error: 'All configured open-weight providers failed or timed out.',
      failoverTrace,
    },
    502
  );
};