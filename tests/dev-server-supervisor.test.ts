import { describe, expect, it } from 'vitest';
// The supervisor is plain ESM without a type declaration; import it dynamically
// so vitest keeps typechecking the rest of the suite strict.
const { isTaskkillRace, shouldReplaceChild } = await import('../scripts/dev-server.mjs');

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

  it('recognizes the localized taskkill error without the command name', () => {
    // Spanish Windows prints this when the plugin taskkills an already-dead
    // PID; the word "taskkill" never reaches stderr.
    expect(isTaskkillRace('ERROR: no se encontró el proceso "28092".')).toBe(true);
    expect(isTaskkillRace('ERROR: The process "28092" not found.')).toBe(true);
  });

  it('recognizes the error when taskkill wrote it in the console code page', () => {
    // The accented "ó" arrives mangled (UTF-8 decoding of OEM bytes), so the
    // match must rest on the ASCII-only shape of the message.
    expect(isTaskkillRace('ERROR: no se encontr\uFFFD el proceso "29828".')).toBe(true);
  });

  it('does not swallow unrelated failures', () => {
    expect(isTaskkillRace('Error: Cannot find module ./main.js')).toBe(false);
    expect(isTaskkillRace('EADDRINUSE: address already in use 127.0.0.1:3001')).toBe(false);
    // A real "Module not found" must not look like the race.
    expect(isTaskkillRace('[vite] ERROR: Module not found: "src/App.tsx"')).toBe(false);
    expect(isTaskkillRace('')).toBe(false);
    expect(isTaskkillRace(null)).toBe(false);
  });
});
describe('shouldReplaceChild', () => {
  it('is true only for a child that has not exited yet', () => {
    expect(shouldReplaceChild({ exitCode: null, signalCode: null })).toBe(true);
    expect(shouldReplaceChild({ exitCode: 0, signalCode: null })).toBe(false);
    expect(shouldReplaceChild({ exitCode: 1, signalCode: null })).toBe(false);
    expect(shouldReplaceChild({ exitCode: null, signalCode: 'SIGTERM' })).toBe(false);
    expect(shouldReplaceChild(null)).toBe(false);
    expect(shouldReplaceChild(undefined)).toBe(false);
  });
});
