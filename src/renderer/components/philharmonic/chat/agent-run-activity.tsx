import { TEST_IDS } from '@actovia/shared/constants/test-ids'
import type {
  AgentCardStep,
  AgentFileChange
} from '@actovia/shared/types/agents'
import {
  ArrowRight01Icon,
  Cancel01Icon,
  CommandLineIcon,
  FileEditIcon,
  Loading03Icon,
  Tick02Icon
} from '@hugeicons/core-free-icons'
import { HugeiconsIcon } from '@hugeicons/react'
import { memo, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { CodeDiff } from '@/components/markdown/code-diff'
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger
} from '@/components/ui/collapsible'
import { cliToolLabel, relativeSummary } from '@/lib/agent-card'
import { cn } from '@/lib/utils'

const SECTION_TRIGGER =
  'group flex min-h-9 w-full min-w-0 items-center gap-2 px-3 py-1.5 text-start text-xs font-medium hover:bg-muted/60 focus-visible:outline-ring focus-visible:-outline-offset-2'

function Chevron() {
  return (
    <HugeiconsIcon
      icon={ArrowRight01Icon}
      aria-hidden="true"
      className="text-muted-foreground ms-auto size-3.5 shrink-0 group-aria-expanded:rotate-90 rtl:rotate-180 rtl:group-aria-expanded:rotate-90"
    />
  )
}

function ChangedFile({ change }: { change: AgentFileChange }) {
  const { t } = useTranslation('philharmonic')
  const path = (
    <code
      dir="auto"
      className="min-w-0 flex-1 truncate font-mono"
      title={change.path}
    >
      {change.path}
    </code>
  )
  return change.patch ? (
    <Collapsible>
      <CollapsibleTrigger
        data-testid={TEST_IDS.philharmonic.codingPatch}
        className="group hover:bg-muted focus-visible:outline-ring flex min-h-8 w-full min-w-0 items-center gap-2 rounded-md px-2 text-start text-xs"
      >
        {path}
        <span className="text-muted-foreground shrink-0">
          {t('agents.card.latestPatch')}
        </span>
        <Chevron />
      </CollapsibleTrigger>
      <CollapsibleContent className="my-1.5">
        <CodeDiff source={change.patch} filePath={change.path} />
      </CollapsibleContent>
    </Collapsible>
  ) : (
    <div className="flex min-h-8 min-w-0 items-center px-2 text-xs">{path}</div>
  )
}

export const AgentChanges = memo(function AgentChanges({
  steps,
  cwd
}: {
  steps: AgentCardStep[]
  cwd: string
}) {
  const { t } = useTranslation('philharmonic')
  const files = new Map<string, AgentFileChange>()
  for (const step of steps) {
    if (step.status !== 'ok') continue
    for (const change of step.changes ?? []) {
      const path = relativeSummary(change.path, cwd)
      files.set(path, { ...change, path })
    }
  }
  if (!files.size) return null

  return (
    <Collapsible className="border-border border-t">
      <CollapsibleTrigger
        data-testid={TEST_IDS.philharmonic.codingChanges}
        className={SECTION_TRIGGER}
      >
        <HugeiconsIcon
          icon={FileEditIcon}
          className="text-muted-foreground size-4 shrink-0"
        />
        {t('agents.card.changedFiles')}
        <span className="text-muted-foreground tabular-nums">{files.size}</span>
        <Chevron />
      </CollapsibleTrigger>
      <CollapsibleContent className="px-2 pb-2">
        <ul className="min-w-0 space-y-0.5">
          {[...files.values()].map((change) => (
            <li key={change.path} className="min-w-0">
              <ChangedFile change={change} />
            </li>
          ))}
        </ul>
      </CollapsibleContent>
    </Collapsible>
  )
})

const STATUS_ICON = {
  running: Loading03Icon,
  ok: Tick02Icon,
  error: Cancel01Icon
}
const STATUS_LABEL = {
  running: 'working',
  ok: 'done',
  error: 'failed'
} as const

function ToolStep({
  step,
  cwd,
  active,
  compact = false
}: {
  step: AgentCardStep
  cwd: string
  active: boolean
  compact?: boolean
}) {
  const { t } = useTranslation('philharmonic')
  const stopped = !active && step.status === 'running'
  return (
    <div className="flex min-w-0 items-baseline gap-2 px-2 py-1 text-xs">
      <HugeiconsIcon
        aria-hidden="true"
        icon={stopped ? Cancel01Icon : STATUS_ICON[step.status]}
        className={cn(
          'text-muted-foreground size-3.5 shrink-0 self-start',
          step.status === 'running' && active && 'motion-safe:animate-spin',
          step.status === 'ok' && 'text-emerald-600 dark:text-emerald-400',
          step.status === 'error' && 'text-destructive'
        )}
      />
      <span className="sr-only">
        {t(
          `agents.card.state.${stopped ? 'stopped' : STATUS_LABEL[step.status]}`
        )}
      </span>
      <span
        className="max-w-[40%] shrink-0 truncate"
        title={cliToolLabel(step.tool)}
      >
        {cliToolLabel(step.tool)}
      </span>
      {step.summary && (
        <code
          dir="auto"
          className={cn(
            'text-muted-foreground min-w-0 font-mono',
            compact ? 'truncate' : 'wrap-anywhere'
          )}
          title={step.summary}
        >
          {relativeSummary(step.summary, cwd)}
        </code>
      )}
      {step.exitCode !== undefined && (
        <span
          className={cn(
            'text-muted-foreground ms-auto shrink-0 tabular-nums',
            step.status === 'error' && 'text-destructive'
          )}
        >
          {t('agents.card.exitCode', { code: step.exitCode })}
        </span>
      )}
    </div>
  )
}

export const AgentToolActivity = memo(function AgentToolActivity({
  steps,
  cwd,
  active
}: {
  steps: AgentCardStep[]
  cwd: string
  active: boolean
}) {
  const { t } = useTranslation('philharmonic')
  const [open, setOpen] = useState(false)
  const latest = steps.at(-1)
  return (
    <Collapsible
      open={open}
      onOpenChange={setOpen}
      className="border-border border-t"
    >
      <CollapsibleTrigger
        data-testid={TEST_IDS.philharmonic.codingActivity}
        className={cn(
          SECTION_TRIGGER,
          'rounded-b-xl aria-expanded:rounded-none'
        )}
      >
        <HugeiconsIcon
          icon={CommandLineIcon}
          className="text-muted-foreground size-4 shrink-0"
        />
        {t('agents.card.toolActivity')}
        <span className="text-muted-foreground tabular-nums">
          {steps.length}
        </span>
        <Chevron />
      </CollapsibleTrigger>
      {active && !open && latest && (
        <div className="px-2 pb-1.5">
          <ToolStep step={latest} cwd={cwd} active compact />
        </div>
      )}
      <CollapsibleContent className="px-2 pb-2">
        <ol className="min-w-0">
          {steps.map((step) => (
            <li key={step.id}>
              <ToolStep step={step} cwd={cwd} active={active} />
            </li>
          ))}
        </ol>
      </CollapsibleContent>
    </Collapsible>
  )
})
