import { useEffect, useState } from 'react';
import { Bot, Clock, ShieldAlert } from 'lucide-react';
import {
  getDiagnosticsPacingState,
  type DiagnosticsPacingState,
} from '@/diagnostics/groqCooldown';

export const AGENTIC_NOTICE_SEEN_KEY = 'nikash_agentic_notice_seen_v1';

interface AgenticNoticeModalProps {
  open: boolean;
  onClose: () => void;
}

export function AgenticNoticeModal({ open, onClose }: AgenticNoticeModalProps) {
  if (!open) return null;

  const handleAcknowledge = () => {
    try {
      window.sessionStorage.setItem(AGENTIC_NOTICE_SEEN_KEY, '1');
    } catch {
      // ignore storage errors
    }
    onClose();
  };

  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/70 backdrop-blur-sm p-4">
      <div className="w-full max-w-md rounded-xl border border-[#1E293B] bg-[#0F172A] text-slate-200 shadow-2xl overflow-hidden">
        <div className="px-4 py-3 border-b border-[#1E293B] bg-[#0B1120] flex items-center gap-2">
          <Bot className="h-4 w-4 text-[#F59E0B] shrink-0" />
          <h2 className="text-sm font-semibold text-white">
            Autonomous Agent-Driven Studio
          </h2>
        </div>

        <div className="p-4 space-y-3 text-xs leading-relaxed text-slate-300">
          <p>
            Nikash Tarka&apos;s coding arenas, verification gates, and Digibot tutor are
            powered in real time by <strong>autonomous AI agents</strong> running on your
            connected API key.
          </p>

          <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 flex items-start gap-2 text-amber-200">
            <ShieldAlert className="h-4 w-4 shrink-0 mt-0.5 text-[#F59E0B]" />
            <p className="text-[11px]">
              Because labs and critiques are generated live, agents may occasionally fail or
              pause briefly during <strong>Groq 8K TPM cooldowns</strong>. Built-in
              self-healing diagnostics will automatically pace, wait out cooldowns, and
              retry to deliver a verified lab.
            </p>
          </div>
        </div>

        <div className="px-4 py-3 border-t border-[#1E293B] bg-[#0B1120] flex justify-end">
          <button
            type="button"
            onClick={handleAcknowledge}
            className="px-3.5 py-1.5 rounded-lg text-xs font-semibold text-white bg-gradient-to-r from-[#D94E2A] via-[#EA580C] to-[#D97706] hover:brightness-110 transition"
          >
            Understood, Enter Studio
          </button>
        </div>
      </div>
    </div>
  );
}

export function DiagnosticsPacingToast() {
  const [pacing, setPacing] = useState<DiagnosticsPacingState | null>(() =>
    getDiagnosticsPacingState()
  );

  useEffect(() => {
    const handler = (event: Event) => {
      const custom = event as CustomEvent<DiagnosticsPacingState | null>;
      setPacing(custom.detail ?? getDiagnosticsPacingState());
    };
    window.addEventListener('nikash-diagnostics-pacing', handler);
    return () => window.removeEventListener('nikash-diagnostics-pacing', handler);
  }, []);

  if (!pacing || !pacing.active) return null;

  return (
    <div className="fixed bottom-4 right-4 z-[65] max-w-sm rounded-lg border border-teal-500/40 bg-[#0B1120]/95 backdrop-blur-md px-3.5 py-2.5 shadow-xl text-xs text-slate-200 flex items-start gap-2.5">
      <Clock className="h-4 w-4 text-[#14B8A6] shrink-0 mt-0.5 animate-pulse" />
      <div className="space-y-0.5">
        <div className="font-mono text-[11px] font-semibold text-[#14B8A6]">
          Auto-Diagnostics Pacing • {pacing.remainingSec}s (Cycle {pacing.attempt}/{pacing.maxAttempts})
        </div>
        <div className="text-[11px] text-slate-300 leading-snug">{pacing.message}</div>
      </div>
    </div>
  );
}