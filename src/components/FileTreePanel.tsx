import { useMemo, useState, type FormEvent } from 'react';
import {
  Check,
  ChevronDown,
  ChevronRight,
  FileCode2,
  FilePlus,
  FileText,
  Folder,
  FolderOpen,
  FolderPlus,
  Pencil,
  Trash2,
  X,
} from 'lucide-react';
import { useWorkspace } from '@/context/WorkspaceContext';

interface TreeNode {
  name: string;
  path: string;
  type: 'folder' | 'file';
  dirty?: boolean;
  children: TreeNode[];
}

function buildTree(
  folders: string[],
  filePaths: string[],
  dirtyMap: Record<string, boolean>
): TreeNode[] {
  const root: TreeNode[] = [];
  const folderIndex = new Map<string, TreeNode>();

  const ensureFolder = (folderPath: string): TreeNode => {
    const existing = folderIndex.get(folderPath);
    if (existing) return existing;

    const parts = folderPath.split('/');
    const name = parts[parts.length - 1];
    const node: TreeNode = {
      name,
      path: folderPath,
      type: 'folder',
      children: [],
    };
    folderIndex.set(folderPath, node);

    if (parts.length === 1) {
      root.push(node);
    } else {
      const parent = ensureFolder(parts.slice(0, -1).join('/'));
      parent.children.push(node);
    }
    return node;
  };

  for (const folder of folders) {
    ensureFolder(folder);
  }

  for (const filePath of filePaths) {
    const parts = filePath.split('/');
    const name = parts[parts.length - 1];
    const fileNode: TreeNode = {
      name,
      path: filePath,
      type: 'file',
      dirty: Boolean(dirtyMap[filePath]),
      children: [],
    };

    if (parts.length === 1) {
      root.push(fileNode);
    } else {
      const parent = ensureFolder(parts.slice(0, -1).join('/'));
      parent.children.push(fileNode);
    }
  }

  const sortNodes = (nodes: TreeNode[]): TreeNode[] =>
    nodes
      .sort((a, b) => {
        if (a.type !== b.type) return a.type === 'folder' ? -1 : 1;
        return a.name.localeCompare(b.name);
      })
      .map((node) => ({
        ...node,
        children: sortNodes(node.children),
      }));

  return sortNodes(root);
}

export default function FileTreePanel() {
  const {
    files,
    folders,
    activeFilePath,
    selectFile,
    createFile,
    createFolder,
    renameNode,
    deleteNode,
  } = useWorkspace();

  const [expanded, setExpanded] = useState<Record<string, boolean>>({
    src: true,
    'src/utils': true,
    tests: true,
  });

  const [creatingMode, setCreatingMode] = useState<'file' | 'folder' | null>(null);
  const [newPathInput, setNewPathInput] = useState<string>('');
  const [formError, setFormError] = useState<string | null>(null);

  const [renaming, setRenaming] = useState<{
    path: string;
    type: 'file' | 'folder';
    value: string;
  } | null>(null);

  const tree = useMemo(() => {
    const filePaths = Object.keys(files);
    const dirtyMap = Object.fromEntries(
      Object.entries(files).map(([path, file]) => [path, file.dirty])
    );
    return buildTree(folders, filePaths, dirtyMap);
  }, [files, folders]);

  const toggleFolder = (path: string) => {
    setExpanded((prev) => ({ ...prev, [path]: !(prev[path] ?? true) }));
  };

  const openCreateForm = (mode: 'file' | 'folder') => {
    setCreatingMode(mode);
    setNewPathInput(mode === 'file' ? 'src/helper.py' : 'src/modules');
    setFormError(null);
  };

  const handleCreateSubmit = (event: FormEvent) => {
    event.preventDefault();
    if (!creatingMode) return;
    const result =
      creatingMode === 'file'
        ? createFile(newPathInput)
        : createFolder(newPathInput);

    if (!result.ok) {
      setFormError(result.error ?? 'Could not create item.');
      return;
    }

    const parts = newPathInput.trim().replace(/\\/g, '/').split('/');
    if (parts.length > 1) {
      setExpanded((prev) => {
        const next = { ...prev };
        for (let i = 1; i <= parts.length; i += 1) {
          next[parts.slice(0, i).join('/')] = true;
        }
        return next;
      });
    }

    setCreatingMode(null);
    setNewPathInput('');
    setFormError(null);
  };

  const handleRenameSubmit = (event: FormEvent) => {
    event.preventDefault();
    if (!renaming) return;
    const result = renameNode(renaming.path, renaming.value, renaming.type);
    if (!result.ok) {
      setFormError(result.error ?? 'Rename failed.');
      return;
    }
    setRenaming(null);
    setFormError(null);
  };

  const renderNodes = (nodes: TreeNode[], depth = 0) =>
    nodes.map((node) => {
      const isFolder = node.type === 'folder';
      const isOpen = expanded[node.path] ?? true;
      const isSelected = !isFolder && activeFilePath === node.path;
      const isRenamingThis = renaming?.path === node.path && renaming?.type === node.type;

      return (
        <div key={`${node.type}:${node.path}`}>
          {isRenamingThis ? (
            <form
              onSubmit={handleRenameSubmit}
              style={{ paddingLeft: `${depth * 14 + 8}px` }}
              className="pr-2 py-1 flex items-center gap-1"
            >
              <input
                type="text"
                autoFocus
                value={renaming.value}
                onChange={(e) => setRenaming({ ...renaming, value: e.target.value })}
                onKeyDown={(e) => {
                  if (e.key === 'Escape') {
                    setRenaming(null);
                    setFormError(null);
                  }
                }}
                className="flex-1 min-w-0 rounded border border-[#0EA5E9] bg-slate-50 dark:bg-[#0B1120] px-1.5 py-0.5 text-xs font-mono focus:outline-none"
              />
              <button
                type="submit"
                aria-label="Confirm rename"
                className="p-1 rounded text-emerald-500 hover:bg-emerald-500/10"
              >
                <Check className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                aria-label="Cancel rename"
                onClick={() => {
                  setRenaming(null);
                  setFormError(null);
                }}
                className="p-1 rounded text-slate-400 hover:bg-slate-200 dark:hover:bg-[#1E293B]"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </form>
          ) : (
            <div
              style={{ paddingLeft: `${depth * 14 + 8}px` }}
              className={`group pr-2 py-1.5 flex items-center justify-between gap-1 text-xs cursor-pointer select-none transition-colors ${
                isSelected
                  ? 'bg-sky-500/15 text-sky-700 dark:text-sky-300 font-medium'
                  : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#1E293B]/60'
              }`}
              onClick={() => {
                if (isFolder) {
                  toggleFolder(node.path);
                } else {
                  selectFile(node.path);
                }
              }}
            >
              <div className="flex items-center gap-1.5 min-w-0">
                {isFolder ? (
                  <>
                    {isOpen ? (
                      <ChevronDown className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                    ) : (
                      <ChevronRight className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                    )}
                    {isOpen ? (
                      <FolderOpen className="h-3.5 w-3.5 text-[#0EA5E9] shrink-0" />
                    ) : (
                      <Folder className="h-3.5 w-3.5 text-[#0EA5E9] shrink-0" />
                    )}
                  </>
                ) : (
                  <>
                    <span className="w-3.5 shrink-0" />
                    {node.name.endsWith('.py') ? (
                      <FileCode2 className="h-3.5 w-3.5 text-[#14B8A6] shrink-0" />
                    ) : (
                      <FileText className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                    )}
                  </>
                )}
                <span className="font-mono truncate">{node.name}</span>
                {node.dirty && (
                  <span
                    title="Modified in session"
                    className="h-1.5 w-1.5 rounded-full bg-[#F59E0B] shrink-0"
                  />
                )}
              </div>

              <div className="flex items-center gap-0.5 opacity-0 group-hover:opacity-100 transition-opacity shrink-0">
                <button
                  type="button"
                  title="Rename"
                  aria-label={`Rename ${node.name}`}
                  onClick={(e) => {
                    e.stopPropagation();
                    setRenaming({ path: node.path, type: node.type, value: node.path });
                    setFormError(null);
                  }}
                  className="p-1 rounded text-slate-400 hover:text-sky-500 hover:bg-sky-500/10"
                >
                  <Pencil className="h-3 w-3" />
                </button>
                <button
                  type="button"
                  title="Delete"
                  aria-label={`Delete ${node.name}`}
                  onClick={(e) => {
                    e.stopPropagation();
                    deleteNode(node.path, node.type);
                  }}
                  className="p-1 rounded text-slate-400 hover:text-[#F43F5E] hover:bg-rose-500/10"
                >
                  <Trash2 className="h-3 w-3" />
                </button>
              </div>
            </div>
          )}

          {isFolder && isOpen && node.children.length > 0 && (
            <div>{renderNodes(node.children, depth + 1)}</div>
          )}
        </div>
      );
    });

  return (
    <div className="flex flex-col h-full min-h-0">
      {/* Toolbar */}
      <div className="px-3 py-2 border-b border-slate-200 dark:border-[#1E293B] flex items-center justify-between gap-2 shrink-0">
        <span className="text-[11px] font-mono uppercase tracking-wider text-slate-500 dark:text-slate-400">
          Workspace ({Object.keys(files).length})
        </span>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => openCreateForm('file')}
            title="New File"
            className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-medium bg-slate-100 dark:bg-[#0B1120] border border-slate-200 dark:border-[#1E293B] text-slate-700 dark:text-slate-300 hover:border-[#0EA5E9] hover:text-[#0EA5E9] transition-colors"
          >
            <FilePlus className="h-3 w-3" />
            File
          </button>
          <button
            type="button"
            onClick={() => openCreateForm('folder')}
            title="New Folder"
            className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-medium bg-slate-100 dark:bg-[#0B1120] border border-slate-200 dark:border-[#1E293B] text-slate-700 dark:text-slate-300 hover:border-[#0EA5E9] hover:text-[#0EA5E9] transition-colors"
          >
            <FolderPlus className="h-3 w-3" />
            Folder
          </button>
        </div>
      </div>

      {/* Inline Create Form */}
      {creatingMode && (
        <form
          onSubmit={handleCreateSubmit}
          className="p-2.5 border-b border-slate-200 dark:border-[#1E293B] bg-sky-500/5 space-y-2 shrink-0"
        >
          <div className="text-[11px] font-medium text-sky-700 dark:text-sky-300">
            New {creatingMode === 'file' ? 'File Path' : 'Folder Path'}
          </div>
          <div className="flex items-center gap-1">
            <input
              type="text"
              autoFocus
              value={newPathInput}
              onChange={(e) => setNewPathInput(e.target.value)}
              placeholder={creatingMode === 'file' ? 'src/new_file.py' : 'src/new_folder'}
              className="flex-1 min-w-0 rounded-md border border-slate-300 dark:border-[#1E293B] bg-white dark:bg-[#0B1120] px-2 py-1 text-xs font-mono focus:outline-none focus:border-[#0EA5E9]"
            />
            <button
              type="submit"
              className="px-2 py-1 rounded-md text-xs font-medium bg-[#0EA5E9] text-white hover:brightness-110"
            >
              Add
            </button>
            <button
              type="button"
              onClick={() => {
                setCreatingMode(null);
                setFormError(null);
              }}
              aria-label="Cancel creation"
              className="p-1 rounded-md text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </form>
      )}

      {formError && (
        <div className="px-3 py-1.5 text-[11px] text-rose-600 dark:text-[#F43F5E] bg-rose-500/10 border-b border-rose-500/20 shrink-0">
          {formError}
        </div>
      )}

      {/* Tree Listing */}
      <div className="flex-1 min-h-0 overflow-y-auto py-1.5">
        {tree.length === 0 ? (
          <div className="px-4 py-8 text-center text-xs text-slate-500 dark:text-slate-400">
            Workspace is empty. Click <strong>+ File</strong> to create a Python module.
          </div>
        ) : (
          renderNodes(tree)
        )}
      </div>
    </div>
  );
}