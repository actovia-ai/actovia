import {
  evaluateExpression,
  type MarkupUINode
} from '@actovia-ai/interactive-ui'
import { lazy, Suspense, useId } from 'react'

import type { ChartRow } from './interactive-markup-chart-plot'

const ChartPlot = lazy(() => import('./interactive-markup-chart-plot'))
const plotClass = 'aspect-auto h-44 w-full min-w-0 @sm:h-52'

const toneColors = {
  neutral: 'var(--muted-foreground)',
  accent: 'var(--primary-ink)',
  positive: 'var(--color-emerald-600)',
  caution: 'var(--color-amber-600)'
}

const seriesColors = [
  toneColors.accent,
  'var(--color-teal-600)',
  'var(--color-violet-600)',
  'var(--color-amber-600)',
  'var(--color-sky-600)',
  'var(--color-rose-600)'
]
const linePatterns = [undefined, '6 3', '2 3', '9 3', '5 2 2 2', '8 3 2 3']

const numberFormat = new Intl.NumberFormat(undefined, {
  maximumFractionDigits: 2
})

export function InteractiveMarkupChart({
  node,
  values
}: {
  node: Extract<MarkupUINode, { type: 'BarChart' | 'LineChart' }>
  values: ReadonlyMap<string, number>
}) {
  const caption = useId()
  const namedSeries = node.children.filter((child) => child.type === 'Series')
  const grouped = namedSeries.length > 0
  const series = (grouped ? namedSeries : [node]).map((item, index) => ({
    key: `series-${index}`,
    label: item.props.label,
    color:
      item.type === 'Series' && item.props.tone
        ? toneColors[item.props.tone]
        : seriesColors[index],
    dash: linePatterns[index],
    points: item.children.flatMap((point, position) => {
      if (point.type !== 'Point') return []
      const value = evaluateExpression(point.props.value, values)
      return [
        {
          ...point.props,
          value: Math.abs(value) <= Number.MAX_SAFE_INTEGER ? value : null,
          // Legacy charts allow repeated category labels.
          category: grouped ? point.props.label.normalize() : String(position)
        }
      ]
    })
  }))
  const rows = new Map<string, ChartRow>()
  const quantities: number[] = []
  for (const item of series) {
    for (const point of item.points) {
      let row = rows.get(point.category)
      if (!row) {
        row = {
          index: rows.size,
          label: point.label,
          fill: !grouped && point.tone ? toneColors[point.tone] : undefined,
          values: {}
        }
        rows.set(point.category, row)
      }
      row.values[item.key] = point.value
      if (point.value !== null) quantities.push(point.value)
    }
  }
  if (quantities.length === 0) return null

  const data = Array.from(rows.values())
  const isBar = node.type === 'BarChart'
  const minimum = Math.min(...quantities)
  const maximum = Math.max(...quantities)
  const padding = (maximum - minimum) * 0.12 || Math.abs(maximum) * 0.08 || 1
  const barMinimum = Math.min(0, minimum)
  const barMaximum = Math.max(0, maximum, isBar ? (node.props.max ?? 0) : 0)
  const domain: [number, number] = isBar
    ? [barMinimum, barMaximum === barMinimum ? 1 : barMaximum]
    : [minimum - padding, maximum + padding]
  const suffix = node.props.suffix ?? ''
  const format = (value: number) => numberFormat.format(value) + suffix

  return (
    <figure className="m-0 grid min-w-0 gap-3" aria-labelledby={caption}>
      <figcaption id={caption} className="text-sm font-semibold wrap-anywhere">
        {node.props.label}
      </figcaption>
      <Suspense fallback={<div aria-hidden="true" className={plotClass} />}>
        <ChartPlot
          caption={caption}
          className={plotClass}
          data={data}
          domain={domain}
          series={series}
          isBar={isBar}
          grouped={grouped}
          formatValue={format}
        />
      </Suspense>
      <div
        className={grouped ? 'grid gap-x-5 gap-y-3 @sm:grid-cols-2' : undefined}
      >
        {series.map(({ key, color, label, points, dash }) => (
          <div key={key} className="min-w-0">
            {grouped && (
              <p className="mb-1.5 flex items-center gap-2 text-xs font-medium wrap-anywhere">
                {isBar ? (
                  <span
                    aria-hidden="true"
                    className="size-2 shrink-0 rounded-sm"
                    style={{ backgroundColor: color }}
                  />
                ) : (
                  <svg
                    aria-hidden="true"
                    className="h-2 w-5 shrink-0"
                    viewBox="0 0 20 8"
                  >
                    <path
                      d="M1 4H19"
                      fill="none"
                      stroke={color}
                      strokeWidth="2"
                      strokeDasharray={dash}
                    />
                  </svg>
                )}
                {label}
              </p>
            )}
            <dl className="grid gap-1 text-xs">
              {points.map(
                ({ label: category, value, category: id }) =>
                  value !== null && (
                    <div key={id} className="flex justify-between gap-2">
                      <dt className="text-muted-foreground wrap-anywhere">
                        {category}
                      </dt>
                      <dd className="shrink-0 font-medium tabular-nums">
                        {format(value)}
                      </dd>
                    </div>
                  )
              )}
            </dl>
          </div>
        ))}
      </div>
    </figure>
  )
}
