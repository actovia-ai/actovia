import { readFileSync } from 'node:fs'

import * as hugeicons from '@hugeicons/core-free-icons'
import { describe, expect, it } from 'vitest'

describe('Hugeicons catalog', () => {
  it('includes every free-library export and deduplicates identical geometry', () => {
    const source = readFileSync(
      new URL(
        '../../../../src/renderer/assets/icons/interactive-hugeicons.catalog',
        import.meta.url
      ),
      'utf8'
    )
    const boundary = source.indexOf('\n')
    const { names, license } = JSON.parse(source.slice(0, boundary)) as {
      names: Record<string, [number, number]>
      license: string
    }
    const entries = Object.entries(hugeicons).filter(([, glyph]) =>
      Array.isArray(glyph)
    )
    expect(entries.every(([name]) => Object.hasOwn(names, name))).toBe(true)
    expect(new Set(entries.map(([name]) => names[name].join(':'))).size).toBe(
      new Set(entries.map(([, glyph]) => glyph)).size
    )
    for (const name of [
      'Rocket01Icon',
      'GitBranchIcon',
      'CircleIcon',
      'Calendar03Icon'
    ] as const) {
      const [offset, length] = names[name]
      const start = boundary + 1 + offset
      expect(JSON.parse(source.slice(start, start + length))).toEqual(
        hugeicons[name]
      )
    }
    expect(names.calendar).toEqual(names.Calendar03Icon)
    expect(license).toContain('MIT License')
  })
})
