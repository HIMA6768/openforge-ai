import { useState } from 'react';
import {
  ArrowRight,
  BookOpen,
  Bug,
  Clock,
  Cpu,
  Lock,
  Moon,
  Play,
  Shield,
  Sparkles,
  Sun,
  Swords,
  Terminal,
  Zap,
} from 'lucide-react';
import { AlpanaBorderStrip, AlpanaMandala } from '@/components/AlpanaMotif';
import PlatformPreviewOverlay from '@/components/PlatformPreviewOverlay';
import { useWorkspace } from '@/context/WorkspaceContext';
import type { ArenaMode } from '@/types/arena';

interface LandingPageProps {
  onEnterWorkbench: (initialArena?: ArenaMode) => void;
  onOpenGuide: () => void;
}

const ARENA_CARDS: Array<{
  mode: ArenaMode;
  badge: string;
  bengali: string;
  title: string;
  description: string;
  highlights: string[];
  icon: typeof Swords;
  border: string;
  badgeBg: string;
  cta: string;
}> = [
  {
    mode: 'arena_1_bare_metal',
    badge: 'ARENA 1',
    bengali: 'মৌলিক কোডিং',
    title: 'Bare-Metal Python',
    description:
      'Build algorithms, data structures, and pure-Python engines from clean NotImplementedError stubs with zero boilerplate crutches.',
    highlights: ['0-pass stub verification', 'Public + hidden edge-case suites', 'Dynamic syllabus variants'],
    icon: Swords,
    border: 'hover:border-[#D94E2A]/60',
    badgeBg: 'bg-[#D94E2A]/15 text-[#B83B1D] dark:text-[#FB923C]',
    cta: 'Enter Bare-Metal Arena',
  },
  {
    mode: 'arena_2_hallucination_lab',
    badge: 'ARENA 2',
    bengali: 'ভ্রান্তি নির্ণয়',
    title: 'Hallucination Lab',
    description:
      'Audit realistic multi-folder Python packages where AI-generated code passes every public test but hides a silent edge-case bug.',
    highlights: ['Train PASS / Hidden FAIL trap', 'Multi-file package debugging', 'Real-world semantic faults'],
    icon: Bug,
    border: 'hover:border-[#D97706]/60',
    badgeBg: 'bg-amber-500/15 text-amber-800 dark:text-[#F59E0B]',
    cta: 'Hunt Silent Bugs',
  },
  {
    mode: 'arena_3_guardrails',
    badge: 'ARENA 3',
    bengali: 'সুরক্ষা প্রাচীর',
    title: 'Guardrails Engineering',
    description:
      'Engineer deterministic PII redactors, prompt-injection firewalls, and strict schema shields scored on benign pass vs. attack block rate.',
    highlights: ['Adversarial security audits', 'False-positive balance scoring', 'Pure-Python 3.12 stdlib'],
    icon: Shield,
    border: 'hover:border-[#0D9488]/60',
    badgeBg: 'bg-teal-500/15 text-teal-800 dark:text-[#14B8A6]',
    cta: 'Build AI Guardrails',
  },
];

const CAPABILITIES = [
  {
    icon: Terminal,
    title: '$0 In-Browser Pyodide WASM',
    body: 'Full Python 3.12 execution inside your browser with a 5.0s infinite-loop Kill Switch and Flight Recorder snapshots.',
    color: 'text-[#D94E2A] dark:text-[#FB923C]',
  },
  {
    icon: Cpu,
    title: '3-Layer Autonomous Monitor',
    body: 'Auto-heals mechanical syntax/import glitches at 0 tokens and learns adaptive prompt rules so errors stop recurring.',
    color: 'text-[#0D9488] dark:text-[#14B8A6]',
  },
  {
    icon: Lock,
    title: 'HMAC-SHA256 Signed Proof',
    body: 'Every scored mission can be sealed into a tamper-proof cryptographic receipt with your workspace SHA-256 hash.',
    color: 'text-[#D97706] dark:text-[#F59E0B]',
  },
  {
    icon: Clock,
    title: 'Fair Trust Pool & BYOK Freedom',
    body: 'Built-in token governor protects free access for students — or plug in your own Groq/OpenRouter key in memory.',
    color: 'text-sky-600 dark:text-[#0EA5E9]',
  },
];

export default function LandingPage({
  onEnterWorkbench,
  onOpenGuide,
}: LandingPageProps) {
  const { darkMode, toggleDarkMode } = useWorkspace();
  const [expandedPreview, setExpandedPreview] = useState<boolean>(false);

  return (
    <div className="min-h-screen bg-[#FAF6EE] dark:bg-[#0B1120] text-slate-900 dark:text-slate-100 relative overflow-x-hidden selection:bg-[#D94E2A]/20">
      {/* Subtle Bengal Terracotta & Marigold Ambient Glows */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 overflow-hidden"
      >
        <div className="absolute -top-32 -left-24 w-[440px] h-[440px] rounded-full bg-[#D94E2A]/12 dark:bg-[#EA580C]/15 blur-3xl" />
        <div className="absolute top-28 right-0 w-[420px] h-[420px] rounded-full bg-[#F59E0B]/12 dark:bg-[#F59E0B]/10 blur-3xl" />
        <div className="absolute bottom-0 left-1/3 w-[380px] h-[380px] rounded-full bg-[#0D9488]/10 dark:bg-[#14B8A6]/10 blur-3xl" />
      </div>

      {/* Top Navigation */}
      <header className="relative z-20 border-b border-amber-900/10 dark:border-[#1E293B] bg-[#FAF6EE]/85 dark:bg-[#0B1120]/85 backdrop-blur-md sticky top-0">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="h-9 w-9 rounded-xl bg-gradient-to-br from-[#D94E2A] via-[#EA580C] to-[#F59E0B] text-white flex items-center justify-center shadow-md shadow-orange-600/20 shrink-0 font-['Noto_Sans_Bengali',sans-serif] font-bold text-base">
              ন
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className="font-bold text-base tracking-tight text-slate-900 dark:text-white truncate">
                  Nikash Tarka
                </span>
                <span className="font-['Noto_Sans_Bengali',sans-serif] text-xs font-semibold px-2 py-0.5 rounded-full bg-[#D94E2A]/12 text-[#B83B1D] dark:text-[#FB923C] border border-[#D94E2A]/25">
                  নিকাশ তর্ক
                </span>
              </div>
              <div className="text-[10px] font-mono text-slate-500 dark:text-slate-400 hidden sm:block">
                Assay Code • Debug Hallucinations • Prove Engineering Rigor
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onOpenGuide}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border border-amber-900/15 dark:border-[#1E293B] bg-white/80 dark:bg-[#111827] text-slate-700 dark:text-slate-200 hover:border-[#D94E2A] hover:text-[#D94E2A] transition-colors"
            >
              <BookOpen className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Student Guide</span>
            </button>

            <button
              type="button"
              onClick={toggleDarkMode}
              aria-label="Toggle light or dark theme"
              className="p-2 rounded-lg border border-amber-900/15 dark:border-[#1E293B] bg-white/80 dark:bg-[#111827] text-slate-600 dark:text-slate-300 hover:border-[#F59E0B] hover:text-[#F59E0B] transition-colors"
            >
              {darkMode ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>

            <button
              type="button"
              onClick={() => onEnterWorkbench('arena_1_bare_metal')}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-semibold text-white bg-gradient-to-r from-[#D94E2A] to-[#EA580C] hover:brightness-110 transition shadow-md shadow-orange-600/20"
            >
              Launch Studio
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </header>

      {/* Hero Section */}
      <main className="relative z-10 max-w-6xl mx-auto px-4 sm:px-6 pt-10 pb-16 space-y-14">
        <section className="relative grid lg:grid-cols-12 gap-8 items-center">
          {/* Subtle Alpana Watermark behind Hero */}
          <AlpanaMandala className="pointer-events-none absolute -top-12 -left-16 w-72 h-72 text-[#D94E2A]/12 dark:text-[#F59E0B]/10" />

          <div className="lg:col-span-6 space-y-5 relative">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full border border-[#D94E2A]/30 bg-white/80 dark:bg-[#111827]/90 text-xs font-mono text-[#B83B1D] dark:text-[#FB923C]">
              <Sparkles className="h-3.5 w-3.5" />
              <span>Crafted in Bengal • $0 Browser-Native Engineering Lab</span>
            </div>

            <h1 className="text-3xl sm:text-5xl font-extrabold tracking-tight leading-[1.12] text-slate-900 dark:text-white">
              Don&apos;t just prompt code.{' '}
              <span className="bg-gradient-to-r from-[#D94E2A] via-[#D97706] to-[#0D9488] bg-clip-text text-transparent">
                Assay it, debug it, and settle the debate.
              </span>
            </h1>

            <p className="text-sm sm:text-base text-slate-600 dark:text-slate-300 leading-relaxed max-w-xl">
              <strong className="text-slate-900 dark:text-white">Nikash Tarka</strong>{' '}
              <span className="font-['Noto_Sans_Bengali',sans-serif] text-[#B83B1D] dark:text-[#FB923C]">
                (নিকাশ তর্ক)
              </span>{' '}
              turns any CS or AI topic into a live, Pyodide-verified coding arena — training
              students to write bare-metal Python, expose silent LLM hallucinations, and build
              deterministic AI guardrails.
            </p>

            <div className="flex flex-wrap items-center gap-3 pt-1">
              <button
                type="button"
                onClick={() => onEnterWorkbench('arena_1_bare_metal')}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl text-sm font-semibold text-white bg-gradient-to-r from-[#D94E2A] via-[#EA580C] to-[#D97706] hover:brightness-110 transition shadow-lg shadow-orange-600/25"
              >
                <Zap className="h-4 w-4" />
                Launch Workbench
              </button>

              <button
                type="button"
                onClick={() => setExpandedPreview(true)}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-semibold border border-[#0D9488]/40 bg-teal-500/10 text-teal-800 dark:text-[#14B8A6] hover:bg-teal-500/15 transition"
              >
                <Play className="h-4 w-4 fill-current" />
                Watch Animated Overview
              </button>

              <button
                type="button"
                onClick={onOpenGuide}
                className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl text-sm font-medium border border-amber-900/15 dark:border-[#1E293B] bg-white/80 dark:bg-[#111827] text-slate-700 dark:text-slate-200 hover:border-[#D94E2A]"
              >
                <BookOpen className="h-4 w-4" />
                5-Step Guide
              </button>
            </div>
          </div>

          {/* Animated Platform Preview Overlay (Inline in Hero) */}
          <div className="lg:col-span-6 relative">
            <PlatformPreviewOverlay
              mode="inline"
              onExpand={() => setExpandedPreview(true)}
            />
          </div>
        </section>

        {/* Bengal Alpana Divider */}
        <AlpanaBorderStrip className="w-full h-5 text-[#D94E2A]/35 dark:text-[#F59E0B]/30" />

        {/* 3-Arena Interactive Launchpad */}
        <section className="space-y-5">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <div className="text-xs font-mono uppercase tracking-wider text-[#0D9488] dark:text-[#14B8A6]">
                Three Specialized Training Grounds
              </div>
              <h2 className="text-2xl font-bold text-slate-900 dark:text-white mt-0.5">
                Pick an Arena to Jump Straight In
              </h2>
            </div>
            <button
              type="button"
              onClick={() => onEnterWorkbench('studio')}
              className="text-xs font-mono text-[#D94E2A] dark:text-[#FB923C] hover:underline"
            >
              Or open Free Python Sandbox →
            </button>
          </div>

          <div className="grid md:grid-cols-3 gap-5">
            {ARENA_CARDS.map((card) => {
              const Icon = card.icon;
              return (
                <div
                  key={card.mode}
                  className={`rounded-2xl border border-amber-900/15 dark:border-[#1E293B] bg-white/90 dark:bg-[#111827]/90 p-5 flex flex-col justify-between gap-4 transition-all shadow-sm hover:shadow-lg ${card.border}`}
                >
                  <div className="space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className={`px-2.5 py-0.5 rounded-full text-[10px] font-mono font-bold ${card.badgeBg}`}
                      >
                        {card.badge}
                      </span>
                      <span className="font-['Noto_Sans_Bengali',sans-serif] text-xs text-slate-500 dark:text-slate-400">
                        {card.bengali}
                      </span>
                    </div>

                    <div className="flex items-center gap-2.5">
                      <div className="p-2 rounded-xl bg-[#FAF6EE] dark:bg-[#0B1120] border border-amber-900/10 dark:border-[#1E293B]">
                        <Icon className="h-5 w-5 text-[#D94E2A] dark:text-[#F59E0B]" />
                      </div>
                      <h3 className="text-base font-bold text-slate-900 dark:text-white">
                        {card.title}
                      </h3>
                    </div>

                    <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                      {card.description}
                    </p>

                    <ul className="space-y-1.5 pt-1 text-[11px] font-mono text-slate-600 dark:text-slate-300">
                      {card.highlights.map((h) => (
                        <li key={h} className="flex items-center gap-2">
                          <span className="h-1.5 w-1.5 rounded-full bg-[#0D9488] dark:bg-[#14B8A6]" />
                          <span>{h}</span>
                        </li>
                      ))}
                    </ul>
                  </div>

                  <button
                    type="button"
                    onClick={() => onEnterWorkbench(card.mode)}
                    className="w-full inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold border border-amber-900/15 dark:border-[#1E293B] bg-[#FAF6EE] dark:bg-[#0B1120] text-slate-800 dark:text-slate-100 hover:bg-gradient-to-r hover:from-[#D94E2A] hover:to-[#EA580C] hover:text-white hover:border-transparent transition-all"
                  >
                    {card.cta}
                    <ArrowRight className="h-3.5 w-3.5" />
                  </button>
                </div>
              );
            })}
          </div>
        </section>

        {/* Core Capabilities Strip */}
        <section className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {CAPABILITIES.map((cap) => {
            const Icon = cap.icon;
            return (
              <div
                key={cap.title}
                className="rounded-xl border border-amber-900/10 dark:border-[#1E293B] bg-white/80 dark:bg-[#111827]/80 p-4 space-y-2"
              >
                <Icon className={`h-5 w-5 ${cap.color}`} />
                <h3 className="text-xs font-bold text-slate-900 dark:text-white">
                  {cap.title}
                </h3>
                <p className="text-[11px] text-slate-600 dark:text-slate-300 leading-relaxed">
                  {cap.body}
                </p>
              </div>
            );
          })}
        </section>

        {/* Grounded Bengal Footer */}
        <footer className="pt-4 border-t border-amber-900/10 dark:border-[#1E293B] flex flex-wrap items-center justify-between gap-3 text-xs text-slate-500 dark:text-slate-400">
          <div className="flex items-center gap-2">
            <span className="font-semibold text-slate-800 dark:text-slate-200">
              Nikash Tarka
            </span>
            <span className="font-['Noto_Sans_Bengali',sans-serif] text-[#D94E2A] dark:text-[#FB923C]">
              নিকাশ তর্ক
            </span>
            <span>• Open-Source Student Engineering Workbench</span>
          </div>
          <div className="font-mono text-[11px]">
            100% Browser Python WASM • Zero Server Execution Cost
          </div>
        </footer>
      </main>

      {/* Expanded Animated Preview Modal */}
      {expandedPreview && (
        <PlatformPreviewOverlay
          mode="modal"
          onClose={() => setExpandedPreview(false)}
        />
      )}
    </div>
  );
}