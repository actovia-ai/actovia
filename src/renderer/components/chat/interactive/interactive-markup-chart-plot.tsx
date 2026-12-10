import {
  Bar,
  CartesianGrid,
  ComposedChart,
  Line,
  Rectangle,
  ReferenceLine,
  XAxis,
  YAxis
} from 'recharts'

import {
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
  type ChartConfig
} from '@/components/ui/chart'

const axisFormat = new Intl.NumberFormat(undefined, { notation: 'compact' })

export interface ChartRow {
  index: number
  label: string
  fill?: string
  values: Record<string, number | null>
}

export default function InteractiveMarkupChartPlot({
  caption,
  className,
  data,
  domain,
  series,
  isBar,
  grouped,
  formatValue
}: {
  caption: string
  className: string
  data: ChartRow[]
  domain: [number, number]
  series: {
    key: string
    label: string
    color: string
    dash: string | undefined
  }[]
  isBar: boolean
  grouped: boolean
  formatValue: (value: number) => string
}) {
  const config: ChartConfig = Object.fromEntries(
    series.map(({ key, label, color }) => [key, { label, color }])
  )
  return (
    <ChartContainer
      config={config}
      className={className}
      initialDimension={{ width: 272, height: 176 }}
    >
      <ComposedChart
        data={data}
        accessibilityLayer
        aria-labelledby={caption}
        margin={{ top: 8, right: 12, left: 4, bottom: 0 }}
      >
        <CartesianGrid vertical={false} stroke="var(--border)" />
        <XAxis
          dataKey="index"
          axisLine={false}
          tickLine={false}
          tickMargin={7}
          minTickGap={14}
          tickFormatter={(index: number) => {
            const label = Array.from(data[index]?.label ?? '')
            return label.length > 12
              ? `${label.slice(0, 11).join('')}…`
              : label.join('')
          }}
        />
        <YAxis
          width={44}
          axisLine={false}
          tickLine={false}
          tickCount={4}
          domain={domain}
          tickFormatter={(value: number) => axisFormat.format(value)}
        />
        {domain[0] <= 0 && domain[1] >= 0 && (
          <ReferenceLine
            y={0}
            stroke="var(--muted-foreground)"
            strokeOpacity={0.35}
          />
        )}
        <ChartTooltip
          isAnimationActive={false}
          cursor={
            isBar
              ? { fill: 'var(--muted)', opacity: 0.5 }
              : { stroke: 'var(--border)' }
          }
          content={
            <ChartTooltipContent
              className="max-w-56 wrap-anywhere"
              labelFormatter={(index) => data[Number(index)]?.label}
              formatter={(value, name, item) => (
                <div className="flex w-full items-start justify-between gap-3">
                  {grouped && (
                    <span className="text-muted-foreground flex min-w-0 items-baseline gap-1.5">
                      <span
                        className="size-2 shrink-0 rounded-full"
                        style={{ backgroundColor: item.color }}
                      />
                      <span>{name}</span>
                    </span>
                  )}
                  <span className="font-medium tabular-nums">
                    {typeof value === 'number' ? formatValue(value) : value}
                  </span>
                </div>
              )}
            />
          }
        />
        {series.map(({ key, label, color, dash }) =>
          isBar ? (
            <Bar
              key={key}
              dataKey={`values.${key}`}
              name={label}
              fill={`var(--color-${key})`}
              isAnimationActive={false}
              maxBarSize={40}
              shape={({ x, y, width, height, payload }) => (
                <Rectangle
                  x={x}
                  y={y}
                  width={width}
                  height={height}
                  radius={3}
                  fill={payload.fill ?? color}
                />
              )}
            />
          ) : (
            <Line
              key={key}
              dataKey={`values.${key}`}
              name={label}
              stroke={`var(--color-${key})`}
              strokeWidth={2}
              strokeDasharray={dash}
              isAnimationActive={false}
              connectNulls
              dot={{ r: 2.5, fill: `var(--color-${key})`, strokeWidth: 0 }}
              activeDot={{ r: 4 }}
            />
          )
        )}
      </ComposedChart>
    </ChartContainer>
  )
}
