import type { MarkupUINode } from '@actovia-ai/interactive-ui'

const shapeColor = {
  neutral: 'text-muted-foreground',
  accent: 'text-primary-ink',
  positive: 'text-emerald-700 dark:text-emerald-400',
  caution: 'text-amber-800 dark:text-amber-300',
  negative: 'text-destructive'
}
const strokeColor = {
  neutral: 'stroke-muted-foreground',
  accent: 'stroke-primary-ink',
  positive: 'stroke-emerald-700 dark:stroke-emerald-400',
  caution: 'stroke-amber-800 dark:stroke-amber-300',
  negative: 'stroke-destructive'
}

function DiagramShapes({
  nodes,
  values
}: {
  nodes: MarkupUINode[]
  values: ReadonlyMap<string, number>
}) {
  return nodes.map((shape, index) => {
    if (shape.showIf && !values.get(shape.showIf)) return null
    switch (shape.type) {
      case 'Layer':
        return (
          <g key={shape.key ?? index}>
            <DiagramShapes nodes={shape.children} values={values} />
          </g>
        )
      case 'Badge': {
        const { x, y, text, tone } = shape.props
        const width = Math.max(22, text.length * 10 + 10)
        return (
          <g
            key={shape.key ?? index}
            transform={`translate(${x} ${y})`}
            className={shapeColor[tone ?? 'accent']}
          >
            <rect width={width} height={16} rx={3} fill="currentColor" />
            <text
              x={width / 2}
              y={8}
              textAnchor="middle"
              dominantBaseline="central"
              className="fill-white text-[11px] font-semibold dark:fill-black"
            >
              {text}
            </text>
          </g>
        )
      }
      case 'Rect': {
        const {
          tone,
          text,
          detail,
          rx,
          stroke,
          fill,
          dash,
          opacity,
          x,
          y,
          width: boxWidth,
          height: boxHeight
        } = shape.props
        return (
          <g key={shape.key ?? index} opacity={opacity}>
            <rect
              x={x}
              y={y}
              width={boxWidth}
              height={boxHeight}
              rx={rx ?? 6}
              fill={
                fill === 'none'
                  ? 'none'
                  : text && fill === undefined
                    ? 'color-mix(in oklab, var(--card) 88%, currentColor)'
                    : 'currentColor'
              }
              fillOpacity={text || fill ? undefined : '0.12'}
              stroke="currentColor"
              strokeOpacity={0.75}
              vectorEffect="non-scaling-stroke"
              strokeDasharray={dash === 'dashed' ? '4 3' : undefined}
              className={[
                shapeColor[tone ?? 'neutral'],
                stroke && strokeColor[stroke]
              ]
                .filter(Boolean)
                .join(' ')}
            />
            {text && boxWidth > 16 && boxHeight > 12 && (
              <foreignObject
                x={x + 8}
                y={y + 4}
                width={boxWidth - 16}
                height={boxHeight - 8}
              >
                <div className="grid h-full content-center overflow-hidden text-center text-[14px] leading-tight wrap-anywhere">
                  <div className="line-clamp-2 font-semibold" title={text}>
                    {text}
                  </div>
                  {detail && (
                    <div
                      className="text-muted-foreground line-clamp-2 text-[12px]"
                      title={detail}
                    >
                      {detail}
                    </div>
                  )}
                </div>
              </foreignObject>
            )}
          </g>
        )
      }
      case 'Line': {
        const { tone, ...coordinates } = shape.props
        return (
          <line
            key={shape.key ?? index}
            {...coordinates}
            stroke="currentColor"
            vectorEffect="non-scaling-stroke"
            className={shapeColor[tone ?? 'neutral']}
          />
        )
      }
      case 'Circle': {
        const { tone, radius, cx, cy } = shape.props
        return (
          <circle
            key={shape.key ?? index}
            cx={cx}
            cy={cy}
            r={radius}
            stroke="currentColor"
            fill="currentColor"
            fillOpacity="0.12"
            className={shapeColor[tone ?? 'accent']}
          />
        )
      }
      case 'Path':
        return (
          <path
            key={shape.key ?? index}
            d={shape.props.d}
            fill={shape.props.fill === 'solid' ? 'currentColor' : 'none'}
            stroke="currentColor"
            vectorEffect="non-scaling-stroke"
            className={shapeColor[shape.props.tone ?? 'neutral']}
          />
        )
      case 'Label':
        return (
          <text
            key={shape.key ?? index}
            x={shape.props.x}
            y={shape.props.y}
            textAnchor={shape.props.anchor ?? 'middle'}
            dominantBaseline="middle"
            fill="currentColor"
            fontSize="14"
          >
            {shape.props.text}
          </text>
        )
      default:
        return null
    }
  })
}

export function InteractiveMarkupDiagram({
  node,
  values
}: {
  values: ReadonlyMap<string, number>
  node: Extract<MarkupUINode, { type: 'Diagram' }>
}) {
  const { label, width, height } = node.props
  return (
    <div className="min-w-0 overflow-auto">
      <svg
        role="img"
        aria-label={label}
        viewBox={`0 0 ${width} ${height}`}
        className="mx-auto block h-auto max-w-full"
        style={{
          width: Math.min(width, 560),
          minWidth: Math.min(Math.ceil((width * 12) / 14), 560)
        }}
      >
        <title>{label}</title>
        <DiagramShapes nodes={node.children} values={values} />
      </svg>
    </div>
  )
}
