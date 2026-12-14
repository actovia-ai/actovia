import { createHash } from 'node:crypto'

import { TOOL_NAMES } from '@actovia/shared/constants/tool-names'
import type {
  AgentContext,
  AgentTurnContext,
  BeforeToolCallContext
} from '@earendil-works/pi-agent-core'

const readOnly = new Set<string>([
  TOOL_NAMES.grep,
  TOOL_NAMES.findFiles,
  TOOL_NAMES.listDirectory,
  TOOL_NAMES.readFile,
  TOOL_NAMES.webSearch,
  TOOL_NAMES.webFetch,
  TOOL_NAMES.listMcpTools,
  TOOL_NAMES.searchKnowledgeBase,
  'inspectWorkforce'
])

function operationKey({
  name,
  arguments: args
}: {
  name: string
  arguments: unknown
}) {
  return JSON.stringify([name, args], (_key, value: unknown) =>
    value && typeof value === 'object' && !Array.isArray(value)
      ? Object.fromEntries(
          Object.entries(value).toSorted(([a], [b]) => a.localeCompare(b))
        )
      : value
  )
}

/** Stop stalled turns, regardless of how many productive calls the task takes. */
export function progressGuard(failureLimit: number) {
  const failed = new Map<string, number>()
  const observations = new Map<string, string>()
  let stalled = 0
  let notice = ''
  let reason = ''

  return {
    get reason() {
      return reason
    },
    before({ toolCall }: BeforeToolCallContext) {
      if (reason) return { block: true, terminate: true, reason }
      if (
        failureLimit > 0 &&
        (failed.get(operationKey(toolCall)) ?? 0) >= failureLimit
      ) {
        return {
          block: true,
          reason:
            'This operation has repeatedly failed. Use another permitted approach or continue independent work. Do not bypass a permission refusal.'
        }
      }
    },
    finish({ message, toolResults }: AgentTurnContext) {
      if (reason) return { action: 'end' as const }
      if (failureLimit === 0 || !toolResults?.length) return

      const calls = new Map(
        message.content.flatMap((part) =>
          part.type === 'toolCall' ? [[part.id, part] as const] : []
        )
      )
      let advanced = false
      for (const result of toolResults) {
        const call = calls.get(result.toolCallId)
        if (!call) continue
        const key = operationKey(call)
        const details = result.details as
          | { error?: unknown; exitCode?: number }
          | undefined
        if (
          result.isError ||
          details?.error ||
          (typeof details?.exitCode === 'number' && details.exitCode !== 0)
        ) {
          failed.set(key, (failed.get(key) ?? 0) + 1)
          continue
        }
        failed.delete(key)
        const command = call.arguments.command
        const snapshot =
          (call.name === TOOL_NAMES.computerUse ||
            call.name === TOOL_NAMES.browserUse) &&
          command === 'snapshot'
        if (!snapshot && !readOnly.has(call.name)) {
          advanced = true
          continue
        }
        // Compare observable output rather than transient IDs on desktop refs.
        const output = JSON.stringify(result.content).replace(
          /@[^\s"\\]+:(e\d+)/gu,
          '@$1'
        )
        const digest = createHash('sha256').update(output).digest('hex')
        if (observations.get(key) !== digest) advanced = true
        observations.set(key, digest)
      }
      stalled = advanced ? 0 : stalled + 1
      if (stalled === failureLimit) {
        notice =
          'Recent tool turns failed or returned unchanged observations. Try a materially different permitted approach or work on an independent step. Respect permissions. If you cannot proceed, report the verified work, attempts, and exact blocker.'
      } else if (stalled >= failureLimit * 2) {
        reason =
          'Execution stopped after repeated failures or unchanged observations without progress.'
        notice = `${reason} Summarize verified progress and unfinished work. Explain the concrete blocker and request owner input only if it can unblock the work. Do not claim the task is complete.`
      }
    },
    nextTurn(context: AgentContext) {
      if (!notice) return
      const content = notice
      notice = ''
      return {
        ...(reason ? { context: { ...context, tools: [] } } : {}),
        messages: [{ role: 'system' as const, content, timestamp: Date.now() }]
      }
    }
  }
}
