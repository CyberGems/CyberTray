import { EventEmitter } from 'node:events';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { attachLaunchDiagnostics, formatLaunchDiagnostics, waitForMainWindow, writeFailureArtifacts } from '../scripts/e2e-diagnostics.mjs';

function fakeChildProcess() {
  const child = new EventEmitter() as EventEmitter & { stdout: EventEmitter; stderr: EventEmitter };
  child.stdout = new EventEmitter();
  child.stderr = new EventEmitter();
  return child;
}

describe('e2e launch diagnostics', () => {
  it('collects renderer errors, main stderr and the page snapshot', async () => {
    const child = fakeChildProcess();
    const app = { process: () => child };
    const page = Object.assign(new EventEmitter(), {
      evaluate: vi.fn(async () => ({
        url: 'file:///app/dist/index.html',
        readyState: 'complete',
        visibility: 'visible',
        title: 'CyberTray',
        searchPresent: false,
        addPresent: false,
        bodyPreview: 'blank',
      })),
    });

    attachLaunchDiagnostics(app, page);
    child.stderr.emit('data', Buffer.from('[MAIN] startup failed: config locked\n'));
    page.emit('console', { type: () => 'error', text: () => 'renderer exploded' });
    page.emit('pageerror', new Error('module failed'));

    const report = await formatLaunchDiagnostics(page, new Error('Timed out waiting for shelf'));

    expect(report).toContain('Timed out waiting for shelf');
    expect(report).toContain('[main:stderr] [MAIN] startup failed: config locked');
    expect(report).toContain('[renderer:error] renderer exploded');
    expect(report).toContain('[renderer:pageerror] Error: module failed');
    expect(report).toContain('"searchPresent":false');
    expect(report).toContain('"bodyPreview":"blank"');
  });

  it('keeps only the most recent events in the ring buffer', async () => {
    const app = { process: () => fakeChildProcess() };
    const page = Object.assign(new EventEmitter(), {
      evaluate: vi.fn(async () => ({
        url: 'about:blank', readyState: 'complete', visibility: 'visible',
        title: '', searchPresent: false, addPresent: false, bodyPreview: '',
      })),
    });
    attachLaunchDiagnostics(app, page);
    for (let i = 0; i < 100; i += 1) {
      page.emit('console', { type: () => 'error', text: () => `event-${i}` });
    }
    const report = await formatLaunchDiagnostics(page, new Error('timeout'));
    expect(report).not.toContain('event-0]');
    expect(report).toContain('event-99');
    expect(report).toContain('events (last 80)');
  });

  it('writes a diagnostics report and screenshot into the artifact directory', async () => {
    const directory = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'cybertray-e2e-')), 'test-results');
    const child = fakeChildProcess();
    const app = { process: () => child };
    const page = Object.assign(new EventEmitter(), {
      isClosed: () => false,
      evaluate: vi.fn(async () => ({
        url: 'file:///app/dist/index.html',
        readyState: 'complete',
        visibility: 'visible',
        title: 'CyberTray',
        searchPresent: false,
        addPresent: false,
        bodyPreview: 'blank',
      })),
      screenshot: vi.fn(async ({ path: target }: { path: string }) => {
        fs.writeFileSync(target, Buffer.from('png'));
      }),
    });
    attachLaunchDiagnostics(app, page);
    child.stderr.emit('data', 'main failed');

    const artifacts = await writeFailureArtifacts(page, 'desktop-failure', new Error('timeout'), { directory });

    expect(artifacts.reportPath.startsWith(directory)).toBe(true);
    expect(artifacts.screenshotPath?.startsWith(directory)).toBe(true);
    expect(fs.readFileSync(artifacts.reportPath!, 'utf8')).toContain('[main:stderr] main failed');
    expect(fs.existsSync(artifacts.screenshotPath!)).toBe(true);
    expect(page.screenshot).toHaveBeenCalledTimes(1);
    fs.rmSync(path.dirname(directory), { recursive: true, force: true });
  });

  it('waits for the shelf window instead of the prewarmed tray menu', async () => {
    const tray = { url: () => 'file:///app/public/tray/tray-menu.html' };
    const shelf = { url: () => 'file:///app/dist/index.html' };
    const app = { windows: () => [tray, shelf] };

    await expect(waitForMainWindow(app)).resolves.toBe(shelf);
  });

  it('reports the open pages when the shelf window never opens', async () => {
    const tray = { url: () => 'file:///app/public/tray/tray-menu.html' };
    const app = { windows: () => [tray] };

    await expect(waitForMainWindow(app, { timeoutMs: 20, pollMs: 5 }))
      .rejects.toThrow(/shelf window did not open.*tray-menu\.html/);
  });

  it('skips the screenshot when the page is already closed', async () => {
    const directory = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'cybertray-e2e-')), 'test-results');
    const page = {
      isClosed: () => true,
      evaluate: vi.fn(async () => { throw new Error('closed'); }),
      screenshot: vi.fn(),
    };

    const artifacts = await writeFailureArtifacts(page, 'keyboard-failure', new Error('crash'), { directory });

    expect(artifacts.screenshotPath).toBeNull();
    expect(fs.readFileSync(artifacts.reportPath, 'utf8')).toContain('page snapshot failed');
    expect(page.screenshot).not.toHaveBeenCalled();
    fs.rmSync(path.dirname(directory), { recursive: true, force: true });
  });
});
