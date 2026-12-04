import { useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Clock,
  Compass,
  Cpu,
  Lock,
  Swords,
  Terminal,
  X,
} from 'lucide-react';
import { AlpanaBorderStrip } from '@/components/AlpanaMotif';

export const FIRST_VISIT_GUIDE_KEY = 'nikash_guide_seen_v1';

interface GuideStep {
  title: string;
  bengaliTag: string;
  summary: string;
  bullets: string[];
  icon: typeof Swords;
  accent: string;
}

const GUIDE_STEPS: GuideStep[] = [
  {
    title: '1. Choose Your Engineering Arena',
    bengaliTag: 'অ্যারিনা নির্বাচন',
    summary:
      'Nikash Tarka trains three distinct real-world muscles — not just memorizing syntax.',
    bullets: [
      'Arena 1 (Bare-Metal Python): Implement algorithms from scratch with zero starter logic.',
      'Arena 2 (Hallucination Lab): Hunt silent semantic bugs where public tests pass but hidden edge cases fail.',
      'Arena 3 (Guardrails Lab): Engineer PII redactors, prompt-injection firewalls, and schema shields.',
    ],
    icon: Swords,
    accent: 'text-[#D94E2A] dark:text-[#EA580C]',
  },
  {
    title: '2. Generate Any Custom Mastery Syllabus',
    bengaliTag: 'সিলেবাস নির্মাণ',
    summary:
      'Describe any CS, ML, or security weakness in plain language inside the Open-Ended Mastery Architect.',
    bullets: [
      'The dual-layer scope guardrail keeps every syllabus runnable in pure Python 3.12.',
      'Click any node to synthesize a fresh Pre-Flight verified lab, or hit +Extend Series for deeper chapters.',
      'Want zero API calls? Click Offline anytime for pre-verified local missions.',
    ],
    icon: Compass,
    accent: 'text-[#D97706] dark:text-[#F59E0B]',
  },
  {
    title: '3. Execute Locally at $0 in Browser WebAssembly',
    bengaliTag: 'ব্রাউজারে পাইথন',
    summary:
      'All Python code and unit tests run directly inside your browser using Pyodide WebAssembly.',
    bullets: [
      'Zero server lag, zero cloud bills, and complete multi-folder file tree support.',
      '5.0-second Kill Switch automatically terminates infinite loops and respawns a clean sandbox.',
      'Flight Recorder snapshots every edit and test run so you can rewind your workspace anytime.',
    ],
    icon: Terminal,
    accent: 'text-[#0D9488] dark:text-[#14B8A6]',
  },
  {
    title: '4. Debug with Digibot & the Autonomous Monitor',
    bengaliTag: 'সক্রেটিক টিউটর ও মনিটর',
    summary:
      'Get unstuck without losing the learning — while the platform keeps generated labs healthy automatically.',
    bullets: [
      'Digibot Tutor gives Socratic hints grounded in your actual failing test tracebacks — never spoiler dumps.',
      'The 3-Layer Autonomous Monitor self-heals mechanical lab errors and records learned rules in the Monitor drawer.',
    ],
    icon: Cpu,
    accent: 'text-sky-600 dark:text-[#0EA5E9]',
  },
  {
    title: '5. Seal Signed Receipts & Respect the Token Governor',
    bengaliTag: 'প্রমাণপত্র ও টোকেন সুরক্ষা',
    summary:
      'Turn passing runs into verifiable engineering credentials while keeping free AI access fair for everyone.',
    bullets: [
      'Click Seal Signed Receipt after scoring to mint an HMAC-SHA256 cryptographic proof of your work.',
      'The Trust Pool Governor enforces a brief 10s cooldown between AI generations to prevent rate-limit exhaustion.',
      'Have your own free Groq or OpenRouter key? Enable session-only BYOK for zero pool limits.',
    ],
    icon: Lock,
    accent: 'text-emerald-700 dark:text-[#10B981]',
  },
];

interface FirstVisitGuideProps {
  open: boolean;
  onClose: () => void;
  onLaunchWorkbench?: () => void;
}

export default function FirstVisitGuide({
  open,
  onClose,
  onLaunchWorkbench,
}: FirstVisitGuideProps) {
  const [stepIndex, setStepIndex] = useState<number>(0);

  if (!open) return null;

  const step = GUIDE_STEPS[stepIndex];
  const Icon = step.icon;
  const isFirst = stepIndex === 0;
  const isLast = stepIndex === GUIDE_STEPS.length - 1;

  const finishGuide = (launchAfter: boolean) => {
    try {
      window.localStorage.setItem(FIRST_VISIT_GUIDE_KEY, '1');
    } catch {
      // Ignore storage errors
    }
    setStepIndex(0);
    onClose();
    if (launchAfter && onLaunchWorkbench) {
      onLaunchWorkbench();
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="w-full max-w-xl rounded-2xl border border-amber-900/20 dark:border-[#1E293B] bg-[#FAF6EE] dark:bg-[#0F172A] shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="px-5 pt-4 pb-3 bg-white/80 dark:bg-[#0B1120] border-b border-amber-900/10 dark:border-[#1E293B] flex items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span className="font-['Noto_Sans_Bengali',sans-serif] text-xs font-semibold text-[#D94E2A] dark:text-[#FB923C]">
                নিকষ তর্ক নির্দেশিকা
              </span>
              <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-800 dark:text-[#F59E0B]">
                Step {stepIndex + 1} / {GUIDE_STEPS.length}
              </span>
            </div>
            <h2 className="text-base font-bold text-slate-900 dark:text-slate-100 mt-0.5">
              Quick-Start Student Guideline
            </h2>
          </div>

          <button
            type="button"
            onClick={() => finishGuide(false)}
            aria-label="Close guide"
            className="p-1.5 rounded-lg border border-amber-900/15 dark:border-[#1E293B] text-slate-500 hover:text-[#D94E2A] hover:border-[#D94E2A]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <AlpanaBorderStrip className="w-full h-3.5 text-[#D94E2A]/35 dark:text-[#F59E0B]/30 bg-white/40 dark:bg-[#0B1120]" />

        {/* Step Body */}
        <div className="p-5 space-y-4">
          <div className="flex items-start gap-3">
            <div className="p-2.5 rounded-xl bg-white dark:bg-[#111827] border border-amber-900/10 dark:border-[#1E293B] shrink-0">
              <Icon className={`h-5 w-5 ${step.accent}`} />
            </div>
            <div className="space-y-1">
              <div className="text-[11px] font-['Noto_Sans_Bengali',sans-serif] text-slate-500 dark:text-slate-400">
                {step.bengaliTag}
              </div>
              <h3 className={`text-sm font-bold ${step.accent}`}>{step.title}</h3>
              <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
                {step.summary}
              </p>
            </div>
          </div>

          <ul className="space-y-2 rounded-xl border border-amber-900/10 dark:border-[#1E293B] bg-white/90 dark:bg-[#0B1120] p-3.5 text-xs text-slate-700 dark:text-slate-200">
            {step.bullets.map((line) => (
              <li key={line} className="flex items-start gap-2 leading-relaxed">
                <span className="mt-1.5 h-1.5 w-1.5 rounded-full bg-[#D94E2A] dark:bg-[#F59E0B] shrink-0" />
                <span>{line}</span>
              </li>
            ))}
          </ul>

          {/* Step Dots */}
          <div className="flex items-center justify-center gap-1.5">
            {GUIDE_STEPS.map((s, idx) => (
              <button
                key={s.title}
                type="button"
                aria-label={`Go to step ${idx + 1}`}
                onClick={() => setStepIndex(idx)}
                className={`h-2 rounded-full transition-all ${
                  idx === stepIndex
                    ? 'w-6 bg-[#D94E2A] dark:bg-[#F59E0B]'
                    : 'w-2 bg-amber-900/20 dark:bg-slate-700 hover:bg-amber-900/40'
                }`}
              />
            ))}
          </div>
        </div>

        {/* Footer Controls */}
        <div className="px-5 py-3.5 bg-white/80 dark:bg-[#0B1120] border-t border-amber-900/10 dark:border-[#1E293B] flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => finishGuide(false)}
            className="text-xs font-mono text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200"
          >
            Skip for now
          </button>

          <div className="flex items-center gap-2">
            {!isFirst && (
              <button
                type="button"
                onClick={() => setStepIndex((i) => Math.max(0, i - 1))}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-medium border border-amber-900/15 dark:border-[#1E293B] text-slate-700 dark:text-slate-200 hover:border-[#D94E2A]"
              >
                <ChevronLeft className="h-3.5 w-3.5" />
                Back
              </button>
            )}

            {!isLast ? (
              <button
                type="button"
                onClick={() => setStepIndex((i) => Math.min(GUIDE_STEPS.length - 1, i + 1))}
                className="inline-flex items-center gap-1 px-4 py-1.5 rounded-lg text-xs font-semibold text-white bg-gradient-to-r from-[#D94E2A] to-[#EA580C] hover:brightness-110 transition shadow-sm"
              >
                Next
                <ChevronRight className="h-3.5 w-3.5" />
              </button>
            ) : (
              <button
                type="button"
                onClick={() => finishGuide(true)}
                className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg text-xs font-semibold text-white bg-gradient-to-r from-[#0D9488] to-[#14B8A6] hover:brightness-110 transition shadow-sm"
              >
                <Clock className="h-3.5 w-3.5" />
                Start Coding
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}