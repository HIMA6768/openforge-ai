import { useEffect, useState } from 'react';
import {
  Award,
  Bug,
  CheckCircle2,
  Compass,
  Cpu,
  Expand,
  Lock,
  Pause,
  Play,
  ShieldCheck,
  X,
} from 'lucide-react';

interface PreviewStage {
  id: string;
  tag: string;
  title: string;
  subtitle: string;
  accent: string;
  pillActive: string;
}

const PREVIEW_STAGES: PreviewStage[] = [
  {
    id: 'architect',
    tag: '01 • Syllabus',
    title: 'Open-Ended Mastery Architect',
    subtitle: 'Type any weak CS or AI topic — get a guardrailed 8-node progressive roadmap.',
    accent: 'text-[#D94E2A] dark:text-[#EA580C]',
    pillActive:
      'bg-[#D94E2A]/15 text-[#B83B1D] dark:text-[#FB923C] border-[#D94E2A]/40',
  },
  {
    id: 'trap',
    tag: '02 • Assay',
    title: 'Pyodide Hallucination Trap',
    subtitle: 'Train tests pass on happy paths while hidden edge-case tests expose silent LLM bugs.',
    accent: 'text-[#D97706] dark:text-[#F59E0B]',
    pillActive:
      'bg-amber-500/15 text-amber-800 dark:text-[#F59E0B] border-amber-500/40',
  },
  {
    id: 'monitor',
    tag: '03 • Self-Heal',
    title: 'Autonomous Monitor & Rulebook',
    subtitle: 'Detects broken stubs or imports in-browser at 0 tokens and learns rules for future labs.',
    accent: 'text-[#0D9488] dark:text-[#14B8A6]',
    pillActive:
      'bg-teal-500/15 text-teal-800 dark:text-[#14B8A6] border-teal-500/40',
  },
  {
    id: 'proof',
    tag: '04 • Verdict',
    title: 'HMAC-SHA256 Integrity Receipt',
    subtitle: 'Seals your workspace hash, hidden-test score, and attempts into tamper-proof proof.',
    accent: 'text-emerald-700 dark:text-[#10B981]',
    pillActive:
      'bg-emerald-500/15 text-emerald-800 dark:text-[#10B981] border-emerald-500/40',
  },
];

interface PlatformPreviewOverlayProps {
  mode?: 'inline' | 'modal';
  onExpand?: () => void;
  onClose?: () => void;
}

export default function PlatformPreviewOverlay({
  mode = 'inline',
  onExpand,
  onClose,
}: PlatformPreviewOverlayProps) {
  const [stageIdx, setStageIdx] = useState<number>(0);
  const [playing, setPlaying] = useState<boolean>(true);
  const [progress, setProgress] = useState<number>(0);

  useEffect(() => {
    if (!playing) return;
    const tick = window.setInterval(() => {
      setProgress((prev) => {
        if (prev >= 100) {
          setStageIdx((s) => (s + 1) % PREVIEW_STAGES.length);
          return 0;
        }
        return prev + 4;
      });
    }, 140);
    return () => window.clearInterval(tick);
  }, [playing]);

  const stage = PREVIEW_STAGES[stageIdx];

  const selectStage = (idx: number) => {
    setStageIdx(idx);
    setProgress(0);
  };

  const card = (
    <div className="rounded-2xl border border-amber-900/15 dark:border-[#1E293B] bg-white/95 dark:bg-[#0F172A]/95 shadow-2xl shadow-orange-950/10 dark:shadow-black/50 overflow-hidden backdrop-blur-md">
      {/* Mock Window Chrome */}
      <div className="px-4 py-2.5 border-b border-amber-900/10 dark:border-[#1E293B] bg-[#F5EFE2] dark:bg-[#0B1120] flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <span className="h-2.5 w-2.5 rounded-full bg-[#D94E2A]" />
          <span className="h-2.5 w-2.5 rounded-full bg-[#F59E0B]" />
          <span className="h-2.5 w-2.5 rounded-full bg-[#14B8A6]" />
          <span className="ml-1 text-[11px] font-mono text-slate-600 dark:text-slate-300 truncate">
            nikash-tarka • live engine preview
          </span>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => setPlaying((p) => !p)}
            title={playing ? 'Pause preview' : 'Play preview'}
            className="p-1 rounded border border-amber-900/15 dark:border-[#1E293B] bg-white dark:bg-[#111827] text-slate-600 dark:text-slate-300 hover:border-[#D94E2A] hover:text-[#D94E2A]"
          >
            {playing ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
          </button>

          {mode === 'inline' && onExpand && (
            <button
              type="button"
              onClick={onExpand}
              title="Expand animated overview"
              className="p-1 rounded border border-amber-900/15 dark:border-[#1E293B] bg-white dark:bg-[#111827] text-slate-600 dark:text-slate-300 hover:border-[#0D9488] hover:text-[#0D9488]"
            >
              <Expand className="h-3.5 w-3.5" />
            </button>
          )}

          {mode === 'modal' && onClose && (
            <button
              type="button"
              onClick={onClose}
              aria-label="Close preview"
              className="p-1 rounded border border-amber-900/15 dark:border-[#1E293B] bg-white dark:bg-[#111827] text-slate-600 dark:text-slate-300 hover:border-rose-500 hover:text-rose-500"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Auto-cycle progress bar */}
      <div className="h-1 bg-amber-900/10 dark:bg-[#1E293B]">
        <div
          className="h-full bg-gradient-to-r from-[#D94E2A] via-[#F59E0B] to-[#14B8A6] transition-all duration-150"
          style={{ width: `${progress}%` }}
        />
      </div>

      {/* Stage Selector Pills */}
      <div className="px-4 pt-3 flex flex-wrap gap-1.5">
        {PREVIEW_STAGES.map((item, idx) => (
          <button
            key={item.id}
            type="button"
            onClick={() => selectStage(idx)}
            className={`px-2.5 py-1 rounded-full text-[10px] font-mono border transition-colors ${
              idx === stageIdx
                ? item.pillActive
                : 'border-amber-900/10 dark:border-[#1E293B] text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
            }`}
          >
            {item.tag}
          </button>
        ))}
      </div>

      {/* Animated Stage Viewport */}
      <div className="p-4 space-y-3">
        <div>
          <h3 className={`text-sm font-bold ${stage.accent}`}>{stage.title}</h3>
          <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5 leading-relaxed">
            {stage.subtitle}
          </p>
        </div>

        <div className="rounded-xl border border-amber-900/10 dark:border-[#1E293B] bg-[#FAF6EE] dark:bg-[#0B1120] p-3.5 font-mono text-[11px] min-h-[164px] flex flex-col justify-between transition-all">
          {stageIdx === 0 && (
            <div className="space-y-2.5">
              <div className="flex items-center gap-2 text-slate-700 dark:text-slate-200">
                <Compass className="h-4 w-4 text-[#D94E2A] shrink-0" />
                <span className="truncate">
                  Prompt: &quot;K-Means clustering edge cases &amp; centroid drift&quot;
                </span>
              </div>
              <div className="space-y-1.5">
                {[
                  ['#1', 'Euclidean Distance & Tie-Breaking', 'FOUNDATIONS', 'Ready'],
                  ['#2', 'Empty Cluster Re-Seeding Invariant', 'INTERMEDIATE', 'Ready'],
                  ['#3', 'Zero-Variance & Identical Points', 'HARD', 'Queued'],
                ].map(([num, name, diff, status]) => (
                  <div
                    key={num}
                    className="flex items-center justify-between gap-2 rounded-lg border border-amber-900/10 dark:border-[#1E293B] bg-white dark:bg-[#111827] px-2.5 py-1.5"
                  >
                    <span className="truncate text-slate-800 dark:text-slate-100">
                      <span className="text-[#D94E2A] mr-1.5">{num}</span>
                      {name}
                    </span>
                    <span className="text-[9px] px-1.5 py-0.5 rounded bg-teal-500/10 text-teal-700 dark:text-[#14B8A6] shrink-0">
                      {diff} • {status}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {stageIdx === 1 && (
            <div className="space-y-2.5">
              <div className="flex items-center justify-between text-[10px]">
                <span className="inline-flex items-center gap-1.5 text-amber-700 dark:text-[#F59E0B] font-semibold">
                  <Bug className="h-3.5 w-3.5" />
                  src/utils/helpers.py • Silent Semantic Bug
                </span>
                <span className="text-slate-400">Pyodide WASM • $0</span>
              </div>
              <pre className="rounded-lg bg-slate-900 text-slate-100 p-2.5 text-[10.5px] overflow-x-auto leading-relaxed">
{`# Buggy AI helper uses Manhattan (L1) instead of Euclidean (L2)
def distance(a, b):
    return sum(abs(x - y) for x, y in zip(a, b))`}
              </pre>
              <div className="grid grid-cols-2 gap-2 text-[10px]">
                <div className="rounded-md bg-emerald-500/15 border border-emerald-500/30 px-2.5 py-1.5 text-emerald-800 dark:text-[#10B981]">
                  ✓ tests/test_train.py (3/3 PASS)
                </div>
                <div className="rounded-md bg-rose-500/15 border border-rose-500/30 px-2.5 py-1.5 text-rose-800 dark:text-[#F43F5E]">
                  ✗ tests/test_hidden.py (1/3 FAIL)
                </div>
              </div>
            </div>
          )}

          {stageIdx === 2 && (
            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-1.5 text-teal-700 dark:text-[#14B8A6] font-semibold">
                  <Cpu className="h-3.5 w-3.5" />
                  3-Layer Autonomous Monitor Active
                </span>
                <span className="px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-700 dark:text-[#10B981] text-[9px]">
                  0-Token Local Heal
                </span>
              </div>
              <div className="space-y-1.5 text-[10.5px] text-slate-700 dark:text-slate-200">
                <div className="flex items-center gap-1.5">
                  <CheckCircle2 className="h-3.5 w-3.5 text-[#14B8A6] shrink-0" />
                  <span>Layer 1 normalized bare imports to src.pipeline</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <CheckCircle2 className="h-3.5 w-3.5 text-[#14B8A6] shrink-0" />
                  <span>Layer 2 verified Pre-Flight Gate invariant in Pyodide</span>
                </div>
                <div className="rounded-md border border-teal-500/30 bg-teal-500/10 px-2.5 py-1.5 text-[10px] text-teal-900 dark:text-teal-200">
                  Saved Rule #4: Always assert exact float centroids in hidden tests.
                </div>
              </div>
            </div>
          )}

          {stageIdx === 3 && (
            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-1.5 text-emerald-700 dark:text-[#10B981] font-semibold">
                  <Lock className="h-3.5 w-3.5" />
                  Cryptographic Proof Sealed
                </span>
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-500/15 border border-emerald-500/30 text-emerald-700 dark:text-[#10B981] font-bold">
                  <Award className="h-3 w-3" />
                  Grade S • 100/100
                </span>
              </div>
              <div className="rounded-lg border border-amber-900/10 dark:border-[#1E293B] bg-white dark:bg-[#111827] p-2.5 space-y-1 text-[10px] text-slate-600 dark:text-slate-300">
                <div>receipt_id: nk_rcpt_9f41c8a2e0</div>
                <div>workspace_sha256: 7b3e9a...d412c0</div>
                <div className="inline-flex items-center gap-1 text-emerald-700 dark:text-[#10B981]">
                  <ShieldCheck className="h-3 w-3" />
                  HMAC-SHA256 Verified • Exportable JSON
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );

  if (mode === 'modal') {
    return (
      <div className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-sm flex items-center justify-center p-4">
        <div className="w-full max-w-2xl">{card}</div>
      </div>
    );
  }

  return card;
}