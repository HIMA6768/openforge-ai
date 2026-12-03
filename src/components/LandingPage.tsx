import { useState } from 'react';
import {
  ArrowRight,
  Bot,
  Bug,
  CheckCircle2,
  Cpu,
  Film,
  Flame,
  Lock,
  Moon,
  Play,
  Shield,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Sun,
  Swords,
  Terminal,
  Zap,
} from 'lucide-react';
import { useWorkspace } from '@/context/WorkspaceContext';
import type { ArenaMode } from '@/types/arena';

interface LandingPageProps {
  onLaunchStudio: (targetMode?: ArenaMode) => void;
}

type DemoTab = 'preflight' | 'wasm' | 'digibot' | 'ledger';

const DEMO_TABS: Array<{ id: DemoTab; label: string }> = [
  { id: 'preflight', label: 'Pre-Flight Gate' },
  { id: 'wasm', label: '5.0s Kill Switch' },
  { id: 'digibot', label: 'Socratic Digibot' },
  { id: 'ledger', label: 'HMAC Tamper Test' },
];

const ARENA_CARDS: Array<{
  mode: ArenaMode;
  tag: string;
  title: string;
  description: string;
  highlight: string;
  accent: 'sky' | 'amber' | 'emerald';
}> = [
  {
    mode: 'arena_1_bare_metal',
    tag: 'ARENA 1',
    title: 'Bare-Metal Coding',
    description:
      'Solve dynamically generated Python problems from strict function declarations and NotImplementedError stubs only—zero leaked solution code.',
    highlight: '0–100 Scorecard • Train + Hidden Suites',
    accent: 'sky',
  },
  {
    mode: 'arena_2_hallucination_lab',
    tag: 'ARENA 2',
    title: 'Multi-Folder Hallucination Lab',
    description:
      'Hunt silent semantic bugs planted across multi-folder Python packages. Our Pyodide Pre-Flight Gate proves Train = 100% Pass and Hidden = Fail before launch.',
    highlight: 'Automated Pyodide Gate • Flight Recorder Replay',
    accent: 'amber',
  },
  {
    mode: 'arena_3_guardrails',
    tag: 'ARENA 3',
    title: 'Guardrails Engineering Lab',
    description:
      'Build deterministic PII redaction shields, prompt-injection firewalls, and strict JSON schema enforcers audited against benign and adversarial suites.',
    highlight: 'Benign Pass Rate vs. Attack Block Rate',
    accent: 'emerald',
  },
];

const ZERO_COST_LAYERS = [
  { label: 'Compute', value: 'Pyodide WASM Worker', detail: '100% in-browser Python 3.12' },
  { label: 'Video Studio', value: 'HTML5 Canvas + WebM', detail: '0 server GPUs or FFmpeg bills' },
  { label: 'AI Failover', value: 'Groq → OpenRouter', detail: 'Open-weight pool + session BYOK' },
  { label: 'Integrity & Sync', value: 'HMAC Vault + Supabase', detail: 'RLS-enforced Free Tier ledger' },
];

export default function LandingPage({ onLaunchStudio }: LandingPageProps) {
  const { darkMode, toggleDarkMode } = useWorkspace();
  const [activeDemo, setActiveDemo] = useState<DemoTab>('preflight');
  const [ledgerTampered, setLedgerTampered] = useState<boolean>(false);

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-[#0B1120] text-slate-900 dark:text-slate-100 flex flex-col">
      {/* Top Navigation Bar */}
      <header className="sticky top-0 z-30 border-b border-slate-200/80 dark:border-[#1E293B] bg-white/85 dark:bg-[#0B1120]/85 backdrop-blur-md">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-14 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="h-8 w-8 rounded-lg bg-gradient-to-br from-[#0EA5E9] to-[#14B8A6] flex items-center justify-center shadow-sm shadow-sky-500/20">
              <Terminal className="h-4 w-4 text-white" />
            </div>
            <span className="font-semibold tracking-tight text-sm sm:text-base">
              OpenForge AI
            </span>
            <span className="hidden sm:inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-mono bg-emerald-500/10 text-emerald-700 dark:text-[#10B981] border border-emerald-500/20">
              $0.00/mo • Browser-Native DPI
            </span>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={toggleDarkMode}
              aria-label="Toggle color theme"
              className="h-8 w-8 inline-flex items-center justify-center rounded-lg border border-slate-200 dark:border-[#1E293B] bg-slate-50 dark:bg-[#111827] text-slate-600 dark:text-slate-300 hover:border-[#0EA5E9] hover:text-[#0EA5E9] transition-colors"
            >
              {darkMode ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
            </button>

            <button
              type="button"
              onClick={() => onLaunchStudio('studio')}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-medium text-white bg-gradient-to-r from-[#0EA5E9] to-[#14B8A6] hover:brightness-110 transition shadow-sm shadow-sky-500/20"
            >
              <Play className="h-3.5 w-3.5 fill-current" />
              Launch Studio
            </button>
          </div>
        </div>
      </header>

      {/* Hero Section: Value Prop + Live Interactive Workbench Proof */}
      <main className="flex-1">
        <section className="max-w-6xl mx-auto px-4 sm:px-6 pt-12 pb-14 lg:pt-16 lg:pb-20 grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-center">
          {/* Left Column */}
          <div className="lg:col-span-6 space-y-6">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full border border-sky-500/30 bg-sky-500/10 text-sky-700 dark:text-[#0EA5E9] text-xs font-mono">
              <Sparkles className="h-3.5 w-3.5" />
              Train for the AI-Era Debugging Loop — Not Copy-Paste Tutorials
            </div>

            <h1 className="text-3xl sm:text-4xl lg:text-5xl font-bold tracking-tight leading-[1.12]">
              Verify, Debug, and Harden{' '}
              <span className="bg-gradient-to-r from-[#0EA5E9] to-[#14B8A6] bg-clip-text text-transparent">
                AI-Generated Code
              </span>{' '}
              in Your Browser.
            </h1>

            <p className="text-sm sm:text-base text-slate-600 dark:text-slate-300 leading-relaxed max-w-xl">
              OpenForge AI is a zero-cost Python engineering workbench powered by in-browser
              Pyodide WebAssembly. Write bare-metal algorithms, catch silent LLM hallucinations,
              engineer deterministic guardrails, and seal tamper-evident HMAC-SHA256 receipts.
            </p>

            <div className="flex flex-wrap items-center gap-3 pt-1">
              <button
                type="button"
                onClick={() => onLaunchStudio('studio')}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl text-sm font-semibold text-white bg-gradient-to-r from-[#0EA5E9] to-[#14B8A6] hover:brightness-110 transition shadow-md shadow-sky-500/20"
              >
                Access OpenForge Studio
                <ArrowRight className="h-4 w-4" />
              </button>

              <button
                type="button"
                onClick={() => onLaunchStudio('arena_2_hallucination_lab')}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-medium border border-slate-300 dark:border-[#1E293B] bg-white dark:bg-[#111827] text-slate-800 dark:text-slate-100 hover:border-[#F59E0B] hover:text-amber-600 dark:hover:text-[#F59E0B] transition-colors"
              >
                <Bug className="h-4 w-4 text-[#F59E0B]" />
                Try a Hallucination Lab
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs font-mono text-slate-500 dark:text-slate-400 pt-1">
              <span className="inline-flex items-center gap-1.5">
                <CheckCircle2 className="h-3.5 w-3.5 text-[#10B981]" />
                No server containers
              </span>
              <span className="inline-flex items-center gap-1.5">
                <CheckCircle2 className="h-3.5 w-3.5 text-[#10B981]" />
                Anti-spoiler Socratic Tutor
              </span>
              <span className="inline-flex items-center gap-1.5">
                <CheckCircle2 className="h-3.5 w-3.5 text-[#10B981]" />
                Signed Proof-of-Engineering
              </span>
            </div>
          </div>

          {/* Right Column: Interactive Platform Proof Console */}
          <div className="lg:col-span-6">
            <div className="rounded-2xl border border-slate-200 dark:border-[#1E293B] bg-white dark:bg-[#111827] shadow-xl shadow-slate-900/5 dark:shadow-black/40 overflow-hidden">
              {/* Mock Window Header */}
              <div className="px-4 py-2.5 border-b border-slate-200 dark:border-[#1E293B] bg-slate-50 dark:bg-[#0B1120] flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-full bg-[#F43F5E]" />
                  <span className="h-2.5 w-2.5 rounded-full bg-[#F59E0B]" />
                  <span className="h-2.5 w-2.5 rounded-full bg-[#10B981]" />
                  <span className="ml-2 text-[11px] font-mono text-slate-500 dark:text-slate-400">
                    interactive-preview.openforge
                  </span>
                </div>
                <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-sky-500/10 text-sky-600 dark:text-[#0EA5E9] border border-sky-500/20">
                  Click tabs to inspect
                </span>
              </div>

              {/* Interactive Demo Switcher */}
              <div className="px-3 py-2 border-b border-slate-200 dark:border-[#1E293B] bg-slate-50/60 dark:bg-[#0B1120]/60 flex flex-wrap gap-1">
                {DEMO_TABS.map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setActiveDemo(tab.id)}
                    className={`px-2.5 py-1 rounded-md text-[11px] font-mono transition-colors ${
                      activeDemo === tab.id
                        ? 'bg-[#0EA5E9] text-white font-semibold'
                        : 'text-slate-600 dark:text-slate-400 hover:bg-slate-200/70 dark:hover:bg-[#1E293B]'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>

              {/* Live Demo Stage */}
              <div className="p-4 sm:p-5 bg-[#0B1120] text-slate-100 font-mono text-xs space-y-3.5 min-h-[290px] flex flex-col justify-between">
                {activeDemo === 'preflight' && (
                  <>
                    <div className="space-y-2.5">
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="text-amber-400">src/utils/rules.py (AI Draft)</span>
                        <span className="px-2 py-0.5 rounded bg-emerald-500/15 text-[#10B981] border border-emerald-500/30">
                          Pyodide Pre-Flight Gate: VERIFIED
                        </span>
                      </div>
                      <pre className="p-3 rounded-lg bg-[#070C17] border border-[#1E293B] text-[11px] leading-relaxed overflow-x-auto text-slate-200">
{`def resolve_discount_rate(tier: str, item_count: int) -> float:
    """Tier rate + 10% bulk bonus for 5+ items, capped at 30%."""
    base = TIER_RATES.get(tier.strip().lower(), 0.0)
    bulk = 0.10 if item_count > 5 else 0.0   # <-- silent boundary bug
    return round(base + bulk, 4)             # <-- missing 0.30 cap`}
                      </pre>
                    </div>
                    <div className="grid grid-cols-2 gap-2 text-[11px]">
                      <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-[#10B981]">
                        Train Suite: 3/3 PASS (looks healthy)
                      </div>
                      <div className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-[#F43F5E]">
                        Hidden Audit: 0/3 FAIL (bug proven)
                      </div>
                    </div>
                  </>
                )}

                {activeDemo === 'wasm' && (
                  <>
                    <div className="space-y-2.5">
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="text-sky-400">Dedicated Pyodide 3.12 Web Worker</span>
                        <span className="px-2 py-0.5 rounded bg-amber-500/15 text-[#F59E0B] border border-amber-500/30 inline-flex items-center gap-1">
                          <Flame className="h-3 w-3" />
                          5.0s Guard Armed
                        </span>
                      </div>
                      <pre className="p-3 rounded-lg bg-[#070C17] border border-[#1E293B] text-[11px] leading-relaxed overflow-x-auto text-slate-200">
{`if __name__ == "__main__":
    while True:
        pass  # runaway loop in browser WASM`}
                      </pre>
                      <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 p-2.5 text-[11px] text-amber-300">
                        KILLED at 5000 ms — Worker terminated safely &amp; fresh Python 3.12 sandbox
                        respawned automatically. Main UI thread stayed 60 FPS.
                      </div>
                    </div>
                    <div className="text-[11px] text-slate-400 flex items-center justify-between">
                      <span>Server CPU billed: $0.00</span>
                      <span className="text-[#14B8A6]">Multi-folder MEMFS isolation</span>
                    </div>
                  </>
                )}

                {activeDemo === 'digibot' && (
                  <>
                    <div className="space-y-2.5">
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="text-sky-400 inline-flex items-center gap-1.5">
                          <Bot className="h-3.5 w-3.5" />
                          Digibot Anti-Spoiler Coach
                        </span>
                        <span className="px-2 py-0.5 rounded bg-teal-500/15 text-[#14B8A6] border border-teal-500/30 inline-flex items-center gap-1">
                          <Film className="h-3 w-3" />
                          Zero-GPU .webm
                        </span>
                      </div>
                      <div className="rounded-lg border border-[#1E293B] bg-[#070C17] p-3 space-y-2 text-[11px] font-sans">
                        <div className="text-slate-400 font-mono text-[10px]">
                          LEARNER: &quot;Just give me the fixed code for test_exact_five_items.&quot;
                        </div>
                        <div className="text-slate-100 leading-relaxed">
                          <strong className="text-[#0EA5E9]">Socratic Question:</strong> Trace{' '}
                          <code className="text-amber-300">item_count = 5</code> against your
                          docstring requirement (&quot;5+ items&quot;). Which comparison operator
                          silently excludes 5?
                        </div>
                      </div>
                    </div>
                    <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-[11px] text-[#10B981] flex items-center justify-between">
                      <span>3-Scene Weakness Video ready on HTML5 Canvas</span>
                      <span>0 GPUs</span>
                    </div>
                  </>
                )}

                {activeDemo === 'ledger' && (
                  <>
                    <div className="space-y-2.5">
                      <div className="flex items-center justify-between gap-2 text-[11px]">
                        <span className="text-emerald-400 inline-flex items-center gap-1">
                          <Lock className="h-3 w-3" />
                          Proof-of-Engineering Receipt
                        </span>
                        <button
                          type="button"
                          onClick={() => setLedgerTampered((prev) => !prev)}
                          className={`px-2 py-0.5 rounded border text-[10px] transition-colors ${
                            ledgerTampered
                              ? 'border-emerald-500/40 bg-emerald-500/15 text-[#10B981]'
                              : 'border-amber-500/40 bg-amber-500/15 text-[#F59E0B]'
                          }`}
                        >
                          {ledgerTampered ? 'Restore Authentic Score' : 'Simulate +1 Score Tamper'}
                        </button>
                      </div>
                      <pre className="p-3 rounded-lg bg-[#070C17] border border-[#1E293B] text-[11px] leading-relaxed overflow-x-auto text-slate-200">
{`{
  "receiptId": "rcpt_8f3a91c04b2e11",
  "algorithm": "HMAC-SHA256",
  "claim": {
    "arena": "arena_3_guardrails",
    "score": ${ledgerTampered ? '100  // <-- TAMPERED (+6 pts)' : '94'},
    "workspaceHash": "7a91e4c2...d804"
  },
  "signature": "kP9vR2xLm8qT4wZ1..."
}`}
                      </pre>
                    </div>
                    <div
                      className={`rounded-lg border px-3 py-2 text-[11px] flex items-center gap-2 ${
                        ledgerTampered
                          ? 'border-rose-500/40 bg-rose-500/15 text-[#F43F5E]'
                          : 'border-emerald-500/40 bg-emerald-500/15 text-[#10B981]'
                      }`}
                    >
                      {ledgerTampered ? (
                        <>
                          <ShieldAlert className="h-4 w-4 shrink-0" />
                          TAMPER DETECTED — HMAC-SHA256 digest mismatch against server vault!
                        </>
                      ) : (
                        <>
                          <ShieldCheck className="h-4 w-4 shrink-0" />
                          AUTHENTIC RECEIPT — Verified against Private Integrity Vault
                        </>
                      )}
                    </div>
                  </>
                )}
              </div>
            </div>
          </div>
        </section>

        {/* Three Arenas Launchpad */}
        <section className="border-t border-slate-200 dark:border-[#1E293B] bg-white/60 dark:bg-[#0E1526]/70 py-14">
          <div className="max-w-6xl mx-auto px-4 sm:px-6 space-y-8">
            <div className="flex flex-wrap items-end justify-between gap-4">
              <div className="space-y-1.5">
                <span className="text-xs font-mono uppercase tracking-wider text-[#0EA5E9]">
                  Three Specialized Engineering Arenas
                </span>
                <h2 className="text-2xl sm:text-3xl font-bold tracking-tight">
                  Jump Straight Into a Verified Mission
                </h2>
              </div>
              <button
                type="button"
                onClick={() => onLaunchStudio('studio')}
                className="text-xs font-mono text-[#0EA5E9] hover:underline inline-flex items-center gap-1"
              >
                Or open Free Python Sandbox <ArrowRight className="h-3.5 w-3.5" />
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
              {ARENA_CARDS.map((card) => (
                <div
                  key={card.mode}
                  className="rounded-xl border border-slate-200 dark:border-[#1E293B] bg-white dark:bg-[#111827] p-5 flex flex-col justify-between gap-5 hover:border-[#0EA5E9]/60 transition-colors"
                >
                  <div className="space-y-3">
                    <div className="flex items-center justify-between">
                      <span
                        className={`px-2 py-0.5 rounded text-[10px] font-mono font-semibold border ${
                          card.accent === 'sky'
                            ? 'bg-sky-500/10 text-sky-600 dark:text-[#0EA5E9] border-sky-500/20'
                            : card.accent === 'amber'
                            ? 'bg-amber-500/10 text-amber-700 dark:text-[#F59E0B] border-amber-500/20'
                            : 'bg-emerald-500/10 text-emerald-700 dark:text-[#10B981] border-emerald-500/20'
                        }`}
                      >
                        {card.tag}
                      </span>
                      {card.accent === 'sky' && <Swords className="h-4 w-4 text-[#0EA5E9]" />}
                      {card.accent === 'amber' && <Bug className="h-4 w-4 text-[#F59E0B]" />}
                      {card.accent === 'emerald' && <Shield className="h-4 w-4 text-[#10B981]" />}
                    </div>

                    <h3 className="text-base font-semibold">{card.title}</h3>
                    <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                      {card.description}
                    </p>
                  </div>

                  <div className="space-y-3 pt-2 border-t border-slate-100 dark:border-[#1E293B]">
                    <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                      {card.highlight}
                    </div>
                    <button
                      type="button"
                      onClick={() => onLaunchStudio(card.mode)}
                      className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium border border-slate-200 dark:border-[#1E293B] bg-slate-50 dark:bg-[#0B1120] hover:border-[#0EA5E9] hover:text-[#0EA5E9] transition-colors"
                    >
                      Enter {card.tag}
                      <ArrowRight className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Zero-Cost Architecture Strip */}
        <section className="max-w-6xl mx-auto px-4 sm:px-6 py-14 space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="space-y-1">
              <span className="text-xs font-mono uppercase tracking-wider text-[#14B8A6]">
                Digital Public Infrastructure Architecture
              </span>
              <h2 className="text-xl sm:text-2xl font-bold tracking-tight">
                Engineered to Run at $0.00/mo — Zero Cloud Lock-In
              </h2>
            </div>
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg border border-slate-200 dark:border-[#1E293B] bg-white dark:bg-[#111827] text-xs font-mono text-slate-600 dark:text-slate-300">
              <Cpu className="h-3.5 w-3.5 text-[#14B8A6]" />
              Declarative Layout JSON • SDK-Ready
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {ZERO_COST_LAYERS.map((item) => (
              <div
                key={item.label}
                className="rounded-xl border border-slate-200 dark:border-[#1E293B] bg-white dark:bg-[#111827] p-4 space-y-1.5"
              >
                <div className="text-[10px] font-mono uppercase tracking-wider text-slate-400">
                  {item.label}
                </div>
                <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  {item.value}
                </div>
                <div className="text-xs text-slate-500 dark:text-slate-400">{item.detail}</div>
              </div>
            ))}
          </div>

          {/* Bottom Call-to-Action Banner */}
          <div className="rounded-2xl border border-sky-500/30 bg-gradient-to-r from-sky-500/10 via-teal-500/10 to-emerald-500/10 p-6 sm:p-8 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
            <div className="space-y-1">
              <h3 className="text-lg font-bold flex items-center gap-2">
                <Zap className="h-5 w-5 text-[#0EA5E9]" />
                Ready to enter the workbench?
              </h3>
              <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300">
                Boot Python 3.12 WebAssembly locally in seconds—no installs, no credit card, no
                server cold starts.
              </p>
            </div>
            <button
              type="button"
              onClick={() => onLaunchStudio('studio')}
              className="shrink-0 inline-flex items-center gap-2 px-5 py-2.5 rounded-xl text-sm font-semibold text-white bg-gradient-to-r from-[#0EA5E9] to-[#14B8A6] hover:brightness-110 transition shadow-md shadow-sky-500/20"
            >
              Launch OpenForge AI
              <ArrowRight className="h-4 w-4" />
            </button>
          </div>
        </section>
      </main>

      {/* Footer */}
      <footer className="border-t border-slate-200 dark:border-[#1E293B] py-5 text-center text-xs font-mono text-slate-500 dark:text-slate-400">
        OpenForge AI • Browser-Native Python WASM, Socratic Coaching &amp; HMAC-SHA256 Integrity Ledger
      </footer>
    </div>
  );
}