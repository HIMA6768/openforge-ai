import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import {
  TELEMETRY_SCHEMA_VERSION,
  type EditDiffPayload,
  type TelemetryEvent,
} from '@/types/telemetry';
import type {
  ByokConfig,
  LayoutNode,
  PanelId,
  VirtualFile,
} from '@/types/workbench';
import {
  INITIAL_FOLDERS,
  INITIAL_VIRTUAL_FILES,
  LAYOUT_PRESETS,
  cloneLayoutNode,
  countPanels,
} from '@/workbench/defaultLayout';

export interface ToastNotice {
  id: number;
  tone: 'pass' | 'warn' | 'fail';
  text: string;
}

type RecordableTelemetry = Omit<
  TelemetryEvent,
  'id' | 'schemaVersion' | 'sessionId' | 'createdAt'
>;

interface ActionResult {
  ok: boolean;
  error?: string;
}

interface WorkspaceContextValue {
  darkMode: boolean;
  toggleDarkMode: () => void;
  sessionId: string;
  files: Record<string, VirtualFile>;
  folders: string[];
  activeFilePath: string | null;
  activeFile: VirtualFile | null;
  selectFile: (path: string) => void;
  updateFileContent: (path: string, nextContent: string) => void;
  createFile: (rawPath: string, initialContent?: string) => ActionResult;
  createFolder: (rawPath: string) => ActionResult;
  renameNode: (
    oldPath: string,
    rawNewPath: string,
    nodeType: 'file' | 'folder'
  ) => ActionResult;
  deleteNode: (targetPath: string, nodeType: 'file' | 'folder') => void;
  layoutPresetId: string;
  layout: LayoutNode;
  setLayoutPreset: (presetId: string) => void;
  updateSplitSizes: (splitId: string, sizes: number[]) => void;
  setActiveTab: (tabsNodeId: string, panelId: PanelId) => void;
  maximizedPanel: PanelId | null;
  setMaximizedPanel: (panelId: PanelId | null) => void;
  telemetryEvents: TelemetryEvent[];
  recordTelemetry: (event: RecordableTelemetry) => void;
  clearTelemetry: () => void;
  selectedModel: string;
  setSelectedModel: (modelId: string) => void;
  byok: ByokConfig;
  setByok: (config: ByokConfig) => void;
  clearByok: () => void;
  toast: ToastNotice | null;
  pushToast: (tone: ToastNotice['tone'], text: string) => void;
  dismissToast: () => void;
}

const DEFAULT_BYOK: ByokConfig = {
  enabled: false,
  provider: 'groq',
  apiKey: '',
  model: 'openai/gpt-oss-20b',
  customBaseUrl: '',
};

const MAX_TELEMETRY_EVENTS = 250;

const WorkspaceContext = createContext<WorkspaceContextValue | null>(null);

function makeId(prefix: string): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}_${crypto.randomUUID().slice(0, 12)}`;
  }
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

export function inferLanguage(filePath: string): string {
  const lower = filePath.toLowerCase();
  if (lower.endsWith('.py')) return 'python';
  if (lower.endsWith('.ts') || lower.endsWith('.tsx')) return 'typescript';
  if (lower.endsWith('.js') || lower.endsWith('.jsx')) return 'javascript';
  if (lower.endsWith('.json')) return 'json';
  if (lower.endsWith('.md')) return 'markdown';
  if (lower.endsWith('.sql')) return 'sql';
  if (lower.endsWith('.css')) return 'css';
  if (lower.endsWith('.html')) return 'html';
  return 'plaintext';
}

function sanitizePath(raw: string): { valid: boolean; normalized: string; error?: string } {
  const cleaned = raw.trim().replace(/\\/g, '/').replace(/^\/+|\/+$/g, '');
  if (!cleaned) {
    return { valid: false, normalized: '', error: 'Path cannot be empty.' };
  }
  const segments = cleaned.split('/').filter(Boolean);
  for (const segment of segments) {
    if (segment === '.' || segment === '..') {
      return { valid: false, normalized: '', error: 'Relative ".." segments are not allowed.' };
    }
    if (/[<>:"|?*]/.test(segment)) {
      return { valid: false, normalized: '', error: 'Path contains invalid characters.' };
    }
  }
  return { valid: true, normalized: segments.join('/') };
}

function collectAncestorFolders(filePath: string): string[] {
  const parts = filePath.split('/');
  const ancestors: string[] = [];
  for (let i = 1; i < parts.length; i += 1) {
    ancestors.push(parts.slice(0, i).join('/'));
  }
  return ancestors;
}

function computeEditDiff(before: string, after: string): EditDiffPayload {
  const beforeLines = before.split('\n');
  const afterLines = after.split('\n');
  const maxLen = Math.max(beforeLines.length, afterLines.length);

  let addedLines = 0;
  let removedLines = 0;
  let firstChangedLine = '';

  for (let i = 0; i < maxLen; i += 1) {
    const oldLine = beforeLines[i];
    const newLine = afterLines[i];
    if (oldLine === newLine) continue;
    if (oldLine === undefined && newLine !== undefined) {
      addedLines += 1;
      if (!firstChangedLine) firstChangedLine = `+ ${newLine.trim()}`;
    } else if (newLine === undefined && oldLine !== undefined) {
      removedLines += 1;
      if (!firstChangedLine) firstChangedLine = `- ${oldLine.trim()}`;
    } else {
      addedLines += 1;
      removedLines += 1;
      if (!firstChangedLine) firstChangedLine = `~ ${(newLine ?? '').trim()}`;
    }
  }

  return {
    charsBefore: before.length,
    charsAfter: after.length,
    lineDelta: afterLines.length - beforeLines.length,
    addedLines,
    removedLines,
    preview: (firstChangedLine || 'Edited content').slice(0, 120),
  };
}

function updateSplitInTree(node: LayoutNode, splitId: string, sizes: number[]): LayoutNode {
  if (node.type === 'tabs') return node;
  if (node.id === splitId) {
    return { ...node, sizes };
  }
  return {
    ...node,
    children: node.children.map((child) => updateSplitInTree(child, splitId, sizes)),
  };
}

function updateTabInTree(node: LayoutNode, tabsNodeId: string, panelId: PanelId): LayoutNode {
  if (node.type === 'tabs') {
    if (node.id === tabsNodeId && node.tabs.includes(panelId)) {
      return { ...node, activeTab: panelId };
    }
    return node;
  }
  return {
    ...node,
    children: node.children.map((child) => updateTabInTree(child, tabsNodeId, panelId)),
  };
}

export function WorkspaceProvider({ children }: { children: ReactNode }) {
  const [darkMode, setDarkMode] = useState<boolean>(() => {
    const saved = window.localStorage.getItem('openforge_theme');
    return saved ? saved === 'dark' : true;
  });

  const [sessionId] = useState<string>(() => makeId('sess'));
  const [files, setFiles] = useState<Record<string, VirtualFile>>(() => ({
    ...INITIAL_VIRTUAL_FILES,
  }));
  const [folders, setFolders] = useState<string[]>(() => [...INITIAL_FOLDERS]);
  const [activeFilePath, setActiveFilePath] = useState<string | null>('src/main.py');

  const [layoutPresetId, setLayoutPresetId] = useState<string>(LAYOUT_PRESETS[0].id);
  const [layout, setLayout] = useState<LayoutNode>(() =>
    cloneLayoutNode(LAYOUT_PRESETS[0].root)
  );
  const [maximizedPanel, setMaximizedPanel] = useState<PanelId | null>(null);

  const [telemetryEvents, setTelemetryEvents] = useState<TelemetryEvent[]>(() => [
    {
      id: makeId('evt'),
      schemaVersion: TELEMETRY_SCHEMA_VERSION,
      sessionId: 'bootstrap',
      arena: 'studio',
      eventType: 'layout_changed',
      mistakeTags: [],
      payload: {
        presetId: LAYOUT_PRESETS[0].id,
        panelCount: countPanels(LAYOUT_PRESETS[0].root),
      },
      createdAt: new Date().toISOString(),
    },
  ]);

  const [selectedModel, setSelectedModel] = useState<string>('auto');
  const [byok, setByokState] = useState<ByokConfig>(DEFAULT_BYOK);
  const [toast, setToast] = useState<ToastNotice | null>(null);

  const lastCommittedContentRef = useRef<Record<string, string>>(
    Object.fromEntries(
      Object.entries(INITIAL_VIRTUAL_FILES).map(([path, file]) => [path, file.content])
    )
  );
  const diffTimersRef = useRef<Record<string, number>>({});

  useEffect(() => {
    const root = document.documentElement;
    if (darkMode) {
      root.classList.add('dark');
      window.localStorage.setItem('openforge_theme', 'dark');
    } else {
      root.classList.remove('dark');
      window.localStorage.setItem('openforge_theme', 'light');
    }
  }, [darkMode]);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 3800);
    return () => window.clearTimeout(timer);
  }, [toast]);

  useEffect(() => {
    const timers = diffTimersRef.current;
    return () => {
      Object.values(timers).forEach((timerId) => window.clearTimeout(timerId));
    };
  }, []);

  const pushToast = useCallback((tone: ToastNotice['tone'], text: string) => {
    setToast({ id: Date.now(), tone, text });
  }, []);

  const dismissToast = useCallback(() => setToast(null), []);

  const toggleDarkMode = useCallback(() => {
    setDarkMode((prev) => !prev);
  }, []);

  const recordTelemetry = useCallback(
    (event: RecordableTelemetry) => {
      const fullEvent: TelemetryEvent = {
        ...event,
        id: makeId('evt'),
        schemaVersion: TELEMETRY_SCHEMA_VERSION,
        sessionId,
        createdAt: new Date().toISOString(),
      };
      setTelemetryEvents((prev) => [fullEvent, ...prev].slice(0, MAX_TELEMETRY_EVENTS));
    },
    [sessionId]
  );

  const clearTelemetry = useCallback(() => {
    setTelemetryEvents([]);
    pushToast('warn', 'Local telemetry buffer cleared.');
  }, [pushToast]);

  const selectFile = useCallback(
    (path: string) => {
      if (!files[path]) return;
      setActiveFilePath(path);
      recordTelemetry({
        arena: 'studio',
        eventType: 'file_opened',
        filePath: path,
        mistakeTags: [],
        payload: { nodeType: 'file' },
      });
    },
    [files, recordTelemetry]
  );

  const updateFileContent = useCallback(
    (path: string, nextContent: string) => {
      setFiles((prev) => {
        const existing = prev[path];
        if (!existing || existing.content === nextContent) return prev;
        return {
          ...prev,
          [path]: {
            ...existing,
            content: nextContent,
            dirty: true,
            updatedAt: new Date().toISOString(),
          },
        };
      });

      const existingTimer = diffTimersRef.current[path];
      if (existingTimer) {
        window.clearTimeout(existingTimer);
      }

      diffTimersRef.current[path] = window.setTimeout(() => {
        const baseline = lastCommittedContentRef.current[path] ?? '';
        if (baseline === nextContent) return;
        const diff = computeEditDiff(baseline, nextContent);
        lastCommittedContentRef.current[path] = nextContent;
        recordTelemetry({
          arena: 'studio',
          eventType: 'edit_diff',
          filePath: path,
          mistakeTags: [],
          payload: diff,
        });
      }, 650);
    },
    [recordTelemetry]
  );

  const createFile = useCallback(
    (rawPath: string, initialContent?: string): ActionResult => {
      const check = sanitizePath(rawPath);
      if (!check.valid) return { ok: false, error: check.error };
      const normalized = check.normalized;

      if (files[normalized]) {
        return { ok: false, error: `File "${normalized}" already exists.` };
      }
      if (folders.includes(normalized)) {
        return { ok: false, error: `A folder named "${normalized}" already exists.` };
      }

      const language = inferLanguage(normalized);
      const starter =
        initialContent ??
        (language === 'python'
          ? `"""${normalized}"""\n\n\ndef solve() -> None:\n    pass\n`
          : '');

      const ancestors = collectAncestorFolders(normalized);
      if (ancestors.length > 0) {
        setFolders((prev) => Array.from(new Set([...prev, ...ancestors])).sort());
      }

      const now = new Date().toISOString();
      setFiles((prev) => ({
        ...prev,
        [normalized]: {
          path: normalized,
          content: starter,
          language,
          dirty: false,
          updatedAt: now,
        },
      }));
      lastCommittedContentRef.current[normalized] = starter;
      setActiveFilePath(normalized);

      recordTelemetry({
        arena: 'studio',
        eventType: 'file_created',
        filePath: normalized,
        mistakeTags: [],
        payload: { nodeType: 'file' },
      });
      pushToast('pass', `Created ${normalized}`);
      return { ok: true };
    },
    [files, folders, recordTelemetry, pushToast]
  );

  const createFolder = useCallback(
    (rawPath: string): ActionResult => {
      const check = sanitizePath(rawPath);
      if (!check.valid) return { ok: false, error: check.error };
      const normalized = check.normalized;

      if (folders.includes(normalized) || files[normalized]) {
        return { ok: false, error: `Path "${normalized}" already exists.` };
      }

      const ancestors = collectAncestorFolders(normalized);
      setFolders((prev) => Array.from(new Set([...prev, ...ancestors, normalized])).sort());

      recordTelemetry({
        arena: 'studio',
        eventType: 'file_created',
        filePath: normalized,
        mistakeTags: [],
        payload: { nodeType: 'folder' },
      });
      pushToast('pass', `Created folder ${normalized}/`);
      return { ok: true };
    },
    [files, folders, recordTelemetry, pushToast]
  );

  const renameNode = useCallback(
    (oldPath: string, rawNewPath: string, nodeType: 'file' | 'folder'): ActionResult => {
      const check = sanitizePath(rawNewPath);
      if (!check.valid) return { ok: false, error: check.error };
      const newPath = check.normalized;
      if (newPath === oldPath) return { ok: true };

      if (nodeType === 'file') {
        if (!files[oldPath]) return { ok: false, error: 'Source file not found.' };
        if (files[newPath] || folders.includes(newPath)) {
          return { ok: false, error: `Target "${newPath}" already exists.` };
        }

        const existing = files[oldPath];
        const ancestors = collectAncestorFolders(newPath);
        if (ancestors.length > 0) {
          setFolders((prev) => Array.from(new Set([...prev, ...ancestors])).sort());
        }

        setFiles((prev) => {
          const next = { ...prev };
          delete next[oldPath];
          next[newPath] = {
            ...existing,
            path: newPath,
            language: inferLanguage(newPath),
            updatedAt: new Date().toISOString(),
          };
          return next;
        });

        lastCommittedContentRef.current[newPath] =
          lastCommittedContentRef.current[oldPath] ?? existing.content;
        delete lastCommittedContentRef.current[oldPath];

        if (activeFilePath === oldPath) {
          setActiveFilePath(newPath);
        }
      } else {
        if (folders.includes(newPath) || files[newPath]) {
          return { ok: false, error: `Target "${newPath}" already exists.` };
        }
        const prefix = `${oldPath}/`;

        setFolders((prev) => {
          const renamed = prev.map((folder) => {
            if (folder === oldPath) return newPath;
            if (folder.startsWith(prefix)) return `${newPath}/${folder.slice(prefix.length)}`;
            return folder;
          });
          const ancestors = collectAncestorFolders(newPath);
          return Array.from(new Set([...renamed, ...ancestors])).sort();
        });

        setFiles((prev) => {
          const next: Record<string, VirtualFile> = {};
          for (const [path, file] of Object.entries(prev)) {
            if (path.startsWith(prefix)) {
              const updatedPath = `${newPath}/${path.slice(prefix.length)}`;
              next[updatedPath] = {
                ...file,
                path: updatedPath,
                updatedAt: new Date().toISOString(),
              };
              lastCommittedContentRef.current[updatedPath] =
                lastCommittedContentRef.current[path] ?? file.content;
              delete lastCommittedContentRef.current[path];
            } else {
              next[path] = file;
            }
          }
          return next;
        });

        if (activeFilePath && activeFilePath.startsWith(prefix)) {
          setActiveFilePath(`${newPath}/${activeFilePath.slice(prefix.length)}`);
        }
      }

      recordTelemetry({
        arena: 'studio',
        eventType: 'file_renamed',
        filePath: newPath,
        mistakeTags: [],
        payload: { nodeType, previousPath: oldPath },
      });
      pushToast('pass', `Renamed to ${newPath}`);
      return { ok: true };
    },
    [files, folders, activeFilePath, recordTelemetry, pushToast]
  );

  const deleteNode = useCallback(
    (targetPath: string, nodeType: 'file' | 'folder') => {
      if (nodeType === 'file') {
        setFiles((prev) => {
          const next = { ...prev };
          delete next[targetPath];
          return next;
        });
        delete lastCommittedContentRef.current[targetPath];

        if (activeFilePath === targetPath) {
          const remaining = Object.keys(files).filter((p) => p !== targetPath).sort();
          setActiveFilePath(remaining[0] ?? null);
        }
      } else {
        const prefix = `${targetPath}/`;
        setFolders((prev) =>
          prev.filter((folder) => folder !== targetPath && !folder.startsWith(prefix))
        );
        setFiles((prev) => {
          const next: Record<string, VirtualFile> = {};
          for (const [path, file] of Object.entries(prev)) {
            if (!path.startsWith(prefix)) {
              next[path] = file;
            } else {
              delete lastCommittedContentRef.current[path];
            }
          }
          return next;
        });

        if (activeFilePath && activeFilePath.startsWith(prefix)) {
          const remaining = Object.keys(files)
            .filter((p) => !p.startsWith(prefix))
            .sort();
          setActiveFilePath(remaining[0] ?? null);
        }
      }

      recordTelemetry({
        arena: 'studio',
        eventType: 'file_deleted',
        filePath: targetPath,
        mistakeTags: [],
        payload: { nodeType },
      });
      pushToast('warn', `Deleted ${targetPath}`);
    },
    [files, activeFilePath, recordTelemetry, pushToast]
  );

  const setLayoutPreset = useCallback(
    (presetId: string) => {
      const preset = LAYOUT_PRESETS.find((item) => item.id === presetId);
      if (!preset) return;
      const cloned = cloneLayoutNode(preset.root);
      setLayoutPresetId(preset.id);
      setLayout(cloned);
      setMaximizedPanel(null);
      recordTelemetry({
        arena: 'studio',
        eventType: 'layout_changed',
        mistakeTags: [],
        payload: {
          presetId: preset.id,
          panelCount: countPanels(cloned),
        },
      });
      pushToast('pass', `Switched layout to ${preset.name}`);
    },
    [recordTelemetry, pushToast]
  );

  const updateSplitSizes = useCallback((splitId: string, sizes: number[]) => {
    setLayout((prev) => updateSplitInTree(prev, splitId, sizes));
  }, []);

  const setActiveTab = useCallback((tabsNodeId: string, panelId: PanelId) => {
    setLayout((prev) => updateTabInTree(prev, tabsNodeId, panelId));
  }, []);

  const setByok = useCallback(
    (config: ByokConfig) => {
      setByokState(config);
      pushToast(
        config.enabled ? 'pass' : 'warn',
        config.enabled
          ? `Session BYOK active (${config.provider}) — stored in memory only.`
          : 'BYOK paused — using Trust free pool.'
      );
    },
    [pushToast]
  );

  const clearByok = useCallback(() => {
    setByokState(DEFAULT_BYOK);
    pushToast('warn', 'BYOK key cleared from memory — reverted to Trust free pool.');
  }, [pushToast]);

  const activeFile = activeFilePath ? (files[activeFilePath] ?? null) : null;

  const value = useMemo<WorkspaceContextValue>(
    () => ({
      darkMode,
      toggleDarkMode,
      sessionId,
      files,
      folders,
      activeFilePath,
      activeFile,
      selectFile,
      updateFileContent,
      createFile,
      createFolder,
      renameNode,
      deleteNode,
      layoutPresetId,
      layout,
      setLayoutPreset,
      updateSplitSizes,
      setActiveTab,
      maximizedPanel,
      setMaximizedPanel,
      telemetryEvents,
      recordTelemetry,
      clearTelemetry,
      selectedModel,
      setSelectedModel,
      byok,
      setByok,
      clearByok,
      toast,
      pushToast,
      dismissToast,
    }),
    [
      darkMode,
      toggleDarkMode,
      sessionId,
      files,
      folders,
      activeFilePath,
      activeFile,
      selectFile,
      updateFileContent,
      createFile,
      createFolder,
      renameNode,
      deleteNode,
      layoutPresetId,
      layout,
      setLayoutPreset,
      updateSplitSizes,
      setActiveTab,
      maximizedPanel,
      telemetryEvents,
      recordTelemetry,
      clearTelemetry,
      selectedModel,
      byok,
      setByok,
      clearByok,
      toast,
      pushToast,
      dismissToast,
    ]
  );

  return <WorkspaceContext.Provider value={value}>{children}</WorkspaceContext.Provider>;
}

export function useWorkspace(): WorkspaceContextValue {
  const ctx = useContext(WorkspaceContext);
  if (!ctx) {
    throw new Error('useWorkspace must be used inside WorkspaceProvider');
  }
  return ctx;
}