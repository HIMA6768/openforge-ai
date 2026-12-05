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
  const timeoutId = setTimeout(() => controller.abort(), 45000);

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
    const embeddedErr = (payload as { error?: { message?: string } }).error?.message;
    if (embeddedErr) throw new Error(embeddedErr);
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
        extraBody: { max_tokens: 4096, reasoning: { effort: 'minimal' }, provider: { sort: 'throughput' } },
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
          extraBody: { max_completion_tokens: 4096, reasoning_effort: 'low' },
        },
      ];
      const requestedGroqModel = byokModel || 'openai/gpt-oss-20b';
      const groqPool = [
        { model: 'openai/gpt-oss-20b', label: 'Groq (BYOK - GPT-OSS 20B)' },
        { model: 'openai/gpt-oss-120b', label: 'Groq (BYOK - GPT-OSS 120B)' },
        { model: 'qwen/qwen3.8-27b', label: 'Groq (BYOK - Qwen 3.8 27B)' },
      ];
      if (groqPool.some((m) => m.model === requestedGroqModel)) {
        const ordered = [
          { model: requestedGroqModel, label: 'Groq (BYOK - ' + requestedGroqModel + ')' },
          ...groqPool.filter((m) => m.model !== requestedGroqModel),
        ];
        candidates = ordered.map((m) => ({ ...candidates[0], model: m.model, label: m.label, extraBody: { max_completion_tokens: 4096, reasoning_effort: m.model.startsWith('qwen/') ? 'none' : 'low' } }));
      }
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
          extraBody: { max_tokens: 4096, reasoning: { effort: 'minimal' }, provider: { sort: 'throughput' } },
        },
      ];
      const requestedOrModel = byokModel || 'openrouter/free';
      if (requestedOrModel === 'openrouter/free' || requestedOrModel.endsWith(':free')) {
        const freePool = [
          { model: 'nvidia/nemotron-3.5-lightning:free', label: 'OpenRouter (BYOK - Nemotron 3.5 Lightning)' },
          { model: 'baidu/ernie-5.5-flash-preview:free', label: 'OpenRouter (BYOK - ERNIE 5.5 Flash)' },
          { model: 'recursive/flint-v1.1:free', label: 'OpenRouter (BYOK - Flint 1.1)' },
          { model: 'google/gemma-4-26b-a4b-it:free', label: 'OpenRouter (BYOK - Gemma 4 26B)' },
          { model: 'openrouter/free', label: 'OpenRouter (BYOK - Free Auto)' },
        ];
        const ordered = requestedOrModel === 'openrouter/free'
          ? freePool
          : [{ model: requestedOrModel, label: 'OpenRouter (BYOK - ' + requestedOrModel + ')' }, ...freePool.filter((m) => m.model !== requestedOrModel)];
        candidates = ordered.map((m) => ({ ...candidates[0], model: m.model, label: m.label }));
      }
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
    return jsonResponse(
      {
        ok: false,
        code: 'BYOK_REQUIRED',
        error:
          'Trust Pool is disabled. Open BYOK Settings and connect your own API key (Groq free tier recommended).',
      },
      401
    );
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

  const excludeModelsRaw = request.headers.get('X-OpenForge-Exclude-Models')?.trim() || '';
  if (excludeModelsRaw && candidates.length > 1) {
    const excludedSet = new Set(
      excludeModelsRaw.split(',').map((m) => m.trim()).filter(Boolean)
    );
    const healthy = candidates.filter((c) => !excludedSet.has(c.model));
    if (healthy.length > 0) {
      candidates = healthy;
    }
  }
  const reasoningOverride = request.headers.get('X-OpenForge-Reasoning-Override')?.trim();
  if (reasoningOverride === 'none' || reasoningOverride === 'minimal') {
    candidates = candidates.map((c) => ({
      ...c,
      extraBody: {
        ...(c.extraBody || {}),
        ...(c.id === 'groq'
          ? { reasoning_effort: c.model.startsWith('qwen/') ? 'none' : 'low' }
          : c.id === 'openrouter'
            ? { reasoning: { effort: 'minimal' } }
            : {}),
      },
    }));
  }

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