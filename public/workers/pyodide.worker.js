/* OpenForge AI — Stage 3 Dedicated Pyodide WebAssembly Worker ($0 Compute) */

const PYODIDE_INDEX_URL = 'https://cdn.jsdelivr.net/pyodide/v0.27.5/full/';
const WORKSPACE_ROOT = '/workspace';

let pyodideInstance = null;
let initPromise = null;

function postStatus(status, message) {
  self.postMessage({ type: 'status', status, message });
}

async function ensurePyodideLoaded() {
  if (pyodideInstance) return pyodideInstance;
  if (initPromise) return initPromise;

  initPromise = (async () => {
    postStatus('loading', 'Downloading Python WebAssembly runtime...');
    self.importScripts(`${PYODIDE_INDEX_URL}pyodide.js`);
    pyodideInstance = await self.loadPyodide({
      indexURL: PYODIDE_INDEX_URL,
    });
    postStatus('ready', 'Python 3.12 WebAssembly runtime ready');
    return pyodideInstance;
  })();

  try {
    return await initPromise;
  } catch (err) {
    initPromise = null;
    pyodideInstance = null;
    const msg = err instanceof Error ? err.message : String(err);
    postStatus('error', `Failed to load Pyodide: ${msg}`);
    throw err;
  }
}

function removeTree(fs, targetPath) {
  let stat;
  try {
    stat = fs.stat(targetPath);
  } catch {
    return;
  }

  if (fs.isDir(stat.mode)) {
    const entries = fs.readdir(targetPath);
    for (const entry of entries) {
      if (entry === '.' || entry === '..') continue;
      removeTree(fs, `${targetPath}/${entry}`);
    }
    fs.rmdir(targetPath);
  } else {
    fs.unlink(targetPath);
  }
}

function clearDirectory(fs, dirPath) {
  let entries;
  try {
    entries = fs.readdir(dirPath);
  } catch {
    return;
  }
  for (const entry of entries) {
    if (entry === '.' || entry === '..') continue;
    removeTree(fs, `${dirPath}/${entry}`);
  }
}

function mkdirRecursive(fs, dirPath) {
  const parts = dirPath.split('/').filter(Boolean);
  let current = '';
  for (const part of parts) {
    current += `/${part}`;
    try {
      fs.stat(current);
    } catch {
      fs.mkdir(current);
    }
  }
}

function mountVirtualWorkspace(pyodide, files, folders) {
  const fs = pyodide.FS;
  try {
    fs.chdir('/');
  } catch {
    // Ignore if already at root
  }

  mkdirRecursive(fs, WORKSPACE_ROOT);
  clearDirectory(fs, WORKSPACE_ROOT);

  for (const folder of folders || []) {
    const cleaned = String(folder).replace(/^\/+|\/+$/g, '');
    if (!cleaned) continue;
    mkdirRecursive(fs, `${WORKSPACE_ROOT}/${cleaned}`);
  }

  for (const [relPath, content] of Object.entries(files || {})) {
    const cleaned = String(relPath).replace(/^\/+|\/+$/g, '');
    if (!cleaned) continue;
    const fullPath = `${WORKSPACE_ROOT}/${cleaned}`;
    const lastSlash = fullPath.lastIndexOf('/');
    if (lastSlash > 0) {
      mkdirRecursive(fs, fullPath.slice(0, lastSlash));
    }
    fs.writeFile(fullPath, typeof content === 'string' ? content : String(content ?? ''), {
      encoding: 'utf8',
    });
  }
}

const PYTHON_EXECUTION_HARNESS = `
import builtins
import contextlib
import importlib
import importlib.util
import io
import json
import linecache
import math
import os
import sys
import time
import traceback
import types

WORKSPACE = "/workspace"

def _reset_import_environment(file_paths):
    sys.dont_write_bytecode = True

    # Keep /workspace pinned at sys.path[0] without duplicates
    sys.path[:] = [p for p in sys.path if p != WORKSPACE]
    sys.path.insert(0, WORKSPACE)

    # Identify every top-level package or module name present in /workspace
    workspace_roots = set()
    for rel_path in file_paths:
        normalized = rel_path.replace("\\\\", "/").strip("/")
        if not normalized:
            continue
        first = normalized.split("/")[0]
        if first.endswith(".py"):
            workspace_roots.add(first[:-3])
        else:
            workspace_roots.add(first)

    try:
        for entry in os.listdir(WORKSPACE):
            if entry.endswith(".py"):
                workspace_roots.add(entry[:-3])
            else:
                workspace_roots.add(entry)
    except Exception:
        pass

    # Pass 1 (read-only): collect ALL modules to purge BEFORE mutating sys.modules
    # so nested PEP 420 namespace packages (e.g., src.utils) never lose their parent mid-scan.
    to_remove = set()
    all_module_names = list(sys.modules.keys())

    for name in all_module_names:
        mod = sys.modules.get(name)
        if name.startswith("_of_test_mod_"):
            to_remove.add(name)
            continue

        top_pkg = name.split(".", 1)[0]
        if top_pkg in workspace_roots:
            to_remove.add(name)
            continue

        mod_file = getattr(mod, "__file__", None)
        if isinstance(mod_file, str) and mod_file.startswith(WORKSPACE):
            to_remove.add(name)
            continue

        mod_path = getattr(mod, "__path__", None)
        if mod_path is not None:
            try:
                if any(isinstance(p, str) and p.startswith(WORKSPACE) for p in mod_path):
                    to_remove.add(name)
            except Exception:
                # If a namespace package cannot resolve its parent path, purge it safely
                to_remove.add(name)

    # Cascade-remove any child submodules whose parent package is scheduled for removal
    if to_remove:
        prefixes = tuple(f"{pkg}." for pkg in to_remove)
        for name in all_module_names:
            if name.startswith(prefixes):
                to_remove.add(name)

    # Pass 2 (mutate): safely remove all collected workspace modules at once
    for name in to_remove:
        sys.modules.pop(name, None)

    sys.path_importer_cache.clear()
    linecache.clearcache()
    importlib.invalidate_caches()

def _ensure_pytest_shim():
    if "pytest" in sys.modules:
        return
    shim = types.ModuleType("pytest")

    class _ExceptionInfo:
        def __init__(self):
            self.value = None
            self.type = None

    class _RaisesContext:
        def __init__(self, expected_exception, match=None):
            self.expected = expected_exception
            self.match = match
            self.excinfo = _ExceptionInfo()

        def __enter__(self):
            return self.excinfo

        def __exit__(self, exc_type, exc_val, exc_tb):
            if exc_type is None:
                raise AssertionError(f"DID NOT RAISE {self.expected}")
            if not issubclass(exc_type, self.expected):
                return False
            self.excinfo.type = exc_type
            self.excinfo.value = exc_val
            if self.match is not None:
                import re
                if not re.search(self.match, str(exc_val)):
                    raise AssertionError(
                        f"Regex pattern {self.match!r} did not match {str(exc_val)!r}"
                    )
            return True

    def raises(expected_exception, match=None):
        return _RaisesContext(expected_exception, match=match)

    class _Approx:
        def __init__(self, expected, rel=1e-6, abs=1e-12):
            self.expected = expected
            self.rel = rel
            self.abs = abs

        def __eq__(self, other):
            try:
                return math.isclose(float(other), float(self.expected), rel_tol=self.rel, abs_tol=self.abs)
            except Exception:
                return False

        def __repr__(self):
            return f"approx({self.expected!r})"

    def approx(expected, rel=1e-6, abs=1e-12):
        return _Approx(expected, rel=rel, abs_tol=abs)

    def fail(msg=""):
        raise AssertionError(msg or "pytest.fail() invoked")

    class _MarkNamespace:
        def __getattr__(self, _name):
            def _decorator(*_args, **_kwargs):
                def _wrap(fn):
                    return fn
                if len(_args) == 1 and callable(_args[0]) and not _kwargs:
                    return _args[0]
                return _wrap
            return _decorator

    shim.raises = raises
    shim.approx = approx
    shim.fail = fail
    shim.mark = _MarkNamespace()
    sys.modules["pytest"] = shim

def _classify_suite(rel_path):
    normalized = rel_path.replace("\\\\", "/").lower()
    parts = normalized.split("/")
    filename = parts[-1]
    if "hidden" in parts or filename.startswith("hidden_") or "_hidden" in filename:
        return "hidden"
    return "train"

def _is_test_file(rel_path):
    normalized = rel_path.replace("\\\\", "/")
    if not normalized.endswith(".py"):
        return False
    filename = normalized.split("/")[-1]
    return filename.startswith("test_") or filename.endswith("_test.py")

def _run_payload(raw_json):
    req = json.loads(raw_json)
    mode = req.get("mode", "tests")
    entry_file = req.get("entryFile") or ""
    suite_filter = req.get("suiteFilter") or "all"
    file_paths = sorted(req.get("filePaths") or [])

    stdout_buf = io.StringIO()
    stderr_buf = io.StringIO()
    started = time.perf_counter()

    try:
        os.chdir(WORKSPACE)
        _reset_import_environment(file_paths)
        _ensure_pytest_shim()

        if mode == "file":
            target_rel = entry_file.lstrip("/")
            target_abs = os.path.join(WORKSPACE, target_rel)
            if not target_rel or not os.path.isfile(target_abs):
                return json.dumps({
                    "ok": False,
                    "stdout": "",
                    "stderr": f"Target file not found in virtual workspace: {target_rel}",
                    "errorSummary": f"File not found: {target_rel}",
                    "tests": [],
                    "durationMs": int((time.perf_counter() - started) * 1000),
                })

            ok = True
            error_summary = None
            try:
                with open(target_abs, "r", encoding="utf-8") as fh:
                    source_code = fh.read()
                compiled = compile(source_code, target_abs, "exec")
                exec_globals = {
                    "__name__": "__main__",
                    "__file__": target_abs,
                    "__package__": None,
                    "__cached__": None,
                    "__builtins__": builtins,
                }
                with contextlib.redirect_stdout(stdout_buf), contextlib.redirect_stderr(stderr_buf):
                    exec(compiled, exec_globals)
            except BaseException as exc:
                ok = False
                tb = traceback.format_exc()
                stderr_buf.write(tb)
                error_summary = f"{type(exc).__name__}: {exc}"

            return json.dumps({
                "ok": ok,
                "stdout": stdout_buf.getvalue(),
                "stderr": stderr_buf.getvalue(),
                "errorSummary": error_summary,
                "tests": [],
                "durationMs": int((time.perf_counter() - started) * 1000),
            })

        # mode == "tests"
        candidate_files = [p for p in file_paths if _is_test_file(p)]
        if suite_filter in ("train", "hidden"):
            candidate_files = [p for p in candidate_files if _classify_suite(p) == suite_filter]

        tests = []
        if not candidate_files:
            return json.dumps({
                "ok": False,
                "stdout": "",
                "stderr": "No test files found. Create a file named test_*.py (for example tests/test_main.py).",
                "errorSummary": "No test_*.py files discovered in workspace.",
                "tests": [],
                "durationMs": int((time.perf_counter() - started) * 1000),
            })

        with contextlib.redirect_stdout(stdout_buf), contextlib.redirect_stderr(stderr_buf):
            for idx, rel_path in enumerate(candidate_files):
                abs_path = os.path.join(WORKSPACE, rel_path)
                suite = _classify_suite(rel_path)
                mod_name = f"_of_test_mod_{idx}"
                mod_start = time.perf_counter()

                try:
                    spec = importlib.util.spec_from_file_location(mod_name, abs_path)
                    if spec is None or spec.loader is None:
                        raise ImportError(f"Could not create module spec for {rel_path}")
                    module = importlib.util.module_from_spec(spec)
                    sys.modules[mod_name] = module
                    spec.loader.exec_module(module)
                except BaseException as exc:
                    tb = traceback.format_exc()
                    tests.append({
                        "id": f"{rel_path}::<import>",
                        "filePath": rel_path,
                        "name": "<module import>",
                        "suite": suite,
                        "status": "error",
                        "durationMs": max(1, int((time.perf_counter() - mod_start) * 1000)),
                        "message": f"{type(exc).__name__}: {exc}",
                        "traceback": tb,
                    })
                    continue

                test_funcs = [
                    (attr_name, getattr(module, attr_name))
                    for attr_name in dir(module)
                    if attr_name.startswith("test_") and callable(getattr(module, attr_name))
                ]

                test_funcs.sort(key=lambda item: getattr(getattr(item[1], "__code__", None), "co_firstlineno", 0))

                if not test_funcs:
                    tests.append({
                        "id": f"{rel_path}::<empty>",
                        "filePath": rel_path,
                        "name": "<no test_* functions>",
                        "suite": suite,
                        "status": "error",
                        "durationMs": 1,
                        "message": f"No functions starting with test_ found in {rel_path}.",
                    })
                    continue

                for fn_name, fn in test_funcs:
                    t_start = time.perf_counter()
                    try:
                        fn()
                        tests.append({
                            "id": f"{rel_path}::{fn_name}",
                            "filePath": rel_path,
                            "name": fn_name,
                            "suite": suite,
                            "status": "pass",
                            "durationMs": max(1, int((time.perf_counter() - t_start) * 1000)),
                        })
                    except AssertionError as exc:
                        tb = traceback.format_exc()
                        tests.append({
                            "id": f"{rel_path}::{fn_name}",
                            "filePath": rel_path,
                            "name": fn_name,
                            "suite": suite,
                            "status": "fail",
                            "durationMs": max(1, int((time.perf_counter() - t_start) * 1000)),
                            "message": f"AssertionError: {exc}" if str(exc) else "Assertion failed",
                            "traceback": tb,
                        })
                    except BaseException as exc:
                        tb = traceback.format_exc()
                        tests.append({
                            "id": f"{rel_path}::{fn_name}",
                            "filePath": rel_path,
                            "name": fn_name,
                            "suite": suite,
                            "status": "error",
                            "durationMs": max(1, int((time.perf_counter() - t_start) * 1000)),
                            "message": f"{type(exc).__name__}: {exc}",
                            "traceback": tb,
                        })

        all_passed = len(tests) > 0 and all(t["status"] == "pass" for t in tests)
        return json.dumps({
            "ok": all_passed,
            "stdout": stdout_buf.getvalue(),
            "stderr": stderr_buf.getvalue(),
            "errorSummary": None if all_passed else "One or more tests failed.",
            "tests": tests,
            "durationMs": int((time.perf_counter() - started) * 1000),
        })
    finally:
        try:
            os.chdir("/")
        except Exception:
            pass

_OF_RESULT = _run_payload(_OF_PAYLOAD)
`;

self.onmessage = async (event) => {
  const msg = event.data || {};

  if (msg.type === 'init') {
    try {
      await ensurePyodideLoaded();
    } catch {
      // Error status already posted
    }
    return;
  }

  if (msg.type === 'run') {
    const runId = msg.runId;
    try {
      const pyodide = await ensurePyodideLoaded();
      postStatus('running', msg.mode === 'file' ? 'Executing Python file...' : 'Running test suite...');
      mountVirtualWorkspace(pyodide, msg.files || {}, msg.folders || []);

      const payloadJson = JSON.stringify({
        mode: msg.mode || 'tests',
        entryFile: msg.entryFile || '',
        suiteFilter: msg.suiteFilter || 'all',
        filePaths: Object.keys(msg.files || {}),
      });

      pyodide.globals.set('_OF_PAYLOAD', payloadJson);
      await pyodide.runPythonAsync(PYTHON_EXECUTION_HARNESS);
      const rawResult = pyodide.globals.get('_OF_RESULT');
      pyodide.globals.delete('_OF_PAYLOAD');
      pyodide.globals.delete('_OF_RESULT');

      const parsed = JSON.parse(String(rawResult));
      postStatus('ready', 'Python 3.12 WebAssembly runtime ready');
      self.postMessage({
        type: 'result',
        runId,
        result: parsed,
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      postStatus('ready', 'Python 3.12 WebAssembly runtime ready');
      self.postMessage({
        type: 'result',
        runId,
        result: {
          ok: false,
          stdout: '',
          stderr: message,
          errorSummary: message,
          tests: [],
          durationMs: 0,
        },
      });
    }
  }
};