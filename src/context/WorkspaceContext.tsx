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
import { pyodideManager } from '@/sandbox/PyodideManager';
import type {
  ExecutionRunResult,
  FlightSnapshot,
  TestSuiteKind,
  WorkerStatus,
} from '@/types/runner';
import {
  TELEMETRY_SCHEMA_VERSION,
  type EditDiffPayload,
  type MistakeTag,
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
  focusPanel: (panelId: PanelId) => void;
  maximizedPanel: PanelId | null;
  setMaximizedPanel: (panelId: PanelId | null) => void;
  telemetryEvents: TelemetryEvent[];
  recordTelemetry: (event: RecordableTelemetry) => void;
  clearTelemetry: () => void;
  workerStatus: WorkerStatus;
  workerMessage: string;
  isRunningCode: boolean;
  lastRun: ExecutionRunResult | null;
  runHistory: ExecutionRunResult[];
  runTests: (suiteFilter?: 'all' | TestSuiteKind) => Promise<ExecutionRunResult>;
  runActiveFile: () => Promise<ExecutionRunResult | null>;
  killExecution: () => void;
  flightSnapshots: FlightSnapshot[];
  restoreFlightSnapshot: (snapshotId: string) => void;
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
const MAX_FLIGHT_SNAPSHOTS = 100;
const MAX_RUN_HISTORY = 25;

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

function toPlainFileMap(files: Record<string, VirtualFile>): Record<string, string> {
  return Object.fromEntries(
    Object.entries(files).map(([path, file]) => [path, file.content])
  );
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

function detectMistakeTags(result: ExecutionRunResult): MistakeTag[] {
  const tags = new Set<MistakeTag>();
  if (result.timedOut) {
    tags.add('infinite_loop');
  }

  const combinedText = [
    result.stderr,
    result.errorSummary ?? '',
    ...result.tests.map((t) => `${t.message ?? ''} ${t.traceback ?? ''}`),
  ].join('\n');

  if (
    combinedText.includes('SyntaxError') ||
    combinedText.includes('IndentationError') ||
    combinedText.includes('TabError')
  ) {
    tags.add('syntax_error');
  }

  if (
    result.mode === 'tests' &&
    result.trainTotal > 0 &&
    result.trainPassed === result.trainTotal &&
    result.hiddenTotal > 0 &&
    result.hiddenPassed < result.hiddenTotal
  ) {
    tags.add('edge_case_miss');
  }

  return Array.from(tags);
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

function focusPanelInTree(node: LayoutNode, panelId: PanelId): LayoutNode {
  if (node.type === 'tabs') {
    if (node.tabs.includes(panelId)) {
      return { ...node, activeTab: panelId };
    }
    return node;
  }
  return {
    ...node,
    children: node.children.map((child) => focusPanelInTree(child, panelId)),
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

  const [workerStatus, setWorkerStatus] = useState<WorkerStatus>('idle');
  const [workerMessage, setWorkerMessage] = useState<string>('Python WebAssembly idle');
  const [isRunningCode, setIsRunningCode] = useState<boolean>(false);
  const [lastRun, setLastRun] = useState<ExecutionRunResult | null>(null);
  const [runHistory, setRunHistory] = useState<ExecutionRunResult[]>([]);

  const [flightSnapshots, setFlightSnapshots] = useState<FlightSnapshot[]>(() => [
    {
      id: makeId('snap'),
      timestamp: new Date().toISOString(),
      label: 'Initial starter workspace',
      eventType: 'init',
      activeFilePath: 'src/main.py',
      changedFilePath: 'src/main.py',
      files: toPlainFileMap(INITIAL_VIRTUAL_FILES),
      folders: [...INITIAL_FOLDERS],
    },
  ]);

  const [selectedModel, setSelectedModel] = useState<string>('auto');
  const [byok, setByokState] = useState<ByokConfig>(DEFAULT_BYOK);
  const [toast, setToast] = useState<ToastNotice | null>(null);

  const filesRef = useRef<Record<string, VirtualFile>>(files);
  const foldersRef = useRef<string[]>(folders);
  const activeFilePathRef = useRef<string | null>(activeFilePath);

  useEffect(() => {
    filesRef.current = files;
  }, [files]);

  useEffect(() => {
    foldersRef.current = folders;
  }, [folders]);

  useEffect(() => {
    activeFilePathRef.current = activeFilePath;
  }, [activeFilePath]);

  const lastCommittedContentRef = useRef<Record<string, string>>(
    toPlainFileMap(INITIAL_VIRTUAL_FILES)
  );
  const diffTimersRef = useRef<Record<string, number>>({});

  useEffect(() => {
    const unsubscribe = pyodideManager.subscribeStatus((status, message) => {
      setWorkerStatus(status);
      setWorkerMessage(message);
    });
    pyodideManager.warmup();
    return unsubscribe;
  }, []);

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

  const pushFlightSnapshot = useCallback(
    (snapshot: Omit<FlightSnapshot, 'id' | 'timestamp'>) => {
      const entry: FlightSnapshot = {
        ...snapshot,
        id: makeId('snap'),
        timestamp: new Date().toISOString(),
      };
      setFlightSnapshots((prev) => [...prev, entry].slice(-MAX_FLIGHT_SNAPSHOTS));
    },
    []
  );

  const clearTelemetry = useCallback(() => {
    setTelemetryEvents([]);
    pushToast('warn', 'Local telemetry buffer cleared.');
  }, [pushToast]);

  const selectFile = useCallback(
    (path: string) => {
      if (!filesRef.current[path]) return;
      activeFilePathRef.current = path;
      setActiveFilePath(path);
      recordTelemetry({
        arena: 'studio',
        eventType: 'file_opened',
        filePath: path,
        mistakeTags: [],
        payload: { nodeType: 'file' },
      });
    },
    [recordTelemetry]
  );

  const updateFileContent = useCallback(
    (path: string, nextContent: string) => {
      const current = filesRef.current[path];
      if (!current || current.content === nextContent) return;

      const updatedFile: VirtualFile = {
        ...current,
        content: nextContent,
        dirty: true,
        updatedAt: new Date().toISOString(),
      };

      // Update ref synchronously so immediate Run File / Run Tests never sees stale text
      filesRef.current = {
        ...filesRef.current,
        [path]: updatedFile,
      };

      setFiles((prev) => {
        const existing = prev[path];
        if (!existing || existing.content === nextContent) return prev;
        return {
          ...prev,
          [path]: updatedFile,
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

        const plainFiles = toPlainFileMap(filesRef.current);
        plainFiles[path] = nextContent;
        pushFlightSnapshot({
          label: `Edited ${path} (+${diff.addedLines}/-${diff.removedLines})`,
          eventType: 'edit_diff',
          activeFilePath: path,
          changedFilePath: path,
          files: plainFiles,
          folders: [...foldersRef.current],
        });
      }, 650);
    },
    [recordTelemetry, pushFlightSnapshot]
  );

  const createFile = useCallback(
    (rawPath: string, initialContent?: string): ActionResult => {
      const check = sanitizePath(rawPath);
      if (!check.valid) return { ok: false, error: check.error };
      const normalized = check.normalized;

      if (filesRef.current[normalized]) {
        return { ok: false, error: `File "${normalized}" already exists.` };
      }
      if (foldersRef.current.includes(normalized)) {
        return { ok: false, error: `A folder named "${normalized}" already exists.` };
      }

      const language = inferLanguage(normalized);
      const starter =
        initialContent ??
        (language === 'python'
          ? `"""${normalized}"""\n\n\ndef solve() -> None:\n    pass\n`
          : '');

      const ancestors = collectAncestorFolders(normalized);
      const nextFolders =
        ancestors.length > 0
          ? Array.from(new Set([...foldersRef.current, ...ancestors])).sort()
          : [...foldersRef.current];

      if (ancestors.length > 0) {
        foldersRef.current = nextFolders;
        setFolders(nextFolders);
      }

      const now = new Date().toISOString();
      const nextFile: VirtualFile = {
        path: normalized,
        content: starter,
        language,
        dirty: false,
        updatedAt: now,
      };

      filesRef.current = {
        ...filesRef.current,
        [normalized]: nextFile,
      };
      setFiles((prev) => ({
        ...prev,
        [normalized]: nextFile,
      }));
      lastCommittedContentRef.current[normalized] = starter;
      activeFilePathRef.current = normalized;
      setActiveFilePath(normalized);

      recordTelemetry({
        arena: 'studio',
        eventType: 'file_created',
        filePath: normalized,
        mistakeTags: [],
        payload: { nodeType: 'file' },
      });

      const plainFiles = toPlainFileMap(filesRef.current);
      pushFlightSnapshot({
        label: `Created ${normalized}`,
        eventType: 'file_created',
        activeFilePath: normalized,
        changedFilePath: normalized,
        files: plainFiles,
        folders: nextFolders,
      });

      pushToast('pass', `Created ${normalized}`);
      return { ok: true };
    },
    [recordTelemetry, pushFlightSnapshot, pushToast]
  );

  const createFolder = useCallback(
    (rawPath: string): ActionResult => {
      const check = sanitizePath(rawPath);
      if (!check.valid) return { ok: false, error: check.error };
      const normalized = check.normalized;

      if (foldersRef.current.includes(normalized) || filesRef.current[normalized]) {
        return { ok: false, error: `Path "${normalized}" already exists.` };
      }

      const ancestors = collectAncestorFolders(normalized);
      const nextFolders = Array.from(
        new Set([...foldersRef.current, ...ancestors, normalized])
      ).sort();
      foldersRef.current = nextFolders;
      setFolders(nextFolders);

      recordTelemetry({
        arena: 'studio',
        eventType: 'file_created',
        filePath: normalized,
        mistakeTags: [],
        payload: { nodeType: 'folder' },
      });

      pushFlightSnapshot({
        label: `Created folder ${normalized}/`,
        eventType: 'file_created',
        activeFilePath: activeFilePathRef.current,
        files: toPlainFileMap(filesRef.current),
        folders: nextFolders,
      });

      pushToast('pass', `Created folder ${normalized}/`);
      return { ok: true };
    },
    [recordTelemetry, pushFlightSnapshot, pushToast]
  );

  const renameNode = useCallback(
    (oldPath: string, rawNewPath: string, nodeType: 'file' | 'folder'): ActionResult => {
      const check = sanitizePath(rawNewPath);
      if (!check.valid) return { ok: false, error: check.error };
      const newPath = check.normalized;
      if (newPath === oldPath) return { ok: true };

      const currentFiles = filesRef.current;
      const currentFolders = foldersRef.current;
      let nextFolders = [...currentFolders];
      let nextActive = activeFilePathRef.current;
      const nextPlainFiles = toPlainFileMap(currentFiles);

      if (nodeType === 'file') {
        if (!currentFiles[oldPath]) return { ok: false, error: 'Source file not found.' };
        if (currentFiles[newPath] || currentFolders.includes(newPath)) {
          return { ok: false, error: `Target "${newPath}" already exists.` };
        }

        const existing = currentFiles[oldPath];
        const ancestors = collectAncestorFolders(newPath);
        if (ancestors.length > 0) {
          nextFolders = Array.from(new Set([...currentFolders, ...ancestors])).sort();
          foldersRef.current = nextFolders;
          setFolders(nextFolders);
        }

        const nextFilesMap: Record<string, VirtualFile> = { ...currentFiles };
        delete nextFilesMap[oldPath];
        nextFilesMap[newPath] = {
          ...existing,
          path: newPath,
          language: inferLanguage(newPath),
          updatedAt: new Date().toISOString(),
        };
        filesRef.current = nextFilesMap;
        setFiles(nextFilesMap);

        delete nextPlainFiles[oldPath];
        nextPlainFiles[newPath] = existing.content;
        lastCommittedContentRef.current[newPath] =
          lastCommittedContentRef.current[oldPath] ?? existing.content;
        delete lastCommittedContentRef.current[oldPath];

        if (activeFilePathRef.current === oldPath) {
          nextActive = newPath;
          activeFilePathRef.current = newPath;
          setActiveFilePath(newPath);
        }
      } else {
        if (currentFolders.includes(newPath) || currentFiles[newPath]) {
          return { ok: false, error: `Target "${newPath}" already exists.` };
        }
        const prefix = `${oldPath}/`;
        const ancestors = collectAncestorFolders(newPath);
        const renamedFolders = currentFolders.map((folder) => {
          if (folder === oldPath) return newPath;
          if (folder.startsWith(prefix)) return `${newPath}/${folder.slice(prefix.length)}`;
          return folder;
        });
        nextFolders = Array.from(new Set([...renamedFolders, ...ancestors])).sort();
        foldersRef.current = nextFolders;
        setFolders(nextFolders);

        const nextFilesMap: Record<string, VirtualFile> = {};
        for (const [path, file] of Object.entries(currentFiles)) {
          if (path.startsWith(prefix)) {
            const updatedPath = `${newPath}/${path.slice(prefix.length)}`;
            nextFilesMap[updatedPath] = {
              ...file,
              path: updatedPath,
              updatedAt: new Date().toISOString(),
            };
            lastCommittedContentRef.current[updatedPath] =
              lastCommittedContentRef.current[path] ?? file.content;
            delete lastCommittedContentRef.current[path];
          } else {
            nextFilesMap[path] = file;
          }
        }
        filesRef.current = nextFilesMap;
        setFiles(nextFilesMap);

        for (const path of Object.keys(nextPlainFiles)) {
          if (path.startsWith(prefix)) {
            const updatedPath = `${newPath}/${path.slice(prefix.length)}`;
            nextPlainFiles[updatedPath] = nextPlainFiles[path];
            delete nextPlainFiles[path];
          }
        }

        if (activeFilePathRef.current && activeFilePathRef.current.startsWith(prefix)) {
          nextActive = `${newPath}/${activeFilePathRef.current.slice(prefix.length)}`;
          activeFilePathRef.current = nextActive;
          setActiveFilePath(nextActive);
        }
      }

      recordTelemetry({
        arena: 'studio',
        eventType: 'file_renamed',
        filePath: newPath,
        mistakeTags: [],
        payload: { nodeType, previousPath: oldPath },
      });

      pushFlightSnapshot({
        label: `Renamed ${oldPath} to ${newPath}`,
        eventType: 'file_renamed',
        activeFilePath: nextActive,
        changedFilePath: nodeType === 'file' ? newPath : undefined,
        files: nextPlainFiles,
        folders: nextFolders,
      });

      pushToast('pass', `Renamed to ${newPath}`);
      return { ok: true };
    },
    [recordTelemetry, pushFlightSnapshot, pushToast]
  );

  const deleteNode = useCallback(
    (targetPath: string, nodeType: 'file' | 'folder') => {
      const currentFiles = filesRef.current;
      const currentFolders = foldersRef.current;
      let nextFolders = [...currentFolders];
      let nextActive = activeFilePathRef.current;
      const nextPlainFiles = toPlainFileMap(currentFiles);

      if (nodeType === 'file') {
        const nextFilesMap = { ...currentFiles };
        delete nextFilesMap[targetPath];
        filesRef.current = nextFilesMap;
        setFiles(nextFilesMap);
        delete nextPlainFiles[targetPath];
        delete lastCommittedContentRef.current[targetPath];

        if (activeFilePathRef.current === targetPath) {
          const remaining = Object.keys(nextPlainFiles).sort();
          nextActive = remaining[0] ?? null;
          activeFilePathRef.current = nextActive;
          setActiveFilePath(nextActive);
        }
      } else {
        const prefix = `${targetPath}/`;
        nextFolders = currentFolders.filter(
          (folder) => folder !== targetPath && !folder.startsWith(prefix)
        );
        foldersRef.current = nextFolders;
        setFolders(nextFolders);

        const nextFilesMap: Record<string, VirtualFile> = {};
        for (const [path, file] of Object.entries(currentFiles)) {
          if (!path.startsWith(prefix)) {
            nextFilesMap[path] = file;
          } else {
            delete lastCommittedContentRef.current[path];
          }
        }
        filesRef.current = nextFilesMap;
        setFiles(nextFilesMap);

        for (const path of Object.keys(nextPlainFiles)) {
          if (path.startsWith(prefix)) {
            delete nextPlainFiles[path];
          }
        }

        if (activeFilePathRef.current && activeFilePathRef.current.startsWith(prefix)) {
          const remaining = Object.keys(nextPlainFiles).sort();
          nextActive = remaining[0] ?? null;
          activeFilePathRef.current = nextActive;
          setActiveFilePath(nextActive);
        }
      }

      recordTelemetry({
        arena: 'studio',
        eventType: 'file_deleted',
        filePath: targetPath,
        mistakeTags: [],
        payload: { nodeType },
      });

      pushFlightSnapshot({
        label: `Deleted ${targetPath}`,
        eventType: 'file_deleted',
        activeFilePath: nextActive,
        changedFilePath: targetPath,
        files: nextPlainFiles,
        folders: nextFolders,
      });

      pushToast('warn', `Deleted ${targetPath}`);
    },
    [recordTelemetry, pushFlightSnapshot, pushToast]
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

  const focusPanel = useCallback((panelId: PanelId) => {
    setMaximizedPanel((current) => (current && current !== panelId ? null : current));
    setLayout((prev) => focusPanelInTree(prev, panelId));
  }, []);

  const commitRunOutcome = useCallback(
    (
      result: ExecutionRunResult,
      suite: 'all' | TestSuiteKind,
      plainFiles: Record<string, string>,
      snapshotFolders: string[]
    ) => {
      setLastRun(result);
      setRunHistory((prev) => [result, ...prev].slice(0, MAX_RUN_HISTORY));

      const mistakeTags = detectMistakeTags(result);
      recordTelemetry({
        arena: 'studio',
        eventType: 'test_run',
        filePath: result.targetFile,
        mistakeTags,
        payload: {
          suite,
          passed: result.mode === 'tests' ? result.passedCount : result.ok ? 1 : 0,
          failed: result.mode === 'tests' ? result.failedCount : result.ok ? 0 : 1,
          durationMs: result.durationMs,
          timedOut: result.timedOut,
        },
      });

      const snapshotLabel = result.timedOut
        ? 'Kill Switch triggered (5.0s timeout)'
        : result.killedManually
        ? 'Execution stopped manually'
        : result.mode === 'file'
        ? `Ran ${result.targetFile ?? 'file'} (${result.ok ? 'OK' : 'Error'})`
        : `Tests: ${result.passedCount}/${result.passedCount + result.failedCount} passed`;

      pushFlightSnapshot({
        label: snapshotLabel,
        eventType: 'test_run',
        activeFilePath: activeFilePathRef.current,
        changedFilePath: result.targetFile ?? activeFilePathRef.current ?? undefined,
        files: plainFiles,
        folders: snapshotFolders,
        testSummary: {
          passed: result.mode === 'tests' ? result.passedCount : result.ok ? 1 : 0,
          failed: result.mode === 'tests' ? result.failedCount : result.ok ? 0 : 1,
          timedOut: result.timedOut,
          mode: result.mode,
        },
      });

      if (result.timedOut) {
        pushToast('warn', 'Kill Switch: terminated infinite loop at 5.0s and respawned worker.');
      } else if (result.killedManually) {
        pushToast('warn', 'Execution stopped and sandbox reset.');
      } else if (result.ok) {
        pushToast(
          'pass',
          result.mode === 'tests'
            ? `All ${result.passedCount} tests passed in ${result.durationMs} ms.`
            : `Ran ${result.targetFile ?? 'file'} cleanly in ${result.durationMs} ms.`
        );
      } else {
        pushToast(
          'fail',
          result.mode === 'tests'
            ? `${result.failedCount} test(s) failed — inspect tracebacks.`
            : `Execution error in ${result.targetFile ?? 'Python file'}.`
        );
      }
    },
    [recordTelemetry, pushFlightSnapshot, pushToast]
  );

  const runTests = useCallback(
    async (suiteFilter: 'all' | TestSuiteKind = 'all'): Promise<ExecutionRunResult> => {
      focusPanel('test-runner');
      setIsRunningCode(true);
      const plainFiles = toPlainFileMap(filesRef.current);
      const currentFolders = [...foldersRef.current];

      try {
        const result = await pyodideManager.run({
          mode: 'tests',
          files: plainFiles,
          folders: currentFolders,
          suiteFilter,
        });
        commitRunOutcome(result, suiteFilter, plainFiles, currentFolders);
        return result;
      } finally {
        setIsRunningCode(false);
      }
    },
    [focusPanel, commitRunOutcome]
  );

  const runActiveFile = useCallback(async (): Promise<ExecutionRunResult | null> => {
    const targetPath = activeFilePathRef.current;
    if (!targetPath || !filesRef.current[targetPath]) {
      pushToast('warn', 'Select a Python (.py) file first to execute it.');
      return null;
    }
    if (!targetPath.toLowerCase().endsWith('.py')) {
      pushToast('warn', `Cannot execute ${targetPath} — select a .py file.`);
      return null;
    }

    focusPanel('test-runner');
    setIsRunningCode(true);
    const plainFiles = toPlainFileMap(filesRef.current);
    const currentFolders = [...foldersRef.current];

    try {
      const result = await pyodideManager.run({
        mode: 'file',
        files: plainFiles,
        folders: currentFolders,
        entryFile: targetPath,
      });
      commitRunOutcome(result, 'all', plainFiles, currentFolders);
      return result;
    } finally {
      setIsRunningCode(false);
    }
  }, [focusPanel, commitRunOutcome, pushToast]);

  const killExecution = useCallback(() => {
    pyodideManager.killActiveRun('manual');
    setIsRunningCode(false);
  }, []);

  const restoreFlightSnapshot = useCallback(
    (snapshotId: string) => {
      const target = flightSnapshots.find((snap) => snap.id === snapshotId);
      if (!target) return;

      Object.values(diffTimersRef.current).forEach((timerId) => window.clearTimeout(timerId));
      diffTimersRef.current = {};

      const now = new Date().toISOString();
      const restoredFiles: Record<string, VirtualFile> = {};
      for (const [path, content] of Object.entries(target.files)) {
        restoredFiles[path] = {
          path,
          content,
          language: inferLanguage(path),
          dirty: true,
          updatedAt: now,
        };
      }

      lastCommittedContentRef.current = { ...target.files };
      filesRef.current = restoredFiles;
      foldersRef.current = [...target.folders];
      setFiles(restoredFiles);
      setFolders([...target.folders]);

      const nextActive =
        target.activeFilePath && restoredFiles[target.activeFilePath]
          ? target.activeFilePath
          : Object.keys(restoredFiles).sort()[0] ?? null;
      activeFilePathRef.current = nextActive;
      setActiveFilePath(nextActive);

      recordTelemetry({
        arena: 'studio',
        eventType: 'edit_diff',
        filePath: nextActive ?? undefined,
        mistakeTags: [],
        payload: {
          charsBefore: 0,
          charsAfter: nextActive ? (restoredFiles[nextActive]?.content.length ?? 0) : 0,
          lineDelta: 0,
          addedLines: 0,
          removedLines: 0,
          preview: `Restored Flight Recorder snapshot: ${target.label}`,
        },
      });

      pushToast('pass', `Restored workspace to "${target.label}".`);
    },
    [flightSnapshots, recordTelemetry, pushToast]
  );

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
      focusPanel,
      maximizedPanel,
      setMaximizedPanel,
      telemetryEvents,
      recordTelemetry,
      clearTelemetry,
      workerStatus,
      workerMessage,
      isRunningCode,
      lastRun,
      runHistory,
      runTests,
      runActiveFile,
      killExecution,
      flightSnapshots,
      restoreFlightSnapshot,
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
      focusPanel,
      maximizedPanel,
      telemetryEvents,
      recordTelemetry,
      clearTelemetry,
      workerStatus,
      workerMessage,
      isRunningCode,
      lastRun,
      runHistory,
      runTests,
      runActiveFile,
      killExecution,
      flightSnapshots,
      restoreFlightSnapshot,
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