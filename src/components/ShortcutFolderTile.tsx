/**
 * One folder tile of the explorer strip: grid and list variants, drag and
 * drop targets, roving focus and the hover tooltip with the folder path.
 * Pure presentation: ShortcutGrid owns the strip state and passes handlers.
 */
import { memo } from 'react';
import { translate, translatePlural } from '../locales';
import { ChevronRight, Folder } from 'lucide-react';
import { densityFromIconSize, getFolderPath, type CyberFolder } from '../lib/appUtils';
import { resolveIconOnly, type CyberTrayConfig } from '../lib/configDefaults';
import MarqueeText from './MarqueeText';
import type { DragEvent as ReactDragEvent, MouseEvent as ReactMouseEvent } from 'react';

interface ShortcutFolderTileProps {
  folder: CyberFolder;
  index: number;
  viewMode: 'grid' | 'list';
  config: CyberTrayConfig;
  categories: CyberFolder[];
  folderShortcutCounts?: Map<string, number>;
  folderTiles: CyberFolder[];
  selectionMode: boolean;
  columnCount: number;
  dropFolderId: string | null;
  draggingFolderId: string | null;
  tabbable: boolean;
  showTooltip: (e: ReactMouseEvent, text: string, subText?: string, borderColor?: string) => void;
  hideTooltip: () => void;
  onOpenFolder?: (id: string) => void;
  onFocusFolder: (folder: CyberFolder) => void;
  onFolderDragStart?: (e: ReactDragEvent, folder: CyberFolder) => void;
  onFolderDragEnd?: () => void;
  onDropFolderChange?: (id: string | null) => void;
  onFolderDrop?: (e: ReactDragEvent, folder: CyberFolder) => void;
  onFolderContextMenu?: (e: ReactMouseEvent, folder: CyberFolder) => void;
  setActiveFolderId: (id: string | null) => void;
  registerFolder: (id: string, node: HTMLElement | null) => void;
}



function ShortcutFolderTile({
  folder,
  index,
  viewMode,
  config,
  categories,
  folderShortcutCounts,
  folderTiles,
  selectionMode,
  columnCount,
  dropFolderId,
  draggingFolderId,
  tabbable,
  showTooltip,
  hideTooltip,
  onOpenFolder,
  onFocusFolder,
  onFolderDragStart,
  onFolderDragEnd,
  onDropFolderChange,
  onFolderDrop,
  onFolderContextMenu,
  setActiveFolderId,
  registerFolder,
}: ShortcutFolderTileProps) {
  const density = densityFromIconSize(config.iconSize);
  // Icon-only hides the label column; the name stays in the tooltip and aria-label.
  const hideText = resolveIconOnly(config);
  const folderSubtitle = (folder: CyberFolder): string => {
    const shortcutCount = folderShortcutCounts?.get(folder.id) || 0;
    const childCount = categories.filter((candidate: CyberFolder) => candidate.parentId === folder.id).length;
    if (shortcutCount === 0 && childCount === 0) return translate('explorer_folder_empty');

    const parts: string[] = [];
    if (shortcutCount > 0) {
      parts.push(translatePlural('explorer_folder_items', shortcutCount));
    }
    if (childCount > 0) {
      parts.push(translatePlural('explorer_folder_children', childCount));
    }
    return parts.join(' · ');
  };
    const isSmallGrid = config.iconSize < 48;
    const subtitle = folderSubtitle(folder);
    const isDropTarget = dropFolderId === folder.id;
    const isDragging = draggingFolderId === folder.id;

    const open = () => {
      if (selectionMode) return;
      hideTooltip();
      onOpenFolder?.(folder.id);
    };

    const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        e.stopPropagation();
        open();
        return;
      }

      const step = e.key === 'ArrowRight' ? 1
        : e.key === 'ArrowLeft' ? -1
          : e.key === 'ArrowDown' ? columnCount
            : e.key === 'ArrowUp' ? -columnCount
              : e.key === 'Home' ? -folderTiles.length
                : e.key === 'End' ? folderTiles.length
                  : 0;
      if (step === 0) return;

      const target = e.key === 'Home' ? 0 : e.key === 'End' ? folderTiles.length - 1 : index + step;
      // Al agotarse la franja, las flechas siguen su curso natural hacia los
      // accesos: la rejilla recibe la tecla y enfoca el primero o el último.
      if (target < 0 || target >= folderTiles.length || target === index) return;
      e.preventDefault();
      e.stopPropagation();
      onFocusFolder(folderTiles[target]);
    };

    const dragProps = {
      draggable: !selectionMode,
      onDragStart: (e: React.DragEvent) => onFolderDragStart?.(e, folder),
      onDragEnd: () => onFolderDragEnd?.(),
      onDragOver: (e: React.DragEvent) => {
        if (selectionMode) return;
        e.preventDefault();
        e.stopPropagation();
        e.dataTransfer.dropEffect = 'move';
        onDropFolderChange?.(folder.id);
      },
      onDragLeave: () => onDropFolderChange?.(null),
      onDrop: (e: React.DragEvent) => {
        if (selectionMode) return;
        onFolderDrop?.(e, folder);
        onDropFolderChange?.(null);
      },
    };

    const sharedProps = {
      role: 'button' as const,
      tabIndex: selectionMode ? -1 : tabbable ? 0 : -1,
      'aria-label': `${translate('explorer_open_folder')}: ${folder.name}`,
      onFocus: () => setActiveFolderId(folder.id),
      onClick: open,
      onKeyDown: handleKeyDown,
      onContextMenu: (e: React.MouseEvent) => {
        if (selectionMode) {
          e.preventDefault();
          e.stopPropagation();
          return;
        }
        onFolderContextMenu?.(e, folder);
      },
      onMouseEnter: (e: React.MouseEvent) => {
        const path = getFolderPath(categories as CyberFolder[], folder.id).map(step => step.name).join(' / ');
        showTooltip(e, folder.name, path);
      },
      onMouseLeave: hideTooltip,
      ...dragProps,
    };

    const stateClasses = `${isDropTarget ? 'border-[var(--neon-glow-color)] ring-1 ring-[var(--neon-glow-color)]' : 'border-[var(--ct-border-1)]'} ${
      isDragging ? 'opacity-40' : ''
    } ${selectionMode ? 'cursor-default opacity-70' : 'cursor-pointer hover:bg-[var(--ct-card-hover)] hover:border-[var(--ct-border-5)] hover:shadow-[var(--ct-card-shadow-hover)] hover:scale-[1.01] hover:-translate-y-0.5 active:scale-[0.98]'}`;

    const iconBox = (size: number) => (
      <div
        className="flex-shrink-0 rounded-lg flex items-center justify-center overflow-hidden border transition-colors duration-150"
        style={{
          width: `${size}px`,
          height: `${size}px`,
          backgroundColor: `${folder.color}14`,
          borderColor: isDropTarget ? undefined : `${folder.color}38`,
        }}
      >
        <Folder
          className="transition-transform duration-150 group-hover:scale-105"
          style={{ width: '56%', height: '56%', color: folder.color }}
          strokeWidth={1.7}
        />
      </div>
    );

    if (viewMode === 'list') {
      return (
        <div
          key={folder.id}
          {...sharedProps}
          ref={(node) => registerFolder(folder.id, node)}
          className={`ct-card rounded-xl px-2.5 py-1.5 flex items-center justify-between gap-3 relative group bg-[var(--ct-surface-1)] backdrop-blur-xl border shadow-[var(--ct-card-shadow)] transition-[transform,border-color,background-color,box-shadow] duration-150 ease-out focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--neon-glow-color)] focus-visible:ring-offset-2 focus-visible:ring-offset-slate-950 ${stateClasses}`}
        >
          <div className="flex items-center gap-3 min-w-0 flex-1">
            {iconBox(density.listIconPx)}
            {!hideText && (
            <div className="min-w-0 flex-1 text-left">
              <h4
                className="font-ui font-bold text-[var(--ct-text)] tracking-wide group-hover:text-[var(--neon-glow-color)]"
                style={{ fontSize: `${density.titlePx}px` }}
              >
                <MarqueeText text={folder.name} />
              </h4>
              <MarqueeText
                className="font-sans tracking-tight w-full text-[var(--ct-text-4)]"
                style={{ fontSize: `${density.pathPx}px` }}
                text={subtitle}
              />
            </div>
            )}
          </div>
          {!hideText && (
          <ChevronRight className="ct-chevron w-4 h-4 text-[var(--ct-text-5)] group-hover:text-[var(--neon-glow-color)] transition-colors shrink-0" />
          )}
        </div>
      );
    }

    return (
      <div
        key={folder.id}
        {...sharedProps}
        ref={(node) => registerFolder(folder.id, node)}
        className={`ct-card rounded-2xl relative group bg-[var(--ct-surface-1)] backdrop-blur-xl border shadow-[var(--ct-card-shadow-lg)] transition-[transform,border-color,background-color,box-shadow] duration-150 ease-out focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--neon-glow-color)] focus-visible:ring-offset-2 focus-visible:ring-offset-slate-950 ${stateClasses} ${
          hideText
            ? 'p-2 flex items-center justify-center'
            : isSmallGrid
              ? 'p-2 flex flex-col items-center justify-center gap-1.5 text-center'
              : 'p-3 flex items-center gap-3.5 text-left'
        }`}
      >
        {iconBox(config.iconSize)}
        {!hideText && (
        <div className={`min-w-0 ${isSmallGrid ? 'w-full text-center flex flex-col items-center' : 'flex-1 text-left'}`}>
          <h4
            className="font-ui font-bold text-[var(--ct-text)] tracking-wide group-hover:text-[var(--neon-glow-color)]"
            style={{ fontSize: `${density.titlePx}px`, width: '100%' }}
          >
            <MarqueeText text={folder.name} />
          </h4>
          <MarqueeText
            className="font-sans tracking-tight w-full text-[var(--ct-text-4)]"
            style={{ fontSize: `${density.pathPx}px` }}
            text={subtitle}
          />
        </div>
        )}
      </div>
    );
  };

export default memo(ShortcutFolderTile);
