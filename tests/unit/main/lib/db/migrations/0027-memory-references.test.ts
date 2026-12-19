import { randomUUID } from 'node:crypto'

import { describe, expect, it } from 'vitest'

import {
  createMigratedPglite,
  migrationFile,
  migrationSql
} from '../../../../helpers/migrated-pglite'

describe('migration 0027 — memory references', () => {
  it('moves verified legacy message ids into the index and strips orphan ids from visible details', async () => {
    const pg = await createMigratedPglite('0026')
    try {
      const chatId = randomUUID()
      const messageId = randomUUID()
      const memoryId = randomUUID()
      await pg.query('INSERT INTO chat (id, title) VALUES ($1, $2)', [
        chatId,
        'Original chat'
      ])
      await pg.query(
        `INSERT INTO message (id, "runId", "chatId", role, content) VALUES ($1, $1, $2, 'user', '[]')`,
        [messageId, chatId]
      )
      await pg.query(
        `INSERT INTO memory (id, "userId", key, summary, details, source) VALUES ($1, $2, 'Boots', 'Prices', $3::jsonb, 'implicit')`,
        [
          memoryId,
          randomUUID(),
          JSON.stringify([
            `[User reported · 2025-05-08 · message ${messageId}] Paid $800`,
            `[User reported · message ${randomUUID()}] Earlier fact`,
            'Unsourced detail'
          ])
        ]
      )
      await pg.exec(migrationSql(migrationFile('0027')))
      expect(
        (
          await pg.query(
            'SELECT "chatId", "messageId", "detailIndex" FROM memory_reference'
          )
        ).rows
      ).toEqual([{ chatId, messageId, detailIndex: 0 }])
      expect(
        (await pg.query('SELECT details FROM memory WHERE id = $1', [memoryId]))
          .rows
      ).toEqual([
        {
          details: [
            '[User reported · 2025-05-08] Paid $800',
            '[User reported] Earlier fact',
            'Unsourced detail'
          ]
        }
      ])
    } finally {
      await pg.close()
    }
  })
})
