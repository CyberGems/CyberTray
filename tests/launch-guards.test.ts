import { describe, expect, it } from 'vitest';
import {
  cmdFallbackArgs,
  cmdFallbackScript,
  sanitizePid,
  windowsTerminalArgs,
} from '../electron/launchGuards';

describe('sanitizePid', () => {
  it('accepts positive integers', () => {
    expect(sanitizePid(1234)).toBe(1234);
    expect(sanitizePid(1)).toBe(1);
  });

  it('rejects shell metacharacter payloads', () => {
    // These were the injection shapes: `taskkill /F /PID ${pid}` through a
    // shell would have run the extra commands.
    expect(sanitizePid('1 & calc')).toBeNull();
    expect(sanitizePid('1; calc')).toBeNull();
    expect(sanitizePid('1 | calc')).toBeNull();
    expect(sanitizePid('1 && calc')).toBeNull();
    expect(sanitizePid('$(calc)')).toBeNull();
    expect(sanitizePid('`calc`')).toBeNull();
  });

  it('rejects non-integers, out-of-range and non-values', () => {
    expect(sanitizePid(1.5)).toBeNull();
    expect(sanitizePid(NaN)).toBeNull();
    expect(sanitizePid(Infinity)).toBeNull();
    expect(sanitizePid(0)).toBeNull();
    expect(sanitizePid(-1)).toBeNull();
    expect(sanitizePid(0x80000000)).toBeNull();
    expect(sanitizePid(null)).toBeNull();
    expect(sanitizePid(undefined)).toBeNull();
    expect(sanitizePid({})).toBeNull();
    expect(sanitizePid([])).toBeNull();
  });

  it('still accepts plain numeric strings, converted to a safe integer', () => {
    expect(sanitizePid('4242')).toBe(4242);
  });
});

describe('windowsTerminalArgs', () => {
  it('passes the folder as one argv entry', () => {
    const folder = 'C:\\Users\\carlos\\My Apps & stuff';
    const args = windowsTerminalArgs(folder);
    expect(args).toEqual(['-d', folder]);
    // The metacharacters must stay inside a single element: execFile hands
    // each entry to CreateProcess without a shell, so nothing can split.
    expect(args.filter(a => a.includes('&'))).toHaveLength(1);
  });
});

describe('cmdFallbackScript / cmdFallbackArgs', () => {
  it('doubles single quotes, the only escaping PowerShell literals need', () => {
    const script = cmdFallbackScript("C:\\paths\\with'quote");
    expect(script).toBe(`Start-Process -FilePath 'cmd.exe' -WorkingDirectory 'C:\\paths\\with''quote'`);
  });

  it('keeps cmd metacharacters inside the quoted PowerShell literal', () => {
    const folder = 'C:\\evil & calc " %PATH%';
    const script = cmdFallbackScript(folder);
    expect(script).toContain(`'${folder.replace(/'/g, "''")}'`);
    // No shell will ever see the raw folder: the script travels base64.
  });

  it('encodes the script as UTF-16LE base64 without loss', () => {
    const folder = 'C:\\App & Data';
    const args = cmdFallbackArgs(folder);
    expect(args.slice(0, 3)).toEqual(['-NoProfile', '-NonInteractive', '-EncodedCommand']);
    const encoded = args[3];
    expect(encoded).toMatch(/^[A-Za-z0-9+/=]+$/);
    const decoded = Buffer.from(encoded, 'base64').toString('utf16le');
    expect(decoded).toBe(cmdFallbackScript(folder));
  });
});