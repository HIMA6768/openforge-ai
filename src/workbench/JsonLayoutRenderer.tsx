import { Fragment, useRef, type ReactNode } from 'react';
import { Maximize2, Minimize2 } from 'lucide-react';
import type { LayoutNode, PanelId, SplitNode, TabsNode } from '@/types/workbench';
import { PANEL_META } from '@/workbench/defaultLayout';

interface JsonLayoutRendererProps {
  layout: LayoutNode;
  maximizedPanel: PanelId | null;
  onResizeSplit: (splitId: string, sizes: number[]) => void;
  onSelectTab: (tabsNodeId: string, panelId: PanelId) => void;
  onToggleMaximize: (panelId: PanelId | null) => void;
  renderPanel: (panelId: PanelId) => ReactNode;
}

const MIN_PANE_PERCENT = 14;

function SplitPaneView({
  node,
  onResizeSplit,
  onSelectTab,
  onToggleMaximize,
  renderPanel,
}: {
  node: SplitNode;
  onResizeSplit: (splitId: string, sizes: number[]) => void;
  onSelectTab: (tabsNodeId: string, panelId: PanelId) => void;
  onToggleMaximize: (panelId: PanelId | null) => void;
  renderPanel: (panelId: PanelId) => ReactNode;
}) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const isHorizontal = node.direction === 'horizontal';

  const startResize = (dividerIndex: number, startCoord: number) => {
    const container = containerRef.current;
    if (!container) return;

    const rect = container.getBoundingClientRect();
    const totalPixels = isHorizontal ? rect.width : rect.height;
    if (totalPixels <= 0) return;

    const initialSizes = [...node.sizes];
    const leftInitial = initialSizes[dividerIndex];
    const rightInitial = initialSizes[dividerIndex + 1];
    const combined = leftInitial + rightInitial;

    const prevCursor = document.body.style.cursor;
    const prevSelect = document.body.style.userSelect;
    document.body.style.cursor = isHorizontal ? 'col-resize' : 'row-resize';
    document.body.style.userSelect = 'none';

    const onMouseMove = (moveEvent: MouseEvent) => {
      const currentCoord = isHorizontal ? moveEvent.clientX : moveEvent.clientY;
      const deltaPercent = ((currentCoord - startCoord) / totalPixels) * 100;

      let nextLeft = leftInitial + deltaPercent;
      let nextRight = rightInitial - deltaPercent;

      if (nextLeft < MIN_PANE_PERCENT) {
        nextLeft = MIN_PANE_PERCENT;
        nextRight = combined - MIN_PANE_PERCENT;
      } else if (nextRight < MIN_PANE_PERCENT) {
        nextRight = MIN_PANE_PERCENT;
        nextLeft = combined - MIN_PANE_PERCENT;
      }

      const updated = [...initialSizes];
      updated[dividerIndex] = Number(nextLeft.toFixed(2));
      updated[dividerIndex + 1] = Number(nextRight.toFixed(2));
      onResizeSplit(node.id, updated);
    };

    const onMouseUp = () => {
      document.body.style.cursor = prevCursor;
      document.body.style.userSelect = prevSelect;
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', onMouseUp);
    };

    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup', onMouseUp);
  };

  return (
    <div
      ref={containerRef}
      className={`flex h-full w-full min-h-0 min-w-0 ${
        isHorizontal ? 'flex-row' : 'flex-col'
      }`}
    >
      {node.children.map((child, index) => {
        const size = node.sizes[index] ?? 100 / node.children.length;
        return (
          <Fragment key={child.id}>
            <div
              style={{ flexBasis: `${size}%`, flexGrow: size, flexShrink: 1 }}
              className="min-h-0 min-w-0 overflow-hidden"
            >
              <LayoutNodeView
                node={child}
                onResizeSplit={onResizeSplit}
                onSelectTab={onSelectTab}
                onToggleMaximize={onToggleMaximize}
                renderPanel={renderPanel}
              />
            </div>

            {index < node.children.length - 1 && (
              <div
                role="separator"
                aria-orientation={isHorizontal ? 'vertical' : 'horizontal'}
                title="Drag to resize pane"
                onMouseDown={(event) => {
                  event.preventDefault();
                  startResize(index, isHorizontal ? event.clientX : event.clientY);
                }}
                className={`group shrink-0 flex items-center justify-center transition-colors ${
                  isHorizontal
                    ? 'w-1.5 cursor-col-resize hover:bg-[#0EA5E9]/30'
                    : 'h-1.5 cursor-row-resize hover:bg-[#0EA5E9]/30'
                }`}
              >
                <div
                  className={`rounded-full bg-slate-300 dark:bg-[#1E293B] group-hover:bg-[#0EA5E9] transition-colors ${
                    isHorizontal ? 'w-0.5 h-8' : 'h-0.5 w-8'
                  }`}
                />
              </div>
            )}
          </Fragment>
        );
      })}
    </div>
  );
}

function TabsPaneView({
  node,
  onSelectTab,
  onToggleMaximize,
  renderPanel,
}: {
  node: TabsNode;
  onSelectTab: (tabsNodeId: string, panelId: PanelId) => void;
  onToggleMaximize: (panelId: PanelId | null) => void;
  renderPanel: (panelId: PanelId) => ReactNode;
}) {
  return (
    <section className="flex flex-col h-full w-full min-h-0 min-w-0 rounded-xl border border-slate-200 dark:border-[#1E293B] bg-white dark:bg-[#111827] overflow-hidden shadow-sm">
      <div className="h-9 shrink-0 px-2 border-b border-slate-200 dark:border-[#1E293B] bg-slate-50/90 dark:bg-[#0B1120]/70 flex items-center justify-between gap-2">
        <div className="flex items-center gap-1 overflow-x-auto no-scrollbar">
          {node.tabs.map((panelId) => {
            const meta = PANEL_META[panelId];
            const isActive = node.activeTab === panelId;
            return (
              <button
                key={panelId}
                type="button"
                onClick={() => onSelectTab(node.id, panelId)}
                className={`relative px-2.5 py-1 rounded-md text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap transition-colors ${
                  isActive
                    ? 'bg-white dark:bg-[#111827] text-slate-900 dark:text-slate-100 shadow-sm ring-1 ring-slate-200 dark:ring-[#1E293B]'
                    : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                }`}
              >
                {isActive && (
                  <span className="h-1.5 w-1.5 rounded-full bg-[#0EA5E9] shrink-0" />
                )}
                <span>{meta.title}</span>
                {meta.badge && (
                  <span
                    className={`text-[10px] font-mono px-1.5 py-0.2 rounded ${
                      meta.stageReady
                        ? 'bg-sky-500/10 text-sky-600 dark:text-[#0EA5E9]'
                        : 'bg-slate-200/80 dark:bg-[#1E293B] text-slate-500 dark:text-slate-400'
                    }`}
                  >
                    {meta.badge}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        <button
          type="button"
          onClick={() => onToggleMaximize(node.activeTab)}
          title="Maximize panel"
          aria-label="Maximize panel"
          className="h-6 w-6 shrink-0 inline-flex items-center justify-center rounded-md text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-200/70 dark:hover:bg-[#1E293B] transition-colors"
        >
          <Maximize2 className="h-3.5 w-3.5" />
        </button>
      </div>

      <div className="flex-1 min-h-0 min-w-0 overflow-hidden">
        {renderPanel(node.activeTab)}
      </div>
    </section>
  );
}

function LayoutNodeView({
  node,
  onResizeSplit,
  onSelectTab,
  onToggleMaximize,
  renderPanel,
}: {
  node: LayoutNode;
  onResizeSplit: (splitId: string, sizes: number[]) => void;
  onSelectTab: (tabsNodeId: string, panelId: PanelId) => void;
  onToggleMaximize: (panelId: PanelId | null) => void;
  renderPanel: (panelId: PanelId) => ReactNode;
}) {
  if (node.type === 'split') {
    return (
      <SplitPaneView
        node={node}
        onResizeSplit={onResizeSplit}
        onSelectTab={onSelectTab}
        onToggleMaximize={onToggleMaximize}
        renderPanel={renderPanel}
      />
    );
  }

  return (
    <TabsPaneView
      node={node}
      onSelectTab={onSelectTab}
      onToggleMaximize={onToggleMaximize}
      renderPanel={renderPanel}
    />
  );
}

export default function JsonLayoutRenderer({
  layout,
  maximizedPanel,
  onResizeSplit,
  onSelectTab,
  onToggleMaximize,
  renderPanel,
}: JsonLayoutRendererProps) {
  if (maximizedPanel) {
    const meta = PANEL_META[maximizedPanel];
    return (
      <section className="flex flex-col h-full w-full min-h-0 rounded-xl border border-slate-200 dark:border-[#1E293B] bg-white dark:bg-[#111827] overflow-hidden shadow-sm">
        <div className="h-9 shrink-0 px-3 border-b border-slate-200 dark:border-[#1E293B] bg-slate-50/90 dark:bg-[#0B1120]/70 flex items-center justify-between">
          <div className="flex items-center gap-2 text-xs font-medium">
            <span className="h-1.5 w-1.5 rounded-full bg-[#0EA5E9]" />
            <span>{meta.title}</span>
            <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-sky-500/10 text-sky-600 dark:text-[#0EA5E9]">
              Maximized
            </span>
          </div>
          <button
            type="button"
            onClick={() => onToggleMaximize(null)}
            className="inline-flex items-center gap-1.5 px-2 py-1 rounded-md text-xs text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-[#1E293B] transition-colors"
          >
            <Minimize2 className="h-3.5 w-3.5" />
            Restore Split
          </button>
        </div>
        <div className="flex-1 min-h-0 overflow-hidden">{renderPanel(maximizedPanel)}</div>
      </section>
    );
  }

  return (
    <LayoutNodeView
      node={layout}
      onResizeSplit={onResizeSplit}
      onSelectTab={onSelectTab}
      onToggleMaximize={onToggleMaximize}
      renderPanel={renderPanel}
    />
  );
}