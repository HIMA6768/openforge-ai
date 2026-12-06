import { useEffect, useState } from 'react';
import { Lock, ShieldAlert, UserCheck, UserX } from 'lucide-react';
import {
  getLatestPendingConsent,
  respondToConsentRequest,
  type PendingConsentRequest,
} from '@/telemetry/telemetryClient';

export default function ConsentRequestModal() {
  const [request, setRequest] = useState<PendingConsentRequest | null>(() =>
    getLatestPendingConsent()
  );
  const [name, setName] = useState<string>('');
  const [email, setEmail] = useState<string>('');
  const [note, setNote] = useState<string>('');
  const [submitting, setSubmitting] = useState<boolean>(false);

  useEffect(() => {
    const handler = (event: Event) => {
      const custom = event as CustomEvent<PendingConsentRequest | null>;
      setRequest(custom.detail ?? null);
    };
    window.addEventListener('nikash-consent-request', handler);
    return () => window.removeEventListener('nikash-consent-request', handler);
  }, []);

  if (!request) return null;

  const handleDecision = async (decision: 'granted' | 'denied') => {
    setSubmitting(true);
    await respondToConsentRequest(
      request.id,
      decision,
      decision === 'granted'
        ? {
            name: name.trim() || undefined,
            email: email.trim() || undefined,
            note: note.trim() || undefined,
          }
        : undefined
    );
    setSubmitting(false);
    setRequest(null);
    setName('');
    setEmail('');
    setNote('');
  };

  return (
    <div className="fixed inset-0 z-[76] flex items-center justify-center bg-black/80 backdrop-blur-sm p-4">
      <div className="w-full max-w-md rounded-xl border border-amber-500/40 bg-[#0F172A] text-slate-200 shadow-2xl overflow-hidden">
        <div className="px-4 py-3 border-b border-[#1E293B] bg-[#0B1120] flex items-center gap-2">
          <Lock className="h-4 w-4 text-[#F59E0B] shrink-0" />
          <h2 className="text-sm font-semibold text-white">
            Optional Identity Disclosure Request
          </h2>
        </div>

        <div className="p-4 space-y-3 text-xs leading-relaxed">
          <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 flex items-start gap-2 text-amber-200">
            <ShieldAlert className="h-4 w-4 shrink-0 mt-0.5 text-[#F59E0B]" />
            <div>
              <p className="font-semibold">Admin Reason:</p>
              <p className="text-[11px] mt-0.5">{request.reason}</p>
            </div>
          </div>

          <p className="text-[11px] text-slate-400">
            Your Nikash Tarka telemetry is strictly anonymous by default. You may decline and
            remain completely anonymous, or optionally share contact details below.
          </p>

          <div className="space-y-2">
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Your Name (optional)"
              className="w-full rounded-md border border-[#1E293B] bg-[#0B1120] px-2.5 py-1.5 text-xs text-white focus:border-[#14B8A6] focus:outline-none"
            />
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="Email or Contact (optional)"
              className="w-full rounded-md border border-[#1E293B] bg-[#0B1120] px-2.5 py-1.5 text-xs text-white focus:border-[#14B8A6] focus:outline-none"
            />
            <input
              type="text"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Short note (optional)"
              className="w-full rounded-md border border-[#1E293B] bg-[#0B1120] px-2.5 py-1.5 text-xs text-white focus:border-[#14B8A6] focus:outline-none"
            />
          </div>
        </div>

        <div className="px-4 py-3 border-t border-[#1E293B] bg-[#0B1120] flex items-center justify-end gap-2">
          <button
            type="button"
            disabled={submitting}
            onClick={() => void handleDecision('denied')}
            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-medium border border-[#1E293B] bg-[#111827] text-slate-300 hover:text-white transition disabled:opacity-50"
          >
            <UserX className="h-3.5 w-3.5" />
            Decline (Stay Anonymous)
          </button>
          <button
            type="button"
            disabled={submitting}
            onClick={() => void handleDecision('granted')}
            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-semibold text-white bg-teal-600 hover:bg-teal-500 transition disabled:opacity-50"
          >
            <UserCheck className="h-3.5 w-3.5" />
            Grant Access
          </button>
        </div>
      </div>
    </div>
  );
}