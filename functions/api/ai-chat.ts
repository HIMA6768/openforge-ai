interface Env {
  GROQ_API_KEY?: string;
  OPENROUTER_API_KEY?: string;
}

interface CandidateProvider {
  id: 'groq' | 'openrouter' | 'custom';
  label: string;
  url: string;
  model: string;
  apiKey: string;
  extraHeaders?: Record<string, string>;
  extraBody?: Record<string, unknown>;
}

interface StudioAiPayload {
  summary: string;
  findings: string[];
  nextAction: string;
}

interface FailoverTraceItem {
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

const STUDIO_SYSTEM_PROMPT = [
  'You are the Nikash Tarka Layer-1 Studio Assistant for Python learners.',
  'Be concise, technically accurate, and never invent code behavior.',
  'Respond ONLY with a valid raw JSON object matching this exact schema:',
  '{"summary":"1-3 concise sentences answering the learner directly","findings":["short observation 1","short observation 2"],"nextAction":"1 concrete coding step to try next"}',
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

function cleanModelOutput(raw: string): string {
  const withoutThink = raw.replace(/<think>[\s\S]*?<\/think>/gi, '').trim();
  const fenced = withoutThink.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  return fenced ? fenced[1].trim() : withoutThink;
}

function validateStudioPayload(rawText: string): {
  valid: boolean;
  data?: StudioAiPayload;
  error?: string;
} {
  try {
    const cleaned = cleanModelOutput(rawText);
    const parsed: unknown = JSON.parse(cleaned);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return { valid: false, error: 'Output is not a JSON object.' };
    }

    const record = parsed as Record<string, unknown>;
    const summary = typeof record.summary === 'string' ? record.summary.trim() : '';
    const nextAction = typeof record.nextAction === 'string' ? record.nextAction.trim() : '';
    const rawFindings = Array.isArray(record.findings) ? record.findings : [];
    const findings = rawFindings
      .filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
      .map((item) => item.trim())
      .slice(0, 5);

    if (!summary || !nextAction || findings.length === 0) {
      return {
        valid: false,
        error:
          'Required fields missing: non-empty "summary", "nextAction", and at least one item in "findings".',
      };
    }

    return {
      valid: true,
      data: { summary, findings, nextAction },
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

async function callProvider(
  provider: CandidateProvider,
  messages: Array<{ role: 'system' | 'user' | 'assistant'; content: string }>
): Promise<{ content: string; resolvedModel: string }> {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 22000);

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

function buildCustomEndpointUrl(rawBase: string): string | null {
  const trimmed = rawBase.trim().replace(/\/+$/, '');
  if (!trimmed.startsWith('https://')) {
    return null;
  }
  try {
    const parsed = new URL(trimmed);
    if (
      parsed.hostname === 'localhost' ||
      parsed.hostname === '127.0.0.1' ||
      parsed.hostname.endsWith('.local')
    ) {
      return null;
    }
    return trimmed.endsWith('/chat/completions')
      ? trimmed
      : `${trimmed}/chat/completions`;
  } catch {
    return null;
  }
}

function buildTrustPool(env: Env, selectedModel: string): CandidateProvider[] {
  const candidates: CandidateProvider[] = [];

  const groqFast: CandidateProvider | null = hasSecret(env.GROQ_API_KEY)
    ? {
        id: 'groq',
        label: 'Groq',
        url: 'https://api.groq.com/openai/v1/chat/completions',
        model: 'openai/gpt-oss-20b',
        apiKey: env.GROQ_API_KEY.trim(),
        extraBody: {
          max_completion_tokens: 1024,
          reasoning_effort: 'low',
        },
      }
    : null;

  const groq70b: CandidateProvider | null = hasSecret(env.GROQ_API_KEY)
    ? {
        id: 'groq',
        label: 'Groq',
        url: 'https://api.groq.com/openai/v1/chat/completions',
        model: 'llama-3.3-70b-versatile',
        apiKey: env.GROQ_API_KEY.trim(),
        extraBody: {
          max_completion_tokens: 1024,
        },
      }
    : null;

  const openRouterFree: CandidateProvider | null = hasSecret(env.OPENROUTER_API_KEY)
    ? {
        id: 'openrouter',
        label: 'OpenRouter',
        url: 'https://openrouter.ai/api/v1/chat/completions',
        model: 'openrouter/free',
        apiKey: env.OPENROUTER_API_KEY.trim(),
        extraHeaders: {
          'HTTP-Referer': 'https://openforge-ai.pages.dev',
          'X-Title': 'Nikash Tarka Studio',
        },
        extraBody: {
          max_tokens: 1024,
        },
      }
    : null;

  if (selectedModel === 'groq:llama-3.3-70b-versatile') {
    if (groq70b) candidates.push(groq70b);
    if (groqFast) candidates.push(groqFast);
    if (openRouterFree) candidates.push(openRouterFree);
    return candidates;
  }

  if (selectedModel === 'openrouter:openrouter/free') {
    if (openRouterFree) candidates.push(openRouterFree);
    if (groqFast) candidates.push(groqFast);
    return candidates;
  }

  // Default ('auto' or 'groq:openai/gpt-oss-20b')
  if (groqFast) candidates.push(groqFast);
  if (openRouterFree) candidates.push(openRouterFree);
  if (groq70b) candidates.push(groq70b);
  return candidates;
}

export const onRequestPost: PagesFunction<Env> = async ({ request, env }) => {
  let prompt = '';
  let selectedModel = 'auto';
  let activeFilePath = '';
  let activeFileContent = '';

  try {
    const body = (await request.json()) as {
      prompt?: unknown;
      modelId?: unknown;
      activeFilePath?: unknown;
      activeFileContent?: unknown;
    };
    if (typeof body.prompt === 'string') {
      prompt = body.prompt.trim().slice(0, 1200);
    }
    if (typeof body.modelId === 'string' && body.modelId.trim()) {
      selectedModel = body.modelId.trim().slice(0, 100);
    }
    if (typeof body.activeFilePath === 'string') {
      activeFilePath = body.activeFilePath.trim().slice(0, 180);
    }
    if (typeof body.activeFileContent === 'string') {
      activeFileContent = body.activeFileContent.slice(0, 6000);
    }
  } catch {
    return jsonResponse({ ok: false, error: 'Invalid JSON request payload.' }, 400);
  }

  if (!prompt) {
    return jsonResponse({ ok: false, error: 'Prompt cannot be empty.' }, 400);
  }

  // Optional session-only Learner BYOK via headers (never persisted or logged)
  const byokKey = request.headers.get('X-OpenForge-BYOK-Key')?.trim() || '';
  const byokProvider = request.headers.get('X-OpenForge-BYOK-Provider')?.trim() || '';
  const byokModel = request.headers.get('X-OpenForge-BYOK-Model')?.trim() || '';
  const byokBaseUrl = request.headers.get('X-OpenForge-BYOK-BaseUrl')?.trim() || '';

  const isByok = byokKey.length > 0;
  let candidates: CandidateProvider[] = [];

  if (isByok) {
    if (byokProvider === 'groq') {
      candidates = [
        {
          id: 'groq',
          label: 'Groq (BYOK)',
          url: 'https://api.groq.com/openai/v1/chat/completions',
          model: byokModel || 'openai/gpt-oss-20b',
          apiKey: byokKey,
          extraBody: { max_completion_tokens: 1024 },
        },
      ];
    } else if (byokProvider === 'openrouter') {
      candidates = [
        {
          id: 'openrouter',
          label: 'OpenRouter (BYOK)',
          url: 'https://openrouter.ai/api/v1/chat/completions',
          model: byokModel || 'openrouter/free',
          apiKey: byokKey,
          extraHeaders: {
            'HTTP-Referer': 'https://openforge-ai.pages.dev',
            'X-Title': 'Nikash Tarka Studio (BYOK)',
          },
          extraBody: { max_tokens: 1024 },
        },
      ];
    } else if (byokProvider === 'custom') {
      const safeUrl = buildCustomEndpointUrl(byokBaseUrl);
      if (!safeUrl || !byokModel) {
        return jsonResponse(
          {
            ok: false,
            error: 'Custom BYOK requires a public https:// base URL and a model ID.',
          },
          400
        );
      }
      candidates = [
        {
          id: 'custom',
          label: 'Custom OpenAI-Compatible (BYOK)',
          url: safeUrl,
          model: byokModel,
          apiKey: byokKey,
          extraBody: { max_tokens: 1024 },
        },
      ];
    } else {
      return jsonResponse({ ok: false, error: 'Unsupported BYOK provider.' }, 400);
    }
  } else {
    candidates = buildTrustPool(env, selectedModel);
  }

  if (candidates.length === 0) {
    return jsonResponse(
      {
        ok: false,
        code: 'NO_PROVIDERS_CONFIGURED',
        error: 'No server AI providers are configured. Check Cloudflare Pages secrets or enable BYOK.',
      },
      503
    );
  }

  const composedUserPrompt = activeFilePath
    ? [
        `Active File: ${activeFilePath}`,
        '```python',
        activeFileContent,
        '```',
        `Learner Request: ${prompt}`,
      ].join('\n')
    : prompt;

  const failoverTrace: FailoverTraceItem[] = [];
  const keySource: 'trust_pool' | 'learner_byok' = isByok ? 'learner_byok' : 'trust_pool';

  for (const provider of candidates) {
    const startedAt = Date.now();
    try {
      const initial = await callProvider(provider, [
        { role: 'system', content: STUDIO_SYSTEM_PROMPT },
        { role: 'user', content: composedUserPrompt },
      ]);

      const firstCheck = validateStudioPayload(initial.content);
      if (firstCheck.valid && firstCheck.data) {
        return jsonResponse({
          ok: true,
          provider: provider.label,
          model: initial.resolvedModel,
          keySource,
          latencyMs: Date.now() - startedAt,
          repaired: false,
          failoverTrace,
          data: firstCheck.data,
        });
      }

      // Mandatory 1 automatic self-repair retry on malformed JSON
      const repair = await callProvider(provider, [
        { role: 'system', content: STUDIO_SYSTEM_PROMPT },
        { role: 'user', content: composedUserPrompt },
        { role: 'assistant', content: initial.content },
        {
          role: 'user',
          content: `Your previous reply failed JSON validation (${firstCheck.error}). Return ONLY a valid raw JSON object with non-empty "summary" (string), "findings" (array of 1-5 strings), and "nextAction" (string).`,
        },
      ]);

      const secondCheck = validateStudioPayload(repair.content);
      if (secondCheck.valid && secondCheck.data) {
        return jsonResponse({
          ok: true,
          provider: provider.label,
          model: repair.resolvedModel,
          keySource,
          latencyMs: Date.now() - startedAt,
          repaired: true,
          failoverTrace,
          data: secondCheck.data,
        });
      }

      failoverTrace.push({
        provider: provider.label,
        model: repair.resolvedModel,
        reason: `JSON schema validation failed after auto-repair: ${secondCheck.error}`,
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
      keySource,
      error: isByok
        ? 'Your BYOK provider call failed. Verify your key, model ID, or endpoint URL.'
        : 'All configured Trust free-pool providers failed or timed out.',
      failoverTrace,
    },
    502
  );
};