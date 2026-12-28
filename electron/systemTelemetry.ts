/**
 * System telemetry for the shelf: RAM/CPU/VRAM, disk space and the running
 * process list.
 *
 * The parsing and arithmetic live here as pure functions so they are
 * unit-testable without spawning child processes (tests/system-telemetry.test.ts);
 * the fetchers keep the caches main.ts used to hold inline. Nothing in this
 * module imports `electron`.
 */
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import fs from 'node:fs';
import os from 'node:os';

const execFileAsync = promisify(execFile);

export interface GpuInfo {
  /** Total VRAM in GB. */
  total: number;
  name: string;
}

export interface DriveInfo {
  drive: string;
  total: number;
  free: number;
  used: number;
  percent: number;
}

export interface ProcessInfo {
  pid: number;
  name: string;
  path: string;
  memory: number;
}

export interface SystemInfo {
  memory: { total: number; used: number; percent: number };
  cpu: { model: string; cores: number };
  vram: GpuInfo | null;
  uptime: number;
}

/**
 * First non-empty line of `nvidia-smi --query-gpu=name,memory.total
 * --format=csv,noheader,nounits`: the trailing field is MiB, anything before
 * it is the name (names may contain commas, hence the join).
 */
export function parseNvidiaSmiLine(line: string): GpuInfo | null {
  // Split on the raw line: trimming each part before rejoining would eat the
  // spaces that follow commas inside GPU names.
  const parts = line.split(',');
  const totalMb = parseFloat((parts[parts.length - 1] || '').trim());
  const name = parts.slice(0, -1).join(',').trim();
  if (!Number.isFinite(totalMb) || totalMb <= 0) return null;
  return { total: Math.round((totalMb / 1024) * 10) / 10, name: name || 'GPU' };
}

export function parseNvidiaSmiOutput(stdout: string): GpuInfo | null {
  const line = String(stdout || '').split(/\r?\n/).map((l) => l.trim()).find(Boolean);
  if (!line) return null;
  return parseNvidiaSmiLine(line);
}

/**
 * CIM `Win32_VideoController` JSON. AdapterRAM is a 32-bit integer capped at
 * 4 GB on modern GPUs, which is exactly why nvidia-smi is tried first.
 */
export function parseCimGpuJson(raw: string): GpuInfo | null {
  try {
    const data = JSON.parse(raw) as { AdapterRAM?: unknown; Name?: unknown };
    if (!data || typeof data.AdapterRAM !== 'number' || !Number.isFinite(data.AdapterRAM) || data.AdapterRAM <= 0) {
      return null;
    }
    return { total: data.AdapterRAM, name: typeof data.Name === 'string' && data.Name.trim() ? data.Name.trim() : 'GPU' };
  } catch {
    return null;
  }
}

/** `Win32_LogicalDisk` DeviceID lines: keep drive letters, drop anything else. */
export function parseLogicalDrives(stdout: string): string[] {
  return String(stdout || '')
    .split(/\r?\n/)
    .map((s) => s.trim())
    .filter((s) => /^[A-Z]:$/.test(s));
}

/** statfs result to the rounded GB shape the renderer expects. */
export function driveInfoFromStatfs(
  drive: string,
  stats: { blocks: number; bsize: number; bavail: number },
): DriveInfo | null {
  const totalBytes = stats.blocks * stats.bsize;
  const freeBytes = stats.bavail * stats.bsize;
  if (!totalBytes) return null;
  const usedBytes = totalBytes - freeBytes;
  const toGb = (bytes: number) => Math.round((bytes / (1024 * 1024 * 1024)) * 10) / 10;
  return {
    drive,
    total: toGb(totalBytes),
    free: toGb(freeBytes),
    used: toGb(usedBytes),
    percent: Math.round((usedBytes / totalBytes) * 100),
  };
}

/**
 * `tasklist.exe /FO CSV /NH`: quoted fields, memory usage in KB with thousands
 * separators and a "K" suffix. Rows without at least five quoted fields are
 * skipped instead of crashing the whole list.
 */
export function parseTasklistCsv(stdout: string): ProcessInfo[] {
  const processes: ProcessInfo[] = [];
  for (const line of String(stdout || '').split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    const matches = trimmed.match(/"([^"]*)"/g);
    if (!matches || matches.length < 5) continue;
    const name = matches[0].replace(/"/g, '');
    const pidStr = matches[1].replace(/"/g, '');
    const memStr = matches[4].replace(/"/g, '');

    const pid = parseInt(pidStr, 10);
    const cleanedMem = memStr.replace(/[^\d]/g, '');
    const memoryKb = parseInt(cleanedMem, 10);
    const memory = Number.isNaN(memoryKb) ? 0 : memoryKb * 1024;

    if (!Number.isNaN(pid) && name) {
      processes.push({ pid, name, path: '', memory });
    }
  }
  return processes;
}

// ── Caches and fetchers ──

let vramCache: { data: GpuInfo | null; ts: number } | null = null;
let isFetchingVram = false;
let vramFailureAt = 0;
const VRAM_FAILURE_RETRY_MS = 60_000;

/**
 * VRAM de la GPU.
 *
 * `Win32_VideoController.AdapterRAM` es un entero de 32 bits: en cualquier GPU
 * con más de 4 GB devuelve 4 GB. Por eso se pregunta primero a nvidia-smi
 * (fuente exacta) y solo se recurre a CIM cuando no hay GPU NVIDIA.
 */
export function fetchVramInfoInBackground() {
  if (isFetchingVram) return;
  isFetchingVram = true;

  const storeFallback = () => {
    isFetchingVram = false;
    // Do not cache the failure forever: retry after a short cool-down. A stuck
    // null cache here kept vram unknown until app restart.
    if (!vramCache) vramFailureAt = Date.now();
  };

  // 1) nvidia-smi: valor real de VRAM.
  execFile('nvidia-smi', ['--query-gpu=name,memory.total', '--format=csv,noheader,nounits'], {
    timeout: 5000,
    encoding: 'utf-8',
  }, (err, stdout) => {
    if (!err && stdout) {
      const gpu = parseNvidiaSmiOutput(stdout);
      if (gpu) {
        vramCache = { data: gpu, ts: Date.now() };
        vramFailureAt = 0;
        isFetchingVram = false;
        return;
      }
    }

    // 2) Fallback CIM (valor limitado a 4 GB en GPU modernas).
    const psCommand = `Get-CimInstance Win32_VideoController | Where-Object { $_.AdapterRAM -gt 0 } | Select-Object -First 1 Name,@{N='AdapterRAM';E={[math]::Round($_.AdapterRAM / 1GB, 2)}} | ConvertTo-Json`;
    const encoded = Buffer.from(psCommand, 'utf16le').toString('base64');
    execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-EncodedCommand', encoded], {
      encoding: 'utf-8',
      timeout: 8000,
      windowsHide: true,
    }, (psErr, psOut) => {
      if (!psErr && psOut) {
        const gpu = parseCimGpuJson(psOut);
        if (gpu) {
          vramCache = { data: gpu, ts: Date.now() };
          vramFailureAt = 0;
        }
      }
      storeFallback();
    });
  });
}

/** Kicks the background fetch once and returns whatever is cached (null on first call). */
export function ensureVramInfo(): GpuInfo | null {
  if (!vramCache && Date.now() - vramFailureAt >= VRAM_FAILURE_RETRY_MS) {
    fetchVramInfoInBackground();
  }
  return vramCache ? vramCache.data : null;
}

export function getSystemInfo(): SystemInfo {
  const totalMem = os.totalmem();
  const freeMem = os.freemem();
  const usedMem = totalMem - freeMem;
  const memPercent = (usedMem / totalMem) * 100;

  const cpus = os.cpus();
  const cpuModel = cpus.length > 0 ? cpus[0].model : 'Unknown';

  return {
    memory: {
      total: totalMem / (1024 * 1024 * 1024),
      used: usedMem / (1024 * 1024 * 1024),
      percent: memPercent,
    },
    cpu: { model: cpuModel, cores: cpus.length },
    vram: ensureVramInfo(),
    uptime: os.uptime(),
  };
}

let diskCache: { data: DriveInfo[]; ts: number } | null = null;
let driveListCache: { drives: string[]; ts: number } | null = null;

// Lista de unidades locales. wmic está obsoleto y ausente en Windows 11 24H2+,
// así que se usa CIM, que sigue disponible.
export async function listLocalDrives(): Promise<string[]> {
  if (driveListCache && (Date.now() - driveListCache.ts) < 300000) {
    return driveListCache.drives;
  }
  try {
    const psCommand = `Get-CimInstance Win32_LogicalDisk -Filter "DriveType=3" | Select-Object -ExpandProperty DeviceID`;
    const encoded = Buffer.from(psCommand, 'utf16le').toString('base64');
    const { stdout } = await execFileAsync('powershell', ['-NoProfile', '-NonInteractive', '-EncodedCommand', encoded], {
      windowsHide: true,
      timeout: 8000,
      encoding: 'utf-8',
    });
    const drives = parseLogicalDrives(String(stdout || ''));
    driveListCache = { drives, ts: Date.now() };
    return drives;
  } catch {
    return driveListCache?.drives || [];
  }
}

// Espacio real de la unidad vía statfs: sin procesos hijos y sin datos inventados.
export async function readDriveSpace(drive: string): Promise<DriveInfo | null> {
  try {
    const stats = await fs.promises.statfs(drive);
    return driveInfoFromStatfs(drive, { blocks: stats.blocks, bsize: stats.bsize, bavail: stats.bavail });
  } catch {
    return null;
  }
}

export async function getDiskInfo(): Promise<DriveInfo[]> {
  if (diskCache && (Date.now() - diskCache.ts) < 60000) {
    return diskCache.data;
  }
  const drives = await listLocalDrives();
  const disks = (await Promise.all(drives.map(readDriveSpace))).filter(Boolean) as DriveInfo[];
  diskCache = { data: disks, ts: Date.now() };
  return disks;
}

let processesCache: { data: ProcessInfo[]; ts: number } | null = null;

export function invalidateProcessCache(): void {
  processesCache = null;
}

export function getRunningProcesses(): Promise<ProcessInfo[]> {
  if (processesCache && (Date.now() - processesCache.ts) < 3000) {
    return Promise.resolve(processesCache.data);
  }
  return new Promise((resolve) => {
    execFile('tasklist.exe', ['/FO', 'CSV', '/NH'], { timeout: 5000, encoding: 'utf-8', maxBuffer: 10 * 1024 * 1024 }, (err, stdout) => {
      if (err || !stdout) {
        resolve(processesCache?.data || []);
        return;
      }
      const processes = parseTasklistCsv(stdout);
      processesCache = { data: processes, ts: Date.now() };
      resolve(processes);
    });
  });
}