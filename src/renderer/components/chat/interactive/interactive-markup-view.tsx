import {
  evaluateExpression,
  type MarkupUI,
  type MarkupUINode
} from '@actovia-ai/interactive-ui'
import type { WebSearchMediaResult } from '@actovia/shared/types/web-search'
import { useId, useState } from 'react'

import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'

import { InteractiveMarkupChart } from './interactive-markup-chart'
import { InteractiveMarkupDiagram } from './interactive-markup-diagram'
import { InteractiveMarkupMedia } from './interactive-markup-media'
import { InteractiveMarkupQuiz } from './interactive-markup-quiz'
import { InteractiveUIText } from './interactive-ui-view'

type UIElement<K extends MarkupUINode['type']> = Extract<
  MarkupUINode,
  { type: K }
>

const gaps = { small: 'gap-2', medium: 'gap-4', large: 'gap-6' }
const tones = {
  neutral: 'text-foreground',
  accent: 'text-primary-ink',
  positive: 'text-emerald-700 dark:text-emerald-400',
  caution: 'text-amber-800 dark:text-amber-300'
}

function formatNumber(value: number, options?: Intl.NumberFormatOptions) {
  return Number.isFinite(value)
    ? new Intl.NumberFormat(undefined, {
        maximumFractionDigits: 2,
        ...options
      }).format(value)
    : '—'
}

function Range({
  props,
  value,
  change
}: {
  props: UIElement<'Slider'>['props']
  value: number
  change: (value: number) => void
}) {
  const id = useId()
  const display = formatNumber(value) + (props.suffix ?? '')
  return (
    <div className="grid min-w-0 gap-1">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 text-sm">
        <label
          htmlFor={id}
          className="text-muted-foreground font-medium wrap-anywhere"
        >
          {props.label}
        </label>
        <span className="font-semibold tabular-nums" aria-hidden>
          {display}
        </span>
      </div>
      <input
        id={id}
        type="range"
        min={props.min}
        max={props.max}
        step={props.step}
        value={value}
        aria-valuetext={display}
        onChange={(event) => change(event.currentTarget.valueAsNumber)}
        className="accent-primary focus-visible:outline-ring h-8 w-full cursor-pointer focus-visible:rounded focus-visible:outline-2 focus-visible:outline-offset-2"
      />
    </div>
  )
}

interface UIState {
  values: ReadonlyMap<string, number>
  media: ReadonlyMap<string, WebSearchMediaResult>
  change: (name: string, value: number) => void
  reset: () => void
}

function Nodes({
  nodes,
  state,
  captionedMedia = false
}: {
  nodes: MarkupUINode[]
  state: UIState
  captionedMedia?: boolean
}) {
  // A compiled stream only appends siblings, so their position is stable.
  return nodes.map((node, index) => (
    <Element
      key={`${node.type}-${index}`}
      node={node}
      state={state}
      captionedMedia={captionedMedia}
    />
  ))
}

function Element({
  node,
  state,
  captionedMedia
}: {
  node: MarkupUINode
  state: UIState
  captionedMedia: boolean
}) {
  switch (node.type) {
    case 'Card':
      return (
        <div className="bg-card grid min-w-0 gap-4 rounded-xl border p-4">
          {node.props.title && (
            <p className="m-0 text-sm font-semibold wrap-anywhere">
              {node.props.title}
            </p>
          )}
          <Nodes nodes={node.children} state={state} />
        </div>
      )
    case 'Stack':
    case 'Row':
    case 'Grid': {
      const isMediaRow =
        node.type === 'Row' &&
        node.children.length === 2 &&
        node.children.some(
          (child) => child.type === 'Media' && child.props.size === 'compact'
        ) &&
        node.children.some(
          (child) =>
            child.type === 'Stack' &&
            child.children.some(
              (content) => content.type === 'Heading' || content.type === 'Text'
            )
        )
      return (
        <div
          data-ui-layout={node.type.toLowerCase()}
          className={cn(
            'min-w-0',
            node.type === 'Row'
              ? 'flex flex-wrap items-start [&>*]:min-w-0 [&>*]:max-w-full [&>[data-ui-layout=stack]]:flex-[1_1_8rem]'
              : 'grid',
            node.type === 'Grid' && '@sm:grid-cols-2',
            node.type === 'Grid' &&
              node.props.columns === '3' &&
              '@xl:grid-cols-3',
            isMediaRow && '[&>[data-ui-layout=stack]]:self-center',
            gaps[node.props.gap ?? 'medium']
          )}
        >
          <Nodes
            nodes={node.children}
            state={state}
            captionedMedia={isMediaRow}
          />
        </div>
      )
    }
    case 'Heading':
      return (
        <p className="m-0 text-base font-semibold wrap-anywhere">
          {node.props.text}
        </p>
      )
    case 'Text':
      return (
        <InteractiveUIText
          text={node.props.text}
          className="text-foreground/85"
        />
      )
    case 'Media': {
      const media = state.media.get(node.props.ref)
      return media ? (
        <InteractiveMarkupMedia
          media={media}
          props={node.props}
          thumbnailOnly={captionedMedia}
        />
      ) : null
    }
    case 'Divider':
      return <hr className="border-border m-0" />
    case 'Quiz':
      return <InteractiveMarkupQuiz node={node} />
    case 'Slider':
      return (
        <Range
          props={node.props}
          value={state.values.get(node.props.bind) ?? node.props.default}
          change={(value) => state.change(node.props.bind, value)}
        />
      )
    case 'Button':
      return (
        <Button
          type="button"
          variant="outline"
          className="h-auto min-h-9 w-fit max-w-full wrap-anywhere whitespace-normal"
          onClick={state.reset}
        >
          {node.props.text}
        </Button>
      )
    case 'Metric': {
      const { label, value, format, currency, suffix, tone } = node.props
      const number = evaluateExpression(value, state.values)
      return (
        <dl className="min-w-0 space-y-1">
          <dt className="text-muted-foreground text-sm wrap-anywhere">
            {label}
          </dt>
          <dd
            className={cn(
              'text-2xl font-semibold tracking-tight wrap-anywhere tabular-nums',
              tones[tone ?? 'neutral']
            )}
          >
            {formatNumber(number, {
              style: format === 'number' ? 'decimal' : (format ?? 'decimal'),
              ...(format === 'currency' ? { currency: currency ?? 'USD' } : {})
            })}
            {Number.isFinite(number) && suffix}
          </dd>
        </dl>
      )
    }
    case 'BarChart':
    case 'LineChart':
      return <InteractiveMarkupChart node={node} values={state.values} />
    case 'Diagram':
      return <InteractiveMarkupDiagram node={node} />
    default:
      return null
  }
}

export function InteractiveMarkupView({
  document,
  media
}: {
  document: MarkupUI
  media: ReadonlyMap<string, WebSearchMediaResult>
}) {
  const [overrides, setOverrides] = useState<ReadonlyMap<string, number>>(
    () => new Map()
  )
  const state: UIState = {
    values: new Map([...document.defaults, ...overrides]),
    media,
    change: (name, value) => {
      if (Number.isFinite(value))
        setOverrides((previous) => new Map(previous).set(name, value))
    },
    reset: () => setOverrides(new Map())
  }
  return (
    <section
      data-interactive="interactive-ui"
      className="@container my-[var(--md-gap)] grid min-w-0 gap-3 last:mb-0"
    >
      <Nodes nodes={document.nodes} state={state} />
    </section>
  )
}
