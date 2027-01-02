import React, { useEffect, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  ChevronLeft, ChevronRight, Clock, CornerDownLeft, FolderOpen, Keyboard, Lock, Pin,
  SlidersHorizontal, Star, Trash2, Upload, X,
} from 'lucide-react';
import { translate } from '../locales';
import { isElectron, type CyberFolder, type LibraryShortcut } from '../lib/appUtils';
import { useModalAccessibility } from '../lib/useModalAccessibility';
import { shortcutIconSrc } from '../lib/iconSrc';
import { chordFromKeyboardEvent, isRecordableChord } from '../lib/shortcutChords';
import ShortcutGlyph from './ShortcutGlyph';
import Toggle from './Toggle';
import FolderPicker from './FolderPicker';

export type ShortcutDraft = { name: string; path: string; iconPath?: string };

type ShowTooltipFn = (e: React.MouseEvent, text: string, subText?: string, borderColor?: string) => void;

interface ShortcutFormModalProps {
  shortcutModal: { open: boolean; item?: LibraryShortcut; batchItems?: ShortcutDraft[] };
  setShortcutModal: (v: { open: boolean; item?: LibraryShortcut; batchItems?: ShortcutDraft[] }) => void;
  categories: CyberFolder[];
  formName: string;
  setFormName: (v: string) => void;
  formPath: string;
  setFormPath: (v: string) => void;
  formArgs: string;
  setFormArgs: (v: string) => void;
  formCwd: string;
  setFormCwd: (v: string) => void;
  formDelay: number;
  setFormDelay: (v: number) => void;
  formCategory: string;
  setFormCategory: (v: string) => void;
  formAdmin: boolean;
  setFormAdmin: (v: boolean) => void;
  formHotkey: string;
  setFormHotkey: (v: string) => void;
  formIconPath: string;
  setFormIconPath: (v: string) => void;  formFavorite: boolean;
  setFormFavorite: (v: boolean) => void;
  formPinToTaskbar: boolean;
  setFormPinToTaskbar: (v: boolean) => void;
  handleSaveShortcut: () => void;
  handleBrowseFile: () => void;
  handleBrowseIcon: () => void;
  handleDeleteShortcut: (id: number) => void;
  showTooltip: ShowTooltipFn;
  hideTooltip: () => void;
}

export default function ShortcutFormModal({
  shortcutModal,
  setShortcutModal,
  categories,
  formName,
  setFormName,
  formPath,
  setFormPath,
  formArgs,
  setFormArgs,
  formCwd,
  setFormCwd,
  formDelay,
  setFormDelay,
  formCategory,
  setFormCategory,
  formAdmin,
  setFormAdmin,
  formHotkey,
  setFormHotkey,
  formIconPath,
  formFavorite,
  setFormFavorite,
  formPinToTaskbar,
  setFormPinToTaskbar,
  handleSaveShortcut,
  handleBrowseFile,
  handleBrowseIcon,
  handleDeleteShortcut,
  showTooltip,
  hideTooltip,
}: ShortcutFormModalProps) {
  const isEdit = !!shortcutModal.item;
  const batchItems = shortcutModal.batchItems || [];
  const isBatch = batchItems.length > 1;
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const [recordingHotkey, setRecordingHotkey] = useState(false);
  const formPanelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!shortcutModal.open) {
      setAdvancedOpen(false);
      setRecordingHotkey(false);
      return;
    }
    if (formPinToTaskbar || formFavorite || formAdmin || formDelay > 0 || formArgs || formHotkey) {
      setAdvancedOpen(true);
    }
    // Only when the drawer opens: later field edits should not force the panel back open.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shortcutModal.open]);

  const canSave = isBatch
    ? batchItems.length > 0 && !!formCategory
    : !!formName.trim() && !!formPath.trim();

  const close = () => setShortcutModal({ open: false });
  useModalAccessibility(formPanelRef, shortcutModal.open, close);

  const submitForm = () => {
    if (canSave) handleSaveShortcut();
  };

  const onEnterSubmit = (e: React.KeyboardEvent) => {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    submitForm();
  };

  const afterBrowse = (btn: HTMLButtonElement) => {
    btn.blur();
  };

  const title = isEdit
    ? translate('app_edit_title')
    : isBatch
      ? translate('app_add_batch_title', { count: String(batchItems.length) })
      : translate('app_add_title');

  const submitLabel = isEdit
    ? translate('app_edit_submit')
    : isBatch
      ? translate('app_add_batch_submit', { count: String(batchItems.length) })
      : translate('app_add_submit');

  return (
    <AnimatePresence>
      {shortcutModal.open && (
        <>
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={close}
            className="fixed inset-0 z-[60] bg-[var(--ct-overlay-1)] backdrop-blur-sm"
          />
          <motion.div
            ref={formPanelRef}
            role="dialog"
            aria-modal="true"
            aria-label={translate('app_shortcut_form_title')}
            initial={{ x: '100%', opacity: 0.9 }}
            animate={{ x: 0, opacity: 1 }}
            exit={{ x: '100%', opacity: 0.9 }}
            transition={{ type: 'spring', damping: 25, stiffness: 200 }}
            onClick={(e) => e.stopPropagation()}
            className="ct-modal fixed right-0 top-0 bottom-0 z-[60] flex shadow-[var(--ct-modal-shadow)]"
          >
            <motion.div
              initial={false}
              animate={{ width: advancedOpen ? 300 : 0, opacity: advancedOpen ? 1 : 0 }}
              transition={{ type: 'spring', damping: 28, stiffness: 260 }}
              className={`h-full overflow-hidden shrink-0 bg-[var(--ct-bg-app-glass)] backdrop-blur-2xl ${advancedOpen ? 'border-l border-[var(--neon-glow-border)]' : ''}`}
            >
              <div className="w-[300px] h-full flex flex-col overflow-hidden">
                <div className="px-4 py-4 border-b border-[var(--neon-glow-border)] flex items-center justify-between shrink-0">
                  <div className="flex items-center gap-2 min-w-0">
                    <SlidersHorizontal className="w-4 h-4 text-[var(--logo-accent)] shrink-0" />
                    <h3 className="text-xs font-cyber font-bold text-[var(--ct-text)] tracking-widest truncate">{translate('app_advanced_title')}</h3>
                  </div>
                  <button
                    type="button"
                    onClick={() => setAdvancedOpen(false)}
                    aria-label={translate('app_advanced_hide')}
                    aria-expanded={advancedOpen}
                    onMouseEnter={(e) => showTooltip(e, translate('app_advanced_hide'))}
                    onMouseLeave={hideTooltip}
                    className="p-1.5 rounded-lg text-[var(--ct-text-3)] hover:text-[var(--logo-accent)] hover:bg-[var(--ct-info-500)]/10 transition-colors shrink-0 cursor-pointer"
                  >
                    <ChevronRight className="w-4 h-4" />
                  </button>
                </div>
                <div className="flex-1 overflow-y-auto custom-scrollbar p-4 space-y-3">
                  <div className="bg-[var(--ct-surface-1)] p-3.5 rounded-xl border border-[var(--ct-border-1)] hover:border-[var(--ct-border-2)] transition-colors">
                    <div className="flex items-start gap-2.5">
                      <div className="p-2 bg-[var(--ct-blue-500)]/10 rounded-lg border border-[var(--ct-blue-500)]/20 shrink-0">
                        <Star className="w-4 h-4 text-[var(--ct-blue-400)]" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <h4 className="text-sm font-medium text-[var(--ct-text-strong)] leading-tight mb-1">{translate('app_pin_fav_title')}</h4>
                        <p className="text-[11px] text-[var(--ct-text-4)] leading-snug">{translate('app_pin_fav_desc')}</p>
                      </div>
                      <Toggle on={formFavorite} onClick={() => setFormFavorite(!formFavorite)} colorClass="bg-[var(--ct-blue-solid)]" ringClass="focus-visible:ring-[var(--ct-blue-500)]/50" className="mt-0.5" ariaLabel={translate('app_pin_fav_title')} />
                    </div>
                  </div>

                  <div className="bg-[var(--ct-surface-1)] p-3.5 rounded-xl border border-[var(--ct-border-1)] hover:border-[var(--ct-border-2)] transition-colors">
                    <div className="flex items-start gap-2.5">
                      <div className="p-2 bg-[var(--ct-info-500)]/10 rounded-lg border border-[var(--ct-info-500)]/20 shrink-0">
                        <Pin className="w-4 h-4 text-[var(--ct-info-400)]" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <h4 className="text-sm font-medium text-[var(--ct-text-strong)] leading-tight mb-1">{translate('app_pin_taskbar_title')}</h4>
                        <p className="text-[11px] text-[var(--ct-text-4)] leading-snug">{translate('app_pin_taskbar_desc')}</p>
                      </div>
                      <Toggle on={formPinToTaskbar} onClick={() => setFormPinToTaskbar(!formPinToTaskbar)} colorClass="bg-[var(--ct-info-solid)]" ringClass="focus-visible:ring-[var(--ct-info-500)]/50" className="mt-0.5" ariaLabel={translate('app_pin_taskbar_title')} />
                    </div>
                  </div>

                  <div className="bg-[var(--ct-surface-1)] p-3.5 rounded-xl border border-[var(--ct-border-1)] hover:border-[var(--ct-border-2)] transition-colors">
                    <div className="flex items-start gap-2.5">
                      <div className="p-2 bg-[var(--ct-warning-500)]/10 rounded-lg border border-[var(--ct-warning-500)]/20 shrink-0">
                        <Lock className="w-4 h-4 text-[var(--ct-warning-400)]" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <h4 className="text-sm font-medium text-[var(--ct-text-strong)] leading-tight mb-1">{translate('app_admin_title')}</h4>
                        <p className="text-[11px] text-[var(--ct-text-4)] leading-snug">{translate('app_admin_desc')}</p>
                      </div>
                      <Toggle on={formAdmin} onClick={() => setFormAdmin(!formAdmin)} colorClass="bg-[var(--ct-warning-solid)]" ringClass="focus-visible:ring-[var(--ct-warning-500)]/50" className="mt-0.5" ariaLabel={translate('app_admin_title')} />
                    </div>
                  </div>

                  <div className="bg-[var(--ct-surface-1)] p-3.5 rounded-xl border border-[var(--ct-border-1)] hover:border-[var(--ct-border-2)] transition-colors">
                    <div className="flex items-start gap-2.5">
                      <div className="p-2 bg-[var(--ct-info-500)]/10 rounded-lg border border-[var(--ct-info-500)]/20 shrink-0">
                        <Clock className="w-4 h-4 text-[var(--ct-info-400)]" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <h4 className="text-sm font-medium text-[var(--ct-text-strong)] leading-tight mb-1">{translate('app_delay_title')}</h4>
                        <p className="text-[11px] text-[var(--ct-text-4)] leading-snug">{translate('app_delay_desc')}</p>
                        <input
                          type="number"
                          aria-label={translate('app_delay_title')}
                          min={0}
                          max={60}
                          value={formDelay}
                          onChange={(e) => setFormDelay(Math.max(0, parseInt(e.target.value, 10) || 0))}
                          onKeyDown={onEnterSubmit}
                          className="mt-2 w-full bg-[var(--ct-surface-2)] border border-[var(--ct-border-2)] rounded-lg px-3 py-1.5 text-sm text-[var(--ct-text)] font-mono focus:outline-none focus:border-[var(--ct-info-500)]/50"
                        />
                      </div>
                    </div>
                  </div>

                  {!isBatch && (
                    <div className="bg-[var(--ct-surface-1)] p-3.5 rounded-xl border border-[var(--ct-border-1)] hover:border-[var(--ct-border-2)] transition-colors space-y-2">
                      <h4 className="text-sm font-medium text-[var(--ct-text-strong)] leading-tight">{translate('app_args_title')}</h4>
                      <p className="text-[11px] text-[var(--ct-text-4)] leading-snug">{translate('app_args_desc')}</p>
                      <input
                        type="text"
                        aria-label={translate('app_args_title')}
                        value={formArgs}
                        onChange={(e) => setFormArgs(e.target.value)}
                        placeholder={translate('app_args_placeholder')}
                        onKeyDown={onEnterSubmit}
                        className="w-full bg-[var(--ct-surface-2)] border border-[var(--ct-border-2)] rounded-lg px-3 py-2 text-sm text-[var(--ct-text)] font-mono focus:outline-none focus:border-[var(--ct-info-500)]/50"
                      />
                    </div>
                  )}

                  {!isBatch && (
                    <div className="bg-[var(--ct-surface-1)] p-3.5 rounded-xl border border-[var(--ct-border-1)] hover:border-[var(--ct-border-2)] transition-colors space-y-2">
                      <h4 className="text-sm font-medium text-[var(--ct-text-strong)] leading-tight">{translate('app_cwd_title')}</h4>
                      <p className="text-[11px] text-[var(--ct-text-4)] leading-snug">{translate('app_cwd_desc')}</p>
                      <div className="flex gap-2">
                        <input
                          type="text"
                          aria-label={translate('app_cwd_title')}
                          value={formCwd}
                          onChange={(e) => setFormCwd(e.target.value)}
                          placeholder={translate('app_cwd_placeholder')}
                          onKeyDown={onEnterSubmit}
                          className="flex-1 min-w-0 bg-[var(--ct-surface-2)] border border-[var(--ct-border-2)] rounded-lg px-3 py-2 text-sm text-[var(--ct-text)] font-mono focus:outline-none focus:border-[var(--ct-info-500)]/50"
                        />
                        {isElectron && (
                          <button
                            type="button"
                            onClick={async () => {
                              const selected = await window.electronAPI!.selectFolder();
                              if (selected) setFormCwd(selected);
                            }}
                            className="px-3 py-2 bg-[var(--ct-fill-1)] border border-[var(--ct-border-2)] rounded-lg text-[var(--ct-text-2)] hover:text-[var(--ct-text)] hover:border-[var(--ct-info-500)]/30 transition-all cursor-pointer shrink-0"
                            aria-label={translate('app_cwd_browse')}
                          >
                            <FolderOpen className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    </div>
                  )}

                  {!isBatch && (
                    <div className="bg-[var(--ct-surface-1)] p-3.5 rounded-xl border border-[var(--ct-border-1)] hover:border-[var(--ct-border-2)] transition-colors space-y-3">
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-start gap-2.5 min-w-0">
                          <div className="p-2 bg-[var(--ct-info-500)]/10 rounded-lg border border-[var(--ct-info-500)]/20 shrink-0">
                            <Keyboard className="w-4 h-4 text-[var(--ct-info-400)]" />
                          </div>
                          <div className="min-w-0">
                            <h4 className="text-sm font-medium text-[var(--ct-text-strong)] leading-tight mb-1 text-left">{translate('app_shortcut_title')}</h4>
                            <p className="text-[11px] text-[var(--ct-text-4)] text-left leading-snug">{translate('app_shortcut_desc')}</p>
                          </div>
                        </div>
                        {formHotkey && (
                          <button
                            type="button"
                            onClick={() => setFormHotkey('')}
                            className="text-xs text-[var(--ct-danger-400)] hover:text-[var(--ct-danger-300)] font-cyber transition-colors shrink-0 cursor-pointer"
                          >
                            {translate('app_shortcut_clear')}
                          </button>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() => setRecordingHotkey(true)}
                        onKeyDown={(e) => {
                          if (!recordingHotkey) return;
                          e.preventDefault();
                          e.stopPropagation();
                          if (e.key === 'Escape') {
                            setRecordingHotkey(false);
                            return;
                          }
                          const chord = chordFromKeyboardEvent(e);
                          if (!chord || !isRecordableChord(chord)) return;
                          setFormHotkey(chord);
                          setRecordingHotkey(false);
                        }}
                        onBlur={() => setRecordingHotkey(false)}
                        data-hotkey-recording={recordingHotkey ? 'true' : undefined}
                        className={`w-full text-center px-3 py-2.5 rounded-lg text-xs font-mono outline-none transition-all cursor-pointer ${
                          recordingHotkey
                            ? 'bg-[var(--ct-info-500)]/20 text-[var(--ct-info-300)] border border-[var(--ct-info-500)]/50 ct-glow shadow-[0_0_10px_rgba(6,182,212,0.2)]'
                            : 'bg-[var(--ct-surface-2)] text-[var(--ct-text-2)] hover:bg-[var(--ct-fill-1)] border border-[var(--ct-border-2)]'
                        }`}
                      >
                        {recordingHotkey ? translate('app_shortcut_recording') : (formHotkey || translate('app_shortcut_none'))}
                      </button>
                    </div>
                  )}
                </div>
              </div>
            </motion.div>

            <div className="w-[420px] max-w-[100vw] h-full bg-[var(--ct-bg-app-glass)] backdrop-blur-2xl border-l border-[var(--neon-glow-border)] flex flex-col overflow-hidden">
              <div className="px-5 py-4 border-b border-[var(--neon-glow-border)] flex items-center justify-between shrink-0 gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <button
                    type="button"
                    onClick={() => setAdvancedOpen(prev => !prev)}
                    aria-label={advancedOpen ? translate('app_advanced_hide') : translate('app_advanced_show')}
                    aria-expanded={advancedOpen}
                    onMouseEnter={(e) => showTooltip(e, advancedOpen ? translate('app_advanced_hide') : translate('app_advanced_show'))}
                    onMouseLeave={hideTooltip}
                    className={`p-1.5 rounded-lg border transition-all shrink-0 focus:outline-none cursor-pointer ${
                      advancedOpen
                        ? 'border-[var(--ct-info-500)]/40 text-[var(--ct-info-400)] bg-[var(--ct-info-500)]/10'
                        : 'border-[var(--ct-border-2)] text-[var(--ct-text-3)] hover:text-[var(--ct-info-400)] hover:border-[var(--ct-info-500)]/30 hover:bg-[var(--ct-info-500)]/10'
                    }`}
                  >
                    {advancedOpen ? <SlidersHorizontal className="w-4 h-4" /> : <ChevronLeft className="w-4 h-4" />}
                  </button>
                  <h2 className="text-sm font-cyber font-bold text-[var(--ct-text)] tracking-widest truncate">{title}</h2>
                </div>
                <button
                  type="button"
                  onClick={close}
                  aria-label={translate('close_btn')}
                  className="p-1.5 rounded-lg text-[var(--ct-text-3)] hover:text-[var(--ct-text)] hover:bg-[var(--ct-fill-2)] transition-colors focus:outline-none shrink-0 cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <form
                className="flex flex-col flex-1 min-h-0"
                onSubmit={(e) => {
                  e.preventDefault();
                  submitForm();
                }}
              >
              <div className="p-5 overflow-y-auto custom-scrollbar flex-1 space-y-5">
                {isBatch && (
                  <div className="space-y-2">
                    <p className="text-[12px] text-[var(--ct-text-3)] leading-relaxed">{translate('app_batch_desc')}</p>
                    <div className="max-h-40 overflow-y-auto custom-scrollbar rounded-xl border border-[var(--ct-border-2)] bg-[var(--ct-surface-2)] divide-y divide-white/5">
                      {batchItems.map((item, index) => (
                        <div key={`${item.path}-${index}`} className="flex items-center gap-2.5 px-3 py-2">
                          <span className="w-7 h-7 rounded-lg bg-[var(--ct-bg-elevated)] border border-[var(--ct-border-2)] flex items-center justify-center overflow-hidden shrink-0">
                            {item.iconPath ? (
                              <img src={shortcutIconSrc(item.iconPath)} alt="" className="w-4 h-4 object-contain" />
                            ) : (
                              <ShortcutGlyph className="w-4 h-4 text-[var(--neon-glow-color)]" />
                            )}
                          </span>
                          <span className="text-[12px] text-[var(--ct-text-strong)] truncate">{item.name}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {!isBatch && (
                  <div className="space-y-4">
                    <div>
                      <label htmlFor="shortcut-form-name" className="text-xs font-bold text-[var(--ct-text-3)] tracking-wider mb-2 block">{translate('app_field_name')}</label>
                      <input
                        id="shortcut-form-name"
                        type="text"
                        value={formName}
                        onChange={(e) => setFormName(e.target.value)}
                        placeholder={translate('app_name_placeholder')}
                        autoFocus={!isEdit}
                        className="w-full bg-[var(--ct-surface-2)] border border-[var(--ct-border-2)] rounded-lg px-4 py-2 text-sm text-[var(--ct-text)] outline-none focus:outline-none focus:border-[var(--ct-info-500)]/50 transition-colors"
                      />
                    </div>

                    <div>
                      <label htmlFor="shortcut-form-path" className="text-xs font-bold text-[var(--ct-text-3)] tracking-wider mb-2 block">{translate('app_field_path')}</label>
                      <div className="flex gap-2">
                        <input
                          id="shortcut-form-path"
                          type="text"
                          value={formPath}
                          onChange={(e) => setFormPath(e.target.value)}
                          placeholder={translate('app_path_placeholder')}
                          className="flex-1 bg-[var(--ct-surface-2)] border border-[var(--ct-border-2)] rounded-lg px-4 py-2 text-sm text-[var(--ct-text)] outline-none focus:outline-none focus:border-[var(--ct-info-500)]/50 transition-colors font-mono"
                        />
                        {isElectron && (
                          <button
                            type="button"
                            onClick={async (e) => {
                              const btn = e.currentTarget;
                              await handleBrowseFile();
                              afterBrowse(btn);
                            }}
                            onMouseEnter={(e) => showTooltip(e, translate('app_browse'))}
                            onMouseLeave={hideTooltip}
                            className="flex items-center justify-center bg-[var(--ct-fill-2)] hover:bg-[var(--ct-fill-4)] text-[var(--ct-text)] px-4 py-2 rounded-lg text-sm font-medium cursor-pointer transition-colors border border-[var(--ct-border-1)] shrink-0 outline-none focus:outline-none focus-visible:ring-1 focus-visible:ring-[var(--ct-info-500)]/40"
                          >
                            <Upload className="w-4 h-4 mr-2" />
                            {translate('app_browse')}
                          </button>
                        )}
                      </div>
                    </div>

                    <div>
                      <label className="text-xs font-bold text-[var(--ct-text-3)] tracking-wider mb-2 block">{translate('app_field_icon')}</label>
                      <div className="flex gap-3 items-center">
                        <div className="w-11 h-11 bg-[var(--ct-surface-3)] border border-[var(--ct-border-2)] rounded-xl flex items-center justify-center shrink-0 overflow-hidden">
                          {formIconPath ? (
                            <img src={shortcutIconSrc(formIconPath)} alt="" className="w-8 h-8 object-contain" draggable={false} />
                          ) : (
                            <ShortcutGlyph className="w-6 h-6 text-[var(--neon-glow-color)]" />
                          )}
                        </div>
                        <div className="flex-1 flex gap-2 min-w-0">
                          <div className="flex-1 min-w-0 bg-[var(--ct-fill-1)] border border-[var(--ct-border-2)] rounded-lg px-4 py-2 text-sm text-[var(--ct-text-2)] truncate select-none pointer-events-none">
                            {!formIconPath
                              ? '\u00a0'
                              : formIconPath.startsWith('data:') || formIconPath.startsWith('local-resource:')
                                ? translate('app_icon_extracted')
                                : formIconPath}
                          </div>
                          {isElectron && (
                            <button
                              type="button"
                              onClick={async (e) => {
                                const btn = e.currentTarget;
                                await handleBrowseIcon();
                                afterBrowse(btn);
                              }}
                                onMouseEnter={(e) => showTooltip(e, translate('app_browse'))}
                              onMouseLeave={hideTooltip}
                              aria-label={translate('app_browse')}
                              className="flex items-center justify-center bg-[var(--ct-fill-2)] hover:bg-[var(--ct-fill-4)] text-[var(--ct-text)] px-3 py-2 rounded-lg text-sm font-medium cursor-pointer transition-colors border border-[var(--ct-border-1)] shrink-0 outline-none focus:outline-none focus-visible:ring-1 focus-visible:ring-[var(--ct-info-500)]/40"
                            >
                              <Upload className="w-4 h-4" />
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  </div>
                )}

                <div>
                  <label className="text-xs font-bold text-[var(--ct-text-3)] tracking-wider mb-2 block">{translate('app_field_folder')}</label>
                  <FolderPicker
                    categories={categories}
                    value={formCategory}
                    onChange={setFormCategory}
                  />
                </div>
              </div>

              <div className="px-5 py-4 border-t border-[var(--neon-glow-border)] flex items-center justify-between gap-3 bg-[var(--ct-surface-1)]">
                {isEdit ? (
                  <button
                    type="button"
                    onClick={() => { const item = shortcutModal.item; if (item) handleDeleteShortcut(item.id); }}
                    className="px-3 py-2.5 rounded-xl text-sm font-medium text-[var(--ct-danger-400)] hover:text-[var(--ct-danger-300)] hover:bg-[var(--ct-danger-500)]/10 border border-[var(--ct-danger-500)]/20 transition-colors cursor-pointer inline-flex items-center gap-1.5 outline-none focus:outline-none"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    {translate('app_delete')}
                  </button>
                ) : <div />}
                <div className="flex gap-3 ml-auto">
                  <button
                    type="button"
                    onClick={close}
                    className="px-4 py-2.5 rounded-xl text-sm font-medium text-[var(--ct-text-2)] hover:text-[var(--ct-text)] hover:bg-[var(--ct-fill-2)] border border-[var(--ct-border-2)] transition-colors cursor-pointer outline-none focus:outline-none"
                  >
                    {translate('app_cancel')}
                  </button>
                  <button
                    type="submit"
                    disabled={!canSave}
                    className="px-4 py-2.5 bg-[var(--ct-info-500)]/20 hover:bg-[var(--ct-info-500)]/30 disabled:opacity-40 disabled:cursor-not-allowed text-[var(--ct-info-300)] border border-[var(--ct-info-500)]/40 rounded-xl font-cyber font-bold text-sm ct-glow shadow-[0_0_15px_rgba(34,211,238,0.2)] transition-all inline-flex items-center gap-1.5 cursor-pointer outline-none focus:outline-none focus-visible:ring-1 focus-visible:ring-[var(--ct-info-400)]/50"
                  >
                    <span>{submitLabel}</span>
                    <CornerDownLeft className="w-3.5 h-3.5 opacity-70" />
                  </button>
                </div>
              </div>
              </form>
            </div>
          </motion.div>
        </>
      )}
    </AnimatePresence>
  );
}
