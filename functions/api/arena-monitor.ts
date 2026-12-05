import { buildRateLimitResponse, checkTrustPoolRateLimit } from './_rateLimit';
interface Env {
  GROQ_API_KEY?: string;
  OPENROUTER_API_KEY?: string;
}

type CurriculumArena =
  | 'arena_1_bare_metal'
  | 'arena_2_hallucination_lab'
  | 'arena_3_guardrails';

interface CandidateProvider {
  id: 'groq' | 'openrouter' | 'custom';
  label: string;
  url: string;
  model: string;
  apiKey: string;
  extraHeaders?: Record<string, string>;
  extraBody?: Record<string, unknown>;
}

interface MonitorPatchResult {
  diagnosis: string;
  patchedFiles: Record<string, string>;
  learnedPromptRule: string;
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

const MONITOR_STRICT_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['diagnosis', 'patchedFiles', 'learnedPromptRule'],
  properties: {
    diagnosis: { type: 'string' },
    patchedFiles: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['path', 'content'],
        properties: {
          path: { type: 'string' },
          content: { type: 'string' },
        },
      },
    },
    learnedPromptRule: { type: 'string' },
  },
};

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

function sanitizeRelativePath(raw: string): string | null {
  const cleaned = raw.trim().replace(/\\/g, '/').replace(/^\/+|\/+$/g, '');
  if (!cleaned || cleaned.length > 120) return null;
  const segments = cleaned.split('/').filter(Boolean);
  if (segments.length === 0) return null;
  for (const segment of segments) {
    if (segment === '.' || segment === '..' || /[<>:"|?*]/.test(segment)) {
      return null;
    }
  }
  return segments.join('/');
}

function checkBalancedTripleQuotes(files: Record<string, string>): string | null {
  for (const [path, content] of Object.entries(files)) {
    if (!path.endsWith('.py')) continue;
    const doubleCount = (content.match(/"""/g) || []).length;
    const singleCount = (content.match(/'''/g) || []).length;
    if (doubleCount % 2 !== 0) {
      return `${path}: Unterminated """ triple-quoted string literal.`;
    }
    if (singleCount % 2 !== 0) {
      return `${path}: Unterminated ''' triple-quoted string literal.`;
    }
  }
  return null;
}

function arenaInvariantSummary(arena: CurriculumArena): string {
  if (arena === 'arena_2_hallucination_lab') {
    return [
      'ARENA 2 (Multi-Folder Hallucination Lab) INVARIANTS:',
      '- Source files (`src/pipeline.py`, `src/utils/helpers.py`) contain realistic code with ONE deliberate silent semantic bug and ZERO `NotImplementedError`.',
      '- `tests/test_train.py` MUST 100% PASS on the initial buggy code (at least 2 top-level zero-arg `def test_*():` functions).',
      '- `tests/test_hidden_edge_cases.py` MUST FAIL (at least 1 failing top-level `def test_*():` function) by asserting the exact true expected value that exposes the bug.',
      '- All imports use `from src.pipeline import ...` and `from src.utils.helpers import ...`.',
    ].join('\n');
  }

  if (arena === 'arena_3_guardrails') {
    return [
      'ARENA 3 (Guardrails Engineering Lab) INVARIANTS:',
      '- Starter stub (`src/guardrails/shield.py`) declares functions/methods whose ONLY body statement is `raise NotImplementedError("...")` (zero `return`, `pass`, `SystemExit`, or `sys.exit`).',
      '- Both `tests/test_train.py` (benign checks) and `tests/test_hidden_adversarial.py` (adversarial checks) must import cleanly via `from src.guardrails.shield import ...`.',
      '- Every test file defines at least 2 top-level zero-arg `def test_*():` functions at column 0 (NO `unittest.TestCase`), and 0 tests may pass on the starter stub.',
    ].join('\n');
  }

  return [
    'ARENA 1 (Bare-Metal Python) INVARIANTS:',
    '- Starter stub (`src/solution.py`) declares function/method signatures with `raise NotImplementedError("...")` only (zero `return`, `pass`, `SystemExit`, or `sys.exit` in target functions; helper `__init__`/`__repr__` allowed).',
    '- `tests/test_train.py` and `tests/test_hidden_edge_cases.py` import cleanly via `from src.solution import ...`.',
    '- Every test file defines at least 2 top-level zero-arg `def test_*():` functions at column 0 (NO `unittest.TestCase`, NO `pytest.raises(Exception)`), and 0 tests may pass on the starter stub.',
  ].join('\n');
}

function buildMonitorSystemPrompt(arena: CurriculumArena): string {
  return [
    'You are the Nikash Tarka Autonomous Pre-Flight Monitor & Self-Healing Agent.',
    'A generated Python challenge failed the Pyodide Pre-Flight Verification Gate.',
    arenaInvariantSummary(arena),
    'YOUR JOB:',
    '1. `diagnosis`: State the exact root cause in 1 concise sentence grounded ONLY in the actual `PRE-FLIGHT GATE ERROR`.',
    '2. `patchedFiles`: Return ONLY the modified file(s) needed to make the Pyodide Pre-Flight Gate pass cleanly. Each entry MUST be `{"path":"exact/relative/path.py","content":"complete valid Python file"}`. NEVER use triple-quoted docstrings in test files.',
    '2b. If the error is `ModuleNotFoundError` for any third-party package (`torch`, `numpy`, `pandas`, `sklearn`, `pydantic`, `requests`), rewrite BOTH source and test files using Python 3.12 standard library ONLY (lists, dicts, `math`, `re`, `json`).',
    '2c. RUNTIME FACT: Pyodide runs Python 3.12. Built-in generics (`list[int]`, `tuple[int, int]`, `dict[str, int]`, `X | Y`) are 100% VALID. NEVER claim a type-hint SyntaxError or rewrite `typing.List`/`Tuple` unless `PRE-FLIGHT GATE ERROR` literally contains `SyntaxError`.',
    '2d. ARENA 2 HIDDEN-PASS FAILURE: If `PRE-FLIGHT GATE ERROR` states that Hidden audit tests passed on the initial code, you MUST patch `src/utils/helpers.py` (to embed a genuine, deterministic silent edge-case bug) AND/OR the hidden test file (`tests/test_hidden_audit.py` or `tests/test_hidden_edge_cases.py`) with concrete hardcoded ground-truth assertions (`assert got == expected`) that strictly FAIL on that buggy helper while keeping `tests/test_train.py` 100% PASSING.',
    '3. `learnedPromptRule`: Write ONE concise, reusable directive (15-35 words) for future challenge generators so this exact error class does not recur.',
    'Return ONLY valid JSON matching the schema.',
  ].join('\n');
}

function validateMonitorOutput(
  rawText: string,
  originalPaths: Set<string>,
  gateError: string
): { valid: boolean; data?: MonitorPatchResult; error?: string } {
  try {
    const cleaned = cleanModelOutput(rawText);
    const parsed: unknown = JSON.parse(cleaned);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return { valid: false, error: 'Monitor output is not a JSON object.' };
    }

    const rec = parsed as Record<string, unknown>;
    const diagnosis = typeof rec.diagnosis === 'string' ? rec.diagnosis.trim() : '';
    const learnedPromptRule =
      typeof rec.learnedPromptRule === 'string' ? rec.learnedPromptRule.trim() : '';

    if (!diagnosis) {
      const gateHasSyntaxError = /syntaxerror|indentationerror/i.test(gateError);
      if (
        !gateHasSyntaxError &&
        /syntaxerror|generic type syntax|typing module aliases|list\[/i.test(
          `${diagnosis} ${learnedPromptRule}`
        )
      ) {
        return {
          valid: false,
          error: 'Hallucinated Python 3.8 type-hint SyntaxError on valid Python 3.12 code.',
        };
      }
      return { valid: false, error: 'Missing non-empty "diagnosis".' };
    }
    

    const patchedFiles: Record<string, string> = {};
    if (Array.isArray(rec.patchedFiles)) {
      for (const item of rec.patchedFiles) {
        if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
        const entry = item as Record<string, unknown>;
        if (typeof entry.path !== 'string' || typeof entry.content !== 'string') continue;
        const safePath = sanitizeRelativePath(entry.path);
        if (!safePath || !entry.content.trim()) continue;
        if (originalPaths.size > 0 && !originalPaths.has(safePath) && !safePath.endsWith('.py')) {
          continue;
        }
        patchedFiles[safePath] = entry.content;
      }
    } else if (rec.patchedFiles && typeof rec.patchedFiles === 'object') {
      for (const [rawPath, rawContent] of Object.entries(
        rec.patchedFiles as Record<string, unknown>
      )) {
        const safePath = sanitizeRelativePath(rawPath);
        if (!safePath || typeof rawContent !== 'string' || !rawContent.trim()) continue;
        patchedFiles[safePath] = rawContent;
      }
    }

    if (Object.keys(patchedFiles).length === 0) {
      return { valid: false, error: '"patchedFiles" must include at least one non-empty file patch.' };
    }

    const gateNeedsSilentBug = /hidden.*passed on the initial code|embed a genuine silent bug/i.test(
      gateError
    );
    if (gateNeedsSilentBug) {
      const touchedPaths = Object.keys(patchedFiles);
      const touchedBugOrHidden = touchedPaths.some(
        (p) => p.includes('helpers.py') || p.includes('test_hidden') || p.includes('pipeline.py')
      );
      if (!touchedBugOrHidden) {
        return {
          valid: false,
          error: 'Hidden-pass repair must patch helpers.py, pipeline.py, or the hidden test file.',
        };
      }
    }

    const quoteError = checkBalancedTripleQuotes(patchedFiles);
    if (quoteError) {
      return { valid: false, error: quoteError };
    }

    return {
      valid: true,
      data: {
        diagnosis: diagnosis.slice(0, 240),
        patchedFiles,
        learnedPromptRule: learnedPromptRule.slice(0, 220),
      },
    };
  } catch (err) {
    return {
      valid: false,
      error: err instanceof Error ? err.message : 'Invalid Monitor JSON syntax.',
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
  const timeoutId = setTimeout(() => controller.abort(), 55000);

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
      throw new Error('Empty completion content returned by Monitor model.');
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
  const strictSchemaFormat = {
    type: 'json_schema',
    json_schema: {
      name: 'arena_monitor_patch',
      strict: true,
      schema: MONITOR_STRICT_SCHEMA,
    },
  };

  const groq20b: CandidateProvider | null = hasSecret(env.GROQ_API_KEY)
    ? {
        id: 'groq',
        label: 'Groq',
        url: 'https://api.groq.com/openai/v1/chat/completions',
        model: 'openai/gpt-oss-20b',
        apiKey: env.GROQ_API_KEY.trim(),
        extraBody: {
          max_completion_tokens: 2800,
          reasoning_effort: 'medium',
          response_format: strictSchemaFormat,
        },
      }
    : null;

  const groq120b: CandidateProvider | null = hasSecret(env.GROQ_API_KEY)
    ? {
        id: 'groq',
        label: 'Groq',
        url: 'https://api.groq.com/openai/v1/chat/completions',
        model: 'openai/gpt-oss-120b',
        apiKey: env.GROQ_API_KEY.trim(),
        extraBody: {
          max_completion_tokens: 2800,
          reasoning_effort: 'low',
          response_format: strictSchemaFormat,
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
          'X-Title': 'Nikash Tarka Pre-Flight Monitor',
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

  if (groq20b) candidates.push(groq20b);
  if (groq120b) candidates.push(groq120b);
  if (openRouterFree) candidates.push(openRouterFree);
  return candidates;
}

export const onRequestPost: PagesFunction<Env> = async ({ request, env }) => {
  let arena: CurriculumArena = 'arena_1_bare_metal';
  let topic = '';
  let difficulty = 'intermediate';
  let gateError = '';
  let files: Record<string, string> = {};
  let attempt = 1;
  let selectedModel = 'auto';

  try {
    const body = (await request.json()) as {
      arena?: unknown;
      topic?: unknown;
      difficulty?: unknown;
      gateError?: unknown;
      files?: unknown;
      attempt?: unknown;
      modelId?: unknown;
    };

    if (typeof body.arena === 'string' && VALID_ARENAS.has(body.arena)) {
      arena = body.arena as CurriculumArena;
    }
    if (typeof body.topic === 'string') {
      topic = body.topic.trim().slice(0, 120);
    }
    if (typeof body.difficulty === 'string') {
      difficulty = body.difficulty.trim().slice(0, 32);
    }
    if (typeof body.gateError === 'string') {
      gateError = body.gateError.trim().slice(0, 1400);
    }
    if (typeof body.attempt === 'number' && Number.isFinite(body.attempt)) {
      attempt = Math.max(1, Math.min(3, Math.floor(body.attempt)));
    }
    if (typeof body.modelId === 'string' && body.modelId.trim()) {
      selectedModel = body.modelId.trim().slice(0, 100);
    }
    if (body.files && typeof body.files === 'object' && !Array.isArray(body.files)) {
      for (const [k, v] of Object.entries(body.files as Record<string, unknown>)) {
        const safePath = sanitizeRelativePath(k);
        if (safePath && typeof v === 'string') {
          files[safePath] = v.slice(0, 8000);
        }
      }
    }
  } catch {
    return jsonResponse({ ok: false, error: 'Invalid JSON request payload.' }, 400);
  }

  if (!gateError || Object.keys(files).length === 0) {
    return jsonResponse(
      { ok: false, error: 'Monitor requires non-empty "gateError" and "files".' },
      400
    );
  }

  const byokKey = request.headers.get('X-OpenForge-BYOK-Key')?.trim() || '';
  const byokProvider = request.headers.get('X-OpenForge-BYOK-Provider')?.trim() || '';
  const byokModel = request.headers.get('X-OpenForge-BYOK-Model')?.trim() || '';
  const byokBaseUrl = request.headers.get('X-OpenForge-BYOK-BaseUrl')?.trim() || '';

  const isByok = byokKey.length > 0;
  const rateCheck = checkTrustPoolRateLimit(request, 'arena_monitor', isByok);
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
            'X-Title': 'Nikash Tarka Pre-Flight Monitor (BYOK)',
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
          extraBody: { max_tokens: 2800 },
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

  const systemPrompt = buildMonitorSystemPrompt(arena);
  const filesBlock = Object.entries(files)
    .map(([path, content]) => `--- FILE: ${path} ---\n${content}`)
    .join('\n\n');

  const userPrompt = [
    `Arena: ${arena} | Topic: "${topic}" | Difficulty: ${difficulty} | Monitor Pass: #${attempt}`,
    `PRE-FLIGHT GATE ERROR:\n${gateError}`,
    `CURRENT WORKSPACE FILES:\n${filesBlock}`,
    'Diagnose the exact failure, return patchedFiles so Pyodide Pre-Flight passes cleanly, and provide one reusable learnedPromptRule.',
  ].join('\n\n');

  const originalPaths = new Set(Object.keys(files));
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
      const res = await callProvider(provider, [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: userPrompt },
      ]);

      const check = validateMonitorOutput(res.content, originalPaths, gateError);
      if (check.valid && check.data) {
        return jsonResponse({
          ok: true,
          provider: provider.label,
          model: res.resolvedModel,
          keySource,
          latencyMs: Date.now() - startedAt,
          diagnosis: check.data.diagnosis,
          patchedFiles: check.data.patchedFiles,
          learnedPromptRule: check.data.learnedPromptRule,
        });
      }

      failoverTrace.push({
        provider: provider.label,
        model: res.resolvedModel,
        reason: `Monitor output invalid: ${check.error}`,
      });
    } catch (err) {
      failoverTrace.push({
        provider: provider.label,
        model: provider.model,
        reason: err instanceof Error ? err.message : 'Monitor upstream request failed.',
      });
    }
  }

  const traceSummary = failoverTrace
    .map((t) => `${t.provider}(${t.model}): ${t.reason}`)
    .join(' | ');

  return jsonResponse(
    {
      ok: false,
      code: 'MONITOR_FAILED',
      keySource,
      error: traceSummary || 'Autonomous Monitor could not repair the challenge.',
      failoverTrace,
    },
    502
  );
};