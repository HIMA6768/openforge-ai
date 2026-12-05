import { useState } from 'react';
import { getLastDiagnosticBundle } from '@/diagnostics/autoHealer';
import { clearAllCircuits, getActiveCircuits } from '@/diagnostics/circuitBreaker';

export function DiagnosticBundleButton() {
  const [copied, setCopied] = useState(false);
  const [resetDone, setResetDone] = useState(false);

  const bundle = getLastDiagnosticBundle();
  const activeCircuits = getActiveCircuits();

  if (!bundle && activeCircuits.length === 0) return null;

  const handleCopy = async () => {
    const payload = bundle ?? {
      capturedAt: new Date().toISOString(),
      activeCircuits,
    };
    try {
      await navigator.clipboard.writeText(JSON.stringify(payload, null, 2));
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Fallback if clipboard API is restricted
      console.info('[Nikash Tarka Diagnostic Bundle]', payload);
    }
  };

  const handleResetCircuits = () => {
    clearAllCircuits();
    setResetDone(true);
    setTimeout(() => setResetDone(false), 2000);
  };

  return (
    <div className="inline-flex items-center gap-1.5">
      {bundle && (
        <button
          type="button"
          onClick={handleCopy}
          className="px-2 py-0.5 rounded border border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300 font-mono text-[10px] hover:bg-amber-500/20 transition"
          title={`Failure class: ${bundle.failureClass} (${bundle.surface})`}
        >
          {copied ? 'Copied Diagnostics' : `Copy Diagnostics (${bundle.failureClass})`}
        </button>
      )}
      {activeCircuits.length > 0 && (
        <button
          type="button"
          onClick={handleResetCircuits}
          className="px-2 py-0.5 rounded border border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300 font-mono text-[10px] hover:bg-slate-100 dark:hover:bg-slate-800 transition"
          title="Clear tripped model cooldowns"
        >
          {resetDone ? 'Circuits Cleared' : `Reset ${activeCircuits.length} Cooldown(s)`}
        </button>
      )}
    </div>
  );
}