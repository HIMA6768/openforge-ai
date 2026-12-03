import { useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Clock,
  FileCode2,
  Flame,
  FlaskConical,
  History,
  Play,
  RefreshCw,
  Square,
  Terminal,
  XCircle,
} from 'lucide-react';
import { useWorkspace } from '@/context/WorkspaceContext';
import { EXECUTION_TIMEOUT_MS } from '@/sandbox/PyodideManager';
import type { TestCaseResult, TestSuiteKind } from '@/types/runner';

type RunnerSubTab = 'tests' | 'console' | 'history';

function statusPillClasses(status: 'idle' | 'loading' | 'ready' | 'running' | 'error'): string {
  switch (status) {
    case 'ready':
      return 'bg-emerald-500/10 text-emerald-700 dark:text-[#10B981] border-emerald-500/20';
    case 'running':
      return 'bg-sky-500/10 text-sky-700 dark:text-[#0EA5E9] border-sky-500/20';
    case 'loading':
      return 'bg-amber-500/10 text-amber-700 dark:text-[#F59E0B] border-amber-500/20';
    case 'error':
      return 'bg-rose-500/10 text-rose-700 dark:text-[#F43F5E] border-rose-500/20';
    default:
      return 'bg-slate-200/70 dark:bg-[#1E293B] text-slate-600 dark:text-slate-300 border-slate-300/60 dark:border-slate-700';
  }
}

export default function TestRunnerPanel() {
  const {
    activeFilePath,
    workerStatus,
    workerMessage,
    isRunningCode,
    lastRun,
    runHistory,
    runTests,
    runActiveFile,
    killExecution,
  } = useWorkspace();

  const [suiteFilter, setSuiteFilter] = useState<'all' | TestSuiteKind>('all');
  const [activeSubTab, setActiveSubTab] = useState<RunnerSubTab>('tests');
  const [expandedTestId, setExpandedTestId] = useState<string | null>(null);

  const canRunActiveFile = Boolean(activeFilePath && activeFilePath.toLowerCase().endsWith('.py'));

  const handleRunTests = async () => {
    setActiveSubTab('tests');
    await runTests(suiteFilter);
  };

  const handleRunFile = async () => {
    setActiveSubTab('console');
    await runActiveFile();
  };

  const renderTestCard = (test: TestCaseResult) => {
    const isExpanded = expandedTestId === test.id;
    const isPass = test.status === 'pass';

    return (
      <div
        key={test.id}
        className={`rounded-lg border overflow-hidden transition-colors ${
          isPass
            ? 'border-emerald-500/20 bg-emerald-500/5'
            : 'border-rose-500/30 bg-rose-500/5'
        }`}
      >
        <button
          type="button"
          onClick={() => setExpandedTestId(isExpanded ? null : test.id)}
          className="w-full px-3 py-2 flex items-center justify-between gap-2 text-left hover:bg-black/5 dark:hover:bg-white/5 transition-colors"
        >
          <div className="flex items-center gap-2 min-w-0">
            {isPass ? (
              <CheckCircle2 className="h-3.5 w-3.5 text-[#10B981] shrink-0" />
            ) : (
              <XCircle className="h-3.5 w-3.5 text-[#F43F5E] shrink-0" />
            )}
            <span className="font-mono text-xs font-medium text-slate-800 dark:text-slate-100 truncate">
              {test.name}
            </span>
            <span className="hidden sm:inline font-mono text-[10px] text-slate-400 truncate">
              {test.filePath}
            </span>
            <span
              className={`px-1.5 py-0.5 rounded font-mono text-[10px] uppercase border shrink-0 ${
                test.suite === 'hidden'
                  ? 'bg-amber-500/10 text-amber-700 dark:text-[#F59E0B] border-amber-500/20'
                  : 'bg-teal-500/10 text-teal-700 dark:text-[#14B8A6] border-teal-500/20'
              }`}
            >
              {test.suite}
            </span>
          </div>

          <div className="flex items-center gap-2 shrink-0 text-[11px] font-mono text-slate-400">
            <span>{test.durationMs} ms</span>
            {(test.traceback || test.message) &&
              (isExpanded ? (
                <ChevronDown className="h-3.5 w-3.5" />
              ) : (
                <ChevronRight className="h-3.5 w-3.5" />
              ))}
          </div>
        </button>

        {!isPass && test.message && !isExpanded && (
          <div className="px-3 pb-2 text-[11px] font-mono text-rose-700 dark:text-rose-300 truncate">
            {test.message}
          </div>
        )}

        {isExpanded && (test.traceback || test.message) && (
          <div className="border-t border-slate-200 dark:border-[#1E293B] bg-slate-900 p-3 space-y-1.5">
            {test.message && (
              <div className="text-[11px] font-mono text-rose-300 font-medium">
                {test.message}
              </div>
            )}
            {test.traceback && (
              <pre className="text-[11px] font-mono text-slate-200 overflow-x-auto whitespace-pre-wrap leading-relaxed">
                {test.traceback}
              </pre>
            )}
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="flex flex-col h-full min-h-0">
      {/* Top Action Bar */}
      <div className="px-3 py-2 border-b border-slate-200 dark:border-[#1E293B] bg-slate-50/70 dark:bg-[#0B1120]/70 flex flex-wrap items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-1.5 flex-wrap">
          <button
            type="button"
            onClick={() => void handleRunTests()}
            disabled={isRunningCode}
            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium text-white bg-gradient-to-r from-[#0EA5E9] to-[#14B8A6] hover:brightness-110 transition disabled:opacity-50"
          >
            {isRunningCode ? (
              <RefreshCw className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Play className="h-3.5 w-3.5 fill-current" />
            )}
            Run Tests
          </button>

          <button
            type="button"
            onClick={() => void handleRunFile()}
            disabled={isRunningCode || !canRunActiveFile}
            title={
              canRunActiveFile
                ? `Execute ${activeFilePath}`
                : 'Select a .py file to execute it directly'
            }
            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium border border-slate-200 dark:border-[#1E293B] bg-white dark:bg-[#111827] text-slate-700 dark:text-slate-200 hover:border-[#0EA5E9] hover:text-[#0EA5E9] transition disabled:opacity-40"
          >
            <FileCode2 className="h-3.5 w-3.5" />
            Run File
          </button>

          {isRunningCode && (
            <button
              type="button"
              onClick={killExecution}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-medium text-white bg-[#F43F5E] hover:brightness-110 transition"
            >
              <Square className="h-3 w-3 fill-current" />
              Kill
            </button>
          )}

          {/* Suite Filter */}
          <div className="inline-flex items-center rounded-md border border-slate-200 dark:border-[#1E293B] bg-white dark:bg-[#111827] p-0.5 ml-1">
            {(['all', 'train', 'hidden'] as const).map((suite) => (
              <button
                key={suite}
                type="button"
                onClick={() => setSuiteFilter(suite)}
                className={`px-2 py-0.5 rounded text-[10px] font-mono uppercase transition-colors ${
                  suiteFilter === suite
                    ? 'bg-sky-500/15 text-sky-700 dark:text-[#0EA5E9] font-semibold'
                    : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                }`}
              >
                {suite}
              </button>
            ))}
          </div>
        </div>

        {/* Worker Status & Sub-Tab Switcher */}
        <div className="flex items-center gap-2 flex-wrap">
          <span
            title={workerMessage}
            className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[10px] font-mono border ${statusPillClasses(
              workerStatus
            )}`}
          >
            <span
              className={`h-1.5 w-1.5 rounded-full ${
                workerStatus === 'ready'
                  ? 'bg-[#10B981]'
                  : workerStatus === 'loading'
                  ? 'bg-[#F59E0B] animate-pulse'
                  : workerStatus === 'running'
                  ? 'bg-[#0EA5E9] animate-ping'
                  : workerStatus === 'error'
                  ? 'bg-[#F43F5E]'
                  : 'bg-slate-400'
              }`}
            />
            {workerStatus === 'ready'
              ? 'WASM Ready • 5s Guard'
              : workerStatus === 'loading'
              ? 'Loading Pyodide...'
              : workerStatus === 'running'
              ? 'Running (5s Guard)...'
              : workerStatus === 'error'
              ? 'Worker Error'
              : 'WASM Idle'}
          </span>

          <div className="inline-flex items-center rounded-md border border-slate-200 dark:border-[#1E293B] bg-white dark:bg-[#111827] p-0.5 text-[11px]">
            <button
              type="button"
              onClick={() => setActiveSubTab('tests')}
              className={`px-2 py-0.5 rounded font-medium inline-flex items-center gap-1 ${
                activeSubTab === 'tests'
                  ? 'bg-slate-100 dark:bg-[#1E293B] text-slate-900 dark:text-slate-100'
                  : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              <FlaskConical className="h-3 w-3" />
              Tests ({lastRun?.tests.length ?? 0})
            </button>
            <button
              type="button"
              onClick={() => setActiveSubTab('console')}
              className={`px-2 py-0.5 rounded font-medium inline-flex items-center gap-1 ${
                activeSubTab === 'console'
                  ? 'bg-slate-100 dark:bg-[#1E293B] text-slate-900 dark:text-slate-100'
                  : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              <Terminal className="h-3 w-3" />
              Console
            </button>
            <button
              type="button"
              onClick={() => setActiveSubTab('history')}
              className={`px-2 py-0.5 rounded font-medium inline-flex items-center gap-1 ${
                activeSubTab === 'history'
                  ? 'bg-slate-100 dark:bg-[#1E293B] text-slate-900 dark:text-slate-100'
                  : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              <History className="h-3 w-3" />
              Runs ({runHistory.length})
            </button>
          </div>
        </div>
      </div>

      {/* Verdict Summary Strip */}
      {lastRun && (
        <div
          className={`px-3 py-2 border-b text-xs font-mono flex flex-wrap items-center justify-between gap-2 shrink-0 ${
            lastRun.timedOut
              ? 'border-amber-500/30 bg-amber-500/10 text-amber-800 dark:text-[#F59E0B]'
              : lastRun.ok
              ? 'border-emerald-500/20 bg-emerald-500/10 text-emerald-800 dark:text-[#10B981]'
              : 'border-rose-500/30 bg-rose-500/10 text-rose-800 dark:text-[#F43F5E]'
          }`}
        >
          <div className="flex items-center gap-2 flex-wrap min-w-0">
            {lastRun.timedOut ? (
              <Flame className="h-4 w-4 shrink-0" />
            ) : lastRun.ok ? (
              <CheckCircle2 className="h-4 w-4 shrink-0" />
            ) : (
              <AlertTriangle className="h-4 w-4 shrink-0" />
            )}

            <span className="font-semibold truncate">
              {lastRun.timedOut
                ? `KILLED — ${(EXECUTION_TIMEOUT_MS / 1000).toFixed(1)}s Infinite-Loop Guard`
                : lastRun.killedManually
                ? 'STOPPED — Sandbox Reset'
                : lastRun.mode === 'tests'
                ? lastRun.tests.length === 0 && !lastRun.ok
                  ? `RUNNER ERROR — ${lastRun.errorSummary || 'Unable to execute tests'}`
                  : `${lastRun.passedCount} / ${lastRun.passedCount + lastRun.failedCount} Tests Passed`
                : lastRun.ok
                ? `PASS — ${lastRun.targetFile}`
                : `ERROR — ${lastRun.targetFile}${
                    lastRun.errorSummary ? ` (${lastRun.errorSummary})` : ''
                  }`}
            </span>

            {lastRun.mode === 'tests' && !lastRun.timedOut && lastRun.tests.length > 0 && (
              <>
                <span className="px-1.5 py-0.5 rounded bg-black/10 dark:bg-black/30 text-[10px]">
                  Train {lastRun.trainPassed}/{lastRun.trainTotal}
                </span>
                {lastRun.hiddenTotal > 0 && (
                  <span className="px-1.5 py-0.5 rounded bg-black/10 dark:bg-black/30 text-[10px]">
                    Hidden {lastRun.hiddenPassed}/{lastRun.hiddenTotal}
                  </span>
                )}
              </>
            )}
          </div>

          <span className="inline-flex items-center gap-1 text-[11px] opacity-85 shrink-0">
            <Clock className="h-3 w-3" />
            {lastRun.durationMs} ms • $0 WASM
          </span>
        </div>
      )}

      {/* Main Output Area */}
      <div className="flex-1 min-h-0 overflow-y-auto p-3">
        {isRunningCode ? (
          <div className="h-full flex flex-col items-center justify-center gap-2 text-xs font-mono text-slate-500 dark:text-slate-400">
            <RefreshCw className="h-5 w-5 text-[#0EA5E9] animate-spin" />
            <span>{workerMessage || 'Executing Python in isolated Web Worker...'}</span>
            <span className="text-[11px] text-slate-400">
              Hard kill switch armed at {(EXECUTION_TIMEOUT_MS / 1000).toFixed(1)} seconds
            </span>
          </div>
        ) : !lastRun ? (
          <div className="h-full flex flex-col items-center justify-center text-center p-4 space-y-2">
            <FlaskConical className="h-6 w-6 text-[#14B8A6]" />
            <p className="text-xs font-medium text-slate-700 dark:text-slate-200">
              In-Browser Python WebAssembly Sandbox Ready
            </p>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 max-w-md">
              Click <strong>Run Tests</strong> (or press <kbd className="px-1 py-0.5 rounded border border-slate-300 dark:border-[#1E293B]">Ctrl</kbd> + <kbd className="px-1 py-0.5 rounded border border-slate-300 dark:border-[#1E293B]">Enter</kbd>) to execute multi-folder Python imports with zero server compute and a 5-second infinite-loop kill switch.
            </p>
          </div>
        ) : activeSubTab === 'tests' ? (
          <div className="space-y-2">
            {lastRun.timedOut && (
              <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-xs space-y-1">
                <div className="font-semibold text-amber-800 dark:text-[#F59E0B]">
                  Infinite Loop Terminated Safely
                </div>
                <p className="text-slate-700 dark:text-slate-300">
                  The Web Worker was terminated at 5.0 seconds and a fresh Python sandbox has
                  already been respawned in the background. Fix your loop and run again.
                </p>
              </div>
            )}

            {lastRun.tests.length > 0 ? (
              lastRun.tests.map(renderTestCard)
            ) : lastRun.mode === 'file' ? (
              <div className="rounded-lg border border-slate-200 dark:border-[#1E293B] bg-slate-50 dark:bg-[#0B1120] p-3 text-xs space-y-2">
                <div className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                  Direct file run completed ({lastRun.targetFile}). Switch to the{' '}
                  <button
                    type="button"
                    onClick={() => setActiveSubTab('console')}
                    className="underline text-[#0EA5E9]"
                  >
                    Console
                  </button>{' '}
                  tab to inspect stdout/stderr.
                </div>
                {lastRun.stdout && (
                  <pre className="p-2.5 rounded bg-slate-900 text-emerald-300 font-mono text-[11px] overflow-x-auto whitespace-pre-wrap">
                    {lastRun.stdout}
                  </pre>
                )}
                {lastRun.stderr && (
                  <pre className="p-2.5 rounded bg-slate-900 text-rose-300 font-mono text-[11px] overflow-x-auto whitespace-pre-wrap">
                    {lastRun.stderr}
                  </pre>
                )}
              </div>
            ) : (
              <div className="rounded-lg border border-rose-500/30 bg-rose-500/5 p-3 text-xs font-mono space-y-2">
                <div className="text-rose-700 dark:text-[#F43F5E] font-medium">
                  {lastRun.errorSummary || 'No test cases were reported.'}
                </div>
                {lastRun.stderr && (
                  <pre className="p-2.5 rounded bg-slate-900 text-rose-300 text-[11px] overflow-x-auto whitespace-pre-wrap">
                    {lastRun.stderr}
                  </pre>
                )}
              </div>
            )}
          </div>
        ) : activeSubTab === 'console' ? (
          <div className="space-y-3">
            <div className="space-y-1">
              <div className="text-[10px] font-mono uppercase tracking-wider text-slate-500 dark:text-slate-400">
                stdout
              </div>
              <pre className="p-3 rounded-lg bg-slate-900 text-slate-100 font-mono text-xs overflow-x-auto whitespace-pre-wrap border border-[#1E293B] min-h-[56px]">
                {lastRun.stdout || '(no standard output)'}
              </pre>
            </div>

            <div className="space-y-1">
              <div className="text-[10px] font-mono uppercase tracking-wider text-rose-600 dark:text-[#F43F5E]">
                stderr
              </div>
              <pre className="p-3 rounded-lg bg-slate-900 text-rose-300 font-mono text-xs overflow-x-auto whitespace-pre-wrap border border-rose-500/20 min-h-[56px]">
                {lastRun.stderr || '(no errors)'}
              </pre>
            </div>
          </div>
        ) : (
          <div className="space-y-1.5">
            {runHistory.map((item) => {
              const timeLabel = new Date(item.finishedAt).toLocaleTimeString([], {
                hour: '2-digit',
                minute: '2-digit',
                second: '2-digit',
              });
              return (
                <div
                  key={item.runId}
                  className="px-3 py-2 rounded-lg border border-slate-200 dark:border-[#1E293B] bg-slate-50 dark:bg-[#0B1120] flex items-center justify-between gap-2 text-xs font-mono"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <span
                      className={`h-2 w-2 rounded-full shrink-0 ${
                        item.timedOut
                          ? 'bg-[#F59E0B]'
                          : item.ok
                          ? 'bg-[#10B981]'
                          : 'bg-[#F43F5E]'
                      }`}
                    />
                    <span className="truncate text-slate-700 dark:text-slate-200">
                      {item.timedOut
                        ? '5.0s Kill Switch'
                        : item.mode === 'tests'
                        ? `Tests ${item.passedCount}/${item.passedCount + item.failedCount}`
                        : item.targetFile ?? 'File run'}
                    </span>
                  </div>
                  <span className="text-[11px] text-slate-400 shrink-0">
                    {item.durationMs} ms • {timeLabel}
                  </span>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}