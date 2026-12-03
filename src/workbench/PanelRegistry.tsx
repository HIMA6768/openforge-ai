import { useState } from 'react';
import { Check, Copy, RotateCcw } from 'lucide-react';
import AiConsolePanel from '@/components/AiConsolePanel';
import ArenaPanel from '@/components/ArenaPanel';
import CodeEditorPanel from '@/components/CodeEditorPanel';
import DigibotPanel from '@/components/DigibotPanel';
import FileTreePanel from '@/components/FileTreePanel';
import FlightRecorderPanel from '@/components/FlightRecorderPanel';
import IntegrityLedgerPanel from '@/components/IntegrityLedgerPanel';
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
      return <DigibotPanel />;
    case 'integrity-ledger':
      return <IntegrityLedgerPanel />;
  }
}