/**
 * Shapes of the telemetry the main process reports over IPC, mirrored from
 * `electron.d.ts` so renderer state and props stay honest.
 */

export interface SystemInfo {
  memory: { total: number; used: number; percent: number };
  cpu: { model: string; cores: number };
  vram: { total: number; name: string } | null;
  uptime: number;
}

export interface DiskInfo {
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

export interface MonitorInfo {
  id: string;
  label: string;
  isPrimary: boolean;
  bounds: { x: number; y: number; width: number; height: number };
  size: { width: number; height: number };
}