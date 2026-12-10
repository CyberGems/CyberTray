import { describe, expect, it } from 'vitest';
// The supervisor is plain ESM without a type declaration; import it dynamically
// so vitest keeps typechecking the rest of the suite strict.
const { isTaskkillRace } = await import('../scripts/dev-server.mjs');

describe('isTaskkillRace', () => {
  it('recognizes the plugin crash that kills the dev server', () => {
    const real = [
      'ERROR: el proceso con PID 17220 (proceso secundario de PID 28268)',
      'no se pudo terminar.',
      'Motivo: No hay ninguna instancia activa de la tarea.',
      'Error: Command failed: taskkill /pid 17220 /T /F',
    ].join('\n');
    expect(isTaskkillRace(real)).toBe(true);
  });

  it('does not swallow unrelated failures', () => {
    expect(isTaskkillRace('Error: Cannot find module ./main.js')).toBe(false);
    expect(isTaskkillRace('EADDRINUSE: address already in use 127.0.0.1:3001')).toBe(false);
    expect(isTaskkillRace('')).toBe(false);
    expect(isTaskkillRace(null)).toBe(false);
  });
});