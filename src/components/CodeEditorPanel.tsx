import { useEffect, useRef, useState } from 'react';
import Editor, { loader, type BeforeMount, type OnMount } from '@monaco-editor/react';
import * as monaco from 'monaco-editor';
import editorWorker from 'monaco-editor/editor/editor.worker.js?worker';
import { Check, Code2, Copy, FileCode2, FilePlus, Sparkles } from 'lucide-react';
import { useWorkspace } from '@/context/WorkspaceContext';
import { isLockedTestPath } from '@/arenas/testVault';


const globalScope = self as unknown as {
  MonacoEnvironment?: {
    getWorker: () => Worker;
  };
};

if (!globalScope.MonacoEnvironment) {
  globalScope.MonacoEnvironment = {
    getWorker: () => new editorWorker(),
  };
}

// Point @monaco-editor/react directly to the locally bundled monaco-editor package (0 CDN dependency)
loader.config({ monaco });

const handleBeforeMount: BeforeMount = (monacoInstance) => {
  monacoInstance.editor.defineTheme('openforge-dark', {
    base: 'vs-dark',
    inherit: true,
    rules: [
      { token: 'comment', foreground: '64748B', fontStyle: 'italic' },
      { token: 'keyword', foreground: '38BDF8' },
      { token: 'string', foreground: '34D399' },
      { token: 'number', foreground: 'FBBF24' },
      { token: 'type', foreground: '2DD4BF' },
    ],
    colors: {
      'editor.background': '#0B1120',
      'editor.foreground': '#E2E8F0',
      'editorLineNumber.foreground': '#475569',
      'editorLineNumber.activeForeground': '#94A3B8',
      'editor.lineHighlightBackground': '#111827',
      'editor.selectionBackground': '#0EA5E933',
      'editorCursor.foreground': '#0EA5E9',
      'editorGutter.background': '#0B1120',
    },
  });

  monacoInstance.editor.defineTheme('openforge-light', {
    base: 'vs',
    inherit: true,
    rules: [],
    colors: {
      'editor.background': '#FFFFFF',
      'editor.lineHighlightBackground': '#F8FAFC',
      'editorCursor.foreground': '#0EA5E9',
    },
  });
};

export default function CodeEditorPanel() {
  const { darkMode, activeFile, updateFileContent, createFile, pushToast, arenaMode } = useWorkspace();
  const isReadOnlyTest = Boolean(
    arenaMode !== 'studio' && activeFile && isLockedTestPath(activeFile.path)
  );
  const [copied, setCopied] = useState<boolean>(false);
  const [monacoMounted, setMonacoMounted] = useState<boolean>(false);
  const [useFallbackEditor, setUseFallbackEditor] = useState<boolean>(false);
  const editorRef = useRef<monaco.editor.IStandaloneCodeEditor | null>(null);

  // Recalculate Monaco glyph metrics whenever web fonts finish loading so cursor aligns cleanly
  useEffect(() => {
    if (!monacoMounted || !('fonts' in document)) return;

    let cancelled = false;
    const syncFontMetrics = () => {
      if (cancelled) return;
      monaco.editor.remeasureFonts();
      editorRef.current?.layout();
    };

    void Promise.allSettled([
      document.fonts.ready,
      document.fonts.load("400 13px 'JetBrains Mono'"),
      document.fonts.load("500 13px 'JetBrains Mono'"),
    ]).then(() => {
      syncFontMetrics();
    });

    document.fonts.addEventListener('loadingdone', syncFontMetrics);
    return () => {
      cancelled = true;
      document.fonts.removeEventListener('loadingdone', syncFontMetrics);
    };
  }, [monacoMounted]);

  // Safety valve: if Monaco ever fails to mount within 6 seconds, switch to an instant editable fallback
  useEffect(() => {
    if (monacoMounted || useFallbackEditor || !activeFile) return;
    const timer = window.setTimeout(() => {
      setUseFallbackEditor(true);
    }, 6000);
    return () => window.clearTimeout(timer);
  }, [monacoMounted, useFallbackEditor, activeFile]);

  const handleMount: OnMount = (editor, monacoInstance) => {
    editorRef.current = editor;
    setMonacoMounted(true);
    monacoInstance.editor.remeasureFonts();
    editor.layout();
  };

  const handleCopy = async () => {
    if (!activeFile) return;
    try {
      await navigator.clipboard.writeText(activeFile.content);
      setCopied(true);
      pushToast('pass', `Copied ${activeFile.path}`);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      pushToast('fail', 'Clipboard permission denied by browser.');
    }
  };

  if (!activeFile) {
    return (
      <div className="h-full flex flex-col items-center justify-center p-6 text-center space-y-3 bg-slate-50/50 dark:bg-[#0B1120]">
        <FileCode2 className="h-8 w-8 text-slate-400" />
        <div className="space-y-1">
          <p className="text-sm font-medium text-slate-700 dark:text-slate-200">
            No file selected
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Choose a file in the Explorer or create a new Python script to begin coding.
          </p>
        </div>
        <button
          type="button"
          onClick={() => createFile('src/solution.py')}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-[#0EA5E9] text-white hover:brightness-110 transition"
        >
          <FilePlus className="h-3.5 w-3.5" />
          New src/solution.py
        </button>
      </div>
    );
  }

  const lineCount = activeFile.content.split('\n').length;

  return (
    <div className="flex flex-col h-full min-h-0">
      {/* Editor Breadcrumb Bar */}
      <div className="px-3 py-1.5 border-b border-slate-200 dark:border-[#1E293B] bg-slate-50/60 dark:bg-[#0B1120] flex items-center justify-between gap-2 text-xs shrink-0">
        <div className="flex items-center gap-2 min-w-0 font-mono">
          <FileCode2 className="h-3.5 w-3.5 text-[#14B8A6] shrink-0" />
          <span className="truncate text-slate-700 dark:text-slate-200">
            {activeFile.path}
          </span>
          {activeFile.dirty && (
            <span className="px-1.5 py-0.5 rounded text-[10px] bg-amber-500/10 text-amber-600 dark:text-[#F59E0B] border border-amber-500/20">
              Modified
            </span>
          )}
        </div>

        <div className="flex items-center gap-2 shrink-0 text-[11px] font-mono text-slate-500 dark:text-slate-400">
          <span className="hidden sm:inline uppercase">{activeFile.language}</span>
          <span>•</span>
          <span>{lineCount} lines</span>
          {useFallbackEditor && (
            <button
              type="button"
              onClick={() => {
                setMonacoMounted(false);
                setUseFallbackEditor(false);
              }}
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-[#F59E0B] hover:bg-amber-500/20 transition-colors"
            >
              <Code2 className="h-3 w-3" />
              Retry Monaco
            </button>
          )}
          <button
            type="button"
            onClick={() => void handleCopy()}
            className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-slate-200 dark:border-[#1E293B] hover:border-[#0EA5E9] hover:text-[#0EA5E9] transition-colors"
          >
            {copied ? <Check className="h-3 w-3 text-[#10B981]" /> : <Copy className="h-3 w-3" />}
            {copied ? 'Copied' : 'Copy'}
          </button>
        </div>
      </div>

      {/* Code Canvas (Locally Bundled Monaco + Fallback Editor) */}
      <div className="flex-1 min-h-0 relative flex flex-col">
        {isReadOnlyTest && (
          <div className="px-3 py-1 border-b border-amber-500/25 bg-amber-500/10 flex items-center justify-between gap-2 text-[11px] font-mono text-amber-800 dark:text-[#F59E0B] shrink-0">
            <span>
              Locked: <strong>{activeFile.path}</strong> is a Read-Only Sample Test during Arena missions.
            </span>
            <span className="px-1.5 py-0.5 rounded bg-amber-500/15 border border-amber-500/30 text-[10px]">
              SHA-256 Guarded
            </span>
          </div>
        )}

        <div className="flex-1 min-h-0 relative">
          {useFallbackEditor ? (
            <textarea
              aria-label={`Code editor for ${activeFile.path}`}
              spellCheck={false}
              readOnly={isReadOnlyTest}
              value={activeFile.content}
              onChange={(e) => {
                if (!isReadOnlyTest) {
                  updateFileContent(activeFile.path, e.target.value);
                }
              }}
              className="inputarea h-full w-full resize-none border-0 bg-white dark:bg-[#0B1120] text-slate-900 dark:text-slate-100 font-mono text-[13px] leading-5 p-3 focus:outline-none"
            />
          ) : (
            <Editor
              height="100%"
              path={activeFile.path}
              language={activeFile.language}
              value={activeFile.content}
              theme={darkMode ? 'openforge-dark' : 'openforge-light'}
              beforeMount={handleBeforeMount}
              onMount={handleMount}
              onChange={(nextValue) => {
                if (!isReadOnlyTest && typeof nextValue === 'string') {
                  updateFileContent(activeFile.path, nextValue);
                }
              }}
              loading={
                <div className="h-full w-full flex flex-col items-center justify-center gap-2.5 bg-white dark:bg-[#0B1120] text-xs font-mono text-slate-400">
                  <Sparkles className="h-5 w-5 text-[#0EA5E9] animate-pulse" />
                  <span>Loading Monaco Studio Editor...</span>
                  <button
                    type="button"
                    onClick={() => setUseFallbackEditor(true)}
                    className="px-2.5 py-1 rounded border border-slate-300 dark:border-[#1E293B] text-[11px] text-slate-500 dark:text-slate-300 hover:border-[#0EA5E9] hover:text-[#0EA5E9] transition-colors"
                  >
                    Open Instant Plain Editor
                  </button>
                </div>
              }
              options={{
                readOnly: isReadOnlyTest,
                fontFamily: "'JetBrains Mono', ui-monospace, SFMono-Regular, monospace",
                fontSize: 13,
                lineHeight: 20,
                fontLigatures: false,
                minimap: { enabled: false },
                scrollBeyondLastLine: false,
                automaticLayout: true,
                tabSize: 4,
                insertSpaces: true,
                wordWrap: 'on',
                padding: { top: 12, bottom: 12 },
                smoothScrolling: true,
                cursorBlinking: 'smooth',
                renderLineHighlight: 'line',
              }}
            />
          )}
        </div>
      </div>
    </div>
  );
}