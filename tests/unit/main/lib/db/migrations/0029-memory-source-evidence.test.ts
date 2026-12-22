import { randomUUID } from 'node:crypto'

import { describe, expect, it } from 'vitest'

import {
  createMigratedPglite,
  migrationFile,
  migrationSql
} from '../../../../helpers/migrated-pglite'

describe('migration 0029 — source evidence', () => {
  it('recovers provenance for linked plain facts and preserves migrated labels', async () => {
    const pg = await createMigratedPglite('0028')
    try {
      const chatId = randomUUID()
      const userId = randomUUID()
      const assistantId = randomUUID()
      const memoryId = randomUUID()
      await pg.query('INSERT INTO chat (id, title) VALUES ($1, $2)', [
        chatId,
        'Chat'
      ])
      await pg.query(
        `INSERT INTO message (id, "runId", "chatId", role, content, "createdAt") VALUES
          ($1, $1, $3, 'user', '[]', '2026-12-22 18:20:00'),
          ($2, $1, $3, 'assistant', '[]', '2026-12-22 18:21:00')`,
        [userId, assistantId, chatId]
      )
      await pg.query(
        `INSERT INTO memory (id, "userId", key, summary, details, "detailEvidence", source)
          VALUES ($1, $2, 'Example', '', $3::jsonb, $4::jsonb, 'implicit')`,
        [
          memoryId,
          randomUUID(),
          JSON.stringify([
            'Personal fact',
            'Earlier reply',
            'Unlinked fact',
            'Already migrated'
          ]),
          JSON.stringify([
            { detailIndex: 3, role: 'user', reportedOn: '2026-12-23' }
          ])
        ]
      )
      await pg.query(
        `INSERT INTO memory_reference ("memoryId", "chatId", "messageId", "detailIndex") VALUES
          ($1, $2, $3, 0), ($1, $2, $4, 0), ($1, $2, $4, 1), ($1, $2, $3, 3)`,
        [memoryId, chatId, userId, assistantId]
      )
      await pg.exec(migrationSql(migrationFile('0029')))
      expect(
        (
          await pg.query('SELECT "detailEvidence" FROM memory WHERE id = $1', [
            memoryId
          ])
        ).rows
      ).toEqual([
        {
          detailEvidence: [
            {
              detailIndex: 0,
              role: 'user',
              reportedAt: '2026-12-22T18:20:00.000Z'
            },
            {
              detailIndex: 1,
              role: 'assistant',
              reportedAt: '2026-12-22T18:21:00.000Z'
            },
            { detailIndex: 3, role: 'user', reportedOn: '2026-12-23' }
          ]
        }
      ])
    } finally {
      await pg.close()
    }
  })
})
