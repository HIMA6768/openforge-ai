import { useState } from 'react';
import Editor, { type BeforeMount } from '@monaco-editor/react';
import { Check, Copy, FileCode2, FilePlus, Sparkles } from 'lucide-react';
import { useWorkspace } from '@/context/WorkspaceContext';

const handleBeforeMount: BeforeMount = (monaco) => {
  monaco.editor.defineTheme('openforge-dark', {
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

  monaco.editor.defineTheme('openforge-light', {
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
  const { darkMode, activeFile, updateFileContent, createFile, pushToast } = useWorkspace();
  const [copied, setCopied] = useState<boolean>(false);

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

      {/* Monaco Code Canvas */}
      <div className="flex-1 min-h-0 relative">
        <Editor
          height="100%"
          path={activeFile.path}
          language={activeFile.language}
          value={activeFile.content}
          theme={darkMode ? 'openforge-dark' : 'openforge-light'}
          beforeMount={handleBeforeMount}
          onChange={(nextValue) => {
            if (typeof nextValue === 'string') {
              updateFileContent(activeFile.path, nextValue);
            }
          }}
          loading={
            <div className="h-full w-full flex flex-col items-center justify-center gap-2 bg-white dark:bg-[#0B1120] text-xs font-mono text-slate-400">
              <Sparkles className="h-5 w-5 text-[#0EA5E9] animate-pulse" />
              Loading Monaco Studio Editor...
            </div>
          }
          options={{
            fontFamily: "'JetBrains Mono', ui-monospace, SFMono-Regular, monospace",
            fontSize: 13,
            lineHeight: 20,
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
      </div>
    </div>
  );
}