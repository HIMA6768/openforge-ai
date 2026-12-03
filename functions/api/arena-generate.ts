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

interface GeneratedArenaDraft {
  title: string;
  brief: string;
  entryFile: string;
  files: Record<string, string>;
  folders: string[];
  hints: string[];
  bugSymptom?: string;
  hallucinationCategory?: string;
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

type TargetArena = 'arena_1_bare_metal' | 'arena_2_hallucination_lab';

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

function deriveFolders(filePaths: string[]): string[] {
  const folderSet = new Set<string>();
  for (const filePath of filePaths) {
    const parts = filePath.split('/');
    for (let i = 1; i < parts.length; i += 1) {
      folderSet.add(parts.slice(0, i).join('/'));
    }
  }
  return Array.from(folderSet).sort();
}

function isHiddenTestFile(relPath: string): boolean {
  const lower = relPath.toLowerCase();
  const parts = lower.split('/');
  const filename = parts[parts.length - 1];
  const isTest = filename.startsWith('test_') || filename.endsWith('_test.py');
  return isTest && (parts.includes('hidden') || filename.includes('hidden'));
}

function isTrainTestFile(relPath: string): boolean {
  const lower = relPath.toLowerCase();
  const parts = lower.split('/');
  const filename = parts[parts.length - 1];
  const isTest = filename.startsWith('test_') || filename.endsWith('_test.py');
  return isTest && !isHiddenTestFile(relPath);
}

function verifyBareMetalStubOnly(sourceCode: string): string | null {
  if (!/^\s*def\s+[a-zA-Z_]\w*\s*\(/m.test(sourceCode)) {
    return 'Arena 1 source file must declare at least one Python function (def ...).';
  }
  if (!sourceCode.includes('NotImplementedError')) {
    return 'Arena 1 function stubs must raise NotImplementedError with zero solution logic.';
  }
  if (/^\s+return\b/m.test(sourceCode)) {
    return 'Arena 1 stub leaked implementation logic (contains a return statement). Strip solution body and raise NotImplementedError only.';
  }
  if (/^\s+(for|while)\s+/m.test(sourceCode)) {
    return 'Arena 1 stub leaked loop logic. Keep declarations, docstrings, and raise NotImplementedError only.';
  }
  return null;
}

function validateArenaDraft(
  rawText: string,
  arena: TargetArena
): { valid: boolean; data?: GeneratedArenaDraft; error?: string } {
  try {
    const cleaned = cleanModelOutput(rawText);
    const parsed: unknown = JSON.parse(cleaned);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return { valid: false, error: 'Model output is not a JSON object.' };
    }

    const record = parsed as Record<string, unknown>;
    const title = typeof record.title === 'string' ? record.title.trim() : '';
    const brief = typeof record.brief === 'string' ? record.brief.trim() : '';
    const rawEntry = typeof record.entryFile === 'string' ? record.entryFile : '';
    const rawFiles = record.files;

    if (!title || !brief) {
      return { valid: false, error: 'Missing non-empty "title" or "brief".' };
    }

    if (!rawFiles || typeof rawFiles !== 'object' || Array.isArray(rawFiles)) {
      return { valid: false, error: '"files" must be a JSON object mapping file paths to code.' };
    }

    const files: Record<string, string> = {};
    for (const [rawPath, rawContent] of Object.entries(rawFiles as Record<string, unknown>)) {
      const safePath = sanitizeRelativePath(rawPath);
      if (!safePath) {
        return { valid: false, error: `Invalid file path in files map: ${rawPath}` };
      }
      if (typeof rawContent !== 'string' || rawContent.trim().length === 0) {
        return { valid: false, error: `File "${safePath}" has empty or non-string content.` };
      }
      files[safePath] = rawContent;
    }

    const filePaths = Object.keys(files);
    const trainTests = filePaths.filter(isTrainTestFile);
    const hiddenTests = filePaths.filter(isHiddenTestFile);
    const sourcePyFiles = filePaths.filter(
      (p) => p.endsWith('.py') && !isTrainTestFile(p) && !isHiddenTestFile(p)
    );

    if (trainTests.length === 0) {
      return {
        valid: false,
        error: 'Must include a public train test file such as "tests/test_train.py".',
      };
    }
    if (hiddenTests.length === 0) {
      return {
        valid: false,
        error: 'Must include a hidden audit test file such as "tests/test_hidden_audit.py".',
      };
    }
    if (sourcePyFiles.length === 0) {
      return {
        valid: false,
        error: 'Must include at least one Python source file under "src/".',
      };
    }

    if (arena === 'arena_1_bare_metal') {
      for (const srcPath of sourcePyFiles) {
        const stubIssue = verifyBareMetalStubOnly(files[srcPath]);
        if (stubIssue) {
          return { valid: false, error: `${srcPath}: ${stubIssue}` };
        }
      }
    } else {
      // Arena 2 requires a multi-folder source layout (e.g., src/ + src/utils/)
      const sourceDirs = new Set(
        sourcePyFiles.map((p) => {
          const idx = p.lastIndexOf('/');
          return idx > 0 ? p.slice(0, idx) : '';
        })
      );
      if (sourcePyFiles.length < 2 || sourceDirs.size < 2) {
        return {
          valid: false,
          error:
            'Arena 2 must span at least 2 Python source files across at least 2 folders (for example "src/main.py" and "src/utils/helpers.py").',
        };
      }
    }

    const safeEntry = sanitizeRelativePath(rawEntry);
    const entryFile = safeEntry && files[safeEntry] ? safeEntry : sourcePyFiles[0];

    const rawHints = Array.isArray(record.hints) ? record.hints : [];
    const hints = rawHints
      .filter((h): h is string => typeof h === 'string' && h.trim().length > 0)
      .map((h) => h.trim())
      .slice(0, 4);

    if (hints.length === 0) {
      return { valid: false, error: 'Include 2-3 non-empty Socratic "hints" strings.' };
    }

    const bugSymptom =
      typeof record.bugSymptom === 'string' && record.bugSymptom.trim()
        ? record.bugSymptom.trim()
        : undefined;
    const hallucinationCategory =
      typeof record.hallucinationCategory === 'string' && record.hallucinationCategory.trim()
        ? record.hallucinationCategory.trim()
        : undefined;

    if (arena === 'arena_2_hallucination_lab' && !bugSymptom) {
      return {
        valid: false,
        error: 'Arena 2 requires a non-empty "bugSymptom" describing the failure without spoiling the exact fix.',
      };
    }

    return {
      valid: true,
      data: {
        title,
        brief,
        entryFile,
        files,
        folders: deriveFolders(filePaths),
        hints,
        bugSymptom,
        hallucinationCategory: hallucinationCategory || (arena === 'arena_2_hallucination_lab' ? 'silent_semantic_bug' : undefined),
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
  const timeoutId = setTimeout(() => controller.abort(), 28000);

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
  const groq70b: CandidateProvider | null = hasSecret(env.GROQ_API_KEY)
    ? {
        id: 'groq',
        label: 'Groq',
        url: 'https://api.groq.com/openai/v1/chat/completions',
        model: 'llama-3.3-70b-versatile',
        apiKey: env.GROQ_API_KEY.trim(),
        extraBody: { max_completion_tokens: 2400 },
      }
    : null;

  const groqFast: CandidateProvider | null = hasSecret(env.GROQ_API_KEY)
    ? {
        id: 'groq',
        label: 'Groq',
        url: 'https://api.groq.com/openai/v1/chat/completions',
        model: 'openai/gpt-oss-20b',
        apiKey: env.GROQ_API_KEY.trim(),
        extraBody: { max_completion_tokens: 2400, reasoning_effort: 'low' },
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
          'X-Title': 'OpenForge AI Arena Generator',
        },
        extraBody: { max_tokens: 2400 },
      }
    : null;

  const candidates: CandidateProvider[] = [];
  if (selectedModel === 'groq:openai/gpt-oss-20b') {
    if (groqFast) candidates.push(groqFast);
    if (groq70b) candidates.push(groq70b);
    if (openRouterFree) candidates.push(openRouterFree);
    return candidates;
  }
  if (selectedModel === 'openrouter:openrouter/free') {
    if (openRouterFree) candidates.push(openRouterFree);
    if (groq70b) candidates.push(groq70b);
    if (groqFast) candidates.push(groqFast);
    return candidates;
  }

  // Prefer 70B for structured multi-file Python generation, then fast Groq, then OpenRouter
  if (groq70b) candidates.push(groq70b);
  if (groqFast) candidates.push(groqFast);
  if (openRouterFree) candidates.push(openRouterFree);
  return candidates;
}

function buildSystemPrompt(arena: TargetArena): string {
  if (arena === 'arena_1_bare_metal') {
    return [
      'You are the OpenForge AI Arena 1 Bare-Metal Python Problem Generator.',
      'Generate a crisp, deterministic Python 3.12 coding problem using standard library only (no third-party packages except optional `pytest.raises` or `pytest.approx`).',
      'STRICT RULES:',
      '1. `src/solution.py` MUST contain ONLY function declarations, type annotations, crystal-clear docstrings specifying every edge case, and `raise NotImplementedError("...")`. NEVER include implementation code, loops, or return statements inside `src/solution.py`.',
      '2. `tests/test_train.py` MUST have 2-3 basic `def test_*():` functions importing from `src.solution`.',
      '3. `tests/test_hidden_audit.py` MUST have 2-3 rigorous edge-case `def test_*():` functions testing requirements explicitly stated in the docstring.',
      '4. Every test must be mathematically verified, deterministic, and execute in under 50 milliseconds.',
      'Respond ONLY with a valid raw JSON object matching this exact schema (no markdown fences, no extra keys):',
      '{"title":"short title","brief":"2-3 sentence problem brief","entryFile":"src/solution.py","files":{"src/solution.py":"...","tests/test_train.py":"...","tests/test_hidden_audit.py":"..."},"hints":["hint 1","hint 2","hint 3"]}',
    ].join('\n');
  }

  return [
    'You are the OpenForge AI Arena 2 Multi-Folder Hallucination Lab Generator.',
    'Generate a realistic multi-folder Python 3.12 mini-project containing a plausible AI-generated SILENT SEMANTIC BUG.',
    'STRICT RULES (VERIFIED AUTOMATICALLY BY PYODIDE):',
    '1. Include at least TWO Python source files across TWO folders: `src/service.py` (importing from `src.utils.helpers`) and `src/utils/helpers.py`. Use standard library only.',
    '2. Document the TRUE intended behavior clearly in function docstrings so a careful engineer can diagnose and fix the bug.',
    '3. Embed a subtle, realistic bug (such as an off-by-one boundary, shallow-copy mutation, wrong tie-breaker, or missing cap) inside the implementation.',
    '4. CRITICAL INVARIANT: `tests/test_train.py` (2-3 `def test_*():` functions) MUST PASS 100% on your initial buggy code!',
    '5. CRITICAL INVARIANT: `tests/test_hidden_audit.py` (2-3 `def test_*():` functions) MUST FAIL on your initial buggy code, and MUST PASS once the documented bug is fixed!',
    '6. Avoid infinite loops or random/time-dependent values. Every test must finish in under 50 milliseconds.',
    'Respond ONLY with a valid raw JSON object matching this exact schema (no markdown fences, no extra keys):',
    '{"title":"short title","brief":"2-3 sentence lab mission","bugSymptom":"1-2 sentences describing what breaks in production without spoiling the exact code fix","hallucinationCategory":"short_snake_case_tag","entryFile":"src/utils/helpers.py","files":{"src/utils/helpers.py":"...","src/service.py":"...","tests/test_train.py":"...","tests/test_hidden_audit.py":"..."},"hints":["socratic hint 1","socratic hint 2","socratic hint 3"]}',
  ].join('\n');
}

export const onRequestPost: PagesFunction<Env> = async ({ request, env }) => {
  let arena: TargetArena = 'arena_1_bare_metal';
  let topic = 'Sliding Windows';
  let difficulty = 'intermediate';
  let selectedModel = 'auto';
  let repairContext: { previousDraft?: unknown; gateError?: string } | null = null;

  try {
    const body = (await request.json()) as {
      arena?: unknown;
      topic?: unknown;
      difficulty?: unknown;
      modelId?: unknown;
      repairContext?: { previousDraft?: unknown; gateError?: unknown };
    };

    if (
      body.arena === 'arena_1_bare_metal' ||
      body.arena === 'arena_2_hallucination_lab'
    ) {
      arena = body.arena;
    } else {
      return jsonResponse({ ok: false, error: 'Invalid arena identifier.' }, 400);
    }

    if (typeof body.topic === 'string' && body.topic.trim()) {
      topic = body.topic.trim().slice(0, 80);
    }
    if (
      body.difficulty === 'foundations' ||
      body.difficulty === 'intermediate' ||
      body.difficulty === 'hard'
    ) {
      difficulty = body.difficulty;
    }
    if (typeof body.modelId === 'string' && body.modelId.trim()) {
      selectedModel = body.modelId.trim().slice(0, 100);
    }
    if (body.repairContext && typeof body.repairContext.gateError === 'string') {
      repairContext = {
        previousDraft: body.repairContext.previousDraft,
        gateError: body.repairContext.gateError.slice(0, 1200),
      };
    }
  } catch {
    return jsonResponse({ ok: false, error: 'Invalid JSON request payload.' }, 400);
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
          model: byokModel || 'llama-3.3-70b-versatile',
          apiKey: byokKey,
          extraBody: { max_completion_tokens: 2400 },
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
            'X-Title': 'OpenForge AI Arena Generator (BYOK)',
          },
          extraBody: { max_tokens: 2400 },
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
          extraBody: { max_tokens: 2400 },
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
        error: 'No AI providers configured on server.',
      },
      503
    );
  }

  const systemPrompt = buildSystemPrompt(arena);
  const userPrompt = repairContext
    ? [
        `Topic: ${topic} | Difficulty: ${difficulty}`,
        'Your previous generated workspace failed the automated Pyodide Pre-Flight Verification Gate:',
        `Gate Error: ${repairContext.gateError}`,
        `Previous Draft JSON: ${JSON.stringify(repairContext.previousDraft).slice(0, 4500)}`,
        'Fix the workspace cleanly so it satisfies ALL strict invariants (for Arena 2: Train tests MUST pass 100% on the buggy code AND Hidden tests MUST fail on the buggy code). Return ONLY the repaired raw JSON object.',
      ].join('\n\n')
    : `Generate a fresh, creative ${difficulty}-level challenge on the topic "${topic}". Double-check all arithmetic and assertions mentally before outputting raw JSON.`;

  const failoverTrace: FailoverTraceItem[] = [];
  const keySource: 'trust_pool' | 'learner_byok' = isByok ? 'learner_byok' : 'trust_pool';

  for (const provider of candidates) {
    const startedAt = Date.now();
    try {
      const initial = await callProvider(provider, [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: userPrompt },
      ]);

      const firstCheck = validateArenaDraft(initial.content, arena);
      if (firstCheck.valid && firstCheck.data) {
        return jsonResponse({
          ok: true,
          provider: provider.label,
          model: initial.resolvedModel,
          keySource,
          latencyMs: Date.now() - startedAt,
          repaired: false,
          failoverTrace,
          challenge: firstCheck.data,
        });
      }

      // Mandatory 1 automatic self-repair retry for schema or stub violations
      const repair = await callProvider(provider, [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: userPrompt },
        { role: 'assistant', content: initial.content },
        {
          role: 'user',
          content: `Your output failed strict validation: ${firstCheck.error}. Repair it immediately and return ONLY the valid raw JSON object with no markdown fences.`,
        },
      ]);

      const secondCheck = validateArenaDraft(repair.content, arena);
      if (secondCheck.valid && secondCheck.data) {
        return jsonResponse({
          ok: true,
          provider: provider.label,
          model: repair.resolvedModel,
          keySource,
          latencyMs: Date.now() - startedAt,
          repaired: true,
          failoverTrace,
          challenge: secondCheck.data,
        });
      }

      failoverTrace.push({
        provider: provider.label,
        model: repair.resolvedModel,
        reason: `Validation failed after self-repair: ${secondCheck.error}`,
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
      error: 'All configured providers failed to generate a valid arena challenge.',
      failoverTrace,
    },
    502
  );
};