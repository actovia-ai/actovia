// src/main/lib/server/routes/philharmonic-tasks.test.ts
import { describe, expect, it, vi } from 'vitest'

vi.mock('electron', () => ({ app: { getPath: () => '/tmp' } }))
vi.mock('@main/lib/server/utils', () => ({
  getRequiredParam: (_c: unknown, _k: string) => 'id',
  handleDatabaseOperation: (fn: () => unknown) => fn(),
  successResponse: (_c: unknown, data: unknown, status = 200) =>
    Response.json(data, { status }),
  validateSchema: (_s: unknown, d: unknown) => d
}))
const getTaskById = vi.fn()
const restoreChatSchedule = vi.fn()
vi.mock('@main/lib/db/philharmonic-queries', () => ({
  createTask: vi.fn(),
  getActiveCronTasks: vi.fn(),
  getArchivedSchedules: vi.fn(),
  getUpcomingOneOffTasks: vi.fn(),
  getTaskById,
  updateTask: vi.fn()
}))
vi.mock('@main/lib/ai/chat-schedules', () => ({
  deleteChatSchedule: vi.fn(),
  restoreChatSchedule
}))
vi.mock('@main/lib/ai/philharmonic/scheduler', () => ({
  scheduleTask: vi.fn(),
  unscheduleTask: vi.fn()
}))
vi.mock('@main/lib/db/queries', () => ({ getChatById: vi.fn() }))
vi.mock('@main/lib/db/conversation-queries', () => ({
  getConversationById: vi.fn()
}))

const { scheduleTaskSchema } =
  await import('@main/lib/server/routes/philharmonic-tasks')
const { default: philharmonicTasks } =
  await import('@main/lib/server/routes/philharmonic-tasks')

describe('scheduleTaskSchema', () => {
  const base = {
    title: 'Weekly report',
    conversationId: '11111111-1111-1111-8111-111111111111'
  }

  it('accepts a one-off task with runAt', () => {
    const result = scheduleTaskSchema.safeParse({
      ...base,
      runAt: '2026-09-01T09:00:00.000Z'
    })
    expect(result.success).toBe(true)
  })

  it('accepts a recurring task with cronExpression', () => {
    const result = scheduleTaskSchema.safeParse({
      ...base,
      cronExpression: '0 9 * * 1'
    })
    expect(result.success).toBe(true)
  })
  it('only accepts a future deadline on recurring Chat tasks', () => {
    const task = {
      title: 'monitor',
      chatId: '22222222-2222-4222-8222-222222222222',
      cronExpression: '*/15 * * * *',
      endsAt: '2099-12-31T15:25:00+08:00'
    }
    expect(scheduleTaskSchema.safeParse(task).success).toBe(true)
    expect(
      scheduleTaskSchema.safeParse({ ...task, endsAt: '2020-01-01T00:00:00Z' })
        .success
    ).toBe(false)
    expect(
      scheduleTaskSchema.safeParse({
        ...task,
        cronExpression: null,
        runAt: '2099-01-01T00:00:00Z'
      }).success
    ).toBe(false)
  })
  it('accepts a chat target but rejects two or no execution targets', () => {
    const chatId = '22222222-2222-4222-8222-222222222222'
    expect(
      scheduleTaskSchema.safeParse({
        title: 'Report',
        chatId,
        cronExpression: '0 9 * * *'
      }).success
    ).toBe(true)
    expect(
      scheduleTaskSchema.safeParse({
        ...base,
        chatId,
        cronExpression: '0 9 * * *'
      }).success
    ).toBe(false)
    expect(
      scheduleTaskSchema.safeParse({
        title: 'Report',
        cronExpression: '0 9 * * *'
      }).success
    ).toBe(false)
  })

  it('rejects a task with both cronExpression and runAt', () => {
    const result = scheduleTaskSchema.safeParse({
      ...base,
      cronExpression: '0 9 * * 1',
      runAt: '2026-09-01T09:00:00.000Z'
    })
    expect(result.success).toBe(false)
  })

  it('rejects a task with neither cronExpression nor runAt', () => {
    const result = scheduleTaskSchema.safeParse(base)
    expect(result.success).toBe(false)
  })
})

it('routes a pending status update through Chat schedule restoration', async () => {
  getTaskById.mockResolvedValueOnce({
    conversationId: null,
    input: { kind: 'chat-schedule' }
  })
  restoreChatSchedule.mockResolvedValueOnce({ id: 'id', status: 'pending' })
  const response = await philharmonicTasks.request('/tasks/id', {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ status: 'pending' })
  })
  expect(response.status).toBe(200)
  expect(restoreChatSchedule).toHaveBeenCalledWith('id')
})
