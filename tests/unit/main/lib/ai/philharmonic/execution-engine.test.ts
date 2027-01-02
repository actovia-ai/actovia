// tests/unit/main/lib/ai/philharmonic/execution-engine.test.ts
import { beforeEach, describe, expect, it, vi } from 'vitest'

const runtimeSettings = vi.hoisted(() => ({
  maxRunning: 8,
  philharmonic: { maxRunning: 2 }
}))
vi.mock('@main/lib/agents/settings', () => ({
  agentSettings: async () => runtimeSettings
}))
let agentRow: Record<string, unknown>
const updateTask = vi.fn()
const updateTaskExecution = vi.fn()
vi.mock('@main/lib/db/philharmonic-queries', () => ({
  getAgentById: async () => agentRow,
  getTaskById: async () => ({ id: 't1', maxRetries: 1 }),
  createTaskExecution: async () => ({ id: 'exec-1' }),
  incrementTaskRetryCount: async () => 1,
  updateTask,
  updateTaskExecution
}))
vi.mock('@main/lib/logger', () => ({
  logger: { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() }
}))
const runEmployeeLoop = vi.fn()
vi.mock('@main/lib/ai/philharmonic/employee-loop', () => ({ runEmployeeLoop }))
const runAgentEmployee = vi.fn()
vi.mock('@main/lib/agents/run-agent-employee', () => ({ runAgentEmployee }))
// Retries without the real backoff.
vi.mock('@main/lib/ai/philharmonic/retry', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  DEFAULT_POLICY: { baseMs: 1, capMs: 2, maxAttempts: 3 }
}))

const { runDelegatedTask } =
  await import('@main/lib/ai/philharmonic/execution-engine')

const call = () =>
  runDelegatedTask({
    taskId: 't1',
    agentId: 'a1',
    conversationId: 'c1',
    instructions: 'do it',
    emit: vi.fn()
  })

beforeEach(() => {
  runtimeSettings.philharmonic.maxRunning = 2
  runEmployeeLoop.mockReset()
  runAgentEmployee.mockReset()
  updateTask.mockClear()
  updateTaskExecution.mockClear()
})

describe('runDelegatedTask', () => {
  it.each(['failed', 'cancelled'] as const)(
    'keeps %s CLI work out of completed tasks and preserves the output',
    async (status) => {
      agentRow = { id: 'a1', runtime: 'codex', isActive: true }
      const report = {
        output: 'Partial progress',
        messageId: 'm1',
        failure: { status, reason: 'Stopped before verification' },
        usage: { inputTokens: 100, outputTokens: 20 }
      }
      runAgentEmployee.mockResolvedValueOnce(report)
      expect(await call()).toEqual(report)
      expect(updateTaskExecution).toHaveBeenLastCalledWith(
        'exec-1',
        expect.objectContaining({
          status: 'failed',
          error: report.failure.reason,
          tokenUsage: report.usage
        })
      )
      expect(updateTask).toHaveBeenLastCalledWith(
        't1',
        expect.objectContaining({ status, output: { result: report.output } })
      )
      expect(runAgentEmployee).toHaveBeenCalledTimes(1)
    }
  )
  it('uses the Philharmonic staff limit independently of the coding CLI limit', async () => {
    runtimeSettings.philharmonic.maxRunning = 1
    agentRow = { id: 'a1', name: 'Avery', runtime: 'actovia', isActive: true }
    let finish!: (value: string) => void
    runEmployeeLoop
      .mockImplementationOnce(
        () =>
          new Promise<string>((resolve) => {
            finish = resolve
          })
      )
      .mockResolvedValue('done')
    const first = call()
    await vi.waitFor(() => expect(runEmployeeLoop).toHaveBeenCalledTimes(1))
    const second = call()
    await new Promise((resolve) => setTimeout(resolve, 10))
    expect(runEmployeeLoop).toHaveBeenCalledTimes(1)
    finish('done')
    await Promise.all([first, second])
    expect(runEmployeeLoop).toHaveBeenCalledTimes(2)
  })
  it('carries the employee question as a blocked outcome', async () => {
    agentRow = { id: 'a1', name: 'Avery', runtime: 'actovia', isActive: true }
    runEmployeeLoop.mockImplementationOnce(async ({ onBlocked }) => {
      onBlocked('Which account should I use?')
      return '[Blocked — question for PM]\nWhich account should I use?'
    })
    const outcome = await call()
    expect(outcome.blockedQuestion).toBe('Which account should I use?')
    expect(updateTask).toHaveBeenCalledWith(
      't1',
      expect.objectContaining({
        output: expect.objectContaining({
          blockedQuestion: 'Which account should I use?'
        })
      })
    )
  })
  it('runs an Actovia employee in its own loop, retrying a transient failure', async () => {
    agentRow = { id: 'a1', name: 'Avery', runtime: 'actovia', isActive: true }
    runEmployeeLoop
      .mockRejectedValueOnce(new Error('ECONNRESET'))
      .mockResolvedValueOnce('the report')
    const result = await call()
    expect(result.output).toBe('the report')
    expect(runEmployeeLoop).toHaveBeenCalledTimes(2)
    // Each attempt streams under an id of its own; the report is the last one's.
    const [first, second] = runEmployeeLoop.mock.calls.map(
      ([a]) => (a as { messageId: string }).messageId
    )
    expect(first).not.toBe(second)
    expect(result.liveMessageId).toBe(second)
    expect(runAgentEmployee).not.toHaveBeenCalled()
    expect(updateTask).toHaveBeenCalledWith(
      't1',
      expect.objectContaining({
        status: 'completed',
        output: { result: 'the report' }
      })
    )
  })

  it('gives a Claude Code employee’s step to the CLI, with the message its step saved', async () => {
    agentRow = {
      id: 'a1',
      name: 'Claude Code',
      runtime: 'claude-code',
      isActive: true
    }
    const outcome = {
      output: '[Claude Code · done]',
      messageId: 'm1'
    }
    runAgentEmployee.mockResolvedValueOnce(outcome)
    await expect(call()).resolves.toEqual(outcome)
    expect(runEmployeeLoop).not.toHaveBeenCalled()
    expect(runAgentEmployee).toHaveBeenCalledWith(
      expect.objectContaining({ taskId: 't1', instructions: 'do it' })
    )
    expect(updateTaskExecution).toHaveBeenCalledWith(
      'exec-1',
      expect.objectContaining({ status: 'completed' })
    )
  })

  it('passes the PM follow-up callback through to the CLI runner', async () => {
    agentRow = { id: 'a1', runtime: 'claude-code', isActive: true }
    runAgentEmployee.mockResolvedValueOnce({
      output: 'started',
      messageId: 'm1'
    })
    const onFollowUp = vi.fn()
    await runDelegatedTask({
      taskId: 't1',
      agentId: 'a1',
      conversationId: 'c1',
      instructions: 'background job',
      emit: vi.fn(),
      onFollowUp
    })
    expect(runAgentEmployee).toHaveBeenCalledWith(
      expect.objectContaining({ onFollowUp })
    )
  })

  // A CLI step is counted by its tokens (ISSUE-132); no money (ISSUE-235).
  it("records a CLI step's tokens and nothing else", async () => {
    agentRow = {
      id: 'a1',
      name: 'Claude Code',
      runtime: 'claude-code',
      isActive: true
    }
    runAgentEmployee.mockResolvedValueOnce({
      output: 'done',
      messageId: 'm1',
      usage: { inputTokens: 900, outputTokens: 100 }
    })
    await call()
    expect(updateTaskExecution).toHaveBeenCalledWith(
      'exec-1',
      expect.objectContaining({
        status: 'completed',
        tokenUsage: {
          inputTokens: 900,
          outputTokens: 100
        }
      })
    )
  })

  it('never retries a CLI step, even on a transient-looking failure', async () => {
    agentRow = {
      id: 'a1',
      name: 'Claude Code',
      runtime: 'claude-code',
      isActive: true
    }
    runAgentEmployee.mockRejectedValue(new Error('ECONNRESET'))
    await expect(call()).rejects.toThrow('ECONNRESET')
    expect(runAgentEmployee).toHaveBeenCalledTimes(1)
    expect(updateTask).toHaveBeenCalledWith('t1', { status: 'failed' })
  })

  it('starts no employee that is not active', async () => {
    agentRow = {
      id: 'a1',
      name: 'Claude Code',
      runtime: 'claude-code',
      isActive: false
    }
    await expect(call()).rejects.toThrow('Employee Claude Code is not active')
    expect(runAgentEmployee).not.toHaveBeenCalled()
    expect(runEmployeeLoop).not.toHaveBeenCalled()
    expect(updateTaskExecution).not.toHaveBeenCalled()
  })
})
