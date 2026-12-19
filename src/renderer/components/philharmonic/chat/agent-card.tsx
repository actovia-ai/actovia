import { IS_WEB_CLIENT } from '@actovia/shared/constants/systems'
import type { AgentCard } from '@actovia/shared/types/agents'
import { CLI_NAMES } from '@actovia/shared/types/agents'
import { CommandLineIcon, GitBranchIcon } from '@hugeicons/core-free-icons'
import { HugeiconsIcon } from '@hugeicons/react'
import { useTranslation } from 'react-i18next'

import { Button } from '@/components/ui/button'
import { Spinner } from '@/components/ui/spinner'
import { toast } from '@/components/ui/toast'
import { cardStateKey } from '@/lib/agent-card'
import { cn } from '@/lib/utils'
import {
  continueInTerminal,
  interruptAgent,
  openAgentFolder
} from '@/services/agents'

import {
  errorText,
  PermissionPrompt,
  QuestionPrompt
} from './agent-card-prompts'
import { AgentChanges, AgentToolActivity } from './agent-run-activity'
import { BubbleMarkdown } from './bubble-markdown'

const failed = (title: string) => (err: unknown) =>
  toast.add({ type: 'error', title, description: errorText(err) })

/** A coding agent's run in the group (spec §5). */
export function AgentCardView({
  card,
  messageId,
  superseded,
  fallbackText = ''
}: {
  card: AgentCard
  messageId: string
  /** A newer step of this session follows in the group: only it may go to Terminal. */
  superseded: boolean
  fallbackText?: string
}) {
  const { t } = useTranslation('philharmonic')
  const running = card.state === 'working' || card.state === 'blocked'
  const showStop = running && !card.queued
  const showTerminal = !IS_WEB_CLIENT && !running && !superseded
  const text =
    [...card.blocks, card.pending].filter((b) => b.trim()).join('\n\n') ||
    fallbackText
  const project = `${card.projectName}${card.branch ? ` · ${card.branch}` : ''}`
  const projectClass =
    'inline-flex max-w-full min-w-0 items-center gap-1.5 text-muted-foreground text-xs'
  const projectLabel = (
    <>
      {card.branch && (
        <HugeiconsIcon icon={GitBranchIcon} className="size-3.5 shrink-0" />
      )}
      <span className="truncate" dir="auto">
        {project}
      </span>
    </>
  )

  return (
    <div className="flex min-w-0 flex-col gap-3">
      <div className="border-border bg-muted/20 min-w-0 rounded-xl border">
        <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-2 px-3 py-2.5">
          <div className="bg-background text-muted-foreground border-border flex size-8 shrink-0 items-center justify-center rounded-lg border">
            <HugeiconsIcon icon={CommandLineIcon} className="size-4" />
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-foreground text-sm font-medium">
              {CLI_NAMES[card.runtime]}
            </p>
            {card.model && (
              <p
                className="text-muted-foreground truncate font-mono text-xs"
                title={card.model}
              >
                {card.model}
              </p>
            )}
          </div>
          <span
            className={cn(
              'bg-background border-border text-muted-foreground inline-flex shrink-0 items-center gap-1.5 rounded-full border px-2 py-0.5 text-xs',
              card.state === 'error' && 'text-destructive'
            )}
          >
            {card.state === 'working' && !card.queued && (
              <Spinner className="size-3" />
            )}
            {t(cardStateKey(card))}
          </span>
          <div className="flex min-w-0 basis-full items-center justify-between gap-2">
            {IS_WEB_CLIENT || !card.sessionId ? (
              <span className={projectClass} title={project}>
                {projectLabel}
              </span>
            ) : (
              <button
                type="button"
                title={project}
                className={cn(
                  projectClass,
                  'rounded-sm text-left hover:underline focus-visible:outline-ring'
                )}
                onClick={() =>
                  void openAgentFolder(card.sessionId).catch(
                    failed(t('agents.card.folderFailed'))
                  )
                }
              >
                {projectLabel}
              </button>
            )}
            {showStop && (
              <Button
                variant="outline"
                size="xs"
                className="shrink-0"
                onClick={() =>
                  void interruptAgent(card.sessionId).catch(
                    failed(t('agents.card.stopFailed'))
                  )
                }
              >
                {t('agents.card.stop')}
              </Button>
            )}
            {showTerminal && (
              <Button
                variant="ghost"
                size="xs"
                className="shrink-0"
                onClick={() =>
                  void continueInTerminal(card.sessionId, messageId).catch(
                    failed(t('agents.card.terminalFailed'))
                  )
                }
              >
                {t('agents.card.continueInTerminal')}
              </Button>
            )}
          </div>
        </div>
        <AgentChanges steps={card.steps} cwd={card.cwd} />
        {card.steps.length > 0 && (
          <AgentToolActivity
            steps={card.steps}
            cwd={card.cwd}
            active={running}
          />
        )}
      </div>

      {card.prompts.map((p) =>
        p.kind === 'permission' ? (
          <PermissionPrompt key={p.requestId} card={card} prompt={p} />
        ) : (
          <QuestionPrompt key={p.requestId} card={card} prompt={p} />
        )
      )}

      {card.error && (
        <p className="text-destructive text-xs whitespace-pre-wrap">
          {card.error}
        </p>
      )}
      {card.notices.map((n, i) => (
        // Verbatim, and a notice can repeat — the position is its identity.
        <p
          key={i}
          className="text-muted-foreground text-xs whitespace-pre-wrap"
        >
          {n}
        </p>
      ))}
      {card.continuedInTerminal && (
        <p className="text-muted-foreground text-xs">
          {t('agents.card.inTerminal')}
        </p>
      )}

      {text && <BubbleMarkdown text={text} className="text-ui" />}
    </div>
  )
}
