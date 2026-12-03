import type {
  InteractiveUIDocument,
  InteractiveUINode
} from '@actovia-ai/interactive-ui'
import { TEST_IDS } from '@actovia/shared/constants/test-ids'
import {
  AlertCircleIcon,
  CheckmarkCircle02Icon,
  InformationCircleIcon
} from '@hugeicons/core-free-icons'
import { HugeiconsIcon } from '@hugeicons/react'
import { useId, useState } from 'react'
import ReactMarkdown, { type Components } from 'react-markdown'

import { LazyLoadImage } from '@/components/markdown/lazy-load-image'
import { citationComponents } from '@/components/markdown/markdown-citations'
import { thumbnailHref } from '@/components/markdown/remote-image'
import { Alert, AlertTitle } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Item, ItemContent, ItemTitle } from '@/components/ui/item'
import { remarkPluginsStable } from '@/lib/markdown-plugins'
import { CITATION_ELEMENT } from '@/lib/remark-citations'
import { cn } from '@/lib/utils'

const textElements = [
  'p',
  'em',
  'strong',
  'del',
  'br',
  'code',
  'ul',
  'ol',
  'li',
  CITATION_ELEMENT
]

const textComponents = {
  ...citationComponents,
  p: ({ children }) => <p className="m-0 text-pretty">{children}</p>
} satisfies Components & typeof citationComponents

export function InteractiveUIText({
  text,
  className
}: {
  text?: string
  className?: string
}) {
  if (!text) return null
  return (
    <div
      className={cn(
        'text-muted-foreground space-y-1 text-sm leading-relaxed wrap-break-word [&_ol]:list-decimal [&_ol]:pl-5 [&_ul]:list-disc [&_ul]:pl-5',
        className
      )}
    >
      <ReactMarkdown
        allowedElements={textElements}
        unwrapDisallowed
        skipHtml
        remarkPlugins={remarkPluginsStable}
        components={textComponents}
      >
        {text}
      </ReactMarkdown>
    </div>
  )
}

const tones = {
  neutral: {
    text: 'text-primary-ink',
    fill: 'bg-primary-ink',
    icon: InformationCircleIcon
  },
  positive: {
    text: 'text-emerald-700 dark:text-emerald-400',
    fill: 'bg-emerald-600 dark:bg-emerald-400',
    icon: CheckmarkCircle02Icon
  },
  caution: {
    text: 'text-amber-800 dark:text-amber-300',
    fill: 'bg-amber-600 dark:bg-amber-400',
    icon: AlertCircleIcon
  }
}

type Choice = Extract<InteractiveUINode, { type: 'choice' }>

function LocalChoice({ node }: { node: Choice }) {
  const [selection, setSelection] = useState<string | null>(null)
  const option = node.options.find(({ label }) => label === selection)

  return (
    <fieldset
      data-testid={TEST_IDS.chat.interactiveUi.choice}
      className="min-w-0 space-y-2"
    >
      <legend className="mb-2 max-w-full text-sm font-semibold wrap-break-word">
        {node.prompt}
      </legend>
      <div className="flex flex-wrap gap-2">
        {node.options.map(({ label }) => (
          <Button
            key={label}
            type="button"
            variant={label === selection ? 'secondary' : 'outline'}
            aria-pressed={label === selection}
            onClick={() => setSelection(label)}
            className="h-auto min-h-9 max-w-full justify-start text-left wrap-anywhere whitespace-normal"
          >
            {label}
          </Button>
        ))}
      </div>
      <div role="status">
        <InteractiveUIText text={option?.feedback} />
      </div>
    </fieldset>
  )
}

function NodeView({
  node,
  thumbnails
}: {
  node: InteractiveUINode
  thumbnails: ReadonlySet<string> | null
}) {
  const labelId = useId()
  switch (node.type) {
    case 'row': {
      const picture =
        node.thumbnail && thumbnailHref(node.thumbnail, thumbnails)
      return (
        <Item className="flex-nowrap items-start gap-3 border-0 p-0">
          {picture && (
            <LazyLoadImage
              key={picture}
              src={picture}
              alt=""
              referrerPolicy="no-referrer"
              className="size-16 shrink-0 rounded-lg @sm:size-20"
            />
          )}
          <ItemContent className="min-w-0">
            <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
              <ItemTitle className="line-clamp-none min-w-0 font-semibold wrap-anywhere">
                {node.title}
              </ItemTitle>
              {node.badge && (
                <Badge
                  variant="secondary"
                  className="h-auto max-w-full wrap-anywhere whitespace-normal"
                >
                  {node.badge}
                </Badge>
              )}
            </div>
            <InteractiveUIText text={node.body} />
          </ItemContent>
        </Item>
      )
    }
    case 'metric':
      return (
        <div className="space-y-1">
          <dl className="space-y-0.5">
            <dt className="text-muted-foreground text-xs font-medium wrap-break-word">
              {node.label}
            </dt>
            <dd className="text-xl font-semibold tracking-tight wrap-break-word tabular-nums">
              {node.value}
            </dd>
          </dl>
          <InteractiveUIText text={node.detail} />
          <InteractiveUIText text={node.body} />
        </div>
      )
    case 'score': {
      const style = tones[node.tone ?? 'neutral']
      return (
        <div className="space-y-2">
          <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5 text-sm font-medium wrap-break-word">
            <span id={labelId}>{node.label}</span>
            <span className={cn('tabular-nums', style.text)} aria-hidden>
              {node.value} / {node.max}
            </span>
          </div>
          <meter
            className="sr-only"
            min={0}
            max={node.max}
            value={node.value}
            aria-labelledby={labelId}
            aria-valuetext={`${node.value} / ${node.max}`}
          />
          <div
            className="bg-muted h-1.5 overflow-hidden rounded-full"
            aria-hidden
          >
            <div
              className={cn('h-full rounded-full', style.fill)}
              style={{ width: `${(node.value / node.max) * 100}%` }}
            />
          </div>
          <InteractiveUIText text={node.body} />
        </div>
      )
    }
    case 'callout': {
      const style = tones[node.tone ?? 'neutral']
      return (
        <Alert
          role="note"
          className={cn(
            'bg-muted/50 border-transparent px-3 py-2.5',
            style.text
          )}
        >
          <HugeiconsIcon
            icon={style.icon}
            size={16}
            aria-hidden
            className="shrink-0"
          />
          <AlertTitle className="text-foreground wrap-anywhere">
            {node.title}
          </AlertTitle>
          <InteractiveUIText text={node.body} className="col-start-2 min-w-0" />
        </Alert>
      )
    }
    case 'choice':
      return <LocalChoice node={node} />
  }
}

export function InteractiveUIView({
  document,
  thumbnails
}: {
  document: InteractiveUIDocument
  thumbnails: ReadonlySet<string> | null
}) {
  return (
    <section
      data-interactive="interactive-ui"
      data-testid={TEST_IDS.chat.interactiveUi.block}
      className="@container my-[var(--md-gap)] min-w-0 last:mb-0"
    >
      <Card>
        <CardContent
          className={cn(
            'grid min-w-0 gap-3',
            document.layout === 'grid' && '@md:grid-cols-2'
          )}
        >
          {document.nodes.map((node) => (
            <div
              key={node.id}
              className={cn(
                'min-w-0',
                node.type !== 'metric' &&
                  node.type !== 'score' &&
                  'col-span-full'
              )}
            >
              <NodeView node={node} thumbnails={thumbnails} />
            </div>
          ))}
        </CardContent>
      </Card>
    </section>
  )
}
