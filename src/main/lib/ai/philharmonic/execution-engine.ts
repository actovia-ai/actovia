// src/main/lib/ai/philharmonic/execution-engine.ts
import { SETTING_DEFAULTS } from '@actovia/shared/constants/setting-defaults'
import { v4 as uuidV4 } from 'uuid'

import {
  runAgentEmployee,
  type DelegatedOutput
} from '../../agents/run-agent-employee'
import { agentSettings } from '../../agents/settings'
import {
  createTaskExecution,
  getAgentById,
  getTaskById,
  incrementTaskRetryCount,
  updateTask,
  updateTaskExecution
} from '../../db/philharmonic-queries'
import { logger } from '../../logger'
import type { DelegationScope } from './delegation-scope'
import { runEmployeeLoop, type SseEmitter } from './employee-loop'
import { DEFAULT_POLICY, withRetry } from './retry'
import { acquireStaffSlot } from './staff-slots'

export type { DelegatedOutput }

/**
 * Run one delegated employee task end-to-end: mark running, create the
 * execution row, run the employee loop (with transient-failure retry), mark
 * completed/failed. Returns the employee's final text output for the PM
 * to review — for a CLI employee also the message its step saved (the
 * card lives in it).
 *
 * Retry behavior (Actovia's own loop only — a CLI step is never retried: a
 * second run would redo the work):
 * - Transient errors (network / 429 / 5xx / rate-limit phrasing) retry with
 *   decorrelated jitter up to `task.maxRetries + 1` attempts total.
 * - Permanent errors throw immediately.
 * - Abort signal is honored — aborted runs never retry.
 * - Each retry increments `task.retryCount` and emits a `delegation_retry`
 *   SSE event so the UI can show a small note instead of looking frozen.
 */
const staffControllers = new Map<string, Set<AbortController>>()
export function stopStaffTasks(conversationId: string) {
  for (const controller of staffControllers.get(conversationId) ?? [])
    controller.abort()
}

type DelegationArgs = {
  taskId: string
  agentId: string
  conversationId: string
  instructions: string
  scope?: DelegationScope
  emit: SseEmitter
  signal?: AbortSignal
  onFollowUp?: (outcome: DelegatedOutput) => Promise<void>
}

export async function runDelegatedTask(
  args: DelegationArgs
): Promise<DelegatedOutput> {
  const controller = new AbortController()
  const controllers =
    staffControllers.get(args.conversationId) ?? new Set<AbortController>()
  controllers.add(controller)
  staffControllers.set(args.conversationId, controllers)
  const signal = args.signal
    ? AbortSignal.any([args.signal, controller.signal])
    : controller.signal
  let release: (() => void) | undefined
  try {
    const { philharmonic } = await agentSettings()
    release = await acquireStaffSlot(
      philharmonic?.maxRunning ?? SETTING_DEFAULTS.philharmonic.maxRunning,
      signal
    )
    return await executeDelegatedTask({ ...args, signal })
  } catch (error) {
    if (!release && signal.aborted)
      await updateTask(args.taskId, { status: 'cancelled' })
    throw error
  } finally {
    release?.()
    controllers.delete(controller)
    if (!controllers.size) staffControllers.delete(args.conversationId)
  }
}

async function executeDelegatedTask(
  args: DelegationArgs
): Promise<DelegatedOutput> {
  const { taskId, agentId, conversationId, instructions, emit, signal } = args
  const agent = await getAgentById(agentId)
  // Only an active employee runs — never one the PM model named on its own say-so.
  if (!agent?.isActive) {
    await updateTask(taskId, { status: 'failed' })
    throw new Error(`Employee ${agent?.name ?? agentId} is not active`)
  }
  if (args.scope && agent.runtime !== 'actovia') {
    await updateTask(taskId, { status: 'failed' })
    throw new Error(
      'This employee now uses a CLI runtime. Choose an Actovia employee for task-scoped access.'
    )
  }

  const taskRow = await getTaskById(taskId)
  // task.maxRetries is the number of retries beyond the first attempt.
  const maxAttempts = Math.max(1, (taskRow?.maxRetries ?? 1) + 1)
  const policy = { ...DEFAULT_POLICY, maxAttempts }

  await updateTask(taskId, { status: 'running' })
  const execution = await createTaskExecution({
    taskId,
    agentId,
    status: 'running',
    error: null,
    tokenUsage: null
  })

  // Each attempt streams a bubble of its own; the last one's id is the report's.
  let liveMessageId: string | undefined
  let blockedQuestion: string | undefined
  try {
    const outcome: DelegatedOutput =
      agent.runtime === 'actovia'
        ? {
            output: await withRetry(
              () => {
                liveMessageId = uuidV4()
                return runEmployeeLoop({
                  agent,
                  instructions,
                  scope: args.scope,
                  executionId: execution.id,
                  conversationId,
                  emit,
                  signal,
                  onBlocked: (question) => {
                    blockedQuestion = question
                  },
                  messageId: liveMessageId
                })
              },
              {
                policy,
                signal,
                onRetry: async (attempt, delayMs, err) => {
                  const message =
                    err instanceof Error ? err.message : String(err)
                  logger.warn('philharmonic', 'delegation retry', {
                    taskId,
                    attempt,
                    delayMs,
                    message
                  })
                  const retryCount = await incrementTaskRetryCount(
                    taskId
                  ).catch(() => 0)
                  emit({
                    type: 'delegation_retry',
                    conversationId,
                    taskId,
                    agentId,
                    attempt: retryCount,
                    delayMs,
                    error: message
                  })
                }
              }
            ),
            liveMessageId,
            ...(blockedQuestion ? { blockedQuestion } : {})
          }
        : await runAgentEmployee({
            agent,
            instructions,
            taskId,
            conversationId,
            emit,
            signal,
            onFollowUp: args.onFollowUp
          })
    const { output, failure } = outcome
    // Actovia's loop closes its own execution row; a CLI run leaves it to us,
    // counted by its tokens (ISSUE-132).
    if (agent.runtime !== 'actovia')
      await updateTaskExecution(execution.id, {
        // The execution table has no cancelled state. Keep cancellation
        // distinct on the task and record why the execution did not finish.
        status: failure ? 'failed' : 'completed',
        ...(failure ? { error: failure.reason } : {}),
        completedAt: new Date(),
        ...(outcome.usage
          ? {
              tokenUsage: {
                inputTokens: outcome.usage.inputTokens,
                outputTokens: outcome.usage.outputTokens
              }
            }
          : {})
      })

    await updateTask(taskId, {
      status: failure?.status ?? 'completed',
      output: {
        result: output,
        ...(outcome.blockedQuestion
          ? { blockedQuestion: outcome.blockedQuestion }
          : {})
      },
      completedAt: new Date()
    })
    return outcome
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err)
    await updateTaskExecution(execution.id, {
      status: 'failed',
      completedAt: new Date(),
      error: message
    })
    await updateTask(taskId, {
      status: signal?.aborted ? 'cancelled' : 'failed'
    })
    throw err
  }
}
