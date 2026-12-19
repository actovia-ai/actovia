import { resolve } from 'node:path'

import { defineConfig, mergeConfig } from 'vite'

import renderer from './vite.renderer.config.mts'
// Match Forge's packaged asset URLs, including entries nested below the build root.
const config = mergeConfig(renderer, {
  base: './',
  define: {
    'import.meta.env.VITE_TOOL_CARD_PREVIEW_TEST': JSON.stringify('1')
  },
  build: { outDir: '.vite/web-test' }
})
config.build!.rollupOptions!.input = {
  web: resolve('web.html'),
  artifacts: resolve('src/renderer/sub-apps/artifacts/index.html'),
  settingsTest: resolve('tests/browser/fixtures/settings.html')
}
export default defineConfig(config)
