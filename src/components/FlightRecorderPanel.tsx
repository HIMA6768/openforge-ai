import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Code2,
  FileCode2,
  GitCompare,
  History,
  Pause,
  Play,
  RotateCcw,
  SkipBack,
  SkipForward,
} from 'lucide-react';
import { useWorkspace } from '@/context/WorkspaceContext';
import type { FlightSnapshot } from '@/types/runner';

interface DiffRow {
  kind: 'same' | 'added' | 'removed';
  lineNumber: number;
  text: string;
}

function buildLineDiff(beforeText: string, afterText: string): DiffRow[] {
  const beforeLines = beforeText.length > 0 ? beforeText.split('\n') : [];
  const afterLines = afterText.length > 0 ? afterText.split('\n') : [];
  const maxLen = Math.max(beforeLines.length, afterLines.length);
  const rows: DiffRow[] = [];

  for (let i = 0; i < maxLen; i += 1) {
    const oldLine = beforeLines[i];
    const newLine = afterLines[i];
    if (oldLine === newLine && newLine !== undefined) {
      rows.push({ kind: 'same', lineNumber: i + 1, text: newLine });
    } else {
      if (oldLine !== undefined) {
        rows.push({ kind: 'removed', lineNumber: i + 1, text: oldLine });
      }
      if (newLine !== undefined) {
        rows.push({ kind: 'added', lineNumber: i + 1, text: newLine });
      }
    }
  }
  return rows;
}

function markerColor(snap: FlightSnapshot): string {
  if (snap.eventType === 'test_run') {
    if (snap.testSummary?.timedOut) return 'bg-[#F59E0B]';
    if (snap.testSummary && snap.testSummary.failed === 0) return 'bg-[#10B981]';
    return 'bg-[#F43F5E]';
  }
  if (snap.eventType === 'edit_diff') return 'bg-[#0EA5E9]';
  if (snap.eventType === 'file_deleted') return 'bg-[#F43F5E]';
  return 'bg-slate-400';
}

export default function FlightRecorderPanel() {
  const { flightSnapshots, restoreFlightSnapshot } = useWorkspace();

  const [selectedIndex, setSelectedIndex] = useState<number>(
    Math.max(0, flightSnapshots.length - 1)
  );
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [viewMode, setViewMode] = useState<'diff' | 'full'>('diff');
  const [manualFile, setManualFile] = useState<string | null>(null);

  const prevLengthRef = useRef<number>(flightSnapshots.length);

  // Auto-follow newest frame only if user was already on the latest frame
  useEffect(() => {
    const prevLength = prevLengthRef.current;
    const nextLength = flightSnapshots.length;
    if (nextLength > prevLength) {
      setSelectedIndex((current) => {
        const wasAtLatest = current >= prevLength - 1;
        return wasAtLatest ? nextLength - 1 : current;
      });
    } else if (selectedIndex >= nextLength) {
      setSelectedIndex(Math.max(0, nextLength - 1));
    }
    prevLengthRef.current = nextLength;
  }, [flightSnapshots.length, selectedIndex]);

  // Playback timer
  useEffect(() => {
    if (!isPlaying) return;
    if (selectedIndex >= flightSnapshots.length - 1) {
      setIsPlaying(false);
      return;
    }
    const timer = window.setTimeout(() => {
      setSelectedIndex((idx) => Math.min(flightSnapshots.length - 1, idx + 1));
    }, 1150);
    return () => window.clearTimeout(timer);
  }, [isPlaying, selectedIndex, flightSnapshots.length]);

  const currentSnap = flightSnapshots[selectedIndex] ?? flightSnapshots[0];
  const prevSnap = selectedIndex > 0 ? flightSnapshots[selectedIndex - 1] : null;

  const availableFiles = useMemo(() => {
    const keys = new Set<string>(Object.keys(currentSnap?.files ?? {}));
    if (prevSnap) {
      Object.keys(prevSnap.files).forEach((k) => keys.add(k));
    }
    return Array.from(keys).sort();
  }, [currentSnap, prevSnap]);

  const inspectedFile = useMemo(() => {
    if (manualFile && availableFiles.includes(manualFile)) return manualFile;
    if (currentSnap?.changedFilePath && availableFiles.includes(currentSnap.changedFilePath)) {
      return currentSnap.changedFilePath;
    }
    if (currentSnap?.activeFilePath && availableFiles.includes(currentSnap.activeFilePath)) {
      return currentSnap.activeFilePath;
    }
    return availableFiles[0] ?? null;
  }, [manualFile, availableFiles, currentSnap]);

  const beforeContent = inspectedFile ? (prevSnap?.files[inspectedFile] ?? '') : '';
  const afterContent = inspectedFile ? (currentSnap?.files[inspectedFile] ?? '') : '';

  const diffRows = useMemo(
    () => buildLineDiff(beforeContent, afterContent),
    [beforeContent, afterContent]
  );

  if (!currentSnap) {
    return (
      <div className="h-full flex items-center justify-center p-6 text-xs text-slate-500">
        No Flight Recorder frames captured yet.
      </div>
    );
  }

  const totalFrames = flightSnapshots.length;
  const isAtLatest = selectedIndex === totalFrames - 1;
  const timeLabel = new Date(currentSnap.timestamp).toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });

  const handleTogglePlay = () => {
    if (isPlaying) {
      setIsPlaying(false);
      return;
    }
    if (selectedIndex >= totalFrames - 1) {
      setSelectedIndex(0);
    }
    setIsPlaying(true);
  };

  return (
    <div className="flex flex-col h-full min-h-0">
      {/* Transport Controls & Scrubber Bar */}
      <div className="px-3 py-2 border-b border-slate-200 dark:border-[#1E293B] bg-slate-50/70 dark:bg-[#0B1120]/70 space-y-2 shrink-0">
        <div className="flex flex-wrap items-center justify-between gap-2">
          {/* Playback Buttons */}
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => {
                setIsPlaying(false);
                setSelectedIndex(0);
                setManualFile(null);
              }}
              disabled={selectedIndex === 0}
              title="First frame"
              aria-label="First frame"
              className="p-1 rounded border border-slate-200 dark:border-[#1E293B] bg-white dark:bg-[#111827] text-slate-600 dark:text-slate-300 hover:border-[#0EA5E9] disabled:opacity-35"
            >
              <SkipBack className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => {
                setIsPlaying(false);
                setSelectedIndex((idx) => Math.max(0, idx - 1));
                setManualFile(null);
              }}
              disabled={selectedIndex === 0}
              title="Previous frame"
              aria-label="Previous frame"
              className="p-1 rounded border border-slate-200 dark:border-[#1E293B] bg-white dark:bg-[#111827] text-slate-600 dark:text-slate-300 hover:border-[#0EA5E9] disabled:opacity-35"
            >
              <ChevronLeft className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={handleTogglePlay}
              disabled={totalFrames <= 1}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded text-xs font-medium text-white bg-[#0EA5E9] hover:brightness-110 transition disabled:opacity-40"
            >
              {isPlaying ? <Pause className="h-3 w-3" /> : <Play className="h-3 w-3 fill-current" />}
              {isPlaying ? 'Pause' : 'Replay'}
            </button>
            <button
              type="button"
              onClick={() => {
                setIsPlaying(false);
                setSelectedIndex((idx) => Math.min(totalFrames - 1, idx + 1));
                setManualFile(null);
              }}
              disabled={isAtLatest}
              title="Next frame"
              aria-label="Next frame"
              className="p-1 rounded border border-slate-200 dark:border-[#1E293B] bg-white dark:bg-[#111827] text-slate-600 dark:text-slate-300 hover:border-[#0EA5E9] disabled:opacity-35"
            >
              <ChevronRight className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => {
                setIsPlaying(false);
                setSelectedIndex(totalFrames - 1);
                setManualFile(null);
              }}
              disabled={isAtLatest}
              title="Jump to latest frame"
              aria-label="Jump to latest frame"
              className="p-1 rounded border border-slate-200 dark:border-[#1E293B] bg-white dark:bg-[#111827] text-slate-600 dark:text-slate-300 hover:border-[#0EA5E9] disabled:opacity-35"
            >
              <SkipForward className="h-3.5 w-3.5" />
            </button>

            <span className="ml-1.5 text-[11px] font-mono text-slate-500 dark:text-slate-400">
              Frame {selectedIndex + 1} / {totalFrames}
            </span>
          </div>

          {/* View Mode & Restore Action */}
          <div className="flex items-center gap-2 flex-wrap">
            <div className="inline-flex items-center rounded-md border border-slate-200 dark:border-[#1E293B] bg-white dark:bg-[#111827] p-0.5 text-[11px]">
              <button
                type="button"
                onClick={() => setViewMode('diff')}
                className={`px-2 py-0.5 rounded inline-flex items-center gap-1 ${
                  viewMode === 'diff'
                    ? 'bg-sky-500/15 text-sky-700 dark:text-[#0EA5E9] font-medium'
                    : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                <GitCompare className="h-3 w-3" />
                Diff
              </button>
              <button
                type="button"
                onClick={() => setViewMode('full')}
                className={`px-2 py-0.5 rounded inline-flex items-center gap-1 ${
                  viewMode === 'full'
                    ? 'bg-sky-500/15 text-sky-700 dark:text-[#0EA5E9] font-medium'
                    : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                <Code2 className="h-3 w-3" />
                Full File
              </button>
            </div>

            <button
              type="button"
              onClick={() => restoreFlightSnapshot(currentSnap.id)}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-medium border border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-[#F59E0B] hover:bg-amber-500/20 transition-colors"
            >
              <RotateCcw className="h-3 w-3" />
              Restore Snapshot
            </button>
          </div>
        </div>

        {/* Scrubber Slider + Event Dots */}
        <div className="space-y-1.5">
          <input
            type="range"
            min={0}
            max={Math.max(0, totalFrames - 1)}
            value={selectedIndex}
            onChange={(e) => {
              setIsPlaying(false);
              setSelectedIndex(Number(e.target.value));
              setManualFile(null);
            }}
            aria-label="Time-travel timeline scrubber"
            className="w-full h-1.5 accent-[#0EA5E9] cursor-pointer"
          />

          <div className="flex items-center gap-1 overflow-x-auto pb-0.5">
            {flightSnapshots.map((snap, idx) => (
              <button
                key={snap.id}
                type="button"
                title={`#${idx + 1}: ${snap.label}`}
                onClick={() => {
                  setIsPlaying(false);
                  setSelectedIndex(idx);
                  setManualFile(null);
                }}
                className={`h-2.5 rounded-full transition-all shrink-0 ${markerColor(snap)} ${
                  idx === selectedIndex
                    ? 'w-5 ring-2 ring-[#0EA5E9] ring-offset-1 ring-offset-white dark:ring-offset-[#0B1120]'
                    : 'w-2.5 opacity-60 hover:opacity-100'
                }`}
              />
            ))}
          </div>
        </div>
      </div>

      {/* Selected Frame Metadata & File Picker */}
      <div className="px-3 py-1.5 border-b border-slate-200 dark:border-[#1E293B] bg-white dark:bg-[#111827] flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <History className="h-3.5 w-3.5 text-[#0EA5E9] shrink-0" />
          <span className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-[#0B1120] border border-slate-200 dark:border-[#1E293B] text-slate-600 dark:text-slate-300 shrink-0">
            {currentSnap.eventType}
          </span>
          <span className="truncate text-slate-800 dark:text-slate-100">{currentSnap.label}</span>
          <span className="text-slate-400 shrink-0">({timeLabel})</span>
        </div>

        {availableFiles.length > 0 && (
          <div className="inline-flex items-center gap-1.5">
            <FileCode2 className="h-3.5 w-3.5 text-[#14B8A6]" />
            <select
              aria-label="Inspect file in snapshot"
              value={inspectedFile ?? ''}
              onChange={(e) => setManualFile(e.target.value)}
              className="rounded border border-slate-200 dark:border-[#1E293B] bg-slate-50 dark:bg-[#0B1120] px-1.5 py-0.5 text-[11px] font-mono text-slate-700 dark:text-slate-200 focus:outline-none focus:border-[#0EA5E9]"
            >
              {availableFiles.map((filePath) => (
                <option key={filePath} value={filePath}>
                  {filePath}
                </option>
              ))}
            </select>
          </div>
        )}
      </div>

      {/* Inline Diff / Snapshot Code Viewer */}
      <div className="flex-1 min-h-0 overflow-auto bg-slate-950 text-slate-100 font-mono text-[11px] leading-5">
        {!inspectedFile ? (
          <div className="p-6 text-center text-slate-400">No files in this snapshot.</div>
        ) : viewMode === 'full' || !prevSnap ? (
          <div className="p-2">
            {afterContent.split('\n').map((line, idx) => (
              <div key={idx} className="flex gap-3 px-2 hover:bg-white/5">
                <span className="w-7 text-right text-slate-500 select-none shrink-0">
                  {idx + 1}
                </span>
                <span className="whitespace-pre-wrap break-all">{line || ' '}</span>
              </div>
            ))}
          </div>
        ) : (
          <div className="p-2">
            {diffRows.map((row, idx) => (
              <div
                key={`${row.kind}-${row.lineNumber}-${idx}`}
                className={`flex gap-2.5 px-2 ${
                  row.kind === 'added'
                    ? 'bg-emerald-500/15 text-emerald-200'
                    : row.kind === 'removed'
                    ? 'bg-rose-500/15 text-rose-200'
                    : 'text-slate-300'
                }`}
              >
                <span className="w-7 text-right text-slate-500 select-none shrink-0">
                  {row.lineNumber}
                </span>
                <span
                  className={`w-3 select-none shrink-0 font-bold ${
                    row.kind === 'added'
                      ? 'text-[#10B981]'
                      : row.kind === 'removed'
                      ? 'text-[#F43F5E]'
                      : 'text-slate-600'
                  }`}
                >
                  {row.kind === 'added' ? '+' : row.kind === 'removed' ? '-' : ' '}
                </span>
                <span className="whitespace-pre-wrap break-all">{row.text || ' '}</span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}