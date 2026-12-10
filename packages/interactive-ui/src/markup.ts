import { z } from 'zod'

import { expressionVariables, parseExpression } from './expression'

export { evaluateExpression } from './expression'
export const MARKUP_UI_VERSION = 2
export const MEDIA_UI_VERSION = 3
export const ICON_UI_VERSION = 4
export const SERIES_UI_VERSION = 5

export const MARKUP_ICON_NAMES = [
  'plane',
  'train',
  'hotel',
  'map-pin',
  'calendar',
  'clock',
  'globe',
  'check',
  'alert',
  'info',
  'arrow-left',
  'arrow-right',
  'external-link',
  'download',
  'link',
  'mail',
  'database',
  'chart',
  'code',
  'book',
  'wallet',
  'user'
] as const

const label = z.string().trim().min(1).max(120)
const body = z.string().trim().min(1).max(600)
const variable = z.string().regex(/^[a-z][a-z0-9_]{0,39}$/u)
const numeric = z
  .string()
  .regex(/^-?(?:\d+(?:\.\d+)?|\.\d+)$/u)
  .transform(Number)
  .pipe(z.number().min(-1e9).max(1e9))
const formula = z.string().transform((value, ctx) => {
  const expression = parseExpression(value)
  if (expression) return expression
  ctx.addIssue({ code: 'custom', message: 'Invalid arithmetic formula' })
  return z.NEVER
})
const format = z.enum(['number', 'currency', 'percent']).optional()
const currency = z
  .string()
  .regex(/^[A-Z]{3}$/u)
  .optional()
const tone = z.enum(['neutral', 'accent', 'positive', 'caution']).optional()
const gap = z.enum(['small', 'medium', 'large']).optional()
const positive = numeric.refine((value) => value > 0)

const registry = {
  Card: z.strictObject({ title: label.optional() }),
  Stack: z.strictObject({ gap }),
  Row: z.strictObject({ gap }),
  Grid: z.strictObject({ gap, columns: z.enum(['2', '3']).optional() }),
  Heading: z.strictObject({ text: label }),
  Text: z.strictObject({ text: body }),
  Icon: z.strictObject({
    name: z.enum(MARKUP_ICON_NAMES),
    size: z.enum(['small', 'medium', 'large']).optional(),
    tone,
    label: label.optional()
  }),
  Divider: z.strictObject({}),
  Media: z.strictObject({
    ref: z.string().regex(/^m-[a-f0-9]{10}-[1-9]\d{0,4}$/u),
    alt: label.optional(),
    size: z.enum(['compact', 'full']).optional(),
    ratio: z.enum(['square', 'landscape', 'portrait']).optional(),
    fit: z.enum(['cover', 'contain']).optional()
  }),
  Slider: z
    .strictObject({
      label,
      bind: variable,
      min: numeric,
      max: numeric,
      step: positive,
      default: numeric,
      suffix: z.string().max(12).optional()
    })
    .refine(({ min, max, step, default: initial }) => {
      const steps = (initial - min) / step
      return (
        max > min &&
        step <= max - min &&
        initial >= min &&
        initial <= max &&
        Math.abs(steps - Math.round(steps)) < 1e-7
      )
    }),
  Quiz: z.strictObject({
    title: label,
    submit: label,
    retry: label,
    progress: label,
    score: label,
    correct: label,
    incorrect: label
  }),
  Question: z.strictObject({ text: body, explanation: body }),
  Option: z.strictObject({ text: body, correct: z.literal('true').optional() }),
  Metric: z.strictObject({
    label,
    value: formula,
    format,
    currency,
    suffix: z.string().max(12).optional(),
    tone
  }),
  Button: z.strictObject({ text: label, action: z.literal('reset') }),
  BarChart: z.strictObject({
    label,
    max: positive.optional(),
    suffix: z.string().max(12).optional()
  }),
  LineChart: z.strictObject({ label, suffix: z.string().max(12).optional() }),
  Series: z.strictObject({ label, tone }),
  Point: z.strictObject({ label, value: formula, tone }),
  Diagram: z.strictObject({ label, width: positive, height: positive }),
  Rect: z.strictObject({
    x: numeric,
    y: numeric,
    width: positive,
    height: positive,
    text: label.optional(),
    detail: label.optional(),
    tone
  }),
  Line: z.strictObject({
    x1: numeric,
    y1: numeric,
    x2: numeric,
    y2: numeric,
    tone
  }),
  Circle: z.strictObject({ cx: numeric, cy: numeric, radius: positive, tone }),
  Path: z.strictObject({
    d: z
      .string()
      .min(2)
      .max(1600)
      .regex(/^[Mm][MmLlHhVvCcSsQqTtAaZz0-9.eE, +\-\n\t]+$/u),
    fill: z.enum(['none', 'solid']).optional(),
    tone
  }),
  Label: z.strictObject({
    x: numeric,
    y: numeric,
    text: label,
    anchor: z.enum(['start', 'middle', 'end']).optional()
  })
} as const

type Tag = keyof typeof registry

export type MarkupUINode = {
  [K in Tag]: {
    type: K
    props: z.output<(typeof registry)[K]>
    children: MarkupUINode[]
  }
}[Tag]

export interface MarkupUI {
  nodes: MarkupUINode[]
  defaults: ReadonlyMap<string, number>
}

const layout = new Set(['UI', 'Card', 'Stack', 'Row', 'Grid'])
const chart = new Set(['BarChart', 'LineChart'])
const shape = new Set(['Rect', 'Line', 'Circle', 'Label', 'Path'])
const quiz = new Set(['Quiz', 'Question', 'Option'])
const tag = /<(\/?)([A-Za-z][A-Za-z0-9]*)([\s\S]*?)(\/?)>/uy
const attribute = /\s+([a-z][a-z0-9-]*)\s*=\s*"([^"<>]*)"/uy
const entities = { amp: '&', quot: '"', lt: '<', gt: '>', apos: "'" } as const

function parseAttributes(raw: string): Record<string, string> | null {
  const input = raw.trimEnd()
  const values: Record<string, string> = Object.create(null)
  for (let cursor = 0; cursor < input.length;) {
    attribute.lastIndex = cursor
    const pair = attribute.exec(input)
    if (!pair || Object.hasOwn(values, pair[1])) return null
    values[pair[1]] = pair[2].replaceAll(
      /&(amp|quot|lt|gt|apos);/gu,
      (_, name: keyof typeof entities) => entities[name]
    )
    cursor = attribute.lastIndex
  }
  return values
}

function isChild(parent: string, child: Tag): boolean {
  if (chart.has(parent)) return child === 'Point' || child === 'Series'
  if (parent === 'Series') return child === 'Point'
  if (parent === 'Diagram') return shape.has(child)
  if (parent === 'Quiz') return child === 'Question'
  if (parent === 'Question') return child === 'Option'
  return (
    layout.has(parent) &&
    child !== 'Point' &&
    child !== 'Series' &&
    child !== 'Question' &&
    child !== 'Option' &&
    !shape.has(child)
  )
}

function validQuiz(node: MarkupUINode): boolean {
  return (
    node.children.length >= 1 &&
    node.children.length <= 8 &&
    node.children.every(({ children }) => {
      const options = children.filter((child) => child.type === 'Option')
      return (
        options.length >= 2 &&
        options.length <= 6 &&
        options.filter(({ props }) => props.correct).length === 1 &&
        new Set(options.map(({ props }) => props.text.normalize('NFKC')))
          .size === options.length
      )
    })
  )
}

/** Compiles a strict XML-like subset into a platform-neutral tree.
 * An open fence contributes only complete tags. The renderer never receives raw markup. */
export function compileMarkupUI(
  source: string,
  closed: boolean
): MarkupUI | null {
  if (source.length > 24_000) return null
  const nodes: MarkupUINode[] = []
  const parents: {
    type: string
    children: MarkupUINode[]
    pendingQuiz?: MarkupUINode
  }[] = []
  const defaults = new Map<string, number>()
  const references = new Set<string>()
  let count = 0
  let version = 0

  for (let cursor = 0; cursor < source.length;) {
    if (/\s/u.test(source[cursor])) {
      cursor++
      continue
    }
    tag.lastIndex = cursor
    const match = tag.exec(source)
    if (!match) {
      const tail = source.slice(cursor)
      if (
        !closed &&
        ((tail.startsWith('<') && !tail.includes('>')) ||
          /^`{1,2}\s*$/u.test(tail))
      )
        break
      return null
    }
    const [, closing, name, attributes, selfClosing] = match
    cursor = tag.lastIndex
    const parent = parents.at(-1)
    if (closing) {
      if (selfClosing || attributes.trim() || parent?.type !== name) return null
      if (name === 'Series' && parent.children.length === 0) return null
      parents.pop()
      if (parent.pendingQuiz) {
        if (!validQuiz(parent.pendingQuiz)) return null
        parents.at(-1)?.children.push(parent.pendingQuiz)
      }
      if (name === 'UI') {
        const tail = source.slice(cursor).trim()
        if (tail && (closed || !/^`{1,2}$/u.test(tail))) return null
        break
      }
      continue
    }
    const props = parseAttributes(attributes)
    if (!props) return null
    if (!parent) {
      if (
        name !== 'UI' ||
        selfClosing ||
        (props.version !== String(MARKUP_UI_VERSION) &&
          props.version !== String(MEDIA_UI_VERSION) &&
          props.version !== String(ICON_UI_VERSION) &&
          props.version !== String(SERIES_UI_VERSION)) ||
        Object.keys(props).length !== 1
      )
        return null
      version = Number(props.version)
      parents.push({ type: 'UI', children: nodes })
      continue
    }
    if (!Object.hasOwn(registry, name) || ++count > 96) return null
    const type = name as Tag
    if (type === 'Icon' && version < ICON_UI_VERSION) return null
    if (type === 'Series' && version < SERIES_UI_VERSION) return null
    if (
      version === MARKUP_UI_VERSION &&
      (type === 'Media' || type === 'Path' || quiz.has(type))
    )
      return null
    if (!isChild(parent.type, type)) return null
    const container =
      layout.has(type) ||
      chart.has(type) ||
      type === 'Series' ||
      type === 'Diagram' ||
      type === 'Quiz' ||
      type === 'Question'
    if (container === Boolean(selfClosing) || parents.length > 8) return null
    const data = registry[type].safeParse(props)
    if (!data.success) return null
    const node = { type, props: data.data, children: [] } as MarkupUINode
    if (
      chart.has(parent.type) &&
      parent.children.length > 0 &&
      parent.children[0].type !== type
    )
      return null
    if (
      (node.type === 'Series' ||
        (node.type === 'Point' && parent.type === 'Series')) &&
      parent.children.some(
        (child) =>
          (child.type === 'Series' || child.type === 'Point') &&
          child.props.label.normalize() === node.props.label.normalize()
      )
    )
      return null
    if (node.type === 'Series' && parent.children.length >= 6) return null
    if (node.type === 'Slider') {
      if (defaults.has(node.props.bind)) return null
      defaults.set(node.props.bind, node.props.default)
    }
    if (node.type === 'Point' || node.type === 'Metric') {
      for (const binding of expressionVariables(node.props.value))
        references.add(binding)
    }
    if (node.type === 'Quiz') {
      // Publish the whole quiz together so the total and submit state stay stable.
      parents.push({ ...node, pendingQuiz: node })
    } else {
      parent.children.push(node)
      if (container) parents.push(node)
    }
  }
  if (
    closed &&
    (parents.length > 0 || [...references].some((name) => !defaults.has(name)))
  )
    return null
  return nodes.length > 0 ? { nodes, defaults } : null
}
