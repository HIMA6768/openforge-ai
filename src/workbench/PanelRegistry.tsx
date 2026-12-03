import { useState } from 'react';
import { Bot, Check, Copy, Layers, RotateCcw } from 'lucide-react';
import AiConsolePanel from '@/components/AiConsolePanel';
import ArenaPanel from '@/components/ArenaPanel';
import CodeEditorPanel from '@/components/CodeEditorPanel';
import FileTreePanel from '@/components/FileTreePanel';
import FlightRecorderPanel from '@/components/FlightRecorderPanel';
import TelemetryPanel from '@/components/TelemetryPanel';
import TestRunnerPanel from '@/components/TestRunnerPanel';
import { useWorkspace } from '@/context/WorkspaceContext';
import type { PanelId } from '@/types/workbench';

function LayoutJsonInspectorPanel() {
  const { layout, layoutPresetId, setLayoutPreset, pushToast } = useWorkspace();
  const [copied, setCopied] = useState<boolean>(false);

  const serialized = JSON.stringify(
    {
      schema: 'openforge.workbench.layout.v1',
      presetId: layoutPresetId,
      root: layout,
    },
    null,
    2
  );

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(serialized);
      setCopied(true);
      pushToast('pass', 'Copied declarative layout JSON.');
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      pushToast('fail', 'Clipboard permission denied.');
    }
  };

  return (
    <div className="flex flex-col h-full min-h-0">
      <div className="px-3 py-2 border-b border-slate-200 dark:border-[#1E293B] flex items-center justify-between gap-2 shrink-0">
        <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
          Day-1 Declarative Workbench Contract
        </span>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setLayoutPreset(layoutPresetId)}
            className="inline-flex items-center gap-1 px-2 py-1 rounded text-[11px] font-mono border border-slate-200 dark:border-[#1E293B] text-slate-600 dark:text-slate-300 hover:border-[#0EA5E9] hover:text-[#0EA5E9]"
          >
            <RotateCcw className="h-3 w-3" />
            Reset
          </button>
          <button
            type="button"
            onClick={() => void handleCopy()}
            className="inline-flex items-center gap-1 px-2 py-1 rounded text-[11px] font-mono border border-slate-200 dark:border-[#1E293B] text-slate-600 dark:text-slate-300 hover:border-[#0EA5E9] hover:text-[#0EA5E9]"
          >
            {copied ? <Check className="h-3 w-3 text-[#10B981]" /> : <Copy className="h-3 w-3" />}
            {copied ? 'Copied' : 'Copy'}
          </button>
        </div>
      </div>

      <div className="px-3 py-2 text-[11px] text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-[#1E293B] bg-sky-500/5 shrink-0">
        Drag any split divider or switch tabs to watch this JSON tree update live. Phase 2 exposes
        this exact contract as the Runtime AI Workbench SDK.
      </div>

      <pre className="flex-1 min-h-0 overflow-auto p-3 text-[11px] font-mono bg-slate-900 text-slate-100">
        {serialized}
      </pre>
    </div>
  );
}

function DigibotUpcomingSlot() {
  return (
    <div className="h-full flex flex-col items-center justify-center p-6 text-center space-y-2.5 bg-slate-50/40 dark:bg-[#0B1120]/40">
      <div className="h-9 w-9 rounded-xl border border-slate-200 dark:border-[#1E293B] bg-white dark:bg-[#111827] flex items-center justify-center text-[#0EA5E9]">
        <Bot className="h-4 w-4" />
      </div>
      <span className="px-2 py-0.5 rounded-full text-[10px] font-mono uppercase bg-sky-500/10 text-sky-600 dark:text-[#0EA5E9] border border-sky-500/20">
        Snap-In Dock • Activates in Stage 6
      </span>
      <h3 className="text-sm font-semibold text-slate-800 dark:text-slate-100">
        Socratic Digibot Tutor
      </h3>
      <p className="text-xs text-slate-500 dark:text-slate-400 max-w-sm leading-relaxed">
        Reads live file diffs and test failures to guide why bugs occur without spoiling answers,
        paired with the Zero-GPU Weakness Video Studio.
      </p>
      <div className="inline-flex items-center gap-1.5 text-[11px] font-mono text-slate-400 pt-1">
        <Layers className="h-3.5 w-3.5" />
        Registered in PanelRegistry.tsx (zero layout rewrite)
      </div>
    </div>
  );
}

export function renderRegisteredPanel(panelId: PanelId) {
  switch (panelId) {
    case 'file-tree':
      return <FileTreePanel />;
    case 'code-editor':
      return <CodeEditorPanel />;
    case 'ai-console':
      return <AiConsolePanel />;
    case 'arena-brief':
      return <ArenaPanel />;
    case 'telemetry':
      return <TelemetryPanel />;
    case 'layout-json':
      return <LayoutJsonInspectorPanel />;
    case 'test-runner':
      return <TestRunnerPanel />;
    case 'flight-recorder':
      return <FlightRecorderPanel />;
    case 'digibot':
      return <DigibotUpcomingSlot />;
  }
}