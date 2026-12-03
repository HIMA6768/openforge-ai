import { useMemo, useState } from 'react';
import {
  Activity,
  ChevronDown,
  ChevronRight,
  Download,
  Filter,
  Trash2,
} from 'lucide-react';
import { useWorkspace } from '@/context/WorkspaceContext';
import type { EditDiffPayload, TelemetryEvent } from '@/types/telemetry';

type FilterGroup = 'all' | 'edits' | 'files' | 'ai' | 'guardrails' | 'layout';

function matchesFilter(event: TelemetryEvent, filter: FilterGroup): boolean {
  if (filter === 'all') return true;
  if (filter === 'edits') return event.eventType === 'edit_diff';
  if (filter === 'files') {
    return (
      event.eventType === 'file_created' ||
      event.eventType === 'file_renamed' ||
      event.eventType === 'file_deleted' ||
      event.eventType === 'file_opened'
    );
  }
  if (filter === 'ai') return event.eventType === 'ai_relay_call';
  if (filter === 'guardrails') return event.eventType === 'guardrail_check';
  if (filter === 'layout') return event.eventType === 'layout_changed';
  return true;
}

function badgeTone(eventType: TelemetryEvent['eventType']): string {
  switch (eventType) {
    case 'edit_diff':
      return 'bg-sky-500/10 text-sky-600 dark:text-[#0EA5E9] border-sky-500/20';
    case 'file_created':
      return 'bg-emerald-500/10 text-emerald-700 dark:text-[#10B981] border-emerald-500/20';
    case 'file_deleted':
      return 'bg-rose-500/10 text-rose-700 dark:text-[#F43F5E] border-rose-500/20';
    case 'ai_relay_call':
      return 'bg-teal-500/10 text-teal-700 dark:text-[#14B8A6] border-teal-500/20';
    case 'guardrail_check':
      return 'bg-emerald-500/15 text-emerald-700 dark:text-[#10B981] border-emerald-500/30';
    default:
      return 'bg-slate-200/70 dark:bg-[#1E293B] text-slate-600 dark:text-slate-300 border-slate-300/60 dark:border-slate-700';
  }
}

function summarizeEvent(event: TelemetryEvent): string {
  if (event.eventType === 'edit_diff') {
    const p = event.payload as Partial<EditDiffPayload>;
    return `+${p.addedLines ?? 0} / -${p.removedLines ?? 0} lines • ${p.preview ?? ''}`;
  }
  if (event.eventType === 'ai_relay_call') {
    const p = event.payload as { provider?: string; latencyMs?: number; keySource?: string };
    return `${p.provider ?? 'relay'} (${p.latencyMs ?? 0} ms) • ${p.keySource ?? 'trust_pool'}`;
  }
  if (event.eventType === 'guardrail_check') {
    const p = event.payload as {
      category?: string;
      benignPassRate?: number;
      attackBlockRate?: number;
      grade?: string;
    };
    return `${p.category ?? 'guardrail'} • benign ${p.benignPassRate ?? 0}% • blocked ${p.attackBlockRate ?? 0}% • Grade ${p.grade ?? 'F'}`;
  }
  if (event.eventType === 'layout_changed') {
    const p = event.payload as { presetId?: string; panelCount?: number };
    return `preset=${p.presetId ?? 'custom'} (${p.panelCount ?? 0} panels)`;
  }
  return event.filePath ? `target=${event.filePath}` : 'workspace event';
}

export default function TelemetryPanel() {
  const { telemetryEvents, clearTelemetry, sessionId, pushToast } = useWorkspace();
  const [filter, setFilter] = useState<FilterGroup>('all');
  const [expandedId, setExpandedId] = useState<string | null>(null);

  const visibleEvents = useMemo(
    () => telemetryEvents.filter((event) => matchesFilter(event, filter)),
    [telemetryEvents, filter]
  );

  const exportJson = () => {
    const blob = new Blob(
      [
        JSON.stringify(
          {
            schemaVersion: '1.0',
            sessionId,
            exportedAt: new Date().toISOString(),
            eventCount: telemetryEvents.length,
            events: telemetryEvents,
          },
          null,
          2
        ),
      ],
      { type: 'application/json' }
    );
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `openforge-telemetry-${sessionId}.json`;
    link.click();
    URL.revokeObjectURL(url);
    pushToast('pass', 'Exported standardized Telemetry JSON.');
  };

  const filterButtons: Array<{ id: FilterGroup; label: string }> = [
    { id: 'all', label: 'All' },
    { id: 'edits', label: 'Edits' },
    { id: 'files', label: 'Files' },
    { id: 'ai', label: 'AI' },
    { id: 'guardrails', label: 'Guardrails' },
    { id: 'layout', label: 'Layout' },
  ];

  return (
    <div className="flex flex-col h-full min-h-0">
      {/* Filter & Export Toolbar */}
      <div className="px-3 py-2 border-b border-slate-200 dark:border-[#1E293B] flex flex-wrap items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-1 flex-wrap">
          <Filter className="h-3.5 w-3.5 text-slate-400 mr-1" />
          {filterButtons.map((btn) => (
            <button
              key={btn.id}
              type="button"
              onClick={() => setFilter(btn.id)}
              className={`px-2 py-0.5 rounded text-[11px] font-medium transition-colors ${
                filter === btn.id
                  ? 'bg-[#0EA5E9] text-white'
                  : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-[#1E293B]'
              }`}
            >
              {btn.label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-1.5">
          <span className="text-[11px] font-mono text-slate-400">
            {visibleEvents.length} events
          </span>
          <button
            type="button"
            onClick={exportJson}
            disabled={telemetryEvents.length === 0}
            title="Download Telemetry JSON"
            className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-mono border border-slate-200 dark:border-[#1E293B] text-slate-600 dark:text-slate-300 hover:border-[#0EA5E9] hover:text-[#0EA5E9] disabled:opacity-40"
          >
            <Download className="h-3 w-3" />
            JSON
          </button>
          <button
            type="button"
            onClick={clearTelemetry}
            disabled={telemetryEvents.length === 0}
            title="Clear telemetry log"
            aria-label="Clear telemetry log"
            className="p-1 rounded-md border border-slate-200 dark:border-[#1E293B] text-slate-500 hover:text-[#F43F5E] hover:border-rose-500/40 disabled:opacity-40"
          >
            <Trash2 className="h-3 w-3" />
          </button>
        </div>
      </div>

      {/* Live Standardized Telemetry Stream */}
      <div className="flex-1 min-h-0 overflow-y-auto divide-y divide-slate-200/80 dark:divide-[#1E293B]">
        {visibleEvents.length === 0 ? (
          <div className="p-6 text-center text-xs text-slate-500 dark:text-slate-400 flex flex-col items-center gap-2">
            <Activity className="h-5 w-5 text-slate-400" />
            <span>
              Edit code, run guardrail audits, or call the AI relay to capture standardized Day-1
              telemetry events.
            </span>
          </div>
        ) : (
          visibleEvents.map((event) => {
            const isOpen = expandedId === event.id;
            const timeLabel = new Date(event.createdAt).toLocaleTimeString([], {
              hour: '2-digit',
              minute: '2-digit',
              second: '2-digit',
            });

            return (
              <div key={event.id} className="text-xs">
                <button
                  type="button"
                  onClick={() => setExpandedId(isOpen ? null : event.id)}
                  className="w-full px-3 py-2 flex items-center justify-between gap-2 text-left hover:bg-slate-50 dark:hover:bg-[#0B1120]/60 transition-colors"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    {isOpen ? (
                      <ChevronDown className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                    ) : (
                      <ChevronRight className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                    )}
                    <span
                      className={`px-1.5 py-0.5 rounded border font-mono text-[10px] shrink-0 ${badgeTone(
                        event.eventType
                      )}`}
                    >
                      {event.eventType}
                    </span>
                    {event.filePath && (
                      <span className="font-mono text-[11px] text-slate-700 dark:text-slate-200 shrink-0">
                        {event.filePath}
                      </span>
                    )}
                    <span className="text-slate-500 dark:text-slate-400 truncate font-mono text-[11px]">
                      {summarizeEvent(event)}
                    </span>
                  </div>
                  <span className="font-mono text-[10px] text-slate-400 shrink-0">
                    {timeLabel}
                  </span>
                </button>

                {isOpen && (
                  <pre className="mx-3 mb-2.5 p-2.5 rounded-lg bg-slate-900 text-slate-100 font-mono text-[11px] overflow-x-auto border border-[#1E293B]">
                    {JSON.stringify(event, null, 2)}
                  </pre>
                )}
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}