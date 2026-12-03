import {
  Bug,
  Cpu,
  KeyRound,
  LayoutGrid,
  Lock,
  Moon,
  Play,
  RefreshCw,
  Shield,
  Square,
  Sun,
  Swords,
  Terminal,
} from 'lucide-react';
import { useWorkspace } from '@/context/WorkspaceContext';
import type { ArenaMode } from '@/types/arena';
import type { ModelOption } from '@/types/workbench';
import { LAYOUT_PRESETS } from '@/workbench/defaultLayout';

interface StudioHeaderProps {
  models: ModelOption[];
  modelsLoading: boolean;
  vaultSealed: boolean;
  onOpenByok: () => void;
  onReturnHome?: () => void;
}

const MODE_OPTIONS: Array<{ id: ArenaMode; label: string }> = [
  { id: 'studio', label: 'Sandbox' },
  { id: 'arena_1_bare_metal', label: 'Arena 1' },
  { id: 'arena_2_hallucination_lab', label: 'Arena 2' },
  { id: 'arena_3_guardrails', label: 'Arena 3' },
];

export default function StudioHeader({
  models,
  modelsLoading,
  vaultSealed,
  onOpenByok,
  onReturnHome,
}: StudioHeaderProps) {
  const {
    darkMode,
    toggleDarkMode,
    layoutPresetId,
    setLayoutPreset,
    arenaMode,
    setArenaMode,
    isGeneratingArena,
    selectedModel,
    setSelectedModel,
    byok,
    workerStatus,
    workerMessage,
    isRunningCode,
    runTests,
    killExecution,
  } = useWorkspace();

  return (
    <header className="shrink-0 border-b border-slate-200 dark:border-[#1E293B] bg-white dark:bg-[#0B1120] px-3 sm:px-4 py-2 flex flex-wrap items-center justify-between gap-2.5">
      {/* Left: Brand (Returns to Landing), Arena Mode Switcher, Layout Picker & Run Control */}
      <div className="flex items-center gap-2.5 sm:gap-3 min-w-0 flex-wrap">
        <button
          type="button"
          onClick={onReturnHome}
          title="Return to OpenForge AI overview page"
          className="flex items-center gap-2 shrink-0 hover:opacity-85 transition-opacity text-left"
        >
          <div className="h-7 w-7 rounded-lg bg-gradient-to-br from-[#0EA5E9] to-[#14B8A6] flex items-center justify-center shadow-sm shadow-sky-500/20">
            <Terminal className="h-3.5 w-3.5 text-white" />
          </div>
          <span className="font-semibold tracking-tight text-sm">OpenForge AI</span>
          <span className="hidden lg:inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-mono bg-sky-500/10 text-sky-600 dark:text-[#0EA5E9] border border-sky-500/20">
            DPI Studio
          </span>
        </button>

        <div className="h-4 w-px bg-slate-200 dark:bg-[#1E293B] hidden sm:block" />

        {/* Sandbox | Arena 1 | Arena 2 | Arena 3 Mode Switcher */}
        <div className="inline-flex items-center rounded-lg border border-slate-200 dark:border-[#1E293B] bg-slate-50 dark:bg-[#111827] p-0.5">
          {MODE_OPTIONS.map((option) => {
            const active = arenaMode === option.id;
            return (
              <button
                key={option.id}
                type="button"
                disabled={isGeneratingArena}
                onClick={() => setArenaMode(option.id)}
                className={`px-2 py-1 rounded-md text-[11px] font-medium inline-flex items-center gap-1 transition-colors disabled:opacity-50 ${
                  active
                    ? option.id === 'arena_3_guardrails'
                      ? 'bg-emerald-500/15 text-emerald-700 dark:text-[#10B981] shadow-sm'
                      : option.id === 'arena_2_hallucination_lab'
                      ? 'bg-amber-500/15 text-amber-700 dark:text-[#F59E0B] shadow-sm'
                      : option.id === 'arena_1_bare_metal'
                      ? 'bg-sky-500/15 text-sky-700 dark:text-[#0EA5E9] shadow-sm'
                      : 'bg-white dark:bg-[#0B1120] text-slate-900 dark:text-slate-100 shadow-sm'
                    : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                }`}
              >
                {option.id === 'arena_1_bare_metal' && <Swords className="h-3 w-3" />}
                {option.id === 'arena_2_hallucination_lab' && <Bug className="h-3 w-3" />}
                {option.id === 'arena_3_guardrails' && <Shield className="h-3 w-3" />}
                {option.label}
              </button>
            );
          })}
        </div>

        {/* Declarative JSON Layout Preset Picker */}
        <div className="hidden xl:flex items-center gap-1.5">
          <LayoutGrid className="h-3.5 w-3.5 text-slate-400" />
          <div className="inline-flex items-center rounded-lg border border-slate-200 dark:border-[#1E293B] bg-slate-50 dark:bg-[#111827] p-0.5">
            {LAYOUT_PRESETS.map((preset) => (
              <button
                key={preset.id}
                type="button"
                title={preset.description}
                onClick={() => setLayoutPreset(preset.id)}
                className={`px-2 py-1 rounded-md text-[11px] font-medium transition-colors ${
                  layoutPresetId === preset.id
                    ? 'bg-white dark:bg-[#0B1120] text-slate-900 dark:text-slate-100 shadow-sm'
                    : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                }`}
              >
                {preset.name}
              </button>
            ))}
          </div>
        </div>

        {/* Primary In-Browser Test Runner Action */}
        <div className="flex items-center gap-1.5">
          {isRunningCode ? (
            <button
              type="button"
              onClick={killExecution}
              title="Terminate running Python Web Worker immediately"
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium text-white bg-[#F43F5E] hover:brightness-110 transition shadow-sm"
            >
              <Square className="h-3 w-3 fill-current" />
              Kill Sandbox
            </button>
          ) : (
            <button
              type="button"
              disabled={isGeneratingArena}
              onClick={() => void runTests('all')}
              title={`Run all Python tests (Ctrl+Enter) — ${workerMessage}`}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium text-white bg-gradient-to-r from-[#0EA5E9] to-[#14B8A6] hover:brightness-110 transition shadow-sm shadow-sky-500/20 disabled:opacity-50"
            >
              {workerStatus === 'loading' ? (
                <RefreshCw className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Play className="h-3.5 w-3.5 fill-current" />
              )}
              <span>Run Tests</span>
              <kbd className="hidden md:inline px-1 py-0.2 rounded bg-black/20 font-mono text-[10px]">
                Ctrl+↵
              </kbd>
            </button>
          )}
        </div>
      </div>

      {/* Right: Open-Weight Model Picker, BYOK Pill, Vault Badge & Theme */}
      <div className="flex items-center gap-2 flex-wrap">
        <div className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-[#1E293B] bg-slate-50 dark:bg-[#111827] px-2 py-1">
          <Cpu className="h-3.5 w-3.5 text-[#14B8A6] shrink-0" />
          <select
            aria-label="Open-Weight Model Picker"
            disabled={modelsLoading || byok.enabled}
            value={selectedModel}
            onChange={(e) => setSelectedModel(e.target.value)}
            className="bg-transparent text-xs font-mono text-slate-700 dark:text-slate-200 focus:outline-none disabled:opacity-50 max-w-[170px] sm:max-w-[210px]"
          >
            {byok.enabled ? (
              <option value="byok">BYOK: {byok.model}</option>
            ) : modelsLoading ? (
              <option value="auto">Loading free models...</option>
            ) : (
              models.map((item) => (
                <option
                  key={item.id}
                  value={item.id}
                  disabled={!item.available}
                  className="bg-white dark:bg-[#111827] text-slate-900 dark:text-slate-100"
                >
                  {item.label}
                  {item.available ? '' : ' (Not Configured)'}
                </option>
              ))
            )}
          </select>
        </div>

        <button
          type="button"
          onClick={onOpenByok}
          className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-mono border transition-colors ${
            byok.enabled
              ? 'border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-[#F59E0B]'
              : 'border-slate-200 dark:border-[#1E293B] bg-slate-50 dark:bg-[#111827] text-slate-600 dark:text-slate-300 hover:border-[#0EA5E9] hover:text-[#0EA5E9]'
          }`}
        >
          <KeyRound className="h-3.5 w-3.5" />
          <span>{byok.enabled ? `BYOK • ${byok.provider}` : 'BYOK'}</span>
        </button>

        <span
          title={
            vaultSealed
              ? 'Private Integrity Vault secret is sealed on Cloudflare server'
              : 'Private Integrity Vault secret not detected'
          }
          className={`hidden 2xl:inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[11px] font-mono border ${
            vaultSealed
              ? 'border-emerald-500/20 bg-emerald-500/10 text-emerald-700 dark:text-[#10B981]'
              : 'border-amber-500/20 bg-amber-500/10 text-amber-700 dark:text-[#F59E0B]'
          }`}
        >
          <Lock className="h-3 w-3" />
          {vaultSealed ? 'Vault Sealed • $0/mo' : 'Vault Pending'}
        </span>

        <button
          type="button"
          onClick={toggleDarkMode}
          aria-label="Toggle color theme"
          className="h-8 w-8 inline-flex items-center justify-center rounded-lg border border-slate-200 dark:border-[#1E293B] bg-slate-50 dark:bg-[#111827] text-slate-600 dark:text-slate-300 hover:border-[#0EA5E9] hover:text-[#0EA5E9] transition-colors"
        >
          {darkMode ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
        </button>
      </div>
    </header>
  );
}