import { describe, expect, it } from 'vitest';
import {
  driveInfoFromStatfs,
  getSystemInfo,
  parseCimGpuJson,
  parseLogicalDrives,
  parseNvidiaSmiLine,
  parseNvidiaSmiOutput,
  parseTasklistCsv,
} from '../electron/systemTelemetry';

describe('parseNvidiaSmiLine', () => {
  it('reads name and MiB, converting to GB rounded to one decimal', () => {
    expect(parseNvidiaSmiLine('NVIDIA GeForce RTX 4090, 24576')).toEqual({
      total: 24,
      name: 'NVIDIA GeForce RTX 4090',
    });
  });

  it('keeps commas that belong to the name', () => {
    expect(parseNvidiaSmiLine('EVGA, NVIDIA RTX 3080, 10240')).toEqual({
      total: 10,
      name: 'EVGA, NVIDIA RTX 3080',
    });
  });

  it('rejects garbage, zero and empty memory values', () => {
    expect(parseNvidiaSmiLine('junk')).toBeNull();
    expect(parseNvidiaSmiLine('Some GPU, 0')).toBeNull();
    expect(parseNvidiaSmiLine('Some GPU, ')).toBeNull();
  });

  it('picks the first non-empty line of the whole output', () => {
    expect(parseNvidiaSmiOutput('\r\n\r\nNVIDIA RTX 3060, 12288\r\n')).toEqual({
      total: 12,
      name: 'NVIDIA RTX 3060',
    });
    expect(parseNvidiaSmiOutput('')).toBeNull();
  });
});

describe('parseCimGpuJson', () => {
  it('reads AdapterRAM in GB and trims the name', () => {
    expect(parseCimGpuJson('{"AdapterRAM": 8, "Name": "  AMD Radeon  "}') ).toEqual({
      total: 8,
      name: 'AMD Radeon',
    });
  });

  it('rejects broken JSON and non-positive memory', () => {
    expect(parseCimGpuJson('not json')).toBeNull();
    expect(parseCimGpuJson('{"AdapterRAM": 0}')).toBeNull();
    expect(parseCimGpuJson('{"Name": "x"}')).toBeNull();
  });

  it('falls back to a generic name', () => {
    expect(parseCimGpuJson('{"AdapterRAM": 4}')).toEqual({ total: 4, name: 'GPU' });
  });
});

describe('parseLogicalDrives', () => {
  it('keeps drive letters and drops anything else', () => {
    expect(parseLogicalDrives('C:\r\nD:\r\njunk\r\n\r\nE:')).toEqual(['C:', 'D:', 'E:']);
    expect(parseLogicalDrives('')).toEqual([]);
  });
});

describe('driveInfoFromStatfs', () => {
  it('converts bytes to rounded GB and computes the used percent', () => {
    const info = driveInfoFromStatfs('C:', { blocks: 250000, bsize: 1000000, bavail: 100000 });
    expect(info).toEqual({
      drive: 'C:',
      total: 232.8,
      free: 93.1,
      used: 139.7,
      percent: 60,
    });
  });

  it('returns null for a zero-size filesystem', () => {
    expect(driveInfoFromStatfs('C:', { blocks: 0, bsize: 4096, bavail: 0 })).toBeNull();
  });
});

describe('parseTasklistCsv', () => {
  const sample = [
    '"chrome.exe","1234","Console","1","123,456 K"',
    '"system.exe","4","Services","0","1,024 K"',
    '',
    'no quotes here',
  ].join('\r\n');

  it('parses pid, name and memory in bytes, skipping malformed rows', () => {
    expect(parseTasklistCsv(sample)).toEqual([
      { pid: 1234, name: 'chrome.exe', path: '', memory: 123456 * 1024 },
      { pid: 4, name: 'system.exe', path: '', memory: 1024 * 1024 },
    ]);
  });

  it('returns an empty list for empty output', () => {
    expect(parseTasklistCsv('')).toEqual([]);
  });
});

describe('getSystemInfo', () => {
  it('reports real host numbers in the expected shape', () => {
    const info = getSystemInfo();
    expect(info.memory.total).toBeGreaterThan(0);
    expect(info.memory.percent).toBeGreaterThanOrEqual(0);
    expect(info.memory.percent).toBeLessThanOrEqual(100);
    expect(info.cpu.cores).toBeGreaterThan(0);
    expect(typeof info.cpu.model).toBe('string');
    expect(info.vram === null || typeof info.vram.total === 'number').toBe(true);
    expect(info.uptime).toBeGreaterThan(0);
  });
});