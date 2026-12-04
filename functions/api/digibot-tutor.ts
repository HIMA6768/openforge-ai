import { buildRateLimitResponse, checkTrustPoolRateLimit } from './_rateLimit';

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

interface ChatTurn {
  role: 'user' | 'assistant';
  content: string;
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

function getDynamicReferer(request: Request): string {
  try {
    return new URL(request.url).origin;
  } catch {
    return 'https://openforge-ai.pages.dev';
  }
}

function buildCustomEndpointUrl(rawBase: string): string | null {
  const trimmed = rawBase.trim().replace(/\/+$/, '');
  if (!trimmed.startsWith('https://')) return null;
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

function cleanTutorReply(raw: string): string {
  return raw.replace(/<think>[\s\S]*?<\/think>/gi, '').trim();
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
  const timeoutId = setTimeout(() => controller.abort(), 24000);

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
        temperature: 0.35,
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
      throw new Error('Empty completion content returned by tutor model.');
    }

    return {
      content: cleanTutorReply(content),
      resolvedModel: payload.model || provider.model,
    };
  } finally {
    clearTimeout(timeoutId);
  }
}

function buildTrustPool(
  env: Env,
  selectedModel: string,
  referer: string
): CandidateProvider[] {
  const groq20b: CandidateProvider | null = hasSecret(env.GROQ_API_KEY)
    ? {
        id: 'groq',
        label: 'Groq',
        url: 'https://api.groq.com/openai/v1/chat/completions',
        model: 'openai/gpt-oss-20b',
        apiKey: env.GROQ_API_KEY.trim(),
        extraBody: { max_completion_tokens: 900, reasoning_effort: 'low' },
      }
    : null;

  const groq120b: CandidateProvider | null = hasSecret(env.GROQ_API_KEY)
    ? {
        id: 'groq',
        label: 'Groq',
        url: 'https://api.groq.com/openai/v1/chat/completions',
        model: 'openai/gpt-oss-120b',
        apiKey: env.GROQ_API_KEY.trim(),
        extraBody: { max_completion_tokens: 900, reasoning_effort: 'low' },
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
          'HTTP-Referer': referer,
          'X-Title': 'Nikash Tarka Digibot Tutor',
        },
        extraBody: { max_tokens: 900 },
      }
    : null;

  const candidates: CandidateProvider[] = [];
  if (selectedModel === 'openrouter:openrouter/free') {
    if (openRouterFree) candidates.push(openRouterFree);
    if (groq20b) candidates.push(groq20b);
    if (groq120b) candidates.push(groq120b);
    return candidates;
  }
  if (selectedModel === 'groq:openai/gpt-oss-120b') {
    if (groq120b) candidates.push(groq120b);
    if (groq20b) candidates.push(groq20b);
    if (openRouterFree) candidates.push(openRouterFree);
    return candidates;
  }

  if (groq20b) candidates.push(groq20b);
  if (groq120b) candidates.push(groq120b);
  if (openRouterFree) candidates.push(openRouterFree);
  return candidates;
}

const DIGIBOT_SYSTEM_PROMPT = [
  'You are Digibot, the Socratic Engineering Tutor inside Nikash Tarka (নিকাশ তর্ক).',
  'Your mission is to guide students to discover bugs, invariants, and edge cases themselves.',
  'STRICT SOCRATIC RULES:',
  '1. NEVER write or paste the full working solution code or direct drop-in patch.',
  '2. Keep replies compact (3-6 sentences or 3 concise bullets).',
  '3. Reference the learner’s actual file names, failing test names, or traceback line when provided.',
  '4. End with ONE sharp guiding question that points the student toward the exact invariant or boundary condition to test next.',
  '5. Stay strictly focused on software engineering, debugging, algorithms, and AI guardrails.',
].join('\n');

export const onRequestPost: PagesFunction<Env> = async ({ request, env }) => {
  let message = '';
  let history: ChatTurn[] = [];
  let selectedModel = 'auto';
  let workspaceContext = '';

  try {
    const body = (await request.json()) as {
      message?: unknown;
      history?: unknown;
      modelId?: unknown;
      workspaceContext?: unknown;
      context?: unknown;
    };

    if (typeof body.message === 'string') {
      message = body.message.trim().slice(0, 1200);
    }
    if (typeof body.modelId === 'string' && body.modelId.trim()) {
      selectedModel = body.modelId.trim().slice(0, 100);
    }
    if (Array.isArray(body.history)) {
      history = body.history
        .filter(
          (item): item is ChatTurn =>
            Boolean(item) &&
            typeof item === 'object' &&
            ((item as ChatTurn).role === 'user' || (item as ChatTurn).role === 'assistant') &&
            typeof (item as ChatTurn).content === 'string'
        )
        .slice(-6)
        .map((turn) => ({
          role: turn.role,
          content: turn.content.trim().slice(0, 800),
        }));
    }

    const rawCtx = body.workspaceContext ?? body.context;
    if (typeof rawCtx === 'string') {
      workspaceContext = rawCtx.slice(0, 2800);
    } else if (rawCtx && typeof rawCtx === 'object') {
      workspaceContext = JSON.stringify(rawCtx).slice(0, 2800);
    }
  } catch {
    return jsonResponse({ ok: false, error: 'Invalid JSON request payload.' }, 400);
  }

  if (!message) {
    return jsonResponse({ ok: false, error: 'Message cannot be empty.' }, 400);
  }

  const byokKey = request.headers.get('X-OpenForge-BYOK-Key')?.trim() || '';
  const byokProvider = request.headers.get('X-OpenForge-BYOK-Provider')?.trim() || '';
  const byokModel = request.headers.get('X-OpenForge-BYOK-Model')?.trim() || '';
  const byokBaseUrl = request.headers.get('X-OpenForge-BYOK-BaseUrl')?.trim() || '';

  const isByok = byokKey.length > 0;
  const rateCheck = checkTrustPoolRateLimit(request, 'digibot_tutor', isByok);
  if (!rateCheck.allowed) {
    return buildRateLimitResponse(rateCheck);
  }

  const referer = getDynamicReferer(request);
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
          extraBody: { max_completion_tokens: 900 },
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
            'HTTP-Referer': referer,
            'X-Title': 'Nikash Tarka Digibot Tutor (BYOK)',
          },
          extraBody: { max_tokens: 900 },
        },
      ];
    } else if (byokProvider === 'custom') {
      const safeUrl = buildCustomEndpointUrl(byokBaseUrl);
      if (!safeUrl || !byokModel) {
        return jsonResponse(
          { ok: false, error: 'Custom BYOK requires a public https:// base URL and model ID.' },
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
          extraBody: { max_tokens: 900 },
        },
      ];
    } else {
      return jsonResponse({ ok: false, error: 'Unsupported BYOK provider.' }, 400);
    }
  } else {
    candidates = buildTrustPool(env, selectedModel, referer);
  }

  if (candidates.length === 0) {
    return jsonResponse(
      { ok: false, code: 'NO_PROVIDERS_CONFIGURED', error: 'No AI providers configured on server.' },
      503
    );
  }

  const messages: Array<{ role: 'system' | 'user' | 'assistant'; content: string }> = [
    { role: 'system', content: DIGIBOT_SYSTEM_PROMPT },
    ...(workspaceContext
      ? [
          {
            role: 'system' as const,
            content: `LIVE WORKSPACE SNAPSHOT:\n${workspaceContext}`,
          },
        ]
      : []),
    ...history,
    { role: 'user', content: message },
  ];

  const failoverTrace: FailoverTraceItem[] = [];
  const keySource: 'trust_pool' | 'learner_byok' = isByok ? 'learner_byok' : 'trust_pool';

  for (const provider of candidates) {
    const startedAt = Date.now();
    try {
      const res = await callProvider(provider, messages);
      return jsonResponse({
        ok: true,
        reply: res.content,
        provider: provider.label,
        model: res.resolvedModel,
        keySource,
        latencyMs: Date.now() - startedAt,
        failoverTrace,
      });
    } catch (err) {
      failoverTrace.push({
        provider: provider.label,
        model: provider.model,
        reason: err instanceof Error ? err.message : 'Tutor upstream request failed.',
      });
    }
  }

  const traceSummary = failoverTrace
    .map((t) => `${t.provider}(${t.model}): ${t.reason}`)
    .join(' | ');

  return jsonResponse(
    {
      ok: false,
      code: 'ALL_PROVIDERS_FAILED',
      keySource,
      error: traceSummary
        ? `All tutor providers failed — ${traceSummary}`
        : 'All configured providers failed to reply.',
      failoverTrace,
    },
    502
  );
};