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

  const tpmPct = Math.min(100, Math.round((snap.usedTokensInWindow / snap.limitTokensPerMin) * 100));
  const tpdPct = Math.min(100, Math.round((snap.usedTokensToday / snap.limitTokensPerDay) * 100));

  const tooltip = [
    `Groq Quotas (${snap.model})`,
    `• TPM: ${snap.usedTokensInWindow.toLocaleString()}/${snap.limitTokensPerMin.toLocaleString()} (60s)`,
    `• RPM: ${snap.usedRequestsInWindow}/${snap.limitRequestsPerMin} (60s)`,
    `• TPD: ${snap.usedTokensToday.toLocaleString()}/${snap.limitTokensPerDay.toLocaleString()} (UTC day)`,
    `• RPD: ${snap.usedRequestsToday}/${snap.limitRequestsPerDay} (UTC day)`,
    'Click to toggle Auto-Cooldown Pacing.',
  ].join('\n');

  return (
    <button
      type="button"
      onClick={() => setGroqCooldownEnabled(!snap.enabled)}
      title={tooltip}
      className={`hidden md:inline-flex items-center gap-1 px-2 py-1 rounded-md text-[10px] font-mono border transition ${
        snap.isDailyExhausted
          ? 'border-rose-500/50 bg-rose-500/15 text-rose-300'
          : snap.isCoolingDown
            ? 'border-amber-500/50 bg-amber-500/15 text-amber-300 animate-pulse'
            : snap.enabled
              ? 'border-teal-500/35 bg-teal-500/10 text-[#14B8A6]'
              : 'border-slate-700 text-slate-400'
      }`}
    >
      {snap.isDailyExhausted
        ? `Groq Daily Cap (${snap.limitingFactor.toUpperCase()})`
        : snap.isCoolingDown
          ? `Groq ${snap.limitingFactor.toUpperCase()} Cooldown: ${snap.cooldownRemainingSec}s`
          : snap.enabled
            ? `Groq TPM ${tpmPct}% • Day ${tpdPct}%`
            : 'Cooldown: OFF'}
    </button>
  );
}