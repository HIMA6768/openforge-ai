import { useEffect, useState } from 'react';
import {
  getGroqCooldownSnapshot,
  setGroqCooldownEnabled,
} from '@/diagnostics/groqCooldown';

interface GroqCooldownBadgeProps {
  model: string;
}

export function GroqCooldownBadge({ model }: GroqCooldownBadgeProps) {
  const [snap, setSnap] = useState(() => getGroqCooldownSnapshot(model));

  useEffect(() => {
    const refresh = () => setSnap(getGroqCooldownSnapshot(model));
    refresh();
    const timer = window.setInterval(refresh, 1000);
    window.addEventListener('nikash-groq-cooldown-update', refresh);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('nikash-groq-cooldown-update', refresh);
    };
  }, [model]);

  return (
    <button
      type="button"
      onClick={() => setGroqCooldownEnabled(!snap.enabled)}
      title={`Groq Free Tier 8K TPM sliding window (${snap.usedTokensInWindow}/${snap.limitTokensPerMin} tokens). Click to toggle Token Cooldown Mode.`}
      className={`hidden md:inline-flex items-center gap-1 px-2 py-1 rounded-md text-[10px] font-mono border transition ${
        snap.isCoolingDown
          ? 'border-amber-500/50 bg-amber-500/15 text-amber-800 dark:text-amber-300 animate-pulse'
          : snap.enabled
            ? 'border-teal-500/35 bg-teal-500/10 text-teal-800 dark:text-[#14B8A6]'
            : 'border-slate-300 dark:border-slate-700 text-slate-500 dark:text-slate-400'
      }`}
    >
      {snap.isCoolingDown
        ? `Groq Cooldown: ${snap.cooldownRemainingSec}s`
        : snap.enabled
          ? `Groq TPM: ${Math.round((snap.usedTokensInWindow / snap.limitTokensPerMin) * 100)}%`
          : 'Cooldown: OFF'}
    </button>
  );
}