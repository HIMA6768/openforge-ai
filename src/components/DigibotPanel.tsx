import { classifyFailure, evaluateAndHeal, saveDiagnosticBundle } from '@/diagnostics/autoHealer';
import { tracedFetch } from '@/diagnostics/networkTap';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Bot,
  Brain,
  CheckCircle2,
  Download,
  Film,
  FlaskConical,
  HelpCircle,
  Lightbulb,
  Pause,
  Play,
  RefreshCw,
  RotateCcw,
  Send,
  Sparkles,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { useWorkspace } from '@/context/WorkspaceContext';
import {
  buildOfflineSocraticFallback,
  buildWeaknessProfile,
} from '@/tutor/weaknessAnalyzer';
import {
  VIDEO_HEIGHT,
  VIDEO_WIDTH,
  exportStoryboardToWebM,
  pickSupportedWebmMime,
  renderVideoSceneFrame,
} from '@/tutor/weaknessVideoRenderer';
import type {
  DigibotCoachingPayload,
  DigibotTurn,
  VideoStoryboardScene,
} from '@/types/digibot';

type DigibotSubTab = 'tutor' | 'weaknesses' | 'video';

interface DigibotApiSuccess {
  ok: true;
  provider: string;
  model: string;
  keySource: 'trust_pool' | 'learner_byok';
  latencyMs: number;
  repaired: boolean;
  coaching: DigibotCoachingPayload;
}

interface DigibotApiError {
  ok: false;
  error: string;
}

type DigibotApiResponse = DigibotApiSuccess | DigibotApiError;

const QUICK_PROMPTS: string[] = [
  'Why is my Hidden test failing without spoiling the code?',
  'Analyze my weakest telemetry pattern and give me one experiment.',
  'Walk me through what invariant my current function might be breaking.',
];

function severityBadgeClasses(severity: 'low' | 'medium' | 'high'): string {
  switch (severity) {
    case 'high':
      return 'bg-rose-500/15 text-rose-700 dark:text-[#F43F5E] border-rose-500/30';
    case 'medium':
      return 'bg-amber-500/15 text-amber-700 dark:text-[#F59E0B] border-amber-500/30';
    default:
      return 'bg-emerald-500/10 text-emerald-700 dark:text-[#10B981] border-emerald-500/20';
  }
}

export default function DigibotPanel() {
  const {
    arenaMode,
    activeFilePath,
    activeFile,
    lastRun,
    telemetryEvents,
    selectedModel,
    byok,
    recordTelemetry,
    pushToast,
  } = useWorkspace();

  const [subTab, setSubTab] = useState<DigibotSubTab>('tutor');
  const [question, setQuestion] = useState<string>('');
  const [isAsking, setIsAsking] = useState<boolean>(false);
  const [turns, setTurns] = useState<DigibotTurn[]>([]);

  // Zero-GPU Weakness Video Studio state
  const [activeStoryboard, setActiveStoryboard] = useState<VideoStoryboardScene[]>([]);
  const [activeWeaknessTitle, setActiveWeaknessTitle] = useState<string>('Edge-Case Reasoning');
  const [sceneIndex, setSceneIndex] = useState<number>(0);
  const [sceneProgress, setSceneProgress] = useState<number>(0);
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [voiceEnabled, setVoiceEnabled] = useState<boolean>(false);
  const [isExporting, setIsExporting] = useState<boolean>(false);
  const [exportPercent, setExportPercent] = useState<number>(0);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const spokenSceneRef = useRef<number>(-1);

  const weaknessProfile = useMemo(
    () => buildWeaknessProfile(telemetryEvents, lastRun),
    [telemetryEvents, lastRun]
  );

  // Ensure Video Studio always has a live telemetry-backed storyboard ready to preview
  const effectiveStoryboard = useMemo(() => {
    if (activeStoryboard.length > 0) return activeStoryboard;
    const fallback = buildOfflineSocraticFallback(
      weaknessProfile,
      activeFilePath,
      activeFile?.content ?? '',
      lastRun
    );
    return fallback.videoStoryboard;
  }, [activeStoryboard, weaknessProfile, activeFilePath, activeFile, lastRun]);

  const effectiveWeaknessTitle =
    activeStoryboard.length > 0
      ? activeWeaknessTitle
      : weaknessProfile.topWeakness?.label ?? 'Boundary & Edge Cases';

  const stopSpeech = useCallback(() => {
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    spokenSceneRef.current = -1;
  }, []);

  useEffect(() => {
    return () => stopSpeech();
  }, [stopSpeech]);

  // Draw current Video Studio frame on canvas whenever scene or progress updates
  useEffect(() => {
    if (subTab !== 'video') return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const currentScene = effectiveStoryboard[sceneIndex] ?? effectiveStoryboard[0];
    if (!currentScene) return;

    renderVideoSceneFrame(
      ctx,
      currentScene,
      sceneIndex,
      effectiveStoryboard.length,
      sceneProgress,
      effectiveWeaknessTitle
    );
  }, [subTab, effectiveStoryboard, sceneIndex, sceneProgress, effectiveWeaknessTitle]);

  // Playback animation loop (Zero-GPU requestAnimationFrame)
  useEffect(() => {
    if (!isPlaying || subTab !== 'video') return;
    const currentScene = effectiveStoryboard[sceneIndex];
    if (!currentScene) {
      setIsPlaying(false);
      return;
    }

    if (
      voiceEnabled &&
      spokenSceneRef.current !== sceneIndex &&
      typeof window !== 'undefined' &&
      'speechSynthesis' in window
    ) {
      spokenSceneRef.current = sceneIndex;
      window.speechSynthesis.cancel();
      const utterance = new SpeechSynthesisUtterance(currentScene.narration);
      utterance.rate = 1.02;
      window.speechSynthesis.speak(utterance);
    }

    const durationMs = currentScene.durationSec * 1000;
    const startOffsetMs = sceneProgress * durationMs;
    const startedAt = performance.now() - startOffsetMs;
    let rafId = 0;

    const tick = (now: number) => {
      const elapsed = now - startedAt;
      const nextProgress = Math.min(1, elapsed / durationMs);
      setSceneProgress(nextProgress);

      if (nextProgress >= 1) {
        if (sceneIndex + 1 < effectiveStoryboard.length) {
          setSceneIndex((prev) => prev + 1);
          setSceneProgress(0);
        } else {
          setIsPlaying(false);
        }
        return;
      }
      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [isPlaying, subTab, sceneIndex, effectiveStoryboard, voiceEnabled]);

  const openStoryboardInStudio = useCallback(
    (scenes: VideoStoryboardScene[], weaknessLabel: string) => {
      stopSpeech();
      setActiveStoryboard(scenes);
      setActiveWeaknessTitle(weaknessLabel);
      setSceneIndex(0);
      setSceneProgress(0);
      setSubTab('video');
      setIsPlaying(true);
    },
    [stopSpeech]
  );

  const askDigibot = useCallback(
    async (rawPrompt: string) => {
      const trimmed = rawPrompt.trim();
      if (!trimmed || isAsking) return;

      setSubTab('tutor');
      setQuestion('');
      setIsAsking(true);

      const learnerTurn: DigibotTurn = {
        id: `usr_${Date.now().toString(36)}`,
        role: 'learner',
        prompt: trimmed,
        createdAt: new Date().toISOString(),
      };
      setTurns((prev) => [...prev, learnerTurn]);

      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
      };
      if (byok.enabled && byok.apiKey.trim()) {
        headers['X-OpenForge-BYOK-Key'] = byok.apiKey.trim();
        headers['X-OpenForge-BYOK-Provider'] = byok.provider;
        headers['X-OpenForge-BYOK-Model'] = byok.model.trim();
        if (byok.provider === 'custom' && byok.customBaseUrl.trim()) {
          headers['X-OpenForge-BYOK-BaseUrl'] = byok.customBaseUrl.trim();
        }
      }

      const weaknessSummary = weaknessProfile.topWeakness
        ? `Top weakness: ${weaknessProfile.topWeakness.label} (${weaknessProfile.topWeakness.count} hits). Pass rate: ${weaknessProfile.passRate}% across ${weaknessProfile.totalTestRuns} runs.`
        : `No recurring mistake tags yet. Pass rate: ${weaknessProfile.passRate}% across ${weaknessProfile.totalTestRuns} runs.`;

      let lastDigibotError = 'Digibot request failed.';
      try {
        let reasoningOverride: 'minimal' | 'none' | undefined;
        for (let healAttempt = 1; healAttempt <= 2; healAttempt += 1) {
          const response = await tracedFetch('/api/digibot-tutor', {
            surface: 'digibot',
            reasoningOverride,
            method: 'POST',
          headers,
          body: JSON.stringify({
            question: trimmed,
            arena: arenaMode,
            activeFilePath: activeFilePath ?? '',
            activeFileContent: activeFile?.content ?? '',
            failingTests: weaknessProfile.recentErrors,
            weaknessSummary,
            modelId: selectedModel,
          }),
        });

        const data = (await response.json()) as DigibotApiResponse;
        if (data.ok) {
          recordTelemetry({
            arena: arenaMode,
            eventType: 'ai_relay_call',
            filePath: activeFilePath ?? undefined,
            mistakeTags: [],
            payload: {
              provider: data.provider,
              model: data.model,
              keySource: data.keySource,
              latencyMs: data.latencyMs,
              repaired: data.repaired,
              ok: true,
            },
          });

          setActiveStoryboard(data.coaching.videoStoryboard);
          setActiveWeaknessTitle(data.coaching.targetWeakness);

          setTurns((prev) => [
            ...prev,
            {
              id: `bot_${Date.now().toString(36)}`,
              role: 'digibot',
              coaching: data.coaching,
              provider: data.provider,
              model: data.model,
              keySource: data.keySource,
              latencyMs: data.latencyMs,
              repaired: data.repaired,
              source: 'live_ai',
              createdAt: new Date().toISOString(),
            },
          ]);
          return;
        }
        lastDigibotError =
          'error' in data && typeof data.error === 'string'
            ? data.error
            : 'Digibot returned ok: false.';
        const heal = evaluateAndHeal({
          surface: 'digibot',
          errorText: lastDigibotError,
          attempt: healAttempt,
        });
        if (heal.action === 'retry_with_circuit_breaker' && healAttempt < 2) {
          reasoningOverride = heal.reasoningOverride;
          continue;
        }
        break;
        }
      } catch (err) {
        lastDigibotError = err instanceof Error ? err.message : 'Network error contacting Digibot.';
      } finally {
        setIsAsking(false);
      }

      saveDiagnosticBundle('digibot', classifyFailure(lastDigibotError), lastDigibotError);

      const fallback = buildOfflineSocraticFallback(
        weaknessProfile,
        activeFilePath,
        activeFile?.content ?? '',
        lastRun
      );
      setActiveStoryboard(fallback.videoStoryboard);
      setActiveWeaknessTitle(fallback.targetWeakness);

      setTurns((prev) => [
        ...prev,
        {
          id: `bot_${Date.now().toString(36)}`,
          role: 'digibot',
          coaching: fallback,
          source: 'offline_socratic',
          createdAt: new Date().toISOString(),
        },
      ]);
      pushToast('warn', 'Digibot used deterministic offline Socratic mode.');
    },
    [
      isAsking,
      byok,
      weaknessProfile,
      arenaMode,
      activeFilePath,
      activeFile,
      selectedModel,
      lastRun,
      recordTelemetry,
      pushToast,
    ]
  );

  const handleExportVideo = async () => {
    if (isExporting) return;
    stopSpeech();
    setIsPlaying(false);
    setIsExporting(true);
    setExportPercent(0);

    try {
      const blob = await exportStoryboardToWebM(
        effectiveStoryboard,
        effectiveWeaknessTitle,
        (pct) => setExportPercent(pct)
      );
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `openforge-weakness-brief-${Date.now().toString(36)}.webm`;
      link.click();
      URL.revokeObjectURL(url);
      pushToast('pass', 'Exported Zero-GPU Weakness Video (.webm).');
    } catch (err) {
      pushToast(
        'fail',
        err instanceof Error ? err.message : 'Unable to export WebM video.'
      );
    } finally {
      setIsExporting(false);
    }
  };

  const webmSupported = useMemo(() => Boolean(pickSupportedWebmMime()), []);

  return (
    <div className="flex flex-col h-full min-h-0">
      {/* Top Sub-Tab Header */}
      <div className="px-3 py-2 border-b border-slate-200 dark:border-[#1E293B] bg-slate-50/70 dark:bg-[#0B1120]/70 flex flex-wrap items-center justify-between gap-2 shrink-0">
        <div className="inline-flex items-center rounded-md border border-slate-200 dark:border-[#1E293B] bg-white dark:bg-[#111827] p-0.5 text-[11px]">
          <button
            type="button"
            onClick={() => {
              setIsPlaying(false);
              stopSpeech();
              setSubTab('tutor');
            }}
            className={`px-2 py-1 rounded font-medium inline-flex items-center gap-1 transition-colors ${
              subTab === 'tutor'
                ? 'bg-sky-500/15 text-sky-700 dark:text-[#0EA5E9]'
                : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
            }`}
          >
            <Bot className="h-3 w-3" />
            Socratic Tutor
          </button>
          <button
            type="button"
            onClick={() => {
              setIsPlaying(false);
              stopSpeech();
              setSubTab('weaknesses');
            }}
            className={`px-2 py-1 rounded font-medium inline-flex items-center gap-1 transition-colors ${
              subTab === 'weaknesses'
                ? 'bg-amber-500/15 text-amber-700 dark:text-[#F59E0B]'
                : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
            }`}
          >
            <Brain className="h-3 w-3" />
            Weakness Graph
          </button>
          <button
            type="button"
            onClick={() => setSubTab('video')}
            className={`px-2 py-1 rounded font-medium inline-flex items-center gap-1 transition-colors ${
              subTab === 'video'
                ? 'bg-emerald-500/15 text-emerald-700 dark:text-[#10B981]'
                : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
            }`}
          >
            <Film className="h-3 w-3" />
            Video Studio
          </button>
        </div>

        <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-sky-500/10 text-sky-600 dark:text-[#0EA5E9] border border-sky-500/20">
          Zero-Spoiler • $0 GPU
        </span>
      </div>

      {/* TAB 1: SOCRATIC TUTOR */}
      {subTab === 'tutor' && (
        <div className="flex-1 min-h-0 flex flex-col">
          <div className="flex-1 min-h-0 overflow-y-auto p-3 space-y-3">
            {turns.length === 0 ? (
              <div className="rounded-lg border border-dashed border-slate-300 dark:border-[#1E293B] bg-slate-50/50 dark:bg-[#0B1120]/50 p-4 space-y-3">
                <div className="flex items-center gap-2">
                  <div className="h-7 w-7 rounded-lg bg-sky-500/15 text-[#0EA5E9] flex items-center justify-center">
                    <Bot className="h-4 w-4" />
                  </div>
                  <div>
                    <h3 className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                      Digibot Socratic Tutor
                    </h3>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      Reads {activeFilePath || 'your workspace'}, live Pyodide failures, and your
                      Telemetry graph without spoiling solutions.
                    </p>
                  </div>
                </div>

                {weaknessProfile.topWeakness && (
                  <div className="rounded-md border border-amber-500/30 bg-amber-500/10 px-2.5 py-2 text-[11px] text-amber-800 dark:text-[#F59E0B] flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5">
                      <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                      Top Weakness: <strong>{weaknessProfile.topWeakness.label}</strong> (
                      {weaknessProfile.topWeakness.count}x)
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        void askDigibot(
                          `Coach me on my top telemetry weakness (${weaknessProfile.topWeakness?.label}) in ${activeFilePath || 'my code'} without giving away the answer.`
                        )
                      }
                      className="underline font-mono shrink-0"
                    >
                      Coach me
                    </button>
                  </div>
                )}

                <div className="space-y-1.5">
                  <div className="text-[10px] font-mono uppercase tracking-wider text-slate-400">
                    Quick Socratic Prompts
                  </div>
                  {QUICK_PROMPTS.map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      disabled={isAsking}
                      onClick={() => void askDigibot(preset)}
                      className="w-full text-left px-2.5 py-1.5 rounded-md border border-slate-200 dark:border-[#1E293B] bg-white dark:bg-[#111827] text-xs text-slate-700 dark:text-slate-300 hover:border-[#0EA5E9] hover:text-[#0EA5E9] transition-colors"
                    >
                      {preset}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              turns.map((turn) =>
                turn.role === 'learner' ? (
                  <div key={turn.id} className="flex justify-end">
                    <div className="max-w-[88%] rounded-lg bg-[#0EA5E9] text-white px-3 py-2 text-xs leading-relaxed shadow-sm">
                      {turn.prompt}
                    </div>
                  </div>
                ) : (
                  turn.coaching && (
                    <div
                      key={turn.id}
                      className="rounded-lg border border-slate-200 dark:border-[#1E293B] bg-white dark:bg-[#0B1120] p-3 space-y-2.5 text-xs"
                    >
                      <div className="flex items-center justify-between gap-2 text-[10px] font-mono text-slate-400">
                        <span className="inline-flex items-center gap-1 text-[#0EA5E9] font-semibold">
                          <Sparkles className="h-3 w-3" />
                          Digibot • {turn.coaching.targetWeakness}
                        </span>
                        <span>
                          {turn.source === 'live_ai'
                            ? `${turn.provider || 'AI'} (${turn.latencyMs ?? 0} ms)`
                            : 'Offline Socratic'}
                        </span>
                      </div>

                      <div className="space-y-1">
                        <div className="text-[10px] font-mono uppercase text-slate-400">
                          Diagnosis
                        </div>
                        <p className="text-slate-700 dark:text-slate-200 leading-relaxed">
                          {turn.coaching.diagnosis}
                        </p>
                      </div>

                      <div className="rounded-md border border-sky-500/30 bg-sky-500/10 p-2.5 space-y-1">
                        <div className="text-[10px] font-mono uppercase text-sky-700 dark:text-[#0EA5E9] inline-flex items-center gap-1">
                          <HelpCircle className="h-3 w-3" />
                          Socratic Question
                        </div>
                        <p className="font-medium text-slate-900 dark:text-slate-100 leading-relaxed">
                          {turn.coaching.socraticQuestion}
                        </p>
                      </div>

                      <div className="grid grid-cols-1 gap-2">
                        <div className="rounded-md border border-slate-200 dark:border-[#1E293B] bg-slate-50 dark:bg-[#111827] p-2 space-y-0.5">
                          <div className="text-[10px] font-mono uppercase text-amber-600 dark:text-[#F59E0B] inline-flex items-center gap-1">
                            <Lightbulb className="h-3 w-3" />
                            Micro-Concept
                          </div>
                          <p className="text-[11px] text-slate-700 dark:text-slate-300 leading-relaxed">
                            {turn.coaching.microConcept}
                          </p>
                        </div>

                        <div className="rounded-md border border-slate-200 dark:border-[#1E293B] bg-slate-50 dark:bg-[#111827] p-2 space-y-0.5">
                          <div className="text-[10px] font-mono uppercase text-emerald-600 dark:text-[#10B981] inline-flex items-center gap-1">
                            <FlaskConical className="h-3 w-3" />
                            Next Experiment
                          </div>
                          <p className="text-[11px] text-slate-700 dark:text-slate-300 leading-relaxed">
                            {turn.coaching.nextExperiment}
                          </p>
                        </div>
                      </div>

                      <div className="pt-0.5 flex items-center justify-end">
                        <button
                          type="button"
                          onClick={() =>
                            openStoryboardInStudio(
                              turn.coaching!.videoStoryboard,
                              turn.coaching!.targetWeakness
                            )
                          }
                          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[11px] font-mono bg-emerald-500/15 text-emerald-700 dark:text-[#10B981] border border-emerald-500/30 hover:bg-emerald-500/25 transition-colors"
                        >
                          <Film className="h-3 w-3" />
                          Play Weakness Video ({turn.coaching.videoStoryboard.length} scenes)
                        </button>
                      </div>
                    </div>
                  )
                )
              )
            )}

            {isAsking && (
              <div className="rounded-lg border border-sky-500/30 bg-sky-500/10 px-3 py-2.5 text-xs font-mono text-sky-700 dark:text-[#0EA5E9] flex items-center gap-2">
                <RefreshCw className="h-3.5 w-3.5 animate-spin shrink-0" />
                <span>Digibot is analyzing your code &amp; telemetry (anti-spoiler gate active)...</span>
              </div>
            )}
          </div>

          {/* Input Composer */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void askDigibot(question);
            }}
            className="p-2.5 border-t border-slate-200 dark:border-[#1E293B] bg-slate-50/70 dark:bg-[#0B1120] flex items-center gap-2 shrink-0"
          >
            <input
              type="text"
              value={question}
              disabled={isAsking}
              onChange={(e) => setQuestion(e.target.value)}
              placeholder="Ask why a test failed or how to verify an edge case..."
              className="flex-1 rounded-md border border-slate-200 dark:border-[#1E293B] bg-white dark:bg-[#111827] px-2.5 py-1.5 text-xs text-slate-800 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-[#0EA5E9]"
            />
            <button
              type="submit"
              disabled={isAsking || !question.trim()}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-md text-xs font-medium text-white bg-gradient-to-r from-[#0EA5E9] to-[#14B8A6] hover:brightness-110 transition disabled:opacity-40"
            >
              <Send className="h-3.5 w-3.5" />
              Ask
            </button>
          </form>
        </div>
      )}

      {/* TAB 2: COGNITIVE WEAKNESS GRAPH */}
      {subTab === 'weaknesses' && (
        <div className="flex-1 min-h-0 overflow-y-auto p-3.5 space-y-3">
          <div className="grid grid-cols-3 gap-2 font-mono text-center">
            <div className="rounded-lg border border-slate-200 dark:border-[#1E293B] bg-slate-50 dark:bg-[#0B1120] p-2">
              <div className="text-[10px] uppercase text-slate-400">Pass Rate</div>
              <div className="text-sm font-bold text-emerald-600 dark:text-[#10B981]">
                {weaknessProfile.passRate}%
              </div>
            </div>
            <div className="rounded-lg border border-slate-200 dark:border-[#1E293B] bg-slate-50 dark:bg-[#0B1120] p-2">
              <div className="text-[10px] uppercase text-slate-400">Test Runs</div>
              <div className="text-sm font-bold text-slate-800 dark:text-slate-100">
                {weaknessProfile.totalTestRuns}
              </div>
            </div>
            <div className="rounded-lg border border-slate-200 dark:border-[#1E293B] bg-slate-50 dark:bg-[#0B1120] p-2">
              <div className="text-[10px] uppercase text-slate-400">Events</div>
              <div className="text-sm font-bold text-sky-600 dark:text-[#0EA5E9]">
                {weaknessProfile.totalEvents}
              </div>
            </div>
          </div>

          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-mono uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Live Cognitive Weakness Graph
            </span>
            <button
              type="button"
              onClick={() =>
                void askDigibot(
                  weaknessProfile.topWeakness
                    ? `Generate a Socratic lesson and 3-scene video targeting my top weakness: ${weaknessProfile.topWeakness.label}.`
                    : 'Generate a Socratic review and 3-scene video for my current Python file.'
                )
              }
              className="inline-flex items-center gap-1 px-2 py-1 rounded text-[11px] font-mono bg-sky-500/15 text-sky-700 dark:text-[#0EA5E9] border border-sky-500/30 hover:bg-sky-500/25"
            >
              <Sparkles className="h-3 w-3" />
              Coach Top Weakness
            </button>
          </div>

          <div className="space-y-2">
            {weaknessProfile.metrics.map((metric) => (
              <div
                key={metric.tag}
                className="rounded-lg border border-slate-200 dark:border-[#1E293B] bg-white dark:bg-[#0B1120] p-2.5 space-y-1.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-slate-800 dark:text-slate-100">
                    {metric.label}
                  </span>
                  <div className="flex items-center gap-1.5 font-mono text-[10px]">
                    <span className="text-slate-400">{metric.count} hits</span>
                    <span
                      className={`px-1.5 py-0.5 rounded border uppercase ${severityBadgeClasses(
                        metric.severity
                      )}`}
                    >
                      {metric.masteryScore}%
                    </span>
                  </div>
                </div>
                <div className="h-1.5 rounded-full bg-slate-200 dark:bg-[#1E293B] overflow-hidden">
                  <div
                    className={`h-full rounded-full transition-all duration-300 ${
                      metric.severity === 'high'
                        ? 'bg-[#F43F5E]'
                        : metric.severity === 'medium'
                        ? 'bg-[#F59E0B]'
                        : 'bg-[#10B981]'
                    }`}
                    style={{ width: `${metric.masteryScore}%` }}
                  />
                </div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-snug">
                  {metric.description}
                </p>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* TAB 3: ZERO-GPU WEAKNESS VIDEO STUDIO */}
      {subTab === 'video' && (
        <div className="flex-1 min-h-0 overflow-y-auto p-3 space-y-3">
          <div className="rounded-lg border border-slate-200 dark:border-[#1E293B] bg-[#0B1120] overflow-hidden">
            <canvas
              ref={canvasRef}
              width={VIDEO_WIDTH}
              height={VIDEO_HEIGHT}
              className="w-full h-auto block aspect-video"
            />
          </div>

          {/* Playback & Export Controls */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={isExporting}
                onClick={() => {
                  if (isPlaying) {
                    setIsPlaying(false);
                    stopSpeech();
                  } else {
                    if (
                      sceneIndex >= effectiveStoryboard.length - 1 &&
                      sceneProgress >= 1
                    ) {
                      setSceneIndex(0);
                      setSceneProgress(0);
                    }
                    setIsPlaying(true);
                  }
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium text-white bg-gradient-to-r from-[#0EA5E9] to-[#14B8A6] hover:brightness-110 transition disabled:opacity-40"
              >
                {isPlaying ? (
                  <>
                    <Pause className="h-3.5 w-3.5" />
                    Pause
                  </>
                ) : (
                  <>
                    <Play className="h-3.5 w-3.5 fill-current" />
                    Play Brief
                  </>
                )}
              </button>

              <button
                type="button"
                disabled={isExporting}
                onClick={() => {
                  stopSpeech();
                  setSceneIndex(0);
                  setSceneProgress(0);
                  setIsPlaying(true);
                }}
                title="Restart video"
                className="p-1.5 rounded-md border border-slate-200 dark:border-[#1E293B] text-slate-600 dark:text-slate-300 hover:border-[#0EA5E9] hover:text-[#0EA5E9] disabled:opacity-40"
              >
                <RotateCcw className="h-3.5 w-3.5" />
              </button>

              <button
                type="button"
                onClick={() => {
                  if (voiceEnabled) stopSpeech();
                  setVoiceEnabled((v) => !v);
                }}
                title="Toggle browser speech narration (0 cost)"
                className={`inline-flex items-center gap-1 px-2 py-1.5 rounded-md text-[11px] font-mono border transition-colors ${
                  voiceEnabled
                    ? 'border-sky-500/40 bg-sky-500/10 text-sky-700 dark:text-[#0EA5E9]'
                    : 'border-slate-200 dark:border-[#1E293B] text-slate-500 dark:text-slate-400'
                }`}
              >
                {voiceEnabled ? (
                  <Volume2 className="h-3.5 w-3.5" />
                ) : (
                  <VolumeX className="h-3.5 w-3.5" />
                )}
                Voice
              </button>
            </div>

            <button
              type="button"
              disabled={!webmSupported || isExporting}
              onClick={() => void handleExportVideo()}
              title={
                webmSupported
                  ? 'Render and download a .webm video locally in your browser ($0 GPU)'
                  : 'WebM export is not supported in this browser'
              }
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-mono border border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-[#10B981] hover:bg-emerald-500/20 disabled:opacity-40"
            >
              {isExporting ? (
                <>
                  <RefreshCw className="h-3.5 w-3.5 animate-spin" />
                  Rendering {exportPercent}%
                </>
              ) : (
                <>
                  <Download className="h-3.5 w-3.5" />
                  Export .webm
                </>
              )}
            </button>
          </div>

          {/* Scene Selector List */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-[10px] font-mono uppercase tracking-wider text-slate-400">
              <span>Storyboard Scenes ({effectiveStoryboard.length})</span>
              <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-[#10B981]">
                <CheckCircle2 className="h-3 w-3" />
                100% Client-Side Canvas
              </span>
            </div>
            {effectiveStoryboard.map((scene, idx) => (
              <button
                key={`${scene.title}-${idx}`}
                type="button"
                disabled={isExporting}
                onClick={() => {
                  stopSpeech();
                  setSceneIndex(idx);
                  setSceneProgress(0);
                  setIsPlaying(false);
                }}
                className={`w-full text-left px-2.5 py-2 rounded-md border text-xs transition-colors ${
                  idx === sceneIndex
                    ? 'border-[#0EA5E9] bg-sky-500/10 text-slate-900 dark:text-slate-100'
                    : 'border-slate-200 dark:border-[#1E293B] bg-white dark:bg-[#0B1120] text-slate-600 dark:text-slate-300 hover:border-slate-400'
                }`}
              >
                <div className="flex items-center justify-between gap-2 font-mono text-[11px]">
                  <span className="font-semibold truncate">
                    {idx + 1}. {scene.title}
                  </span>
                  <span className="text-slate-400 shrink-0">{scene.durationSec}s</span>
                </div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
                  {scene.narration}
                </p>
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}