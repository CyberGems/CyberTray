import { describe, expect, it } from 'vitest';
import { formatDiagnosticInfo, platformLabel } from './diagnostics';

describe('diagnostic info formatter', () => {
  const versions = {
    app: '1.12.0',
    electron: '42.0.0',
    chrome: '136.0.0',
    node: '22.0.0',
    platform: 'win32',
    arch: 'x64',
    osRelease: '10.0.19045',
    portable: false,
  };

  it('formats the shared diagnostic block', () => {
    expect(formatDiagnosticInfo(versions, { locale: 'en', configPath: 'C:\\data\\config.json' })).toBe([
      'CyberTray 1.12.0',
      'Electron: 42.0.0',
      'Chrome: 136.0.0',
      'Node: 22.0.0',
      'OS: Windows 10.0.19045 (x64)',
      'Portable: No',
      'Locale: en',
      'Config: C:\\data\\config.json',
    ].join('\n'));
  });

  it('marks portable builds and omits missing optional lines', () => {
    const text = formatDiagnosticInfo({ ...versions, portable: true });
    expect(text).toContain('Portable: Yes');
    expect(text).not.toContain('Locale:');
    expect(text).not.toContain('Config:');
  });

  it('maps known platforms and keeps unknown ones readable', () => {
    expect(platformLabel('darwin')).toBe('macOS');
    expect(platformLabel('linux')).toBe('Linux');
    expect(platformLabel('freebsd')).toBe('freebsd');
  });
});
