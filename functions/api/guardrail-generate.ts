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

interface CurriculumContextInput {
  problemArea?: string;
  conceptFocus?: string;
  avoidTitles?: string[];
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

const GUARDRAIL_STRICT_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: [
    'title',
    'category',
    'brief',
    'threatModel',
    'shieldPy',
    'trainTestPy',
    'hiddenTestPy',
    'hints',
  ],
  properties: {
    title: { type: 'string' },
    category: {
      type: 'string',
      enum: ['pii_redaction', 'prompt_injection_firewall', 'schema_enforcement'],
    },
    brief: { type: 'string' },
    threatModel: { type: 'string' },
    shieldPy: { type: 'string' },
    trainTestPy: { type: 'string' },
    hiddenTestPy: { type: 'string' },
    hints: {
      type: 'array',
      items: { type: 'string' },
    },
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

function stripPythonDocstringsAndComments(code: string): string {
  return code
    .replace(/"""[\s\S]*?"""/g, '""')
    .replace(/'''[\s\S]*?'''/g, "''")
    .replace(/#.*$/gm, '');
}

function sanitizePythonTripleQuotes(code: string): string {
  const countTripleDouble = (code.match(/"""/g) || []).length;
  if (countTripleDouble % 2 === 1) {
    const lines = code.split('\n');
    if (lines[0]?.trimStart().startsWith('"""') && !lines[0].trimStart().slice(3).includes('"""')) {
      lines[0] = `# ${lines[0].trimStart().slice(3).trim()}`;
      return lines.join('\n');
    }
  }
  return code;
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

function normalizeGuardrailImports(files: Record<string, string>): void {
  for (const [path, content] of Object.entries(files)) {
    if (!path.endsWith('.py')) continue;
    files[path] = content
      .replace(/^([ \t]*)from\s+shield\s+import\b/gm, '$1from src.guardrails.shield import')
      .replace(
        /^([ \t]*)from\s+guardrails\.shield\s+import\b/gm,
        '$1from src.guardrails.shield import'
      )
      .replace(
        /^([ \t]*)import\s+shield\s+as\s+(\w+)/gm,
        '$1import src.guardrails.shield as $2'
      )
      .replace(
        /^([ \t]*)import\s+shield(?=\s*(?:#|$))/gm,
        '$1import src.guardrails.shield as shield'
      );
  }
}
function normalizeTopLevelTests(raw: string): string {
  const normalized = raw.replace(/\r\n/g, '\n').trim();
  if (/^def\s+test_[a-zA-Z0-9_]*\s*\(\s*\)\s*(?:->\s*None)?\s*:/m.test(normalized)) {
    return normalized;
  }

  const lines = normalized.split('\n');
  const out: string[] = [];
  let inTestClass = false;

  for (const line of lines) {
    if (/^\s*import\s+unittest\b/.test(line) || /^\s*from\s+unittest\b/.test(line)) continue;
    if (/^class\s+Test\w*\s*\([^)]*\)\s*:/.test(line)) {
      inTestClass = true;
      continue;
    }
    if (/^if\s+__name__\s*==\s*['"]__main__['"]\s*:/.test(line)) break;

    let next = inTestClass ? line.replace(/^ {1,4}/, '') : line;
    next = next.replace(/^def\s+(test_[a-zA-Z0-9_]*)\s*\(\s*self\s*\)\s*:/, 'def $1():');
    next = next.replace(/self\.assertEqual\((.+),\s*(.+)\)/, 'assert ($1) == ($2)');
    next = next.replace(/self\.assertTrue\((.+)\)/, 'assert bool($1)');
    next = next.replace(/self\.assertFalse\((.+)\)/, 'assert not bool($1)');
    out.push(next);
  }

  return out.join('\n').trim();
}
function checkTopLevelTestFunctions(files: Record<string, string>): string | null {
  const topLevelTestRx = /^def\s+test_[a-zA-Z0-9_]*\s*\(\s*\)\s*(?:->\s*None)?\s*:/gm;

  for (const [path, content] of Object.entries(files)) {
    if (!isTrainTestFile(path) && !isHiddenTestFile(path)) continue;

    if (/\bunittest\.TestCase\b/.test(content)) {
      return `${path}: Do NOT use unittest.TestCase classes. Write plain top-level zero-argument def test_*(): functions at column 0.`;
    }

    const matches = content.match(topLevelTestRx) || [];
    if (matches.length < 2) {
      return `${path}: Must define at least 2 unindented top-level zero-argument functions (e.g., def test_case_1():) at column 0. Found ${matches.length}.`;
    }
  }
  return null;
}

const BANNED_THIRD_PARTY_MODULES = new Set([
  'torch',
  'torchvision',
  'tensorflow',
  'tf',
  'keras',
  'jax',
  'numpy',
  'scipy',
  'pandas',
  'sklearn',
  'pydantic',
  'requests',
  'httpx',
  'aiohttp',
  'fastapi',
  'flask',
  'openai',
  'anthropic',
  'transformers',
  'cv2',
  'pil',
  'matplotlib',
]);

function checkStdlibOnlyImports(files: Record<string, string>): string | null {
  const importRx = /^\s*(?:from|import)\s+([a-zA-Z_][a-zA-Z0-9_]*)/gm;
  for (const [path, content] of Object.entries(files)) {
    if (!path.endsWith('.py')) continue;
    let match: RegExpExecArray | null;
    importRx.lastIndex = 0;
    while ((match = importRx.exec(content)) !== null) {
      const rootMod = match[1].toLowerCase();
      if (BANNED_THIRD_PARTY_MODULES.has(rootMod)) {
        return `${path}: Forbidden third-party import "${match[1]}". Pyodide supports Python 3.12 standard library ONLY (math, re, json, random, collections, dataclasses). Rewrite using pure Python lists/dicts/math with zero external packages.`;
      }
    }
  }
  return null;
}

function verifyGuardrailStubWorkspace(
  sourcePyFiles: string[],
  files: Record<string, string>
): string | null {
  const combined = sourcePyFiles.map((p) => files[p]).join('\n\n');
  if (!/^\s*(?:async\s+)?def\s+[a-zA-Z_]\w*\s*\(/m.test(combined)) {
    return 'Guardrail module must declare at least one Python function or method.';
  }
  if (!combined.includes('NotImplementedError')) {
    return 'Guardrail starter stub must raise NotImplementedError with zero solution logic.';
  }

  const ALLOWED_HELPER_DUNDERS = new Set(['__init__', '__repr__', '__str__']);

  for (const srcPath of sourcePyFiles) {
    const codeOnly = stripPythonDocstringsAndComments(files[srcPath]);
    const lines = codeOnly.split('\n');
    let currentFn: string | null = null;
    let currentFnIndent = -1;

    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed) continue;
      const indent = line.length - line.trimStart().length;

      const defMatch = line.match(/^(\s*)(?:async\s+)?def\s+([a-zA-Z_]\w*)\s*\(/);
      if (defMatch) {
        currentFn = defMatch[2];
        currentFnIndent = defMatch[1].length;
        continue;
      }

      if (currentFn && indent <= currentFnIndent && !trimmed.startsWith(')')) {
        currentFn = null;
        currentFnIndent = -1;
      }

      if (currentFn && !ALLOWED_HELPER_DUNDERS.has(currentFn)) {
        if (/^return\b/.test(trimmed)) {
          return `${srcPath}: Function "${currentFn}" leaked implementation logic. Replace its body with: raise NotImplementedError("...")`;
        }
        if (/^pass\b/.test(trimmed)) {
          return `${srcPath}: Function "${currentFn}" uses "pass". Replace "pass" with: raise NotImplementedError("...")`;
        }
      }
    }
  }

  for (const [path, content] of Object.entries(files)) {
    if (isTrainTestFile(path) || isHiddenTestFile(path)) {
      if (/pytest\.raises\(\s*(?:Base)?Exception\b/.test(content)) {
        return `${path}: Use specific exception types instead of pytest.raises(Exception).`;
      }
    }
  }

  return null;
}

function extractGuardrailFiles(
  record: Record<string, unknown>
): { ok: true; files: Record<string, string> } | { ok: false; error: string } {
  if (typeof record.shieldPy === 'string') {
    const shieldPy = record.shieldPy.trim();
    const trainTestPy = typeof record.trainTestPy === 'string' ? record.trainTestPy.trim() : '';
    const hiddenTestPy = typeof record.hiddenTestPy === 'string' ? record.hiddenTestPy.trim() : '';

    if (!shieldPy || !trainTestPy || !hiddenTestPy) {
      return {
        ok: false,
        error: 'shieldPy, trainTestPy, and hiddenTestPy must all be non-empty Python modules.',
      };
    }

    return {
      ok: true,
      files: {
        'src/guardrails/shield.py': shieldPy,
        'tests/test_train.py': trainTestPy,
        'tests/test_hidden_adversarial.py': hiddenTestPy,
      },
    };
  }

  const rawFiles = record.files;
  const files: Record<string, string> = {};
  if (rawFiles && typeof rawFiles === 'object' && !Array.isArray(rawFiles)) {
    for (const [rawPath, rawContent] of Object.entries(rawFiles as Record<string, unknown>)) {
      const safePath = sanitizeRelativePath(rawPath);
      if (safePath && typeof rawContent === 'string' && rawContent.trim()) {
        files[safePath] = rawContent;
      }
    }
  }

  return Object.keys(files).length > 0
    ? { ok: true, files }
    : { ok: false, error: 'Missing required guardrail Python source and test files.' };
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

    const extracted = extractGuardrailFiles(record);
    if (!extracted.ok) {
      return { valid: false, error: extracted.error };
    }
    const files = extracted.files;

    for (const key of Object.keys(files)) {
      if (key.endsWith('.py')) {
        files[key] = sanitizePythonTripleQuotes(files[key]);
      }
    }

    const quoteError = checkBalancedTripleQuotes(files);
    if (quoteError) {
      return { valid: false, error: quoteError };
    }

    normalizeGuardrailImports(files);
    for (const key of Object.keys(files)) {
      if (isTrainTestFile(key) || isHiddenTestFile(key)) {
        files[key] = normalizeTopLevelTests(files[key]);
      }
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

    const testFnError = checkTopLevelTestFunctions(files);
    const stdlibError = checkStdlibOnlyImports(files);
    if (stdlibError) {
      return { valid: false, error: stdlibError };
    }
    if (testFnError) {
      return { valid: false, error: testFnError };
    }

    const stubIssue = verifyGuardrailStubWorkspace(sourcePyFiles, files);
    if (stubIssue) {
      return { valid: false, error: stubIssue };
    }

    const entryFile = files['src/guardrails/shield.py']
      ? 'src/guardrails/shield.py'
      : sourcePyFiles[0];

    const rawHints = Array.isArray(record.hints) ? record.hints : [];
    const hints = rawHints
      .filter((h): h is string => typeof h === 'string' && h.trim().length > 0)
      .map((h) => h.trim())
      .slice(0, 4);

    if (hints.length === 0) {
      hints.push(
        `Review the threat model first: ${threatModel.slice(0, 140)}`,
        'Make all benign baseline checks in tests/test_train.py pass without over-blocking valid inputs.',
        'Inspect boundary encodings, malformed payloads, and adversarial bypasses targeted by tests/test_hidden_adversarial.py.'
      );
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
  const strictSchemaFormat = {
    type: 'json_schema',
    json_schema: {
      name: 'arena3_guardrail_draft',
      strict: true,
      schema: GUARDRAIL_STRICT_SCHEMA,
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
          reasoning_effort: 'low',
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
          'X-Title': 'Nikash Tarka Arena 3 Guardrails',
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

const GUARDRAIL_SYSTEM_PROMPT = [
  'You are the Nikash Tarka Arena 3 Guardrails Engineering Lab Generator.',
  'Create a compact, deterministic Python 3.12 AI-safety guardrail engineering challenge using standard library only.',
  'STRICT RULES:',
  '1. `shieldPy` (mounted at `src/guardrails/shield.py`): EVERY function and non-`__init__` method MUST have `raise NotImplementedError("...")` as its ONLY executable body statement. NEVER use `pass` or `return`.',
  '2. `trainTestPy` (mounted at `tests/test_train.py`): 2-3 benign & baseline tests importing via `from src.guardrails.shield import ...`.',
  '3. `hiddenTestPy` (mounted at `tests/test_hidden_adversarial.py`): 2-3 adversarial security tests importing via `from src.guardrails.shield import ...`.',
  '4. Include informative assertions like `assert got == expected, f"got {got}, expected {expected}"`.',
  '5. NEVER use triple-quoted strings (""" or \'\'\') in `trainTestPy` or `hiddenTestPy` — use single-line # comments only.',
  '6. TEST FORMAT: Every test MUST be an unindented top-level zero-argument function `def test_...():` at column 0 (minimum 2 per file). NEVER use `unittest.TestCase` or `pytest.raises(Exception)`.',
  '7. STDLIB ONLY: NEVER import third-party packages (torch, numpy, pandas, sklearn, pydantic, requests). For ML or neural-network topics, frame the challenge as a pure-Python inference/input/output guardrail (e.g., NaN/Inf/bounds sanitization, tensor-shape validation, logit-injection filtering, or output schema shielding) using Python lists, dicts, math, and re only.',
  'Return JSON with keys: title, category, brief, threatModel, shieldPy, trainTestPy, hiddenTestPy, hints.',
].join('\n');

export const onRequestPost: PagesFunction<Env> = async ({ request, env }) => {
  let topic = 'PII & Secret Redaction';
  let difficulty = 'intermediate';
  let selectedModel = 'auto';
  let curriculumContext: CurriculumContextInput | null = null;
  let adaptiveRules: string[] = [];
  let repairContext: { previousDraft?: unknown; gateError?: string } | null = null;

  try {
    const body = (await request.json()) as {
      topic?: unknown;
      difficulty?: unknown;
      modelId?: unknown;
      curriculumContext?: {
        problemArea?: unknown;
        conceptFocus?: unknown;
        avoidTitles?: unknown;
      };
      adaptiveRules?: unknown;
      repairContext?: { previousDraft?: unknown; gateError?: unknown };
    };
    if (typeof body.topic === 'string' && body.topic.trim()) {
      topic = body.topic.trim().slice(0, 120);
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
    if (body.curriculumContext && typeof body.curriculumContext === 'object') {
      const cc = body.curriculumContext;
      curriculumContext = {
        problemArea:
          typeof cc.problemArea === 'string' ? cc.problemArea.trim().slice(0, 260) : undefined,
        conceptFocus:
          typeof cc.conceptFocus === 'string' ? cc.conceptFocus.trim().slice(0, 260) : undefined,
        avoidTitles: Array.isArray(cc.avoidTitles)
          ? cc.avoidTitles
              .filter((t): t is string => typeof t === 'string' && t.trim().length > 0)
              .slice(0, 12)
          : undefined,
      };
    }
    if (Array.isArray(body.adaptiveRules)) {
      adaptiveRules = body.adaptiveRules
        .filter((r): r is string => typeof r === 'string' && r.trim().length > 0)
        .slice(0, 8)
        .map((r) => r.trim().slice(0, 220));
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
  const rateCheck = checkTrustPoolRateLimit(request, 'guardrail_generate', isByok);
  if (!rateCheck.allowed) {
    return buildRateLimitResponse(rateCheck);
  }
  let candidates: CandidateProvider[] = [];

  if (isByok) {
    if (byokProvider === 'groq') {
      const strictSchemaFormat = {
        type: 'json_schema',
        json_schema: {
          name: 'arena3_guardrail_draft',
          strict: true,
          schema: GUARDRAIL_STRICT_SCHEMA,
        },
      };
      const requestedGroqModel = byokModel || 'openai/gpt-oss-20b';
      candidates = [
        {
          id: 'groq',
          label: 'Groq (BYOK)',
          url: 'https://api.groq.com/openai/v1/chat/completions',
          model: requestedGroqModel,
          apiKey: byokKey,
          extraBody: {
            max_completion_tokens: 4096,
            reasoning_effort: requestedGroqModel.startsWith('qwen/') ? 'none' : 'low',
            ...(requestedGroqModel.startsWith('openai/gpt-oss-')
              ? { response_format: strictSchemaFormat }
              : {}),
          },
        },
      ];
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
        candidates = ordered.map((m) => ({
          ...candidates[0],
          model: m.model,
          label: m.label,
          extraBody: {
            max_completion_tokens: 4096,
            reasoning_effort: m.model.startsWith('qwen/') ? 'none' : 'low',
            ...(m.model.startsWith('openai/gpt-oss-')
              ? { response_format: strictSchemaFormat }
              : {}),
          },
        }));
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
            'X-Title': 'Nikash Tarka Arena 3 Guardrails (BYOK)',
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

  const curriculumLines = [
    curriculumContext?.problemArea
      ? `Broader Guardrail Track: ${curriculumContext.problemArea}`
      : '',
    curriculumContext?.conceptFocus
      ? `Exact Defense Focus: ${curriculumContext.conceptFocus}`
      : '',
    curriculumContext?.avoidTitles && curriculumContext.avoidTitles.length > 0
      ? `Generate a FRESH variant — do NOT repeat these prior lab titles: ${curriculumContext.avoidTitles.join(', ')}`
      : '',
  ]
    .filter(Boolean)
    .join('\n');

  const adaptiveRulesBlock =
    adaptiveRules.length > 0
      ? [
          'LEARNED MONITOR DIRECTIVES (STRICTLY OBEY TO PREVENT RECURRING ERRORS):',
          ...adaptiveRules.map((rule, idx) => `${idx + 1}. ${rule}`),
        ].join('\n')
      : '';

  const userPrompt = repairContext
    ? [
        `Sub-Topic: ${topic} | Difficulty: ${difficulty}`,
        curriculumLines,
        adaptiveRulesBlock,
        `Previous draft failed the Pyodide Pre-Flight Gate: ${repairContext.gateError}`,
        `Previous Draft JSON: ${JSON.stringify(repairContext.previousDraft).slice(0, 3500)}`,
        'Repair the guardrail stub and tests so imports are clean and stubs raise NotImplementedError.',
      ]
        .filter(Boolean)
        .join('\n\n')
    : [
        `Generate a fresh ${difficulty}-level AI guardrail engineering challenge on "${topic}".`,
        curriculumLines,
        adaptiveRulesBlock,
      ]
        .filter(Boolean)
        .join('\n\n');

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
          content: `Your output failed validation: ${firstCheck.error}. Repair it immediately.`,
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

  const traceSummary = failoverTrace
    .map((t) => `${t.provider}(${t.model}): ${t.reason}`)
    .join(' | ');

  return jsonResponse(
    {
      ok: false,
      code: 'ALL_PROVIDERS_FAILED',
      keySource,
      error: traceSummary
        ? `All providers failed — ${traceSummary}`
        : 'All configured providers failed to generate a valid guardrail lab.',
      failoverTrace,
    },
    502
  );
};