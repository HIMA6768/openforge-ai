import type { CurriculumArena } from '@/types/curriculum';

export interface DeterministicHealResult {
  healed: boolean;
  files: Record<string, string>;
  appliedFixes: string[];
}

function isTestFilePath(path: string): boolean {
  const filename = path.toLowerCase().split('/').pop() ?? '';
  return filename.startsWith('test_') || filename.endsWith('_test.py');
}

function fixTripleQuoteDocstring(code: string): { code: string; changed: boolean } {
  let updated = code;
  let changed = false;

  const doubleCount = (updated.match(/"""/g) || []).length;
  if (doubleCount % 2 === 1) {
    const lines = updated.split('\n');
    if (
      lines[0]?.trimStart().startsWith('"""') &&
      !lines[0].trimStart().slice(3).includes('"""')
    ) {
      lines[0] = `# ${lines[0].trimStart().slice(3).trim()}`;
      updated = lines.join('\n');
      changed = true;
    } else {
      updated = `${updated.trimEnd()}\n"""\n`;
      changed = true;
    }
  }

  const singleCount = (updated.match(/'''/g) || []).length;
  if (singleCount % 2 === 1) {
    const lines = updated.split('\n');
    if (
      lines[0]?.trimStart().startsWith("'''") &&
      !lines[0].trimStart().slice(3).includes("'''")
    ) {
      lines[0] = `# ${lines[0].trimStart().slice(3).trim()}`;
      updated = lines.join('\n');
      changed = true;
    } else {
      updated = `${updated.trimEnd()}\n'''\n`;
      changed = true;
    }
  }

  return { code: updated, changed };
}

function normalizeImportsForArena(
  code: string,
  arena: CurriculumArena
): { code: string; changed: boolean } {
  let updated = code;

  if (arena === 'arena_1_bare_metal') {
    updated = updated
      .replace(/^([ \t]*)from\s+solution\s+import\b/gm, '$1from src.solution import')
      .replace(/^([ \t]*)import\s+solution\s+as\s+(\w+)/gm, '$1import src.solution as $2')
      .replace(
        /^([ \t]*)import\s+solution(?=\s*(?:#|$))/gm,
        '$1import src.solution as solution'
      );
  } else if (arena === 'arena_2_hallucination_lab') {
    updated = updated
      .replace(/^([ \t]*)from\s+pipeline\s+import\b/gm, '$1from src.pipeline import')
      .replace(/^([ \t]*)import\s+pipeline\s+as\s+(\w+)/gm, '$1import src.pipeline as $2')
      .replace(
        /^([ \t]*)import\s+pipeline(?=\s*(?:#|$))/gm,
        '$1import src.pipeline as pipeline'
      )
      .replace(
        /^([ \t]*)from\s+(?:\.)?utils\.helpers\s+import\b/gm,
        '$1from src.utils.helpers import'
      )
      .replace(
        /^([ \t]*)from\s+(?:\.)?utils\s+import\s+helpers\b/gm,
        '$1from src.utils import helpers'
      )
      .replace(/^([ \t]*)from\s+helpers\s+import\b/gm, '$1from src.utils.helpers import');
  } else {
    updated = updated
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

  return { code: updated, changed: updated !== code };
}

function replacePassWithNotImplemented(code: string): { code: string; changed: boolean } {
  const ALLOWED_DUNDERS = new Set(['__init__', '__repr__', '__str__']);
  const lines = code.split('\n');
  let currentFn: string | null = null;
  let currentFnIndent = -1;
  let changed = false;

  const nextLines = lines.map((line) => {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) return line;
    const indent = line.length - line.trimStart().length;

    const defMatch = line.match(/^(\s*)(?:async\s+)?def\s+([a-zA-Z_]\w*)\s*\(/);
    if (defMatch) {
      currentFn = defMatch[2];
      currentFnIndent = defMatch[1].length;
      return line;
    }

    if (currentFn && indent <= currentFnIndent && !trimmed.startsWith(')')) {
      currentFn = null;
      currentFnIndent = -1;
    }

    if (currentFn && !ALLOWED_DUNDERS.has(currentFn) && trimmed === 'pass') {
      changed = true;
      return `${' '.repeat(indent)}raise NotImplementedError("Implement ${currentFn}")`;
    }

    return line;
  });

  return { code: nextLines.join('\n'), changed };
}

function replaceSystemExitWithNotImplemented(code: string): { code: string; changed: boolean } {
  const updated = code
    .replace(/\braise\s+SystemExit\s*\(([^)]*)\)/g, 'raise NotImplementedError($1)')
    .replace(/\braise\s+SystemExit\b/g, 'raise NotImplementedError("Not implemented")')
    .replace(/\bsys\.exit\s*\(([^)]*)\)/g, 'raise NotImplementedError($1)');
  return { code: updated, changed: updated !== code };
}

function narrowBroadExceptionRaises(code: string): { code: string; changed: boolean } {
  const updated = code.replace(
    /pytest\.raises\(\s*(?:Base)?Exception\b/g,
    'pytest.raises(ValueError'
  );
  return { code: updated, changed: updated !== code };
}

function unwrapSimpleUnittestClass(code: string): { code: string; changed: boolean } {
  if (!/\bclass\s+Test\w*\s*\(\s*(?:unittest\.)?TestCase\s*\)\s*:/m.test(code)) {
    return { code, changed: false };
  }

  const lines = code.split('\n');
  const out: string[] = [];
  let insideTestClass = false;
  let classIndent = 0;

  for (const line of lines) {
    const classMatch = line.match(
      /^(\s*)class\s+Test\w*\s*\(\s*(?:unittest\.)?TestCase\s*\)\s*:/
    );
    if (classMatch) {
      insideTestClass = true;
      classIndent = classMatch[1].length;
      continue;
    }

    if (insideTestClass) {
      const trimmed = line.trim();
      const indent = line.length - line.trimStart().length;

      if (trimmed && indent <= classIndent) {
        insideTestClass = false;
        if (/^if\s+__name__\s*==\s*['"]__main__['"]\s*:/.test(trimmed)) {
          break;
        }
        out.push(line);
        continue;
      }

      const dedented = line.startsWith('    ') ? line.slice(4) : line.trimStart();
      let rewritten = dedented
        .replace(/^def\s+(test_[a-zA-Z0-9_]*)\s*\(\s*self\s*\)\s*:/, 'def $1():')
        .replace(/\bself\.assertEqual\((.+?),\s*(.+?)\)/g, 'assert ($1) == ($2)')
        .replace(/\bself\.assertNotEqual\((.+?),\s*(.+?)\)/g, 'assert ($1) != ($2)')
        .replace(/\bself\.assertTrue\((.+?)\)/g, 'assert bool($1)')
        .replace(/\bself\.assertFalse\((.+?)\)/g, 'assert not bool($1)')
        .replace(/\bself\.assertIsNone\((.+?)\)/g, 'assert ($1) is None')
        .replace(/\bself\.assertIsNotNone\((.+?)\)/g, 'assert ($1) is not None')
        .replace(/\bself\.assertIn\((.+?),\s*(.+?)\)/g, 'assert ($1) in ($2)');

      // Drop simple setUp methods that cannot be converted automatically
      if (/^def\s+setUp\s*\(\s*self\s*\)\s*:/.test(rewritten)) {
        return { code, changed: false };
      }

      out.push(rewritten);
    } else {
      if (/^\s*import\s+unittest\b/.test(line)) continue;
      if (/^\s*unittest\.main\s*\(/.test(line)) continue;
      out.push(line);
    }
  }

  const result = out.join('\n').trim() + '\n';
  const hasTopLevelTests = /^def\s+test_[a-zA-Z0-9_]*\s*\(\s*\)\s*:/m.test(result);
  return hasTopLevelTests ? { code: result, changed: true } : { code, changed: false };
}

/**
 * Layer 1 (Zero-Token Browser Healer):
 * Deterministically fixes mechanical Python syntax, import, stub, and test-discovery
 * errors before invoking the LLM Monitor Agent.
 */
export function healWorkspaceDeterministically(
  arena: CurriculumArena,
  files: Record<string, string>,
  gateError: string
): DeterministicHealResult {
  const nextFiles: Record<string, string> = { ...files };
  const appliedFixes: string[] = [];
  const lowerError = gateError.toLowerCase();

  for (const [path, original] of Object.entries(files)) {
    if (!path.endsWith('.py')) continue;
    let code = original;
    const isTest = isTestFilePath(path);

    // 1. Repair unbalanced triple-quoted docstrings
    const quoteRes = fixTripleQuoteDocstring(code);
    if (quoteRes.changed) {
      code = quoteRes.code;
      appliedFixes.push(`Balanced triple-quoted string in ${path}`);
    }

    // 2. Normalize bare module imports to src.* package paths
    const importRes = normalizeImportsForArena(code, arena);
    if (importRes.changed) {
      code = importRes.code;
      appliedFixes.push(`Normalized package imports in ${path}`);
    }

    // 3. Convert stub `pass` bodies to NotImplementedError in Arena 1 & Arena 3
    if (!isTest && (arena === 'arena_1_bare_metal' || arena === 'arena_3_guardrails')) {
      const passRes = replacePassWithNotImplemented(code);
      if (passRes.changed) {
        code = passRes.code;
        appliedFixes.push(`Replaced stub pass with NotImplementedError in ${path}`);
      }
    }

    // 3b. Convert stub SystemExit / sys.exit calls to NotImplementedError
    if (!isTest && (arena === 'arena_1_bare_metal' || arena === 'arena_3_guardrails')) {
      const exitRes = replaceSystemExitWithNotImplemented(code);
      if (exitRes.changed) {
        code = exitRes.code;
        appliedFixes.push(`Replaced SystemExit/sys.exit with NotImplementedError in ${path}`);
      }
    }

    // 4. Narrow broad pytest.raises(Exception) in stub-based arenas
    if (isTest && (arena === 'arena_1_bare_metal' || arena === 'arena_3_guardrails')) {
      const raiseRes = narrowBroadExceptionRaises(code);
      if (raiseRes.changed) {
        code = raiseRes.code;
        appliedFixes.push(`Narrowed broad pytest.raises(Exception) in ${path}`);
      }
    }

    // 5. Unwrap simple unittest.TestCase classes into top-level def test_*(): functions
    if (
      isTest &&
      (lowerError.includes('no test_* functions') ||
        lowerError.includes('no functions starting with test_') ||
        code.includes('unittest.TestCase'))
    ) {
      const unwrapRes = unwrapSimpleUnittestClass(code);
      if (unwrapRes.changed) {
        code = unwrapRes.code;
        appliedFixes.push(`Unwrapped unittest.TestCase into top-level tests in ${path}`);
      }
    }

    nextFiles[path] = code;
  }

  return {
    healed: appliedFixes.length > 0,
    files: nextFiles,
    appliedFixes,
  };
}