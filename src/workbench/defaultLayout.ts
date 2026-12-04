import type {
  LayoutNode,
  PanelId,
  PanelMeta,
  VirtualFile,
  WorkspaceLayoutPreset,
} from '@/types/workbench';

export const PANEL_META: Record<PanelId, PanelMeta> = {
  'file-tree': {
    id: 'file-tree',
    title: 'Explorer',
    stageReady: true,
  },
  'code-editor': {
    id: 'code-editor',
    title: 'Editor',
    stageReady: true,
  },
  'ai-console': {
    id: 'ai-console',
    title: 'AI Relay',
    badge: 'Live',
    stageReady: true,
  },
  'arena-brief': {
    id: 'arena-brief',
    title: 'Arena Mission',
    badge: 'Arenas 1-3',
    stageReady: true,
  },
  telemetry: {
    id: 'telemetry',
    title: 'Telemetry',
    badge: 'v1.0',
    stageReady: true,
  },
  'layout-json': {
    id: 'layout-json',
    title: 'Layout JSON',
    badge: 'SDK Hook',
    stageReady: true,
  },
  'test-runner': {
    id: 'test-runner',
    title: 'Pyodide Tests',
    badge: 'WASM',
    stageReady: true,
  },
  'flight-recorder': {
    id: 'flight-recorder',
    title: 'Flight Recorder',
    badge: 'Replay',
    stageReady: true,
  },
  digibot: {
    id: 'digibot',
    title: 'Digibot Tutor',
    badge: 'Live',
    stageReady: true,
  },
  'integrity-ledger': {
    id: 'integrity-ledger',
    title: 'Integrity Ledger',
    badge: 'HMAC',
    stageReady: true,
  },
};

export const LAYOUT_PRESETS: WorkspaceLayoutPreset[] = [
  {
    id: 'standard-studio',
    name: 'Standard Studio',
    description:
      'Explorer, Monaco Editor, Pyodide Tests, Flight Recorder, Integrity Ledger, Arena Mission, Digibot & AI Relay',
    root: {
      type: 'split',
      id: 'root-split',
      direction: 'horizontal',
      sizes: [18, 50, 32],
      children: [
        {
          type: 'tabs',
          id: 'left-dock',
          tabs: ['file-tree'],
          activeTab: 'file-tree',
        },
        {
          type: 'split',
          id: 'center-split',
          direction: 'vertical',
          sizes: [60, 40],
          children: [
            {
              type: 'tabs',
              id: 'editor-dock',
              tabs: ['code-editor'],
              activeTab: 'code-editor',
            },
            {
              type: 'tabs',
              id: 'bottom-dock',
              tabs: ['test-runner', 'flight-recorder', 'integrity-ledger', 'telemetry'],
              activeTab: 'test-runner',
            },
          ],
        },
        {
          type: 'tabs',
          id: 'right-dock',
          tabs: ['arena-brief', 'digibot', 'ai-console', 'layout-json'],
          activeTab: 'arena-brief',
        },
      ],
    },
  },
  {
    id: 'focus-editor',
    name: 'Focus Code',
    description: 'Wide editor canvas with compact file explorer and quick Arena/Ledger/Test tabs',
    root: {
      type: 'split',
      id: 'focus-root',
      direction: 'horizontal',
      sizes: [22, 78],
      children: [
        {
          type: 'tabs',
          id: 'focus-left',
          tabs: ['file-tree', 'integrity-ledger', 'telemetry'],
          activeTab: 'file-tree',
        },
        {
          type: 'tabs',
          id: 'focus-main',
          tabs: [
            'code-editor',
            'arena-brief',
            'digibot',
            'test-runner',
            'flight-recorder',
            'ai-console',
            'layout-json',
          ],
          activeTab: 'code-editor',
        },
      ],
    },
  },
  {
    id: 'ai-workbench',
    name: 'AI & Telemetry',
    description:
      'Side-by-side coding, Arena Mission, Socratic Digibot, Integrity Ledger, open-weight relay, and live JSON schema',
    root: {
      type: 'split',
      id: 'ai-root',
      direction: 'horizontal',
      sizes: [56, 44],
      children: [
        {
          type: 'split',
          id: 'ai-left-split',
          direction: 'vertical',
          sizes: [28, 72],
          children: [
            {
              type: 'tabs',
              id: 'ai-files',
              tabs: ['file-tree'],
              activeTab: 'file-tree',
            },
            {
              type: 'tabs',
              id: 'ai-code',
              tabs: ['code-editor'],
              activeTab: 'code-editor',
            },
          ],
        },
        {
          type: 'split',
          id: 'ai-right-split',
          direction: 'vertical',
          sizes: [52, 48],
          children: [
            {
              type: 'tabs',
              id: 'ai-top',
              tabs: ['digibot', 'arena-brief', 'test-runner', 'ai-console'],
              activeTab: 'digibot',
            },
            {
              type: 'tabs',
              id: 'ai-bottom',
              tabs: ['integrity-ledger', 'flight-recorder', 'telemetry', 'layout-json'],
              activeTab: 'integrity-ledger',
            },
          ],
        },
      ],
    },
  },
];

export function cloneLayoutNode(node: LayoutNode): LayoutNode {
  return JSON.parse(JSON.stringify(node)) as LayoutNode;
}

export function countPanels(node: LayoutNode): number {
  if (node.type === 'tabs') {
    return node.tabs.length;
  }
  return node.children.reduce((total, child) => total + countPanels(child), 0);
}

const NOW = new Date().toISOString();

export const INITIAL_FOLDERS: string[] = ['src', 'src/utils', 'tests'];

export const INITIAL_VIRTUAL_FILES: Record<string, VirtualFile> = {
  'src/main.py': {
    path: 'src/main.py',
    language: 'python',
    dirty: false,
    updatedAt: NOW,
    content: `"""Nikash Tarka — Stage 7 Verified AI Engineering Studio."""

from src.utils.validators import ensure_non_empty


def normalize_scores(scores: list[float]) -> list[float]:
    """Scale numeric scores into the [0.0, 1.0] interval."""
    ensure_non_empty(scores)
    low = min(scores)
    high = max(scores)
    span = high - low

    # Guard against flat distributions where all scores are equal.
    if span == 0:
        return [1.0 for _ in scores]

    return [round((value - low) / span, 4) for value in scores]


if __name__ == "__main__":
    sample = [12.0, 18.0, 24.0, 30.0]
    print("Normalized:", normalize_scores(sample))
`,
  },
  'src/utils/validators.py': {
    path: 'src/utils/validators.py',
    language: 'python',
    dirty: false,
    updatedAt: NOW,
    content: `"""Reusable input validation helpers."""


def ensure_non_empty(items: list[float]) -> None:
    """Raise a descriptive ValueError when a list has zero elements."""
    if not items:
        raise ValueError("Input sequence must contain at least one score.")
`,
  },
  'tests/test_main.py': {
    path: 'tests/test_main.py',
    language: 'python',
    dirty: false,
    updatedAt: NOW,
    content: `"""Public train test cases executed in-browser via Pyodide WebAssembly."""

from src.main import normalize_scores


def test_standard_range() -> None:
    assert normalize_scores([10.0, 20.0, 30.0]) == [0.0, 0.5, 1.0]


def test_flat_scores() -> None:
    assert normalize_scores([5.0, 5.0]) == [1.0, 1.0]
`,
  },
  'tests/test_hidden_edge_cases.py': {
    path: 'tests/test_hidden_edge_cases.py',
    language: 'python',
    dirty: false,
    updatedAt: NOW,
    content: `"""Hidden edge-case suite verifying cross-folder validators and negative ranges."""

import pytest
from src.main import normalize_scores


def test_negative_and_mixed_scores() -> None:
    assert normalize_scores([-10.0, 0.0, 10.0]) == [0.0, 0.5, 1.0]


def test_empty_input_raises() -> None:
    with pytest.raises(ValueError, match="at least one score"):
        normalize_scores([])
`,
  },
  'README.md': {
    path: 'README.md',
    language: 'markdown',
    dirty: false,
    updatedAt: NOW,
    content: `# Nikash Tarka — Stage 7 Verified Engineering Studio

- **Pyodide WebAssembly Sandbox ($0 Compute):** Multi-folder Python execution with a 5-second infinite-loop kill switch.
- **Arenas 1–3:** Bare-Metal Coding, Pre-Flight Verified Hallucination Labs, and Guardrails Engineering Labs.
- **Digibot Socratic Tutor & Zero-GPU Video Studio:** Cognitive Weakness Graph + client-side .webm coaching export.
- **Signed Integrity Ledger & Cloud Sync:** Tamper-evident HMAC-SHA256 receipts sealed by the server vault with optional $0 Supabase Free Tier sync.
`,
  },
};