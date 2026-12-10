import { mcpRemoteBridgeUrl } from '@actovia/shared/utils/mcp-remote-bridge'

import type { McpServer } from '../db/schema'

/**
 * Migrate a legacy `mcp-remote` bridge config to a native remote server.
 *
 * A remote, HTTP-based MCP server (Linear's `https://mcp.linear.app/mcp`, any
 * Streamable-HTTP server) was commonly added before Actovia had a native
 * remote transport by running the `mcp-remote` npm bridge over stdio:
 *
 *   command = "npx", args = ["-y", "mcp-remote", "https://mcp.linear.app/mcp", …]
 *
 * That spawns `npx` as a child process — which ENOENTs in a packaged app whose
 * PATH lacks npm, and, more fundamentally, never uses Actovia's own
 * Streamable-HTTP transport + OAuth flow. This normalization rewrites such a
 * stdio row, **on read**, into an equivalent remote `streamable-http` server
 * pointing at the bridged URL, so it connects through the native transport and
 * authorizes over the built-in OAuth flow — the owner's existing "linear"
 * server starts working with no re-adding.
 *
 * It is deliberately migrate-on-read (not a DB migration): the stored row is
 * left untouched, the secret-at-rest machinery is not disturbed, and if a
 * later build changes the heuristic the stored config is still the source of
 * truth. A save through the MCP form persists whatever the UI shows.
 *
 * Only the exact `npx mcp-remote <url>` shape is matched; any other stdio
 * command (including one whose first positional argument is not an http(s)
 * URL) is returned unchanged.
 */

export { mcpRemoteBridgeUrl } from '@actovia/shared/utils/mcp-remote-bridge'

/**
 * A server row as the transport/OAuth layer should see it: a legacy
 * `npx mcp-remote <url>` stdio row is presented as a remote `streamable-http`
 * server at `<url>`; every other row is returned unchanged. Pure — never
 * mutates the input.
 */
export function normalizeMcpServer(server: McpServer): McpServer {
  const type = server.transportType ?? 'stdio'
  if (type !== 'stdio') return server
  const url = mcpRemoteBridgeUrl(server.command, server.args)
  if (!url) return server
  return {
    ...server,
    transportType: 'streamable-http',
    url,
    // The stdio fields no longer apply to the normalized view.
    command: '',
    args: []
  }
}
