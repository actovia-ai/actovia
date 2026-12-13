import type { AgentTool } from '@earendil-works/pi-agent-core'
import {
  mcpDirectory,
  mcpToolbox
} from '@main/lib/ai/calling-tools/mcp-toolbox'
import { Type } from 'typebox'
import { describe, expect, it, vi } from 'vitest'

const issue: AgentTool = {
  name: 'create_issue',
  label: 'Create issue',
  description: 'Open a GitHub issue',
  parameters: Type.Object({ title: Type.String() }),
  execute: vi.fn(async (_id, args) => ({
    content: [
      {
        type: 'text' as const,
        text: `opened ${(args as { title: string }).title}`
      }
    ],
    details: { ok: true }
  }))
}
const search: AgentTool = {
  name: 'search_code',
  label: 'Search code',
  description: 'Search a repo',
  parameters: Type.Object({ q: Type.String() }),
  execute: vi.fn(async () => ({
    content: [{ type: 'text' as const, text: 'hits' }],
    details: {}
  }))
}
const servers = [
  { mcpServerName: 'github', description: 'GitHub', tools: [issue, search] },
  { mcpServerName: 'fs', tools: [] }
]

describe('mcp toolbox', () => {
  it('lists compact summaries and fetches the full schema only by exact tool name', async () => {
    const [list] = mcpToolbox(servers)
    const r = await list.execute('t1', {})
    expect(r.details).toEqual([
      {
        server: 'github',
        tool: 'create_issue',
        description: 'Open a GitHub issue'
      },
      {
        server: 'github',
        tool: 'search_code',
        description: 'Search a repo'
      }
    ])
    expect(r.content[0]).toMatchObject({ type: 'text' })
    const exact = await list.execute('t1', {
      server: 'github',
      tool: 'search_code'
    })
    expect(exact.details).toEqual([
      expect.objectContaining({ parameters: search.parameters })
    ])
  })

  it('limits the number of summaries and the size of the system directory', async () => {
    const entries = Array.from({ length: 45 }, (_, i) => ({
      mcpServerName: `tools-${i}`,
      description: 'long description '.repeat(100),
      tools: [issue]
    }))
    const [list] = mcpToolbox(entries)
    const first = await list.execute('t', {})
    expect(first.details).toHaveLength(20)
    expect(first.content[0]).toMatchObject({
      text: expect.stringContaining('"nextCursor":20')
    })
    expect((await list.execute('t', { cursor: 40 })).details).toHaveLength(5)
    expect(mcpDirectory(entries).length).toBeLessThan(2500)
    expect(mcpDirectory(entries)).toContain('Additional servers')
  })

  it('filters by server and by substring', async () => {
    const [list] = mcpToolbox(servers)
    expect((await list.execute('t', { query: 'issue' })).details).toHaveLength(
      1
    )
    expect((await list.execute('t', { query: 'REPO' })).details).toHaveLength(1)
    expect((await list.execute('t', { server: 'fs' })).details).toHaveLength(0)
  })

  it('greps tool metadata and keeps argument schemas behind exact lookup', async () => {
    const [list] = mcpToolbox(servers)
    const result = await list.execute('t', {
      pattern: '^github\\s+SEARCH_|open a gitHub issue'
    })
    expect(result.details).toEqual([
      {
        server: 'github',
        tool: 'create_issue',
        description: 'Open a GitHub issue'
      },
      { server: 'github', tool: 'search_code', description: 'Search a repo' }
    ])
    expect((await list.execute('t', { pattern: '^no-match' })).details).toEqual(
      []
    )
    await expect(list.execute('t', { pattern: '(' })).rejects.toThrow(
      /regex parse error/u
    )
    await expect(
      list.execute('t', { pattern: 'create_.*', query: 'create' })
    ).rejects.toThrow('Choose one')
  })

  it('call_mcp_tool forwards to the named tool and returns its result unchanged', async () => {
    const [, call] = mcpToolbox(servers)
    const r = await call.execute('t2', {
      server: 'github',
      tool: 'create_issue',
      arguments: { title: 'Bug' }
    })
    expect(issue.execute).toHaveBeenCalledWith(
      't2',
      { title: 'Bug' },
      undefined,
      undefined
    )
    expect(r.content).toEqual([{ type: 'text', text: 'opened Bug' }])
    expect(r.details).toEqual({ ok: true })
  })

  it('call_mcp_tool names the problem when the server or tool is unknown', async () => {
    const [, call] = mcpToolbox(servers)
    await expect(
      call.execute('t', { server: 'nope', tool: 'x', arguments: {} })
    ).rejects.toThrow(/Unknown MCP server "nope"/u)
    await expect(
      call.execute('t', { server: 'github', tool: 'x', arguments: {} })
    ).rejects.toThrow(/no tool "x"/u)
  })

  it('the tools are named per the registry', () => {
    const [list, call] = mcpToolbox(servers)
    expect(list.name).toBe('list_mcp_tools')
    expect(call.name).toBe('call_mcp_tool')
  })

  it('the directory is one line per server', () => {
    // By name, not by when each connected: the directory is part of the
    // system prompt, which the provider caches by its exact bytes.
    expect(mcpDirectory(servers)).toBe(
      '- fs (0 tools)\n- github (2 tools): GitHub'
    )
    expect(mcpDirectory([])).toBe('')
  })
})
