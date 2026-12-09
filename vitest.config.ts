import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'jsdom',
    include: ['src/**/*.test.ts', 'src/**/*.test.tsx', 'tests/**/*.test.ts'],
    globals: true,
    // These tests render real component trees in jsdom; the 5s default became
    // a flake source when the suite runs in parallel on a loaded machine
    // (BackupPanel timings spiked past it). The budget is CPU headroom, not
    // wall-clock flow: timer-driven waits are faked inside the tests that
    // need it (see App.onboarding-import.test.tsx).
    testTimeout: 15000,
  },
});
