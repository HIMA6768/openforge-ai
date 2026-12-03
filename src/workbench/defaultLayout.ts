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
    badge: 'Stage 3',
    stageReady: false,
  },
  'flight-recorder': {
    id: 'flight-recorder',
    title: 'Flight Recorder',
    badge: 'Stage 3',
    stageReady: false,
  },
  digibot: {
    id: 'digibot',
    title: 'Digibot Tutor',
    badge: 'Stage 6',
    stageReady: false,
  },
};

export const LAYOUT_PRESETS: WorkspaceLayoutPreset[] = [
  {
    id: 'standard-studio',
    name: 'Standard Studio',
    description: 'Explorer, Monaco Editor, Telemetry dock, and AI Relay',
    root: {
      type: 'split',
      id: 'root-split',
      direction: 'horizontal',
      sizes: [20, 48, 32],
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
          sizes: [65, 35],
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
              tabs: ['telemetry', 'test-runner', 'flight-recorder'],
              activeTab: 'telemetry',
            },
          ],
        },
        {
          type: 'tabs',
          id: 'right-dock',
          tabs: ['ai-console', 'digibot', 'layout-json'],
          activeTab: 'ai-console',
        },
      ],
    },
  },
  {
    id: 'focus-editor',
    name: 'Focus Code',
    description: 'Wide editor canvas with compact file explorer',
    root: {
      type: 'split',
      id: 'focus-root',
      direction: 'horizontal',
      sizes: [22, 78],
      children: [
        {
          type: 'tabs',
          id: 'focus-left',
          tabs: ['file-tree', 'telemetry'],
          activeTab: 'file-tree',
        },
        {
          type: 'tabs',
          id: 'focus-main',
          tabs: ['code-editor', 'ai-console', 'layout-json'],
          activeTab: 'code-editor',
        },
      ],
    },
  },
  {
    id: 'ai-workbench',
    name: 'AI & Telemetry',
    description: 'Side-by-side coding, open-weight relay, and live JSON schema',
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
          sizes: [30, 70],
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
          sizes: [58, 42],
          children: [
            {
              type: 'tabs',
              id: 'ai-top',
              tabs: ['ai-console', 'digibot'],
              activeTab: 'ai-console',
            },
            {
              type: 'tabs',
              id: 'ai-bottom',
              tabs: ['telemetry', 'layout-json'],
              activeTab: 'telemetry',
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
    content: `"""OpenForge AI — Stage 2 Starter Workspace."""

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
    content: `"""Starter test cases (Pyodide in-browser execution activates in Stage 3)."""

from src.main import normalize_scores


def test_standard_range() -> None:
    assert normalize_scores([10.0, 20.0, 30.0]) == [0.0, 0.5, 1.0]


def test_flat_scores() -> None:
    assert normalize_scores([5.0, 5.0]) == [1.0, 1.0]
`,
  },
  'README.md': {
    path: 'README.md',
    language: 'markdown',
    dirty: false,
    updatedAt: NOW,
    content: `# OpenForge AI — Stage 2 Modular Studio

- **Declarative Layout Shell:** Every split pane and tab group renders from JSON.
- **Virtual Multi-Folder Filesystem:** Create, rename, and organize nested Python files.
- **Standardized Telemetry (v1.0):** Every file action, edit diff, and AI relay call emits structured JSON ready for the Stage 3 Flight Recorder.
`,
  },
};