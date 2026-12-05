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
    const embeddedErr = (payload as { error?: { message?: string } }).error?.message;
    if (embeddedErr) throw new Error(embeddedErr);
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
        extraBody: { max_completion_tokens: 1800, reasoning_effort: 'low' },
      }
    : null;

  const groq120b: CandidateProvider | null = hasSecret(env.GROQ_API_KEY)
    ? {
        id: 'groq',
        label: 'Groq',
        url: 'https://api.groq.com/openai/v1/chat/completions',
        model: 'openai/gpt-oss-120b',
        apiKey: env.GROQ_API_KEY.trim(),
        extraBody: { max_completion_tokens: 1800, reasoning_effort: 'low' },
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
        extraBody: { max_tokens: 4096, reasoning: { effort: 'minimal' }, provider: { sort: 'throughput' } },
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
  '2. Reference the learner’s actual file names, failing test names, or traceback line when provided.',
  '3. Stay strictly focused on software engineering, debugging, algorithms, and AI guardrails.',
  '4. Return ONLY valid JSON (no markdown fences, no commentary outside JSON) matching this exact schema:',
  '{',
  '  "diagnosis": "2-3 sentence diagnosis grounded in the learner code and failing tests without spoiling the solution",',
  '  "socraticQuestion": "One targeted Socratic question guiding the learner to the next invariant or boundary case",',
  '  "microConcept": "Key algorithmic or debugging concept in 1-2 sentences",',
  '  "nextExperiment": "One concrete micro-experiment to run in the editor next",',
  '  "targetWeakness": "Short 2-5 word weakness label",',
  '  "videoStoryboard": [',
  '    {',
  '      "title": "Short scene title",',
  '      "subtitle": "Short scene subtitle",',
  '      "codeSnippet": "3-5 lines of illustrative pseudocode or trace (no full spoiler)",',
  '      "narration": "1-2 sentences spoken narration",',
  '      "durationSec": 6,',
  '      "accent": "rose"',
  '    }',
  '  ]',
  '}',
  'Include exactly 3 scenes in videoStoryboard using accents "rose", "amber", and "emerald".',
].join('\n');

type VideoSceneAccent = 'amber' | 'emerald' | 'rose';

interface VideoStoryboardScene {
  title: string;
  subtitle: string;
  codeSnippet: string;
  narration: string;
  durationSec: number;
  accent: VideoSceneAccent;
}

interface DigibotCoachingPayload {
  diagnosis: string;
  socraticQuestion: string;
  microConcept: string;
  nextExperiment: string;
  targetWeakness: string;
  videoStoryboard: VideoStoryboardScene[];
}

function normalizeAccent(raw: unknown, fallback: VideoSceneAccent): VideoSceneAccent {
  if (raw === 'amber' || raw === 'emerald' || raw === 'rose') return raw;
  return fallback;
}

function buildFallbackStoryboard(
  diagnosis: string,
  microConcept: string,
  nextExperiment: string,
  targetWeakness: string
): VideoStoryboardScene[] {
  return [
    {
      title: '1. Spot the Failure Mode',
      subtitle: targetWeakness,
      codeSnippet: '# Check failing test traceback\n# Trace inputs -> expected vs actual',
      narration: diagnosis.slice(0, 220),
      durationSec: 6,
      accent: 'rose',
    },
    {
      title: '2. Core Invariant',
      subtitle: 'Mental Model',
      codeSnippet: '# State the invariant before coding\n# Verify base case and boundary inputs',
      narration: microConcept.slice(0, 220),
      durationSec: 6,
      accent: 'amber',
    },
    {
      title: '3. Next Experiment',
      subtitle: 'Verify in Sandbox',
      codeSnippet: '# Run a minimal test case\n# Re-run hidden tests after fixing',
      narration: nextExperiment.slice(0, 220),
      durationSec: 6,
      accent: 'emerald',
    },
  ];
}

function parseOrRepairCoaching(
  rawContent: string,
  question: string
): { coaching: DigibotCoachingPayload; repaired: boolean } {
  const cleaned = rawContent
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();

  const firstBrace = cleaned.indexOf('{');
  const lastBrace = cleaned.lastIndexOf('}');
  const jsonSlice =
    firstBrace !== -1 && lastBrace > firstBrace
      ? cleaned.slice(firstBrace, lastBrace + 1)
      : cleaned;

  try {
    const parsed = JSON.parse(jsonSlice) as Partial<DigibotCoachingPayload>;
    const diagnosis =
      typeof parsed.diagnosis === 'string' && parsed.diagnosis.trim()
        ? parsed.diagnosis.trim()
        : cleaned.slice(0, 420);
    const socraticQuestion =
      typeof parsed.socraticQuestion === 'string' && parsed.socraticQuestion.trim()
        ? parsed.socraticQuestion.trim()
        : 'Which base case or invariant does your current function violate first?';
    const microConcept =
      typeof parsed.microConcept === 'string' && parsed.microConcept.trim()
        ? parsed.microConcept.trim()
        : 'Break the problem into a verified brute-force reference before optimizing.';
    const nextExperiment =
      typeof parsed.nextExperiment === 'string' && parsed.nextExperiment.trim()
        ? parsed.nextExperiment.trim()
        : 'Implement the smallest base case first and re-run the test suite to observe the new traceback.';
    const targetWeakness =
      typeof parsed.targetWeakness === 'string' && parsed.targetWeakness.trim()
        ? parsed.targetWeakness.trim()
        : 'Edge-Case & Invariant Verification';

    const rawScenes: unknown[] = Array.isArray(parsed.videoStoryboard) ? parsed.videoStoryboard : [];
    const defaultAccents: VideoSceneAccent[] = ['rose', 'amber', 'emerald'];
    const validScenes: VideoStoryboardScene[] = rawScenes
      .filter((s): s is Partial<VideoStoryboardScene> => Boolean(s) && typeof s === 'object')
      .slice(0, 4)
      .map((s, idx) => ({
        title:
          typeof s.title === 'string' && s.title.trim()
            ? s.title.trim().slice(0, 60)
            : `Scene ${idx + 1}`,
        subtitle:
          typeof s.subtitle === 'string' && s.subtitle.trim()
            ? s.subtitle.trim().slice(0, 70)
            : targetWeakness,
        codeSnippet:
          typeof s.codeSnippet === 'string' && s.codeSnippet.trim()
            ? s.codeSnippet.trim().slice(0, 320)
            : '# Trace your failing case here',
        narration:
          typeof s.narration === 'string' && s.narration.trim()
            ? s.narration.trim().slice(0, 260)
            : diagnosis.slice(0, 220),
        durationSec:
          typeof s.durationSec === 'number' && Number.isFinite(s.durationSec)
            ? Math.min(12, Math.max(4, Math.round(s.durationSec)))
            : 6,
        accent: normalizeAccent(s.accent, defaultAccents[idx % defaultAccents.length]),
      }));

    const hadAllFields =
      typeof parsed.diagnosis === 'string' &&
      typeof parsed.socraticQuestion === 'string' &&
      validScenes.length >= 2;

    return {
      repaired: !hadAllFields,
      coaching: {
        diagnosis,
        socraticQuestion,
        microConcept,
        nextExperiment,
        targetWeakness,
        videoStoryboard:
          validScenes.length >= 2
            ? validScenes
            : buildFallbackStoryboard(diagnosis, microConcept, nextExperiment, targetWeakness),
      },
    };
  } catch {
    const diagnosis = cleaned.slice(0, 480) || `Let's trace your question: "${question}".`;
    const microConcept =
      'Isolate one failing test case and verify what your function returns on empty or minimal inputs.';
    const nextExperiment =
      'Replace NotImplementedError with a minimal working base case and re-run the test suite.';
    const targetWeakness = 'Stepwise Debugging';
    return {
      repaired: true,
      coaching: {
        diagnosis,
        socraticQuestion:
          'What is the simplest input (for example, an empty list or zero capacity) that your function should handle first?',
        microConcept,
        nextExperiment,
        targetWeakness,
        videoStoryboard: buildFallbackStoryboard(
          diagnosis,
          microConcept,
          nextExperiment,
          targetWeakness
        ),
      },
    };
  }
}

export const onRequestPost: PagesFunction<Env> = async ({ request, env }) => {
  let message = '';
  let history: ChatTurn[] = [];
  let selectedModel = 'auto';
  let workspaceContext = '';

  try {
    const body = (await request.json()) as {
      message?: unknown;
      question?: unknown;
      history?: unknown;
      modelId?: unknown;
      workspaceContext?: unknown;
      context?: unknown;
      arena?: unknown;
      activeFilePath?: unknown;
      activeFileContent?: unknown;
      failingTests?: unknown;
      weaknessSummary?: unknown;
    };

    const rawMessage =
      typeof body.message === 'string'
        ? body.message
        : typeof body.question === 'string'
        ? body.question
        : '';
    message = rawMessage.trim().slice(0, 1200);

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
    } else {
      const contextParts: string[] = [];
      if (typeof body.arena === 'string' && body.arena.trim()) {
        contextParts.push(`Arena: ${body.arena.trim()}`);
      }
      if (typeof body.activeFilePath === 'string' && body.activeFilePath.trim()) {
        contextParts.push(`Active File: ${body.activeFilePath.trim()}`);
      }
      if (typeof body.weaknessSummary === 'string' && body.weaknessSummary.trim()) {
        contextParts.push(`Weakness Summary: ${body.weaknessSummary.trim()}`);
      }
      if (Array.isArray(body.failingTests) && body.failingTests.length > 0) {
        const tests = body.failingTests
          .filter((t): t is string => typeof t === 'string' && t.trim().length > 0)
          .slice(0, 8);
        if (tests.length > 0) {
          contextParts.push(`Failing Tests:\n- ${tests.join('\n- ')}`);
        }
      }
      if (typeof body.activeFileContent === 'string' && body.activeFileContent.trim()) {
        contextParts.push(`Active Code:\n${body.activeFileContent}`);
      }
      workspaceContext = contextParts.join('\n\n').slice(0, 2800);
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
            'HTTP-Referer': referer,
            'X-Title': 'Nikash Tarka Digibot Tutor (BYOK)',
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
          extraBody: { max_tokens: 1800 },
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
      const res = await callProvider(provider, messages);
      const { coaching, repaired } = parseOrRepairCoaching(res.content, message);
      return jsonResponse({
        ok: true,
        provider: provider.label,
        model: res.resolvedModel,
        keySource,
        latencyMs: Date.now() - startedAt,
        repaired,
        coaching,
        reply: res.content,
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