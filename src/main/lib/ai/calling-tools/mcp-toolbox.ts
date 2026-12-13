import { TOOL_NAMES } from '@actovia/shared/constants/tool-names'
import type { McpTools } from '@actovia/shared/types/ai'
import type { AgentTool } from '@earendil-works/pi-agent-core'
import { Type } from 'typebox'

import { grepLineIndexes } from './ripgrep-search'

/**
 * MCP servers are not bound tool by tool — a single server can expose 100+
 * tools and providers cap the list (OpenAI: 128), which used to mean silent
 * truncation. Two tools stand in for all of them: the model looks a tool up,
 * then calls it. The system prompt carries a one-line directory per server
 * (`mcpDirectory`) so it knows what exists and looks up details when it
 * needs them.
 */

const listSchema = Type.Object({
  server: Type.Optional(
    Type.String({ description: 'Only the tools of this server' })
  ),
  query: Type.Optional(
    Type.String({
      description: 'Case-insensitive substring of the tool name or description'
    })
  ),
  pattern: Type.Optional(
    Type.String({
      minLength: 1,
      maxLength: 256,
      description:
        'Case-insensitive ripgrep regular expression over server and tool names and descriptions'
    })
  ),
  cursor: Type.Optional(
    Type.Integer({
      minimum: 0,
      description: 'Next cursor from a previous listing with the same filters'
    })
  ),
  tool: Type.Optional(
    Type.String({
      description:
        'Exact tool name. Supply server too to fetch its complete schema.'
    })
  )
})

const PAGE_SIZE = 20
const DIRECTORY_LIMIT = 2400

function oneLine(value: string | undefined, limit: number) {
  const line = (value ?? '').replaceAll(/\s+/gu, ' ').trim()
  return line.length > limit ? `${line.slice(0, limit - 1)}…` : line
}

const callSchema = Type.Object({
  server: Type.String({ description: 'Server name, from list_mcp_tools' }),
  tool: Type.String({ description: 'Tool name, from list_mcp_tools' }),
  arguments: Type.Record(Type.String(), Type.Unknown(), {
    description: "Arguments matching the tool's parameters schema"
  })
})

/** One line per connected server: name, tool count, description. */
export function mcpDirectory(servers: McpTools[]): string {
  // By name, not by when each connected: the directory is part of the system
  // prompt, which the provider caches by its exact bytes.
  const lines: string[] = []
  let length = 0
  const sorted = servers.toSorted((a, b) =>
    a.mcpServerName < b.mcpServerName
      ? -1
      : a.mcpServerName > b.mcpServerName
        ? 1
        : 0
  )
  for (const server of sorted) {
    const description = oneLine(server.description, 160)
    const line =
      `- ${oneLine(server.mcpServerName, 96)} (${server.tools.length} tools)` +
      (description ? `: ${description}` : '')
    if (length + line.length + 1 > DIRECTORY_LIMIT) {
      lines.push('Additional servers are available via list_mcp_tools.')
      break
    }
    lines.push(line)
    length += line.length + 1
  }
  return lines.join('\n')
}

export function mcpToolbox(servers: McpTools[]): [AgentTool, AgentTool] {
  const list: AgentTool<typeof listSchema> = {
    name: TOOL_NAMES.listMcpTools,
    label: 'List MCP tools',
    description:
      'Search connected MCP tools by server, a literal query or a ripgrep pattern. Returns a page of ' +
      'names and short descriptions. Use the nextCursor for more results or filter ' +
      'the search. Specify both server and exact tool to get its argument schema.',
    parameters: listSchema,
    execute: async (
      _toolCallId,
      { server, query, pattern, cursor = 0, tool },
      signal
    ) => {
      if (tool && !server)
        throw new Error('Specify a server with the exact tool name.')
      if (pattern && (query?.trim() || tool))
        throw new Error('Choose one of query, pattern or exact tool lookup.')
      const q = query?.trim().toLowerCase()
      const candidates = servers
        .filter((entry) => !server || entry.mcpServerName === server)
        .flatMap((entry) =>
          entry.tools.flatMap((candidate) => {
            if (tool && candidate.name !== tool) return []
            const fields = [
              entry.mcpServerName,
              candidate.name,
              candidate.description,
              entry.description
            ]
            if (
              !tool &&
              q &&
              !fields.some((value) => value?.toLowerCase().includes(q))
            )
              return []
            return [{ server: entry.mcpServerName, candidate, fields }]
          })
        )
      const matches = pattern
        ? await grepLineIndexes(
            candidates.map(({ fields }) =>
              fields.map((value) => oneLine(value, 1000)).join('\t')
            ),
            pattern,
            signal
          ).then((indexes) =>
            candidates.filter((_, index) => indexes.has(index))
          )
        : candidates
      const details = matches
        .slice(cursor, cursor + PAGE_SIZE)
        .map(({ server: serverName, candidate }) => ({
          server: serverName,
          tool: candidate.name,
          description: oneLine(candidate.description, 200),
          ...(tool ? { parameters: candidate.parameters } : {})
        }))
      const nextCursor =
        cursor + PAGE_SIZE < matches.length ? cursor + PAGE_SIZE : undefined
      return {
        content: [
          {
            type: 'text',
            text:
              details.length > 0
                ? JSON.stringify({ tools: details, nextCursor })
                : 'No MCP tools match.'
          }
        ],
        details
      }
    }
  }

  const call: AgentTool<typeof callSchema> = {
    name: TOOL_NAMES.callMcpTool,
    label: 'Call MCP tool',
    description:
      'Call one tool of a connected MCP server by server and tool name, with ' +
      'arguments matching its parameters schema (see list_mcp_tools). The ' +
      "tool's result is returned unchanged.",
    parameters: callSchema,
    execute: async (
      toolCallId,
      { server, tool, arguments: args },
      signal,
      onUpdate
    ) => {
      const s = servers.find((x) => x.mcpServerName === server)
      if (!s) {
        const known = servers.map((x) => x.mcpServerName).join(', ') || 'none'
        throw new Error(`Unknown MCP server "${server}". Servers: ${known}.`)
      }
      const t = s.tools.find((x) => x.name === tool)
      if (!t) {
        throw new Error(
          `Server "${server}" has no tool "${tool}". Use list_mcp_tools.`
        )
      }
      // The MCP tool validates `args` against its own schema on the way in.
      return t.execute(toolCallId, args, signal, onUpdate)
    }
  }

  return [list as AgentTool, call as AgentTool]
}
