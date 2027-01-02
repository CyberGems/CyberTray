import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown, ChevronRight, Folder, FolderOpen, Inbox, Search } from 'lucide-react';
import { translate } from '../locales';
import {
  CyberFolder,
  getChildFolders,
  getFolderPath,
  ROOT_FOLDER_ID,
  UNCATEGORIZED_ID,
} from '../lib/appUtils';

function displayPath(folders: CyberFolder[], folderId: string): string {
  if (folderId === UNCATEGORIZED_ID) return translate('folder_all');
  const path = getFolderPath(folders, folderId).filter(folder => folder.id !== ROOT_FOLDER_ID);
  if (path.length === 0) return translate('app_folder_placeholder');
  return path.map(folder => folder.name).join(' / ');
}

export default function FolderPicker({
  categories,
  value,
  onChange,
}: {
  categories: CyberFolder[];
  value: string;
  onChange: (folderId: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [expandedIds, setExpandedIds] = useState<Set<string>>(() => new Set());
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);

  const folders = useMemo(
    () => categories.filter(folder => folder && folder.id && folder.id !== ROOT_FOLDER_ID),
    [categories]
  );

  // Reset the query on close and expand the selected path on open. Adjusting
  // state during render is the documented alternative to an effect.
  const [lastSync, setLastSync] = useState({ open, value });
  if (lastSync.open !== open || lastSync.value !== value) {
    setLastSync({ open, value });
    if (!open) {
      setQuery('');
    } else {
      const path = getFolderPath(categories, value);
      setExpandedIds(prev => {
        const next = new Set(prev);
        path.forEach(folder => {
          if (folder.id !== ROOT_FOLDER_ID) next.add(folder.id);
        });
        return next;
      });
    }
  }

  useEffect(() => {
    if (!open) return;
    const id = window.setTimeout(() => searchRef.current?.focus(), 30);
    return () => window.clearTimeout(id);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onPointer = (event: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      event.stopPropagation();
      setOpen(false);
      triggerRef.current?.focus();
    };
    document.addEventListener('mousedown', onPointer);
    window.addEventListener('keydown', onKey, true);
    return () => {
      document.removeEventListener('mousedown', onPointer);
      window.removeEventListener('keydown', onKey, true);
    };
  }, [open]);

  const selectFolder = (folderId: string) => {
    onChange(folderId);
    setOpen(false);
    triggerRef.current?.focus();
  };

  const toggleExpanded = (folderId: string) => {
    setExpandedIds(prev => {
      const next = new Set(prev);
      if (next.has(folderId)) next.delete(folderId);
      else next.add(folderId);
      return next;
    });
  };

  const q = query.trim().toLowerCase();

  const filtered = useMemo(() => {
    if (!q) return [];
    return folders.filter(folder => {
      if (folder.name.toLowerCase().includes(q)) return true;
      return displayPath(categories, folder.id).toLowerCase().includes(q);
    });
  }, [folders, q, categories]);

  // Hijos indexados por padre: recorrer el árbol no debe recorrer la lista
  // completa de carpetas en cada nodo.
  const childrenByParent = useMemo(() => {
    const map = new Map<string | null, CyberFolder[]>();
    categories.forEach(folder => {
      if (folder.id === ROOT_FOLDER_ID) return;
      const children = map.get(folder.parentId) || [];
      children.push(folder);
      map.set(folder.parentId, children);
    });
    map.forEach(children => children.sort((a, b) => a.order - b.order || a.name.localeCompare(b.name)));
    return map;
  }, [categories]);

  const renderTree = (parentId: string | null, depth: number): React.ReactNode => {
    const children = childrenByParent.get(parentId) || [];
    return children.map(folder => {
      const nested = childrenByParent.get(folder.id) || [];
      const hasChildren = nested.length > 0;
      const expanded = expandedIds.has(folder.id);
      const selected = value === folder.id;
      return (
        <div key={folder.id}>
          <div
            className={`group flex items-center gap-1 rounded-lg border transition-colors ${
              selected
                ? 'bg-[var(--ct-info-500)]/10 border-[var(--ct-info-500)]/30 text-[var(--ct-text)]'
                : 'border-transparent text-[var(--ct-text-2)] hover:bg-[var(--ct-fill-1)]'
            }`}
            style={{ paddingLeft: 6 + depth * 14 }}
          >
            <button
              type="button"
              tabIndex={hasChildren ? 0 : -1}
              aria-expanded={hasChildren ? expanded : undefined}
              aria-label={hasChildren ? translate(expanded ? 'explorer_collapse' : 'explorer_expand') : undefined}
              onClick={(event) => {
                event.preventDefault();
                event.stopPropagation();
                if (hasChildren) toggleExpanded(folder.id);
              }}
              className={`w-5 h-8 flex items-center justify-center shrink-0 ${hasChildren ? 'cursor-pointer text-[var(--ct-text-4)] hover:text-[var(--ct-text-2)]' : 'cursor-default text-transparent'}`}
              aria-hidden={!hasChildren}
            >
              {hasChildren && (
                <ChevronRight className={`w-3.5 h-3.5 transition-transform ${expanded ? 'rotate-90' : ''}`} />
              )}
            </button>
            <button
              type="button"
              onClick={() => selectFolder(folder.id)}
              className="flex-1 min-w-0 flex items-center gap-2 py-1.5 pr-2 text-left cursor-pointer"
            >
              {selected || expanded ? (
                <FolderOpen className="w-4 h-4 shrink-0" style={{ color: folder.color }} />
              ) : (
                <Folder className="w-4 h-4 shrink-0" style={{ color: folder.color }} />
              )}
              <span className="truncate text-[13px]">{folder.name}</span>
            </button>
          </div>
          {expanded && hasChildren && renderTree(folder.id, depth + 1)}
        </div>
      );
    });
  };

  const firstMatch = filtered[0]?.id || '';

  return (
    <div ref={rootRef} className="relative">
      <button
        ref={triggerRef}
        type="button"
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={translate('app_field_folder')}
        onClick={() => setOpen(prev => !prev)}
        className={`w-full flex items-center justify-between gap-2 bg-[var(--ct-surface-2)] border rounded-lg px-4 py-2 text-sm text-left transition-colors cursor-pointer outline-none focus:outline-none ${
          open ? 'border-[var(--ct-info-500)]/50' : 'border-[var(--ct-border-2)] hover:border-[var(--ct-border-4)]'
        }`}
      >
        <span className={`truncate ${value ? 'text-[var(--ct-text)]' : 'text-[var(--ct-text-4)]'}`}>
          {displayPath(categories, value)}
        </span>
        <ChevronDown className={`ct-chevron w-4 h-4 text-[var(--ct-text-3)] shrink-0 transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>

      {open && (
        <div className="ct-menu-solid mt-2 rounded-xl border border-[var(--ct-border-2)] bg-[var(--ct-bg-solid)] shadow-[0_12px_32px_rgba(0,0,0,0.45)] overflow-hidden">
          <div className="flex items-center gap-2 px-3 py-2 border-b border-[var(--ct-border-1)]">
            <Search className="w-3.5 h-3.5 text-[var(--ct-text-4)] shrink-0" />
            <input
              ref={searchRef}
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key !== 'Enter') return;
                e.preventDefault();
                if (q) {
                  if (firstMatch) selectFolder(firstMatch);
                } else if (value) {
                  setOpen(false);
                }
              }}
              aria-label={translate('app_folder_search')}
              placeholder={translate('app_folder_search')}
              className="flex-1 bg-transparent text-sm text-[var(--ct-text)] placeholder:text-[var(--ct-text-5)] outline-none focus:outline-none"
            />
          </div>
          <div className="max-h-52 overflow-y-auto custom-scrollbar p-1.5">
            {q ? (
              <>
                {filtered.map(folder => (
                  <button
                    key={folder.id}
                    type="button"
                    onClick={() => selectFolder(folder.id)}
                    className={`w-full flex flex-col items-start gap-0.5 px-2.5 py-1.5 rounded-lg text-left cursor-pointer ${
                      value === folder.id ? 'bg-[var(--ct-info-500)]/10 text-[var(--ct-text)]' : 'text-[var(--ct-text-2)] hover:bg-[var(--ct-fill-1)]'
                    }`}
                  >
                    <span className="flex items-center gap-2 min-w-0 w-full">
                      <Folder className="w-4 h-4 shrink-0" style={{ color: folder.color }} />
                      <span className="truncate text-[13px]">{folder.name}</span>
                    </span>
                    <span className="pl-6 text-[11px] text-[var(--ct-text-4)] truncate w-full">{displayPath(categories, folder.id)}</span>
                  </button>
                ))}
                {filtered.length === 0 && (
                  <p className="px-2.5 py-3 text-[12px] text-[var(--ct-text-4)]">{translate('app_folder_empty')}</p>
                )}
              </>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => selectFolder(UNCATEGORIZED_ID)}
                  className={`w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-left cursor-pointer mb-0.5 ${
                    value === UNCATEGORIZED_ID ? 'bg-[var(--ct-info-500)]/10 text-[var(--ct-text)]' : 'text-[var(--ct-text-2)] hover:bg-[var(--ct-fill-1)]'
                  }`}
                >
                  <Inbox className="w-4 h-4 text-[var(--ct-text-3)] shrink-0" />
                  <span className="truncate text-[13px]">{translate('folder_all')}</span>
                </button>
                <div className="border-t border-[var(--ct-border-1)] my-1" />
                {renderTree(null, 0)}
                {getChildFolders(categories, null).length === 0 && (
                  <p className="px-2.5 py-3 text-[12px] text-[var(--ct-text-4)]">{translate('explorer_no_folders')}</p>
                )}
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
