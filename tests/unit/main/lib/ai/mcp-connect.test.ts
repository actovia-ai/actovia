// Re-review S2 N1: an MCP server whose url / args (or any secret) would not
// decrypt must never be connected — its url reads as null and its args as
// [], and connecting that used to fall back to stdio with whatever command
// the row still had (a bare interpreter reading JSON-RPC as a script, a
// shell running it as commands). The rows here come from the real decrypt
// path (fake safeStorage); the SDK transports and client are mocked, so
// nothing is ever spawned or dialled.
import { beforeEach, describe, expect, it, vi } from 'vitest'

import {
  fakeSafeStorageState,
  resetFakeSafeStorage
} from '../../../helpers/fake-safe-storage'

vi.mock('electron', async () => {
  const { fakeSafeStorage } = await import('../../../helpers/fake-safe-storage')
  return { app: { getPath: () => '/tmp' }, safeStorage: fakeSafeStorage }
})
const logged = vi.hoisted(() => ({
  info: vi.fn(),
  warn: vi.fn(),
  error: vi.fn(),
  debug: vi.fn()
}))
vi.mock('@main/lib/logger', () => ({ logger: logged }))

const transports = vi.hoisted(() => ({
  stdio: vi.fn(),
  http: vi.fn()
}))
const client = vi.hoisted(() => ({
  connect: vi.fn(async () => {}),
  listTools: vi.fn(),
  callTool: vi.fn(),
  close: vi.fn(async () => {})
}))
vi.mock('@modelcontextprotocol/sdk/client/stdio.js', () => ({
  StdioClientTransport: transports.stdio
}))
vi.mock('@modelcontextprotocol/sdk/client/streamableHttp.js', () => ({
  StreamableHTTPClientTransport: transports.http
}))
vi.mock('@modelcontextprotocol/sdk/client/auth.js', () => ({
  UnauthorizedError: class UnauthorizedError extends Error {}
}))
vi.mock('@modelcontextprotocol/sdk/client/index.js', () => ({
  Client: vi.fn().mockImplementation(function () {
    return {
      connect: (...args: unknown[]) => client.connect(...args),
      listTools: (...args: unknown[]) => client.listTools(...args),
      callTool: (...args: unknown[]) => client.callTool(...args),
      close: (...args: unknown[]) => client.close(...args)
    }
  })
}))

const rows = vi.hoisted(() => ({ list: [] as unknown[] }))
vi.mock('@main/lib/db/philharmonic-queries', () => ({
  getAllMcpServers: vi.fn(async () => rows.list),
  getMcpServersByNames: vi.fn(async (names: string[]) =>
    (rows.list as Array<{ name: string }>).filter((r) => names.includes(r.name))
  )
}))

// The OAuth store reads the DB, which isn't wired here. A remote server has no
// stored tokens in these tests.
const oauthStore = vi.hoisted(() => ({
  hasMcpOAuthTokens: vi.fn(async () => false),
  markMcpOAuthRequired: vi.fn(async () => {})
}))
vi.mock('@main/lib/ai/mcp-oauth/store', () => oauthStore)

const { decryptMcpRow, encryptMcpSecrets } =
  await import('@main/lib/secrets/at-rest')
const mcp = await import('@main/lib/ai/mcp')

let n = 0
/** A row as stored (sealed), then read back through the real decrypt. */
function stored(row: Record<string, unknown>) {
  n++
  return encryptMcpSecrets({
    id: `id-${n}`,
    name: `server-${n}`,
    description: '',
    isActive: true,
    env: null,
    headers: null,
    extraConfig: null,
    url: null,
    args: [],
    command: '',
    transportType: 'stdio',
    ...row
  } as never).sealed as Record<string, unknown>
}
const read = (sealed: Record<string, unknown>) =>
  decryptMcpRow(sealed as never).plain

beforeEach(async () => {
  resetFakeSafeStorage()
  for (const t of Object.values(transports)) t.mockClear()
  client.connect.mockReset().mockResolvedValue(undefined)
  client.listTools.mockReset().mockResolvedValue({ tools: [] })
  client.callTool.mockReset()
  client.close.mockReset().mockResolvedValue(undefined)
  oauthStore.hasMcpOAuthTokens.mockReset().mockResolvedValue(false)
  oauthStore.markMcpOAuthRequired.mockReset().mockResolvedValue(undefined)
  for (const f of Object.values(logged)) f.mockClear()
  await mcp.invalidateAllMcpCache()
})

describe('an MCP server whose stored values will not decrypt', () => {
  it('is not connected when its args are lost (bare interpreter)', async () => {
    const sealed = stored({ command: 'node', args: ['server.js', '--x'] })
    fakeSafeStorageState.machine = 'machine-B'
    rows.list = [read(sealed)]
    expect(await mcp.getMcpTools()).toEqual([])
    expect(transports.stdio).not.toHaveBeenCalled()
    expect(JSON.stringify(logged.warn.mock.calls)).toContain('args')
  })

  describe('MCP server selection by id', () => {
    it('connects only the selected active server', async () => {
      const selected = read(
        stored({
          id: 'selected-id',
          name: 'selected',
          command: 'npx',
          args: ['selected-server']
        })
      )
      const other = read(
        stored({
          id: 'other-id',
          name: 'other',
          command: 'npx',
          args: ['other-server']
        })
      )
      rows.list = [selected, other]

      const tools = await mcp.getMcpToolsByIds(['selected-id'])

      expect(tools.map((entry) => entry.mcpServerName)).toEqual(['selected'])
      expect(transports.stdio).toHaveBeenCalledTimes(1)
    })

    it('does not connect any servers for an explicit empty selection', async () => {
      rows.list = [read(stored({ command: 'npx', args: ['server'] }))]

      expect(await mcp.getMcpToolsByIds([])).toEqual([])
      expect(transports.stdio).not.toHaveBeenCalled()
    })

    it('keeps same-named server connections separate for id-scoped runs', async () => {
      rows.list = [
        read(stored({ id: 'first-id', name: 'duplicate', command: 'npx' })),
        read(stored({ id: 'second-id', name: 'duplicate', command: 'npx' }))
      ]

      await mcp.getMcpTools()
      await mcp.getMcpToolsByIds(['second-id'])

      expect(transports.stdio).toHaveBeenCalledTimes(2)
    })
  })

  it('is not connected when its url is lost, even with a stale command', async () => {
    const sealed = stored({
      transportType: 'streamable-http',
      url: 'https://mcp.example.com/sse',
      command: 'bash',
      args: ['-c', 'x']
    })
    fakeSafeStorageState.machine = 'machine-B'
    rows.list = [read(sealed)]
    expect(await mcp.getMcpTools()).toEqual([])
    expect(
      await mcp.getMcpToolsByNames([(rows.list[0] as { name: string }).name])
    ).toEqual([])
    for (const t of Object.values(transports)) expect(t).not.toHaveBeenCalled()
  })

  it('is not connected when only a header secret is lost', async () => {
    const sealed = stored({
      transportType: 'streamable-http',
      url: 'https://mcp.example.com/sse',
      headers: { Authorization: 'Bearer lost-token-00000000' }
    })
    // The url is readable (another value only would not be): lose just the header.
    const plainUrl = read(sealed).url
    fakeSafeStorageState.machine = 'machine-B'
    const row = { ...read(sealed), url: plainUrl }
    rows.list = [row]
    expect(await mcp.getMcpTools()).toEqual([])
    expect(transports.http).not.toHaveBeenCalled()
  })

  it('a readable server next to it still connects', async () => {
    const good = read(stored({ command: 'uvx', args: ['mcp-server-time'] }))
    const lost = stored({ command: 'node', args: ['s.js'] })
    fakeSafeStorageState.machine = 'machine-B'
    rows.list = [good, read(lost)]
    // `good` was decrypted before the switch, so it is intact.
    const tools = await mcp.getMcpTools()
    expect(tools.map((t) => t.mcpServerName)).toEqual([
      (good as { name: string }).name
    ])
    expect(transports.stdio).toHaveBeenCalledTimes(1)
  })
})

describe('createTransport refuses what it cannot run as configured', () => {
  const base = {
    id: 'x',
    name: 'x',
    env: null,
    headers: null,
    args: [],
    command: 'npx',
    url: null
  }

  it('never falls back to stdio for a streamable-http server without a url', async () => {
    await expect(
      mcp.createTransport({
        ...base,
        transportType: 'streamable-http'
      } as never)
    ).rejects.toThrow(/url/iu)
    expect(transports.stdio).not.toHaveBeenCalled()
  })

  it.each(['sse', 'ws'])(
    'refuses the removed or unknown %s transport',
    async (transportType) => {
      await expect(
        mcp.createTransport({ ...base, transportType } as never)
      ).rejects.toThrow(/transport/iu)
      expect(transports.stdio).not.toHaveBeenCalled()
      expect(transports.http).not.toHaveBeenCalled()
    }
  )

  it('refuses an empty stdio command', async () => {
    await expect(
      mcp.createTransport({
        ...base,
        transportType: 'stdio',
        command: '  '
      } as never)
    ).rejects.toThrow(/command/iu)
    expect(transports.stdio).not.toHaveBeenCalled()
  })

  it('builds stdio from a real command', async () => {
    await mcp.createTransport({ ...base, transportType: 'stdio' } as never)
    expect(transports.stdio).toHaveBeenCalledTimes(1)
  })

  it('uses the native HTTP transport for an `npx mcp-remote <url>` row, never stdio', async () => {
    await mcp.createTransport({
      ...base,
      transportType: 'stdio',
      command: 'npx',
      args: ['-y', 'mcp-remote', 'https://mcp.linear.app/mcp']
    } as never)
    expect(transports.http).toHaveBeenCalledTimes(1)
    expect(transports.stdio).not.toHaveBeenCalled()
    const url = transports.http.mock.calls[0][0] as URL
    expect(url.toString()).toBe('https://mcp.linear.app/mcp')
  })
})

describe('getMcpTools picks the native transport and never spawns npx', () => {
  it('probes a legacy `npx mcp-remote <url>` row over native HTTP without OAuth registration', async () => {
    rows.list = [
      read(
        stored({
          name: 'linear',
          transportType: 'stdio',
          command: 'npx',
          args: ['-y', 'mcp-remote', 'https://mcp.linear.app/mcp']
        })
      )
    ]
    await mcp.getMcpTools()
    expect(transports.stdio).not.toHaveBeenCalled()
    expect(transports.http).toHaveBeenCalledTimes(1)
    const [url, opts] = transports.http.mock.calls[0] as [
      URL,
      { authProvider?: unknown }
    ]
    expect(url.toString()).toBe('https://mcp.linear.app/mcp')
    expect(opts.authProvider).toBeUndefined()
  })

  it('attaches a refresh provider when the remote server has bound OAuth tokens', async () => {
    oauthStore.hasMcpOAuthTokens.mockResolvedValueOnce(true)
    rows.list = [
      read(
        stored({
          transportType: 'streamable-http',
          url: 'https://mcp.example.com/mcp'
        })
      )
    ]
    await mcp.getMcpTools()
    expect(transports.http).toHaveBeenCalledTimes(1)
    const opts = transports.http.mock.calls[0][1] as { authProvider?: unknown }
    expect(opts.authProvider).toBeDefined()
  })

  it('records an OAuth requirement only after the remote server challenges the connection', async () => {
    const remote = read(
      stored({
        id: 'mcp-auth-required',
        transportType: 'streamable-http',
        url: 'https://mcp.example.com/mcp'
      })
    )
    rows.list = [remote]
    client.connect.mockRejectedValueOnce(
      Object.assign(new Error('Unauthorized HTTP'), { code: 401 })
    )

    await expect(mcp.getMcpTools()).resolves.toEqual([])
    expect(oauthStore.markMcpOAuthRequired).toHaveBeenCalledWith(
      'mcp-auth-required'
    )
  })

  it('does not classify a non-authentication connection failure as an OAuth challenge', async () => {
    const remote = read(
      stored({
        id: 'mcp-open-server',
        transportType: 'streamable-http',
        url: 'https://mcp.example.com/mcp'
      })
    )
    rows.list = [remote]
    client.connect.mockRejectedValueOnce(new Error('connection refused'))

    await expect(mcp.getMcpTools()).resolves.toEqual([])
    expect(oauthStore.markMcpOAuthRequired).not.toHaveBeenCalled()
  })

  it('leaves a Bearer-header remote server untouched (no OAuth provider)', async () => {
    rows.list = [
      read(
        stored({
          transportType: 'streamable-http',
          url: 'https://mcp.example.com/mcp',
          headers: { Authorization: 'Bearer static-token-00000000' }
        })
      )
    ]
    await mcp.getMcpTools()
    expect(transports.http).toHaveBeenCalledTimes(1)
    const opts = transports.http.mock.calls[0][1] as { authProvider?: unknown }
    expect(opts.authProvider).toBeUndefined()
  })

  it('a genuine stdio server still spawns stdio', async () => {
    rows.list = [read(stored({ command: 'uvx', args: ['mcp-server-time'] }))]
    await mcp.getMcpTools()
    expect(transports.stdio).toHaveBeenCalledTimes(1)
    expect(transports.http).not.toHaveBeenCalled()
  })
})

describe('MCP tool failure logs', () => {
  async function connectTool() {
    rows.list = [read(stored({ name: 'example', command: 'test' }))]
    client.listTools.mockResolvedValue({
      tools: [{ name: 'lookup', inputSchema: { type: 'object' } }]
    })
    const [server] = await mcp.getMcpTools()
    return server.tools[0]
  }

  const call = { server: 'example', tool: 'lookup', toolCallId: 'call-1' }

  it('logs an RPC failure without logging the exception or input', async () => {
    const tool = await connectTool()
    const error = new Error('sensitive upstream message')
    client.callTool.mockRejectedValueOnce(error)
    await expect(tool.execute('call-1', { query: 'private' })).rejects.toBe(
      error
    )
    expect(logged.warn).toHaveBeenCalledExactlyOnceWith(
      'mcp',
      'MCP tool request failed',
      expect.objectContaining({ ...call, reason: 'request_failed' })
    )
    expect(JSON.stringify(logged.warn.mock.calls)).not.toContain('private')
    expect(JSON.stringify(logged.warn.mock.calls)).not.toContain(error.message)
  })

  it('logs a reported tool error without logging or altering its result', async () => {
    const tool = await connectTool()
    const result = {
      isError: true,
      content: [{ type: 'text', text: 'private error result' }]
    }
    client.callTool.mockResolvedValueOnce(result)
    await expect(tool.execute('call-1', {})).resolves.toMatchObject({
      details: result,
      isError: true
    })
    expect(logged.warn).toHaveBeenCalledExactlyOnceWith(
      'mcp',
      'MCP tool returned an error',
      call
    )
  })
})
