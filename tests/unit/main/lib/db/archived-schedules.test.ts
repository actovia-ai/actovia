import { afterAll, expect, it, vi } from 'vitest'

vi.mock('@main/lib/db/db', async () => {
  const { drizzle } = await import('drizzle-orm/pglite')
  const { createMigratedPglite } =
    await import('../../../helpers/migrated-pglite')
  const pglite = await createMigratedPglite('9999')
  return { pglite, db: drizzle(pglite) }
})

const { pglite } = await import('@main/lib/db/db')
const {
  getArchivedSchedules,
  archiveExpiredChatSchedules,
  updateTask,
  createTask,
  getTaskById
} = await import('@main/lib/db/philharmonic-queries')
afterAll(() => pglite.close())

it('keeps a manual cancellation when the last one-off round ends late', async () => {
  const row = await createTask({
    title: 'cancel in progress',
    status: 'running',
    runAt: new Date()
  })
  await updateTask(row.id, { status: 'cancelled' })
  await updateTask(row.id, { status: 'completed' }, 'running')
  await updateTask(row.id, { status: 'failed' }, 'running')
  expect((await getTaskById(row.id)).status).toBe('cancelled')
  await pglite.query('DELETE FROM task WHERE id = $1', [row.id])
})

it('archives only finished user schedules, newest first, without deleting their origins', async () => {
  await pglite.exec(`
    INSERT INTO task (title, status, "runAt", "cronExpression", input, "updatedAt") VALUES
    ('old', 'completed', now(), null, null, '2026-12-28'),
    ('recent', 'cancelled', null, '0 9 * * *', '{"kind":"chat-schedule","chatId":"origin"}', '2026-12-29'),
    ('manual', 'completed', null, null, null, now()),
    ('watch', 'completed', now(), null, '{"kind":"watch"}', now()),
    ('quota', 'cancelled', now(), null, '{"kind":"quota-wait"}', now()),
    ('retry', 'failed', now(), null, null, now()),
    ('live', 'pending', null, '0 * * * *', null, now())
  `)
  const rows = await getArchivedSchedules()
  expect(rows.map((row) => row.title)).toEqual(['recent', 'old'])
  expect(rows[0].input?.chatId).toBe('origin')
  await pglite.exec(`
    INSERT INTO task (title, "cronExpression", input) VALUES
    ('limited', '*/15 * * * *', '{"kind":"chat-schedule","endsAt":"2026-12-31T07:25:00.000Z"}'),
    ('extended', '*/15 * * * *', '{"kind":"chat-schedule","endsAt":"2027-01-31T07:25:00.000Z"}')
  `)
  expect(
    await archiveExpiredChatSchedules(new Date('2026-12-31T07:24:59Z'))
  ).toHaveLength(0)
  expect(
    await archiveExpiredChatSchedules(new Date('2026-12-31T07:25:00Z'))
  ).toHaveLength(1)
  expect(
    await archiveExpiredChatSchedules(new Date('2026-12-31T07:25:01Z'))
  ).toHaveLength(0)
  expect((await getArchivedSchedules()).map((row) => row.title)).toEqual([
    'limited',
    'recent',
    'old'
  ])
})
