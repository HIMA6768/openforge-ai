import { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Code2,
  Cpu,
  Lock,
  Moon,
  Play,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Sun,
  Terminal,
  X,
} from 'lucide-react';

interface HealthResponse {
  status: string;
  architecture: string;
  budgetTier: string;
  environment: string;
  timestamp: string;
  vaultSealed: boolean;
  providers: {
    groq: boolean;
    cerebras: boolean;
    openrouter: boolean;
  };
  activeProviderCount: number;
}

interface RelaySuccess {
  ok: true;
  provider: string;
  model: string;
  latencyMs: number;
  repaired: boolean;
  failoverTrace: Array<{ provider: string; model: string; reason: string }>;
  data: {
    message: string;
    readinessCheck: string;
    tip: string;
  };
}

interface RelayError {
  ok: false;
  code?: string;
  error: string;
  failoverTrace?: Array<{ provider: string; model: string; reason: string }>;
}

type RelayResult = RelaySuccess | RelayError;

interface ToastMessage {
  id: number;
  tone: 'pass' | 'warn' | 'fail';
  text: string;
}

const DEFAULT_PROMPT =
  'Confirm OpenForge AI relay connectivity and give one crisp tip for debugging silent bugs in Python.';

const PHASE_1_STAGES = [
  { id: 1, name: 'Cloud Foundation & Secure AI Relay', active: true },
  { id: 2, name: 'Modular JSON Panel Shell & Monaco IDE', active: false },
  { id: 3, name: 'Pyodide WebAssembly Sandbox & Flight Recorder', active: false },
  { id: 4, name: 'Arena 1 (Bare-Metal) & Arena 2 (Hallucination Lab)', active: false },
  { id: 5, name: 'Arena 3 (Guardrails) & Blind Model Showdown', active: false },
  { id: 6, name: 'Socratic Digibot & Zero-GPU Weakness Video Studio', active: false },
  { id: 7, name: 'Quarantined Community Plugin Sandbox & Kill-Switch', active: false },
  { id: 8, name: 'Classroom Heatmap, Skill Cards & Public Launch', active: false },
];

export default function App() {
  const [darkMode, setDarkMode] = useState<boolean>(() => {
    const saved = window.localStorage.getItem('openforge_theme');
    return saved ? saved === 'dark' : true;
  });

  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [healthLoading, setHealthLoading] = useState<boolean>(true);
  const [healthError, setHealthError] = useState<string | null>(null);

  const [prompt, setPrompt] = useState<string>(DEFAULT_PROMPT);
  const [relayLoading, setRelayLoading] = useState<boolean>(false);
  const [relayResult, setRelayResult] = useState<RelayResult | null>(null);
  const [showRawJson, setShowRawJson] = useState<boolean>(false);

  const [toast, setToast] = useState<ToastMessage | null>(null);

  const pushToast = useCallback((tone: ToastMessage['tone'], text: string) => {
    setToast({ id: Date.now(), tone, text });
  }, []);

  useEffect(() => {
    const root = document.documentElement;
    if (darkMode) {
      root.classList.add('dark');
      window.localStorage.setItem('openforge_theme', 'dark');
    } else {
      root.classList.remove('dark');
      window.localStorage.setItem('openforge_theme', 'light');
    }
  }, [darkMode]);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 4000);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const fetchHealth = useCallback(async (announce = false) => {
    setHealthLoading(true);
    setHealthError(null);
    try {
      const response = await fetch('/api/health', { cache: 'no-store' });
      if (!response.ok) {
        throw new Error(`Health endpoint returned HTTP ${response.status}`);
      }
      const data = (await response.json()) as HealthResponse;
      setHealth(data);
      if (announce) {
        pushToast('pass', 'Cloudflare Relay diagnostics refreshed.');
      }
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Could not reach /api/health. Run npm run pages:dev for local Functions.';
      setHealthError(msg);
      if (announce) {
        pushToast('fail', 'Relay health check failed.');
      }
    } finally {
      setHealthLoading(false);
    }
  }, [pushToast]);

  useEffect(() => {
    void fetchHealth(false);
  }, [fetchHealth]);

  const runRelayTest = useCallback(async () => {
    if (relayLoading) return;
    setRelayLoading(true);
    setRelayResult(null);

    try {
      const response = await fetch('/api/test-ai', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ prompt }),
      });
      const payload = (await response.json()) as RelayResult;
      setRelayResult(payload);

      if (payload.ok) {
        pushToast(
          'pass',
          `Relay verified via ${payload.provider} (${payload.latencyMs} ms).`
        );
      } else {
        pushToast(
          payload.code === 'NO_PROVIDERS_CONFIGURED' ? 'warn' : 'fail',
          payload.code === 'NO_PROVIDERS_CONFIGURED'
            ? 'Relay reachable — add free API keys in Batch 3.'
            : 'AI relay returned an error.'
        );
      }
    } catch (err) {
      const message =
        err instanceof Error
          ? err.message
          : 'Network error calling /api/test-ai.';
      setRelayResult({ ok: false, error: message });
      pushToast('fail', 'Unable to reach /api/test-ai.');
    } finally {
      setRelayLoading(false);
    }
  }, [prompt, relayLoading, pushToast]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key === 'Enter') {
        event.preventDefault();
        void runRelayTest();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [runRelayTest]);

  const providerList = [
    { key: 'groq', name: 'Groq', role: 'Primary', active: health?.providers.groq ?? false },
    { key: 'cerebras', name: 'Cerebras', role: 'Failover 1', active: health?.providers.cerebras ?? false },
    { key: 'openrouter', name: 'OpenRouter', role: 'Failover 2', active: health?.providers.openrouter ?? false },
  ];

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 dark:bg-[#0B1120] dark:text-slate-100 transition-colors duration-200">
      {/* Top Studio Bar */}
      <header className="sticky top-0 z-20 border-b border-slate-200/80 dark:border-[#1E293B] bg-white/85 dark:bg-[#0B1120]/90 backdrop-blur-md">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-14 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <div className="h-8 w-8 rounded-lg bg-gradient-to-br from-[#0EA5E9] to-[#14B8A6] flex items-center justify-center shadow-sm shadow-sky-500/20 shrink-0">
              <Terminal className="h-4 w-4 text-white" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className="font-semibold tracking-tight text-sm sm:text-base truncate">
                  OpenForge AI
                </span>
                <span className="hidden sm:inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-mono font-medium bg-sky-500/10 text-sky-600 dark:text-[#0EA5E9] border border-sky-500/20">
                  v3.0 • Layer 1 DPI
                </span>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            <span className="hidden md:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-mono font-medium bg-emerald-500/10 text-emerald-700 dark:text-[#10B981] border border-emerald-500/20">
              <span className="h-1.5 w-1.5 rounded-full bg-[#10B981]" />
              $0.00/mo Fixed Stack
            </span>

            <span className="inline-flex items-center px-2.5 py-1 rounded-md text-xs font-mono bg-slate-100 dark:bg-[#111827] text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-[#1E293B]">
              Stage 1 / 14
            </span>

            <button
              type="button"
              onClick={() => setDarkMode((prev) => !prev)}
              aria-label="Toggle color theme"
              className="h-8 w-8 inline-flex items-center justify-center rounded-lg border border-slate-200 dark:border-[#1E293B] bg-white dark:bg-[#111827] text-slate-600 dark:text-slate-300 hover:border-sky-500/50 hover:text-sky-500 transition-colors"
            >
              {darkMode ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>
          </div>
        </div>
      </header>

      {/* Main Split-Pane Workspace */}
      <main className="max-w-7xl mx-auto px-4 sm:px-6 py-6 sm:py-8 space-y-6">
        {/* Studio Header */}
        <section className="flex flex-col md:flex-row md:items-end justify-between gap-4">
          <div className="space-y-1.5">
            <div className="inline-flex items-center gap-2 text-xs font-mono uppercase tracking-wider text-sky-600 dark:text-[#14B8A6]">
              <ShieldCheck className="h-3.5 w-3.5" />
              Non-Profit Public Coding Infrastructure
            </div>
            <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight">
              Stage 1 Diagnostics &amp; Secure AI Relay
            </h1>
            <p className="text-sm text-slate-600 dark:text-slate-400 max-w-2xl">
              Verify your Cloudflare Pages Function boundary, Private Integrity Vault isolation, and
              automatic open-weight model failover before unlocking the modular IDE shell in Stage 2.
            </p>
          </div>

          <button
            type="button"
            onClick={() => void fetchHealth(true)}
            disabled={healthLoading}
            className="self-start md:self-auto inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-medium border border-slate-200 dark:border-[#1E293B] bg-white dark:bg-[#111827] hover:border-sky-500/50 text-slate-700 dark:text-slate-200 transition-colors disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${healthLoading ? 'animate-spin' : ''}`} />
            Refresh Diagnostics
          </button>
        </section>

        {/* Two-Column Studio Grid */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left Column: Cloud & Vault Telemetry (5 cols) */}
          <div className="lg:col-span-5 space-y-5">
            {/* Server Boundary Panel */}
            <div className="rounded-xl border border-slate-200 dark:border-[#1E293B] bg-white dark:bg-[#111827] overflow-hidden shadow-sm">
              <div className="px-4 py-3 border-b border-slate-200 dark:border-[#1E293B] flex items-center justify-between">
                <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  <Activity className="h-3.5 w-3.5 text-[#0EA5E9]" />
                  Edge Runtime &amp; Vault Status
                </div>
                <span className="text-[11px] font-mono text-slate-400">GET /api/health</span>
              </div>

              <div className="p-4 space-y-4">
                {healthLoading ? (
                  <div className="space-y-3 animate-pulse">
                    <div className="h-11 rounded-lg bg-slate-100 dark:bg-slate-800/70" />
                    <div className="h-11 rounded-lg bg-slate-100 dark:bg-slate-800/70" />
                    <div className="h-24 rounded-lg bg-slate-100 dark:bg-slate-800/70" />
                  </div>
                ) : healthError ? (
                  <div className="rounded-lg border border-rose-500/30 bg-rose-500/10 p-3.5 text-xs text-rose-700 dark:text-rose-300 space-y-1.5">
                    <div className="flex items-center gap-2 font-semibold">
                      <AlertTriangle className="h-4 w-4 shrink-0 text-[#F43F5E]" />
                      Pages Function Unreachable
                    </div>
                    <p className="font-mono text-[11px] leading-relaxed">{healthError}</p>
                    <p className="text-slate-600 dark:text-slate-400">
                      Make sure you launched the app with{' '}
                      <code className="px-1.5 py-0.5 rounded bg-slate-900/10 dark:bg-black/40">
                        npm run pages:dev
                      </code>
                      .
                    </p>
                  </div>
                ) : (
                  <>
                    {/* Relay & Vault Tiles */}
                    <div className="grid grid-cols-2 gap-3">
                      <div className="rounded-lg border border-slate-200 dark:border-[#1E293B] bg-slate-50 dark:bg-[#0B1120] p-3">
                        <div className="text-[11px] text-slate-500 dark:text-slate-400 mb-1">
                          Cloudflare Relay
                        </div>
                        <div className="flex items-center gap-1.5 text-sm font-medium text-emerald-600 dark:text-[#10B981]">
                          <CheckCircle2 className="h-4 w-4" />
                          Online
                        </div>
                      </div>

                      <div className="rounded-lg border border-slate-200 dark:border-[#1E293B] bg-slate-50 dark:bg-[#0B1120] p-3">
                        <div className="text-[11px] text-slate-500 dark:text-slate-400 mb-1">
                          Integrity Vault
                        </div>
                        {health?.vaultSealed ? (
                          <div className="flex items-center gap-1.5 text-sm font-medium text-emerald-600 dark:text-[#10B981]">
                            <Lock className="h-4 w-4" />
                            Sealed
                          </div>
                        ) : (
                          <div className="flex items-center gap-1.5 text-sm font-medium text-amber-600 dark:text-[#F59E0B]">
                            <AlertTriangle className="h-4 w-4" />
                            Pending Key
                          </div>
                        )}
                      </div>
                    </div>

                    {/* Open-Weight Provider Failover Chain */}
                    <div className="space-y-2">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-medium text-slate-700 dark:text-slate-300">
                          Open-Weight Failover Pool
                        </span>
                        <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                          {health?.activeProviderCount ?? 0} / 3 configured
                        </span>
                      </div>

                      <div className="divide-y divide-slate-200 dark:divide-[#1E293B] rounded-lg border border-slate-200 dark:border-[#1E293B] bg-slate-50 dark:bg-[#0B1120]">
                        {providerList.map((provider) => (
                          <div
                            key={provider.key}
                            className="px-3 py-2.5 flex items-center justify-between text-xs"
                          >
                            <div className="flex items-center gap-2">
                              <Cpu className="h-3.5 w-3.5 text-slate-400" />
                              <span className="font-medium">{provider.name}</span>
                              <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-slate-200/70 dark:bg-[#1E293B] text-slate-600 dark:text-slate-400">
                                {provider.role}
                              </span>
                            </div>
                            <span
                              className={`inline-flex items-center gap-1.5 font-mono text-[11px] ${
                                provider.active
                                  ? 'text-emerald-600 dark:text-[#10B981]'
                                  : 'text-slate-400 dark:text-slate-500'
                              }`}
                            >
                              <span
                                className={`h-1.5 w-1.5 rounded-full ${
                                  provider.active ? 'bg-[#10B981]' : 'bg-slate-400/60'
                                }`}
                              />
                              {provider.active ? 'Key Loaded' : 'Not Set'}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>

                    {/* Security Guarantee */}
                    <div className="rounded-lg border border-sky-500/20 bg-sky-500/5 px-3 py-2.5 text-[11px] leading-relaxed text-slate-600 dark:text-slate-400 flex items-start gap-2">
                      <Lock className="h-3.5 w-3.5 text-[#0EA5E9] shrink-0 mt-0.5" />
                      <span>
                        Zero-Leak Architecture: API keys and vault secrets live exclusively inside
                        Cloudflare server secrets and never enter browser memory or DevTools.
                      </span>
                    </div>
                  </>
                )}
              </div>
            </div>

            {/* Phase 1 Progress Card */}
            <div className="rounded-xl border border-slate-200 dark:border-[#1E293B] bg-white dark:bg-[#111827] overflow-hidden shadow-sm">
              <div className="px-4 py-3 border-b border-slate-200 dark:border-[#1E293B] flex items-center justify-between">
                <span className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  Phase 1 Roadmap (Free Public Platform)
                </span>
                <span className="text-[11px] font-mono text-sky-600 dark:text-[#0EA5E9]">
                  AGPL-3.0 + MIT SDK
                </span>
              </div>
              <ul className="p-3 space-y-1">
                {PHASE_1_STAGES.map((stage) => (
                  <li
                    key={stage.id}
                    className={`px-2.5 py-1.5 rounded-lg flex items-center gap-2.5 text-xs ${
                      stage.active
                        ? 'bg-sky-500/10 text-sky-700 dark:text-sky-300 font-medium border border-sky-500/20'
                        : 'text-slate-500 dark:text-slate-400'
                    }`}
                  >
                    <span
                      className={`h-5 w-5 rounded-md font-mono text-[11px] flex items-center justify-center shrink-0 ${
                        stage.active
                          ? 'bg-[#0EA5E9] text-white'
                          : 'bg-slate-100 dark:bg-[#0B1120] border border-slate-200 dark:border-[#1E293B]'
                      }`}
                    >
                      {stage.id}
                    </span>
                    <span className="truncate">{stage.name}</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>

          {/* Right Column: Interactive Test AI Relay Console (7 cols) */}
          <div className="lg:col-span-7">
            <div className="rounded-xl border border-slate-200 dark:border-[#1E293B] bg-white dark:bg-[#111827] overflow-hidden shadow-sm">
              <div className="px-4 py-3 border-b border-slate-200 dark:border-[#1E293B] flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  <Sparkles className="h-3.5 w-3.5 text-[#14B8A6]" />
                  Secure AI Relay Console
                </div>
                <span className="text-[11px] font-mono text-slate-400">POST /api/test-ai</span>
              </div>

              <div className="p-4 sm:p-5 space-y-5">
                {/* Prompt Input */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <label
                      htmlFor="relay-prompt"
                      className="text-xs font-medium text-slate-700 dark:text-slate-300"
                    >
                      Diagnostic Prompt (Structured JSON Schema + Auto-Repair)
                    </label>
                    <span className="text-[11px] font-mono text-slate-400">
                      {prompt.length} / 500
                    </span>
                  </div>
                  <textarea
                    id="relay-prompt"
                    rows={3}
                    maxLength={500}
                    value={prompt}
                    onChange={(e) => setPrompt(e.target.value)}
                    placeholder="Enter a short prompt to verify open-weight model failover..."
                    className="w-full rounded-lg border border-slate-200 dark:border-[#1E293B] bg-slate-50 dark:bg-[#0B1120] px-3.5 py-2.5 text-sm font-mono text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#0EA5E9]/40 focus:border-[#0EA5E9] transition"
                  />
                </div>

                {/* Action Bar */}
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="text-xs text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
                    <span>Shortcut:</span>
                    <kbd className="px-1.5 py-0.5 text-[11px] rounded border border-slate-200 dark:border-[#1E293B] bg-slate-100 dark:bg-[#0B1120] text-slate-600 dark:text-slate-300">
                      Ctrl
                    </kbd>
                    <span>+</span>
                    <kbd className="px-1.5 py-0.5 text-[11px] rounded border border-slate-200 dark:border-[#1E293B] bg-slate-100 dark:bg-[#0B1120] text-slate-600 dark:text-slate-300">
                      Enter
                    </kbd>
                  </div>

                  <button
                    type="button"
                    onClick={() => void runRelayTest()}
                    disabled={relayLoading}
                    className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg text-sm font-medium text-white bg-gradient-to-r from-[#0EA5E9] to-[#14B8A6] hover:brightness-110 active:scale-[0.99] shadow-sm shadow-sky-500/20 transition disabled:opacity-60 disabled:cursor-not-allowed"
                  >
                    {relayLoading ? (
                      <>
                        <RefreshCw className="h-4 w-4 animate-spin" />
                        Calling Open-Weight Pool...
                      </>
                    ) : (
                      <>
                        <Play className="h-4 w-4 fill-current" />
                        Test AI Relay
                      </>
                    )}
                  </button>
                </div>

                {/* Output Region */}
                <div className="border-t border-slate-200 dark:border-[#1E293B] pt-5">
                  {relayLoading ? (
                    <div className="space-y-3 animate-pulse">
                      <div className="flex items-center gap-2">
                        <div className="h-6 w-24 rounded-md bg-slate-200 dark:bg-slate-800" />
                        <div className="h-6 w-40 rounded-md bg-slate-200 dark:bg-slate-800" />
                        <div className="h-6 w-20 rounded-md bg-slate-200 dark:bg-slate-800" />
                      </div>
                      <div className="h-20 rounded-lg bg-slate-100 dark:bg-[#0B1120]" />
                      <div className="h-14 rounded-lg bg-slate-100 dark:bg-[#0B1120]" />
                    </div>
                  ) : !relayResult ? (
                    <div className="rounded-lg border border-dashed border-slate-300 dark:border-[#1E293B] bg-slate-50/70 dark:bg-[#0B1120]/60 p-8 text-center space-y-2">
                      <Terminal className="h-7 w-7 mx-auto text-slate-400" />
                      <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
                        Ready for Sign-Off Verification
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
                        Click <strong>Test AI Relay</strong> to send your prompt through Cloudflare
                        Pages Functions to Groq, Cerebras, or OpenRouter with zero client-side key
                        exposure.
                      </p>
                    </div>
                  ) : relayResult.ok ? (
                    <div className="space-y-4">
                      {/* Telemetry Badges */}
                      <div className="flex flex-wrap items-center gap-2 text-xs font-mono">
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-emerald-500/10 text-emerald-700 dark:text-[#10B981] border border-emerald-500/20">
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          PASS • {relayResult.provider}
                        </span>
                        <span className="px-2.5 py-1 rounded-md bg-slate-100 dark:bg-[#0B1120] border border-slate-200 dark:border-[#1E293B] text-slate-700 dark:text-slate-300">
                          {relayResult.model}
                        </span>
                        <span className="px-2.5 py-1 rounded-md bg-slate-100 dark:bg-[#0B1120] border border-slate-200 dark:border-[#1E293B] text-slate-600 dark:text-slate-400">
                          {relayResult.latencyMs} ms
                        </span>
                        <span
                          className={`px-2.5 py-1 rounded-md border ${
                            relayResult.repaired
                              ? 'bg-amber-500/10 text-amber-700 dark:text-[#F59E0B] border-amber-500/20'
                              : 'bg-sky-500/10 text-sky-700 dark:text-[#0EA5E9] border-sky-500/20'
                          }`}
                        >
                          {relayResult.repaired ? 'JSON Auto-Repaired (1 retry)' : 'JSON Schema Valid'}
                        </span>
                      </div>

                      {/* Structured Response Cards */}
                      <div className="space-y-3">
                        <div className="rounded-lg border border-slate-200 dark:border-[#1E293B] bg-slate-50 dark:bg-[#0B1120] p-4 space-y-1">
                          <div className="text-[11px] font-mono uppercase tracking-wider text-slate-500 dark:text-slate-400">
                            Model Response
                          </div>
                          <p className="text-sm leading-relaxed text-slate-800 dark:text-slate-100">
                            {relayResult.data.message}
                          </p>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <div className="rounded-lg border border-emerald-500/20 bg-emerald-500/5 p-3.5 space-y-1">
                            <div className="text-[11px] font-mono uppercase tracking-wider text-emerald-700 dark:text-[#10B981]">
                              Readiness Check
                            </div>
                            <p className="text-xs leading-relaxed text-slate-700 dark:text-slate-200">
                              {relayResult.data.readinessCheck}
                            </p>
                          </div>

                          <div className="rounded-lg border border-sky-500/20 bg-sky-500/5 p-3.5 space-y-1">
                            <div className="text-[11px] font-mono uppercase tracking-wider text-sky-700 dark:text-[#0EA5E9]">
                              Engineering Tip
                            </div>
                            <p className="text-xs leading-relaxed text-slate-700 dark:text-slate-200">
                              {relayResult.data.tip}
                            </p>
                          </div>
                        </div>
                      </div>

                      {/* Raw JSON Inspector */}
                      <div className="rounded-lg border border-slate-200 dark:border-[#1E293B] overflow-hidden">
                        <button
                          type="button"
                          onClick={() => setShowRawJson((prev) => !prev)}
                          className="w-full px-3.5 py-2 bg-slate-50 dark:bg-[#0B1120] flex items-center justify-between text-xs font-mono text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200 transition-colors"
                        >
                          <span className="inline-flex items-center gap-2">
                            <Code2 className="h-3.5 w-3.5" />
                            Inspect Raw Relay JSON
                          </span>
                          {showRawJson ? (
                            <ChevronUp className="h-3.5 w-3.5" />
                          ) : (
                            <ChevronDown className="h-3.5 w-3.5" />
                          )}
                        </button>
                        {showRawJson && (
                          <pre className="p-3.5 text-xs font-mono overflow-x-auto bg-slate-900 text-slate-100 border-t border-slate-200 dark:border-[#1E293B]">
                            {JSON.stringify(relayResult, null, 2)}
                          </pre>
                        )}
                      </div>
                    </div>
                  ) : (
                    <div
                      className={`rounded-lg border p-4 space-y-2.5 ${
                        relayResult.code === 'NO_PROVIDERS_CONFIGURED'
                          ? 'border-amber-500/30 bg-amber-500/10'
                          : 'border-rose-500/30 bg-rose-500/10'
                      }`}
                    >
                      <div
                        className={`flex items-center gap-2 text-sm font-semibold ${
                          relayResult.code === 'NO_PROVIDERS_CONFIGURED'
                            ? 'text-amber-700 dark:text-[#F59E0B]'
                            : 'text-rose-700 dark:text-[#F43F5E]'
                        }`}
                      >
                        <AlertTriangle className="h-4 w-4 shrink-0" />
                        {relayResult.code === 'NO_PROVIDERS_CONFIGURED'
                          ? 'Relay Online — Waiting for Free API Keys'
                          : 'Relay Request Failed'}
                      </div>
                      <p className="text-xs leading-relaxed text-slate-700 dark:text-slate-300">
                        {relayResult.error}
                      </p>
                      {relayResult.failoverTrace && relayResult.failoverTrace.length > 0 && (
                        <div className="pt-1 space-y-1">
                          <div className="text-[11px] font-mono uppercase text-slate-500 dark:text-slate-400">
                            Failover Trace
                          </div>
                          {relayResult.failoverTrace.map((item, idx) => (
                            <div
                              key={`${item.provider}-${idx}`}
                              className="text-[11px] font-mono rounded bg-black/10 dark:bg-black/30 px-2.5 py-1.5 text-slate-700 dark:text-slate-300"
                            >
                              {item.provider} ({item.model}): {item.reason}
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>
      </main>

      {/* Non-Blocking Toast Notification */}
      {toast && (
        <div
          role="status"
          className="fixed bottom-4 right-4 z-50 max-w-sm rounded-lg border border-slate-200 dark:border-[#1E293B] bg-white dark:bg-[#111827] shadow-lg px-3.5 py-2.5 flex items-center gap-2.5 text-xs"
        >
          <span
            className={`h-2 w-2 rounded-full shrink-0 ${
              toast.tone === 'pass'
                ? 'bg-[#10B981]'
                : toast.tone === 'warn'
                ? 'bg-[#F59E0B]'
                : 'bg-[#F43F5E]'
            }`}
          />
          <span className="text-slate-700 dark:text-slate-200">{toast.text}</span>
          <button
            type="button"
            onClick={() => setToast(null)}
            aria-label="Dismiss notification"
            className="ml-1 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}
    </div>
  );
}