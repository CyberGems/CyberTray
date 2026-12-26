/**
 * Diagnostic block copied by the About modal, the More Help flyout and the tray
 * menu. Pure formatting so every surface produces the same text.
 */
export interface DiagnosticVersions {
  app: string;
  electron: string;
  chrome: string;
  node: string;
  platform: string;
  arch: string;
  osRelease: string;
  portable?: boolean;
}

export function platformLabel(platform: string): string {
  if (platform === 'win32') return 'Windows';
  if (platform === 'darwin') return 'macOS';
  if (platform === 'linux') return 'Linux';
  return platform;
}

export function formatDiagnosticInfo(
  versions: DiagnosticVersions,
  options: { locale?: string; configPath?: string } = {},
): string {
  const lines = [
    `CyberTray ${versions.app}`,
    `Electron: ${versions.electron}`,
    `Chrome: ${versions.chrome}`,
    `Node: ${versions.node}`,
    `OS: ${platformLabel(versions.platform)} ${versions.osRelease} (${versions.arch})`,
    `Portable: ${versions.portable ? 'Yes' : 'No'}`,
  ];
  if (options.locale) lines.push(`Locale: ${options.locale}`);
  if (options.configPath) lines.push(`Config: ${options.configPath}`);
  return lines.join('\n');
}
