import {
  evaluateExpression,
  type MarkupUINode
} from '@actovia-ai/interactive-ui'
import { useId } from 'react'

import { cn } from '@/lib/utils'

const pointColors = {
  neutral: 'bg-muted-foreground',
  accent: 'bg-primary-ink',
  positive: 'bg-emerald-600 dark:bg-emerald-400',
  caution: 'bg-amber-600 dark:bg-amber-400'
}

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
  const points = node.children.flatMap((point) => {
    if (point.type !== 'Point') return []
    const value = evaluateExpression(point.props.value, values)
    return Math.abs(value) <= Number.MAX_SAFE_INTEGER
      ? [{ ...point.props, value }]
      : []
  })
  if (points.length === 0) return null
  const low = Math.min(0, ...points.map(({ value }) => value))
  const high = Math.max(
    0,
    ...points.map(({ value }) => value),
    node.type === 'BarChart' ? (node.props.max ?? 0) : 0
  )
  const span = high - low || 1
  const zero = -low / span
  return (
    <figure className="m-0 grid min-w-0 gap-3" aria-labelledby={caption}>
      <figcaption id={caption} className="text-sm font-semibold wrap-anywhere">
        {node.props.label}
      </figcaption>
      {node.type === 'LineChart' && (
        <svg
          aria-hidden="true"
          viewBox="0 0 480 140"
          className="text-primary-ink max-h-48 w-full overflow-visible"
        >
          <line
            x1="4"
            x2="476"
            y1={136 - zero * 132}
            y2={136 - zero * 132}
            className="stroke-muted-foreground/35"
          />
          <polyline
            points={points
              .map(
                ({ value }, index) =>
                  `${points.length === 1 ? 240 : 4 + (index * 472) / (points.length - 1)},${136 - ((value - low) * 132) / span}`
              )
              .join(' ')}
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinejoin="round"
            vectorEffect="non-scaling-stroke"
          />
          {points.map(({ value }, index) => (
            <circle
              key={index}
              cx={
                points.length === 1
                  ? 240
                  : 4 + (index * 472) / (points.length - 1)
              }
              cy={136 - ((value - low) * 132) / span}
              r="3.5"
              fill="currentColor"
            />
          ))}
        </svg>
      )}
      <dl
        className={cn(
          'grid gap-2 text-sm',
          node.type === 'LineChart' && '@sm:grid-cols-2'
        )}
      >
        {points.map(({ label, value, tone }, index) => (
          <div key={index} className="grid min-w-0 gap-1">
            <div className="flex flex-wrap justify-between gap-x-3">
              <dt className="text-muted-foreground wrap-anywhere">{label}</dt>
              <dd className="font-medium tabular-nums">
                {numberFormat.format(value)}
                {node.props.suffix}
              </dd>
            </div>
            {node.type === 'BarChart' && (
              <div
                aria-hidden="true"
                className="bg-muted relative h-2 overflow-hidden rounded-full"
              >
                <div
                  className={cn(
                    'absolute inset-y-0 rounded-full',
                    pointColors[tone ?? 'accent']
                  )}
                  style={{
                    insetInlineStart: `${Math.min(zero, (value - low) / span) * 100}%`,
                    width: `${Math.abs(value / span) * 100}%`
                  }}
                />
              </div>
            )}
          </div>
        ))}
      </dl>
    </figure>
  )
}
