import type { MarkupUINode } from '@actovia-ai/interactive-ui'

const shapeColor = {
  neutral: 'text-muted-foreground',
  accent: 'text-primary-ink',
  positive: 'text-emerald-700 dark:text-emerald-400',
  caution: 'text-amber-800 dark:text-amber-300'
}

export function InteractiveMarkupDiagram({
  node
}: {
  node: Extract<MarkupUINode, { type: 'Diagram' }>
}) {
  const { label, width, height } = node.props
  return (
    <div className="max-h-96 min-w-0 overflow-auto">
      <svg
        role="img"
        aria-label={label}
        viewBox={`0 0 ${width} ${height}`}
        className="block w-full"
        style={{ minWidth: Math.ceil((width * 12) / 14) }}
      >
        <title>{label}</title>
        {node.children.map((shape, index) => {
          switch (shape.type) {
            case 'Rect': {
              const { tone, text, detail, ...dimensions } = shape.props
              const { x, y, width: boxWidth, height: boxHeight } = dimensions
              return (
                <g key={index}>
                  <rect
                    {...dimensions}
                    rx="6"
                    fill={
                      text
                        ? 'color-mix(in oklab, var(--card) 88%, currentColor)'
                        : 'currentColor'
                    }
                    fillOpacity={text ? undefined : '0.12'}
                    stroke="currentColor"
                    className={shapeColor[tone ?? 'accent']}
                  />
                  {text && boxWidth > 16 && boxHeight > 12 && (
                    <foreignObject
                      x={x + 8}
                      y={y + 4}
                      width={boxWidth - 16}
                      height={boxHeight - 8}
                    >
                      <div className="grid h-full content-center overflow-hidden text-center text-[14px] leading-none wrap-anywhere">
                        <div
                          className="line-clamp-2 font-semibold"
                          title={text}
                        >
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
                  key={index}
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
                  key={index}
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
                  key={index}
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
                  key={index}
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
        })}
      </svg>
    </div>
  )
}
