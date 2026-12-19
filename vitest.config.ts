import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    projects: [
      { test: { name: 'unit', include: ['src/**/*.test.ts', 'functions/src/**/*.test.ts'], environment: 'node' } },
      { test: { name: 'rules', include: ['tests/rules/**/*.test.ts', 'tests/integration/**/*.test.ts'], environment: 'node', testTimeout: 20000, fileParallelism: false } },
    ],
  },
});
