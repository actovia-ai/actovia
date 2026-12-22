// Regenerate the eight Ody materials with the MIT-licensed bot-avatars renderer
// (https://libraries.dev/bots). The app uses the resulting still images.
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

import { chromium } from '@playwright/test'

import {
  ODY_COLORS,
  ODY_MATERIAL,
  ODY_SHAPES
} from '../src/renderer/components/philharmonic/lib/ody-material.ts'
const outputDir = fileURLToPath(
  new URL('../src/renderer/assets/images/pm-avatars/', import.meta.url)
)
const temporaryDir = await mkdtemp(join(tmpdir(), 'actovia-ody-'))
let browser

try {
  const entry = join(temporaryDir, 'engine.mjs')
  const enginePath = fileURLToPath(import.meta.resolve('bot-avatars'))
  await writeFile(
    entry,
    `import { drawBotAvatarFrame, restPose, BOT_AVATAR_OVERSCAN } from ${JSON.stringify(enginePath)};
     Object.assign(window, { drawBotAvatarFrame, restPose, BOT_AVATAR_OVERSCAN });`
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
  const images = await page.evaluate(
    ({ palette, outlines, material }) => {
      const box = 256
      const canvas = document.createElement('canvas')
      canvas.width = canvas.height = box * window.BOT_AVATAR_OVERSCAN
      const context = canvas.getContext('2d')
      const pose = {
        ...window.restPose('default'),
        yaw: 0,
        pitch: 0,
        roll: 0,
        lookX: 0,
        lookY: 0
      }

      return Object.fromEntries(
        Object.entries(palette).map(([hue, color]) => {
          window.drawBotAvatarFrame(context, box, pose, {
            ...material,
            path: new Path2D(outlines[hue]),
            typeKey: `actovia-ody-${hue}`,
            color,
            still: true
          })

          // Remove the canvas's animation overscan while keeping a small pad
          // around the fibres, so the artwork fits every avatar's square slot.
          const { data } = context.getImageData(
            0,
            0,
            canvas.width,
            canvas.height
          )
          let left = canvas.width
          let top = canvas.height
          let right = 0
          let bottom = 0
          for (let y = 0; y < canvas.height; y++) {
            for (let x = 0; x < canvas.width; x++) {
              if (data[4 * (y * canvas.width + x) + 3] <= 3) continue
              left = Math.min(left, x)
              top = Math.min(top, y)
              right = Math.max(right, x)
              bottom = Math.max(bottom, y)
            }
          }
          if (right <= left || bottom <= top)
            throw new Error(`Empty Ody: ${hue}`)
          const width = right - left + 1
          const height = bottom - top + 1
          const output = document.createElement('canvas')
          output.width = output.height = 160
          const scale = 138 / Math.max(width, height)
          const outputContext = output.getContext('2d')
          outputContext.imageSmoothingQuality = 'high'
          outputContext.drawImage(
            canvas,
            left,
            top,
            width,
            height,
            (160 - width * scale) / 2,
            (160 - height * scale) / 2,
            width * scale,
            height * scale
          )
          return [hue, output.toDataURL('image/png').split(',')[1]]
        })
      )
    },
    { palette: ODY_COLORS, outlines: ODY_SHAPES, material: ODY_MATERIAL }
  )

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
