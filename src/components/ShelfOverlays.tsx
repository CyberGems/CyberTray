import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { MouseEvent as ReactMouseEvent } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { Copy, Edit, ExternalLink, Folder, FolderOpen, Pin, Play, Power, RotateCcw, Shield, Terminal, Trash2 } from 'lucide-react';
import { translate } from '../locales';
import { FOLDER_COLOR_PRESETS, getFolderPath, isElectron, type CyberFolder, type LibraryShortcut } from '../lib/appUtils';
import { hasExtractableIcon, isStoreAppId } from '../lib/shortcutKind';
import { useModalAccessibility } from '../lib/useModalAccessibility';

interface ShelfOverlaysProps {
  shortcuts: LibraryShortcut[];
  categories: CyberFolder[];
  playCyberBeep: () => void;
  showToast?: (message: string) => void;
  showConfirm: (title: string, message: string, onConfirm: () => void, danger?: boolean) => void;
  saveDataToConfig: (nextShortcuts: LibraryShortcut[], nextCategories: CyberFolder[]) => Promise<void> | void;
  newCatModal: boolean;
  setNewCatModal: (v: boolean) => void;
  newCatName: string;
  setNewCatName: (v: string) => void;
  newCatColor: string;
  setNewCatColor: (v: string) => void;
  handleAddCategory: () => void;
  categoryMenu: { visible: boolean; x: number; y: number; category: CyberFolder } | null;
  setCategoryMenu: (v: { visible: boolean; x: number; y: number; category: CyberFolder } | null) => void;
  renameCatModal: { open: boolean; category?: CyberFolder };
  setRenameCatModal: (v: { open: boolean; category?: CyberFolder }) => void;
  renameCatName: string;
  setRenameCatName: (v: string) => void;
  handleRenameCategory: () => void;
  handleDeleteCategory: (id: string) => void;
  handleDeleteShortcut: (id: number) => void;
  getShortcutProcess: (item: LibraryShortcut) => any;
  shortcutMenu: { visible: boolean; x: number; y: number; item: LibraryShortcut } | null;
  setShortcutMenu: (v: { visible: boolean; x: number; y: number; item: LibraryShortcut } | null) => void;
  handleLaunch: (item: LibraryShortcut) => void;
  executeLaunch: (item: LibraryShortcut) => void;
  handleOpenEditModal: (item: LibraryShortcut, e?: ReactMouseEvent) => void;
  taskbarIds: number[];
  onToggleTaskbarPin: (id: number) => void;
  confirmModal: { open: boolean; title: string; message: string; onConfirm: () => void; danger?: boolean; isAlert?: boolean };
  setConfirmModal: (v: { open: boolean; title: string; message: string; onConfirm: () => void; danger?: boolean; isAlert?: boolean }) => void;
}

export default function ShelfOverlays({
  shortcuts,
  categories,
  playCyberBeep,
  showConfirm,
  saveDataToConfig,
  newCatModal,
  setNewCatModal,
  newCatName,
  setNewCatName,
  newCatColor,
  setNewCatColor,
  handleAddCategory,
  categoryMenu,
  setCategoryMenu,
  renameCatModal,
  setRenameCatModal,
  renameCatName,
  setRenameCatName,
  handleRenameCategory,
  handleDeleteCategory,
  handleDeleteShortcut,
  getShortcutProcess,
  shortcutMenu,
  setShortcutMenu,
  handleLaunch,
  executeLaunch,
  handleOpenEditModal,
  taskbarIds,
  onToggleTaskbarPin,
  confirmModal,
  setConfirmModal,
  showToast,
}: ShelfOverlaysProps) {
  const confirmDialogRef = useRef<HTMLDivElement>(null);
  const newCatDialogRef = useRef<HTMLDivElement>(null);
  const renameCatDialogRef = useRef<HTMLDivElement>(null);
  const [moveMenuOpen, setMoveMenuOpen] = useState(false);
  const [refreshingIconId, setRefreshingIconId] = useState<number | null>(null);

  // El menú contextual se coloca midiendo su altura real: una estimación fija
  // dejaba los últimos elementos fuera de la ventana al abrirlo cerca del borde
  // inferior.
  const shortcutMenuRef = useRef<HTMLDivElement>(null);
  const [menuBox, setMenuBox] = useState<{ left: number; top: number; width: number; height: number } | null>(null);

  useLayoutEffect(() => {
    const menu = shortcutMenuRef.current;
    if (!shortcutMenu?.visible || !menu) {
      if (menuBox) setMenuBox(null);
      return;
    }
    const margin = 8;
    const { width, height } = menu.getBoundingClientRect();
    const left = Math.max(margin, Math.min(shortcutMenu.x, window.innerWidth - width - margin));
    const top = Math.max(margin, Math.min(shortcutMenu.y, window.innerHeight - height - margin));
    if (menuBox && menuBox.left === left && menuBox.top === top
      && menuBox.width === width && menuBox.height === height) return;
    setMenuBox({ left, top, width, height });
  }, [shortcutMenu?.visible, shortcutMenu?.x, shortcutMenu?.y, menuBox]);

  /** El menú se abrió hacia arriba porque no cabía: el submenú debe crecer en el mismo sentido. */
  const menuFlipped = !!menuBox && (shortcutMenu?.y ?? 0) > menuBox.top;
  const submenuToLeft = menuBox
    ? menuBox.left + menuBox.width + 208 > window.innerWidth - 8
    : (shortcutMenu?.x ?? 0) > window.innerWidth - 380;

  /**
   * Reextrae el icono del acceso. La copia guardada no se invalida sola cuando
   * la aplicación cambia su logo (una actualización de Store, por ejemplo).
   */
  const handleRefreshIcon = async (item: LibraryShortcut) => {
    if (!isElectron || refreshingIconId !== null) return;
    setRefreshingIconId(item.id);
    try {
      const res = await window.electronAPI!.refreshShortcutIcon(item.path, item.name);
      if (res?.success && res.iconPath) {
        const updated = shortcuts.map((s: LibraryShortcut) => (s.id === item.id ? { ...s, iconPath: res.iconPath } : s));
        await saveDataToConfig(updated, categories);
        showToast?.(translate('menu_refresh_icon_done', { name: item.name }));
      } else {
        showToast?.(translate('menu_refresh_icon_failed', { name: item.name }));
      }
    } catch (error) {
      console.error('Error refreshing shortcut icon:', error);
      showToast?.(translate('menu_refresh_icon_failed', { name: item.name }));
    } finally {
      setRefreshingIconId(null);
    }
  };

  useModalAccessibility(
    confirmDialogRef,
    confirmModal.open,
    () => setConfirmModal({ ...confirmModal, open: false })
  );

  useModalAccessibility(newCatDialogRef, newCatModal, () => setNewCatModal(false));
  useModalAccessibility(renameCatDialogRef, renameCatModal.open, () => setRenameCatModal({ open: false }));

  // El menú contextual se cierra con Escape.
  useEffect(() => {
    if (!shortcutMenu) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.stopPropagation();
        setShortcutMenu(null);
        setMoveMenuOpen(false);
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [shortcutMenu, setShortcutMenu]);

  return (
    <>
{/* ── MODAL: AÑADIR NUEVA CATEGORÍA VIRTUAL ── */}
      <AnimatePresence>
        {newCatModal && (
          <>
            <motion.div 
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setNewCatModal(false)}
              className="fixed inset-0 z-50 bg-[var(--ct-overlay-1)] backdrop-blur-xs"
            />
            <motion.div
              ref={newCatDialogRef}
              role="dialog"
              aria-modal="true"
              aria-labelledby="folder-create-title"
              initial={{ scale: 0.95, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.95, opacity: 0 }}
              className="fixed left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-80 max-w-[calc(100vw-2rem)] ct-modal z-[60] bg-[var(--ct-bg-app-glass)] border border-[var(--neon-glow-border)] shadow-[var(--ct-modal-shadow)] rounded-2xl p-5 font-mono text-xs text-left"
            >
              <h3 id="folder-create-title" className="font-ui font-bold text-[var(--ct-text)] text-xs tracking-widest border-b border-[var(--ct-border-elevated)] pb-3 mb-4">
                {translate('modal_folder_create_title')}
              </h3>

              <div className="space-y-4">
                <div>
                  <label htmlFor="new-folder-name" className="block text-[9.5px] text-[var(--ct-text-4)] mb-1.5 tracking-wider uppercase">{translate('modal_folder_create_label')}</label>
                  <input
                    id="new-folder-name"
                    data-autofocus
                    type="text"
                    value={newCatName}
                    onChange={(e) => setNewCatName(e.target.value)}
                    onKeyDown={(e) => { if (e.key === 'Enter') handleAddCategory(); }}
                    placeholder={translate('modal_folder_create_placeholder')}
                    className="w-full bg-[var(--ct-bg-deep)] border border-[var(--ct-border-elevated)] rounded-lg px-3 py-2 text-[var(--ct-text)] focus:outline-none focus:ring-1 focus:ring-[var(--neon-glow-color)] text-xs uppercase"
                  />
                </div>

                <div>
                  <span id="new-folder-color-label" className="block text-[9.5px] text-[var(--ct-text-4)] mb-1.5 tracking-wider uppercase">{translate('modal_folder_color_label')}</span>
                  <div className="flex gap-2.5" role="group" aria-labelledby="new-folder-color-label">
                    {FOLDER_COLOR_PRESETS.map(color => (
                      <button
                        key={color}
                        type="button"
                        onClick={() => setNewCatColor(color)}
                        aria-label={`${translate('modal_folder_color_label')} ${color}`}
                        aria-pressed={newCatColor === color}
                        className={`w-6 h-6 rounded-full border transition-all cursor-pointer ${newCatColor === color ? 'border-white scale-110 shadow-lg' : 'border-transparent hover:scale-105'}`}
                        style={{ backgroundColor: color }}
                      />
                    ))}
                  </div>
                </div>
              </div>

              <div className="flex justify-end gap-2.5 mt-5 pt-3.5 border-t border-[var(--ct-border-elevated)]">
                <button
                  onClick={() => setNewCatModal(false)}
                  className="py-1.5 px-3 border border-[var(--ct-border-raised)] text-[var(--ct-text-3)] hover:text-[var(--ct-text)] rounded-lg transition-all cursor-pointer"
                >
                  {translate('modal_btn_cancel_short')}
                </button>
                <button
                  onClick={handleAddCategory}
                  className="py-1.5 px-4 bg-[var(--neon-glow-color-raw)] hover:bg-[var(--neon-glow-color)] text-[var(--neon-glow-color)] hover:text-[var(--ct-on-neon)] font-cyber font-bold tracking-widest text-[9.5px] rounded-lg border border-[var(--neon-glow-border)] transition-all cursor-pointer"
                >
                  {translate('modal_cat_create_btn')}
                </button>
              </div>
            </motion.div>
          </>
        )}
      </AnimatePresence>

      {/* ── MENÚ CONTEXTUAL DE CATEGORÍAS ── */}
      {categoryMenu && categoryMenu.visible && (
        <>
          <div 
            className="fixed inset-0 z-50 cursor-default" 
            onClick={() => setCategoryMenu(null)}
            onContextMenu={(e) => { e.preventDefault(); setCategoryMenu(null); }}
          />
          <div 
            className="ct-menu fixed bg-[var(--ct-bg-deep)] border border-[var(--neon-glow-border)] rounded-lg shadow-[var(--ct-modal-shadow)] p-1 z-50 text-left font-mono w-40"
            style={{ 
              left: Math.min(window.innerWidth - 170, categoryMenu.x), 
              top: Math.min(window.innerHeight - 100, categoryMenu.y) 
            }}
          >
            <button 
              onClick={() => {
                const cat = categoryMenu.category;
                setCategoryMenu(null);
                if (cat.id === 'all') return;
                setRenameCatName(cat.name);
                setRenameCatModal({ open: true, category: cat });
                playCyberBeep();
              }}
              disabled={categoryMenu.category.id === 'all'}
              className="w-full py-1.5 px-3 text-left text-xs rounded hover:bg-[var(--ct-bg-elevated)] hover:text-[var(--ct-text)] disabled:opacity-40 disabled:hover:bg-transparent text-[var(--ct-text-2)] flex items-center gap-2 cursor-pointer border-0 bg-transparent"
            >
              <Edit className="w-3.5 h-3.5 text-[var(--ct-text-4)]" />
              {translate('menu_rename_folder')}
            </button>
            <button 
              onClick={() => {
                const cat = categoryMenu.category;
                setCategoryMenu(null);
                handleDeleteCategory(cat.id);
              }}
              disabled={categoryMenu.category.id === 'all'}
              className="w-full py-1.5 px-3 text-left text-xs rounded hover:bg-[var(--ct-danger-deep-solid)] hover:text-[var(--ct-danger-400)] disabled:opacity-40 disabled:hover:bg-transparent text-[var(--ct-danger-500)] flex items-center gap-2 cursor-pointer border-0 bg-transparent"
            >
              <Trash2 className="w-3.5 h-3.5" />
              {translate('menu_delete_folder')}
            </button>
          </div>
        </>
      )}

      {/* ── MODAL: RENOMBRAR CATEGORÍA VIRTUAL ── */}
      <AnimatePresence>
        {renameCatModal.open && (
          <>
            <motion.div 
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setRenameCatModal({ open: false })}
              className="fixed inset-0 z-50 bg-[var(--ct-overlay-1)] backdrop-blur-xs"
            />
            <motion.div
              ref={renameCatDialogRef}
              role="dialog"
              aria-modal="true"
              aria-labelledby="folder-rename-title"
              initial={{ scale: 0.95, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.95, opacity: 0 }}
              className="fixed left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-80 max-w-[calc(100vw-2rem)] ct-modal z-[60] bg-[var(--ct-bg-app-glass)] border border-[var(--neon-glow-border)] shadow-[var(--ct-modal-shadow)] rounded-2xl p-5 font-mono text-xs text-left"
            >
              <h3 id="folder-rename-title" className="font-ui font-bold text-[var(--ct-text)] text-xs tracking-widest border-b border-[var(--ct-border-elevated)] pb-3 mb-4">
                {translate('modal_folder_rename_title')}
              </h3>

              <div className="space-y-4">
                <div>
                  <label htmlFor="rename-folder-name" className="block text-[9.5px] text-[var(--ct-text-4)] mb-1.5 tracking-wider uppercase">{translate('modal_folder_rename_label')}</label>
                  <input
                    id="rename-folder-name"
                    data-autofocus
                    type="text"
                    value={renameCatName}
                    onChange={(e) => setRenameCatName(e.target.value)}
                    onKeyDown={(e) => { if (e.key === 'Enter') handleRenameCategory(); }}
                    placeholder={translate('modal_folder_rename_placeholder')}
                    className="w-full bg-[var(--ct-bg-deep)] border border-[var(--ct-border-elevated)] rounded-lg px-3 py-2 text-[var(--ct-text)] focus:outline-none focus:ring-1 focus:ring-[var(--neon-glow-color)] text-xs uppercase"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2.5 mt-5 pt-3.5 border-t border-[var(--ct-border-elevated)]">
                <button
                  onClick={() => setRenameCatModal({ open: false })}
                  className="py-1.5 px-3 border border-[var(--ct-border-raised)] text-[var(--ct-text-3)] hover:text-[var(--ct-text)] rounded-lg transition-all cursor-pointer"
                >
                  {translate('modal_btn_cancel_short')}
                </button>
                <button
                  onClick={handleRenameCategory}
                  className="py-1.5 px-4 bg-[var(--neon-glow-color-raw)] hover:bg-[var(--neon-glow-color)] text-[var(--neon-glow-color)] hover:text-[var(--ct-on-neon)] font-cyber font-bold tracking-widest text-[9.5px] rounded-lg border border-[var(--neon-glow-border)] transition-all cursor-pointer"
                >
                  {translate('modal_btn_save_short')}
                </button>
              </div>
            </motion.div>
          </>
        )}
      </AnimatePresence>

      {/* ── MENÚ CONTEXTUAL DE ACCESOS DIRECTOS ── */}
      {shortcutMenu && shortcutMenu.visible && (
        <>
          <div 
            className="fixed inset-0 z-50 cursor-default" 
            onClick={() => setShortcutMenu(null)}
            onContextMenu={(e) => { e.preventDefault(); setShortcutMenu(null); }}
          />
          <div
            ref={shortcutMenuRef}
            role="menu"
            aria-label={translate('menu_shortcut_actions')}
            className="ct-menu fixed bg-[var(--ct-bg-deep)] border border-[var(--neon-glow-border)] rounded-lg shadow-[var(--ct-modal-shadow)] p-1 z-50 text-left font-mono w-56"
            style={{
              left: menuBox ? menuBox.left : Math.min(window.innerWidth - 232, shortcutMenu.x),
              top: menuBox ? menuBox.top : Math.min(window.innerHeight - 180, shortcutMenu.y),
            }}
          >
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                const item = shortcutMenu.item;
                setShortcutMenu(null);
                handleLaunch(item);
              }}
              className="w-full py-1.5 px-3 text-left text-xs rounded hover:bg-[var(--ct-bg-elevated)] hover:text-[var(--ct-text)] text-[var(--ct-text-2)] flex items-center gap-2 cursor-pointer border-0 bg-transparent"
            >
              <Play className="w-3.5 h-3.5 text-[var(--ct-text-4)]" />
              {translate('menu_launch')}
            </button>
            
            <button 
              onClick={() => {
                const item = shortcutMenu.item;
                setShortcutMenu(null);
                executeLaunch({ ...item, isAdmin: true });
              }}
              className="w-full py-1.5 px-3 text-left text-xs rounded hover:bg-[var(--ct-bg-elevated)] hover:text-[var(--ct-text)] text-[var(--ct-text-2)] flex items-center gap-2 cursor-pointer border-0 bg-transparent"
            >
              <Shield className="w-3.5 h-3.5 text-[var(--ct-text-3)]" />
              {translate('shortcut_run_admin')}
            </button>

            {isElectron && shortcutMenu.item.path && !isStoreAppId(shortcutMenu.item.path) && !/^(https?:\/\/)/i.test(shortcutMenu.item.path) && (
              <button
                onClick={async () => {
                  const item = shortcutMenu.item;
                  setShortcutMenu(null);
                  await window.electronAPI!.openFileLocation(item.path);
                }}
                className="w-full py-1.5 px-3 text-left text-xs rounded hover:bg-[var(--ct-bg-elevated)] hover:text-[var(--ct-text)] text-[var(--ct-text-2)] flex items-center gap-2 cursor-pointer border-0 bg-transparent"
              >
                <FolderOpen className="w-3.5 h-3.5 text-[var(--ct-text-4)]" />
                {translate('menu_open_location')}
              </button>
            )}

            {isElectron && shortcutMenu.item.path && !isStoreAppId(shortcutMenu.item.path) && !/^(https?:\/\/)/i.test(shortcutMenu.item.path) && (
              <button
                onClick={async () => {
                  const item = shortcutMenu.item;
                  setShortcutMenu(null);
                  await window.electronAPI!.openFolder(item.path);
                }}
                className="w-full py-1.5 px-3 text-left text-xs rounded hover:bg-[var(--ct-bg-elevated)] hover:text-[var(--ct-text)] text-[var(--ct-text-2)] flex items-center gap-2 cursor-pointer border-0 bg-transparent"
              >
                <Folder className="w-3.5 h-3.5 text-[var(--ct-text-4)]" />
                {translate('menu_open_folder')}
              </button>
            )}

            {isElectron && shortcutMenu.item.path && !isStoreAppId(shortcutMenu.item.path) && !/^(https?:\/\/)/i.test(shortcutMenu.item.path) && (
              <button
                onClick={async () => {
                  const item = shortcutMenu.item;
                  setShortcutMenu(null);
                  await window.electronAPI!.openInTerminal(item.path);
                }}
                className="w-full py-1.5 px-3 text-left text-xs rounded hover:bg-[var(--ct-bg-elevated)] hover:text-[var(--ct-text)] text-[var(--ct-text-2)] flex items-center gap-2 cursor-pointer border-0 bg-transparent"
              >
                <Terminal className="w-3.5 h-3.5 text-[var(--ct-text-4)]" />
                {translate('menu_open_terminal')}
              </button>
            )}

            {isElectron && hasExtractableIcon(shortcutMenu.item) && (
              <button
                type="button"
                role="menuitem"
                disabled={refreshingIconId === shortcutMenu.item.id}
                onClick={async () => {
                  const item = shortcutMenu.item;
                  await handleRefreshIcon(item);
                  setShortcutMenu(null);
                }}
                className="w-full py-1.5 px-3 text-left text-xs rounded hover:bg-[var(--ct-bg-elevated)] hover:text-[var(--ct-text)] text-[var(--ct-text-2)] flex items-center gap-2 cursor-pointer border-0 bg-transparent disabled:opacity-60 disabled:cursor-default"
              >
                <RotateCcw className={`w-3.5 h-3.5 text-[var(--ct-text-4)] ${refreshingIconId === shortcutMenu.item.id ? 'animate-spin' : ''}`} />
                {refreshingIconId === shortcutMenu.item.id
                  ? translate('menu_refreshing_icon')
                  : translate('menu_refresh_icon')}
              </button>
            )}

            <button
              onClick={async () => {
                const item = shortcutMenu.item;
                setShortcutMenu(null);
                await window.electronAPI!.copyToClipboard(item.path);
                showToast?.(translate('menu_copy_path_done'));
              }}
              className="w-full py-1.5 px-3 text-left text-xs rounded hover:bg-[var(--ct-bg-elevated)] hover:text-[var(--ct-text)] text-[var(--ct-text-2)] flex items-center gap-2 cursor-pointer border-0 bg-transparent"
            >
              <Copy className="w-3.5 h-3.5 text-[var(--ct-text-4)]" />
              {translate('menu_copy_path')}
            </button>

            <button
              onClick={(e) => {
                const item = shortcutMenu.item;
                setShortcutMenu(null);
                handleOpenEditModal(item, e);
              }}
              className="w-full py-1.5 px-3 text-left text-xs rounded hover:bg-[var(--ct-bg-elevated)] hover:text-[var(--ct-text)] text-[var(--ct-text-2)] flex items-center gap-2 cursor-pointer border-0 bg-transparent"
            >
              <Edit className="w-3.5 h-3.5 text-[var(--ct-text-4)]" />
              {translate('menu_edit_config')}
            </button>

            <button
              onClick={async () => {
                const item = shortcutMenu.item;
                setShortcutMenu(null);
                const updated = shortcuts.map(s => {
                  if (s.id === item.id) {
                    return { ...s, isFavorite: !s.isFavorite };
                  }
                  return s;
                });
                await saveDataToConfig(updated, categories);
                playCyberBeep();
              }}
              className={`w-full py-1.5 px-3 text-left text-xs rounded hover:bg-[var(--ct-bg-elevated)] flex items-center gap-2 cursor-pointer border-0 bg-transparent ${
                shortcutMenu.item.isFavorite ? 'text-[var(--ct-warning-400)] hover:text-[var(--ct-warning-300)]' : 'text-[var(--ct-text-2)] hover:text-[var(--ct-text)]'
              }`}
            >
              <span className="text-[12px]">{shortcutMenu.item.isFavorite ? '★' : '☆'}</span>
              {shortcutMenu.item.isFavorite
                ? translate('remove_from_favorites')
                : translate('add_to_favorites')
              }
            </button>

            <button
              onClick={() => {
                const item = shortcutMenu.item;
                setShortcutMenu(null);
                onToggleTaskbarPin(item.id);
              }}
              className="w-full py-1.5 px-3 text-left text-xs rounded hover:bg-[var(--ct-bg-elevated)] hover:text-[var(--ct-text)] text-[var(--ct-text-2)] flex items-center gap-2 cursor-pointer border-0 bg-transparent"
            >
              <Pin className="w-3.5 h-3.5 text-[var(--ct-text-4)]" />
              {taskbarIds.includes(shortcutMenu.item.id)
                ? translate('unpin_from_taskbar')
                : translate('pin_to_taskbar')}
            </button>

            {/* Submenú de Mover a Carpeta */}
            <div className="relative group">
              <button
                type="button"
                onClick={() => setMoveMenuOpen(open => !open)}
                onFocus={() => setMoveMenuOpen(true)}
                aria-haspopup="menu"
                aria-expanded={moveMenuOpen}
                className="w-full py-1.5 px-3 text-left text-xs rounded hover:bg-[var(--ct-bg-elevated)] hover:text-[var(--ct-text)] text-[var(--ct-text-2)] flex items-center justify-between cursor-pointer border-0 bg-transparent"
              >
                <span className="flex items-center gap-2">
                  <ExternalLink className="w-3.5 h-3.5 text-[var(--ct-text-4)]" />
                  {translate('menu_move_to')}
                </span>
                <span className="text-[9px] text-[var(--ct-text-4)] font-sans">▶</span>
              </button>

              <div
                role="menu"
                className={`ct-menu absolute hidden group-hover:block bg-[var(--ct-bg-deep)] border border-[var(--neon-glow-border)] rounded-lg shadow-[var(--ct-modal-shadow)] p-1 w-52 z-50 ${
                  moveMenuOpen ? '!block' : ''
                } ${
                  menuFlipped ? 'bottom-0' : 'top-0'
                } ${
                  submenuToLeft ? 'right-full mr-0.5' : 'left-full ml-0.5'
                }`}
              >
                {categories
                  .filter(folder => folder.id !== 'all' && folder.id !== shortcutMenu.item.category && folder.id.trim() !== '')
                  .sort((a, b) => a.order - b.order || a.name.localeCompare(b.name))
                  .map(folder => (
                    <button
                      key={folder.id}
                      onClick={async () => {
                        const item = shortcutMenu.item;
                        setShortcutMenu(null);
                        const updatedShortcuts = shortcuts.map(s => {
                          if (s.id === item.id) {
                            return { ...s, category: folder.id };
                          }
                          return s;
                        });
                        await saveDataToConfig(updatedShortcuts, categories);
                        playCyberBeep();
                      }}
                      className="w-full py-1.5 px-3 text-left text-xs rounded hover:bg-[var(--ct-bg-elevated)] hover:text-[var(--ct-text)] text-[var(--ct-text-2)] flex items-center gap-2 cursor-pointer border-0 bg-transparent"
                      style={{ color: folder.color || undefined }}
                    >
                      <span className="w-1.5 h-1.5 rounded-full shrink-0" style={{ backgroundColor: folder.color || 'var(--neon-glow-color)' }} />
                      <span className="truncate">
                        {getFolderPath(categories, folder.id).map(item => item.id === 'all' ? translate('explorer_all') : item.name).join(' / ')}
                      </span>
                    </button>
                  ))}
              </div>
            </div>

            <div className="border-t border-[var(--ct-border-elevated)] my-1" />

            <button
              onClick={() => {
                const item = shortcutMenu.item;
                setShortcutMenu(null);
                handleDeleteShortcut(item.id);
              }}
              className="w-full py-1.5 px-3 text-left text-xs rounded hover:bg-[var(--ct-danger-deep-solid)] hover:text-[var(--ct-danger-400)] text-[var(--ct-danger-500)] flex items-center gap-2 cursor-pointer border-0 bg-transparent"
            >
              <Trash2 className="w-3.5 h-3.5 text-[var(--ct-danger-500)]" />
              {translate('menu_delete_shortcut')}
            </button>

            <div className="border-t border-[var(--ct-border-elevated)] my-1" />

            {(() => {
              const proc = getShortcutProcess(shortcutMenu.item);
              if (isElectron && proc) {
                return (
                  <button
                    onClick={() => {
                      setShortcutMenu(null);
                      showConfirm(
                        translate('terminate_process_title'),
                        translate('process_kill_confirm'),
                        async () => {
                          await window.electronAPI!.killProcess(proc.pid);
                          playCyberBeep();
                        },
                        true
                      );
                    }}
                    className="w-full py-1.5 px-3 text-left text-xs rounded hover:bg-[var(--ct-danger-deep-hover)] hover:text-[var(--ct-danger-400)] text-[var(--ct-danger-500)] flex items-center gap-2 cursor-pointer border-0 bg-transparent"
                  >
                    <Power className="w-3.5 h-3.5 text-[var(--ct-danger-500)]" />
                    {translate('menu_kill_process')} ({Math.round(proc.memory / (1024 * 1024))} MB)
                  </button>
                );
              }
              return null;
            })()}
          </div>
        </>
      )}
      <AnimatePresence>
        {confirmModal.open && (
          <div
            className="fixed inset-0 bg-[var(--ct-bg-deep-70)] backdrop-blur-md flex items-center justify-center z-[100000] animate-fade-in"
            onClick={() => setConfirmModal({ ...confirmModal, open: false })}
          >
            <motion.div
              ref={confirmDialogRef}
              role="dialog"
              aria-modal="true"
              aria-labelledby="confirm-dialog-title"
              aria-describedby="confirm-dialog-message"
              initial={{ opacity: 0, scale: 0.92, y: 15 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.92, y: 15 }}
              transition={{ type: 'spring', damping: 26, stiffness: 330 }}
              className={`w-[380px] bg-[var(--ct-bg-deep-95)] border ${
                confirmModal.danger ? 'border-[var(--ct-danger-500)]/40 ct-glow shadow-[0_0_20px_rgba(239,68,68,0.15)]' : 'border-[var(--neon-glow-border)] ct-glow shadow-[0_0_20px_var(--neon-glow-color-raw)]'
              } rounded-xl p-6 flex flex-col gap-5`}
              onClick={e => e.stopPropagation()}
            >
              <div className="flex gap-4 items-start">
                <div 
                  className={`w-12 h-12 rounded-xl border flex items-center justify-center flex-shrink-0 ${
                    confirmModal.danger 
                      ? 'bg-[var(--ct-danger-500)]/10 border-[var(--ct-danger-500)]/30 text-[var(--ct-danger-500)] ct-glow shadow-[0_0_10px_rgba(239,68,68,0.1)]'                      : 'bg-[var(--neon-glow-color-raw)]/10 border-[var(--neon-glow-border)] text-[var(--neon-glow-color)] ct-glow shadow-[0_0_10px_var(--neon-glow-color-raw)]'
                  }`}
                >
                  {confirmModal.danger ? (
                    <Trash2 className="w-6 h-6 animate-pulse" />
                  ) : (
                    <Shield className="w-6 h-6 animate-pulse" />
                  )}
                </div>
                <div className="flex-1 min-w-0">
                  <h3 id="confirm-dialog-title" className="font-ui font-bold text-[13px] text-[var(--ct-text)] tracking-widest uppercase truncate">
                    {confirmModal.title}
                  </h3>
                  <p id="confirm-dialog-message" className="text-xs text-[var(--ct-text-3)] mt-2 font-mono leading-relaxed">
                    {confirmModal.message}
                  </p>
                </div>
              </div>

              <div className="flex justify-end gap-3 mt-2">
                {!confirmModal.isAlert && (
                  <button
                    {...(confirmModal.danger ? { 'data-autofocus': true as const } : {})}
                    onClick={() => {
                      setConfirmModal({ ...confirmModal, open: false });
                      playCyberBeep();
                    }}
                    className="py-1.5 px-4 bg-[var(--ct-bg-elevated)] border border-[var(--ct-border-raised)] hover:border-[var(--ct-border-control)] text-[var(--ct-text-3)] hover:text-[var(--ct-text)] text-xs font-cyber font-bold tracking-wider rounded-lg transition-all cursor-pointer"
                  >
                    {translate('confirm_cancel')}
                  </button>
                )}
                <button
                  {...(confirmModal.danger ? {} : { 'data-autofocus': true as const })}
                  onClick={() => {
                    confirmModal.onConfirm();
                    setConfirmModal({ ...confirmModal, open: false });
                    playCyberBeep();
                  }}
                  className={`py-1.5 px-4 text-xs font-cyber font-bold tracking-wider rounded-lg transition-all cursor-pointer ${
                    confirmModal.danger
                      ? 'bg-[var(--ct-danger-solid-strong)] border border-[var(--ct-danger-500)] hover:bg-[var(--ct-danger-solid)] text-[var(--ct-on-accent)] ct-glow-hover hover:shadow-[0_0_12px_rgba(239,68,68,0.4)]'
                      : 'bg-[var(--neon-glow-color-raw)] border border-[var(--neon-glow-border)] hover:bg-[var(--neon-glow-color)] text-[var(--neon-glow-color)] hover:text-[var(--ct-on-neon)] ct-glow-hover hover:shadow-[0_0_10px_var(--neon-glow-color)]'
                  }`}
                >
                  {confirmModal.isAlert 
                    ? translate('confirm_ok')
                    : translate('confirm_confirm')}
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </>
  );
}
