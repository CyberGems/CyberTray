/**
 * One shortcut card of the grid: grid and list variants, selection check,
 * launch/edit/context/drag handlers and the hover tooltip. Pure
 * presentation: ShortcutGrid owns the rows, the virtualizer and the focus
 * and selection state, and passes everything the card renders.
 */
import { Check, Clock, Edit } from 'lucide-react';
import { densityFromIconSize } from '../lib/appUtils';
import { shortcutIconSrc } from '../lib/iconSrc';
import MarqueeText from './MarqueeText';
import ShortcutGlyph from './ShortcutGlyph';
import { translate, translatePlural } from '../locales';
import { isStoreAppId } from '../lib/shortcutKind';
import type { CyberTrayConfig } from '../lib/configDefaults';
import type { CyberFolder, LibraryShortcut } from '../lib/appUtils';
import type { MouseEvent as ReactMouseEvent, DragEvent as ReactDragEvent } from 'react';

interface ShortcutCardProps {
  item: LibraryShortcut;
  index: number;
  viewMode: 'grid' | 'list';
  selectionMode: boolean;
  selected: boolean;
  config: CyberTrayConfig;
  tabbable: boolean;
  registerItem: (id: number, node: HTMLElement | null) => void;
  showTooltip: (e: ReactMouseEvent, text: string, subText?: string, borderColor?: string) => void;
  hideTooltip: () => void;
  onLaunch: (item: LibraryShortcut) => void;
  onSelect: (item: LibraryShortcut, index: number, e: ReactMouseEvent) => void;
  onContextMenu: (e: ReactMouseEvent, item: LibraryShortcut) => void;
  onDragStart: (e: ReactDragEvent, item: LibraryShortcut) => void;
  onOpenEditModal: (item: LibraryShortcut, e?: ReactMouseEvent) => void;
  setActiveId: (id: number | null) => void;
  activeCategory: string;
  categories: CyberFolder[];
}

  const displayTarget = (shortcut: LibraryShortcut): string =>
    isStoreAppId(shortcut?.path) ? translate('store_app_short') : String(shortcut?.path || '');

  /** En el tooltip sí cabe la explicación completa. */
  const tooltipTarget = (shortcut: LibraryShortcut): string =>
    isStoreAppId(shortcut?.path) ? translate('store_app_location') : String(shortcut?.path || '');

export default function ShortcutCard({
  item,
  index,
  viewMode,
  selectionMode,
  selected,
  config,
  tabbable,
  registerItem,
  showTooltip,
  hideTooltip,
  onLaunch,
  onSelect,
  onContextMenu,
  onDragStart,
  onOpenEditModal,
  setActiveId,
  activeCategory,
  categories,
}: ShortcutCardProps) {
  const density = densityFromIconSize(config.iconSize);
  const isSmallGrid = config.iconSize < 48;

    if (viewMode === 'list') {
      return (
        <div key={item.id} className="relative group">
          <div
            data-shortcut-id={item.id}
            ref={(node) => registerItem(item.id, node)}
            role="button"
            tabIndex={tabbable ? 0 : -1}
            aria-label={item.name}
            onFocus={() => setActiveId(item.id)}
            onClick={(e) => selectionMode ? onSelect(item, index, e) : onLaunch(item)}
            onContextMenu={(e) => {
              if (selectionMode) {
                e.preventDefault();
                e.stopPropagation();
                return;
              }
              onContextMenu(e, item);
            }}
            draggable={!selectionMode}
            onDragStart={(e) => onDragStart(e, item)}
            onMouseEnter={(e) => showTooltip(e, item.name, tooltipTarget(item))}
            onMouseLeave={hideTooltip}
            className={`rounded-xl p-2.5 flex items-center justify-between gap-3 cursor-pointer relative bg-black/20 backdrop-blur-xl border shadow-lg shadow-black/30 transition-[transform,border-color,background-color,box-shadow] duration-150 ease-out hover:bg-white/[0.07] hover:border-white/25 hover:shadow-[0_4px_14px_rgba(0,0,0,0.4)] hover:scale-[1.005] active:scale-[0.995] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--neon-glow-color)] focus-visible:ring-offset-2 focus-visible:ring-offset-slate-950 ${
              selected
                ? 'border-[var(--neon-glow-color)] ring-1 ring-[var(--neon-glow-color)] bg-[var(--neon-glow-color-raw)]/10'
                : 'border-white/5'
            }`}
          >
          {selectionMode && (
            <span
              className={`absolute -top-1.5 -left-1.5 z-20 w-4 h-4 rounded-full flex items-center justify-center border transition-all ${
                selected
                  ? 'bg-[var(--neon-glow-color)] border-[var(--neon-glow-color)] text-slate-950'
                  : 'bg-slate-950/90 border-slate-600 text-transparent'
              }`}
            >
              <Check className="w-2.5 h-2.5" strokeWidth={3} />
            </span>
          )}
          <div className="flex items-center gap-3 min-w-0 flex-1">
            <div
              className="flex-shrink-0 bg-black/30 border border-white/10 rounded-lg flex items-center justify-center overflow-hidden transition-colors duration-150 group-hover:border-white/25"
              style={{ width: `${density.listIconPx}px`, height: `${density.listIconPx}px` }}
            >
              {item.iconPath ? (
                <img src={shortcutIconSrc(item.iconPath)} alt={item.name} className="w-[85%] h-[85%] object-contain" />
              ) : (
                <ShortcutGlyph className="w-[58%] h-[58%] text-[var(--neon-glow-color)] opacity-90 transition-opacity group-hover:opacity-100" />
              )}
            </div>

            <div className="min-w-0 flex-1 text-left">
              <h4
                className="font-ui font-bold text-white truncate tracking-wide group-hover:text-[var(--neon-glow-color)] flex items-center gap-1"
                style={{ fontSize: `${density.titlePx}px` }}
              >
                <span className="truncate">{item.name}</span>
              </h4>
              <MarqueeText
                className="font-sans tracking-tight w-full text-slate-500"
                style={{ fontSize: `${density.pathPx}px` }}
                text={displayTarget(item)}
              />
            </div>
          </div>

          <div className="flex items-center gap-1.5 flex-shrink-0 z-10">
            {activeCategory === 'all' && (() => {
              const catObj = categories.find((c: CyberFolder) => c.id === item.category);
              if (!catObj) return null;
              return (
                <span
                  className="text-[9px] font-cyber font-bold px-1.5 py-0.5 rounded border uppercase tracking-wider select-none mr-1"
                  style={{
                    backgroundColor: `${catObj.color}15`,
                    borderColor: `${catObj.color}40`,
                    color: catObj.color,
                  }}
                >
                  {catObj.name}
                </span>
              );
            })()}
            {item.isFavorite && (
              <span
                className="text-[10px] text-amber-400 drop-shadow-[0_0_4px_rgba(251,191,36,0.6)]"
                onMouseEnter={(e) => showTooltip(e, translate('favorite_badge'))}
                onMouseLeave={hideTooltip}
              >★</span>
            )}
            {item.isAdmin && (
              <span
                className="text-[9px] font-ui font-bold bg-amber-500/10 border border-amber-500/30 text-amber-500 px-1 py-0.2 rounded"
                onMouseEnter={(e) => showTooltip(e, translate('shortcut_run_admin'))}
                onMouseLeave={hideTooltip}
              >
                {translate('shortcut_admin_tag')}
              </span>
            )}
            {(item.delay ?? 0) > 0 && (
              <span className="text-[9px] font-mono text-cyan-400 bg-cyan-950/20 px-1 py-0.2 rounded flex items-center gap-0.5">
                <Clock className="w-2.5 h-2.5" />
                {(item.delay ?? 0)}s
              </span>
            )}

            {!selectionMode && <span className="h-5 w-5 shrink-0" aria-hidden="true" />}
          </div>
          </div>
          {!selectionMode && (
            <button
              type="button"
              onClick={(e) => onOpenEditModal(item, e)}
              aria-label={translate('edit_launch_config')}
              onMouseEnter={(e) => showTooltip(e, translate('edit_launch_config'))}
              onMouseLeave={hideTooltip}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 focus-visible:opacity-100 rounded border border-slate-700 hover:border-[var(--neon-glow-color)] bg-slate-950 hover:bg-slate-900 text-slate-400 hover:text-white flex items-center justify-center transition-all duration-200 cursor-pointer h-5 w-5 p-0"
            >
              <Edit className="w-2.5 h-2.5" />
            </button>
          )}
        </div>
      );
    }

    return (
      <div key={item.id} className="relative group">
        <div
          data-shortcut-id={item.id}
          ref={(node) => registerItem(item.id, node)}
          role="button"
          tabIndex={tabbable ? 0 : -1}
          aria-label={item.name}
          onFocus={() => setActiveId(item.id)}
          onClick={(e) => selectionMode ? onSelect(item, index, e) : onLaunch(item)}
          onContextMenu={(e) => {
            if (selectionMode) {
              e.preventDefault();
              e.stopPropagation();
              return;
            }
            onContextMenu(e, item);
          }}
          draggable={!selectionMode}
          onDragStart={(e) => onDragStart(e, item)}
          onMouseEnter={(e) => showTooltip(e, item.name, tooltipTarget(item))}
          onMouseLeave={hideTooltip}
          className={`rounded-2xl cursor-pointer relative bg-black/20 backdrop-blur-xl border shadow-xl shadow-black/30 transition-[transform,border-color,background-color,box-shadow] duration-150 ease-out hover:bg-white/[0.07] hover:border-white/25 hover:shadow-[0_4px_14px_rgba(0,0,0,0.4)] hover:scale-[1.01] hover:-translate-y-0.5 active:scale-[0.98] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--neon-glow-color)] focus-visible:ring-offset-2 focus-visible:ring-offset-slate-950 ${
            selected
              ? 'border-[var(--neon-glow-color)] bg-[var(--neon-glow-color-raw)]/10 ring-1 ring-[var(--neon-glow-color)]'
              : 'border-white/5'
          } ${
            isSmallGrid
              ? 'p-2 flex flex-col items-center justify-center gap-1.5 text-center'
              : 'p-3 flex items-center gap-3.5 text-left'
          }`}
        >
        {selectionMode && (
          <span
            className={`absolute top-1 left-1 z-20 w-4 h-4 rounded-full flex items-center justify-center border transition-all ${
              selected
                ? 'bg-[var(--neon-glow-color)] border-[var(--neon-glow-color)] text-slate-950'
                : 'bg-slate-950/90 border-slate-600 text-transparent'
            }`}
          >
            <Check className="w-2.5 h-2.5" strokeWidth={3} />
          </span>
        )}
        <div
          className="flex-shrink-0 bg-black/30 border border-white/10 rounded-lg flex items-center justify-center overflow-hidden transition-colors duration-150 group-hover:border-white/25 relative"
          style={{ width: `${config.iconSize}px`, height: `${config.iconSize}px` }}
        >
          {item.iconPath ? (
            <img src={shortcutIconSrc(item.iconPath)} alt={item.name} className="w-[85%] h-[85%] object-contain" />
          ) : (
            <ShortcutGlyph className="w-[58%] h-[58%] text-[var(--neon-glow-color)] opacity-90 transition-opacity group-hover:opacity-100" />
          )}

          {item.isFavorite && isSmallGrid && (
            <span
              className="absolute -top-0.5 -right-0.5 text-[9px] text-amber-400 bg-slate-950/90 border border-amber-500/30 rounded-full w-3.5 h-3.5 flex items-center justify-center shadow-[0_0_4px_rgba(251,191,36,0.5)] z-10 font-sans"
              onMouseEnter={(e) => showTooltip(e, translate('favorite_badge'))}
              onMouseLeave={hideTooltip}
            >
              ★
            </span>
          )}
        </div>

        <div className={`min-w-0 ${isSmallGrid ? 'w-full text-center flex flex-col items-center' : 'flex-1 text-left'}`}>
          <h4
            className="font-ui font-bold text-white truncate tracking-wide group-hover:text-[var(--neon-glow-color)] flex items-center gap-1"
            style={{
              fontSize: `${density.titlePx}px`,
              justifyContent: isSmallGrid ? 'center' : 'flex-start',
              width: '100%'
            }}
          >
            <span className="truncate">{item.name}</span>
          </h4>

          {!isSmallGrid && (
            <MarqueeText
              className="font-sans tracking-tight w-full text-slate-500"
              style={{ fontSize: `${density.pathPx}px` }}
              text={displayTarget(item)}
            />
          )}

          {(!isSmallGrid || (activeCategory === 'all')) && (
            <div className={`flex items-center gap-1.5 mt-0.5 flex-wrap ${isSmallGrid ? 'justify-center' : 'justify-start'}`}>
              {activeCategory === 'all' && (() => {
                const catObj = categories.find((c: CyberFolder) => c.id === item.category);
                if (!catObj) return null;
                return (
                  <span
                    className="text-[9px] font-cyber font-bold px-1.2 py-0.3 rounded border uppercase tracking-wider select-none animate-fade-in"
                    style={{
                      backgroundColor: `${catObj.color}12`,
                      borderColor: `${catObj.color}30`,
                      color: catObj.color,
                      fontSize: '9px'
                    }}
                  >
                    {catObj.name}
                  </span>
                );
              })()}
              {item.isAdmin && !isSmallGrid && (
                <span
                  className="text-[9px] font-ui font-bold bg-amber-500/10 border border-amber-500/30 text-amber-500 px-1 py-0.2 rounded"
                  onMouseEnter={(e) => showTooltip(e, translate('shortcut_run_admin'))}
                  onMouseLeave={hideTooltip}
                >
                  {translate('shortcut_admin_tag')}
                </span>
              )}
              {(item.delay ?? 0) > 0 && !isSmallGrid && (
                <span className="text-[9px] font-mono text-cyan-400 bg-cyan-950/20 px-1 py-0.2 rounded flex items-center gap-0.5">
                  <Clock className="w-2.5 h-2.5" />
                  {item.delay}s
                </span>
              )}
              {(item.usageCount ?? 0) > 0 && !isSmallGrid && (
                <span className="text-[9px] font-ui tracking-wide text-slate-500/75 whitespace-nowrap">
                  {translatePlural('launch_count', item.usageCount ?? 0)}
                </span>
              )}
            </div>
          )}
        </div>

        {item.isFavorite && !isSmallGrid && (
          <span
            className="absolute right-2 top-2 text-[10px] text-amber-400 drop-shadow-[0_0_4px_rgba(251,191,36,0.6)] z-10"
            onMouseEnter={(e) => showTooltip(e, translate('favorite_badge'))}
            onMouseLeave={hideTooltip}
          >
            ★
          </span>
        )}

        </div>
        {!selectionMode && (
          <button
            type="button"
            onClick={(e) => onOpenEditModal(item, e)}
            aria-label={translate('edit_launch_config')}
            onMouseEnter={(e) => showTooltip(e, translate('edit_launch_config'))}
            onMouseLeave={hideTooltip}
            className="absolute opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 focus-visible:opacity-100 rounded border border-slate-700 hover:border-[var(--neon-glow-color)] bg-slate-950 hover:bg-slate-900 text-slate-400 hover:text-white flex items-center justify-center transition-all duration-200 cursor-pointer"
            style={{
              width: isSmallGrid ? '18px' : '24px',
              height: isSmallGrid ? '18px' : '24px',
              right: isSmallGrid ? '4px' : '8px',
              top: isSmallGrid ? '4px' : '8px',
              padding: 0
            }}
          >
            <Edit style={{ width: isSmallGrid ? '10px' : '13px', height: isSmallGrid ? '10px' : '13px' }} />
          </button>
        )}
      </div>
    );
  };

  /** Mensajes y acciones sobre el fondo, sin un panel adicional. */
