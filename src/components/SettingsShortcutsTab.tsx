/**
 * Settings tab: shortcuts. Import and synchronization, backup export and
 * import, the factory reset and the watcher master switch. Pure
 * presentation: every action flows through the handlers the panel passes.
 */
import { AlertTriangle, Download, FileJson, FolderOpen, Power, RotateCcw, Terminal, Trash2, Upload } from 'lucide-react';
import { translate } from '../locales';
import { ActionRow, SectionHead, ToggleCard } from './SettingsPrimitives';
import { useSettingsSearchGroupHidden } from './SettingsSearchContext';
import { getDefaultCategories, isElectron, type CyberFolder, type LibraryShortcut } from '../lib/appUtils';
import type { CyberTrayConfig } from '../lib/configDefaults';

interface SettingsShortcutsTabProps {
  config: CyberTrayConfig;
  handleUpdateConfigSetting: (keyOrUpdates: string | Record<string, unknown>, value?: unknown) => void | Promise<void>;
  handleImportBackup: () => void | Promise<void>;
  handleExportBackup: () => void | Promise<void>;
  onOpenImportSync: () => void;
  onFactoryReset: () => void;
  showAlert: (title: string, message: string, onConfirm?: () => void, danger?: boolean) => void;
  showConfirm: (title: string, message: string, onConfirm: () => void, danger?: boolean) => void;
  shortcuts: LibraryShortcut[];
  saveDataToConfig: (nextShortcuts: LibraryShortcut[], nextCategories: CyberFolder[]) => Promise<void> | void;
}

export default function SettingsShortcutsTab({
  config,
  handleUpdateConfigSetting,
  handleImportBackup,
  handleExportBackup,
  onOpenImportSync,
  onFactoryReset,
  showAlert,
  showConfirm,
  shortcuts,
  saveDataToConfig,
}: SettingsShortcutsTabProps) {
  const importHidden = useSettingsSearchGroupHidden(['shortcuts.importOpen', 'shortcuts.importAuto']);
  const backupHidden = useSettingsSearchGroupHidden(['shortcuts.export', 'shortcuts.import']);
  const storageHidden = useSettingsSearchGroupHidden(['shortcuts.dataFolder', 'shortcuts.diagnostics']);
  const dangerHidden = useSettingsSearchGroupHidden(['shortcuts.purge', 'shortcuts.reset']);

  return (

                  <div className="space-y-8 text-xs">
                    {!importHidden && (
                    <div className="space-y-3">
                      <SectionHead icon={Download} title={translate('import_section')} />
                      <ActionRow
                        icon={Download}
                        tone="cyan"
                        title={translate('import_open_title')}
                        desc={translate('import_open_desc')}
                        searchId="shortcuts.importOpen"
                      >
                        <button
                          onClick={onOpenImportSync}
                          className="flex items-center gap-2 px-3 py-1.5 bg-[var(--ct-info-500)]/10 hover:bg-[var(--ct-info-500)]/20 text-[var(--ct-info-300)] rounded-lg transition-colors text-sm font-medium border border-[var(--ct-info-500)]/30 shrink-0 cursor-pointer"
                        >
                          <Download className="w-4 h-4" />
                          {translate('import_open_btn')}
                        </button>
                      </ActionRow>
                      <ToggleCard
                        icon={Power}
                        tone="purple"
                        title={translate('import_auto_title')}
                        desc={translate('import_auto_desc')}
                        searchId="shortcuts.importAuto"
                        on={!!config.autoSyncOnStartup}
                        onClick={() => handleUpdateConfigSetting('autoSyncOnStartup', !config.autoSyncOnStartup)}
                      />
                    </div>
                    )}

                    {!backupHidden && (
                    <div className="space-y-3">
                      <SectionHead icon={FileJson} title={translate('backup_section_backup')} />
                      <div className="flex flex-col gap-2">
                        <ActionRow
                          icon={FileJson}
                          tone="emerald"
                          title={translate('sys_export_title')}
                          desc={translate('sys_export_desc')}
                          searchId="shortcuts.export"
                        >
                          <button
                            onClick={handleExportBackup}
                            className="flex items-center gap-2 px-3 py-1.5 bg-[var(--ct-success-500)]/10 hover:bg-[var(--ct-success-500)]/20 text-[var(--ct-success-400)] rounded-lg transition-colors text-sm font-medium border border-[var(--ct-success-500)]/30 shrink-0 cursor-pointer"
                          >
                            <Download className="w-4 h-4" />
                            {translate('sys_export_btn')}
                          </button>
                        </ActionRow>
                        <ActionRow
                          icon={Upload}
                          tone="purple"
                          title={translate('sys_import_title')}
                          desc={translate('sys_import_desc')}
                          searchId="shortcuts.import"
                        >
                          <button
                            onClick={handleImportBackup}
                            className="flex items-center gap-2 px-3 py-1.5 bg-[var(--ct-violet-500)]/10 hover:bg-[var(--ct-violet-500)]/20 text-[var(--ct-violet-400)] rounded-lg transition-colors text-sm font-medium border border-[var(--ct-violet-500)]/30 shrink-0 cursor-pointer"
                          >
                            <Upload className="w-4 h-4" />
                            {translate('sys_import_btn')}
                          </button>
                        </ActionRow>
                      </div>
                    </div>
                    )}

                    {!storageHidden && (
                    <div className="space-y-3 pt-2">
                      <SectionHead icon={FolderOpen} title={translate('backup_section_storage')} />
                      <div className="flex flex-col gap-2">
                        <ActionRow
                          icon={FolderOpen}
                          tone="cyan"
                          title={translate('sys_data_dir_title')}
                          desc={translate('sys_data_dir_desc')}
                          searchId="shortcuts.dataFolder"
                        >
                          <button
                            onClick={() => isElectron && window.electronAPI!.openDataFolder()}
                            className="flex items-center gap-2 px-3 py-1.5 bg-[var(--ct-info-deep)] hover:bg-[var(--ct-info-deep-hover)] text-[var(--ct-info-200)] rounded-lg transition-colors text-sm font-medium border border-[var(--ct-info-border-700-strong)] shrink-0 cursor-pointer"
                          >
                            <FolderOpen className="w-4 h-4" />
                            {translate('sys_data_dir_btn')}
                          </button>
                        </ActionRow>
                        <ActionRow
                          icon={Terminal}
                          tone="slate"
                          title={translate('sys_diag_title')}
                          desc={translate('sys_diag_desc')}
                          searchId="shortcuts.diagnostics"
                        >
                          <button
                            onClick={() => isElectron && window.electronAPI!.openDevTools()}
                            className="flex items-center gap-2 px-3 py-1.5 bg-[var(--ct-bg-raised)] hover:bg-[var(--ct-bg-control)] text-[var(--ct-text-2)] rounded-lg transition-colors text-sm font-medium border border-[var(--ct-border-control)] shrink-0 cursor-pointer"
                          >
                            <Terminal className="w-4 h-4" />
                            {translate('sys_diag_btn')}
                          </button>
                        </ActionRow>
                      </div>
                    </div>
                    )}

                    {!dangerHidden && (
                    <div className="space-y-3 pt-2">
                      <SectionHead icon={AlertTriangle} title={translate('sys_danger_title')} danger />
                      <ActionRow
                        icon={Trash2}
                        tone="red"
                        title={translate('sys_purge_title')}
                        desc={translate('sys_danger_desc', { count: String(shortcuts?.length ?? 0) })}
                        searchId="shortcuts.purge"
                      >
                        <button
                          onClick={() => {
                            showConfirm(
                              translate('sys_purge_confirm_title'),
                              translate('sys_purge_confirm_desc'),
                              async () => {
                                // Se restauran las carpetas por defecto, con los nombres
                                // en el idioma activo, y se quitan todos los accesos.
                                await saveDataToConfig([], getDefaultCategories());
                                showAlert(
                                  translate('sys_purge_done_title'),
                                  translate('sys_purge_done_desc')
                                );
                              },
                              true
                            );
                          }}
                          className="flex items-center gap-2 px-3 py-1.5 bg-[var(--ct-danger-500)]/10 hover:bg-[var(--ct-danger-500)]/20 text-[var(--ct-danger-400)] rounded-lg transition-colors text-sm font-medium border border-[var(--ct-danger-500)]/30 shrink-0 cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                          {translate('sys_purge_btn')}
                        </button>
                      </ActionRow>
                      <ActionRow
                        icon={RotateCcw}
                        tone="red"
                        title={translate('reset_title')}
                        desc={translate('reset_desc')}
                        searchId="shortcuts.reset"
                      >
                        <button
                          onClick={onFactoryReset}
                          className="flex items-center gap-2 px-3 py-1.5 bg-[var(--ct-danger-500)]/10 hover:bg-[var(--ct-danger-500)]/20 text-[var(--ct-danger-400)] rounded-lg transition-colors text-sm font-medium border border-[var(--ct-danger-500)]/30 shrink-0 cursor-pointer"
                        >
                          <RotateCcw className="w-4 h-4" />
                          {translate('reset_btn')}
                        </button>
                      </ActionRow>
                    </div>
                    )}
                  </div>
                
  );
}
