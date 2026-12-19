import {
  evaluateExpression,
  resolveMarkupUI,
  type MarkupUI,
  type MarkupUINode
} from '@actovia-ai/interactive-ui'
import { TEST_IDS } from '@actovia/shared/constants/test-ids'
import type { WebSearchMediaResult } from '@actovia/shared/types/web-search'
import {
  AirplaneIcon,
  Alert02Icon,
  ArrowLeft01Icon,
  ArrowRight01Icon,
  ArrowUpRight01Icon,
  BookOpen01Icon,
  Calendar03Icon,
  ChartBarLineIcon,
  CheckmarkCircle02Icon,
  CancelCircleIcon,
  Clock01Icon,
  CodeIcon,
  Database01Icon,
  Download01Icon,
  Globe02Icon,
  HotelIcon,
  InformationCircleIcon,
  Link01Icon,
  Location01Icon,
  Mail01Icon,
  Train01Icon,
  UserIcon,
  Wallet01Icon
} from '@hugeicons/core-free-icons'
import { HugeiconsIcon } from '@hugeicons/react'
import { useId, useState } from 'react'

import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Field, FieldTitle } from '@/components/ui/field'
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select'
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group'
import { Separator } from '@/components/ui/separator'
import { Slider } from '@/components/ui/slider'
import { Switch } from '@/components/ui/switch'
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
const icons = {
  plane: AirplaneIcon,
  train: Train01Icon,
  hotel: HotelIcon,
  'map-pin': Location01Icon,
  calendar: Calendar03Icon,
  clock: Clock01Icon,
  globe: Globe02Icon,
  check: CheckmarkCircle02Icon,
  alert: Alert02Icon,
  info: InformationCircleIcon,
  'arrow-left': ArrowLeft01Icon,
  'arrow-right': ArrowRight01Icon,
  'external-link': ArrowUpRight01Icon,
  download: Download01Icon,
  link: Link01Icon,
  mail: Mail01Icon,
  database: Database01Icon,
  chart: ChartBarLineIcon,
  code: CodeIcon,
  book: BookOpen01Icon,
  wallet: Wallet01Icon,
  user: UserIcon
} satisfies Record<UIElement<'Icon'>['props']['name'], typeof AirplaneIcon>
const iconSizes = { small: 16, medium: 20, large: 28 }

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
    <Field className="min-w-0 gap-0.5">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 text-sm">
        <FieldTitle id={id} className="min-w-0 wrap-anywhere">
          {props.label}
        </FieldTitle>
        <span className="font-semibold tabular-nums" aria-hidden>
          {display}
        </span>
      </div>
      <Slider
        aria-labelledby={id}
        aria-valuetext={display}
        min={props.min}
        max={props.max}
        step={props.step}
        value={value}
        onValueChange={change}
        className="[&_[data-slot=slider-track]]:bg-muted-foreground/25 [&_[data-slot=slider-control]]:min-h-8 [&_[data-slot=slider-thumb]]:size-3.5"
      />
    </Field>
  )
}

interface UIState {
  values: ReadonlyMap<string, number>
  media: ReadonlyMap<string, WebSearchMediaResult>
  change: (name: string, value: number) => void
  reset: () => void
}

function SelectInput({
  node,
  state
}: {
  node: UIElement<'Select'>
  state: UIState
}) {
  const id = useId()
  const { label, bind, default: initial } = node.props
  return (
    <Field className="min-w-0 gap-1.5">
      <FieldTitle id={id} className="text-sm wrap-anywhere">
        {label}
      </FieldTitle>
      <NativeSelect
        aria-labelledby={id}
        data-testid={TEST_IDS.chat.interactiveUi.select}
        className="max-w-full"
        value={state.values.get(bind) ?? initial}
        onChange={(event) =>
          state.change(bind, Number(event.currentTarget.value))
        }
      >
        {node.children.map(
          (child) =>
            child.type === 'Choice' && (
              <NativeSelectOption
                key={child.props.value}
                value={child.props.value}
              >
                {child.props.label}
              </NativeSelectOption>
            )
        )}
      </NativeSelect>
    </Field>
  )
}

function RadioInput({
  node,
  state
}: {
  node: UIElement<'RadioGroup'>
  state: UIState
}) {
  const id = useId()
  const { label, bind, default: initial } = node.props
  return (
    <Field className="min-w-0 gap-2">
      <FieldTitle id={id} className="text-sm wrap-anywhere">
        {label}
      </FieldTitle>
      <RadioGroup
        aria-labelledby={id}
        value={String(state.values.get(bind) ?? initial)}
        onValueChange={(value) => state.change(bind, Number(value))}
      >
        {node.children.map(
          (child) =>
            child.type === 'Choice' && (
              <label
                key={child.props.value}
                className="flex min-w-0 cursor-pointer items-center gap-2 py-1 text-sm"
              >
                <RadioGroupItem value={String(child.props.value)} />
                <span className="wrap-anywhere">{child.props.label}</span>
              </label>
            )
        )}
      </RadioGroup>
    </Field>
  )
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
  return nodes.map((node, index) =>
    !node.showIf || state.values.get(node.showIf) ? (
      <Element
        key={node.key ?? `${node.type}-${index}`}
        node={node}
        state={state}
        captionedMedia={captionedMedia}
      />
    ) : null
  )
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
    case 'Icon': {
      const { name, label, size = 'medium', tone = 'neutral' } = node.props
      return (
        <HugeiconsIcon
          icon={icons[name]}
          size={iconSizes[size]}
          className={cn('shrink-0', tones[tone])}
          role={label ? 'img' : undefined}
          aria-label={label}
          aria-hidden={label ? undefined : true}
        />
      )
    }
    case 'Card':
      return (
        <Card className="min-w-0">
          {node.props.title && (
            <CardHeader>
              <CardTitle className="font-semibold wrap-anywhere">
                {node.props.title}
              </CardTitle>
            </CardHeader>
          )}
          <CardContent className="grid min-w-0 gap-4">
            <Nodes nodes={node.children} state={state} />
          </CardContent>
        </Card>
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
      if (node.boundText)
        return (
          <p className="text-foreground/85 text-sm wrap-break-word whitespace-pre-wrap">
            {node.props.text}
          </p>
        )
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
      return <Separator />
    case 'Details':
      return (
        <details className="border-border/65 min-w-0 rounded-lg border px-3">
          <summary
            data-testid={TEST_IDS.chat.interactiveUi.details}
            className="focus-visible:ring-ring cursor-pointer rounded-md py-2 text-sm font-medium wrap-anywhere focus-visible:ring-2 focus-visible:outline-none"
          >
            {node.props.label}
          </summary>
          <div className="grid min-w-0 gap-3 pb-3">
            <Nodes nodes={node.children} state={state} />
          </div>
        </details>
      )
    case 'Quiz':
      return <InteractiveMarkupQuiz node={node} />
    case 'Select':
      return <SelectInput node={node} state={state} />
    case 'RadioGroup':
      return <RadioInput node={node} state={state} />
    case 'Progress': {
      const max = node.props.max ?? 1
      const calculated = evaluateExpression(node.props.value, state.values)
      const value = Number.isFinite(calculated)
        ? Math.min(max, Math.max(0, calculated))
        : undefined
      return (
        <div className="grid min-w-0 gap-1.5">
          <div className="text-muted-foreground flex justify-between gap-2 text-xs">
            <span>{node.props.label}</span>
            {value !== undefined && (
              <span className="tabular-nums">
                {formatNumber(value / max, { style: 'percent' })}
              </span>
            )}
          </div>
          <div
            role="progressbar"
            aria-label={node.props.label}
            aria-valuemin={0}
            aria-valuemax={max}
            aria-valuenow={value}
            className="bg-muted h-1.5 overflow-hidden rounded-full"
          >
            <div
              className={cn(
                'h-full rounded-full transition-[width] motion-reduce:transition-none',
                node.props.tone === 'positive'
                  ? 'bg-emerald-600 dark:bg-emerald-500'
                  : node.props.tone === 'caution'
                    ? 'bg-amber-600 dark:bg-amber-500'
                    : 'bg-primary'
              )}
              style={{ width: `${((value ?? 0) / max) * 100}%` }}
            />
          </div>
        </div>
      )
    }
    case 'Status':
      return (
        <div className="flex min-w-0 items-center gap-2 text-sm">
          <HugeiconsIcon
            icon={node.matched ? CheckmarkCircle02Icon : CancelCircleIcon}
            className={cn(
              'size-4 shrink-0',
              node.matched
                ? 'text-emerald-700 dark:text-emerald-400'
                : 'text-destructive'
            )}
            aria-hidden="true"
          />
          <span className="wrap-anywhere">{node.props.label}</span>
          <span className="sr-only">
            {node.matched ? node.props.present : node.props.missing}
          </span>
        </div>
      )
    case 'Toggle': {
      const { label, bind, default: initial } = node.props
      return (
        <label className="text-foreground flex min-h-8 w-fit max-w-full cursor-pointer items-center gap-3 text-sm font-medium wrap-anywhere">
          <Switch
            data-testid={TEST_IDS.chat.interactiveUi.toggle}
            checked={Boolean(state.values.get(bind) ?? initial)}
            onCheckedChange={(checked) => state.change(bind, Number(checked))}
          />
          <span>{label}</span>
        </label>
      )
    }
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
      return <InteractiveMarkupDiagram node={node} values={state.values} />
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
      <Nodes nodes={resolveMarkupUI(document, state.values)} state={state} />
    </section>
  )
}
