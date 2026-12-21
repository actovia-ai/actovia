import { readFileSync } from 'fs'
import { join, resolve } from 'path'

import { describe, expect, it } from 'vitest'

import { contrastOf } from '../helpers/color'

const ROOT = resolve(import.meta.dirname, '../../..')
const css = readFileSync(
  join(ROOT, 'src/renderer/assets/stylesheets/globals.css'),
  'utf8'
)

function block(selector: string): Record<string, string> {
  const at = css.indexOf(`${selector} {`)
  if (at === -1) throw new Error(`no block ${selector}`)
  const body = css.slice(css.indexOf('{', at) + 1, css.indexOf('}', at))
  return Object.fromEntries(
    [...body.matchAll(/(--[\w-]+):\s*([^;]+);/gu)].map((m) => [m[1], m[2]])
  )
}

const FILLS = {
  emerald: ['oklch(0.508 0.118 165.612)', 'oklch(0.432 0.095 166.913)'],
  blue: ['oklch(0.488 0.243 264.376)', 'oklch(0.424 0.199 265.638)'],
  violet: ['oklch(0.491 0.27 292.581)', 'oklch(0.432 0.232 292.759)'],
  rose: ['oklch(0.514 0.222 16.935)', 'oklch(0.455 0.188 13.697)'],
  pink: ['oklch(0.52 0.14 345)', 'oklch(0.52 0.14 345)'],
  orange: ['oklch(0.553 0.195 38.402)', 'oklch(0.47 0.157 37.304)'],
  // Yellow-700/800 keep white labels readable on the yellow ramp.
  yellow: ['oklch(0.554 0.135 66.442)', 'oklch(0.476 0.114 61.907)']
} as const

const chromatic = block(":root[data-tone]:not([data-tone='neutral'])")
const chromaticDark = block(":root.dark[data-tone]:not([data-tone='neutral'])")
const palettes = [
  { name: 'neutral, light', tokens: block(':root') },
  { name: 'neutral, dark', tokens: { ...block(':root'), ...block('.dark') } },
  ...Object.keys(FILLS).flatMap((tone) => [
    {
      name: `${tone}, light`,
      tokens: {
        ...block(':root'),
        ...block(`[data-tone='${tone}']`),
        ...chromatic
      }
    },
    {
      name: `${tone}, dark`,
      tokens: {
        ...block(':root'),
        ...block('.dark'),
        ...block(`[data-tone='${tone}']`),
        ...block(`.dark[data-tone='${tone}']`),
        ...chromatic,
        ...chromaticDark
      }
    }
  ])
]

function token(tokens: Record<string, string>, name: string): string {
  const value = tokens[name]
  const alias = /^var\((--[\w-]+)\)$/u.exec(value)
  return alias ? token(tokens, alias[1]) : value
}

describe('colour tones', () => {
  it('uses the Nova action fills as the shared source for tone swatches', () => {
    for (const [tone, [light, dark]] of Object.entries(FILLS)) {
      expect(block(':root')[`--tone-${tone}`], tone).toBe(light)
      expect(block('.dark')[`--tone-${tone}`], tone).toBe(dark)
      expect(block(`[data-tone='${tone}']`)['--primary']).toBe(
        `var(--tone-${tone})`
      )
    }
    expect(block(':root')['--tone-neutral']).toBe(block(':root')['--primary'])
    expect(block('.dark')['--tone-neutral']).toBe(block('.dark')['--primary'])
  })

  it('neutral is shadcn’s own neutral, unchanged', () => {
    const light = block(':root')
    const dark = block('.dark')
    for (const [name, value] of Object.entries({
      '--background': 'oklch(1 0 0)',
      '--card': 'oklch(1 0 0)',
      '--popover': 'oklch(1 0 0)',
      '--primary': 'oklch(0.205 0 0)',
      '--muted': 'oklch(0.97 0 0)',
      '--accent': 'oklch(0.97 0 0)',
      '--sidebar': 'oklch(0.985 0 0)',
      '--sidebar-accent': 'oklch(0.97 0 0)'
    })) {
      expect(light[name], name).toBe(value)
    }
    for (const [name, value] of Object.entries({
      '--background': 'oklch(0.145 0 0)',
      '--card': 'oklch(0.205 0 0)',
      '--primary': 'oklch(0.922 0 0)',
      '--accent': 'oklch(0.269 0 0)',
      '--sidebar': 'oklch(0.205 0 0)'
    })) {
      expect(dark[name], name).toBe(value)
    }
  })

  it.each(palettes)(
    '$name: primary labels and icons share the readable foreground',
    ({ name, tokens }) => {
      expect(
        contrastOf(
          token(tokens, '--primary-foreground'),
          token(tokens, '--primary')
        )
      ).toBeGreaterThanOrEqual(4.5)
      if (name.startsWith('neutral')) return
      expect(token(tokens, '--primary-foreground')).toBe('#ffffff')
      expect(token(tokens, '--sidebar-primary-foreground')).toBe('#ffffff')
      expect(token(tokens, '--sidebar-primary')).toBe(
        token(tokens, '--primary')
      )
    }
  )

  it('keeps structural surfaces, ordinary hovers, text and charts in the base theme', () => {
    const structural = [
      '--background',
      '--foreground',
      '--card',
      '--card-foreground',
      '--popover',
      '--popover-foreground',
      '--secondary',
      '--secondary-foreground',
      '--muted',
      '--muted-foreground',
      '--accent',
      '--accent-foreground',
      '--border',
      '--input',
      '--sidebar',
      '--sidebar-foreground',
      '--sidebar-accent',
      '--sidebar-accent-foreground',
      '--sidebar-border',
      '--code',
      '--destructive',
      '--warning',
      '--chart-1',
      '--chart-2',
      '--chart-3',
      '--chart-4',
      '--chart-5'
    ]
    for (const tone of Object.keys(FILLS)) {
      for (const selector of [
        `[data-tone='${tone}']`,
        `.dark[data-tone='${tone}']`,
        ":root[data-tone]:not([data-tone='neutral'])",
        ":root.dark[data-tone]:not([data-tone='neutral'])"
      ]) {
        const overrides = block(selector)
        for (const name of structural)
          expect(overrides[name], `${selector} ${name}`).toBeUndefined()
      }
    }
  })

  it.each(palettes)(
    '$name: accent text and indicators read on neutral surfaces',
    ({ tokens }) => {
      for (const surface of ['--background', '--card', '--muted']) {
        expect(
          contrastOf(token(tokens, '--primary-ink'), tokens[surface])
        ).toBeGreaterThanOrEqual(4.5)
      }
    }
  )

  // The composer's button is one of three: voice while the field is empty,
  // the arrow to send, a square to stop.
  const classesBefore = (file: string, anchor: string) => {
    const source = readFileSync(join(ROOT, file), 'utf8')
    const at = source.indexOf(anchor)
    return source
      .slice(source.lastIndexOf('className=', at), at)
      .split(/[\s"]/u)
  }

  it('draws the stop button neutral, its square white in light', () => {
    const classes = classesBefore(
      'src/renderer/components/chat/composer/composer-turn-button.tsx',
      "t('composer.stop')"
    )
    expect(classes).toContain('bg-foreground')
    expect(classes).toContain('text-background')
  })

  it('draws links in the tone', () => {
    const links = css.slice(css.indexOf(':scope :where(a) {'))
    expect(links.slice(0, links.indexOf('}'))).toContain(
      'color: var(--primary-ink)'
    )
  })
})

describe('a code block’s panel', () => {
  // A tone tints `--muted`; code on a tinted panel read as part of the
  // decoration (owner, 2026-10-08), so the panel has a token of its own that
  // only the two neutral schemes set.
  it('is neutral in every tone: --code is set by :root and .dark alone', () => {
    expect(block(':root')['--code']).toBe('oklch(0.97 0 0)')
    expect(block('.dark')['--code']).toBe('oklch(0.269 0 0)')
    for (const palette of palettes) {
      if (palette.name.startsWith('neutral')) continue
      expect(palette.tokens['--code'], palette.name).toBe(
        block(palette.name.endsWith('dark') ? '.dark' : ':root')['--code']
      )
    }
  })

  it('and its header strip both use it, never --muted', () => {
    expect(css).toMatch(/:scope :where\(pre\) \{\s*@apply bg-code /u)
    const markdown = readFileSync(
      join(ROOT, 'src/renderer/components/markdown/markdown.tsx'),
      'utf8'
    )
    expect(markdown).toContain('className="bg-code text-muted-foreground ')
    expect(markdown).not.toContain('className="bg-muted text-muted-foreground ')
  })
})

// The tone colours a conversation, not the page around it: a
// `data-tone-scope="neutral"` region (Philharmonic's pages) is drawn with the
// neutral tone's accents, and `data-tone-scope="tone"` inside it takes the
// chosen tone back (a group's transcript and composer).
describe('where the tone stops', () => {
  const neutralLight = block(`[data-tone-scope='neutral']`)
  const neutralDark = block(`.dark [data-tone-scope='neutral']`)
  const toned = block(`[data-tone-scope='tone']`)
  // The aliases sit in a `:root` block of their own, after the tones.
  const aliases = Object.fromEntries(
    [...css.matchAll(/(--toned-[\w-]+):\s*([^;]+);/gu)].map((m) => [m[1], m[2]])
  )

  it('is the neutral tone’s accents, light and dark', () => {
    for (const [name, value] of Object.entries(neutralLight)) {
      expect(value, name).toBe(block(':root')[name])
    }
    for (const [name, value] of Object.entries(neutralDark)) {
      expect(value, name).toBe(block('.dark')[name] ?? block(':root')[name])
    }
    expect(Object.keys(neutralDark)).toEqual(
      Object.keys(neutralLight).filter((name) => name in block('.dark'))
    )
  })

  it('resets every accent a tone sets, and brings each one back', () => {
    // Each token a tone gives its fill, bubble, accent or ring.
    const accents = Object.keys(neutralLight)
    for (const name of [
      '--primary',
      '--primary-foreground',
      '--primary-hover',
      '--bubble',
      '--accent',
      '--ring',
      '--sidebar-primary'
    ]) {
      expect(accents, name).toContain(name)
    }
    expect(Object.keys(toned)).toEqual(accents)
    for (const name of accents) {
      const alias = `--toned-${name.slice(2)}`
      expect(toned[name], name).toBe(`var(${alias})`)
      expect(aliases[alias], alias).toBe(`var(${name})`)
    }
  })
})
