import { z } from 'zod'

import { isListTemplateTag, parseDataRows, validateDataUI } from './data'
import {
  expressionVariables,
  expressionUsesFunctions,
  parseExpression,
  type Expression
} from './expression'

export { evaluateExpression } from './expression'
export const MARKUP_UI_VERSION = 2
export const MEDIA_UI_VERSION = 3
export const ICON_UI_VERSION = 4
export const SERIES_UI_VERSION = 5
export const COMPOSE_UI_VERSION = 6
export const LAYERS_UI_VERSION = 7
export const DATA_UI_VERSION = 8
export const FUNCTIONS_UI_VERSION = 9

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
  const expression = parseExpression(value, false, true)
  if (expression) return expression
  ctx.addIssue({ code: 'custom', message: 'Invalid arithmetic formula' })
  return z.NEVER
})
const predicate = z.string().transform((value, ctx) => {
  const expression = parseExpression(value, true, true)
  if (expression) return expression
  ctx.addIssue({ code: 'custom', message: 'Invalid condition' })
  return z.NEVER
})
const dataRows = z.string().transform((value, ctx) => {
  const rows = parseDataRows(value)
  if (rows) return rows
  ctx.addIssue({ code: 'custom', message: 'Invalid data table' })
  return z.NEVER
})
const format = z.enum(['number', 'currency', 'percent']).optional()
const currency = z
  .string()
  .regex(/^[A-Z]{3}$/u)
  .optional()
const tone = z.enum(['neutral', 'accent', 'positive', 'caution']).optional()
const diagramTone = z.enum([
  'neutral',
  'accent',
  'positive',
  'caution',
  'negative'
])
const gap = z.enum(['small', 'medium', 'large']).optional()
const positive = numeric.refine((value) => value > 0)

const registry = {
  Card: z.strictObject({ title: label.optional() }),
  Stack: z.strictObject({ gap }),
  Row: z.strictObject({ gap }),
  Grid: z.strictObject({ gap, columns: z.enum(['2', '3']).optional() }),
  Details: z.strictObject({ label }),
  Toggle: z.strictObject({
    label,
    bind: variable,
    default: z.enum(['0', '1']).transform(Number)
  }),
  Heading: z.strictObject({ text: label }),
  Text: z.strictObject({ text: body }),
  Icon: z.strictObject({
    name: z.string().regex(/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,79}$/u),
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
  Select: z.strictObject({ label, bind: variable, default: numeric }),
  RadioGroup: z.strictObject({ label, bind: variable, default: numeric }),
  Data: z.strictObject({ name: variable, rows: dataRows }),
  List: z
    .strictObject({
      name: variable,
      data: variable,
      where: predicate.optional(),
      sort: formula.optional(),
      order: z.enum(['asc', 'desc']).optional(),
      limit: formula.optional(),
      empty: body.optional()
    })
    .refine(({ order, sort }) => !order || !!sort),
  Status: z.strictObject({
    label,
    list: variable,
    any: predicate,
    present: label,
    missing: label
  }),
  Progress: z.strictObject({
    label,
    value: formula,
    max: positive.optional(),
    tone
  }),
  Choice: z.strictObject({ label, value: numeric }),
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
  Layer: z.strictObject({}),
  Badge: z.strictObject({
    x: numeric,
    y: numeric,
    text: z.string().trim().min(1).max(16),
    tone: diagramTone.optional()
  }),
  Rect: z.strictObject({
    x: numeric,
    y: numeric,
    width: positive,
    height: positive,
    text: label.optional(),
    detail: label.optional(),
    tone,
    rx: numeric.refine((value) => value >= 0).optional(),
    stroke: diagramTone.optional(),
    fill: z.enum(['none', 'solid']).optional(),
    dash: z.enum(['solid', 'dashed']).optional(),
    opacity: numeric.refine((value) => value >= 0 && value <= 1).optional()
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
    anchor: z.enum(['start', 'middle', 'end']).optional(),
    tone
  })
} as const

type Tag = keyof typeof registry

export type MarkupUINode = {
  [K in Tag]: {
    type: K
    props: z.output<(typeof registry)[K]>
    children: MarkupUINode[]
    showIf?: string
    condition?: Expression
    /** Stable identity assigned by the compiler and query runtime. */
    key?: string
    matched?: boolean
    boundText?: boolean
  }
}[Tag]

export interface MarkupUI {
  version: number
  nodes: MarkupUINode[]
  defaults: ReadonlyMap<string, number>
}

const layout = new Set([
  'UI',
  'Card',
  'Stack',
  'Row',
  'Grid',
  'Details',
  'List'
])
const chart = new Set(['BarChart', 'LineChart'])
const shape = new Set([
  'Rect',
  'Line',
  'Circle',
  'Label',
  'Path',
  'Layer',
  'Badge'
])
const quiz = new Set(['Quiz', 'Question', 'Option'])
const compositionTags = new Set(['Details', 'Select', 'Choice'])
const layerTags = new Set(['Toggle', 'Layer', 'Badge'])
const dataTags = new Set(['RadioGroup', 'Data', 'List', 'Status', 'Progress'])
const rectStyle = new Set(['rx', 'stroke', 'fill', 'dash', 'opacity'])
const structuralTags = new Set([
  'Point',
  'Series',
  'Choice',
  'Question',
  'Option'
])
const tag = /<(\/?)([A-Za-z][A-Za-z0-9]*)([\s\S]*?)(\/?)>/uy
const attribute = /\s+(showIf|[a-z][a-z0-9-]*)\s*=\s*"([^"<>]*)"/uy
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
  if (parent === 'Select' || parent === 'RadioGroup') return child === 'Choice'
  if (child === 'Data') return parent === 'UI'
  if (chart.has(parent)) return child === 'Point' || child === 'Series'
  if (parent === 'Series') return child === 'Point'
  if (parent === 'Diagram' || parent === 'Layer') return shape.has(child)
  if (parent === 'Quiz') return child === 'Question'
  if (parent === 'Question') return child === 'Option'
  return layout.has(parent) && !structuralTags.has(child) && !shape.has(child)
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

function validSelect(
  node: Extract<MarkupUINode, { type: 'Select' | 'RadioGroup' }>
): boolean {
  const choices = node.children.filter((child) => child.type === 'Choice')
  const values = new Set(choices.map((child) => child.props.value))
  const labels = new Set(choices.map((child) => child.props.label.normalize()))
  return (
    choices.length >= 2 &&
    choices.length <= 8 &&
    values.size === choices.length &&
    labels.size === choices.length &&
    values.has(node.props.default)
  )
}

/** Compiles a strict XML-like subset into a platform-neutral tree.
 * An open fence contributes only complete tags. The renderer never receives raw markup. */
export function compileMarkupUI(
  source: string,
  closed: boolean
): MarkupUI | null {
  return createMarkupUICompiler()(source, closed)
}

/** Reuses the completed tag prefix of an append-only stream. Replacements
 * (including a changed closing fence) replay through the same validator. */
export function createMarkupUICompiler(): (
  source: string,
  closed: boolean
) => MarkupUI | null {
  let parse = createParser()
  let previous = ''
  return (source, closed) => {
    if (source.length > 24_000) return null
    if (!source.startsWith(previous)) parse = createParser()
    previous = source
    return parse(source, closed)
  }
}

function createParser() {
  const nodes: MarkupUINode[] = []
  const parents: {
    type: string
    children: MarkupUINode[]
    pendingNode?: MarkupUINode
  }[] = []
  const defaults = new Map<string, number>()
  const references = new Set<string>()
  let count = 0
  let version = 0

  let cursor = 0
  let rootClosed = false
  let rejected = false
  let snapshot: MarkupUI | null = null
  let changed = false
  function reject(): null {
    rejected = true
    return null
  }

  return (source: string, closed: boolean): MarkupUI | null => {
    if (rejected) return null
    for (; cursor < source.length && !rootClosed;) {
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
        return reject()
      }
      const [, closing, name, attributes, selfClosing] = match
      const offset = cursor
      cursor = tag.lastIndex
      changed = true
      const parent = parents.at(-1)
      if (closing) {
        if (selfClosing || attributes.trim() || parent?.type !== name)
          return reject()
        if (name === 'Series' && parent.children.length === 0) return reject()
        parents.pop()
        const pending = parent.pendingNode
        if (pending) {
          if (pending.type === 'Quiz' && !validQuiz(pending)) return reject()
          if (
            (pending.type === 'Select' || pending.type === 'RadioGroup') &&
            !validSelect(pending)
          )
            return reject()
          parents.at(-1)?.children.push(pending)
        }
        if (name === 'UI') {
          rootClosed = true
          break
        }
        continue
      }
      const props = parseAttributes(attributes)
      if (!props) return reject()
      if (!parent) {
        if (
          name !== 'UI' ||
          selfClosing ||
          (props.version !== String(MARKUP_UI_VERSION) &&
            props.version !== String(MEDIA_UI_VERSION) &&
            props.version !== String(ICON_UI_VERSION) &&
            props.version !== String(SERIES_UI_VERSION) &&
            props.version !== String(COMPOSE_UI_VERSION) &&
            props.version !== String(LAYERS_UI_VERSION) &&
            props.version !== String(DATA_UI_VERSION) &&
            props.version !== String(FUNCTIONS_UI_VERSION)) ||
          Object.keys(props).length !== 1
        )
          return reject()
        version = Number(props.version)
        parents.push({ type: 'UI', children: nodes })
        continue
      }
      if (!Object.hasOwn(registry, name) || ++count > 96) return reject()
      const type = name as Tag
      if (type === 'Icon' && version < ICON_UI_VERSION) return reject()
      if (type === 'Series' && version < SERIES_UI_VERSION) return reject()
      if (compositionTags.has(type) && version < COMPOSE_UI_VERSION)
        return reject()
      if (dataTags.has(type) && version < DATA_UI_VERSION) return reject()
      const condition = props.showIf
      let predicateExpression: Expression | undefined
      if (
        version < LAYERS_UI_VERSION &&
        (layerTags.has(type) ||
          condition !== undefined ||
          (type === 'Rect' &&
            Object.keys(props).some((key) => rectStyle.has(key))))
      )
        return reject()
      if (condition !== undefined) {
        if (structuralTags.has(type) || type === 'Data') return reject()
        if (version >= DATA_UI_VERSION) {
          const parsed = parseExpression(
            condition,
            true,
            version >= FUNCTIONS_UI_VERSION
          )
          if (!parsed) return reject()
          predicateExpression = parsed
        } else {
          if (!variable.safeParse(condition).success) return reject()
          references.add(condition)
        }
        delete props.showIf
      }
      if (
        version === MARKUP_UI_VERSION &&
        (type === 'Media' || type === 'Path' || quiz.has(type))
      )
        return reject()
      if (!isChild(parent.type, type)) return reject()
      if (
        parents.some((ancestor) => ancestor.type === 'List') &&
        !isListTemplateTag(type)
      )
        return reject()
      const container =
        layout.has(type) ||
        chart.has(type) ||
        type === 'Series' ||
        type === 'Diagram' ||
        type === 'Layer' ||
        type === 'Quiz' ||
        type === 'Question' ||
        type === 'Select' ||
        type === 'RadioGroup'
      if (container === Boolean(selfClosing) || parents.length > 8)
        return reject()
      const data = registry[type].safeParse(props)
      if (!data.success) return reject()
      const node = {
        type,
        key: `tag:${offset}`,
        props: data.data,
        children: [],
        ...(predicateExpression
          ? { condition: predicateExpression }
          : condition === undefined
            ? {}
            : { showIf: condition })
      } as MarkupUINode
      if (
        node.type === 'Icon' &&
        version < FUNCTIONS_UI_VERSION &&
        !MARKUP_ICON_NAMES.some((name) => name === node.props.name)
      )
        return reject()
      if (version < FUNCTIONS_UI_VERSION) {
        const expressions =
          node.type === 'List'
            ? [node.props.where, node.props.sort, node.props.limit]
            : node.type === 'Status'
              ? [node.props.any]
              : node.type === 'Metric' ||
                  node.type === 'Point' ||
                  node.type === 'Progress'
                ? [node.props.value]
                : []
        if (expressions.some(expressionUsesFunctions)) return reject()
      }
      if (
        chart.has(parent.type) &&
        parent.children.length > 0 &&
        parent.children[0].type !== type
      )
        return reject()
      if (
        (node.type === 'Series' ||
          (node.type === 'Point' && parent.type === 'Series')) &&
        parent.children.some(
          (child) =>
            (child.type === 'Series' || child.type === 'Point') &&
            child.props.label.normalize() === node.props.label.normalize()
        )
      )
        return reject()
      if (node.type === 'Series' && parent.children.length >= 6) return reject()
      if (
        node.type === 'Slider' ||
        node.type === 'Select' ||
        node.type === 'RadioGroup' ||
        node.type === 'Toggle'
      ) {
        if (
          defaults.has(node.props.bind) ||
          (version >= DATA_UI_VERSION && node.props.bind.startsWith('row_'))
        )
          return reject()
        defaults.set(node.props.bind, node.props.default)
      }
      if (node.type === 'Point' || node.type === 'Metric') {
        for (const binding of expressionVariables(node.props.value))
          references.add(binding)
      }
      if (
        node.type === 'Quiz' ||
        node.type === 'Select' ||
        node.type === 'RadioGroup' ||
        node.type === 'List'
      ) {
        // Publish these controls once all their options are known.
        parents.push({ ...node, pendingNode: node })
      } else {
        parent.children.push(node)
        if (container) parents.push(node)
      }
    }
    if (rootClosed) {
      const tail = source.slice(cursor).trim()
      if (tail && (closed || !/^`{1,2}$/u.test(tail))) return null
    }
    if (
      closed &&
      (parents.length > 0 ||
        (version < DATA_UI_VERSION &&
          [...references].some((name) => !defaults.has(name))))
    )
      return null
    const document = { version, nodes, defaults }
    if (closed && version >= DATA_UI_VERSION && !validateDataUI(document))
      return null
    if (changed) {
      snapshot =
        nodes.length > 0
          ? {
              version,
              nodes: JSON.parse(JSON.stringify(nodes)),
              defaults: new Map(defaults)
            }
          : null
      changed = false
    }
    return snapshot
  }
}
