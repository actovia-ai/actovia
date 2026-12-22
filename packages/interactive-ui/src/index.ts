import { z } from 'zod'

import type { MarkupUI } from './markup'

export {
  compileMarkupUI,
  createMarkupUICompiler,
  evaluateExpression,
  MARKUP_UI_VERSION,
  MEDIA_UI_VERSION,
  ICON_UI_VERSION,
  SERIES_UI_VERSION,
  COMPOSE_UI_VERSION,
  LAYERS_UI_VERSION,
  DATA_UI_VERSION,
  FUNCTIONS_UI_VERSION
} from './markup'
export type { MarkupUI, MarkupUINode } from './markup'
export { resolveMarkupUI } from './data'

/** JSON-compatible compiler result transported alongside the original message. */
export type WireMarkupUI = Omit<MarkupUI, 'defaults'> & {
  defaults: Record<string, number>
}

export interface CompiledMarkupFence {
  body: string
  closed: boolean
  document: WireMarkupUI | null
}

export function markupToWire(document: MarkupUI): WireMarkupUI {
  return { ...document, defaults: Object.fromEntries(document.defaults) }
}

export function markupFromWire(document: WireMarkupUI): MarkupUI {
  return { ...document, defaults: new Map(Object.entries(document.defaults)) }
}

export const INTERACTIVE_UI_FENCE = 'actovia-ui'
export const SVG_ILLUSTRATION_FENCE = 'actovia-svg'
export const INTERACTIVE_UI_VERSION = 1
export const MAX_NODES = 16

const MAX_BODY_LENGTH = 24_000
const label = z.string().trim().min(1).max(120)
const description = z.string().trim().min(1).max(600)
const tone = z.enum(['neutral', 'positive', 'caution'])
const id = z.string().regex(/^[a-z][a-z0-9_-]{0,39}$/u)

const headerSchema = z.strictObject({
  version: z.literal(INTERACTIVE_UI_VERSION),
  layout: z.enum(['stack', 'grid']).optional()
})

const nodeSchema = z.discriminatedUnion('type', [
  z.strictObject({
    type: z.literal('row'),
    id,
    title: label,
    body: description,
    badge: label.optional(),
    thumbnail: z.string().max(2048).optional()
  }),
  z.strictObject({
    type: z.literal('metric'),
    id,
    label,
    value: label,
    detail: description.optional(),
    body: description.optional()
  }),
  z
    .strictObject({
      type: z.literal('score'),
      id,
      label,
      value: z.number().min(0),
      max: z.number().positive().max(1_000_000),
      tone: tone.optional(),
      body: description.optional()
    })
    .refine((item) => item.value <= item.max),
  z.strictObject({
    type: z.literal('callout'),
    id,
    title: label,
    body: description,
    tone: tone.optional()
  }),
  z
    .strictObject({
      type: z.literal('choice'),
      id,
      prompt: label,
      options: z
        .array(z.strictObject({ label, feedback: description }))
        .min(2)
        .max(6)
    })
    .refine(
      ({ options }) =>
        new Set(options.map((option) => option.label)).size === options.length
    )
])

export type InteractiveUINode = z.infer<typeof nodeSchema>

export interface InteractiveUIDocument {
  layout: 'stack' | 'grid'
  nodes: InteractiveUINode[]
}

function decode(line: string): unknown {
  try {
    return JSON.parse(line)
  } catch {
    return undefined
  }
}

/** A line separator commits a record. While it streams, a fence can draw its
 * valid prefix. A closed fence must validate in full before it is rendered. */
export function compileInteractiveUI(
  body: string,
  closed: boolean
): InteractiveUIDocument | null {
  if (body.length > MAX_BODY_LENGTH) return null
  const lines = body.split(/\r?\n/u)
  if (!closed) lines.pop()
  const records = lines.filter((line) => line.trim().length > 0)
  const header = headerSchema.safeParse(decode(records[0] ?? ''))
  if (!header.success) return null

  const nodes: InteractiveUINode[] = []
  const ids = new Set<string>()
  for (const record of records.slice(1)) {
    const node = nodeSchema.safeParse(decode(record))
    if (!node.success || ids.has(node.data.id) || nodes.length >= MAX_NODES) {
      if (closed) return null
      break
    }
    ids.add(node.data.id)
    nodes.push(node.data)
  }

  return nodes.length > 0
    ? { layout: header.data.layout ?? 'stack', nodes }
    : null
}

const CLOSE = /(?:^|\n)```[\t ]*\r?$/u

/** Called for a code node already recognized by Markdown. The raw bytes are
 * needed because Markdown adds a trailing newline to code nodes. */
export function readInteractiveUIFence(
  raw: string,
  language:
    | typeof INTERACTIVE_UI_FENCE
    | typeof SVG_ILLUSTRATION_FENCE = INTERACTIVE_UI_FENCE
) {
  const newline = raw.indexOf('\n')
  const opening = newline === -1 ? raw : raw.slice(0, newline)
  if (opening.trimEnd() !== `\`\`\`${language}`) return null
  if (newline === -1) return { body: '', closed: false }
  const body = raw.slice(newline + 1)
  const close = CLOSE.exec(body.trimEnd())
  return close
    ? { body: body.slice(0, close.index), closed: true }
    : { body, closed: false }
}
