import { it } from 'vitest';

it('debug guard import', async () => {
  try {
    await import('../scripts/check-i18n.mjs');
  } catch (error) {
    console.error('DEBUG_GUARD_IMPORT_STACK', error instanceof Error ? error.stack : String(error));
    throw error;
  }
});
