/**
 * One shortcut card of the grid: grid and list variants, selection check,
 * launch/edit/context/drag handlers and the hover tooltip. Pure
 * presentation: ShortcutGrid owns the rows, the virtualizer and the focus
 * and selection state, and passes everything the card renders.
 */
import { memo } from 'react';
import { Check, Edit } from 'lucide-react';
import { densityFromIconSize } from '../lib/appUtils';
import { shortcutIconSrc } from '../lib/iconSrc';
import MarqueeText from './MarqueeText';
import ShortcutGlyph from './ShortcutGlyph';
import ShortcutBadges from './ShortcutBadges';
import { translate } from '../locales';
import { isStoreAppId } from '../lib/shortcutKind';
import { resolveIconOnly, type CyberTrayConfig } from '../lib/configDefaults';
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

function ShortcutCard({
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
  // Icon-only hides the text column and badges; the name stays in the tooltip
  // (the card's onMouseEnter already passes item.name) and in aria-label.
  const hideText = resolveIconOnly(config);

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
            className={`ct-card rounded-xl px-2.5 py-1.5 flex items-center justify-between gap-3 cursor-pointer relative bg-[var(--ct-surface-1)] backdrop-blur-xl border shadow-[var(--ct-card-shadow)] transition-[transform,border-color,background-color,box-shadow] duration-150 ease-out hover:bg-[var(--ct-card-hover)] hover:border-[var(--ct-border-5)] hover:shadow-[var(--ct-card-shadow-hover)] hover:scale-[1.005] active:scale-[0.995] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--neon-glow-color)] focus-visible:ring-offset-2 focus-visible:ring-offset-slate-950 ${
              selected
                ? 'border-[var(--neon-glow-color)] ring-1 ring-[var(--neon-glow-color)] bg-[var(--neon-glow-color-raw)]/10'
                : 'border-[var(--ct-border-1)]'
            }`}
          >
          {selectionMode && (
            <span
              className={`absolute -top-1.5 -left-1.5 z-20 w-4 h-4 rounded-full flex items-center justify-center border transition-all ${
                selected
                  ? 'bg-[var(--neon-glow-color)] border-[var(--neon-glow-color)] text-[var(--ct-on-neon)]'
                  : 'bg-[var(--ct-bg-deep-90)] border-[var(--ct-border-muted)] text-transparent'
              }`}
            >
              <Check className="w-2.5 h-2.5" strokeWidth={3} />
            </span>
          )}
          <div className="flex items-center gap-3 min-w-0 flex-1">
            <div
              className="flex-shrink-0 bg-[var(--ct-surface-2)] border border-[var(--ct-border-2)] rounded-lg flex items-center justify-center overflow-hidden transition-colors duration-150 group-hover:border-[var(--ct-border-5)]"
              style={{ width: `${density.listIconPx}px`, height: `${density.listIconPx}px` }}
            >
              {item.iconPath ? (
                <img src={shortcutIconSrc(item.iconPath)} alt={item.name} className="w-[85%] h-[85%] object-contain" />
              ) : (
                <ShortcutGlyph className="w-[58%] h-[58%] ct-icon text-[var(--neon-glow-color)] opacity-90 transition-opacity group-hover:opacity-100" />
              )}
            </div>

            {!hideText && (
            <div className="min-w-0 flex-1 text-left">
              <h4
                className="font-ui font-bold text-[var(--ct-text)] tracking-wide group-hover:text-[var(--neon-glow-color)] flex items-center gap-1 min-w-0"
                style={{ fontSize: `${density.titlePx}px` }}
              >
                <MarqueeText text={item.name} className="min-w-0 flex-1" />
              </h4>
              <MarqueeText
                className="font-sans tracking-tight w-full text-[var(--ct-text-4)]"
                style={{ fontSize: `${density.pathPx}px` }}
                text={displayTarget(item)}
              />
            </div>
            )}
          </div>

          {!hideText && (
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
            <ShortcutBadges
              item={item}
              variant="list"
              showTooltip={showTooltip}
              hideTooltip={hideTooltip}
            />

            {!selectionMode && <span className="h-5 w-5 shrink-0" aria-hidden="true" />}
          </div>
          )}
          </div>
          {/* En solo-iconos la fila no lleva botón de editar: sin él no queda
              un hueco reservado que se lea como un placeholder vacío. */}
          {!selectionMode && !hideText && (
            <button
              type="button"
              onClick={(e) => onOpenEditModal(item, e)}
              aria-label={translate('edit_launch_config')}
              onMouseEnter={(e) => showTooltip(e, translate('edit_launch_config'))}
              onMouseLeave={hideTooltip}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 focus-visible:opacity-100 rounded border border-[var(--ct-border-control)] hover:border-[var(--neon-glow-color)] bg-[var(--ct-bg-deep)] hover:bg-[var(--ct-bg-elevated)] text-[var(--ct-text-3)] hover:text-[var(--ct-text)] flex items-center justify-center transition-all duration-200 cursor-pointer h-5 w-5 p-0"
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
          className={`ct-card rounded-2xl cursor-pointer relative bg-[var(--ct-surface-1)] backdrop-blur-xl border shadow-[var(--ct-card-shadow-lg)] transition-[transform,border-color,background-color,box-shadow] duration-150 ease-out hover:bg-[var(--ct-card-hover)] hover:border-[var(--ct-border-5)] hover:shadow-[var(--ct-card-shadow-hover)] hover:scale-[1.01] hover:-translate-y-0.5 active:scale-[0.98] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--neon-glow-color)] focus-visible:ring-offset-2 focus-visible:ring-offset-slate-950 ${
            selected
              ? 'border-[var(--neon-glow-color)] bg-[var(--neon-glow-color-raw)]/10 ring-1 ring-[var(--neon-glow-color)]'
              : 'border-[var(--ct-border-1)]'
          } ${
            hideText
              ? 'p-2 flex items-center justify-center'
              : isSmallGrid
                ? 'p-2 flex flex-col items-center justify-center gap-1.5 text-center'
                : 'p-3 flex items-center gap-3.5 text-left'
          }`}
        >
        {selectionMode && (
          <span
            className={`absolute top-1 left-1 z-20 w-4 h-4 rounded-full flex items-center justify-center border transition-all ${
              selected
                ? 'bg-[var(--neon-glow-color)] border-[var(--neon-glow-color)] text-[var(--ct-on-neon)]'
                : 'bg-[var(--ct-bg-deep-90)] border-[var(--ct-border-muted)] text-transparent'
            }`}
          >
            <Check className="w-2.5 h-2.5" strokeWidth={3} />
          </span>
        )}
        <div
          className="flex-shrink-0 bg-[var(--ct-surface-2)] border border-[var(--ct-border-2)] rounded-lg flex items-center justify-center overflow-hidden transition-colors duration-150 group-hover:border-[var(--ct-border-5)] relative"
          style={{ width: `${config.iconSize}px`, height: `${config.iconSize}px` }}
        >
          {item.iconPath ? (
            <img src={shortcutIconSrc(item.iconPath)} alt={item.name} className="w-[85%] h-[85%] object-contain" />
          ) : (
            <ShortcutGlyph className="w-[58%] h-[58%] ct-icon text-[var(--neon-glow-color)] opacity-90 transition-opacity group-hover:opacity-100" />
          )}

          {item.isFavorite && (isSmallGrid || hideText) && (
            <span
              className="absolute -top-0.5 -right-0.5 text-[9px] text-[var(--ct-warning-400)] bg-[var(--ct-bg-deep-90)] border border-[var(--ct-warning-500)]/30 rounded-full w-3.5 h-3.5 flex items-center justify-center ct-glow shadow-[0_0_4px_rgba(251,191,36,0.5)] z-10 font-sans"
              onMouseEnter={(e) => showTooltip(e, translate('favorite_badge'))}
              onMouseLeave={hideTooltip}
            >
              ★
            </span>
          )}
        </div>

        {!hideText && (
        <div className={`min-w-0 ${isSmallGrid ? 'w-full text-center flex flex-col items-center' : 'flex-1 text-left'}`}>
          <h4
            className="font-ui font-bold text-[var(--ct-text)] tracking-wide group-hover:text-[var(--neon-glow-color)] flex items-center gap-1 min-w-0"
            style={{
              fontSize: `${density.titlePx}px`,
              justifyContent: isSmallGrid ? 'center' : 'flex-start',
              width: '100%'
            }}
          >
            <MarqueeText text={item.name} className="min-w-0 flex-1" />
          </h4>

          {!isSmallGrid && (
            <MarqueeText
              className="font-sans tracking-tight w-full text-[var(--ct-text-4)]"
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
              <ShortcutBadges
                item={item}
                variant="grid"
                compact={isSmallGrid}
                showUsage={!isSmallGrid}
                showTooltip={showTooltip}
                hideTooltip={hideTooltip}
              />
            </div>
          )}
        </div>
        )}

        {item.isFavorite && !isSmallGrid && !hideText && (
          <span
            className="absolute right-2 top-2 text-[10px] text-[var(--ct-warning-400)] ct-icon-glow drop-shadow-[0_0_4px_rgba(251,191,36,0.6)] z-10"
            onMouseEnter={(e) => showTooltip(e, translate('favorite_badge'))}
            onMouseLeave={hideTooltip}
          >
            ★
          </span>
        )}

        </div>
        {/* La edición sigue disponible con clic derecho; en solo-iconos el
            botón flotante tampoco se pinta. */}
        {!selectionMode && !hideText && (
          <button
            type="button"
            onClick={(e) => onOpenEditModal(item, e)}
            aria-label={translate('edit_launch_config')}
            onMouseEnter={(e) => showTooltip(e, translate('edit_launch_config'))}
            onMouseLeave={hideTooltip}
            className="absolute opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 focus-visible:opacity-100 rounded border border-[var(--ct-border-control)] hover:border-[var(--neon-glow-color)] bg-[var(--ct-bg-deep)] hover:bg-[var(--ct-bg-elevated)] text-[var(--ct-text-3)] hover:text-[var(--ct-text)] flex items-center justify-center transition-all duration-200 cursor-pointer"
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

export default memo(ShortcutCard);
