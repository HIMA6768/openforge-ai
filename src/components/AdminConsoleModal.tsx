import { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  Database,
  Download,
  Eye,
  KeyRound,
  Lock,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  UserCheck,
  UserX,
  X,
} from 'lucide-react';
import { getRecentTraces } from '@/diagnostics/networkTap';

interface AdminConsoleModalProps {
  open: boolean;
  onClose: () => void;
}

const ADMIN_SESSION_KEY = 'nikash_admin_session_token_v1';

type AdminTab = 'overview' | 'learners' | 'telemetry' | 'consents';

interface AdminOverviewData {
  diagnostics: {
    dbHealthy: boolean;
    dbLatencyMs: number;
    timestamp: string;
    counts: {
      learners: number;
      telemetryEvents: number;
      activeLast24h: number;
      pendingConsents: number;
    };
  };
  arenaStats: Array<{
    arena: string;
    total_events: number;
    passed_events: number;
    avg_latency_ms: number | null;
  }>;
  topMistakeTags: Array<{ tag: string; count: number }>;
  recentLearners: Array<{
    subject_id: string;
    public_handle: string;
    locale_country: string;
    locale_region: string;
    last_seen_at: string;
    final_score: number;
    telemetry_integrity: number;
    pattern_signature: string;
    arena1_solved: number;
    arena2_solved: number;
    arena3_solved: number;
    consent_status: string | null;
  }>;
}

interface TelemetryEventRow {
  id: number;
  subject_id: string;
  session_id: string;
  arena: string;
  event_type: string;
  difficulty: string;
  passed: number;
  latency_ms: number;
  mistake_tags_json: string;
  created_at: string;
}

interface ConsentRow {
  id: number;
  subject_id: string;
  public_handle: string | null;
  locale_country: string | null;
  locale_region: string | null;
  reason: string;
  status: string;
  disclosedProfile: { name?: string; email?: string; note?: string } | null;
  requested_at: string;
  responded_at: string | null;
}

interface DiagnosticsProbe {
  timestamp: string;
  d1LatencyMs: number;
  tablesPresent: string[];
  bindings: { DB: boolean; ADMIN_CONSOLE_TOKEN: boolean };
}

export default function AdminConsoleModal({ open, onClose }: AdminConsoleModalProps) {
  const [token, setToken] = useState<string>(() => {
    try {
      return window.sessionStorage.getItem(ADMIN_SESSION_KEY) || '';
    } catch {
      return '';
    }
  });
  const [tokenInput, setTokenInput] = useState<string>('');
  const [unlocked, setUnlocked] = useState<boolean>(false);
  const [tab, setTab] = useState<AdminTab>('overview');
  const [loading, setLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const [overview, setOverview] = useState<AdminOverviewData | null>(null);
  const [events, setEvents] = useState<TelemetryEventRow[]>([]);
  const [consents, setConsents] = useState<ConsentRow[]>([]);
  const [probe, setProbe] = useState<DiagnosticsProbe | null>(null);

  const [arenaFilter, setArenaFilter] = useState<string>('');
  const [subjectFilter, setSubjectFilter] = useState<string>('');
  const [consentTarget, setConsentTarget] = useState<string | null>(null);
  const [consentReason, setConsentReason] = useState<string>(
    'Academic research follow-up & mentorship invitation (strictly optional).'
  );

  const adminFetch = useCallback(
    async (path: string, authToken: string, init?: RequestInit) => {
      const headers = new Headers(init?.headers || {});
      headers.set('X-Admin-Token', authToken);
      if (init?.body && !headers.has('Content-Type')) {
        headers.set('Content-Type', 'application/json');
      }
      return fetch(path, { ...init, headers });
    },
    []
  );

  const loadOverview = useCallback(
    async (authToken: string) => {
      setLoading(true);
      setError(null);
      try {
        const res = await adminFetch('/api/admin-console?action=overview', authToken);
        const data = (await res.json()) as AdminOverviewData & { ok: boolean; error?: string };
        if (!res.ok || !data.ok) {
          if (res.status === 401) {
            setUnlocked(false);
            try {
              window.sessionStorage.removeItem(ADMIN_SESSION_KEY);
            } catch {
              /* ignore */
            }
          }
          throw new Error(data.error || `HTTP ${res.status}`);
        }
        setOverview(data);
        setUnlocked(true);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to load admin overview.');
      } finally {
        setLoading(false);
      }
    },
    [adminFetch]
  );

  const loadTelemetry = useCallback(
    async (authToken: string, arena: string, subj: string) => {
      setLoading(true);
      setError(null);
      try {
        const params = new URLSearchParams({ action: 'telemetry', limit: '100' });
        if (arena) params.set('arena', arena);
        if (subj.trim()) params.set('subjectId', subj.trim());
        const res = await adminFetch(`/api/admin-console?${params.toString()}`, authToken);
        const data = (await res.json()) as {
          ok: boolean;
          events?: TelemetryEventRow[];
          error?: string;
        };
        if (!res.ok || !data.ok) throw new Error(data.error || `HTTP ${res.status}`);
        setEvents(data.events || []);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to load telemetry events.');
      } finally {
        setLoading(false);
      }
    },
    [adminFetch]
  );

  const loadConsents = useCallback(
    async (authToken: string) => {
      setLoading(true);
      setError(null);
      try {
        const res = await adminFetch('/api/admin-console?action=consents', authToken);
        const data = (await res.json()) as {
          ok: boolean;
          consents?: ConsentRow[];
          error?: string;
        };
        if (!res.ok || !data.ok) throw new Error(data.error || `HTTP ${res.status}`);
        setConsents(data.consents || []);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to load consent ledger.');
      } finally {
        setLoading(false);
      }
    },
    [adminFetch]
  );

  useEffect(() => {
    if (!open || !token) return;
    void loadOverview(token);
  }, [open, token, loadOverview]);

  useEffect(() => {
    if (!open || !unlocked || !token) return;
    if (tab === 'telemetry') void loadTelemetry(token, arenaFilter, subjectFilter);
    if (tab === 'consents') void loadConsents(token);
  }, [open, unlocked, token, tab, arenaFilter, subjectFilter, loadTelemetry, loadConsents]);

  if (!open) return null;

  const handleUnlock = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = tokenInput.trim();
    if (!cleaned) return;
    try {
      window.sessionStorage.setItem(ADMIN_SESSION_KEY, cleaned);
    } catch {
      /* ignore */
    }
    setToken(cleaned);
    await loadOverview(cleaned);
  };

  const handleLock = () => {
    try {
      window.sessionStorage.removeItem(ADMIN_SESSION_KEY);
    } catch {
      /* ignore */
    }
    setToken('');
    setTokenInput('');
    setUnlocked(false);
    setOverview(null);
  };

  const handleRunProbe = async () => {
    if (!token) return;
    setLoading(true);
    setError(null);
    setStatusMsg(null);
    try {
      const res = await adminFetch('/api/admin-console', token, {
        method: 'POST',
        body: JSON.stringify({ action: 'run_diagnostics' }),
      });
      const data = (await res.json()) as { ok: boolean; probe?: DiagnosticsProbe; error?: string };
      if (!res.ok || !data.ok) throw new Error(data.error || `HTTP ${res.status}`);
      setProbe(data.probe ?? null);
      setStatusMsg(`Live D1 probe healthy (${data.probe?.d1LatencyMs ?? 0} ms).`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Diagnostics probe failed.');
    } finally {
      setLoading(false);
    }
  };

  const handleExport = async (format: 'jsonl' | 'csv') => {
    if (!token) return;
    setError(null);
    setStatusMsg(`Preparing anonymized ${format.toUpperCase()} research dataset...`);
    try {
      const params = new URLSearchParams({ action: 'export', format, limit: '5000' });
      if (arenaFilter) params.set('arena', arenaFilter);
      const res = await adminFetch(`/api/admin-console?${params.toString()}`, token);
      if (!res.ok) {
        throw new Error(`Export failed with HTTP ${res.status}`);
      }
      const blob = await res.blob();
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `nikash-tarka-telemetry-${new Date().toISOString().slice(0, 10)}.${format}`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.URL.revokeObjectURL(url);
      setStatusMsg(`Downloaded zero-PII research dataset (${format.toUpperCase()}).`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Dataset export failed.');
    }
  };

  const handleRequestConsent = async () => {
    if (!token || !consentTarget || consentReason.trim().length < 6) return;
    setLoading(true);
    setError(null);
    try {
      const res = await adminFetch('/api/admin-console', token, {
        method: 'POST',
        body: JSON.stringify({
          action: 'request_consent',
          subjectId: consentTarget,
          reason: consentReason.trim(),
        }),
      });
      const data = (await res.json()) as { ok: boolean; alreadyPending?: boolean; error?: string };
      if (!res.ok || !data.ok) throw new Error(data.error || `HTTP ${res.status}`);
      setStatusMsg(
        data.alreadyPending
          ? `A consent request is already pending for ${consentTarget.slice(0, 14)}...`
          : `Consent handshake sent to ${consentTarget.slice(0, 14)}...`
      );
      setConsentTarget(null);
      await loadOverview(token);
      await loadConsents(token);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to request consent.');
    } finally {
      setLoading(false);
    }
  };

  const handleRevokeConsent = async (requestId: number) => {
    if (!token) return;
    setLoading(true);
    setError(null);
    try {
      const res = await adminFetch('/api/admin-console', token, {
        method: 'POST',
        body: JSON.stringify({ action: 'revoke_consent', requestId }),
      });
      const data = (await res.json()) as { ok: boolean; error?: string };
      if (!res.ok || !data.ok) throw new Error(data.error || `HTTP ${res.status}`);
      setStatusMsg(`Consent #${requestId} revoked and disclosed profile wiped.`);
      await loadConsents(token);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to revoke consent.');
    } finally {
      setLoading(false);
    }
  };

  const clientTraces = getRecentTraces().slice(-8).reverse();

  return (
    <div className="fixed inset-0 z-[74] flex items-center justify-center bg-black/80 backdrop-blur-sm p-4">
      <div className="w-full max-w-5xl max-h-[90vh] flex flex-col rounded-xl border border-[#1E293B] bg-[#0F172A] text-slate-200 shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="px-4 py-3 border-b border-[#1E293B] bg-[#0B1120] flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-4 w-4 text-[#14B8A6]" />
            <h2 className="text-sm font-semibold text-white">
              Nikash Tarka Admin Console &amp; Telemetry Diagnostics
            </h2>
            <span className="hidden sm:inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-mono border border-amber-500/35 bg-amber-500/10 text-amber-300">
              Admin-Blind Privacy Enforced
            </span>
          </div>

          <div className="flex items-center gap-1.5">
            {unlocked && (
              <button
                type="button"
                onClick={handleLock}
                title="Lock Admin Console and clear session token"
                className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-[#1E293B] bg-[#111827] text-[11px] font-mono text-slate-300 hover:border-rose-500/50 hover:text-rose-300 transition"
              >
                <Lock className="h-3 w-3" />
                Lock
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close admin console"
              className="p-1.5 rounded-md border border-[#1E293B] bg-[#111827] text-slate-400 hover:text-white transition"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        {/* Auth Gate */}
        {!unlocked ? (
          <form onSubmit={(e) => void handleUnlock(e)} className="p-8 max-w-md mx-auto w-full space-y-4">
            <div className="flex items-center gap-2 text-slate-200">
              <KeyRound className="h-5 w-5 text-[#F59E0B]" />
              <h3 className="text-sm font-semibold">Authenticate Admin Session</h3>
            </div>
            <p className="text-xs text-slate-400 leading-relaxed">
              Enter your <code className="text-teal-300">ADMIN_CONSOLE_TOKEN</code> secret. Your token is
              kept only in <code className="text-slate-300">sessionStorage</code> for this browser tab.
            </p>
            <input
              type="password"
              value={tokenInput}
              onChange={(e) => setTokenInput(e.target.value)}
              placeholder="Paste ADMIN_CONSOLE_TOKEN..."
              autoFocus
              className="w-full rounded-lg border border-[#1E293B] bg-[#0B1120] px-3 py-2 text-xs font-mono text-white focus:border-[#14B8A6] focus:outline-none"
            />
            {error && (
              <div className="rounded-lg border border-rose-500/40 bg-rose-500/10 p-2.5 text-xs font-mono text-rose-300">
                {error}
              </div>
            )}
            <button
              type="submit"
              disabled={loading || !tokenInput.trim()}
              className="w-full py-2 rounded-lg text-xs font-semibold text-white bg-gradient-to-r from-[#D94E2A] via-[#EA580C] to-[#D97706] hover:brightness-110 transition disabled:opacity-50"
            >
              {loading ? 'Verifying...' : 'Unlock Admin Console'}
            </button>
          </form>
        ) : (
          <>
            {/* Tabs & Quick Actions */}
            <div className="px-4 py-2 border-b border-[#1E293B] bg-[#0B1120]/60 flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-mono">
                {(
                  [
                    ['overview', 'Overview & Diagnostics'],
                    ['learners', 'Learners (Anonymized)'],
                    ['telemetry', 'Telemetry & Export'],
                    ['consents', 'Consent Ledger'],
                  ] as Array<[AdminTab, string]>
                ).map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setTab(id)}
                    className={`px-2.5 py-1 rounded-md border transition ${
                      tab === id
                        ? 'border-[#14B8A6] bg-teal-500/15 text-[#14B8A6]'
                        : 'border-[#1E293B] bg-[#111827] text-slate-300 hover:border-slate-600'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => void handleRunProbe()}
                  disabled={loading}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-mono border border-teal-500/40 bg-teal-500/10 text-[#14B8A6] hover:bg-teal-500/20 transition disabled:opacity-50"
                >
                  <Activity className="h-3 w-3" />
                  Run Live Probe
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (tab === 'telemetry') void loadTelemetry(token, arenaFilter, subjectFilter);
                    else if (tab === 'consents') void loadConsents(token);
                    else void loadOverview(token);
                  }}
                  disabled={loading}
                  className="p-1.5 rounded-md border border-[#1E293B] bg-[#111827] text-slate-300 hover:text-white transition"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
                </button>
              </div>
            </div>

            {/* Status / Error Banner */}
            {(error || statusMsg) && (
              <div className="px-4 pt-3">
                {error && (
                  <div className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs font-mono text-rose-200">
                    {error}
                  </div>
                )}
                {statusMsg && !error && (
                  <div className="rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-3 py-2 text-xs font-mono text-emerald-200">
                    {statusMsg}
                  </div>
                )}
              </div>
            )}

            {/* Main Content */}
            <div className="flex-1 overflow-auto p-4 space-y-4">
              {tab === 'overview' && overview && (
                <>
                  {/* KPI Cards */}
                  <div className="grid grid-cols-2 md:grid-cols-4 gap-3 font-mono">
                    <div className="rounded-lg border border-[#1E293B] bg-[#0B1120] p-3">
                      <div className="text-[10px] text-slate-400">ANONYMIZED LEARNERS</div>
                      <div className="text-xl font-bold text-white mt-1">
                        {overview.diagnostics.counts.learners}
                      </div>
                      <div className="text-[10px] text-emerald-400 mt-0.5">
                        {overview.diagnostics.counts.activeLast24h} active in 24h
                      </div>
                    </div>
                    <div className="rounded-lg border border-[#1E293B] bg-[#0B1120] p-3">
                      <div className="text-[10px] text-slate-400">TELEMETRY EVENTS</div>
                      <div className="text-xl font-bold text-white mt-1">
                        {overview.diagnostics.counts.telemetryEvents}
                      </div>
                      <div className="text-[10px] text-slate-400 mt-0.5">Research dataset rows</div>
                    </div>
                    <div className="rounded-lg border border-[#1E293B] bg-[#0B1120] p-3">
                      <div className="text-[10px] text-slate-400">D1 EDGE LATENCY</div>
                      <div className="text-xl font-bold text-[#14B8A6] mt-1">
                        {overview.diagnostics.dbLatencyMs} ms
                      </div>
                      <div className="text-[10px] text-emerald-400 mt-0.5">SQLite binding healthy</div>
                    </div>
                    <div className="rounded-lg border border-[#1E293B] bg-[#0B1120] p-3">
                      <div className="text-[10px] text-slate-400">PENDING CONSENTS</div>
                      <div className="text-xl font-bold text-[#F59E0B] mt-1">
                        {overview.diagnostics.counts.pendingConsents}
                      </div>
                      <div className="text-[10px] text-slate-400 mt-0.5">Awaiting learner approval</div>
                    </div>
                  </div>

                  {/* Live Probe Output */}
                  {probe && (
                    <div className="rounded-lg border border-teal-500/35 bg-teal-500/10 p-3 font-mono text-[11px] space-y-1">
                      <div className="flex items-center gap-1.5 text-[#14B8A6] font-semibold">
                        <Database className="h-3.5 w-3.5" />
                        Live D1 Probe ({probe.d1LatencyMs} ms @ {probe.timestamp})
                      </div>
                      <div className="text-slate-300">
                        Tables: {probe.tablesPresent.join(', ')}
                      </div>
                    </div>
                  )}

                  {/* Arena Stats & Top Mistake Tags */}
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div className="rounded-lg border border-[#1E293B] bg-[#0B1120] p-3 space-y-2">
                      <h3 className="text-xs font-semibold text-white">Arena Telemetry Breakdown</h3>
                      {overview.arenaStats.length === 0 ? (
                        <p className="text-xs text-slate-500 font-mono">No arena events recorded yet.</p>
                      ) : (
                        <table className="w-full text-[11px] font-mono">
                          <thead>
                            <tr className="text-slate-400 border-b border-[#1E293B]">
                              <th className="py-1 text-left">Arena</th>
                              <th className="py-1 text-right">Events</th>
                              <th className="py-1 text-right">Pass Rate</th>
                              <th className="py-1 text-right">Avg ms</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-[#1E293B]/60">
                            {overview.arenaStats.map((row) => {
                              const rate =
                                row.total_events > 0
                                  ? Math.round((row.passed_events / row.total_events) * 100)
                                  : 0;
                              return (
                                <tr key={row.arena}>
                                  <td className="py-1.5 text-slate-200">{row.arena}</td>
                                  <td className="py-1.5 text-right">{row.total_events}</td>
                                  <td className="py-1.5 text-right text-emerald-300">{rate}%</td>
                                  <td className="py-1.5 text-right text-slate-400">
                                    {row.avg_latency_ms ?? 0}
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      )}
                    </div>

                    <div className="rounded-lg border border-[#1E293B] bg-[#0B1120] p-3 space-y-2">
                      <h3 className="text-xs font-semibold text-white">Top Recurring Mistake Tags</h3>
                      {overview.topMistakeTags.length === 0 ? (
                        <p className="text-xs text-slate-500 font-mono">No mistake tags logged yet.</p>
                      ) : (
                        <div className="flex flex-wrap gap-1.5">
                          {overview.topMistakeTags.map((item) => (
                            <span
                              key={item.tag}
                              className="px-2 py-0.5 rounded-md border border-amber-500/35 bg-amber-500/10 text-amber-200 font-mono text-[10px]"
                            >
                              {item.tag} ({item.count})
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Client NetworkTap Diagnostics Ring Buffer */}
                  <div className="rounded-lg border border-[#1E293B] bg-[#0B1120] p-3 space-y-2">
                    <h3 className="text-xs font-semibold text-white">
                      Recent Client AI / API Traces (Local Browser Ring Buffer)
                    </h3>
                    {clientTraces.length === 0 ? (
                      <p className="text-xs text-slate-500 font-mono">
                        No client API traces captured in this browser session yet.
                      </p>
                    ) : (
                      <div className="space-y-1 font-mono text-[10px]">
                        {clientTraces.map((tr) => (
                          <div
                            key={tr.id}
                            className="flex flex-wrap items-center justify-between gap-2 px-2 py-1 rounded bg-[#111827] border border-[#1E293B]"
                          >
                            <span className={tr.ok ? 'text-emerald-300' : 'text-rose-300'}>
                              [{tr.status || 'ERR'}] {tr.surface} • {tr.endpoint}
                            </span>
                            <span className="text-slate-400">
                              {tr.model || 'n/a'} • {tr.latencyMs}ms
                              {tr.errorSummary ? ` • ${tr.errorSummary.slice(0, 70)}` : ''}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </>
              )}

              {tab === 'learners' && overview && (
                <div className="space-y-3">
                  {consentTarget && (
                    <div className="rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 space-y-2">
                      <div className="flex items-center gap-1.5 text-xs font-semibold text-amber-200">
                        <ShieldAlert className="h-4 w-4 text-[#F59E0B]" />
                        Request Voluntary Identity Disclosure for {consentTarget}
                      </div>
                      <input
                        type="text"
                        value={consentReason}
                        onChange={(e) => setConsentReason(e.target.value)}
                        placeholder="State clearly why you are requesting access..."
                        className="w-full rounded-md border border-[#1E293B] bg-[#0B1120] px-2.5 py-1.5 text-xs text-white"
                      />
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => void handleRequestConsent()}
                          disabled={loading}
                          className="px-3 py-1 rounded-md text-xs font-semibold bg-[#D94E2A] text-white hover:brightness-110"
                        >
                          Send Consent Prompt
                        </button>
                        <button
                          type="button"
                          onClick={() => setConsentTarget(null)}
                          className="px-3 py-1 rounded-md text-xs border border-[#1E293B] text-slate-300"
                        >
                          Cancel
                        </button>
                      </div>
                    </div>
                  )}

                  <table className="w-full text-left border-collapse text-xs font-mono">
                    <thead>
                      <tr className="border-b border-[#1E293B] text-[10px] text-slate-400 uppercase">
                        <th className="py-2 pr-2">Subject ID (Blind)</th>
                        <th className="py-2 px-2">Handle / Locale</th>
                        <th className="py-2 px-2">Pattern</th>
                        <th className="py-2 px-2 text-right">Score</th>
                        <th className="py-2 pl-2 text-right">Privacy Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#1E293B]/60 text-[11px]">
                      {overview.recentLearners.map((l) => (
                        <tr key={l.subject_id} className="hover:bg-[#111827]/70">
                          <td className="py-2 pr-2 text-slate-300">
                            {l.subject_id.slice(0, 16)}…
                          </td>
                          <td className="py-2 px-2">
                            <span className="text-white">{l.public_handle}</span>
                            <span className="text-slate-500 ml-1.5">
                              ({l.locale_country}/{l.locale_region})
                            </span>
                          </td>
                          <td className="py-2 px-2 text-slate-400 text-[10px]">
                            {l.pattern_signature}
                          </td>
                          <td className="py-2 px-2 text-right text-[#F59E0B] font-bold">
                            {Number(l.final_score).toFixed(2)}
                          </td>
                          <td className="py-2 pl-2 text-right space-x-1.5">
                            <button
                              type="button"
                              onClick={() => {
                                setSubjectFilter(l.subject_id);
                                setTab('telemetry');
                              }}
                              className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-[#1E293B] bg-[#111827] text-[10px] text-slate-300 hover:text-white"
                            >
                              <Eye className="h-3 w-3" />
                              Events
                            </button>
                            <button
                              type="button"
                              onClick={() => setConsentTarget(l.subject_id)}
                              className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-amber-500/40 bg-amber-500/10 text-[10px] text-amber-300 hover:bg-amber-500/20"
                            >
                              <UserCheck className="h-3 w-3" />
                              {l.consent_status ? `Consent: ${l.consent_status}` : 'Request ID'}
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              {tab === 'telemetry' && (
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <select
                        value={arenaFilter}
                        onChange={(e) => setArenaFilter(e.target.value)}
                        className="rounded-md border border-[#1E293B] bg-[#111827] px-2 py-1 text-xs font-mono text-slate-200"
                      >
                        <option value="">All Arenas</option>
                        <option value="arena_1_bare_metal">Arena 1 (Bare-Metal)</option>
                        <option value="arena_2_hallucination">Arena 2 (Hallucination)</option>
                        <option value="arena_3_guardrail">Arena 3 (Guardrails)</option>
                      </select>
                      <input
                        type="text"
                        value={subjectFilter}
                        onChange={(e) => setSubjectFilter(e.target.value)}
                        placeholder="Filter by subj_..."
                        className="w-48 rounded-md border border-[#1E293B] bg-[#111827] px-2 py-1 text-xs font-mono text-white"
                      />
                    </div>

                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => void handleExport('jsonl')}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-mono border border-teal-500/40 bg-teal-500/10 text-[#14B8A6] hover:bg-teal-500/20"
                      >
                        <Download className="h-3.5 w-3.5" />
                        Export JSONL
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleExport('csv')}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-mono border border-amber-500/40 bg-amber-500/10 text-amber-300 hover:bg-amber-500/20"
                      >
                        <Download className="h-3.5 w-3.5" />
                        Export CSV
                      </button>
                    </div>
                  </div>

                  <table className="w-full text-left border-collapse text-[11px] font-mono">
                    <thead>
                      <tr className="border-b border-[#1E293B] text-[10px] text-slate-400 uppercase">
                        <th className="py-1.5 pr-2">Time</th>
                        <th className="py-1.5 px-2">Subject</th>
                        <th className="py-1.5 px-2">Arena / Event</th>
                        <th className="py-1.5 px-2">Result</th>
                        <th className="py-1.5 pl-2">Mistake Tags</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#1E293B]/60">
                      {events.map((ev) => (
                        <tr key={ev.id} className="hover:bg-[#111827]/70">
                          <td className="py-1.5 pr-2 text-slate-500 whitespace-nowrap">
                            {ev.created_at}
                          </td>
                          <td className="py-1.5 px-2 text-slate-300">
                            {ev.subject_id.slice(0, 12)}…
                          </td>
                          <td className="py-1.5 px-2 text-white">
                            {ev.arena} • <span className="text-slate-400">{ev.event_type}</span>
                          </td>
                          <td className="py-1.5 px-2">
                            <span
                              className={
                                ev.passed === 1 ? 'text-emerald-300' : 'text-rose-300'
                              }
                            >
                              {ev.passed === 1 ? 'PASS' : 'FAIL'} ({ev.latency_ms}ms)
                            </span>
                          </td>
                          <td className="py-1.5 pl-2 text-amber-200 text-[10px]">
                            {ev.mistake_tags_json}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              {tab === 'consents' && (
                <div className="space-y-2">
                  {consents.length === 0 ? (
                    <p className="text-xs font-mono text-slate-500 py-6 text-center">
                      No identity consent requests have been sent yet.
                    </p>
                  ) : (
                    consents.map((c) => (
                      <div
                        key={c.id}
                        className="rounded-lg border border-[#1E293B] bg-[#0B1120] p-3 font-mono text-[11px] flex flex-wrap items-start justify-between gap-3"
                      >
                        <div className="space-y-1">
                          <div className="flex items-center gap-2">
                            <span className="text-white font-semibold">
                              {c.public_handle || c.subject_id.slice(0, 16)}
                            </span>
                            <span className="text-slate-500">({c.subject_id.slice(0, 14)}…)</span>
                            <span
                              className={`px-1.5 py-0.5 rounded text-[10px] uppercase ${
                                c.status === 'granted'
                                  ? 'bg-emerald-500/15 text-emerald-300'
                                  : c.status === 'pending'
                                    ? 'bg-amber-500/15 text-amber-300'
                                    : 'bg-slate-700/40 text-slate-400'
                              }`}
                            >
                              {c.status}
                            </span>
                          </div>
                          <div className="text-slate-400">Reason: {c.reason}</div>
                          {c.status === 'granted' && c.disclosedProfile && (
                            <div className="rounded border border-emerald-500/35 bg-emerald-500/10 px-2.5 py-1.5 text-emerald-200 mt-1">
                              Disclosed Profile — Name: {c.disclosedProfile.name || '—'} • Email:{' '}
                              {c.disclosedProfile.email || '—'}
                              {c.disclosedProfile.note ? ` • Note: ${c.disclosedProfile.note}` : ''}
                            </div>
                          )}
                        </div>

                        {c.status === 'granted' && (
                          <button
                            type="button"
                            onClick={() => void handleRevokeConsent(c.id)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-rose-500/40 bg-rose-500/10 text-rose-300 hover:bg-rose-500/20 text-[10px]"
                          >
                            <UserX className="h-3 w-3" />
                            Revoke &amp; Wipe PII
                          </button>
                        )}
                      </div>
                    ))
                  )}
                </div>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
}