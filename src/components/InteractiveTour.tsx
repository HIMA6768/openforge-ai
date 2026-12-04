import { useCallback, useEffect, useState, type CSSProperties } from 'react';
import { ChevronLeft, ChevronRight, Compass, X } from 'lucide-react';

export const STUDIO_TOUR_SEEN_KEY = 'nikash_studio_tour_seen_v1';

export interface TourStep {
  target: string;
  title: string;
  body: string;
  placement?: 'bottom' | 'top' | 'left' | 'right' | 'center';
  fallbackSelector?: string;
  matchButtonText?: string[];
  matchPanelText?: string[];
}

const DEFAULT_STUDIO_STEPS: TourStep[] = [
  {
    target: '[data-tour="studio-workspace"]',
    title: 'Welcome to Nikash Tarka Studio',
    body: 'All Python code runs 100% inside your browser via Pyodide WebAssembly at $0 cost. Drag panel borders to resize or click tabs to switch views.',
    placement: 'center',
  },
  {
    target: '[data-tour="arena-syllabus"]',
    fallbackSelector: 'textarea[placeholder*="topic" i], input[placeholder*="topic" i], textarea[placeholder*="syllabus" i], input[placeholder*="syllabus" i]',
    matchButtonText: ['deduce mastery syllabus', 'generate syllabus', 'deduce'],
    title: 'Open-Ended Mastery Architect',
    body: 'Type any weak CS, ML, or security topic here to generate a guardrailed Python syllabus. Click any generated node to launch a Pre-Flight verified lab.',
    placement: 'right',
  },
  {
    target: '[data-tour="arena-offline"]',
    matchButtonText: ['offline'],
    title: 'Zero-API Offline Missions',
    body: 'Want to practice without waiting on AI rate limits? Click Offline to load pre-verified local missions instantly.',
    placement: 'right',
  },
  {
    target: '[data-tour="file-explorer"]',
    matchPanelText: ['file explorer', 'explorer', 'src/'],
    title: 'Multi-Folder File Explorer & Locked Tests',
    body: 'Edit your solution files under src/. Public sample tests (tests/test_train.py) are read-only, while hidden grading tests stay sealed out of view to prevent tampering.',
    placement: 'right',
  },
  {
    target: '[data-tour="studio-run"]',
    matchButtonText: ['run tests', 'kill switch'],
    title: 'Run Tests & 5.0s Kill Switch',
    body: 'Press Run Tests (or Ctrl+Enter) to execute your code against sample and hidden suites in-browser. Infinite loops auto-trigger the 5.0-second Kill Switch.',
    placement: 'bottom',
  },
  {
    target: '[data-tour="arena-submit"]',
    matchButtonText: ['submit & score', 'submit audit', 'submit solution'],
    title: 'Submit, Score & Seal Signed Receipt',
    body: 'Once your tests pass, click Submit & Score. Nikash Tarka verifies the SHA-256 test digest and lets you mint a tamper-proof HMAC-SHA256 receipt.',
    placement: 'right',
  },
  {
    target: '[data-tour="digibot-tutor"]',
    matchPanelText: ['digibot', 'ai relay', 'socratic'],
    title: 'Digibot Socratic Tutor',
    body: 'Stuck on a failing edge case? Ask Digibot for guided Socratic hints grounded in your actual test tracebacks—never raw spoiler dumps.',
    placement: 'left',
  },
  {
    target: '[data-tour="studio-byok"]',
    matchButtonText: ['byok'],
    title: 'Trust Pool & Session-Only BYOK',
    body: 'Free AI calls share a fair-use Trust Pool (10s cooldown). Plug in your own Groq or OpenRouter key here (kept strictly in RAM) for zero pool limits.',
    placement: 'bottom',
  },
  {
    target: '[data-tour="studio-tour-btn"]',
    matchButtonText: ['tour'],
    title: 'Replay Tour Anytime',
    body: 'Click Tour in the header whenever you want this spotlight walkthrough again, or Guide in the bottom-left for the 5-step handbook.',
    placement: 'bottom',
  },
];

interface Rect {
  top: number;
  left: number;
  width: number;
  height: number;
}

interface InteractiveTourProps {
  open: boolean;
  onClose: () => void;
  steps?: TourStep[];
}

function isVisibleElement(el: HTMLElement | null): el is HTMLElement {
  if (!el) return false;
  const r = el.getBoundingClientRect();
  return r.width > 0 && r.height > 0;
}

function findTourTarget(step: TourStep): HTMLElement | null {
  if (step.placement === 'center') return null;

  // 1. Primary explicit data-tour selector
  const primary = document.querySelector<HTMLElement>(step.target);
  if (isVisibleElement(primary)) return primary;

  // 2. Fallback CSS selector (e.g., syllabus input/textarea)
  if (step.fallbackSelector) {
    const candidates = document.querySelectorAll<HTMLElement>(step.fallbackSelector);
    for (const el of candidates) {
      if (isVisibleElement(el)) return el;
    }
  }

  // 3. Fallback button text match inside the Studio (excluding the tour dialog itself)
  if (step.matchButtonText && step.matchButtonText.length > 0) {
    const buttons = document.querySelectorAll<HTMLButtonElement>('button');
    for (const btn of buttons) {
      if (btn.closest('[data-tour-dialog="true"]')) continue;
      if (!isVisibleElement(btn)) continue;
      const label = (btn.textContent ?? '').trim().toLowerCase();
      if (step.matchButtonText.some((needle) => label.includes(needle))) {
        return btn;
      }
    }
  }

  // 4. Fallback panel tab/header match
  if (step.matchPanelText && step.matchPanelText.length > 0) {
    const main = document.querySelector<HTMLElement>('[data-tour="studio-workspace"]') ?? document.body;
    const nodes = main.querySelectorAll<HTMLElement>('button, h2, h3, span, div');
    for (const node of nodes) {
      if (node.closest('[data-tour-dialog="true"]')) continue;
      if (node.children.length > 2) continue;
      const text = (node.textContent ?? '').trim().toLowerCase();
      if (!text || text.length > 40) continue;
      if (step.matchPanelText.some((needle) => text.includes(needle))) {
        const panelBox =
          node.closest<HTMLElement>('[class*="overflow-hidden"][class*="flex-col"]') ??
          node.parentElement;
        if (isVisibleElement(panelBox)) return panelBox;
      }
    }
  }

  return null;
}

export default function InteractiveTour({
  open,
  onClose,
  steps = DEFAULT_STUDIO_STEPS,
}: InteractiveTourProps) {
  const [stepIndex, setStepIndex] = useState<number>(0);
  const [rect, setRect] = useState<Rect | null>(null);

  const step = steps[stepIndex];

  const finishTour = useCallback(() => {
    try {
      window.localStorage.setItem(STUDIO_TOUR_SEEN_KEY, '1');
    } catch {
      // Ignore storage errors
    }
    setStepIndex(0);
    onClose();
  }, [onClose]);

  const measureTarget = useCallback(() => {
    if (!open || !step) return;
    const el = findTourTarget(step);
    if (!el) {
      setRect(null);
      return;
    }

    el.scrollIntoView({ behavior: 'auto', block: 'nearest', inline: 'nearest' });

    const r = el.getBoundingClientRect();
    if (r.width === 0 && r.height === 0) {
      setRect(null);
      return;
    }

    setRect({ top: r.top, left: r.left, width: r.width, height: r.height });
  }, [open, step]);

  useEffect(() => {
    if (!open) return;
    const raf = window.requestAnimationFrame(measureTarget);
    window.addEventListener('resize', measureTarget);
    window.addEventListener('scroll', measureTarget, true);
    return () => {
      window.cancelAnimationFrame(raf);
      window.removeEventListener('resize', measureTarget);
      window.removeEventListener('scroll', measureTarget, true);
    };
  }, [open, measureTarget]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        finishTour();
      } else if (e.key === 'ArrowRight' || e.key === 'Enter') {
        e.preventDefault();
        if (stepIndex < steps.length - 1) {
          setStepIndex((i) => i + 1);
        } else {
          finishTour();
        }
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        setStepIndex((i) => Math.max(0, i - 1));
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, stepIndex, steps.length, finishTour]);

  if (!open || !step) return null;

  const isFirst = stepIndex === 0;
  const isLast = stepIndex === steps.length - 1;
  const isMissingTarget = step.placement !== 'center' && !rect;

  const cardWidth = 340;
  const cardHeight = 205;
  const gap = 14;
  const vw = typeof window !== 'undefined' ? window.innerWidth : 1280;
  const vh = typeof window !== 'undefined' ? window.innerHeight : 720;

  let popoverStyle: CSSProperties;
  if (!rect) {
    popoverStyle = {
      top: '50%',
      left: '50%',
      transform: 'translate(-50%, -50%)',
      width: Math.min(cardWidth, vw - 24),
    };
  } else {
    const placement = step.placement ?? 'bottom';
    let top: number;
    let left: number;

    if (placement === 'right' && rect.left + rect.width + gap + cardWidth <= vw - 12) {
      left = rect.left + rect.width + gap;
      top = Math.min(Math.max(12, rect.top), vh - cardHeight - 12);
    } else if (placement === 'left' && rect.left - gap - cardWidth >= 12) {
      left = rect.left - gap - cardWidth;
      top = Math.min(Math.max(12, rect.top), vh - cardHeight - 12);
    } else if (placement === 'top' && rect.top - gap - cardHeight >= 12) {
      top = rect.top - gap - cardHeight;
      left = Math.min(
        Math.max(12, rect.left + rect.width / 2 - cardWidth / 2),
        vw - cardWidth - 12
      );
    } else {
      const fitsBottom = rect.top + rect.height + gap + cardHeight <= vh - 12;
      top = fitsBottom
        ? rect.top + rect.height + gap
        : Math.max(12, rect.top - cardHeight - gap);
      left = Math.min(
        Math.max(12, rect.left + rect.width / 2 - cardWidth / 2),
        vw - cardWidth - 12
      );
    }

    popoverStyle = {
      top,
      left,
      width: Math.min(cardWidth, vw - 24),
    };
  }

  return (
    <div
      data-tour-dialog="true"
      role="dialog"
      aria-modal="true"
      aria-label="Interactive platform walkthrough"
      className="fixed inset-0 z-[90]"
    >
      <div
        onClick={finishTour}
        className={`fixed inset-0 ${
          rect ? 'bg-transparent' : 'bg-slate-950/75 backdrop-blur-[2px]'
        }`}
      />

      {rect && (
        <div
          aria-hidden="true"
          className="fixed z-[91] pointer-events-none rounded-lg border-2 border-[#D94E2A] transition-all duration-200 ease-out"
          style={{
            top: Math.max(2, rect.top - 5),
            left: Math.max(2, rect.left - 5),
            width: rect.width + 10,
            height: rect.height + 10,
            boxShadow:
              '0 0 0 9999px rgba(2, 6, 23, 0.72), 0 0 0 4px rgba(217, 78, 42, 0.35), 0 0 24px rgba(245, 158, 11, 0.45)',
          }}
        />
      )}

      <div
        style={popoverStyle}
        className="fixed z-[92] rounded-xl border border-[#D94E2A]/45 bg-[#FAF6EE] dark:bg-[#0F172A] text-slate-900 dark:text-slate-100 shadow-2xl overflow-hidden transition-all duration-200"
      >
        <div className="px-4 py-2.5 border-b border-amber-900/10 dark:border-[#1E293B] bg-white/80 dark:bg-[#0B1120] flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 min-w-0">
            <Compass className="h-3.5 w-3.5 text-[#D94E2A] dark:text-[#F59E0B] shrink-0" />
            <span className="text-[11px] font-mono font-semibold text-[#B83B1D] dark:text-[#FB923C]">
              Tour • {stepIndex + 1} / {steps.length}
            </span>
          </div>
          <button
            type="button"
            onClick={finishTour}
            aria-label="Close interactive tour"
            className="p-1 rounded text-slate-500 hover:text-[#D94E2A]"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>

        <div className="p-4 space-y-2">
          <h3 className="text-sm font-bold text-slate-900 dark:text-white">
            {step.title}
          </h3>
          <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
            {step.body}
          </p>
          {isMissingTarget && (
            <div className="text-[10px] font-mono text-amber-700 dark:text-[#F59E0B] bg-amber-500/10 border border-amber-500/25 rounded px-2 py-1">
              Note: Open this panel tab to see it highlighted directly.
            </div>
          )}
        </div>

        <div className="px-4 py-2.5 border-t border-amber-900/10 dark:border-[#1E293B] bg-white/70 dark:bg-[#0B1120] flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={finishTour}
            className="text-[11px] font-mono text-slate-500 hover:text-slate-800 dark:hover:text-slate-200"
          >
            Skip
          </button>

          <div className="flex items-center gap-1.5">
            {!isFirst && (
              <button
                type="button"
                onClick={() => setStepIndex((i) => Math.max(0, i - 1))}
                className="inline-flex items-center gap-0.5 px-2.5 py-1 rounded-md text-xs font-medium border border-amber-900/15 dark:border-[#1E293B] text-slate-700 dark:text-slate-200 hover:border-[#D94E2A]"
              >
                <ChevronLeft className="h-3.5 w-3.5" />
                Back
              </button>
            )}

            {!isLast ? (
              <button
                type="button"
                onClick={() => setStepIndex((i) => Math.min(steps.length - 1, i + 1))}
                className="inline-flex items-center gap-0.5 px-3 py-1 rounded-md text-xs font-semibold text-white bg-gradient-to-r from-[#D94E2A] to-[#EA580C] hover:brightness-110 transition"
              >
                Next
                <ChevronRight className="h-3.5 w-3.5" />
              </button>
            ) : (
              <button
                type="button"
                onClick={finishTour}
                className="inline-flex items-center gap-1 px-3 py-1 rounded-md text-xs font-semibold text-white bg-gradient-to-r from-[#0D9488] to-[#14B8A6] hover:brightness-110 transition"
              >
                Done
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}