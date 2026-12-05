import { useEffect, useState } from 'react';
import {
  getGroqCooldownSnapshot,
  isGroqCooldownEnabled,
  setGroqCooldownEnabled,
} from '@/diagnostics/groqCooldown';
import type { ByokProvider } from '@/types/workbench';

interface ByokProviderGuideProps {
  provider: ByokProvider;
  model: string;
}

export function ByokProviderGuide({ provider, model }: ByokProviderGuideProps) {
  const [cooldownEnabled, setCooldownEnabled] = useState<boolean>(() => isGroqCooldownEnabled());
  const [snapshot, setSnapshot] = useState(() => getGroqCooldownSnapshot(model));

  useEffect(() => {
    const refresh = () => {
      setCooldownEnabled(isGroqCooldownEnabled());
      setSnapshot(getGroqCooldownSnapshot(model));
    };
    refresh();
    const timer = window.setInterval(refresh, 1000);
    window.addEventListener('nikash-groq-cooldown-update', refresh);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('nikash-groq-cooldown-update', refresh);
    };
  }, [model]);

  const handleToggleCooldown = () => {
    const next = !cooldownEnabled;
    setGroqCooldownEnabled(next);
    setCooldownEnabled(next);
  };

  return (
    <div className="space-y-2.5 rounded-lg border border-amber-900/15 dark:border-[#1E293B] bg-amber-50/40 dark:bg-[#0B1120]/80 p-3 text-[11px]">
      <div className="flex items-center justify-between gap-2">
        <span className="font-semibold text-slate-900 dark:text-white">
          Provider Comparison for Nikash Tarka
        </span>
        <span className="px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-700 dark:text-[#10B981] font-mono text-[10px]">
          Groq Recommended
        </span>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
        <div
          className={`rounded-md border p-2 space-y-1 ${
            provider === 'groq'
              ? 'border-emerald-500/50 bg-emerald-500/5'
              : 'border-slate-200 dark:border-slate-800'
          }`}
        >
          <div className="font-semibold text-emerald-800 dark:text-emerald-300">
            Groq Free Tier (Recommended)
          </div>
          <p className="text-slate-600 dark:text-slate-300">
            <strong>Strengths:</strong> Fast LPU inference (1–3s), strict JSON schema support, reliable across Arenas 1–3 &amp; Digibot.
          </p>
          <p className="text-slate-600 dark:text-slate-400">
            <strong>Weakness:</strong> Strict 8K TPM sliding window per model—back-to-back generations can hit HTTP 429 without pacing.
          </p>
        </div>

        <div
          className={`rounded-md border p-2 space-y-1 ${
            provider === 'openrouter'
              ? 'border-amber-500/50 bg-amber-500/5'
              : 'border-slate-200 dark:border-slate-800'
          }`}
        >
          <div className="font-semibold text-amber-800 dark:text-amber-300">
            OpenRouter Free Tier
          </div>
          <p className="text-slate-600 dark:text-slate-300">
            <strong>Strengths:</strong> 1-click OAuth setup and access to many experimental free models.
          </p>
          <p className="text-slate-600 dark:text-slate-400">
            <strong>Weakness:</strong> Shared upstream pools frequently fail with 429s, slow queues, or truncated JSON outputs.
          </p>
        </div>
      </div>

      {provider === 'groq' && (
        <div className="flex items-center justify-between gap-2 pt-1 border-t border-amber-900/10 dark:border-slate-800">
          <div className="space-y-0.5">
            <div className="font-medium text-slate-800 dark:text-slate-200">
              Groq Token Cooldown Mode (8K TPM Pacing)
            </div>
            <div className="text-[10px] font-mono text-slate-500 dark:text-slate-400">
              Window: {snapshot.usedTokensInWindow}/{snapshot.limitTokensPerMin} tok
              {snapshot.isCoolingDown ? ` • Cooling down (${snapshot.cooldownRemainingSec}s)` : ' • Ready'}
            </div>
          </div>
          <button
            type="button"
            onClick={handleToggleCooldown}
            className={`px-2.5 py-1 rounded-md font-mono text-[10px] font-semibold border transition ${
              cooldownEnabled
                ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-800 dark:text-[#10B981]'
                : 'border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-400'
            }`}
          >
            {cooldownEnabled ? 'Cooldown: ON' : 'Cooldown: OFF'}
          </button>
        </div>
      )}
    </div>
  );
}