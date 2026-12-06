import { useEffect, useState } from 'react';
import {
  Check,
  Copy,
  KeyRound,
  RotateCcw,
  ShieldCheck,
  User,
  X,
} from 'lucide-react';
import {
  flushTelemetryQueue,
  getOrCreateSubjectId,
  getPublicHandle,
  getRecoveryKey,
  restoreFromRecoveryKey,
  setPublicHandle,
} from '@/telemetry/telemetryClient';

export const IDENTITY_UPDATED_EVENT = 'nikash-identity-updated';

interface LearnerIdentityButtonProps {
  onClick: () => void;
}

/** Top-right Studio header pill showing the learner's active pseudonymous handle. */
export function LearnerIdentityButton({ onClick }: LearnerIdentityButtonProps) {
  const [handle, setHandle] = useState<string>('Learner');

  useEffect(() => {
    let active = true;
    const syncHandle = async () => {
      const id = await getOrCreateSubjectId();
      if (!active) return;
      setHandle(getPublicHandle(id));
    };

    void syncHandle();
    const onUpdated = () => {
      void syncHandle();
    };
    window.addEventListener(IDENTITY_UPDATED_EVENT, onUpdated);
    window.addEventListener('nikash-identity-restored', onUpdated);
    return () => {
      active = false;
      window.removeEventListener(IDENTITY_UPDATED_EVENT, onUpdated);
      window.removeEventListener('nikash-identity-restored', onUpdated);
    };
  }, []);

  return (
    <button
      type="button"
      onClick={onClick}
      title="Manage your pseudonymous Learner ID, handle, or Recovery Key"
      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[11px] font-mono border border-teal-500/35 bg-teal-500/10 text-[#14B8A6] hover:bg-teal-500/20 transition-colors max-w-[150px]"
    >
      <User className="h-3 w-3 shrink-0" />
      <span className="truncate">{handle}</span>
    </button>
  );
}

interface LearnerIdentityModalProps {
  open: boolean;
  onClose: () => void;
}

export default function LearnerIdentityModal({
  open,
  onClose,
}: LearnerIdentityModalProps) {
  const [subjectId, setSubjectId] = useState<string>('');
  const [handleInput, setHandleInput] = useState<string>('');
  const [savingHandle, setSavingHandle] = useState<boolean>(false);
  const [handleStatus, setHandleStatus] = useState<string | null>(null);

  const [copiedKey, setCopiedKey] = useState<boolean>(false);
  const [restoreInput, setRestoreInput] = useState<string>('');
  const [restoring, setRestoring] = useState<boolean>(false);
  const [recoveryMsg, setRecoveryMsg] = useState<{
    type: 'ok' | 'err';
    text: string;
  } | null>(null);

  useEffect(() => {
    if (!open) return;
    let active = true;
    setHandleStatus(null);
    setRecoveryMsg(null);
    void (async () => {
      const id = await getOrCreateSubjectId();
      if (!active) return;
      setSubjectId(id);
      setHandleInput(getPublicHandle(id));
    })();
    return () => {
      active = false;
    };
  }, [open]);

  if (!open) return null;

  const notifyIdentityChanged = () => {
    try {
      window.dispatchEvent(new CustomEvent(IDENTITY_UPDATED_EVENT));
    } catch {
      /* ignore */
    }
  };

  const handleSavePublicHandle = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = handleInput.trim();
    if (trimmed.length < 2) return;
    setSavingHandle(true);
    setHandleStatus(null);
    setPublicHandle(trimmed);
    notifyIdentityChanged();
    await flushTelemetryQueue();
    setSavingHandle(false);
    setHandleStatus('Handle updated and synced.');
  };

  const handleCopyRecoveryKey = async () => {
    setRecoveryMsg(null);
    const key = await getRecoveryKey();
    if (!key) {
      setRecoveryMsg({ type: 'err', text: 'Could not read local Recovery Key.' });
      return;
    }
    try {
      await navigator.clipboard.writeText(key);
      setCopiedKey(true);
      setRecoveryMsg({
        type: 'ok',
        text: 'Recovery Key copied. Store it offline—anyone with this key can reclaim your rank.',
      });
      window.setTimeout(() => setCopiedKey(false), 2500);
    } catch {
      setRecoveryMsg({
        type: 'err',
        text: `Clipboard blocked. Copy manually: ${key}`,
      });
    }
  };

  const handleRestoreKey = async () => {
    if (!restoreInput.trim()) return;
    setRestoring(true);
    setRecoveryMsg(null);

    const res = await restoreFromRecoveryKey(restoreInput);
    if (!res.ok || !res.subjectId) {
      setRestoring(false);
      setRecoveryMsg({
        type: 'err',
        text: res.error || 'Failed to restore Recovery Key.',
      });
      return;
    }

    const restoredId = res.subjectId;
    setSubjectId(restoredId);
    setRestoreInput('');

    // Pull existing D1 handle first so restoring on a wiped browser preserves it
    let existingHandle: string | undefined;
    try {
      const boardRes = await fetch(
        `/api/leaderboard?scope=global&limit=5&subjectId=${encodeURIComponent(restoredId)}`
      );
      if (boardRes.ok) {
        const board = (await boardRes.json()) as {
          callerStanding?: { publicHandle?: string } | null;
        };
        existingHandle = board.callerStanding?.publicHandle;
      }
    } catch {
      /* fall back to local handle */
    }

    if (existingHandle) {
      setPublicHandle(existingHandle);
      setHandleInput(existingHandle);
    } else {
      setHandleInput(getPublicHandle(restoredId));
    }

    notifyIdentityChanged();
    await flushTelemetryQueue();
    setRestoring(false);
    setRecoveryMsg({
      type: 'ok',
      text: existingHandle
        ? `Account reclaimed as ${existingHandle} (${restoredId.slice(0, 14)}…).`
        : `Switched to identity ${restoredId.slice(0, 14)}….`,
    });
  };

  return (
    <div className="fixed inset-0 z-[73] flex items-center justify-center bg-black/75 backdrop-blur-sm p-4">
      <div className="w-full max-w-md rounded-xl border border-[#1E293B] bg-[#0F172A] text-slate-200 shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="px-4 py-3 border-b border-[#1E293B] bg-[#0B1120] flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <User className="h-4 w-4 text-[#14B8A6]" />
            <h2 className="text-sm font-semibold text-white">
              Learner Identity &amp; Recovery
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close learner identity modal"
            className="p-1.5 rounded-md border border-[#1E293B] bg-[#111827] text-slate-400 hover:text-white transition"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>

        <div className="p-4 space-y-4 text-xs">
          {/* Pseudonymous ID Badge */}
          <div className="rounded-lg border border-[#1E293B] bg-[#0B1120] p-3 flex items-center justify-between gap-2 font-mono">
            <div>
              <div className="text-[10px] text-slate-400 uppercase">Pseudonymous Subject ID</div>
              <div className="text-[11px] text-white mt-0.5">
                {subjectId ? `${subjectId.slice(0, 22)}…` : 'Initializing…'}
              </div>
            </div>
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] border border-emerald-500/35 bg-emerald-500/10 text-emerald-300 shrink-0">
              <ShieldCheck className="h-3 w-3" />
              Zero PII
            </span>
          </div>

          {/* Public Handle Form */}
          <form onSubmit={(e) => void handleSavePublicHandle(e)} className="space-y-2">
            <label className="block text-[11px] font-mono text-slate-300">
              Public Leaderboard Handle
            </label>
            <div className="flex items-center gap-2">
              <input
                type="text"
                value={handleInput}
                onChange={(e) => setHandleInput(e.target.value)}
                maxLength={28}
                placeholder="Choose a pseudonymous handle"
                className="flex-1 rounded-md border border-[#1E293B] bg-[#0B1120] px-2.5 py-1.5 text-xs font-mono text-white focus:border-[#14B8A6] focus:outline-none"
              />
              <button
                type="submit"
                disabled={savingHandle || handleInput.trim().length < 2}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-md text-xs font-mono font-semibold bg-teal-600 text-white hover:bg-teal-500 transition disabled:opacity-50"
              >
                <Check className="h-3.5 w-3.5" />
                {savingHandle ? 'Saving…' : 'Save'}
              </button>
            </div>
            {handleStatus && (
              <p className="text-[11px] font-mono text-emerald-300">{handleStatus}</p>
            )}
          </form>

          <hr className="border-[#1E293B]" />

          {/* Zero-PII Recovery Key Backup & Restore */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 font-mono text-[11px] font-semibold text-white">
                <KeyRound className="h-3.5 w-3.5 text-[#F59E0B]" />
                Account Recovery Key
              </div>
              <button
                type="button"
                onClick={() => void handleCopyRecoveryKey()}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-mono border border-teal-500/40 bg-teal-500/10 text-[#14B8A6] hover:bg-teal-500/20 transition"
              >
                {copiedKey ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                {copiedKey ? 'Copied Key' : 'Copy Key'}
              </button>
            </div>

            <p className="text-[11px] text-slate-400 leading-relaxed">
              Save this key to reclaim your exact rank after clearing browser storage or on another device—no email or password required.
            </p>

            <div className="flex items-center gap-2">
              <input
                type="password"
                value={restoreInput}
                onChange={(e) => setRestoreInput(e.target.value)}
                placeholder="Paste ntk_rec_... key to reclaim account"
                className="flex-1 rounded-md border border-[#1E293B] bg-[#0B1120] px-2.5 py-1.5 text-[11px] font-mono text-white focus:border-[#F59E0B] focus:outline-none"
              />
              <button
                type="button"
                disabled={restoring || !restoreInput.trim()}
                onClick={() => void handleRestoreKey()}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-md text-[11px] font-mono font-semibold text-white bg-gradient-to-r from-[#D94E2A] to-[#D97706] hover:brightness-110 transition disabled:opacity-50 shrink-0"
              >
                <RotateCcw className="h-3 w-3" />
                {restoring ? 'Restoring…' : 'Reclaim'}
              </button>
            </div>

            {recoveryMsg && (
              <div
                className={`rounded-md border px-2.5 py-1.5 text-[11px] font-mono break-all ${
                  recoveryMsg.type === 'ok'
                    ? 'border-emerald-500/35 bg-emerald-500/10 text-emerald-300'
                    : 'border-rose-500/35 bg-rose-500/10 text-rose-300'
                }`}
              >
                {recoveryMsg.text}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}