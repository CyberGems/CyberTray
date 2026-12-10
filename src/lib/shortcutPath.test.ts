import { describe, expect, it } from 'vitest';
import { isUrlPath, protocolScheme } from './shortcutPath';

describe('protocolScheme', () => {
  it('extracts the scheme of a protocol destination', () => {
    expect(protocolScheme('steam://rungameid/123')).toBe('steam');
    expect(protocolScheme('https://example.com')).toBe('https');
    expect(protocolScheme('mailto:a@b.com')).toBe('mailto');
    expect(protocolScheme('  ms-store://apps/x  ')).toBe('ms-store');
  });

  it('returns an empty string for file paths', () => {
    expect(protocolScheme('C:\\Apps\\app.exe')).toBe('');
    expect(protocolScheme('C:')).toBe('');
    expect(protocolScheme('/tmp/app')).toBe('');
    expect(protocolScheme('app.exe')).toBe('');
    expect(protocolScheme('')).toBe('');
  });
});

describe('isUrlPath', () => {
  it('only treats http(s) destinations as web URLs', () => {
    expect(isUrlPath('https://example.com')).toBe(true);
    expect(isUrlPath('http://example.com')).toBe(true);
    expect(isUrlPath('steam://rungameid/123')).toBe(false);
    expect(isUrlPath('C:\\Apps\\app.exe')).toBe(false);
    expect(isUrlPath('')).toBe(false);
    expect(isUrlPath(null)).toBe(false);
    expect(isUrlPath(undefined)).toBe(false);
  });
});