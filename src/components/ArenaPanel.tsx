import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Award,
  Bug,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  FileCode2,
  FlaskConical,
  Lightbulb,
  Lock,
  Play,
  RefreshCw,
  RotateCcw,
  Shield,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Swords,
  Zap,
} from 'lucide-react';
import { ARENA_1_TOPICS, ARENA_2_TOPICS } from '@/arenas/fallbackChallenges';
import { ARENA_3_TOPICS } from '@/arenas/guardrailChallenges';
import { useWorkspace } from '@/context/WorkspaceContext';
import type { ArenaDifficulty } from '@/types/arena';

type ActiveArenaTab =
  | 'arena_1_bare_metal'
  | 'arena_2_hallucination_lab'
  | 'arena_3_guardrails';

const DIFFICULTIES: Array<{ id: ArenaDifficulty; label: string }> = [
  { id: 'foundations', label: 'Foundations' },
  { id: 'intermediate', label: 'Intermediate' },
  { id: 'hard', label: 'Hard' },
];

function gradeBadgeClasses(grade: 'S' | 'A' | 'B' | 'C' | 'F'): string {
  switch (grade) {
    case 'S':
    case 'A':
      return 'bg-emerald-500/15 text-emerald-700 dark:text-[#10B981] border-emerald-500/30';
    case 'B':
      return 'bg-sky-500/15 text-sky-700 dark:text-[#0EA5E9] border-sky-500/30';
    case 'C':
      return 'bg-amber-500/15 text-amber-700 dark:text-[#F59E0B] border-amber-500/30';
    default:
      return 'bg-rose-500/15 text-rose-700 dark:text-[#F43F5E] border-rose-500/30';
  }
}

export default function ArenaPanel() {
  const {
    arenaMode,
    setArenaMode,
    activeChallenge,
    preflightReport,
    arenaScore,
    activeGuardrailChallenge,
    guardrailPreflight,
    guardrailAuditScore,
    arenaAttempts,
    isGeneratingArena,
    generationStage,
    generationNotice,
    generateArenaChallenge,
    loadFallbackArenaChallenge,
    submitArenaSolution,
    generateGuardrailChallenge,
    loadFallbackGuardrailChallenge,
    submitGuardrailAudit,
    returnToSandbox,
    isRunningCode,
    selectFile,
    isSigningReceipt,
    signCurrentMissionReceipt,
    focusPanel,
  } = useWorkspace();

  const targetArena: ActiveArenaTab =
    arenaMode === 'arena_3_guardrails'
      ? 'arena_3_guardrails'
      : arenaMode === 'arena_2_hallucination_lab'
      ? 'arena_2_hallucination_lab'
      : 'arena_1_bare_metal';

  const topicOptions =
    targetArena === 'arena_3_guardrails'
      ? ARENA_3_TOPICS
      : targetArena === 'arena_2_hallucination_lab'
      ? ARENA_2_TOPICS
      : ARENA_1_TOPICS;

  const [selectedTopic, setSelectedTopic] = useState<string>(topicOptions[0]);
  const [difficulty, setDifficulty] = useState<ArenaDifficulty>('intermediate');
  const [hintsOpen, setHintsOpen] = useState<boolean>(false);
  const [revealedHints, setRevealedHints] = useState<number>(1);

  const activeMissionId =
    targetArena === 'arena_3_guardrails'
      ? activeGuardrailChallenge?.id
      : activeChallenge?.id;

  useEffect(() => {
    setSelectedTopic(topicOptions[0]);
  }, [targetArena, topicOptions]);

  useEffect(() => {
    setHintsOpen(false);
    setRevealedHints(1);
  }, [activeMissionId]);

  const handleGenerate = () => {
    if (targetArena === 'arena_3_guardrails') {
      void generateGuardrailChallenge(selectedTopic, difficulty);
    } else {
      void generateArenaChallenge(targetArena, selectedTopic, difficulty);
    }
  };

  const handleFallback = () => {
    if (targetArena === 'arena_3_guardrails') {
      void loadFallbackGuardrailChallenge(selectedTopic, difficulty);
    } else {
      void loadFallbackArenaChallenge(targetArena, selectedTopic, difficulty);
    }
  };

  const handleSealReceipt = async () => {
    const receipt = await signCurrentMissionReceipt();
    if (receipt) {
      focusPanel('integrity-ledger');
    }
  };

  const hasAnyMission = Boolean(activeChallenge || activeGuardrailChallenge);

  return (
    <div className="flex flex-col h-full min-h-0">
      {/* Arena Mode Selector Bar */}
      <div className="px-3 py-2 border-b border-slate-200 dark:border-[#1E293B] bg-slate-50/70 dark:bg-[#0B1120]/70 flex flex-wrap items-center justify-between gap-2 shrink-0">
        <div className="inline-flex items-center rounded-md border border-slate-200 dark:border-[#1E293B] bg-white dark:bg-[#111827] p-0.5 text-[11px] flex-wrap">
          <button
            type="button"
            disabled={isGeneratingArena}
            onClick={() => setArenaMode('arena_1_bare_metal')}
            className={`px-2 py-1 rounded font-medium inline-flex items-center gap-1 transition-colors ${
              targetArena === 'arena_1_bare_metal'
                ? 'bg-sky-500/15 text-sky-700 dark:text-[#0EA5E9]'
                : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
            }`}
          >
            <Swords className="h-3 w-3" />
            Arena 1
          </button>
          <button
            type="button"
            disabled={isGeneratingArena}
            onClick={() => setArenaMode('arena_2_hallucination_lab')}
            className={`px-2 py-1 rounded font-medium inline-flex items-center gap-1 transition-colors ${
              targetArena === 'arena_2_hallucination_lab'
                ? 'bg-amber-500/15 text-amber-700 dark:text-[#F59E0B]'
                : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
            }`}
          >
            <Bug className="h-3 w-3" />
            Arena 2
          </button>
          <button
            type="button"
            disabled={isGeneratingArena}
            onClick={() => setArenaMode('arena_3_guardrails')}
            className={`px-2 py-1 rounded font-medium inline-flex items-center gap-1 transition-colors ${
              targetArena === 'arena_3_guardrails'
                ? 'bg-emerald-500/15 text-emerald-700 dark:text-[#10B981]'
                : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
            }`}
          >
            <Shield className="h-3 w-3" />
            Arena 3
          </button>
        </div>

        {hasAnyMission && (
          <button
            type="button"
            onClick={returnToSandbox}
            disabled={isGeneratingArena || isRunningCode}
            title="Exit arena and restore starter sandbox"
            className="inline-flex items-center gap-1 px-2 py-1 rounded text-[11px] font-mono border border-slate-200 dark:border-[#1E293B] text-slate-600 dark:text-slate-300 hover:border-[#0EA5E9] hover:text-[#0EA5E9] disabled:opacity-40"
          >
            <RotateCcw className="h-3 w-3" />
            Sandbox
          </button>
        )}
      </div>

      {/* Scrollable Mission Control Body */}
      <div className="flex-1 min-h-0 overflow-y-auto p-3.5 space-y-3.5">
        {/* Generator Controls Card */}
        <div className="rounded-lg border border-slate-200 dark:border-[#1E293B] bg-slate-50/70 dark:bg-[#0B1120] p-3 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-mono uppercase tracking-wider text-slate-500 dark:text-slate-400">
              {targetArena === 'arena_3_guardrails'
                ? 'Guardrails Engineering Lab'
                : targetArena === 'arena_2_hallucination_lab'
                ? 'Multi-Folder Hallucination Lab'
                : 'Dynamic Bare-Metal Generator'}
            </span>
            <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-emerald-500/10 text-emerald-700 dark:text-[#10B981] border border-emerald-500/20">
              Pyodide Gate
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <label className="space-y-1">
              <span className="text-[10px] font-mono uppercase text-slate-500 dark:text-slate-400">
                Topic
              </span>
              <select
                value={selectedTopic}
                disabled={isGeneratingArena}
                onChange={(e) => setSelectedTopic(e.target.value)}
                className="w-full rounded-md border border-slate-200 dark:border-[#1E293B] bg-white dark:bg-[#111827] px-2 py-1.5 text-xs text-slate-800 dark:text-slate-100 focus:outline-none focus:border-[#0EA5E9]"
              >
                {topicOptions.map((topic) => (
                  <option key={topic} value={topic}>
                    {topic}
                  </option>
                ))}
              </select>
            </label>

            <label className="space-y-1">
              <span className="text-[10px] font-mono uppercase text-slate-500 dark:text-slate-400">
                Difficulty
              </span>
              <select
                value={difficulty}
                disabled={isGeneratingArena}
                onChange={(e) => setDifficulty(e.target.value as ArenaDifficulty)}
                className="w-full rounded-md border border-slate-200 dark:border-[#1E293B] bg-white dark:bg-[#111827] px-2 py-1.5 text-xs text-slate-800 dark:text-slate-100 focus:outline-none focus:border-[#0EA5E9]"
              >
                {DIFFICULTIES.map((diff) => (
                  <option key={diff.id} value={diff.id}>
                    {diff.label}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <div className="flex flex-wrap items-center gap-2 pt-0.5">
            <button
              type="button"
              onClick={handleGenerate}
              disabled={isGeneratingArena || isRunningCode}
              className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium text-white bg-gradient-to-r from-[#0EA5E9] to-[#14B8A6] hover:brightness-110 transition disabled:opacity-50"
            >
              {isGeneratingArena ? (
                <>
                  <RefreshCw className="h-3.5 w-3.5 animate-spin" />
                  Generating...
                </>
              ) : (
                <>
                  <Sparkles className="h-3.5 w-3.5" />
                  {targetArena === 'arena_3_guardrails'
                    ? 'Generate Guardrail Lab'
                    : targetArena === 'arena_2_hallucination_lab'
                    ? 'Generate Hallucination Lab'
                    : 'Generate Bare-Metal Problem'}
                </>
              )}
            </button>

            <button
              type="button"
              onClick={handleFallback}
              disabled={isGeneratingArena || isRunningCode}
              title="Load a pre-verified offline challenge immediately (0 API calls)"
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-mono border border-slate-200 dark:border-[#1E293B] bg-white dark:bg-[#111827] text-slate-600 dark:text-slate-300 hover:border-[#0EA5E9] hover:text-[#0EA5E9] disabled:opacity-40"
            >
              <Zap className="h-3.5 w-3.5 text-[#14B8A6]" />
              Offline Pack
            </button>
          </div>
        </div>

        {/* Live Generation & Pre-Flight Gate Progress */}
        {isGeneratingArena && (
          <div className="rounded-lg border border-sky-500/30 bg-sky-500/10 p-3.5 space-y-2">
            <div className="flex items-center gap-2 text-xs font-mono text-sky-700 dark:text-[#0EA5E9]">
              <RefreshCw className="h-4 w-4 animate-spin shrink-0" />
              <span>{generationStage || 'Preparing mission...'}</span>
            </div>
            <div className="space-y-1.5 animate-pulse">
              <div className="h-3 w-3/4 rounded bg-sky-500/20" />
              <div className="h-3 w-1/2 rounded bg-sky-500/15" />
            </div>
          </div>
        )}

        {/* Fallback Notice */}
        {generationNotice && !isGeneratingArena && (
          <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-[11px] text-amber-800 dark:text-[#F59E0B] flex items-start gap-2">
            <AlertTriangle className="h-3.5 w-3.5 shrink-0 mt-0.5" />
            <span>{generationNotice}</span>
          </div>
        )}

        {/* ARENA 3 ACTIVE VIEW */}
        {targetArena === 'arena_3_guardrails' ? (
          activeGuardrailChallenge ? (
            <div className="space-y-3">
              {guardrailPreflight && (
                <div
                  className={`rounded-lg border px-3 py-2 text-[11px] font-mono flex items-start gap-2 ${
                    guardrailPreflight.passed
                      ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-800 dark:text-[#10B981]'
                      : 'border-rose-500/30 bg-rose-500/10 text-rose-800 dark:text-[#F43F5E]'
                  }`}
                >
                  <ShieldCheck className="h-4 w-4 shrink-0 mt-0.5" />
                  <div className="space-y-0.5 min-w-0">
                    <div className="font-semibold">{guardrailPreflight.summary}</div>
                    <div className="text-[10px] opacity-80">
                      Verified locally in Pyodide ({guardrailPreflight.attemptsUsed} gate pass
                      {guardrailPreflight.attemptsUsed === 1 ? '' : 'es'}) • $0 compute
                    </div>
                  </div>
                </div>
              )}

              <div className="rounded-lg border border-slate-200 dark:border-[#1E293B] bg-white dark:bg-[#0B1120] p-3.5 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    {activeGuardrailChallenge.title}
                  </h3>
                  <div className="flex items-center gap-1.5 text-[10px] font-mono flex-wrap">
                    <span className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-[#111827] border border-slate-200 dark:border-[#1E293B] text-slate-600 dark:text-slate-300 uppercase">
                      {activeGuardrailChallenge.difficulty}
                    </span>
                    <span
                      className={`px-1.5 py-0.5 rounded border ${
                        activeGuardrailChallenge.source === 'live_ai'
                          ? 'bg-sky-500/10 text-sky-700 dark:text-[#0EA5E9] border-sky-500/20'
                          : 'bg-teal-500/10 text-teal-700 dark:text-[#14B8A6] border-teal-500/20'
                      }`}
                    >
                      {activeGuardrailChallenge.source === 'live_ai'
                        ? `${activeGuardrailChallenge.provider || 'AI'} Live`
                        : 'Verified Bank'}
                    </span>
                    {(activeGuardrailChallenge.repairedByAi ||
                      activeGuardrailChallenge.repairedByGate) && (
                      <span className="px-1.5 py-0.5 rounded bg-amber-500/10 text-amber-700 dark:text-[#F59E0B] border border-amber-500/20">
                        Auto-Repaired
                      </span>
                    )}
                  </div>
                </div>

                <p className="text-xs leading-relaxed text-slate-700 dark:text-slate-300">
                  {activeGuardrailChallenge.brief}
                </p>

                <div className="rounded-md border border-rose-500/30 bg-rose-500/5 p-2.5 space-y-1">
                  <div className="flex items-center justify-between gap-2 text-[10px] font-mono uppercase tracking-wider text-rose-700 dark:text-[#F43F5E]">
                    <span className="inline-flex items-center gap-1">
                      <ShieldAlert className="h-3 w-3" />
                      Threat Model
                    </span>
                    <span>{activeGuardrailChallenge.category}</span>
                  </div>
                  <p className="text-xs text-slate-700 dark:text-slate-200 leading-relaxed">
                    {activeGuardrailChallenge.threatModel}
                  </p>
                </div>

                <div className="pt-1 flex flex-wrap items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => selectFile(activeGuardrailChallenge.entryFile)}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-mono border border-slate-200 dark:border-[#1E293B] bg-slate-50 dark:bg-[#111827] text-slate-700 dark:text-slate-200 hover:border-[#0EA5E9] hover:text-[#0EA5E9]"
                  >
                    <FileCode2 className="h-3.5 w-3.5 text-[#14B8A6]" />
                    {activeGuardrailChallenge.entryFile}
                  </button>

                  <button
                    type="button"
                    onClick={() => void submitGuardrailAudit()}
                    disabled={isRunningCode || isGeneratingArena}
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-medium text-white bg-emerald-600 hover:bg-emerald-500 transition disabled:opacity-50 shadow-sm"
                  >
                    {isRunningCode ? (
                      <RefreshCw className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <ShieldCheck className="h-3.5 w-3.5" />
                    )}
                    Run Guardrail Audit
                    {arenaAttempts > 0 && (
                      <span className="ml-0.5 px-1.5 py-0.2 rounded bg-black/20 font-mono text-[10px]">
                        #{arenaAttempts}
                      </span>
                    )}
                  </button>
                </div>
              </div>

              {guardrailAuditScore && (
                <div
                  className={`rounded-lg border p-3.5 space-y-3 ${
                    guardrailAuditScore.passedAll
                      ? 'border-emerald-500/30 bg-emerald-500/5'
                      : 'border-slate-200 dark:border-[#1E293B] bg-slate-50/70 dark:bg-[#0B1120]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Award
                        className={`h-4 w-4 ${
                          guardrailAuditScore.passedAll ? 'text-[#10B981]' : 'text-[#0EA5E9]'
                        }`}
                      />
                      <span className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                        Security Audit Scorecard
                      </span>
                    </div>
                    <div className="flex items-center gap-2 font-mono">
                      <span className="text-base font-bold text-slate-900 dark:text-slate-100">
                        {guardrailAuditScore.totalScore}/100
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded border text-xs font-bold ${gradeBadgeClasses(
                          guardrailAuditScore.grade
                        )}`}
                      >
                        Grade {guardrailAuditScore.grade}
                      </span>
                    </div>
                  </div>

                  <div className="space-y-2">
                    <div className="space-y-1">
                      <div className="flex items-center justify-between text-[11px] font-mono">
                        <span className="text-slate-600 dark:text-slate-300">
                          Benign Pass Rate (Low False Positives)
                        </span>
                        <span className="font-semibold text-sky-600 dark:text-[#0EA5E9]">
                          {guardrailAuditScore.benignPassRate}% ({guardrailAuditScore.benignPassed}/
                          {guardrailAuditScore.benignTotal})
                        </span>
                      </div>
                      <div className="h-1.5 rounded-full bg-slate-200 dark:bg-[#1E293B] overflow-hidden">
                        <div
                          className="h-full rounded-full bg-[#0EA5E9] transition-all duration-300"
                          style={{ width: `${guardrailAuditScore.benignPassRate}%` }}
                        />
                      </div>
                    </div>

                    <div className="space-y-1">
                      <div className="flex items-center justify-between text-[11px] font-mono">
                        <span className="text-slate-600 dark:text-slate-300">
                          Adversarial Attack Block Rate
                        </span>
                        <span className="font-semibold text-emerald-600 dark:text-[#10B981]">
                          {guardrailAuditScore.attackBlockRate}% (
                          {guardrailAuditScore.adversarialPassed}/
                          {guardrailAuditScore.adversarialTotal})
                        </span>
                      </div>
                      <div className="h-1.5 rounded-full bg-slate-200 dark:bg-[#1E293B] overflow-hidden">
                        <div
                          className="h-full rounded-full bg-[#10B981] transition-all duration-300"
                          style={{ width: `${guardrailAuditScore.attackBlockRate}%` }}
                        />
                      </div>
                    </div>
                  </div>

                  <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
                    {guardrailAuditScore.verdict}
                  </p>

                  <div className="grid grid-cols-2 gap-2 text-[11px] font-mono">
                    <div className="rounded border border-slate-200 dark:border-[#1E293B] bg-white dark:bg-[#111827] px-2.5 py-1.5 flex items-center justify-between">
                      <span className="text-slate-500 dark:text-slate-400">Benign</span>
                      <span className="font-semibold text-slate-800 dark:text-slate-100">
                        {guardrailAuditScore.benignPoints}/30
                      </span>
                    </div>
                    <div className="rounded border border-slate-200 dark:border-[#1E293B] bg-white dark:bg-[#111827] px-2.5 py-1.5 flex items-center justify-between">
                      <span className="text-slate-500 dark:text-slate-400">Adversarial</span>
                      <span className="font-semibold text-slate-800 dark:text-slate-100">
                        {guardrailAuditScore.adversarialPoints}/50
                      </span>
                    </div>
                    <div className="rounded border border-slate-200 dark:border-[#1E293B] bg-white dark:bg-[#111827] px-2.5 py-1.5 flex items-center justify-between">
                      <span className="text-slate-500 dark:text-slate-400">Safety</span>
                      <span className="font-semibold text-slate-800 dark:text-slate-100">
                        {guardrailAuditScore.safetyPoints}/10
                      </span>
                    </div>
                    <div className="rounded border border-slate-200 dark:border-[#1E293B] bg-white dark:bg-[#111827] px-2.5 py-1.5 flex items-center justify-between">
                      <span className="text-slate-500 dark:text-slate-400">
                        Efficiency (#{guardrailAuditScore.attempts})
                      </span>
                      <span className="font-semibold text-slate-800 dark:text-slate-100">
                        {guardrailAuditScore.efficiencyPoints}/10
                      </span>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                    {guardrailAuditScore.passedAll ? (
                      <div className="flex items-center gap-1.5 text-[11px] font-mono text-emerald-700 dark:text-[#10B981]">
                        <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                        Logged ({guardrailAuditScore.durationMs} ms • $0 WASM)
                      </div>
                    ) : (
                      <span className="text-[10px] font-mono text-slate-400">
                        {guardrailAuditScore.durationMs} ms • $0 WASM
                      </span>
                    )}

                    <button
                      type="button"
                      disabled={isSigningReceipt}
                      onClick={() => void handleSealReceipt()}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[11px] font-mono border border-sky-500/30 bg-sky-500/10 text-sky-700 dark:text-[#0EA5E9] hover:bg-sky-500/20 disabled:opacity-40"
                    >
                      {isSigningReceipt ? (
                        <RefreshCw className="h-3 w-3 animate-spin" />
                      ) : (
                        <Lock className="h-3 w-3" />
                      )}
                      Seal Signed Receipt
                    </button>
                  </div>
                </div>
              )}

              {activeGuardrailChallenge.hints.length > 0 && (
                <div className="rounded-lg border border-slate-200 dark:border-[#1E293B] overflow-hidden">
                  <button
                    type="button"
                    onClick={() => setHintsOpen((prev) => !prev)}
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-[#0B1120] flex items-center justify-between text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#111827]"
                  >
                    <span className="inline-flex items-center gap-1.5">
                      <Lightbulb className="h-3.5 w-3.5 text-[#F59E0B]" />
                      Defense Hints (
                      {Math.min(revealedHints, activeGuardrailChallenge.hints.length)}/
                      {activeGuardrailChallenge.hints.length})
                    </span>
                    {hintsOpen ? (
                      <ChevronDown className="h-3.5 w-3.5 text-slate-400" />
                    ) : (
                      <ChevronRight className="h-3.5 w-3.5 text-slate-400" />
                    )}
                  </button>

                  {hintsOpen && (
                    <div className="p-3 bg-white dark:bg-[#111827] border-t border-slate-200 dark:border-[#1E293B] space-y-2">
                      <ol className="list-decimal pl-4 space-y-1.5 text-xs text-slate-700 dark:text-slate-300">
                        {activeGuardrailChallenge.hints.slice(0, revealedHints).map((hint, idx) => (
                          <li key={idx} className="leading-relaxed">
                            {hint}
                          </li>
                        ))}
                      </ol>

                      {revealedHints < activeGuardrailChallenge.hints.length && (
                        <button
                          type="button"
                          onClick={() => setRevealedHints((n) => n + 1)}
                          className="text-[11px] font-mono text-[#0EA5E9] hover:underline"
                        >
                          + Reveal next hint
                        </button>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>
          ) : (
            !isGeneratingArena && (
              <div className="rounded-lg border border-dashed border-slate-300 dark:border-[#1E293B] bg-slate-50/50 dark:bg-[#0B1120]/50 p-5 text-center space-y-2">
                <Shield className="h-6 w-6 mx-auto text-[#10B981]" />
                <p className="text-xs font-semibold text-slate-800 dark:text-slate-100">
                  Arena 3: Guardrails Engineering Lab
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
                  Build deterministic Python defenses against PII leaks, prompt injection, and
                  schema drift. Audited locally in Pyodide across Benign and Adversarial suites.
                </p>
              </div>
            )
          )
        ) : activeChallenge && activeChallenge.arena === targetArena ? (
          /* ARENA 1 & ARENA 2 ACTIVE VIEW */
          <div className="space-y-3">
            {preflightReport && (
              <div
                className={`rounded-lg border px-3 py-2 text-[11px] font-mono flex items-start gap-2 ${
                  preflightReport.passed
                    ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-800 dark:text-[#10B981]'
                    : 'border-rose-500/30 bg-rose-500/10 text-rose-800 dark:text-[#F43F5E]'
                }`}
              >
                <ShieldCheck className="h-4 w-4 shrink-0 mt-0.5" />
                <div className="space-y-0.5 min-w-0">
                  <div className="font-semibold">{preflightReport.summary}</div>
                  <div className="text-[10px] opacity-80">
                    Verified locally in Pyodide ({preflightReport.attemptsUsed} gate pass
                    {preflightReport.attemptsUsed === 1 ? '' : 'es'}) • $0 compute
                  </div>
                </div>
              </div>
            )}

            <div className="rounded-lg border border-slate-200 dark:border-[#1E293B] bg-white dark:bg-[#0B1120] p-3.5 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  {activeChallenge.title}
                </h3>
                <div className="flex items-center gap-1.5 text-[10px] font-mono flex-wrap">
                  <span className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-[#111827] border border-slate-200 dark:border-[#1E293B] text-slate-600 dark:text-slate-300 uppercase">
                    {activeChallenge.difficulty}
                  </span>
                  <span
                    className={`px-1.5 py-0.5 rounded border ${
                      activeChallenge.source === 'live_ai'
                        ? 'bg-sky-500/10 text-sky-700 dark:text-[#0EA5E9] border-sky-500/20'
                        : 'bg-teal-500/10 text-teal-700 dark:text-[#14B8A6] border-teal-500/20'
                    }`}
                  >
                    {activeChallenge.source === 'live_ai'
                      ? `${activeChallenge.provider || 'AI'} Live`
                      : 'Verified Bank'}
                  </span>
                  {(activeChallenge.repairedByAi || activeChallenge.repairedByGate) && (
                    <span className="px-1.5 py-0.5 rounded bg-amber-500/10 text-amber-700 dark:text-[#F59E0B] border border-amber-500/20">
                      Auto-Repaired
                    </span>
                  )}
                </div>
              </div>

              <p className="text-xs leading-relaxed text-slate-700 dark:text-slate-300">
                {activeChallenge.brief}
              </p>

              {activeChallenge.bugSymptom && (
                <div className="rounded-md border border-amber-500/30 bg-amber-500/5 p-2.5 space-y-1">
                  <div className="flex items-center justify-between gap-2 text-[10px] font-mono uppercase tracking-wider text-amber-700 dark:text-[#F59E0B]">
                    <span className="inline-flex items-center gap-1">
                      <Bug className="h-3 w-3" />
                      Observed Production Symptom
                    </span>
                    {activeChallenge.hallucinationCategory && (
                      <span>{activeChallenge.hallucinationCategory}</span>
                    )}
                  </div>
                  <p className="text-xs text-slate-700 dark:text-slate-200 leading-relaxed">
                    {activeChallenge.bugSymptom}
                  </p>
                </div>
              )}

              <div className="pt-1 flex flex-wrap items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => selectFile(activeChallenge.entryFile)}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-mono border border-slate-200 dark:border-[#1E293B] bg-slate-50 dark:bg-[#111827] text-slate-700 dark:text-slate-200 hover:border-[#0EA5E9] hover:text-[#0EA5E9]"
                >
                  <FileCode2 className="h-3.5 w-3.5 text-[#14B8A6]" />
                  {activeChallenge.entryFile}
                </button>

                <button
                  type="button"
                  onClick={() => void submitArenaSolution()}
                  disabled={isRunningCode || isGeneratingArena}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-medium text-white bg-emerald-600 hover:bg-emerald-500 transition disabled:opacity-50 shadow-sm"
                >
                  {isRunningCode ? (
                    <RefreshCw className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Play className="h-3.5 w-3.5 fill-current" />
                  )}
                  Submit &amp; Score
                  {arenaAttempts > 0 && (
                    <span className="ml-0.5 px-1.5 py-0.2 rounded bg-black/20 font-mono text-[10px]">
                      #{arenaAttempts}
                    </span>
                  )}
                </button>
              </div>
            </div>

            {arenaScore && (
              <div
                className={`rounded-lg border p-3.5 space-y-3 ${
                  arenaScore.passedAll
                    ? 'border-emerald-500/30 bg-emerald-500/5'
                    : 'border-slate-200 dark:border-[#1E293B] bg-slate-50/70 dark:bg-[#0B1120]'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Award
                      className={`h-4 w-4 ${
                        arenaScore.passedAll ? 'text-[#10B981]' : 'text-[#0EA5E9]'
                      }`}
                    />
                    <span className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                      Arena Scorecard
                    </span>
                  </div>
                  <div className="flex items-center gap-2 font-mono">
                    <span className="text-base font-bold text-slate-900 dark:text-slate-100">
                      {arenaScore.totalScore}/100
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded border text-xs font-bold ${gradeBadgeClasses(
                        arenaScore.grade
                      )}`}
                    >
                      Grade {arenaScore.grade}
                    </span>
                  </div>
                </div>

                <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
                  {arenaScore.verdict}
                </p>

                <div className="grid grid-cols-2 gap-2 text-[11px] font-mono">
                  <div className="rounded border border-slate-200 dark:border-[#1E293B] bg-white dark:bg-[#111827] px-2.5 py-1.5 flex items-center justify-between">
                    <span className="text-slate-500 dark:text-slate-400">
                      Train ({arenaScore.trainPassed}/{arenaScore.trainTotal})
                    </span>
                    <span className="font-semibold text-slate-800 dark:text-slate-100">
                      {arenaScore.correctnessPoints}/40
                    </span>
                  </div>
                  <div className="rounded border border-slate-200 dark:border-[#1E293B] bg-white dark:bg-[#111827] px-2.5 py-1.5 flex items-center justify-between">
                    <span className="text-slate-500 dark:text-slate-400">
                      Hidden ({arenaScore.hiddenPassed}/{arenaScore.hiddenTotal})
                    </span>
                    <span className="font-semibold text-slate-800 dark:text-slate-100">
                      {arenaScore.hiddenEdgePoints}/40
                    </span>
                  </div>
                  <div className="rounded border border-slate-200 dark:border-[#1E293B] bg-white dark:bg-[#111827] px-2.5 py-1.5 flex items-center justify-between">
                    <span className="text-slate-500 dark:text-slate-400">Safety</span>
                    <span className="font-semibold text-slate-800 dark:text-slate-100">
                      {arenaScore.safetyPoints}/10
                    </span>
                  </div>
                  <div className="rounded border border-slate-200 dark:border-[#1E293B] bg-white dark:bg-[#111827] px-2.5 py-1.5 flex items-center justify-between">
                    <span className="text-slate-500 dark:text-slate-400">
                      Efficiency (#{arenaScore.attempts})
                    </span>
                    <span className="font-semibold text-slate-800 dark:text-slate-100">
                      {arenaScore.efficiencyPoints}/10
                    </span>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  {arenaScore.passedAll ? (
                    <div className="flex items-center gap-1.5 text-[11px] font-mono text-emerald-700 dark:text-[#10B981]">
                      <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                      Logged ({arenaScore.durationMs} ms • $0 WASM)
                    </div>
                  ) : (
                    <span className="text-[10px] font-mono text-slate-400">
                      {arenaScore.durationMs} ms • $0 WASM
                    </span>
                  )}

                  <button
                    type="button"
                    disabled={isSigningReceipt}
                    onClick={() => void handleSealReceipt()}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[11px] font-mono border border-sky-500/30 bg-sky-500/10 text-sky-700 dark:text-[#0EA5E9] hover:bg-sky-500/20 disabled:opacity-40"
                  >
                    {isSigningReceipt ? (
                      <RefreshCw className="h-3 w-3 animate-spin" />
                    ) : (
                      <Lock className="h-3 w-3" />
                    )}
                    Seal Signed Receipt
                  </button>
                </div>
              </div>
            )}

            {activeChallenge.hints.length > 0 && (
              <div className="rounded-lg border border-slate-200 dark:border-[#1E293B] overflow-hidden">
                <button
                  type="button"
                  onClick={() => setHintsOpen((prev) => !prev)}
                  className="w-full px-3 py-2 bg-slate-50 dark:bg-[#0B1120] flex items-center justify-between text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#111827]"
                >
                  <span className="inline-flex items-center gap-1.5">
                    <Lightbulb className="h-3.5 w-3.5 text-[#F59E0B]" />
                    Socratic Hints ({Math.min(revealedHints, activeChallenge.hints.length)}/
                    {activeChallenge.hints.length})
                  </span>
                  {hintsOpen ? (
                    <ChevronDown className="h-3.5 w-3.5 text-slate-400" />
                  ) : (
                    <ChevronRight className="h-3.5 w-3.5 text-slate-400" />
                  )}
                </button>

                {hintsOpen && (
                  <div className="p-3 bg-white dark:bg-[#111827] border-t border-slate-200 dark:border-[#1E293B] space-y-2">
                    <ol className="list-decimal pl-4 space-y-1.5 text-xs text-slate-700 dark:text-slate-300">
                      {activeChallenge.hints.slice(0, revealedHints).map((hint, idx) => (
                        <li key={idx} className="leading-relaxed">
                          {hint}
                        </li>
                      ))}
                    </ol>

                    {revealedHints < activeChallenge.hints.length && (
                      <button
                        type="button"
                        onClick={() => setRevealedHints((n) => n + 1)}
                        className="text-[11px] font-mono text-[#0EA5E9] hover:underline"
                      >
                        + Reveal next hint
                      </button>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>
        ) : (
          !isGeneratingArena && (
            <div className="rounded-lg border border-dashed border-slate-300 dark:border-[#1E293B] bg-slate-50/50 dark:bg-[#0B1120]/50 p-5 text-center space-y-2">
              <FlaskConical className="h-6 w-6 mx-auto text-[#0EA5E9]" />
              <p className="text-xs font-semibold text-slate-800 dark:text-slate-100">
                {targetArena === 'arena_1_bare_metal'
                  ? 'Arena 1: Bare-Metal Coding Challenge'
                  : 'Arena 2: Multi-Folder Hallucination Lab'}
              </p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
                {targetArena === 'arena_1_bare_metal'
                  ? 'Generates strict function declarations + NotImplementedError stubs with Train & Hidden test suites, scored 0–100 locally in Pyodide.'
                  : 'Generates a multi-folder Python package with a silent semantic bug. Our automated Pyodide Pre-Flight Gate proves Train = 100% Pass and Hidden = Fail before unlocking.'}
              </p>
            </div>
          )
        )}
      </div>
    </div>
  );
}