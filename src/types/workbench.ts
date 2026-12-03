export type PanelId =
  | 'file-tree'
  | 'code-editor'
  | 'ai-console'
  | 'arena-brief'
  | 'telemetry'
  | 'test-runner'
  | 'flight-recorder'
  | 'digibot'
  | 'integrity-ledger'
  | 'layout-json';

export type SplitDirection = 'horizontal' | 'vertical';

export interface SplitNode {
  type: 'split';
  id: string;
  direction: SplitDirection;
  sizes: number[];
  children: LayoutNode[];
}

export interface TabsNode {
  type: 'tabs';
  id: string;
  tabs: PanelId[];
  activeTab: PanelId;
}

export type LayoutNode = SplitNode | TabsNode;

export interface WorkspaceLayoutPreset {
  id: string;
  name: string;
  description: string;
  root: LayoutNode;
}

export interface PanelMeta {
  id: PanelId;
  title: string;
  badge?: string;
  stageReady: boolean;
}

export interface VirtualFile {
  path: string;
  content: string;
  language: string;
  dirty: boolean;
  updatedAt: string;
}

export interface ModelOption {
  id: string;
  label: string;
  provider: 'auto' | 'groq' | 'openrouter';
  providerLabel: string;
  description: string;
  available: boolean;
}

export type ByokProvider = 'groq' | 'openrouter' | 'custom';

export interface ByokConfig {
  enabled: boolean;
  provider: ByokProvider;
  apiKey: string;
  model: string;
  customBaseUrl: string;
}