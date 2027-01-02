import React, { useMemo, useRef } from 'react';
import { useVirtualizer } from '@tanstack/react-virtual';
import { getLocale, translate } from '../locales';
import { Search, X, RefreshCw } from 'lucide-react';

interface Process {
  pid: number;
  name: string;
  path: string;
  memory: number;
}

interface ProcessMatrixViewProps {
  runningProcesses: Process[];
  processSearchQuery: string;
  setProcessSearchQuery: (q: string) => void;
  processSortOrder: 'memory-desc' | 'memory-asc' | 'name-asc' | 'name-desc' | 'pid-asc' | 'pid-desc';
  setProcessSortOrder: (order: 'memory-desc' | 'memory-asc' | 'name-asc' | 'name-desc' | 'pid-asc' | 'pid-desc') => void;
  showConfirm: (title: string, message: string, onConfirm: () => void, danger?: boolean) => void;
  playCyberBeep: () => void;
  setRunningProcesses: (list: Process[]) => void;
  embedded?: boolean;
  showToolbar?: boolean;
  onScan?: () => void;
  isScanning?: boolean;
  showTooltip: (e: React.MouseEvent, text: string, subText?: string, borderColor?: string) => void;
  hideTooltip: () => void;
}

const ROW_HEIGHT = 56;

export default function ProcessMatrixView({
  runningProcesses,
  processSearchQuery,
  setProcessSearchQuery,
  processSortOrder,
  setProcessSortOrder,
  showConfirm,
  playCyberBeep,
  setRunningProcesses,
  embedded = false,
  showToolbar = true,
  onScan,
  isScanning = false,
  showTooltip,
  hideTooltip,
}: ProcessMatrixViewProps) {
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const isElectron = !!window.electronAPI;
  // translate() lee el idioma del módulo, así que basta con re-renderizar.
  // Antes esto se resolvía remontando el componente con una key de idioma, lo
  // que reiniciaba el virtualizador y perdía el scroll al cambiar de idioma.
  const locale = getLocale();

  const handleKillProcess = (pid: number) => {
    showConfirm(
      translate('terminate_process_title'),
      translate('process_kill_confirm'),
      async () => {
        if (isElectron && window.electronAPI) {
          await window.electronAPI.killProcess(pid);
          const list = await window.electronAPI.getRunningProcesses();
          if (Array.isArray(list)) {
            setRunningProcesses(list);
          }
        }
        playCyberBeep();
      },
      true
    );
  };

  const handleColumnSort = (column: 'pid' | 'name' | 'memory') => {
    playCyberBeep();
    const current = processSortOrder;
    if (column === 'pid') {
      if (current === 'pid-desc') setProcessSortOrder('pid-asc');
      else setProcessSortOrder('pid-desc');
    } else if (column === 'name') {
      if (current === 'name-desc') setProcessSortOrder('name-asc');
      else setProcessSortOrder('name-desc');
    } else if (column === 'memory') {
      if (current === 'memory-desc') setProcessSortOrder('memory-asc');
      else setProcessSortOrder('memory-desc');
    }
  };

  const getSortIndicator = (column: 'pid' | 'name' | 'memory') => {
    if (processSortOrder.startsWith(column)) {
      return processSortOrder.endsWith('asc') ? ' ▲' : ' ▼';
    }
    return '';
  };

  const isActiveSort = (column: 'pid' | 'name' | 'memory') => processSortOrder.startsWith(column);

  const sorted = useMemo(() => {
    const query = processSearchQuery.toLowerCase();
    const filtered = runningProcesses.filter(p =>
      p.name.toLowerCase().includes(query) ||
      p.pid.toString().includes(processSearchQuery) ||
      (p.path && p.path.toLowerCase().includes(query))
    );

    return [...filtered].sort((a, b) => {
      switch (processSortOrder) {
        case 'memory-desc': return b.memory - a.memory;
        case 'memory-asc': return a.memory - b.memory;
        case 'name-asc': return a.name.localeCompare(b.name);
        case 'name-desc': return b.name.localeCompare(a.name);
        case 'pid-asc': return a.pid - b.pid;
        case 'pid-desc': return b.pid - a.pid;
        default: return b.memory - a.memory;
      }
    });
  }, [runningProcesses, processSearchQuery, processSortOrder]);

  const virtualizer = useVirtualizer({
    count: sorted.length,
    getScrollElement: () => scrollContainerRef.current,
    estimateSize: () => ROW_HEIGHT,
    overscan: 10,
  });

  return (
    <div data-locale={locale} className={`space-y-3 max-w-3xl font-mono text-xs flex flex-col ${embedded ? '' : 'h-full'}`}>
      {showToolbar && (
        <div className="flex items-center justify-between border-b border-[var(--ct-border-elevated)] pb-2">
          <div>
            <h4 className="font-ui font-bold text-[var(--ct-text)] text-xs tracking-widest">{translate('tab_process_matrix')}</h4>
            <p className="text-[10px] text-[var(--ct-text-4)] mt-1">
              {translate('process_matrix_desc')}
            </p>
          </div>
          <div className="text-right text-[10px] text-[var(--ct-text-3)]">
            {translate('process_count_label')}{' '}
            <span className="text-[var(--ct-success-400)] font-bold">{sorted.length}</span>
          </div>
        </div>
      )}

      <div className="relative">
        <Search className="absolute left-3 top-2.5 w-4 h-4 text-[var(--ct-text-4)]" />
        <input
          type="text"
          data-autofocus
          aria-label={translate('search_process_placeholder')}
          placeholder={translate('search_process_placeholder')}
          value={processSearchQuery}
          onChange={(e) => setProcessSearchQuery(e.target.value)}
          className="w-full bg-[var(--ct-bg-deep-60)] border border-[var(--ct-border-elevated)] focus:border-[var(--neon-glow-color)] text-[var(--ct-text)] placeholder:text-[var(--ct-text-5)] rounded-lg py-2 pl-9 pr-4 text-xs font-mono transition-all outline-none"
        />
        {processSearchQuery && (
          <button
            onClick={() => setProcessSearchQuery('')}
            aria-label={translate('clear_search')}
            className="absolute right-3 top-2.5 text-[var(--ct-text-4)] hover:text-[var(--ct-text)] border-0 bg-transparent cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        )}
      </div>

      <div className="flex items-center justify-between bg-[var(--ct-bg-deep-70)] border border-[var(--ct-border-elevated)] px-4 py-2 text-[9px] font-bold tracking-wider select-none">
        <div className="flex-1 flex items-center gap-3">
          <button
            onClick={() => handleColumnSort('pid')}
            aria-sort={isActiveSort('pid') ? (processSortOrder.endsWith('asc') ? 'ascending' : 'descending') : 'none'}
            className={`w-12 text-left hover:text-[var(--ct-text)] transition-colors cursor-pointer ${isActiveSort('pid') ? 'text-[var(--neon-glow-color)]' : 'text-[var(--ct-text-4)]'}`}
          >
            PID{getSortIndicator('pid')}
          </button>
          <button
            onClick={() => handleColumnSort('name')}
            aria-sort={isActiveSort('name') ? (processSortOrder.endsWith('asc') ? 'ascending' : 'descending') : 'none'}
            className={`text-left hover:text-[var(--ct-text)] transition-colors cursor-pointer ${isActiveSort('name') ? 'text-[var(--neon-glow-color)]' : 'text-[var(--ct-text-4)]'}`}
          >
            {translate('process_col_name')}{getSortIndicator('name')}
          </button>
        </div>
        <div className="flex items-center gap-4 w-44 justify-end">
          <button
            onClick={() => handleColumnSort('memory')}
            aria-sort={isActiveSort('memory') ? (processSortOrder.endsWith('asc') ? 'ascending' : 'descending') : 'none'}
            className={`w-20 text-right hover:text-[var(--ct-text)] transition-colors cursor-pointer ${isActiveSort('memory') ? 'text-[var(--neon-glow-color)]' : 'text-[var(--ct-text-4)]'}`}
          >
            {translate('process_col_memory')}{getSortIndicator('memory')}
          </button>
          <span className="w-16 text-center text-[var(--ct-text-4)]">{translate('process_col_action')}</span>
        </div>
      </div>

      <div
        ref={scrollContainerRef}
        className="border border-[var(--ct-border-elevated)] rounded-xl overflow-y-auto custom-scrollbar bg-[var(--ct-bg-deep-20)] flex-1"
        style={{ maxHeight: embedded ? 340 : undefined }}
      >
        {sorted.length > 0 ? (
          <div
            style={{
              height: `${virtualizer.getTotalSize()}px`,
              width: '100%',
              position: 'relative',
            }}
          >
            {virtualizer.getVirtualItems().map((virtualRow) => {
              const proc = sorted[virtualRow.index];
              const ramMb = Math.round(proc.memory / (1024 * 1024));
              return (
                <div
                  key={proc.pid}
                  className="flex items-center justify-between border-b border-[var(--ct-border-elevated-60)] px-4 hover:bg-[var(--ct-bg-elevated-40)] font-mono text-xs text-[var(--ct-text-2)]"
                  style={{
                    position: 'absolute',
                    top: 0,
                    left: 0,
                    width: '100%',
                    height: `${virtualRow.size}px`,
                    transform: `translateY(${virtualRow.start}px)`,
                  }}
                >
                  <div className="flex items-center gap-3 min-w-0 flex-1">
                    <span className="text-[var(--ct-success-500)] font-bold w-12 flex-shrink-0">PID {proc.pid}</span>
                    <div className="min-w-0 flex-1">
                      <span
                        className="text-[var(--ct-text)] font-bold truncate block"
                        onMouseEnter={(e) => showTooltip(e, proc.name)}
                        onMouseLeave={hideTooltip}
                      >
                        {proc.name}
                      </span>
                      <span
                        className="text-[9px] text-[var(--ct-text-4)] truncate block font-sans"
                        onMouseEnter={(e) => showTooltip(e, proc.path || translate('process_system_kernel'))}
                        onMouseLeave={hideTooltip}
                      >
                        {proc.path || translate('process_system_kernel')}
                      </span>
                    </div>
                  </div>
                  <div className="flex items-center gap-4 flex-shrink-0">
                    <span className="text-[var(--ct-violet-400)] font-bold w-20 text-right">{ramMb} MB</span>
                    <button
                      onClick={() => handleKillProcess(proc.pid)}
                      className="px-2.5 py-1.5 bg-[var(--ct-danger-deep-30)] border border-[var(--ct-danger-500)]/30 hover:bg-[var(--ct-danger-500)]/20 text-[var(--ct-danger-400)] hover:text-[var(--ct-danger-300)] text-[10px] font-cyber font-bold rounded cursor-pointer transition-all"
                    >
                      {translate('kill_btn')}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="py-12 px-6 text-center text-[var(--ct-text-4)] text-xs flex flex-col items-center justify-center h-full min-h-[220px] gap-4">
            {isScanning ? (
              <div className="flex flex-col items-center gap-3">
                <RefreshCw className="w-8 h-8 text-[var(--neon-glow-color)] animate-spin" />
                <span className="text-[var(--neon-glow-color)] font-cyber font-bold tracking-wider animate-pulse">
                  {translate('process_scanning')}
                </span>
              </div>
            ) : runningProcesses.length === 0 ? (
              <div className="flex flex-col items-center gap-3">
                <RefreshCw className="w-8 h-8 text-[var(--ct-text-5)]" />
                <p className="text-[var(--ct-text-3)] max-w-xs font-cyber tracking-wider">
                  {translate('process_offline_title')}
                </p>
                <p className="text-[10px] text-[var(--ct-text-5)] max-w-xs">
                  {translate('process_offline_desc')}
                </p>
                {onScan && (
                  <button
                    onClick={onScan}
                    className="mt-2 px-4 py-2 border border-[var(--neon-glow-border)] bg-[var(--neon-glow-color)]/10 hover:bg-[var(--neon-glow-color)]/20 text-[var(--ct-text)] font-cyber font-bold tracking-widest text-[10px] rounded-lg transition-all cursor-pointer ct-glow shadow-[0_0_10px_rgba(59,130,246,0.1)] hover:ct-glow-hover shadow-[0_0_15px_rgba(59,130,246,0.2)]"
                  >
                    {translate('process_init_telemetry')}
                  </button>
                )}
              </div>
            ) : (
              <span className="font-cyber text-[var(--ct-text-5)]">
                {translate('process_none_found')}
              </span>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
