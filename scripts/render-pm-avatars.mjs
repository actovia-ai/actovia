// Regenerate the eight Ody materials with the MIT-licensed bot-avatars renderer
// (https://libraries.dev/bots). The app uses the resulting still images.
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

import { chromium } from '@playwright/test'

import { HUE_NAMES } from '../src/renderer/components/philharmonic/lib/hue.ts'

const outputDir = fileURLToPath(
  new URL('../src/renderer/assets/images/pm-avatars/', import.meta.url)
)
const temporaryDir = await mkdtemp(join(tmpdir(), 'actovia-ody-'))
let browser

try {
  const entry = join(temporaryDir, 'engine.mjs')
  const enginePath = fileURLToPath(import.meta.resolve('bot-avatars'))
  const materialPath = fileURLToPath(
    new URL(
      '../src/renderer/components/philharmonic/lib/ody-material.ts',
      import.meta.url
    )
  )
  await writeFile(
    entry,
    `import { restPose } from ${JSON.stringify(enginePath)};
     import { createOdyRenderer } from ${JSON.stringify(materialPath)};
     Object.assign(window, { restPose, createOdyRenderer });`
  )
  const bundle = await Bun.build({
    entrypoints: [entry],
    target: 'browser',
    format: 'iife'
  })
  if (!bundle.success) throw new Error(bundle.logs.map(String).join('\n'))

  browser = await chromium.launch({ channel: 'chrome' })
  const page = await browser.newPage()
  await page.addScriptTag({ content: await bundle.outputs[0].text() })
  const images = await page.evaluate((hues) => {
    const size = 160
    const dpr = 2
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = size * dpr
    const context = canvas.getContext('2d')
    const output = document.createElement('canvas')
    output.width = output.height = size
    const outputContext = output.getContext('2d')
    outputContext.imageSmoothingQuality = 'high'
    const pose = {
      ...window.restPose('default'),
      yaw: 0,
      pitch: 0,
      roll: 0,
      lookX: 0,
      lookY: 0
    }

    return Object.fromEntries(
      hues.map((hue) => {
        context.resetTransform()
        context.clearRect(0, 0, canvas.width, canvas.height)
        window.createOdyRenderer(hue)(context, size, dpr, pose, true)
        outputContext.clearRect(0, 0, size, size)
        outputContext.drawImage(canvas, 0, 0, size, size)
        const { data } = outputContext.getImageData(0, 0, size, size)
        if (!data.some((channel, index) => index % 4 === 3 && channel > 3)) {
          throw new Error(`Empty Ody: ${hue}`)
        }
        return [hue, output.toDataURL('image/png').split(',')[1]]
      })
    )
  }, HUE_NAMES)

  await mkdir(outputDir, { recursive: true })
  await Promise.all(
    Object.entries(images).map(([hue, png]) =>
      writeFile(join(outputDir, `${hue}.png`), Buffer.from(png, 'base64'))
    )
  )
  console.log(`Rendered ${Object.keys(images).length} Ody avatars`)
} finally {
  await browser?.close()
  await rm(temporaryDir, { recursive: true, force: true })
}
