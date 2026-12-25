import path from 'path'
import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    globals: true,
    environment: 'node',
    pool: 'forks',
    include: [path.resolve(__dirname, 'test/**/*.test.ts')],
  },
  resolve: {
    alias: {
      '@activepieces/ai-providers': path.resolve(__dirname, '../../../packages/core/ai-providers/src/index.ts'),
      '@activepieces/shared': path.resolve(__dirname, '../../../packages/core/shared/src/index.ts'),
      '@activepieces/server-utils': path.resolve(__dirname, '../../../packages/server/utils/src/index.ts'),
      '@activepieces/core-execution': path.resolve(__dirname, '../../../packages/core/execution/src/index.ts'),
      '@activepieces/core-utils': path.resolve(__dirname, '../../../packages/core/utils/src/index.ts'),
    },
  },
})
