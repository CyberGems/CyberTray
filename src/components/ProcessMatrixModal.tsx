import React, { useRef } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { X, RefreshCw, Cpu, MemoryStick } from 'lucide-react';
import { translate } from '../locales';
import { isElectron } from '../lib/appUtils';
import type { SystemInfo } from '../lib/systemInfo';
import ProcessMatrixView from './ProcessMatrixView';
import { useModalAccessibility } from '../lib/useModalAccessibility';

interface ProcessMatrixModalProps {
  showProcessMatrixModal: boolean;
  setShowProcessMatrixModal: (v: boolean) => void;
  runningProcesses: Array<{ pid: number; name: string; path: string; memory: number }>;
  setRunningProcesses: (list: Array<{ pid: number; name: string; path: string; memory: number }>) => void;
  processSearchQuery: string;
  setProcessSearchQuery: (q: string) => void;
  processSortOrder: 'memory-desc' | 'memory-asc' | 'name-asc' | 'name-desc' | 'pid-asc' | 'pid-desc';
  setProcessSortOrder: (order: 'memory-desc' | 'memory-asc' | 'name-asc' | 'name-desc' | 'pid-asc' | 'pid-desc') => void;
  isScanningProcesses: boolean;
  handleScanProcesses: () => void;
  showConfirm: (title: string, message: string, onConfirm: () => void, danger?: boolean) => void;
  playCyberBeep: () => void;
  systemInfo: SystemInfo;
  showTooltip: (e: React.MouseEvent, text: string, subText?: string, borderColor?: string) => void;
  hideTooltip: () => void;
}

export default function ProcessMatrixModal({
  showProcessMatrixModal,
  setShowProcessMatrixModal,
  runningProcesses,
  setRunningProcesses,
  processSearchQuery,
  setProcessSearchQuery,
  processSortOrder,
  setProcessSortOrder,
  isScanningProcesses,
  handleScanProcesses,
  showConfirm,
  playCyberBeep,
  systemInfo,
  showTooltip,
  hideTooltip,
}: ProcessMatrixModalProps) {
  const panelRef = useRef<HTMLDivElement>(null);
  useModalAccessibility(panelRef, showProcessMatrixModal, () => setShowProcessMatrixModal(false));
  const filteredCount = runningProcesses.filter(p =>
    p.name.toLowerCase().includes(processSearchQuery.toLowerCase()) ||
    p.pid.toString().includes(processSearchQuery) ||
    (p.path && p.path.toLowerCase().includes(processSearchQuery.toLowerCase()))
  ).length;

  return (
    <AnimatePresence>
      {showProcessMatrixModal && (
        <>
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setShowProcessMatrixModal(false)}
            className="fixed inset-0 z-[70] bg-[var(--ct-overlay-2)] backdrop-blur-sm"
          />
          <motion.div
            ref={panelRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby="process-matrix-title"
            initial={{ opacity: 0, scale: 0.96, y: 20 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 20 }}
            transition={{ type: 'spring', damping: 24, stiffness: 200 }}
            className="ct-modal fixed inset-x-4 top-16 bottom-10 z-[80] bg-[var(--ct-bg-app-glass)] border border-[var(--neon-glow-border)] shadow-[var(--ct-modal-shadow)] flex flex-col pt-5 px-5 max-w-3xl mx-auto rounded-xl select-none overflow-hidden font-mono"
          >
            <div className="flex items-center justify-between border-b border-[var(--ct-border-elevated)] pb-3 mb-3 shrink-0">
              <div>
                <h3 id="process-matrix-title" className="font-ui font-bold text-[var(--ct-text)] text-sm tracking-widest">{translate('tab_process_matrix')}</h3>
                <p className="text-[10px] text-[var(--ct-text-4)] mt-1">
                  {translate('process_matrix_desc')}
                </p>
              </div>
              <div className="flex items-center gap-3">
                <div className="text-right text-[10px] text-[var(--ct-text-3)] mr-1">
                  {translate('process_count_label')}{' '}
                  <span className="text-[var(--ct-success-400)] font-bold">
                    {filteredCount}
                  </span>
                </div>
                {isElectron && (
                  <button
                    onClick={handleScanProcesses}
                    disabled={isScanningProcesses}
                    className="px-2.5 py-1.5 text-[10px] rounded border border-[var(--ct-border-raised)] hover:border-[var(--neon-glow-border)] bg-[var(--ct-bg-deep)] hover:bg-[var(--ct-bg-elevated)] text-[var(--ct-text-2)] hover:text-[var(--ct-text)] flex items-center gap-1 transition-all cursor-pointer font-cyber disabled:opacity-50"
                    onMouseEnter={(e) => showTooltip(e, translate('process_scan_tooltip'))}
                    onMouseLeave={hideTooltip}
                  >
                    <RefreshCw className={`w-2.5 h-2.5 ${isScanningProcesses ? 'animate-spin' : ''}`} />
                    {isScanningProcesses
                      ? translate('process_scanning_btn')
                      : translate('process_scan_btn')}
                  </button>
                )}
                <button
                  onClick={() => setShowProcessMatrixModal(false)}
                  aria-label={translate('close_btn')}
                  className="w-7 h-7 rounded-lg border border-[var(--ct-border-raised)] hover:border-[var(--ct-danger-500)]/50 text-[var(--ct-text-4)] hover:text-[var(--ct-danger-400)] hover:bg-[var(--ct-danger-500)]/10 flex items-center justify-center transition-all cursor-pointer flex-shrink-0"
                  onMouseEnter={(e) => showTooltip(e, translate('close_btn'))}
                  onMouseLeave={hideTooltip}
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-hidden min-h-0">
              <ProcessMatrixView
                runningProcesses={runningProcesses}
                processSearchQuery={processSearchQuery}
                setProcessSearchQuery={setProcessSearchQuery}
                processSortOrder={processSortOrder}
                setProcessSortOrder={setProcessSortOrder}

                showConfirm={showConfirm}
                playCyberBeep={playCyberBeep}
                setRunningProcesses={setRunningProcesses}
                showToolbar={false}
                onScan={handleScanProcesses}
                isScanning={isScanningProcesses}
                showTooltip={showTooltip}
                hideTooltip={hideTooltip}
              />
            </div>

            <div className="border-t border-[var(--ct-border-raised-50)] shrink-0 pt-3 pb-3 flex items-center gap-3 px-1">
              <div className="flex items-center gap-1.5 flex-shrink-0">
                <Cpu className="w-4 h-4 text-[var(--ct-text-3)]" />
                <span className="text-[9px] font-mono text-[var(--ct-text-4)] tracking-widest uppercase">VRAM</span>
                <span className="text-[10px] font-mono font-bold text-[var(--ct-text)] tracking-wider">
                  {systemInfo.vram ? `${systemInfo.vram.total.toFixed(2)} GB` : '--'}
                </span>
              </div>

              <div className="w-px h-5 bg-[var(--ct-bg-raised)] flex-shrink-0" />

              <div className="flex items-center gap-2 flex-1 min-w-0">
                <MemoryStick className="w-4 h-4 text-[var(--neon-glow-color)]" />
                <span className="text-[9px] font-mono text-[var(--neon-glow-color)] tracking-widest uppercase font-bold flex-shrink-0">RAM</span>
                <div className="flex-1 h-2 bg-[var(--ct-bg-elevated)] rounded-full overflow-hidden relative">
                  <div
                    className="h-full bg-[var(--neon-glow-color)] rounded-full transition-all duration-500 ct-glow shadow-[0_0_8px_var(--neon-glow-color)]"
                    style={{ width: `${Math.min(100, systemInfo.memory.percent)}%` }}
                  />
                </div>
                <span className="text-[10px] font-mono text-[var(--neon-glow-color)] tracking-wider whitespace-nowrap flex-shrink-0">
                  {systemInfo.memory.used.toFixed(2)} / {systemInfo.memory.total.toFixed(2)} GB
                </span>
                <div className="px-1.5 py-0.5 rounded border border-[var(--ct-border-control)] text-[10px] font-mono text-[var(--ct-text)] tracking-wider flex-shrink-0">
                  {Math.round(systemInfo.memory.percent)}%
                </div>
              </div>
            </div>
          </motion.div>
        </>
      )}
    </AnimatePresence>
  );
}
