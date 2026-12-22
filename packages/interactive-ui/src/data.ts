import {
  evaluateExpression,
  expressionVariables,
  type Expression
} from './expression'
import type { MarkupUI, MarkupUINode } from './markup'

export type DataRow = Record<string, string | number>
const MAX_ROWS = 24
const MAX_VISIBLE_ROWS = 12
const MAX_FIELDS = 12
const fieldName = /^[a-z][a-z0-9_]{0,39}$/u
const template = /\{\{row_([a-z][a-z0-9_]{0,39})\}\}/gu
const templateTags = new Set([
  'Card',
  'Stack',
  'Row',
  'Grid',
  'Details',
  'Heading',
  'Text',
  'Icon',
  'Divider',
  'Metric',
  'Progress'
])

export function isListTemplateTag(tag: string): boolean {
  return templateTags.has(tag)
}

type DataNode = Extract<MarkupUINode, { type: 'Data' }>
type ListNode = Extract<MarkupUINode, { type: 'List' }>

/** A bounded, flat table of model-supplied values. No arbitrary objects, code or remote data. */
export function parseDataRows(source: string): DataRow[] | null {
  let rows: unknown
  try {
    rows = JSON.parse(source)
  } catch {
    return null
  }
  if (!Array.isArray(rows) || rows.length === 0 || rows.length > MAX_ROWS)
    return null
  let schema: Map<string, string> | undefined
  const result: DataRow[] = []
  for (const row of rows) {
    if (!row || typeof row !== 'object' || Array.isArray(row)) return null
    const entries = Object.entries(row)
    if (!entries.length || entries.length > MAX_FIELDS) return null
    const fields = new Map<string, string>()
    const parsed: DataRow = Object.create(null)
    for (const [key, value] of entries) {
      if (
        !fieldName.test(key) ||
        key === 'constructor' ||
        key === 'prototype' ||
        key === 'rank'
      )
        return null
      if (
        !(typeof value === 'string' && value.length <= 600) &&
        !(
          typeof value === 'number' &&
          Number.isFinite(value) &&
          Math.abs(value) <= 1e9
        )
      )
        return null
      fields.set(key, typeof value)
      parsed[key] = value as string | number
    }
    if (
      schema &&
      (fields.size !== schema.size ||
        [...fields].some(([key, kind]) => schema?.get(key) !== kind))
    )
      return null
    schema = fields
    result.push(parsed)
  }
  return result
}

function tables(nodes: MarkupUINode[]) {
  const data = new Map<string, DataNode>()
  const lists = new Map<string, ListNode>()
  let valid = true
  function collect(node: MarkupUINode) {
    if (node.type === 'Data') {
      if (data.has(node.props.name)) valid = false
      data.set(node.props.name, node)
    }
    if (node.type === 'List') {
      if (lists.has(node.props.name)) valid = false
      lists.set(node.props.name, node)
    }
    node.children.forEach(collect)
  }
  nodes.forEach(collect)
  return { data, lists, valid }
}

/** Validate all references after the fence closes, using the row schema of each list. */
export function validateDataUI(document: MarkupUI): boolean {
  const { data, lists, valid } = tables(document.nodes)
  if (
    !valid ||
    data.size > 4 ||
    lists.size > 4 ||
    [...lists.keys()].some((name) => data.has(name))
  )
    return false
  if ([...document.defaults.keys()].some((name) => name.startsWith('row_')))
    return false
  function validExpression(expression: Expression | undefined, row?: DataRow) {
    return (
      !expression ||
      expressionVariables(expression).every((name) =>
        name.startsWith('row_')
          ? typeof row?.[name.slice(4)] === 'number'
          : document.defaults.has(name)
      )
    )
  }
  function validate(node: MarkupUINode, row?: DataRow): boolean {
    if (row && !isListTemplateTag(node.type)) return false
    if (!validExpression(node.condition, row)) return false
    if (node.type === 'List') {
      const example = data.get(node.props.data)?.props.rows[0]
      return (
        !!example &&
        node.children.length > 0 &&
        validExpression(node.props.where, example) &&
        validExpression(node.props.sort, example) &&
        validExpression(node.props.limit) &&
        node.children.every((child) => validate(child, { ...example, rank: 1 }))
      )
    }
    if (node.type === 'Status') {
      const source = lists.get(node.props.list)
      const example = source && data.get(source.props.data)?.props.rows[0]
      return (
        !!example && validExpression(node.props.any, { ...example, rank: 1 })
      )
    }
    if (
      (node.type === 'Point' ||
        node.type === 'Metric' ||
        node.type === 'Progress') &&
      !validExpression(node.props.value, row)
    )
      return false
    if (row) {
      for (const value of Object.values(node.props)) {
        if (
          typeof value === 'string' &&
          [...value.matchAll(template)].some(
            (match) => !Object.hasOwn(row, match[1])
          )
        )
          return false
      }
    }
    return node.children.every((child) => validate(child, row))
  }
  return (
    document.nodes.some((node) => node.type !== 'Data') &&
    document.nodes.every((node) => validate(node))
  )
}

function rowState(row: DataRow, values: ReadonlyMap<string, number>) {
  const state = new Map(values)
  for (const [key, value] of Object.entries(row))
    if (typeof value === 'number') state.set(`row_${key}`, value)
  return state
}

function truth(value: number): boolean {
  return Number.isFinite(value) && value !== 0
}

function query(
  list: ListNode,
  rows: DataRow[],
  values: ReadonlyMap<string, number>
) {
  const { where, sort, order, limit } = list.props
  const items = rows
    .map((row, index) => ({ row, index, state: rowState(row, values) }))
    .filter(({ state }) => !where || truth(evaluateExpression(where, state)))
  if (sort) {
    const ranked = items
      .map((item) => ({ ...item, score: evaluateExpression(sort, item.state) }))
      .filter(({ score }) => Number.isFinite(score))
      .sort(
        (a, b) =>
          (order === 'asc' ? a.score - b.score : b.score - a.score) ||
          a.index - b.index
      )
    items.splice(0, items.length, ...ranked)
  }
  const count = limit ? evaluateExpression(limit, values) : MAX_VISIBLE_ROWS
  return items
    .slice(
      0,
      Number.isFinite(count)
        ? Math.min(MAX_VISIBLE_ROWS, Math.max(0, Math.floor(count)))
        : 0
    )
    .map((item, index) => {
      const row = { ...item.row, rank: index + 1 }
      return { ...item, row, state: rowState(row, values) }
    })
}

/** Materialize declarative queries and conditions into native display nodes. The same evaluator is bundled on iOS. */
export function resolveMarkupUI(
  document: MarkupUI,
  values: ReadonlyMap<string, number>
): MarkupUINode[] {
  if (document.version < 7) return document.nodes
  const { data, lists } = tables(document.nodes)
  const results = new Map(
    [...lists].map(([name, list]) => [
      name,
      query(list, data.get(list.props.data)?.props.rows ?? [], values)
    ])
  )
  function render(
    node: MarkupUINode,
    row?: DataRow,
    state = values
  ): MarkupUINode[] {
    if (
      (node.showIf && !truth(state.get(node.showIf) ?? NaN)) ||
      (node.condition && !truth(evaluateExpression(node.condition, state)))
    )
      return []
    if (node.type === 'Data') return []
    if (node.type === 'List') {
      const items = results.get(node.props.name) ?? []
      const children: MarkupUINode[] = items.map((item) => ({
        type: 'Stack',
        props: { gap: 'small' },
        key: `${node.props.name}-${item.index}`,
        children: node.children.flatMap((child) =>
          render(child, item.row, item.state)
        )
      }))
      if (!children.length && node.props.empty)
        children.push({
          type: 'Text',
          props: { text: node.props.empty },
          children: []
        })
      return [
        { type: 'Stack', key: node.key, props: { gap: 'medium' }, children }
      ]
    }
    if (node.type === 'Status') {
      return [
        {
          ...node,
          matched: (results.get(node.props.list) ?? []).some((item) =>
            truth(evaluateExpression(node.props.any, item.state))
          )
        }
      ]
    }
    let props = node.props
    if (row) {
      props = Object.fromEntries(
        Object.entries(props).map(([key, value]) => [
          key,
          typeof value === 'string'
            ? value.replace(template, (_, field: string) =>
                String(row[field] ?? '')
              )
            : value
        ])
      ) as typeof props
      if (node.type === 'Metric' || node.type === 'Progress') {
        const value = evaluateExpression(node.props.value, state)
        props = {
          ...props,
          value: Number.isFinite(value) ? { number: value } : { variable: '' } // An empty name cannot reference any valid binding.
        } as typeof props
      }
    }
    return [
      {
        ...node,
        props,
        ...(row && node.type === 'Text' ? { boundText: true } : {}),
        children: node.children.flatMap((child) => render(child, row, state))
      } as MarkupUINode
    ]
  }
  return document.nodes.flatMap((node) => render(node))
}
