import { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { AlertTriangle, Bell, CheckCheck, Info, LayoutGrid, Monitor, Plus, Store, Trash2, X } from 'lucide-react';
import { translate } from '../locales';
import { shortcutIconSrc } from '../lib/iconSrc';
import FolderDropdown from './FolderDropdown';
import ShortcutGlyph from './ShortcutGlyph';
import { UNCATEGORIZED_ID, type CyberFolder } from '../lib/appUtils';
import {
  countUnseenEntries,
  entryDetail,
  entrySources,
  entryTitle,
  type NotificationEntry,
  type NotificationItem,
  type NotificationSource,
  type NotificationState,
} from '../lib/notificationCenter';

/**
 * Centro de notificaciones del vigilante.
 *
 * El aviso flotante se cierra solo; esto es donde se acumula lo que no se
 * llegó a decidir. Nada se marca como leído al llegar: cada lote se marca
 * cuando de verdad se ha visto en el panel.
 */

interface NotificationCenterProps {
  open: boolean;
  onToggle: () => void;
  onClose: () => void;
  state: NotificationState;
  folders: CyberFolder[];
  watcherEnabled: boolean;
  onMarkSeen: (ids: string[]) => void;
  onRemove: (ids: string[]) => void;
  onClear: () => void;
  onAdd: (keys: string[], folderId: string) => Promise<{ success: boolean; added: number }>;
  onOpenSettings: () => void;
}

const SOURCE_ICON: Record<NotificationSource, typeof Monitor> = {
  desktop: Monitor,
  'start-menu': LayoutGrid,
  store: Store,
};

const SOURCE_LABEL_KEY: Record<NotificationSource, string> = {
  desktop: 'notifications_source_desktop',
  'start-menu': 'notifications_source_start_menu',
  store: 'notifications_source_store',
};

function formatWhen(timestamp: number, now = Date.now()): string {
  if (!timestamp) return '';
  const elapsed = now - timestamp;
  if (elapsed < 60_000) return translate('notifications_just_now');
  if (elapsed < 3_600_000) {
    return translate('notifications_minutes_ago', { count: String(Math.floor(elapsed / 60_000)) });
  }
  const date = new Date(timestamp);
  const time = `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
  const today = new Date(now);
  const sameDay = date.toDateString() === today.toDateString();
  if (sameDay) return time;
  const yesterday = new Date(now - 86_400_000);
  if (date.toDateString() === yesterday.toDateString()) {
    return `${translate('notifications_yesterday')} ${time}`;
  }
  return `${date.toLocaleDateString()} ${time}`;
}

function shortPath(value: string): string {
  const text = String(value || '');
  if (text.length <= 52) return text;
  return `${text.slice(0, 22)}…${text.slice(-26)}`;
}

/** Marca el lote como visto solo cuando ha estado visible un momento. */
function useSeenWhenVisible(entryId: string, seen: boolean, onMarkSeen: (ids: string[]) => void) {
  const nodeRef = useRef<HTMLDivElement>(null);
  const callbackRef = useRef(onMarkSeen);
  callbackRef.current = onMarkSeen;

  useEffect(() => {
    if (seen) return;
    const node = nodeRef.current;
    if (!node || typeof IntersectionObserver === 'undefined') return;
    let timer: number | null = null;

    const observer = new IntersectionObserver((records) => {
      for (const record of records) {
        if (record.isIntersecting) {
          if (timer === null) {
            timer = window.setTimeout(() => {
              timer = null;
              callbackRef.current([entryId]);
            }, 1500);
          }
        } else if (timer !== null) {
          window.clearTimeout(timer);
          timer = null;
        }
      }
    }, { threshold: 0.55 });

    observer.observe(node);
    return () => {
      if (timer !== null) window.clearTimeout(timer);
      observer.disconnect();
    };
  }, [entryId, seen]);

  return nodeRef;
}

function ItemRow({
  item,
  disabled,
  onAdd,
}: {
  item: NotificationItem;
  disabled: boolean;
  onAdd: () => void;
}) {
  const [iconBroken, setIconBroken] = useState(false);
  return (
    <div className="group flex items-center gap-2 px-1.5 py-1 rounded-md hover:bg-[var(--ct-fill-1)] transition-colors">
      <span className="w-6 h-6 shrink-0 rounded bg-[var(--ct-bg-elevated-80)] border border-[var(--ct-border-1)] flex items-center justify-center overflow-hidden">
        {item.iconPath && !iconBroken ? (
          <img
            src={shortcutIconSrc(item.iconPath)}
            alt=""
            className="w-4 h-4 object-contain"
            draggable={false}
            onError={() => setIconBroken(true)}
          />
        ) : (
          <ShortcutGlyph className="w-3.5 h-3.5 text-[var(--neon-glow-color)]" />
        )}
      </span>
      <span className="min-w-0 flex-1 flex flex-col">
        <span className="text-[12px] text-[var(--ct-text-strong)] truncate leading-tight">{item.name}</span>
        <span className="text-[10px] text-[var(--ct-text-4)] font-mono truncate leading-tight" title={item.path}>
          {shortPath(item.path)}
        </span>
      </span>
      <button
        type="button"
        disabled={disabled}
        onClick={onAdd}
        aria-label={translate('notifications_add')}
        className="shrink-0 flex items-center justify-center w-6 h-6 rounded-md border border-[var(--ct-border-2)] text-[var(--ct-text-3)] opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 focus-visible:opacity-100 hover:text-[var(--ct-info-300)] hover:border-[var(--ct-info-400)]/40 hover:bg-[var(--ct-info-500)]/10 transition-all cursor-pointer disabled:opacity-30 disabled:cursor-default"
      >
        <Plus className="w-3.5 h-3.5" />
      </button>
    </div>
  );
}

function EntryCard({
  entry,
  folders,
  onMarkSeen,
  onRemove,
  onAdd,
}: {
  entry: NotificationEntry;
  folders: CyberFolder[];
  onMarkSeen: (ids: string[]) => void;
  onRemove: (ids: string[]) => void;
  onAdd: (keys: string[], folderId: string) => Promise<{ success: boolean; added: number }>;
}) {
  const [folderId, setFolderId] = useState(UNCATEGORIZED_ID);
  const [busy, setBusy] = useState(false);
  const nodeRef = useSeenWhenVisible(entry.id, entry.seen, onMarkSeen);
  const sources = useMemo(() => entrySources(entry), [entry]);
  const folderOptions = useMemo(
    () => [
      { id: UNCATEGORIZED_ID, name: translate('folder_all'), color: 'var(--ct-text-3)' },
      ...folders.map(folder => ({ id: folder.id, name: folder.name, color: folder.color })),
    ],
    [folders],
  );

  const add = async (keys: string[]) => {
    if (busy || keys.length === 0) return;
    setBusy(true);
    try {
      await onAdd(keys, folderId);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      ref={nodeRef}
      className={`relative rounded-lg border transition-colors ${
        entry.seen
          ? 'border-[var(--ct-border-1)] bg-[var(--ct-fill-subtle)]'
          : 'border-[var(--ct-info-400)]/20 bg-[var(--ct-info-400)]/[0.04] ct-glow-inset shadow-[inset_2px_0_0_0_var(--neon-glow-color)]'
      }`}
    >
      <div className="flex items-center gap-1.5 px-2 pt-1.5">
        {!entry.seen && (
          <span className="w-1.5 h-1.5 rounded-full bg-[var(--ct-info-400)] ct-glow shadow-[0_0_6px_rgba(34,211,238,0.9)] shrink-0" />
        )}
        <span className="flex items-center gap-1 text-[9px] uppercase tracking-wider text-[var(--ct-text-4)]">
          {sources.map((source) => {
            const Icon = SOURCE_ICON[source];
            return (
              <span key={source} className="flex items-center gap-0.5">
                <Icon className="w-2.5 h-2.5" />
                {translate(SOURCE_LABEL_KEY[source] as Parameters<typeof translate>[0])}
              </span>
            );
          })}
        </span>
        <span className="text-[9px] text-[var(--ct-text-5)] font-mono ml-auto">{formatWhen(entry.createdAt)}</span>
        <button
          type="button"
          onClick={() => onRemove([entry.id])}
          aria-label={translate('notifications_remove')}
          className="flex items-center justify-center w-4 h-4 rounded text-[var(--ct-text-5)] hover:text-[var(--ct-danger-400)] hover:bg-[var(--ct-danger-500)]/10 transition-colors cursor-pointer"
        >
          <X className="w-3 h-3" />
        </button>
      </div>

      <div className="px-1 py-1">
        {entry.items.map(item => (
          <ItemRow
            key={item.key}
            item={item}
            disabled={busy}
            onAdd={() => void add([item.key])}
          />
        ))}
      </div>

      <div className="flex items-center gap-1.5 px-2 pb-2">
        <FolderDropdown
          value={folderId}
          options={folderOptions}
          onChange={setFolderId}
          ariaLabel={translate('notifications_folder')}
          disabled={busy}
          fallbackLabel={translate('folder_all')}
        />
        <button
          type="button"
          disabled={busy}
          onClick={() => void add(entry.items.map(item => item.key))}
          className="shrink-0 h-6 px-2 rounded-md border border-[var(--ct-info-400)]/40 bg-[var(--ct-info-500)]/15 text-[var(--ct-info-300)] text-[10px] font-semibold tracking-wide hover:bg-[var(--ct-info-500)]/25 transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-default"
        >
          {entry.items.length === 1 ? translate('notifications_add') : translate('notifications_add_all')}
        </button>
      </div>
    </div>
  );
}

/** Aviso que no es un acceso: respaldo fallido, resultado de una sincronización. */
function MessageCard({
  entry,
  onMarkSeen,
  onRemove,
}: {
  entry: NotificationEntry;
  onMarkSeen: (ids: string[]) => void;
  onRemove: (ids: string[]) => void;
}) {
  const nodeRef = useSeenWhenVisible(entry.id, entry.seen, onMarkSeen);
  const level = entry.level || 'info';
  const tone = level === 'error'
    ? { icon: 'text-[var(--ct-danger-400)]', border: 'border-[var(--ct-danger-500)]/25', bg: 'bg-[var(--ct-danger-500)]/[0.05]' }
    : level === 'warning'
      ? { icon: 'text-[var(--ct-warning-400)]', border: 'border-[var(--ct-warning-500)]/25', bg: 'bg-[var(--ct-warning-500)]/[0.05]' }
      : { icon: 'text-[var(--ct-info-400)]', border: 'border-[var(--ct-info-500)]/20', bg: 'bg-[var(--ct-info-500)]/[0.04]' };
  const Icon = level === 'info' ? Info : AlertTriangle;
  // Stored entries carry catalog parts, so the text is resolved with the
  // language active now instead of the one active when the entry was created.
  const translateEntryText = (key: string, values?: Record<string, string>) =>
    translate(key as Parameters<typeof translate>[0], values);
  const title = entryTitle(entry, translateEntryText);
  const detail = entryDetail(entry, translateEntryText);

  return (
    <div
      ref={nodeRef}
      className={`relative rounded-lg border px-2 py-1.5 transition-colors ${
        entry.seen ? 'border-[var(--ct-border-1)] bg-[var(--ct-fill-subtle)]' : `${tone.border} ${tone.bg}`
      }`}
    >
      <div className="flex items-start gap-2">
        <Icon className={`w-3.5 h-3.5 shrink-0 mt-0.5 ${entry.seen ? 'text-[var(--ct-text-4)]' : tone.icon}`} />
        <div className="min-w-0 flex-1">
          <p className={`text-[11px] font-semibold leading-tight ${entry.seen ? 'text-[var(--ct-text-3)]' : 'text-[var(--ct-text-strong)]'}`}>
            {title}
          </p>
          {detail && (
            <p className="mt-0.5 text-[10px] leading-relaxed text-[var(--ct-text-4)] break-words">{detail}</p>
          )}
          <span className="text-[9px] text-[var(--ct-text-5)] font-mono">{formatWhen(entry.createdAt)}</span>
        </div>
        <button
          type="button"
          onClick={() => onRemove([entry.id])}
          aria-label={translate('notifications_remove')}
          className="shrink-0 flex items-center justify-center w-4 h-4 rounded text-[var(--ct-text-5)] hover:text-[var(--ct-danger-400)] hover:bg-[var(--ct-danger-500)]/10 transition-colors cursor-pointer"
        >
          <X className="w-3 h-3" />
        </button>
      </div>
    </div>
  );
}

export default function NotificationCenter({
  open,
  onToggle,
  onClose,
  state,
  folders,
  watcherEnabled,
  onMarkSeen,
  onRemove,
  onClear,
  onAdd,
  onOpenSettings,
}: NotificationCenterProps) {
  const rootRef = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const restoreFocusRef = useRef(true);
  const unseen = countUnseenEntries(state);
  const total = state.entries.reduce((sum, entry) => sum + entry.items.length, 0);
  const targetFolders = useMemo(
    () => folders.filter(folder => folder.id !== 'all'),
    [folders],
  );

  useEffect(() => {
    if (!open) return;
    const previouslyFocused = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    restoreFocusRef.current = true;
    const raf = requestAnimationFrame(() => {
      const panel = panelRef.current;
      if (!panel) return;
      const firstControl = panel.querySelector<HTMLElement>(
        'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
      );
      (firstControl ?? panel).focus();
    });
    const onPointerDown = (event: MouseEvent) => {
      const target = event.target as HTMLElement;
      // El desplegable de carpeta vive en un portal fuera del panel.
      if (target.closest?.('[data-folder-menu]')) return;
      if (rootRef.current && !rootRef.current.contains(target)) {
        restoreFocusRef.current = false;
        onClose();
      }
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        restoreFocusRef.current = true;
        onClose();
      }
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKey, true);
    return () => {
      cancelAnimationFrame(raf);
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKey, true);
      if (restoreFocusRef.current && previouslyFocused?.isConnected) previouslyFocused.focus();
    };
  }, [open, onClose]);

  return (
    <div className="relative" ref={rootRef}>
      <button
        type="button"
        onClick={onToggle}
        aria-label={translate('notifications_title')}
        aria-expanded={open}
        className={`relative flex items-center justify-center w-7 h-7 rounded-md transition-colors group cursor-pointer ${
          open ? 'bg-[var(--ct-fill-3)] text-[var(--ct-text)]' : 'hover:bg-[var(--ct-fill-2)] text-[var(--ct-text-3)] hover:text-[var(--ct-text)]'
        }`}
      >
        <Bell className="w-3.5 h-3.5" />
        {unseen > 0 && (
          <span className="absolute -top-0.5 -right-0.5 ct-badge min-w-[13px] h-[13px] px-1 rounded-full bg-[var(--ct-info-400)] text-[8px] font-bold text-[var(--ct-on-neon)] flex items-center justify-center ct-glow shadow-[0_0_8px_rgba(34,211,238,0.8)]">
            {unseen > 9 ? '9+' : unseen}
          </span>
        )}
      </button>

      <AnimatePresence>
        {open && (
          <motion.div
            ref={panelRef}
            tabIndex={-1}
            initial={{ opacity: 0, scale: 0.96, y: -4 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: -4 }}
            transition={{ duration: 0.12 }}
            role="dialog"
            aria-label={translate('notifications_title')}
            className="absolute right-0 top-full mt-1.5 z-50 ct-menu w-[352px] max-h-[min(520px,calc(100vh-84px))] rounded-xl bg-[var(--ct-bg-panel)] backdrop-blur-xl border border-[var(--ct-border-2)] shadow-[0_12px_32px_rgba(0,0,0,0.85),0_0_15px_rgba(34,211,238,0.08)] flex flex-col overflow-hidden focus:outline-none"
          >
            <div className="shrink-0 flex items-center gap-2 px-2.5 h-8 border-b border-[var(--ct-border-1)]">
              <Bell className="w-3 h-3 text-[var(--ct-info-400)] shrink-0" />
              <span className="text-[10px] font-bold uppercase tracking-[0.14em] text-[var(--ct-text-strong)]">
                {translate('notifications_title')}
              </span>
              {unseen > 0 ? (
                <span className="text-[9px] text-[var(--ct-info-300-muted)] font-mono">{translate('notifications_unseen', { count: String(unseen) })}</span>
              ) : total > 0 ? (
                <span className="text-[9px] text-[var(--ct-text-5)] font-mono">{translate('notifications_all_seen')}</span>
              ) : null}
              <div className="ml-auto flex items-center gap-0.5">
                <button
                  type="button"
                  disabled={unseen === 0}
                  onClick={() => onMarkSeen(state.entries.filter(entry => !entry.seen).map(entry => entry.id))}
                  aria-label={translate('notifications_mark_all')}
                  className="flex items-center justify-center w-5 h-5 rounded text-[var(--ct-text-4)] hover:text-[var(--ct-info-300)] hover:bg-[var(--ct-fill-2)] transition-colors cursor-pointer disabled:opacity-30 disabled:cursor-default"
                >
                  <CheckCheck className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  disabled={state.entries.length === 0}
                  onClick={onClear}
                  aria-label={translate('notifications_clear')}
                  className="flex items-center justify-center w-5 h-5 rounded text-[var(--ct-text-4)] hover:text-[var(--ct-danger-400)] hover:bg-[var(--ct-danger-500)]/10 transition-colors cursor-pointer disabled:opacity-30 disabled:cursor-default"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            <div className="flex-1 min-h-0 overflow-y-auto p-1.5 flex flex-col gap-1.5">
              {state.entries.length === 0 ? (
                <div className="flex flex-col items-center justify-center gap-2 px-4 py-10 text-center">
                  <Bell className="w-7 h-7 text-[var(--ct-text-5)]" />
                  <p className="text-[11px] font-medium text-[var(--ct-text-3)]">{translate('notifications_empty_title')}</p>
                  <p className="text-[10px] leading-relaxed text-[var(--ct-text-5)]">{translate('notifications_empty_desc')}</p>
                </div>
              ) : (
                state.entries.map(entry => (
                  entry.kind === 'message' ? (
                    <MessageCard
                      key={entry.id}
                      entry={entry}
                      onMarkSeen={onMarkSeen}
                      onRemove={onRemove}
                    />
                  ) : (
                    <EntryCard
                      key={entry.id}
                      entry={entry}
                      folders={targetFolders}
                      onMarkSeen={onMarkSeen}
                      onRemove={onRemove}
                      onAdd={onAdd}
                    />
                  )
                ))
              )}
            </div>

            {!watcherEnabled && (
              <button
                type="button"
                onClick={onOpenSettings}
                className="shrink-0 px-2.5 py-1.5 border-t border-[var(--ct-border-1)] text-left text-[10px] text-[var(--ct-text-4)] hover:text-[var(--ct-info-300)] hover:bg-[var(--ct-fill-1)] transition-colors cursor-pointer"
              >
                {translate('notifications_watcher_off')}
              </button>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
