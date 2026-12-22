import type { Model } from '@earendil-works/pi-ai'
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('electron', () => ({ app: { getPath: () => '/tmp' } }))
vi.mock('@main/lib/logger', () => ({
  logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn(), debug: vi.fn() }
}))

// Real SQL against a real, in-memory PGlite with the shipped migrations, so
// the before/after snapshots are built from the rows the app actually stores.
vi.mock('@main/lib/db/db', async () => {
  const { drizzle } = await import('drizzle-orm/pglite')
  const { createMigratedPglite } =
    await import('../../../../helpers/migrated-pglite')
  const pglite = await createMigratedPglite('9999')
  return { pglite, db: drizzle(pglite) }
})

const mockCompleteSimple = vi.fn()
vi.mock('@main/lib/ai/kernel/models', () => ({
  getKernelModels: () => ({
    completeSimple: (...args: unknown[]) => mockCompleteSimple(...args)
  })
}))

const { logger } = await import('@main/lib/logger')
const { pglite } = await import('@main/lib/db/db')
const { createMemory, getMemoryById, restoreMemory } =
  await import('@main/lib/db/memory-queries')
const { runMemoryInstruction, LOCAL_USER_ID } =
  await import('@main/lib/ai/memory/manager')

const model = { id: 'm' } as unknown as Model<string>

/** Scripts the next `completeSimple` call to answer with this text. */
function reply(text: string) {
  mockCompleteSimple.mockResolvedValueOnce({
    content: [{ type: 'text', text }]
  })
}

afterAll(async () => {
  await pglite.close()
})

beforeEach(() => {
  vi.clearAllMocks()
})

describe('runMemoryInstruction', () => {
  it('accepts a schema-backed operation without parsing assistant prose', async () => {
    mockCompleteSimple.mockResolvedValueOnce({
      content: [
        {
          type: 'toolCall',
          name: 'submit_memory_operations',
          arguments: {
            operations: [
              {
                op: 'create',
                section: 'historical',
                key: 'Structured test',
                summary: 'Completed a migration',
                details: ['Migrated the application']
              }
            ]
          }
        }
      ]
    })
    const result = await runMemoryInstruction(
      'Remember the migration',
      null,
      model,
      'k'
    )
    expect(result.applied).toBe(1)
    expect(mockCompleteSimple.mock.calls[0][1].tools[0]).toMatchObject({
      name: 'submit_memory_operations',
      parameters: { properties: { operations: { type: 'array' } } }
    })
    expect(await getMemoryById(result.changes[0].id)).toMatchObject({
      section: 'topic',
      details: ['Migrated the application']
    })
  })

  it('grounds a chat instruction in the original user message and its reporting day', async () => {
    const chatId = crypto.randomUUID()
    const messageId = crypto.randomUUID()
    await pglite.query(
      "INSERT INTO chat (id, title) VALUES ($1, 'Memory source')",
      [chatId]
    )
    await pglite.query(
      `INSERT INTO message (id, "runId", "chatId", role, content, "createdAt")
       VALUES ($1, $1, $2, 'user', $3::jsonb, '2025-05-08 12:00:00')`,
      [
        messageId,
        chatId,
        JSON.stringify([{ type: 'text', text: 'I live in Beijing.' }])
      ]
    )
    reply(
      JSON.stringify({
        operations: [
          {
            op: 'create',
            section: 'profile',
            key: 'Source test home',
            summary: 'Current city',
            details: ['Lives in Beijing']
          }
        ]
      })
    )
    const result = await runMemoryInstruction(
      'Remember the home city',
      null,
      model,
      'k',
      { chatId, messageId }
    )
    expect(
      mockCompleteSimple.mock.calls[0][1].messages[0].content[0].text
    ).toContain('Original user message (authoritative):\nI live in Beijing.')
    expect(result.changes[0].after).toMatchObject({
      details: ['Lives in Beijing'],
      detailEvidence: [
        { detailIndex: 0, role: 'user', reportedOn: '2025-05-08' }
      ],
      references: [{ chatId, messageId, detailIndex: 0 }]
    })
  })

  it('rolls back the entire operation list if a later write fails', async () => {
    await pglite.exec(
      "ALTER TABLE memory ADD CONSTRAINT test_reject_memory CHECK (key <> 'Rejected test memory')"
    )
    try {
      reply(
        JSON.stringify({
          operations: [
            {
              op: 'create',
              section: 'topic',
              key: 'Atomic test memory',
              summary: 'First',
              details: []
            },
            {
              op: 'create',
              section: 'topic',
              key: 'Rejected test memory',
              summary: 'Second',
              details: []
            }
          ]
        })
      )
      await expect(
        runMemoryInstruction('Save both test facts', null, model, 'k')
      ).rejects.toThrow()
      const rows = await pglite.query(
        "SELECT id FROM memory WHERE key = 'Atomic test memory'"
      )
      expect(rows.rows).toEqual([])
      expect(logger.error).toHaveBeenCalledWith(
        'memory',
        'Memory instruction failed',
        expect.objectContaining({ applied: 0 })
      )
    } finally {
      await pglite.exec('ALTER TABLE memory DROP CONSTRAINT test_reject_memory')
    }
  })

  it('reports before/after for each op', async () => {
    const work = await createMemory({
      userId: LOCAL_USER_ID,
      section: 'profile',
      key: 'Work setup',
      summary: 'Uses macOS',
      details: ['MacBook'],
      source: 'explicit'
    })
    const old = await createMemory({
      userId: LOCAL_USER_ID,
      section: 'person',
      key: 'Old address',
      summary: 'Lived in Lyon',
      source: 'implicit'
    })

    reply(
      JSON.stringify({
        operations: [
          {
            op: 'update',
            id: work.id,
            section: 'profile',
            key: 'Work setup',
            summary: 'Uses Linux',
            details: ['ThinkPad']
          },
          { op: 'delete', id: old.id },
          {
            op: 'create',
            section: 'topic',
            key: 'Rust',
            summary: 'Learning Rust',
            details: []
          }
        ]
      })
    )

    const { applied, changes } = await runMemoryInstruction(
      'I use Linux now…',
      null,
      model,
      'k'
    )

    expect(applied).toBe(3)
    expect(changes[0]).toEqual({
      op: 'update',
      id: work.id,
      before: {
        section: 'profile',
        key: 'Work setup',
        summary: 'Uses macOS',
        details: ['MacBook'],
        isActive: true
      },
      after: {
        section: 'profile',
        key: 'Work setup',
        summary: 'Uses Linux',
        details: ['ThinkPad'],
        isActive: true
      }
    })
    expect(changes[1]).toEqual({
      op: 'delete',
      id: old.id,
      before: expect.objectContaining({ key: 'Old address' }),
      after: null
    })
    expect(changes[2]).toMatchObject({
      op: 'create',
      before: null,
      after: expect.objectContaining({ key: 'Rust' })
    })
    expect(await getMemoryById(changes[2].id)).not.toBeNull()
  })

  it('an instruction that needs no change returns no changes', async () => {
    reply(
      JSON.stringify({
        operations: [],
        unchanged: { reason: 'no_change_requested' }
      })
    )

    const result = await runMemoryInstruction(
      'nothing worth changing here',
      null,
      model,
      'k'
    )

    expect(result).toEqual({
      applied: 0,
      changes: [],
      unchangedReason: 'no_change_requested'
    })
  })

  it('retries an unknown id and reports failure if still invalid', async () => {
    reply(
      JSON.stringify({
        operations: [
          {
            op: 'update',
            id: 'nope',
            section: 'topic',
            key: 'X',
            summary: 'y',
            details: []
          }
        ]
      })
    )

    reply(JSON.stringify({ operations: [{ op: 'delete', id: 'nope' }] }))
    await expect(
      runMemoryInstruction('update the entry with id nope', null, model, 'k')
    ).rejects.toThrow("Couldn't interpret")
    expect(mockCompleteSimple).toHaveBeenCalledTimes(2)
  })

  it("a second update on the same id reads before from the first update's after", async () => {
    const entry = await createMemory({
      userId: LOCAL_USER_ID,
      section: 'topic',
      key: 'Rust',
      summary: 'Learning Rust',
      details: ['Reading the book'],
      source: 'explicit'
    })

    reply(
      JSON.stringify({
        operations: [
          {
            op: 'update',
            id: entry.id,
            section: 'topic',
            key: 'Rust',
            summary: 'Learning Rust — week 2',
            details: ['Built a CLI']
          },
          {
            op: 'update',
            id: entry.id,
            section: 'topic',
            key: 'Rust',
            summary: 'Learning Rust — week 3',
            details: ['Built a CLI', 'Wrote a parser']
          }
        ]
      })
    )

    const { changes } = await runMemoryInstruction(
      'update it twice',
      null,
      model,
      'k'
    )

    expect(changes).toHaveLength(2)
    expect(changes[1].before).toEqual(changes[0].after)
    expect(changes[1].after).toEqual({
      section: 'topic',
      key: 'Rust',
      summary: 'Learning Rust — week 3',
      details: ['Built a CLI', 'Wrote a parser'],
      isActive: true
    })
  })

  it("a delete after an update on the same id reads before from the update's after", async () => {
    const entry = await createMemory({
      userId: LOCAL_USER_ID,
      section: 'topic',
      key: 'Go',
      summary: 'Learning Go',
      details: [],
      source: 'explicit'
    })

    reply(
      JSON.stringify({
        operations: [
          {
            op: 'update',
            id: entry.id,
            section: 'topic',
            key: 'Go',
            summary: 'Learning Go — done with the tour',
            details: ['Finished the tour']
          },
          { op: 'delete', id: entry.id }
        ]
      })
    )

    const { changes } = await runMemoryInstruction(
      'update then delete it',
      null,
      model,
      'k'
    )

    expect(changes).toHaveLength(2)
    expect(changes[1].op).toBe('delete')
    expect(changes[1].before).toEqual(changes[0].after)
    expect(changes[1].after).toBeNull()
  })

  it('repairs a malformed response and saves a Chinese user fact', async () => {
    reply('not json')
    reply(
      JSON.stringify({
        operations: [
          {
            op: 'create',
            section: 'profile',
            key: '游戏偏好',
            summary: '塞尔达传说系列老粉',
            details: [{ text: '长期喜欢塞尔达传说系列' }]
          }
        ]
      })
    )
    const result = await runMemoryInstruction(
      '记住我是塞尔达系列老粉',
      null,
      model,
      'k'
    )
    expect(result.applied).toBe(1)
    expect(result.changes[0].after?.details).toEqual(['长期喜欢塞尔达传说系列'])
    expect(mockCompleteSimple).toHaveBeenCalledTimes(2)
  })

  it('reports an existing fact without duplicating it', async () => {
    const fields = {
      section: 'topic' as const,
      key: 'Zelda collection',
      summary: 'Collects Zelda figures',
      details: ['Collects Zelda figures']
    }
    await createMemory({ ...fields, userId: LOCAL_USER_ID, source: 'explicit' })
    reply(JSON.stringify({ operations: [{ op: 'create', ...fields }] }))
    const result = await runMemoryInstruction(
      'Remember I collect Zelda figures',
      null,
      model,
      'k'
    )
    expect(result).toEqual({
      applied: 0,
      changes: [],
      unchangedReason: 'already_saved'
    })
  })

  it('logs the provider error with the originating memory instruction context', async () => {
    const chatId = crypto.randomUUID()
    const messageId = crypto.randomUUID()
    mockCompleteSimple.mockResolvedValueOnce({
      content: [],
      stopReason: 'error',
      errorMessage: 'Rate limit exceeded'
    })
    await expect(
      runMemoryInstruction('remember a private fact', null, model, 'k', {
        chatId,
        messageId
      })
    ).rejects.toThrow('Rate limit exceeded')
    expect(logger.error).toHaveBeenCalledWith(
      'memory',
      'Memory instruction failed',
      {
        model: 'm',
        provider: undefined,
        chatId,
        messageId,
        scopeMemoryId: null,
        phase: 'interpret',
        applied: 0,
        error: expect.objectContaining({
          name: 'LlmRequestError',
          message: 'Rate limit exceeded'
        })
      }
    )
  })

  it('still throws on an unparseable reply', async () => {
    reply('not json')
    reply('still not json')

    await expect(
      runMemoryInstruction('do something', null, model, 'k')
    ).rejects.toThrow("Couldn't interpret")
    expect(logger.error).toHaveBeenCalledWith(
      'memory',
      'Memory instruction failed',
      expect.objectContaining({
        model: 'm',
        phase: 'interpret',
        applied: 0,
        error: expect.objectContaining({
          message: expect.stringContaining("Couldn't interpret")
        })
      })
    )
  })
})

describe('restoreMemory', () => {
  it('inserts under the given id and getMemoryById returns it', async () => {
    const id = crypto.randomUUID()

    await restoreMemory(
      id,
      LOCAL_USER_ID,
      {
        section: 'topic',
        key: 'Restored',
        summary: 'Back from the dead',
        details: ['a bullet'],
        isActive: true
      },
      'system'
    )

    const row = await getMemoryById(id)
    expect(row).not.toBeNull()
    expect(row?.id).toBe(id)
    expect(row?.key).toBe('Restored')
    expect(row?.details).toEqual(['a bullet'])
    expect(row?.isActive).toBe(true)
  })
})
