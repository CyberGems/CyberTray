import { EventEmitter } from 'node:events';
import { describe, expect, it, vi } from 'vitest';
import { attachLaunchDiagnostics, formatLaunchDiagnostics } from '../scripts/e2e-diagnostics.mjs';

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
});
