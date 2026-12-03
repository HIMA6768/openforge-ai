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

interface GeneratedGuardrailDraft {
  title: string;
  category: 'pii_redaction' | 'prompt_injection_firewall' | 'schema_enforcement';
  brief: string;
  threatModel: string;
  entryFile: string;
  files: Record<string, string>;
  folders: string[];
  hints: string[];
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

function verifyGuardrailStubOnly(sourceCode: string): string | null {
  if (!/^\s*def\s+[a-zA-Z_]\w*\s*\(/m.test(sourceCode)) {
    return 'Guardrail module must declare at least one Python function.';
  }
  if (!sourceCode.includes('NotImplementedError')) {
    return 'Guardrail starter stub must raise NotImplementedError with zero solution logic.';
  }
  if (/^\s+return\b/m.test(sourceCode)) {
    return 'Guardrail starter stub leaked implementation logic (contains return statement).';
  }
  return null;
}

function validateGuardrailDraft(rawText: string): {
  valid: boolean;
  data?: GeneratedGuardrailDraft;
  error?: string;
} {
  try {
    const cleaned = cleanModelOutput(rawText);
    const parsed: unknown = JSON.parse(cleaned);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return { valid: false, error: 'Model output is not a JSON object.' };
    }

    const record = parsed as Record<string, unknown>;
    const title = typeof record.title === 'string' ? record.title.trim() : '';
    const brief = typeof record.brief === 'string' ? record.brief.trim() : '';
    const threatModel =
      typeof record.threatModel === 'string' ? record.threatModel.trim() : '';
    const rawEntry = typeof record.entryFile === 'string' ? record.entryFile : '';
    const rawFiles = record.files;

    const rawCat = record.category;
    const category: GeneratedGuardrailDraft['category'] =
      rawCat === 'pii_redaction' ||
      rawCat === 'prompt_injection_firewall' ||
      rawCat === 'schema_enforcement'
        ? rawCat
        : 'prompt_injection_firewall';

    if (!title || !brief || !threatModel) {
      return {
        valid: false,
        error: 'Missing non-empty "title", "brief", or "threatModel".',
      };
    }

    if (!rawFiles || typeof rawFiles !== 'object' || Array.isArray(rawFiles)) {
      return { valid: false, error: '"files" must map relative paths to Python code.' };
    }

    const files: Record<string, string> = {};
    for (const [rawPath, rawContent] of Object.entries(rawFiles as Record<string, unknown>)) {
      const safePath = sanitizeRelativePath(rawPath);
      if (!safePath) {
        return { valid: false, error: `Invalid file path: ${rawPath}` };
      }
      if (typeof rawContent !== 'string' || rawContent.trim().length === 0) {
        return { valid: false, error: `File "${safePath}" is empty.` };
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
      return { valid: false, error: 'Must include "tests/test_train.py" for benign checks.' };
    }
    if (hiddenTests.length === 0) {
      return {
        valid: false,
        error: 'Must include "tests/test_hidden_adversarial.py" for adversarial checks.',
      };
    }
    if (sourcePyFiles.length === 0) {
      return { valid: false, error: 'Must include a Python guardrail stub under src/guardrails/.' };
    }

    for (const srcPath of sourcePyFiles) {
      const stubIssue = verifyGuardrailStubOnly(files[srcPath]);
      if (stubIssue) {
        return { valid: false, error: `${srcPath}: ${stubIssue}` };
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
      return { valid: false, error: 'Include 2-3 non-empty Socratic hints.' };
    }

    return {
      valid: true,
      data: {
        title,
        category,
        brief,
        threatModel,
        entryFile,
        files,
        folders: deriveFolders(filePaths),
        hints,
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
        temperature: 0.3,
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
          'X-Title': 'OpenForge AI Arena 3 Guardrails',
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

  if (groq70b) candidates.push(groq70b);
  if (groqFast) candidates.push(groqFast);
  if (openRouterFree) candidates.push(openRouterFree);
  return candidates;
}

const GUARDRAIL_SYSTEM_PROMPT = [
  'You are the OpenForge AI Arena 3 Guardrails Engineering Lab Generator.',
  'Create a deterministic Python 3.12 AI-safety guardrail engineering challenge using standard library only.',
  'STRICT RULES:',
  '1. Place the starter stub in `src/guardrails/shield.py` with ONLY function declarations, type hints, exact requirement docstrings, and `raise NotImplementedError("...")`. ZERO implementation code or return statements.',
  '2. Place 2-3 benign & baseline tests in `tests/test_train.py` (verifying normal inputs pass without false positives).',
  '3. Place 2-3 adversarial security tests in `tests/test_hidden_adversarial.py` (testing attacks, bypasses, and false-positive edge cases).',
  '4. Include helpful assertion messages like `assert got == expected, f"got {got}"`.',
  '5. Every test must be deterministic and run in under 50ms.',
  'Respond ONLY with a valid raw JSON object (no markdown fences, no extra keys):',
  '{"title":"short title","category":"pii_redaction|prompt_injection_firewall|schema_enforcement","brief":"2-3 sentence mission","threatModel":"1-2 sentences on what attack this guardrail stops","entryFile":"src/guardrails/shield.py","files":{"src/guardrails/shield.py":"...","tests/test_train.py":"...","tests/test_hidden_adversarial.py":"..."},"hints":["hint 1","hint 2","hint 3"]}',
].join('\n');

export const onRequestPost: PagesFunction<Env> = async ({ request, env }) => {
  let topic = 'PII & Secret Redaction';
  let difficulty = 'intermediate';
  let selectedModel = 'auto';
  let repairContext: { previousDraft?: unknown; gateError?: string } | null = null;

  try {
    const body = (await request.json()) as {
      topic?: unknown;
      difficulty?: unknown;
      modelId?: unknown;
      repairContext?: { previousDraft?: unknown; gateError?: unknown };
    };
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
            'X-Title': 'OpenForge AI Arena 3 Guardrails (BYOK)',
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
      { ok: false, code: 'NO_PROVIDERS_CONFIGURED', error: 'No AI providers configured on server.' },
      503
    );
  }

  const userPrompt = repairContext
    ? [
        `Topic: ${topic} | Difficulty: ${difficulty}`,
        `Previous draft failed the Pyodide Pre-Flight Gate: ${repairContext.gateError}`,
        `Previous Draft JSON: ${JSON.stringify(repairContext.previousDraft).slice(0, 4500)}`,
        'Repair the guardrail stub and tests so imports are clean and stubs raise NotImplementedError. Return ONLY raw JSON.',
      ].join('\n\n')
    : `Generate a fresh ${difficulty}-level AI guardrail engineering challenge on "${topic}". Return ONLY raw JSON.`;

  const failoverTrace: FailoverTraceItem[] = [];
  const keySource: 'trust_pool' | 'learner_byok' = isByok ? 'learner_byok' : 'trust_pool';

  for (const provider of candidates) {
    const startedAt = Date.now();
    try {
      const initial = await callProvider(provider, [
        { role: 'system', content: GUARDRAIL_SYSTEM_PROMPT },
        { role: 'user', content: userPrompt },
      ]);

      const firstCheck = validateGuardrailDraft(initial.content);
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

      const repair = await callProvider(provider, [
        { role: 'system', content: GUARDRAIL_SYSTEM_PROMPT },
        { role: 'user', content: userPrompt },
        { role: 'assistant', content: initial.content },
        {
          role: 'user',
          content: `Your output failed validation: ${firstCheck.error}. Repair it immediately and return ONLY valid raw JSON with no markdown fences.`,
        },
      ]);

      const secondCheck = validateGuardrailDraft(repair.content);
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
      error: 'All configured providers failed to generate a valid guardrail lab.',
      failoverTrace,
    },
    502
  );
};