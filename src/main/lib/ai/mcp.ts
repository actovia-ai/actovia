import { McpTools } from '@actovia/shared/types/ai'
import type { AgentTool, AgentToolResult } from '@earendil-works/pi-agent-core'
import { UnauthorizedError } from '@modelcontextprotocol/sdk/client/auth.js'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js'
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js'
import { McpError } from '@modelcontextprotocol/sdk/types.js'
import { Type } from 'typebox'

import {
  getAllMcpServers,
  getMcpServersByNames
} from '../db/philharmonic-queries'
import type { McpServer } from '../db/schema'
import { logger } from '../logger'
import { stackFramesOf } from '../logger/record'
import { mcpDecryptFailures } from '../secrets/at-rest'
import { normalizeMcpServer } from './mcp-normalize'
import {
  connectionAuthProvider,
  isRemoteMcpServer,
  mcpOAuthFetch
} from './mcp-oauth/flow'
import type { McpOAuthProvider } from './mcp-oauth/provider'
import { hasMcpOAuthTokens, markMcpOAuthRequired } from './mcp-oauth/store'
import { prepareStdioSpawn } from './mcp-stdio-env'
import { validateToolArgs } from './utils/tool-validation'

// Cache stores tools, client, and a timestamp for TTL-based expiration.
interface CachedMcp {
  serverName: string
  tools: McpTools
  client: Client
  cachedAt: number
}
const mcpCache = new Map<string, CachedMcp>()
const CACHE_TTL_MS = 5 * 60 * 1000 // 5 minutes

function isMcpAuthenticationFailure(error: unknown) {
  return (
    error instanceof UnauthorizedError ||
    (error instanceof Error && 'code' in error && error.code === 401)
  )
}

/** Upstream error text can include request headers, URLs and response bodies. */
function mcpErrorFields(error: unknown) {
  return {
    reason: isMcpAuthenticationFailure(error)
      ? 'unauthorized'
      : 'request_failed',
    rpcCode: error instanceof McpError ? error.code : undefined,
    'exception.stacktrace': stackFramesOf(error)
  }
}

/** Close and remove a single server from cache. */
export async function invalidateMcpCache(serverName: string) {
  for (const [id, cached] of mcpCache) {
    if (cached.serverName !== serverName) continue
    cached.client.close().catch((err) => {
      logger.warn('mcp', 'Failed to close MCP client', {
        server: serverName,
        ...mcpErrorFields(err)
      })
    })
    mcpCache.delete(id)
  }
}

/** Close all connections and clear the entire cache. */
export async function invalidateAllMcpCache() {
  for (const cached of mcpCache.values()) {
    cached.client.close().catch((err) => {
      logger.warn('mcp', 'Failed to close MCP client', {
        server: cached.serverName,
        ...mcpErrorFields(err)
      })
    })
  }
  mcpCache.clear()
}

/**
 * The transport a server is configured for — and nothing else. A Streamable
 * HTTP server without a url is an error, never a stdio fallback (a stale
 * `command` left from an earlier stdio setup would be spawned); a stdio
 * server needs a command (re-review S2 N1).
 *
 * `authProvider`, when given, drives the remote server's OAuth session (it
 * reuses saved tokens and refreshes them silently). It does not open a browser
 * during a connection; the interactive flow runs from the MCP Servers screen.
 *
 * The server is `normalizeMcpServer`'d first, so a legacy `npx mcp-remote <url>`
 * stdio row is built as a native Streamable-HTTP transport — never spawned.
 * For a genuine stdio server, `prepareStdioSpawn` resolves the command on the
 * login-shell PATH on a packaged macOS/Linux run so it does not ENOENT.
 */
export async function createTransport(
  server: McpServer,
  authProvider?: McpOAuthProvider
) {
  const normalized = normalizeMcpServer(server)
  const type = normalized.transportType ?? 'stdio'
  const requestInit = normalized.headers
    ? { headers: normalized.headers as Record<string, string> }
    : undefined

  if (type === 'streamable-http') {
    if (!normalized.url?.trim()) {
      throw new Error(`MCP server "${normalized.name}" has no url`)
    }
    const url = new URL(normalized.url)
    const options = {
      authProvider,
      requestInit,
      ...(authProvider
        ? {
            fetch: mcpOAuthFetch(url, {
              serverId: normalized.id,
              resourceHeaders: requestInit?.headers,
              authProvider
            })
          }
        : {})
    }
    return new StreamableHTTPClientTransport(url, options)
  }

  if (type !== 'stdio') {
    throw new Error(`MCP server "${normalized.name}" has an unknown transport`)
  }
  if (!normalized.command?.trim()) {
    throw new Error(`MCP server "${normalized.name}" has no command`)
  }
  const plan = await prepareStdioSpawn(
    normalized.command,
    normalized.env as Record<string, string> | null
  )
  return new StdioClientTransport({
    command: plan.command,
    args: (normalized.args as string[]) ?? [],
    env: plan.env
  })
}

/** Whether a remote server's headers already carry an `Authorization` value. */
function hasAuthorizationHeader(server: McpServer): boolean {
  const headers = server.headers as Record<string, string> | null | undefined
  if (!headers) return false
  return Object.entries(headers).some(
    ([key, value]) => key.toLowerCase() === 'authorization' && !!value?.trim()
  )
}

/**
 * The active servers that can be connected as configured: one whose url,
 * args or a secret did not decrypt (another machine, a denied Keychain
 * prompt) is skipped — it stays listed for re-entry
 * (`GET /api/v1/settings/secrets-status`) until the user enters it again.
 */
function connectable(servers: McpServer[]): McpServer[] {
  return servers.filter((s) => {
    if (!s.isActive) return false
    const failed = mcpDecryptFailures(s)
    if (failed.length === 0) return true
    logger.warn(
      'mcp',
      'Skipping an MCP server whose settings did not decrypt',
      {
        server: s.name,
        fields: failed
      }
    )
    return false
  })
}

async function connectMcpServer(server: McpServer): Promise<McpTools> {
  const cached = mcpCache.get(server.id)
  if (cached && Date.now() - cached.cachedAt < CACHE_TTL_MS) {
    return cached.tools
  }
  // Expired entry — close stale connection before reconnecting
  if (cached) {
    cached.client.close().catch(() => {})
    mcpCache.delete(server.id)
  }

  // A remote server (including a legacy `npx mcp-remote <url>` row, which
  // `normalizeMcpServer` presents as Streamable-HTTP) connects through the
  // native transport. Without an existing session, probe without an OAuth
  // provider so a background tool lookup cannot register a client before a
  // real loopback callback is listening.
  const normalized = normalizeMcpServer(server)
  const canUseOAuth =
    isRemoteMcpServer(normalized) && !hasAuthorizationHeader(normalized)
  const authProvider =
    canUseOAuth && (await hasMcpOAuthTokens(normalized.id))
      ? connectionAuthProvider(normalized)
      : undefined
  const transport = await createTransport(server, authProvider)
  const client = new Client({ name: 'actovia', version: '1.0.0' })
  const toolsResult = await (async () => {
    try {
      await client.connect(transport)
      const tools = await client.listTools()
      logger.info('mcp', 'MCP server registered', {
        name: server.name,
        transport: normalized.transportType ?? 'stdio',
        toolCount: tools.tools.length
      })
      return tools
    } catch (error) {
      await client.close().catch(() => {})
      if (canUseOAuth && isMcpAuthenticationFailure(error)) {
        await markMcpOAuthRequired(normalized.id)
      }
      throw error
    }
  })()

  const agentTools: AgentTool[] = toolsResult.tools.map((mcpTool) => {
    const schema = Type.Unsafe<Record<string, unknown>>(
      (mcpTool.inputSchema as Record<string, unknown>) ?? Type.Object({})
    )

    const agentTool: AgentTool = {
      name: mcpTool.name,
      label: mcpTool.name,
      description: mcpTool.description ?? '',
      parameters: schema,
      execute: async (
        toolCallId: string,
        params: unknown,
        signal?: AbortSignal
      ): Promise<AgentToolResult<unknown>> => {
        const validatedParams = validateToolArgs(
          mcpTool.name,
          params as Record<string, unknown>,
          mcpTool.inputSchema as Record<string, unknown> | undefined
        )
        const call = { server: server.name, tool: mcpTool.name, toolCallId }
        const result = await client
          .callTool({
            name: mcpTool.name,
            arguments: validatedParams
          })
          .catch(async (error: unknown) => {
            if (!signal?.aborted) {
              logger.warn('mcp', 'MCP tool request failed', {
                ...call,
                ...mcpErrorFields(error)
              })
            }
            if (canUseOAuth && isMcpAuthenticationFailure(error)) {
              await markMcpOAuthRequired(normalized.id)
            }
            throw error
          })

        if (result.isError && !signal?.aborted) {
          logger.warn('mcp', 'MCP tool returned an error', call)
        }

        const content = result.content as Array<{
          type: string
          text?: string
          data?: string
          mimeType?: string
        }>
        const piContent = content.map((c) => {
          if (c.type === 'image' && c.data) {
            return {
              type: 'image' as const,
              data: c.data,
              mimeType: c.mimeType ?? 'image/png'
            }
          }
          return {
            type: 'text' as const,
            text: c.text ?? JSON.stringify(c)
          }
        })

        return {
          content:
            piContent.length > 0
              ? piContent
              : [{ type: 'text' as const, text: JSON.stringify(result) }],
          details: result,
          ...(result.isError === true ? { isError: true } : {})
        }
      }
    }

    return agentTool
  })

  const tools: McpTools = {
    mcpServerName: server.name,
    description: server.description || undefined,
    tools: agentTools
  }
  mcpCache.set(server.id, {
    serverName: server.name,
    tools,
    client,
    cachedAt: Date.now()
  })
  return tools
}

async function connectMcpServers(servers: McpServer[]): Promise<McpTools[]> {
  const active = connectable(servers)
  if (active.length === 0) return []

  const results = await Promise.allSettled(
    active.map((s) => connectMcpServer(s))
  )

  results.forEach((r, i) => {
    if (r.status === 'rejected') {
      logger.error('mcp', 'Failed to connect MCP server', {
        server: active[i].name,
        ...mcpErrorFields(r.reason)
      })
    }
  })

  return results
    .filter(
      (r): r is PromiseFulfilledResult<McpTools> => r.status === 'fulfilled'
    )
    .map((r) => r.value)
}

/**
 * Get MCP tools for all active servers from the registry.
 */
export async function getMcpTools(): Promise<McpTools[]> {
  return connectMcpServers(await getAllMcpServers())
}

/** Get MCP tools for selected servers, resolved by their stable registry ids. */
export async function getMcpToolsByIds(ids: string[]): Promise<McpTools[]> {
  if (ids.length === 0) return []
  const selected = new Set(ids)
  const servers = await getAllMcpServers()
  return connectMcpServers(servers.filter((server) => selected.has(server.id)))
}

/**
 * Get MCP tools filtered by server names (for department-scoped execution).
 */
export async function getMcpToolsByNames(names: string[]): Promise<McpTools[]> {
  if (names.length === 0) return []
  const servers = await getMcpServersByNames(names)
  return connectMcpServers(servers)
}
