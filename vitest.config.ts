import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    projects: [
      {
        extends: true,
        test: {
          name: 'shared',
          include: ['shared/**/*.test.ts'],
          environment: 'node',
        },
      },
      {
        extends: true,
        test: {
          // Le funzioni Convex girano in un runtime simile a quello dei browser.
          name: 'convex',
          include: ['convex/**/*.test.ts'],
          environment: 'edge-runtime',
        },
      },
    ],
  },
});
