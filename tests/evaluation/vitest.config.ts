import { defineConfig } from 'vitest/config'

import base from '../../vitest.config'

export default defineConfig({
  ...base,
  test: {
    ...base.test,
    include: ['tests/evaluation/longmemeval.test.ts'],
    env: { ...base.test?.env, TZ: 'UTC' },
    testTimeout: 24 * 60 * 60 * 1000
  }
})
