import { buildRateLimitResponse, checkTrustPoolRateLimit } from './_rateLimit';
interface Env {
  GROQ_API_KEY?: string;
  OPENROUTER_API_KEY?: string;
}

type TargetArena = 'arena_1_bare_metal' | 'arena_2_hallucination_lab';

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

const ARENA_1_STRICT_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['title', 'brief', 'solutionPy', 'trainTestPy', 'hiddenTestPy', 'hints'],
  properties: {
    title: { type: 'string' },
    brief: { type: 'string' },
    solutionPy: { type: 'string' },
    trainTestPy: { type: 'string' },
    hiddenTestPy: { type: 'string' },
    hints: {
      type: 'array',
      items: { type: 'string' },
    },
  },
};

const ARENA_2_STRICT_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: [
    'title',
    'brief',
    'bugSymptom',
    'hallucinationCategory',
    'bugTrigger',
    'pipelinePy',
    'helpersPy',
    'trainTestPy',
    'hiddenTestPy',
    'hints',
  ],
  properties: {
    title: { type: 'string' },
    brief: { type: 'string' },
    bugSymptom: { type: 'string' },
    hallucinationCategory: { type: 'string' },
    bugTrigger: { type: 'string' },
    pipelinePy: { type: 'string' },
    helpersPy: { type: 'string' },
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

function normalizeArenaImports(files: Record<string, string>, arena: TargetArena): void {
  for (const [path, content] of Object.entries(files)) {
    if (!path.endsWith('.py')) continue;
    let updated = content;

    if (arena === 'arena_2_hallucination_lab') {
      updated = updated
        .replace(/^([ \t]*)from\s+pipeline\s+import\b/gm, '$1from src.pipeline import')
        .replace(/^([ \t]*)import\s+pipeline\s+as\s+(\w+)/gm, '$1import src.pipeline as $2')
        .replace(/^([ \t]*)import\s+pipeline(?=\s*(?:#|$))/gm, '$1import src.pipeline as pipeline')
        .replace(/^([ \t]*)from\s+(?:\.)?utils\.helpers\s+import\b/gm, '$1from src.utils.helpers import')
        .replace(/^([ \t]*)from\s+(?:\.)?utils\s+import\s+helpers\b/gm, '$1from src.utils import helpers')
        .replace(/^([ \t]*)from\s+helpers\s+import\b/gm, '$1from src.utils.helpers import');
    } else {
      updated = updated
        .replace(/^([ \t]*)from\s+solution\s+import\b/gm, '$1from src.solution import')
        .replace(/^([ \t]*)import\s+solution\s+as\s+(\w+)/gm, '$1import src.solution as $2')
        .replace(/^([ \t]*)import\s+solution(?=\s*(?:#|$))/gm, '$1import src.solution as solution');
    }

    files[path] = updated;
  }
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

function verifyArena1StubWorkspace(
  sourcePyFiles: string[],
  files: Record<string, string>
): string | null {
  const combined = sourcePyFiles.map((p) => files[p]).join('\n\n');
  if (!/^\s*(?:async\s+)?def\s+[a-zA-Z_]\w*\s*\(/m.test(combined)) {
    return 'Starter source files must declare at least one Python function or method.';
  }
  if (!combined.includes('NotImplementedError')) {
    return 'Arena 1 starter stub must raise NotImplementedError with zero solution logic.';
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
          return `${srcPath}: Function "${currentFn}" leaked implementation logic ("${trimmed.slice(0, 40)}"). Replace the entire body of "${currentFn}" with: raise NotImplementedError("...")`;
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
        return `${path}: Use specific exception types (e.g., ValueError, KeyError) instead of pytest.raises(Exception), which catches NotImplementedError.`;
      }
    }
  }
  return null;
}

function extractFilesFromRecord(
  record: Record<string, unknown>,
  arena: TargetArena
): { ok: true; files: Record<string, string> } | { ok: false; error: string } {
  if (arena === 'arena_1_bare_metal' && typeof record.solutionPy === 'string') {
    const solutionPy = record.solutionPy.trim();
    const trainTestPy =
      typeof record.trainTestPy === 'string' ? normalizeTopLevelTests(record.trainTestPy) : '';
    const hiddenTestPy =
      typeof record.hiddenTestPy === 'string' ? normalizeTopLevelTests(record.hiddenTestPy) : '';

    if (!solutionPy || !trainTestPy || !hiddenTestPy) {
      return {
        ok: false,
        error: 'solutionPy, trainTestPy, and hiddenTestPy must all be non-empty Python modules.',
      };
    }

    return {
      ok: true,
      files: {
        'src/solution.py': solutionPy,
        'tests/test_train.py': trainTestPy,
        'tests/test_hidden_edge_cases.py': hiddenTestPy,
      },
    };
  }

  if (arena === 'arena_2_hallucination_lab' && typeof record.pipelinePy === 'string') {
    const pipelinePy = record.pipelinePy.trim();
    const helpersPy = typeof record.helpersPy === 'string' ? record.helpersPy.trim() : '';
    const trainTestPy = typeof record.trainTestPy === 'string' ? normalizeTopLevelTests(record.trainTestPy) : '';
    const hiddenTestPy = typeof record.hiddenTestPy === 'string' ? normalizeTopLevelTests(record.hiddenTestPy) : '';

    if (!pipelinePy || !helpersPy || !trainTestPy || !hiddenTestPy) {
      return {
        ok: false,
        error: 'pipelinePy, helpersPy, trainTestPy, and hiddenTestPy must all be non-empty.',
      };
    }

    return {
      ok: true,
      files: {
        'src/pipeline.py': pipelinePy,
        'src/utils/helpers.py': helpersPy,
        'tests/test_train.py': trainTestPy,
        'tests/test_hidden_edge_cases.py': hiddenTestPy,
      },
    };
  }

  const rawFiles = record.files;
  const files: Record<string, string> = {};

  if (Array.isArray(rawFiles)) {
    for (const item of rawFiles) {
      if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
      const entry = item as Record<string, unknown>;
      if (typeof entry.path !== 'string' || typeof entry.content !== 'string') continue;
      const safePath = sanitizeRelativePath(entry.path);
      if (safePath && entry.content.trim()) {
        files[safePath] = entry.content;
      }
    }
  } else if (rawFiles && typeof rawFiles === 'object') {
    for (const [rawPath, rawContent] of Object.entries(rawFiles as Record<string, unknown>)) {
      const safePath = sanitizeRelativePath(rawPath);
      if (safePath && typeof rawContent === 'string' && rawContent.trim()) {
        files[safePath] = rawContent;
      }
    }
  }

  return Object.keys(files).length > 0
    ? { ok: true, files }
    : { ok: false, error: 'Missing required Python source and test file fields.' };
}

function normalizeTopLevelTests(raw: string): string {
  const normalized = raw.replace(/\r\n/g, '\n').trim();
  if (/^def\s+test_[a-zA-Z0-9_]*\s*\(\s*\)\s*:/m.test(normalized)) {
    return normalized;
  }

  // Unwrap unittest.TestCase class methods into column-0 zero-arg functions
  const lines = normalized.split('\n');
  const out: string[] = [];
  let inTestClass = false;

  for (const line of lines) {
    if (/^\s*import\s+unittest\b/.test(line) || /^\s*from\s+unittest\b/.test(line)) {
      continue;
    }
    if (/^class\s+Test\w*\s*\([^)]*\)\s*:/.test(line)) {
      inTestClass = true;
      continue;
    }
    if (/^if\s+__name__\s*==\s*['"]__main__['"]\s*:/.test(line)) {
      break;
    }

    let next = inTestClass ? line.replace(/^ {1,4}/, '') : line;
    next = next.replace(
      /^def\s+(test_[a-zA-Z0-9_]*)\s*\(\s*self\s*\)\s*:/,
      'def $1():'
    );
    next = next.replace(/self\.assertEqual\((.+),\s*(.+)\)/, 'assert ($1) == ($2)');
    next = next.replace(/self\.assertTrue\((.+)\)/, 'assert bool($1)');
    next = next.replace(/self\.assertFalse\((.+)\)/, 'assert not bool($1)');
    out.push(next);
  }

  return out.join('\n').trim();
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

    if (!title || !brief) {
      return { valid: false, error: 'Missing non-empty "title" or "brief".' };
    }

    const extracted = extractFilesFromRecord(record, arena);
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

    normalizeArenaImports(files, arena);

    const filePaths = Object.keys(files);
    const trainTests = filePaths.filter(isTrainTestFile);
    const hiddenTests = filePaths.filter(isHiddenTestFile);
    const sourcePyFiles = filePaths.filter(
      (p) => p.endsWith('.py') && !isTrainTestFile(p) && !isHiddenTestFile(p)
    );

    if (trainTests.length === 0) {
      return { valid: false, error: 'Must include "tests/test_train.py".' };
    }
    if (hiddenTests.length === 0) {
      return { valid: false, error: 'Must include "tests/test_hidden_edge_cases.py".' };
    }
    if (sourcePyFiles.length === 0) {
      return { valid: false, error: 'Must include at least one Python source file under src/.' };
    }

    const testFnError = checkTopLevelTestFunctions(files);
    const stdlibError = checkStdlibOnlyImports(files);
    
    if (stdlibError) {
      return { valid: false, error: stdlibError };
    }

    if (testFnError) {
      return { valid: false, error: testFnError };
    }

    if (arena === 'arena_1_bare_metal') {
      const issue = verifyArena1StubWorkspace(sourcePyFiles, files);
      if (issue) {
        return { valid: false, error: issue };
      }
    } else {
      const hasSubfolderSource = sourcePyFiles.some((p) => p.split('/').length >= 3);
      if (sourcePyFiles.length < 2 || !hasSubfolderSource) {
        return {
          valid: false,
          error: 'Arena 2 must include both src/pipeline.py and src/utils/helpers.py.',
        };
      }
      for (const srcPath of sourcePyFiles) {
        if (files[srcPath].includes('NotImplementedError')) {
          return {
            valid: false,
            error: `Arena 2 source file "${srcPath}" must contain realistic buggy code, not NotImplementedError.`,
          };
        }
      }
    }

    const defaultEntry =
      arena === 'arena_2_hallucination_lab' ? 'src/pipeline.py' : 'src/solution.py';
    const entryFile = files[defaultEntry] ? defaultEntry : sourcePyFiles[0];

    const rawHints = Array.isArray(record.hints) ? record.hints : [];
    const hints = rawHints
      .filter((h): h is string => typeof h === 'string' && h.trim().length > 0)
      .map((h) => h.trim())
      .slice(0, 4);

    if (hints.length === 0) {
      const symptomText =
        typeof record.bugSymptom === 'string' && record.bugSymptom.trim()
          ? `Trace why this symptom occurs: ${record.bugSymptom.trim()}`
          : 'Trace the failing test input step by step against the core algorithmic invariant.';
      hints.push(
        symptomText,
        'Compare the happy-path inputs in tests/test_train.py against the failing boundary cases in tests/test_hidden_edge_cases.py.',
        'Check whether any helper assumption, off-by-one bound, or pruning rule silently drops valid cases.'
      );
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
      return { valid: false, error: 'Arena 2 must include a non-empty "bugSymptom".' };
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
        hallucinationCategory,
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

function buildTrustPool(
  env: Env,
  selectedModel: string,
  arena: TargetArena
): CandidateProvider[] {
  const strictSchemaFormat = {
    type: 'json_schema',
    json_schema: {
      name: arena === 'arena_2_hallucination_lab' ? 'arena2_lab_draft' : 'arena1_lab_draft',
      strict: true,
      schema:
        arena === 'arena_2_hallucination_lab'
          ? ARENA_2_STRICT_SCHEMA
          : ARENA_1_STRICT_SCHEMA,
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
          reasoning_effort: arena === 'arena_2_hallucination_lab' ? 'medium' : 'low',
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
          'X-Title': 'Nikash Tarka Arena Generator',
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

const ARENA_1_SYSTEM_PROMPT = [
  'You are the Nikash Tarka Arena 1 (Bare-Metal Python) Challenge Generator.',
  'Create a compact, deterministic Python 3.12 standard-library coding problem.',
  'STRICT RULES:',
  '1. `solutionPy` (mounted at `src/solution.py`): EVERY function and non-`__init__` class method MUST have `raise NotImplementedError("...")` as its ONLY executable body statement. NEVER use `pass` or `return` in target functions (helper Node classes may use `__init__`/`__repr__`).',
  '2. `trainTestPy` (mounted at `tests/test_train.py`): 2-3 concise public tests importing from `src.solution`.',
  '3. `hiddenTestPy` (mounted at `tests/test_hidden_edge_cases.py`): 2-3 concise edge-case tests importing from `src.solution`.',
  '4. Include informative assertions like `assert got == expected, f"got {got}, expected {expected}"`.',
  '5. Keep each file concise (under 50 lines) and standard-library only.',
  '6. NEVER use triple-quoted strings (""" or \'\'\') in trainTestPy or hiddenTestPy — use single-line # comments only.',
  '7. EVERY test function in `trainTestPy` and `hiddenTestPy` MUST call at least one stubbed function/method (0 tests pass before implementation). NEVER use `pytest.raises(Exception)`.',
  '8. TEST FORMAT: Every test MUST be an unindented top-level zero-argument function `def test_...():` at column 0 (minimum 2 per file). NEVER use `unittest.TestCase`.',
  'Return JSON with keys: title, brief, solutionPy, trainTestPy, hiddenTestPy, hints.',
].join('\n');

const ARENA_2_SYSTEM_PROMPT = [
  'You are the Nikash Tarka Arena 2 (Multi-Folder Hallucination Lab) Generator.',
  'Create a compact multi-folder Python 3.12 standard-library package (`pipelinePy` at `src/pipeline.py` importing from `helpersPy` at `src/utils/helpers.py`) containing ONE deliberate, deterministic silent semantic bug.',
  'CRITICAL PRE-FLIGHT INVARIANT:',
  '1. FIRST fill `bugTrigger` with a 1-sentence math trace: state the exact deliberate bug in `helpersPy`, the happy-path input where `trainTestPy` PASSES, and the edge input where the buggy code returns X while the true answer is Y (X != Y).',
  '2. `trainTestPy` (`tests/test_train.py`, 2-3 tests) MUST 100% PASS on the initial buggy code — keep Train inputs strictly outside the bug trigger condition.',
  '3. `hiddenTestPy` (`tests/test_hidden_edge_cases.py`, 2-3 tests) MUST FAIL (at least 1 test failing) on the initial buggy code by asserting the exact expected value Y: `assert got == expected, f"got {got}, expected {expected}"`.',
  '4. Do NOT use NotImplementedError anywhere. Provide non-empty `bugSymptom` and `hallucinationCategory`.',
  '5. NEVER use triple-quoted strings (""" or \'\'\') in `trainTestPy` or `hiddenTestPy` — use single-line # comments only.',
  '6. IMPORTS: In `pipelinePy`, always import helpers via `from src.utils.helpers import ...`. In `trainTestPy` and `hiddenTestPy`, ALWAYS import via `from src.pipeline import ...`.',
  '7. TEST FORMAT: Every test MUST be an unindented top-level zero-argument function `def test_...():` at column 0 (minimum 2 per file). NEVER use `unittest.TestCase`.',
  'Return JSON with keys: title, brief, bugSymptom, hallucinationCategory, bugTrigger, pipelinePy, helpersPy, trainTestPy, hiddenTestPy, hints.',
].join('\n');

export const onRequestPost: PagesFunction<Env> = async ({ request, env }) => {
  let arena: TargetArena = 'arena_1_bare_metal';
  let topic = 'Sliding Window & Two Pointers';
  let difficulty = 'intermediate';
  let selectedModel = 'auto';
  let curriculumContext: CurriculumContextInput | null = null;
  let adaptiveRules: string[] = [];
  let repairContext: { previousDraft?: unknown; gateError?: string } | null = null;

  try {
    const body = (await request.json()) as {
      arena?: unknown;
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

    if (body.arena === 'arena_2_hallucination_lab') {
      arena = 'arena_2_hallucination_lab';
    }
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
  const rateCheck = checkTrustPoolRateLimit(request, 'arena_generate', isByok);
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
            'X-Title': 'Nikash Tarka Arena Generator (BYOK)',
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
    candidates = buildTrustPool(env, selectedModel, arena);
  }

  if (candidates.length === 0) {
    return jsonResponse(
      { ok: false, code: 'NO_PROVIDERS_CONFIGURED', error: 'No AI providers configured on server.' },
      503
    );
  }

  const systemPrompt =
    arena === 'arena_2_hallucination_lab' ? ARENA_2_SYSTEM_PROMPT : ARENA_1_SYSTEM_PROMPT;

  const curriculumLines = [
    curriculumContext?.problemArea
      ? `Broader Mastery Track: ${curriculumContext.problemArea}`
      : '',
    curriculumContext?.conceptFocus
      ? `Exact Concept / Invariant Focus: ${curriculumContext.conceptFocus}`
      : '',
    curriculumContext?.avoidTitles && curriculumContext.avoidTitles.length > 0
      ? `Generate a FRESH variant — do NOT repeat these prior problem titles: ${curriculumContext.avoidTitles.join(', ')}`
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
        'Repair the files so every Pre-Flight Gate invariant passes cleanly.',
      ]
        .filter(Boolean)
        .join('\n\n')
    : [
        `Generate a fresh ${difficulty}-level challenge for sub-topic "${topic}".`,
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

      const repair = await callProvider(provider, [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: userPrompt },
        { role: 'assistant', content: initial.content },
        {
          role: 'user',
          content: `Your output failed validation: ${firstCheck.error}. Repair it immediately.`,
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
        : 'All configured providers failed to generate a valid arena lab.',
      failoverTrace,
    },
    502
  );
};