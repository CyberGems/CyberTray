import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'jsdom',
    include: ['src/**/*.test.ts', 'src/**/*.test.tsx', 'tests/**/*.test.ts'],
    globals: true,
    // Both i18n rule suites import the same guard module. Serializing files
    // avoids a Windows CI transform race that made the import unparseable.
    fileParallelism: false,
  },
});
