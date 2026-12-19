import { TOOL_NAMES } from '@actovia/shared/constants/tool-names'

export interface DelegationScope {
  tools: string[]
  mcpServers: string[]
  skills: string[]
}

const CHAT_ONLY_TOOLS = new Set<string>([
  TOOL_NAMES.lcmGrep,
  TOOL_NAMES.lcmDescribe,
  TOOL_NAMES.lcmExpand,
  TOOL_NAMES.searchChatHistory
])

export function isEmployeeMcpTool(name: string) {
  return name === TOOL_NAMES.listMcpTools || name === TOOL_NAMES.callMcpTool
}

export function isDelegatableTool(name: string) {
  return !CHAT_ONLY_TOOLS.has(name) && !isEmployeeMcpTool(name)
}
