import { useState } from 'react';
import {
  Award,
  Check,
  CheckCircle2,
  Cloud,
  CloudOff,
  Copy,
  Download,
  FileCheck2,
  Lock,
  LogIn,
  LogOut,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  UserPlus,
  XCircle,
} from 'lucide-react';
import { useWorkspace } from '@/context/WorkspaceContext';
import type { IntegrityReceipt, IntegrityVerifyResult } from '@/types/ledger';

type LedgerSubTab = 'receipts' | 'verifier' | 'cloud';

function arenaDisplayLabel(arena: IntegrityReceipt['claim']['arena']): string {
  switch (arena) {
    case 'arena_1_bare_metal':
      return 'Arena 1 • Bare-Metal';
    case 'arena_2_hallucination_lab':
      return 'Arena 2 • Hallucination Lab';
    case 'arena_3_guardrails':
      return 'Arena 3 • Guardrails';
  }
}

export default function IntegrityLedgerPanel() {
  const {
    receipts,
    isSigningReceipt,
    learnerHandle,
    setLearnerHandle,
    activeChallenge,
    arenaScore,
    activeGuardrailChallenge,
    guardrailAuditScore,
    signCurrentMissionReceipt,
    verifyIntegrityReceipt,
    supabaseConfigured,
    cloudUser,
    cloudSyncStatus,
    cloudSyncMessage,
    signInCloud,
    signUpCloud,
    signOutCloud,
    syncLedgerWithCloud,
    pushToast,
  } = useWorkspace();

  const [subTab, setSubTab] = useState<LedgerSubTab>('receipts');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [cardVerifyMap, setCardVerifyMap] = useState<Record<string, IntegrityVerifyResult>>({});

  // Tamper Verifier state
  const [verifierInput, setVerifierInput] = useState<string>('');
  const [isVerifying, setIsVerifying] = useState<boolean>(false);
  const [verifierResult, setVerifierResult] = useState<IntegrityVerifyResult | null>(null);

  // Supabase Auth form state
  const [authMode, setAuthMode] = useState<'signin' | 'signup'>('signin');
  const [email, setEmail] = useState<string>('');
  const [password, setPassword] = useState<string>('');
  const [authBusy, setAuthBusy] = useState<boolean>(false);
  const [authFeedback, setAuthFeedback] = useState<string | null>(null);

  const canSealCurrent = Boolean(
    (activeChallenge && arenaScore) || (activeGuardrailChallenge && guardrailAuditScore)
  );

  const handleCopyReceipt = async (receipt: IntegrityReceipt) => {
    try {
      await navigator.clipboard.writeText(JSON.stringify(receipt, null, 2));
      setCopiedId(receipt.receiptId);
      pushToast('pass', `Copied receipt ${receipt.receiptId} JSON.`);
      window.setTimeout(() => setCopiedId(null), 1800);
    } catch {
      pushToast('fail', 'Clipboard permission denied.');
    }
  };

  const handleDownloadReceipt = (receipt: IntegrityReceipt) => {
    const blob = new Blob([JSON.stringify(receipt, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `openforge-receipt-${receipt.receiptId}.json`;
    link.click();
    URL.revokeObjectURL(url);
    pushToast('pass', `Downloaded ${receipt.receiptId}.json`);
  };

  const handleVerifyCard = async (receipt: IntegrityReceipt) => {
    const res = await verifyIntegrityReceipt(receipt);
    setCardVerifyMap((prev) => ({ ...prev, [receipt.receiptId]: res }));
    pushToast(res.valid ? 'pass' : 'fail', res.reason);
  };

  const handleLoadIntoVerifier = (receipt: IntegrityReceipt, simulateTamper: boolean) => {
    const cloned: IntegrityReceipt = JSON.parse(JSON.stringify(receipt)) as IntegrityReceipt;
    if (simulateTamper) {
      cloned.claim.score = cloned.claim.score === 100 ? 99 : 100;
      cloned.claim.grade = cloned.claim.score === 100 ? 'S' : 'A';
    }
    setVerifierInput(JSON.stringify(cloned, null, 2));
    setVerifierResult(null);
    setSubTab('verifier');
  };

  const handleRunVerifier = async () => {
    if (!verifierInput.trim() || isVerifying) return;
    setIsVerifying(true);
    try {
      const parsed: unknown = JSON.parse(verifierInput);
      const res = await verifyIntegrityReceipt(parsed);
      setVerifierResult(res);
    } catch {
      setVerifierResult({
        valid: false,
        reason: 'Input is not valid JSON. Paste a complete OpenForge receipt JSON object.',
        verifiedAt: new Date().toISOString(),
      });
    } finally {
      setIsVerifying(false);
    }
  };

  const handleCloudAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim() || !password || authBusy) return;
    setAuthBusy(true);
    setAuthFeedback(null);
    try {
      if (authMode === 'signin') {
        const res = await signInCloud(email, password);
        if (!res.ok) {
          setAuthFeedback(res.error || 'Sign-in failed.');
        } else {
          setPassword('');
          setAuthFeedback('Signed in. Click Sync Now to merge cloud receipts.');
        }
      } else {
        const res = await signUpCloud(email, password);
        if (!res.ok) {
          setAuthFeedback(res.error || 'Sign-up failed.');
        } else {
          setPassword('');
          setAuthFeedback(res.message || 'Account created.');
        }
      }
    } finally {
      setAuthBusy(false);
    }
  };

  return (
    <div className="flex flex-col h-full min-h-0">
      {/* Top Sub-Tab Header */}
      <div className="px-3 py-2 border-b border-slate-200 dark:border-[#1E293B] bg-slate-50/70 dark:bg-[#0B1120]/70 flex flex-wrap items-center justify-between gap-2 shrink-0">
        <div className="inline-flex items-center rounded-md border border-slate-200 dark:border-[#1E293B] bg-white dark:bg-[#111827] p-0.5 text-[11px]">
          <button
            type="button"
            onClick={() => setSubTab('receipts')}
            className={`px-2 py-1 rounded font-medium inline-flex items-center gap-1 transition-colors ${
              subTab === 'receipts'
                ? 'bg-emerald-500/15 text-emerald-700 dark:text-[#10B981]'
                : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
            }`}
          >
            <FileCheck2 className="h-3 w-3" />
            Receipts ({receipts.length})
          </button>
          <button
            type="button"
            onClick={() => setSubTab('verifier')}
            className={`px-2 py-1 rounded font-medium inline-flex items-center gap-1 transition-colors ${
              subTab === 'verifier'
                ? 'bg-sky-500/15 text-sky-700 dark:text-[#0EA5E9]'
                : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
            }`}
          >
            <ShieldCheck className="h-3 w-3" />
            Tamper Verifier
          </button>
          <button
            type="button"
            onClick={() => setSubTab('cloud')}
            className={`px-2 py-1 rounded font-medium inline-flex items-center gap-1 transition-colors ${
              subTab === 'cloud'
                ? 'bg-teal-500/15 text-teal-700 dark:text-[#14B8A6]'
                : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
            }`}
          >
            {cloudUser ? <Cloud className="h-3 w-3" /> : <CloudOff className="h-3 w-3" />}
            Cloud Sync
          </button>
        </div>

        <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-emerald-500/10 text-emerald-700 dark:text-[#10B981] border border-emerald-500/20">
          HMAC-SHA256 • $0
        </span>
      </div>

      {/* TAB 1: SIGNED RECEIPTS */}
      {subTab === 'receipts' && (
        <div className="flex-1 min-h-0 overflow-y-auto p-3 space-y-3">
          {/* Seal Control Bar */}
          <div className="rounded-lg border border-slate-200 dark:border-[#1E293B] bg-slate-50/70 dark:bg-[#0B1120] p-3 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 flex-1 min-w-[180px]">
                <label className="text-[10px] font-mono uppercase text-slate-400 shrink-0">
                  Handle
                </label>
                <input
                  type="text"
                  value={learnerHandle}
                  onChange={(e) => setLearnerHandle(e.target.value)}
                  placeholder="openforge-engineer"
                  className="flex-1 rounded border border-slate-200 dark:border-[#1E293B] bg-white dark:bg-[#111827] px-2 py-1 text-xs font-mono text-slate-800 dark:text-slate-100 focus:outline-none focus:border-[#0EA5E9]"
                />
              </div>

              <button
                type="button"
                disabled={!canSealCurrent || isSigningReceipt}
                onClick={() => void signCurrentMissionReceipt()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium text-white bg-gradient-to-r from-[#0EA5E9] to-[#14B8A6] hover:brightness-110 transition disabled:opacity-40"
              >
                {isSigningReceipt ? (
                  <RefreshCw className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Lock className="h-3.5 w-3.5" />
                )}
                Seal Signed Receipt
              </button>
            </div>

            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              {canSealCurrent
                ? 'Ready: your scored Arena workspace will be hashed (SHA-256) and sealed with your server Private Integrity Vault.'
                : 'Score any Arena 1, 2, or 3 mission first to mint a tamper-evident HMAC-SHA256 Proof-of-Engineering receipt.'}
            </p>
          </div>

          {/* Receipt Cards */}
          {receipts.length === 0 ? (
            <div className="rounded-lg border border-dashed border-slate-300 dark:border-[#1E293B] p-6 text-center space-y-1.5">
              <Award className="h-6 w-6 mx-auto text-slate-400" />
              <p className="text-xs font-medium text-slate-700 dark:text-slate-200">
                No signed receipts yet
              </p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Complete any Arena mission and click Seal Signed Receipt to create a verifiable
                cryptographic credential.
              </p>
            </div>
          ) : (
            <div className="space-y-2.5">
              {receipts.map((receipt) => {
                const verifyStatus = cardVerifyMap[receipt.receiptId];
                const issuedLabel = new Date(receipt.claim.issuedAt).toLocaleString([], {
                  month: 'short',
                  day: 'numeric',
                  hour: '2-digit',
                  minute: '2-digit',
                });

                return (
                  <div
                    key={receipt.receiptId}
                    className="rounded-lg border border-slate-200 dark:border-[#1E293B] bg-white dark:bg-[#0B1120] p-3 space-y-2 text-xs"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="min-w-0">
                        <div className="font-semibold text-slate-900 dark:text-slate-100 truncate">
                          {receipt.claim.challengeTitle}
                        </div>
                        <div className="text-[10px] font-mono text-slate-400">
                          {arenaDisplayLabel(receipt.claim.arena)} • {receipt.claim.learnerHandle} •{' '}
                          {issuedLabel}
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5 font-mono shrink-0">
                        <span className="px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-700 dark:text-[#10B981] border border-emerald-500/30 font-bold">
                          Grade {receipt.claim.grade} • {receipt.claim.score}/100
                        </span>
                        {receipt.syncedToCloud && (
                          <span className="px-1.5 py-0.5 rounded bg-teal-500/10 text-teal-700 dark:text-[#14B8A6] border border-teal-500/20 text-[10px]">
                            Cloud
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-[10px] font-mono text-slate-500 dark:text-slate-400 bg-slate-50 dark:bg-[#111827] rounded p-2 border border-slate-200/70 dark:border-[#1E293B]">
                      <div className="truncate">
                        ID: <span className="text-slate-700 dark:text-slate-200">{receipt.receiptId}</span>
                      </div>
                      <div className="truncate">
                        Vault: <span className="text-slate-700 dark:text-slate-200">{receipt.vaultKeyId}</span>
                      </div>
                      <div className="truncate">
                        SHA-256:{' '}
                        <span className="text-slate-700 dark:text-slate-200">
                          {receipt.claim.workspaceHash.slice(0, 16)}...
                        </span>
                      </div>
                      <div className="truncate">
                        Sig:{' '}
                        <span className="text-slate-700 dark:text-slate-200">
                          {receipt.signature.slice(0, 16)}...
                        </span>
                      </div>
                    </div>

                    {verifyStatus && (
                      <div
                        className={`px-2.5 py-1.5 rounded border text-[11px] font-mono flex items-center gap-1.5 ${
                          verifyStatus.valid
                            ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-[#10B981]'
                            : 'border-rose-500/30 bg-rose-500/10 text-rose-700 dark:text-[#F43F5E]'
                        }`}
                      >
                        {verifyStatus.valid ? (
                          <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                        ) : (
                          <XCircle className="h-3.5 w-3.5 shrink-0" />
                        )}
                        <span className="truncate">{verifyStatus.reason}</span>
                      </div>
                    )}

                    <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                      <button
                        type="button"
                        onClick={() => void handleVerifyCard(receipt)}
                        className="inline-flex items-center gap-1 px-2 py-1 rounded text-[11px] font-mono border border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-[#10B981] hover:bg-emerald-500/20"
                      >
                        <ShieldCheck className="h-3 w-3" />
                        Verify
                      </button>
                      <button
                        type="button"
                        onClick={() => handleLoadIntoVerifier(receipt, true)}
                        className="inline-flex items-center gap-1 px-2 py-1 rounded text-[11px] font-mono border border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-[#F59E0B] hover:bg-amber-500/20"
                      >
                        <ShieldAlert className="h-3 w-3" />
                        Test Tamper
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleCopyReceipt(receipt)}
                        className="inline-flex items-center gap-1 px-2 py-1 rounded text-[11px] font-mono border border-slate-200 dark:border-[#1E293B] text-slate-600 dark:text-slate-300 hover:border-[#0EA5E9] hover:text-[#0EA5E9]"
                      >
                        {copiedId === receipt.receiptId ? (
                          <Check className="h-3 w-3 text-[#10B981]" />
                        ) : (
                          <Copy className="h-3 w-3" />
                        )}
                        {copiedId === receipt.receiptId ? 'Copied' : 'Copy JSON'}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDownloadReceipt(receipt)}
                        className="inline-flex items-center gap-1 px-2 py-1 rounded text-[11px] font-mono border border-slate-200 dark:border-[#1E293B] text-slate-600 dark:text-slate-300 hover:border-[#0EA5E9] hover:text-[#0EA5E9]"
                      >
                        <Download className="h-3 w-3" />
                        .json
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* TAB 2: LIVE TAMPER VERIFIER */}
      {subTab === 'verifier' && (
        <div className="flex-1 min-h-0 overflow-y-auto p-3 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
              Paste any receipt JSON to verify against your Private Integrity Vault
            </span>
            {receipts.length > 0 && (
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => handleLoadIntoVerifier(receipts[0], false)}
                  className="px-2 py-1 rounded text-[10px] font-mono border border-slate-200 dark:border-[#1E293B] text-slate-600 dark:text-slate-300 hover:border-[#0EA5E9] hover:text-[#0EA5E9]"
                >
                  Load Latest
                </button>
                <button
                  type="button"
                  onClick={() => handleLoadIntoVerifier(receipts[0], true)}
                  className="px-2 py-1 rounded text-[10px] font-mono border border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-[#F59E0B]"
                >
                  Load Tampered Copy
                </button>
              </div>
            )}
          </div>

          <textarea
            rows={9}
            spellCheck={false}
            value={verifierInput}
            onChange={(e) => setVerifierInput(e.target.value)}
            placeholder='{"receiptId":"rcpt_...","algorithm":"HMAC-SHA256","claim":{...},"signature":"..."}'
            className="w-full rounded-lg border border-slate-200 dark:border-[#1E293B] bg-slate-900 text-slate-100 font-mono text-[11px] p-3 focus:outline-none focus:border-[#0EA5E9]"
          />

          <button
            type="button"
            disabled={!verifierInput.trim() || isVerifying}
            onClick={() => void handleRunVerifier()}
            className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium text-white bg-gradient-to-r from-[#0EA5E9] to-[#14B8A6] hover:brightness-110 transition disabled:opacity-40"
          >
            {isVerifying ? (
              <RefreshCw className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <ShieldCheck className="h-3.5 w-3.5" />
            )}
            Verify HMAC-SHA256 Signature
          </button>

          {verifierResult && (
            <div
              className={`rounded-lg border p-3 text-xs font-mono space-y-1 ${
                verifierResult.valid
                  ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-800 dark:text-[#10B981]'
                  : 'border-rose-500/30 bg-rose-500/10 text-rose-800 dark:text-[#F43F5E]'
              }`}
            >
              <div className="font-bold flex items-center gap-1.5">
                {verifierResult.valid ? (
                  <CheckCircle2 className="h-4 w-4 shrink-0" />
                ) : (
                  <ShieldAlert className="h-4 w-4 shrink-0" />
                )}
                {verifierResult.valid ? 'AUTHENTIC RECEIPT' : 'TAMPER DETECTED / INVALID'}
              </div>
              <p className="text-[11px] leading-relaxed">{verifierResult.reason}</p>
            </div>
          )}
        </div>
      )}

      {/* TAB 3: ZERO-COST SUPABASE CLOUD SYNC */}
      {subTab === 'cloud' && (
        <div className="flex-1 min-h-0 overflow-y-auto p-3 space-y-3">
          <div className="rounded-lg border border-slate-200 dark:border-[#1E293B] bg-slate-50/70 dark:bg-[#0B1120] p-3 space-y-2 text-xs">
            <div className="flex items-center justify-between gap-2">
              <span className="font-semibold text-slate-800 dark:text-slate-100">
                Supabase Free Tier Cloud Sync
              </span>
              <span
                className={`px-1.5 py-0.5 rounded font-mono text-[10px] border uppercase ${
                  cloudSyncStatus === 'synced'
                    ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-[#10B981]'
                    : cloudSyncStatus === 'error'
                    ? 'border-rose-500/30 bg-rose-500/10 text-rose-700 dark:text-[#F43F5E]'
                    : 'border-slate-300 dark:border-slate-700 text-slate-500 dark:text-slate-400'
                }`}
              >
                {cloudSyncStatus}
              </span>
            </div>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
              {cloudSyncMessage}
            </p>
          </div>

          {!supabaseConfigured ? (
            <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 space-y-2 text-[11px] text-amber-800 dark:text-[#F59E0B]">
              <div className="font-semibold">Optional Cloud Sync Setup ($0.00/mo)</div>
              <ol className="list-decimal pl-4 space-y-1 leading-relaxed">
                <li>Run <code>supabase/schema.sql</code> inside your Supabase SQL Editor.</li>
                <li>
                  Add <code>VITE_SUPABASE_URL</code> and <code>VITE_SUPABASE_ANON_KEY</code> to
                  Cloudflare Pages Environment Variables (and local <code>.env.local</code>).
                </li>
                <li>Redeploy — local HMAC receipts continue working offline right now.</li>
              </ol>
            </div>
          ) : cloudUser ? (
            <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/5 p-3 space-y-3 text-xs">
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-[10px] font-mono uppercase text-slate-400">Signed In</div>
                  <div className="font-mono font-semibold text-slate-900 dark:text-slate-100 truncate">
                    {cloudUser.email}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => void signOutCloud()}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-mono border border-slate-200 dark:border-[#1E293B] text-slate-600 dark:text-slate-300 hover:border-rose-500/40 hover:text-[#F43F5E]"
                >
                  <LogOut className="h-3 w-3" />
                  Sign Out
                </button>
              </div>

              <button
                type="button"
                disabled={cloudSyncStatus === 'syncing'}
                onClick={() => void syncLedgerWithCloud()}
                className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium text-white bg-gradient-to-r from-[#0EA5E9] to-[#14B8A6] hover:brightness-110 transition disabled:opacity-50"
              >
                <RefreshCw
                  className={`h-3.5 w-3.5 ${cloudSyncStatus === 'syncing' ? 'animate-spin' : ''}`}
                />
                Sync Receipts &amp; Telemetry Now
              </button>
            </div>
          ) : (
            <form
              onSubmit={(e) => void handleCloudAuthSubmit(e)}
              className="rounded-lg border border-slate-200 dark:border-[#1E293B] bg-white dark:bg-[#0B1120] p-3 space-y-2.5"
            >
              <div className="inline-flex items-center rounded-md border border-slate-200 dark:border-[#1E293B] bg-slate-50 dark:bg-[#111827] p-0.5 text-[11px]">
                <button
                  type="button"
                  onClick={() => setAuthMode('signin')}
                  className={`px-2.5 py-1 rounded font-medium ${
                    authMode === 'signin'
                      ? 'bg-sky-500/15 text-sky-700 dark:text-[#0EA5E9]'
                      : 'text-slate-500 dark:text-slate-400'
                  }`}
                >
                  Sign In
                </button>
                <button
                  type="button"
                  onClick={() => setAuthMode('signup')}
                  className={`px-2.5 py-1 rounded font-medium ${
                    authMode === 'signup'
                      ? 'bg-sky-500/15 text-sky-700 dark:text-[#0EA5E9]'
                      : 'text-slate-500 dark:text-slate-400'
                  }`}
                >
                  Create Account
                </button>
              </div>

              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                className="w-full rounded-md border border-slate-200 dark:border-[#1E293B] bg-slate-50 dark:bg-[#111827] px-2.5 py-1.5 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:border-[#0EA5E9]"
              />
              <input
                type="password"
                required
                minLength={6}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Password (min 6 chars)"
                className="w-full rounded-md border border-slate-200 dark:border-[#1E293B] bg-slate-50 dark:bg-[#111827] px-2.5 py-1.5 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:border-[#0EA5E9]"
              />

              {authFeedback && (
                <p className="text-[11px] font-mono text-amber-600 dark:text-[#F59E0B]">
                  {authFeedback}
                </p>
              )}

              <button
                type="submit"
                disabled={authBusy}
                className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium text-white bg-gradient-to-r from-[#0EA5E9] to-[#14B8A6] hover:brightness-110 transition disabled:opacity-50"
              >
                {authBusy ? (
                  <RefreshCw className="h-3.5 w-3.5 animate-spin" />
                ) : authMode === 'signin' ? (
                  <LogIn className="h-3.5 w-3.5" />
                ) : (
                  <UserPlus className="h-3.5 w-3.5" />
                )}
                {authMode === 'signin' ? 'Sign In to Cloud Sync' : 'Create Free Account'}
              </button>
            </form>
          )}
        </div>
      )}
    </div>
  );
}