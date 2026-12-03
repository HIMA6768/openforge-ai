import { useEffect, useState, type FormEvent } from 'react';
import {
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react';
import { useWorkspace } from '@/context/WorkspaceContext';
import type { ByokProvider } from '@/types/workbench';

interface ByokModalProps {
  open: boolean;
  onClose: () => void;
}

const DEFAULT_MODEL_BY_PROVIDER: Record<ByokProvider, string> = {
  groq: 'openai/gpt-oss-20b',
  openrouter: 'openrouter/free',
  custom: 'gpt-4o-mini',
};

export default function ByokModal({ open, onClose }: ByokModalProps) {
  const { byok, setByok, clearByok } = useWorkspace();

  const [provider, setProvider] = useState<ByokProvider>(byok.provider);
  const [apiKey, setApiKey] = useState<string>(byok.apiKey);
  const [model, setModel] = useState<string>(byok.model);
  const [customBaseUrl, setCustomBaseUrl] = useState<string>(byok.customBaseUrl);
  const [showKey, setShowKey] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setProvider(byok.provider);
    setApiKey(byok.apiKey);
    setModel(byok.model || DEFAULT_MODEL_BY_PROVIDER[byok.provider]);
    setCustomBaseUrl(byok.customBaseUrl);
    setShowKey(false);
    setError(null);
  }, [open, byok]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const handleProviderChange = (next: ByokProvider) => {
    setProvider(next);
    setModel(DEFAULT_MODEL_BY_PROVIDER[next]);
    setError(null);
  };

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    const trimmedKey = apiKey.trim();
    const trimmedModel = model.trim();
    const trimmedUrl = customBaseUrl.trim();

    if (trimmedKey.length < 8) {
      setError('Enter a valid API key (at least 8 characters).');
      return;
    }
    if (!trimmedModel) {
      setError('Enter a model ID to route requests to.');
      return;
    }
    if (provider === 'custom' && !trimmedUrl.startsWith('https://')) {
      setError('Custom OpenAI-compatible base URL must start with https://');
      return;
    }

    setByok({
      enabled: true,
      provider,
      apiKey: trimmedKey,
      model: trimmedModel,
      customBaseUrl: trimmedUrl,
    });
    onClose();
  };

  const handleClear = () => {
    clearByok();
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="byok-modal-title"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md rounded-xl border border-slate-200 dark:border-[#1E293B] bg-white dark:bg-[#111827] shadow-2xl overflow-hidden"
      >
        {/* Header */}
        <div className="px-4 py-3 border-b border-slate-200 dark:border-[#1E293B] flex items-center justify-between">
          <div className="flex items-center gap-2">
            <KeyRound className="h-4 w-4 text-[#0EA5E9]" />
            <h2 id="byok-modal-title" className="text-sm font-semibold">
              Optional Learner BYOK (Bring Your Own Key)
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close BYOK settings"
            className="p-1 rounded-md text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-4 space-y-4">
          {/* Privacy Guarantee */}
          <div className="rounded-lg border border-sky-500/20 bg-sky-500/5 p-3 text-xs leading-relaxed text-slate-600 dark:text-slate-300 flex items-start gap-2.5">
            <ShieldCheck className="h-4 w-4 text-[#0EA5E9] shrink-0 mt-0.5" />
            <span>
              <strong>Session-Only RAM Isolation:</strong> Your key stays strictly in browser memory
              and is forwarded per request via header—never written to localStorage, Supabase, or
              server logs. Refreshing the tab wipes it immediately.
            </span>
          </div>

          {/* Provider Selector */}
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
              Provider
            </label>
            <div className="grid grid-cols-3 gap-2">
              {(['groq', 'openrouter', 'custom'] as const).map((option) => (
                <button
                  key={option}
                  type="button"
                  onClick={() => handleProviderChange(option)}
                  className={`px-2.5 py-2 rounded-lg text-xs font-medium border capitalize transition-colors ${
                    provider === option
                      ? 'border-[#0EA5E9] bg-sky-500/10 text-sky-700 dark:text-[#0EA5E9]'
                      : 'border-slate-200 dark:border-[#1E293B] bg-slate-50 dark:bg-[#0B1120] text-slate-600 dark:text-slate-400 hover:border-slate-300 dark:hover:border-slate-600'
                  }`}
                >
                  {option}
                </button>
              ))}
            </div>
          </div>

          {/* API Key Input */}
          <div className="space-y-1.5">
            <label
              htmlFor="byok-api-key"
              className="text-xs font-medium text-slate-700 dark:text-slate-300"
            >
              API Key
            </label>
            <div className="relative">
              <input
                id="byok-api-key"
                type={showKey ? 'text' : 'password'}
                autoComplete="off"
                spellCheck={false}
                value={apiKey}
                onChange={(e) => setApiKey(e.target.value)}
                placeholder={
                  provider === 'groq'
                    ? 'gsk_...'
                    : provider === 'openrouter'
                    ? 'sk-or-v1-...'
                    : 'sk-...'
                }
                className="w-full rounded-lg border border-slate-200 dark:border-[#1E293B] bg-slate-50 dark:bg-[#0B1120] pl-3 pr-9 py-2 text-xs font-mono focus:outline-none focus:ring-2 focus:ring-[#0EA5E9]/40 focus:border-[#0EA5E9]"
              />
              <button
                type="button"
                onClick={() => setShowKey((prev) => !prev)}
                aria-label={showKey ? 'Hide API key' : 'Show API key'}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
              >
                {showKey ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
              </button>
            </div>
          </div>

          {/* Model ID */}
          <div className="space-y-1.5">
            <label
              htmlFor="byok-model-id"
              className="text-xs font-medium text-slate-700 dark:text-slate-300"
            >
              Model ID
            </label>
            <input
              id="byok-model-id"
              type="text"
              value={model}
              onChange={(e) => setModel(e.target.value)}
              placeholder="openai/gpt-oss-20b"
              className="w-full rounded-lg border border-slate-200 dark:border-[#1E293B] bg-slate-50 dark:bg-[#0B1120] px-3 py-2 text-xs font-mono focus:outline-none focus:ring-2 focus:ring-[#0EA5E9]/40 focus:border-[#0EA5E9]"
            />
          </div>

          {/* Custom Base URL */}
          {provider === 'custom' && (
            <div className="space-y-1.5">
              <label
                htmlFor="byok-base-url"
                className="text-xs font-medium text-slate-700 dark:text-slate-300"
              >
                OpenAI-Compatible Base URL (HTTPS)
              </label>
              <input
                id="byok-base-url"
                type="url"
                value={customBaseUrl}
                onChange={(e) => setCustomBaseUrl(e.target.value)}
                placeholder="https://api.example.com/v1"
                className="w-full rounded-lg border border-slate-200 dark:border-[#1E293B] bg-slate-50 dark:bg-[#0B1120] px-3 py-2 text-xs font-mono focus:outline-none focus:ring-2 focus:ring-[#0EA5E9]/40 focus:border-[#0EA5E9]"
              />
            </div>
          )}

          {error && (
            <div className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-600 dark:text-[#F43F5E]">
              {error}
            </div>
          )}

          {/* Actions */}
          <div className="pt-1 flex items-center justify-between gap-2">
            {byok.enabled ? (
              <button
                type="button"
                onClick={handleClear}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium text-rose-600 dark:text-[#F43F5E] border border-rose-500/30 hover:bg-rose-500/10 transition-colors"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Clear &amp; Use Trust Pool
              </button>
            ) : (
              <span className="inline-flex items-center gap-1 text-[11px] font-mono text-slate-400">
                <Lock className="h-3 w-3" />
                Zero DB Storage
              </span>
            )}

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="px-3 py-2 rounded-lg text-xs font-medium border border-slate-200 dark:border-[#1E293B] text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#1E293B]"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-3.5 py-2 rounded-lg text-xs font-medium text-white bg-gradient-to-r from-[#0EA5E9] to-[#14B8A6] hover:brightness-110 transition"
              >
                Activate Session BYOK
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}