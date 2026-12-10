import { describe, expect, it } from 'vitest'

import {
  createMigratedPglite,
  migrationFile,
  migrationSql
} from '../../../../helpers/migrated-pglite'

describe('migration 0026 — Streamable HTTP only', () => {
  it('moves legacy MCP SSE rows to Streamable HTTP without changing their URLs', async () => {
    const pg = await createMigratedPglite('0025')
    await pg.exec(`
      INSERT INTO mcp_server (name, "transportType", url)
      VALUES
        ('legacy', 'sse', 'https://legacy.example/mcp'),
        ('modern', 'streamable-http', 'https://modern.example/mcp'),
        ('local', 'stdio', NULL)
    `)

    await pg.exec(migrationSql(migrationFile('0026')))

    const { rows } = await pg.query<{
      name: string
      transportType: string
      url: string | null
    }>('SELECT name, "transportType", url FROM mcp_server ORDER BY name')
    expect(rows).toEqual([
      {
        name: 'legacy',
        transportType: 'streamable-http',
        url: 'https://legacy.example/mcp'
      },
      {
        name: 'local',
        transportType: 'stdio',
        url: null
      },
      {
        name: 'modern',
        transportType: 'streamable-http',
        url: 'https://modern.example/mcp'
      }
    ])
    await pg.close()
  })
})
