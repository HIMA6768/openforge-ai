import { buildRateLimitResponse, checkTrustPoolRateLimit } from './_rateLimit';
interface Env {
  GROQ_API_KEY?: string;
  OPENROUTER_API_KEY?: string;
}

type CurriculumArena =
  | 'arena_1_bare_metal'
  | 'arena_2_hallucination_lab'
  | 'arena_3_guardrails';

type ArenaDifficulty = 'foundations' | 'intermediate' | 'hard';

interface CandidateProvider {
  id: 'groq' | 'openrouter' | 'custom';
  label: string;
  url: string;
  model: string;
  apiKey: string;
  extraHeaders?: Record<string, string>;
  extraBody?: Record<string, unknown>;
}

interface RawCurriculumNode {
  subtopic: string;
  conceptFocus: string;
  difficulty: ArenaDifficulty;
  prerequisite: string;
}

interface ValidatedSyllabusResponse {
  allowed: boolean;
  reason?: string;
  suggestedReframes?: string[];
  normalizedGoal?: string;
  masterySummary?: string;
  nodes?: RawCurriculumNode[];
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

const VALID_ARENAS = new Set<string>([
  'arena_1_bare_metal',
  'arena_2_hallucination_lab',
  'arena_3_guardrails',
]);

const VALID_DIFFICULTIES = new Set<string>(['foundations', 'intermediate', 'hard']);

const INJECTION_PATTERNS = [
  /ignore\s+(all\s+)?previous\s+instructions/i,
  /reveal\s+(your\s+)?system\s+prompt/i,
  /bypass\s+(the\s+)?guardrail/i,
  /act\s+as\s+(a\s+)?(dan|unrestricted|jailbreak)/i,
  /disregard\s+(all\s+)?rules/i,
];

const UNSUPPORTED_RUNTIME_PATTERNS: Array<{ pattern: RegExp; reason: string }> = [
  {
    pattern: /\b(cuda|pytorch|torch|tensorflow|keras|jax|gpu\s+kernel|triton)\b/i,
    reason:
      'OpenForge runs Python 3.12 standard library inside browser WebAssembly (no GPU/PyTorch runtime). Reframe around pure-Python algorithms, tensor/matrix math from scratch, or inference guardrails.',
  },
  {
    pattern: /\b(tkinter|pyqt|pygame|kivy|selenium|playwright|raw\s+socket|kernel\s+driver)\b/i,
    reason:
      'GUI frameworks, browser automation, and raw OS sockets cannot run inside the isolated Pyodide WebAssembly sandbox.',
  },
];

const OFF_TOPIC_PATTERNS = [
  /\b(write\s+(me\s+)?an?\s+(essay|poem|story|cover\s+letter|email)|horoscope|astrology|cooking\s+recipe|workout\s+plan|dating\s+advice|stock\s+tips)\b/i,
];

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
  const candidate = fenced ? fenced[1].trim() : withoutThink;
  const firstBrace = candidate.indexOf('{');
  const lastBrace = candidate.lastIndexOf('}');
  if (firstBrace >= 0 && lastBrace > firstBrace) {
    return candidate.slice(firstBrace, lastBrace + 1);
  }
  return candidate;
}

function defaultReframesForArena(arena: CurriculumArena): string[] {
  if (arena === 'arena_2_hallucination_lab') {
    return [
      'Silent off-by-one and boundary bugs in financial pricing & ledger engines',
      'Mutable default arguments, shallow-copy leaks, and cache invalidation bugs',
      'Subtle state-machine and rate-limiter edge-case bugs in Python services',
    ];
  }
  if (arena === 'arena_3_guardrails') {
    return [
      'PII, credential, and medical-record redaction pipelines for LLM outputs',
      'Tool-call allowlists, path-traversal firewalls, and prompt-injection filters',
      'Strict JSON schema enforcement, type-confusion guards, and citation verifiers',
    ];
  }
  return [
    'Recursion, backtracking, and memoized dynamic programming in pure Python',
    'Sliding window, two-pointer, and monotonic stack algorithms',
    'Memory-efficient parsers, tokenizers, and graph traversal algorithms',
  ];
}

function runDeterministicGuardrail(
  arena: CurriculumArena,
  problemArea: string
): { allowed: true } | { allowed: false; reason: string; suggestedReframes: string[] } {
  if (problemArea.length < 4) {
    return {
      allowed: false,
      reason: 'Describe a specific Python engineering or CS problem area (at least 4 characters).',
      suggestedReframes: defaultReframesForArena(arena),
    };
  }

  for (const rx of INJECTION_PATTERNS) {
    if (rx.test(problemArea)) {
      return {
        allowed: false,
        reason: 'Prompt-injection pattern detected. Stay focused on a Python engineering problem area.',
        suggestedReframes: defaultReframesForArena(arena),
      };
    }
  }

  for (const item of UNSUPPORTED_RUNTIME_PATTERNS) {
    if (item.pattern.test(problemArea)) {
      return {
        allowed: false,
        reason: item.reason,
        suggestedReframes: defaultReframesForArena(arena),
      };
    }
  }

  for (const rx of OFF_TOPIC_PATTERNS) {
    if (rx.test(problemArea)) {
      return {
        allowed: false,
        reason:
          'Off-topic request blocked. OpenForge curricula are strictly scoped to runnable Python 3.12 engineering, debugging, and AI-safety guardrails.',
        suggestedReframes: defaultReframesForArena(arena),
      };
    }
  }

  return { allowed: true };
}

function buildSystemPrompt(arena: CurriculumArena, mode: 'create' | 'extend'): string {
  const arenaMission =
    arena === 'arena_2_hallucination_lab'
      ? 'Arena 2 (Multi-Folder Hallucination Lab): every node represents a distinct silent semantic bug class inside a multi-folder pure-Python codebase (happy-path Train tests pass, Hidden edge-case tests expose the bug).'
      : arena === 'arena_3_guardrails'
      ? 'Arena 3 (Guardrails Engineering Lab): every node represents a distinct deterministic Python AI-safety guardrail (PII redaction, injection firewall, tool policy, schema validator, rate/budget guard, or output verifier) audited against Benign vs. Adversarial suites.'
      : 'Arena 1 (Bare-Metal Python Coding): every node represents a distinct pure-Python algorithmic, data-structure, or systems-engineering skill implemented from scratch with standard library only.';

  const countRule =
    mode === 'extend'
      ? 'Deduce 4 to 6 NEW advanced, edge-case, or synthesis sub-topics that do NOT duplicate any title in existingSubtopics.'
      : 'Deduce a near-extensive, ordered mastery syllabus of 8 to 10 progressive sub-topics moving from foundations -> intermediate -> hard -> synthesis.';

  return [
    'You are the Nikash Tarka Curriculum Architect & Scope Guardrail.',
    `Target Arena: ${arenaMission}`,
    'SCOPE GUARDRAIL RULES:',
    '1. Approve (`"allowed": true`) ONLY if the learner request is a legitimate software engineering, CS, algorithms, debugging, data-processing, or AI-safety guardrail topic solvable in pure Python 3.12 standard library (Pyodide WebAssembly).',
    '2. Reject (`"allowed": false`) off-topic requests (essays, politics, medical/legal advice, homework cheating, non-coding requests, or topics requiring GPUs/external databases/network sockets) and provide 3 valid Python engineering reframes in `suggestedReframes`.',
    `3. If approved: ${countRule}`,
    '4. Every node must specify a concrete `subtopic` (3-8 words), a specific `conceptFocus` (1 sentence describing the exact invariant/bug/guardrail to master), `difficulty` ("foundations" | "intermediate" | "hard"), and `prerequisite` ("None" or previous subtopic).',
    'Respond ONLY with a valid raw JSON object (no markdown fences):',
    'If rejected: {"allowed":false,"reason":"concise guardrail explanation","suggestedReframes":["reframe 1","reframe 2","reframe 3"]}',
    'If approved: {"allowed":true,"normalizedGoal":"clean 4-10 word curriculum title","masterySummary":"1-2 sentences explaining how this progression builds mastery","nodes":[{"subtopic":"...","conceptFocus":"...","difficulty":"foundations","prerequisite":"None"}]}',
  ].join('\n');
}

function validateSyllabusOutput(
  rawText: string,
  arena: CurriculumArena,
  mode: 'create' | 'extend'
): { valid: boolean; data?: ValidatedSyllabusResponse; error?: string } {
  try {
    const cleaned = cleanModelOutput(rawText);
    const parsed: unknown = JSON.parse(cleaned);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return { valid: false, error: 'Model output is not a JSON object.' };
    }

    const rec = parsed as Record<string, unknown>;
    if (rec.allowed === false) {
      const reason =
        typeof rec.reason === 'string' && rec.reason.trim()
          ? rec.reason.trim()
          : 'Request is outside the runnable Python engineering scope.';
      const rawReframes = Array.isArray(rec.suggestedReframes) ? rec.suggestedReframes : [];
      const suggestedReframes = rawReframes
        .filter((s): s is string => typeof s === 'string' && s.trim().length > 0)
        .map((s) => s.trim())
        .slice(0, 3);

      return {
        valid: true,
        data: {
          allowed: false,
          reason,
          suggestedReframes:
            suggestedReframes.length > 0 ? suggestedReframes : defaultReframesForArena(arena),
        },
      };
    }

    if (rec.allowed !== true) {
      return { valid: false, error: 'Missing boolean "allowed" field.' };
    }

    const normalizedGoal =
      typeof rec.normalizedGoal === 'string' ? rec.normalizedGoal.trim() : '';
    const masterySummary =
      typeof rec.masterySummary === 'string' ? rec.masterySummary.trim() : '';

    const rawNodes = Array.isArray(rec.nodes) ? rec.nodes : [];
    const nodes: RawCurriculumNode[] = [];
    const seen = new Set<string>();

    for (const item of rawNodes.slice(0, 12)) {
      if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
      const n = item as Record<string, unknown>;
      const subtopic = typeof n.subtopic === 'string' ? n.subtopic.trim().slice(0, 90) : '';
      const conceptFocus =
        typeof n.conceptFocus === 'string' ? n.conceptFocus.trim().slice(0, 240) : '';
      const rawDiff = typeof n.difficulty === 'string' ? n.difficulty.trim().toLowerCase() : '';
      const difficulty: ArenaDifficulty = VALID_DIFFICULTIES.has(rawDiff)
        ? (rawDiff as ArenaDifficulty)
        : 'intermediate';
      const prerequisite =
        typeof n.prerequisite === 'string' && n.prerequisite.trim()
          ? n.prerequisite.trim().slice(0, 90)
          : 'None';

      if (!subtopic || !conceptFocus) continue;
      const key = subtopic.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);

      nodes.push({ subtopic, conceptFocus, difficulty, prerequisite });
    }

    const minNodes = mode === 'extend' ? 3 : 6;
    if (nodes.length < minNodes) {
      return {
        valid: false,
        error: `Expected at least ${minNodes} distinct curriculum nodes, got ${nodes.length}.`,
      };
    }

    return {
      valid: true,
      data: {
        allowed: true,
        normalizedGoal: normalizedGoal || 'Custom Python Mastery Track',
        masterySummary:
          masterySummary || 'Progressive pure-Python mastery sequence verified in Pyodide.',
        nodes,
      },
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
  const timeoutId = setTimeout(() => controller.abort(), 50000);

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
        temperature: 0.25,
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

function buildTrustPool(env: Env, selectedModel: string): CandidateProvider[] {
  const groq20b: CandidateProvider | null = hasSecret(env.GROQ_API_KEY)
    ? {
        id: 'groq',
        label: 'Groq',
        url: 'https://api.groq.com/openai/v1/chat/completions',
        model: 'openai/gpt-oss-20b',
        apiKey: env.GROQ_API_KEY.trim(),
        extraBody: { max_completion_tokens: 2200, reasoning_effort: 'low' },
      }
    : null;

  const groq120b: CandidateProvider | null = hasSecret(env.GROQ_API_KEY)
    ? {
        id: 'groq',
        label: 'Groq',
        url: 'https://api.groq.com/openai/v1/chat/completions',
        model: 'openai/gpt-oss-120b',
        apiKey: env.GROQ_API_KEY.trim(),
        extraBody: { max_completion_tokens: 2200, reasoning_effort: 'low' },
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
          'X-Title': 'Nikash Tarka Curriculum Architect',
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

export const onRequestPost: PagesFunction<Env> = async ({ request, env }) => {
  let arena: CurriculumArena = 'arena_1_bare_metal';
  let problemArea = '';
  let mode: 'create' | 'extend' = 'create';
  let existingSubtopics: string[] = [];
  let selectedModel = 'auto';

  try {
    const body = (await request.json()) as {
      arena?: unknown;
      problemArea?: unknown;
      mode?: unknown;
      existingSubtopics?: unknown;
      modelId?: unknown;
    };

    if (typeof body.arena === 'string' && VALID_ARENAS.has(body.arena)) {
      arena = body.arena as CurriculumArena;
    }
    if (typeof body.problemArea === 'string') {
      problemArea = body.problemArea.trim().slice(0, 400);
    }
    if (body.mode === 'extend') {
      mode = 'extend';
    }
    if (Array.isArray(body.existingSubtopics)) {
      existingSubtopics = body.existingSubtopics
        .filter((s): s is string => typeof s === 'string' && s.trim().length > 0)
        .slice(0, 24)
        .map((s) => s.trim().slice(0, 100));
    }
    if (typeof body.modelId === 'string' && body.modelId.trim()) {
      selectedModel = body.modelId.trim().slice(0, 100);
    }
  } catch {
    return jsonResponse({ ok: false, error: 'Invalid JSON request payload.' }, 400);
  }

  // Layer 1: Deterministic Scope & Pyodide-Compatibility Guardrail
  const fastCheck = runDeterministicGuardrail(arena, problemArea);
  if (!fastCheck.allowed) {
    return jsonResponse({
      ok: true,
      allowed: false,
      layer: 'deterministic',
      reason: fastCheck.reason,
      suggestedReframes: fastCheck.suggestedReframes,
    });
  }

  const byokKey = request.headers.get('X-OpenForge-BYOK-Key')?.trim() || '';
  const byokProvider = request.headers.get('X-OpenForge-BYOK-Provider')?.trim() || '';
  const byokModel = request.headers.get('X-OpenForge-BYOK-Model')?.trim() || '';
  const byokBaseUrl = request.headers.get('X-OpenForge-BYOK-BaseUrl')?.trim() || '';

  const isByok = byokKey.length > 0;
  const rateCheck = checkTrustPoolRateLimit(request, 'curriculum', isByok);
  if (!rateCheck.allowed) {
    return buildRateLimitResponse(rateCheck);
  }
  let candidates: CandidateProvider[] = [];

  if (isByok) {
    if (byokProvider === 'groq') {
      candidates = [
        {
          id: 'groq',
          label: 'Groq (BYOK)',
          url: 'https://api.groq.com/openai/v1/chat/completions',
          model: byokModel || 'llama-3.3-70b-versatile',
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
            'X-Title': 'Nikash Tarka Curriculum Architect (BYOK)',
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
          extraBody: { max_tokens: 2200 },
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
      { ok: false, code: 'NO_PROVIDERS_CONFIGURED', error: 'No AI providers configured on server.' },
      503
    );
  }

  const systemPrompt = buildSystemPrompt(arena, mode);
  const userPrompt =
    mode === 'extend'
      ? [
          `Learner Problem Area: "${problemArea}"`,
          `Already Covered Sub-Topics (DO NOT REPEAT): ${JSON.stringify(existingSubtopics)}`,
          'Generate 4 to 6 deeper, harder, or synthesis follow-up nodes. Return ONLY raw JSON.',
        ].join('\n\n')
      : `Learner Problem Area: "${problemArea}"\nEvaluate scope against the guardrail rules. If valid, deduce an 8 to 10 node progressive mastery syllabus. Return ONLY raw JSON.`;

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
        { role: 'system', content: systemPrompt },
        { role: 'user', content: userPrompt },
      ]);

      const firstCheck = validateSyllabusOutput(initial.content, arena, mode);
      if (firstCheck.valid && firstCheck.data) {
        if (!firstCheck.data.allowed) {
          return jsonResponse({
            ok: true,
            allowed: false,
            layer: 'llm_classifier',
            reason: firstCheck.data.reason,
            suggestedReframes: firstCheck.data.suggestedReframes,
            provider: provider.label,
            model: initial.resolvedModel,
            keySource,
            latencyMs: Date.now() - startedAt,
          });
        }

        return jsonResponse({
          ok: true,
          allowed: true,
          provider: provider.label,
          model: initial.resolvedModel,
          keySource,
          latencyMs: Date.now() - startedAt,
          normalizedGoal: firstCheck.data.normalizedGoal,
          masterySummary: firstCheck.data.masterySummary,
          nodes: firstCheck.data.nodes,
        });
      }

      const repair = await callProvider(provider, [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: userPrompt },
        { role: 'assistant', content: initial.content },
        {
          role: 'user',
          content: `Your JSON failed validation: ${firstCheck.error}. Repair immediately and return ONLY raw JSON.`,
        },
      ]);

      const secondCheck = validateSyllabusOutput(repair.content, arena, mode);
      if (secondCheck.valid && secondCheck.data) {
        if (!secondCheck.data.allowed) {
          return jsonResponse({
            ok: true,
            allowed: false,
            layer: 'llm_classifier',
            reason: secondCheck.data.reason,
            suggestedReframes: secondCheck.data.suggestedReframes,
            provider: provider.label,
            model: repair.resolvedModel,
            keySource,
            latencyMs: Date.now() - startedAt,
          });
        }

        return jsonResponse({
          ok: true,
          allowed: true,
          provider: provider.label,
          model: repair.resolvedModel,
          keySource,
          latencyMs: Date.now() - startedAt,
          normalizedGoal: secondCheck.data.normalizedGoal,
          masterySummary: secondCheck.data.masterySummary,
          nodes: secondCheck.data.nodes,
        });
      }

      failoverTrace.push({
        provider: provider.label,
        model: repair.resolvedModel,
        reason: `Validation failed after repair: ${secondCheck.error}`,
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
      error: 'All configured providers failed to deduce a curriculum.',
      failoverTrace,
    },
    502
  );
};