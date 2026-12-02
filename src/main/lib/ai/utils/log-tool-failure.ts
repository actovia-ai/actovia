import type { AfterToolCallContext } from '@earendil-works/pi-agent-core'

import { logger } from '../../logger'

type ToolRun =
  | { runKind: 'chat'; chatId: string; runId: string }
  | { runKind: 'philharmonic-pm'; conversationId: string; messageId: string }
  | {
      runKind: 'philharmonic-employee'
      conversationId: string
      executionId: string
    }

/** The post-execution hook runs only for executed tools. Driver logs supply
 * provider diagnostics, while this record correlates the outcome with its run. */
export function logToolFailure(
  { toolCall, isError }: Pick<AfterToolCallContext, 'toolCall' | 'isError'>,
  run: ToolRun,
  signal?: AbortSignal
): void {
  if (!isError || signal?.aborted) return
  logger.warn('tools', 'Tool execution failed', {
    ...run,
    toolName: toolCall.name,
    toolCallId: toolCall.id
  })
}
