import { randomUUID } from 'node:crypto'

import type { MemoryReference } from '@actovia/shared/types/memory'
import type { AgentTool } from '@earendil-works/pi-agent-core'
import type {
  AssistantMessage,
  Model,
  ToolResultMessage
} from '@earendil-works/pi-ai'

import { storedUsage } from '../utils/usage'

/** Explicit historical requests merit a cheap local search even when the
 * answer model would otherwise overlook its optional history tool. */
export function isHistoryRecallQuestion(text: string): boolean {
  const explicit =
    /\b(?:trying to recall|can you recall|do you remember|remind me|look up (?:my|our|the) (?:earlier|past|previous)|(?:continue|pick up) (?:our|the) (?:previous|earlier))\b|(?:帮我|幫我|请|請)(?:回忆|回憶|回顾|回顧)|(?:帮我|幫我|请|請)(?:查找|查一下)[^?？]{0,30}(?:之前|以前|上次|历史|歷史|聊天记录|聊天記錄)|继续上次|繼續上次|还记得|還記得|思い出して|기억해/iu
  if (explicit.test(text)) return true
  const question =
    /[?？]|^\s*(?:what|when|where|which|how|did|do|can|could|tell me)\b|多少|什么|什麼|哪里|哪裡|哪个|哪個|哪次|哪天|谁|誰|什么时候|何时|何時|吗|嗎|呢/iu
  if (!question.test(text)) return false
  return (
    /\b(?:recall|remember|previous(?:ly)?|earlier|last time|past (?:chats?|conversations?)|(?:what|when|where|which|how (?:many|much|long))\b[^?]{0,80}\b(?:did|was|were|have) (?:i|we|my|our|you)|(?:my|our|i|we)\b[^?]{0,140}\b(?:bought|found|spent|paid|mentioned|discussed|said|redeemed|completed|attended|ordered|installed|purchased|set up))\b/iu.test(
      text
    ) ||
    /(?:我|我们|我們|你)(?:之前|上次|以前|曾经|曾經|当时|當時|昨天|前几天|前幾天)|(?:之前|上次|以前|曾经|曾經)(?:我们|我們|你|我)|记得|記得|回忆|回憶|聊过|聊過|说过|說過|提到过|提到過|前回|以前の|思い出|覚えて|지난번|이전에/u.test(
      text
    )
  )
}

/** Represent the local lookup as the real tool call/result pair used by the
 * agent transcript, so it is persisted and shown with its source chats. */
export async function prepareHistoryLookup(
  tool: AgentTool,
  question: string,
  model: Model<string>,
  signal?: AbortSignal,
  references: readonly MemoryReference[] = []
): Promise<
  { assistant: AssistantMessage; result: ToolResultMessage } | undefined
> {
  if (signal?.aborted || !isHistoryRecallQuestion(question)) return
  const sourceChatIds = [
    ...new Set(references.map((reference) => reference.chatId))
  ].slice(0, 8)
  const sourceMessageIds = [
    ...new Set(
      references.flatMap((reference) =>
        reference.messageId ? [reference.messageId] : []
      )
    )
  ].slice(0, 8)
  const args = {
    query: question.trim().slice(0, 240),
    ...(sourceChatIds.length ? { sourceChatIds } : {}),
    ...(sourceMessageIds.length ? { sourceMessageIds } : {})
  }
  const toolCallId = `call_${randomUUID().replaceAll('-', '')}`
  const found = await tool.execute(toolCallId, args, signal)
  const assistant: AssistantMessage = {
    role: 'assistant',
    content: [
      { type: 'toolCall', id: toolCallId, name: tool.name, arguments: args }
    ],
    api: model.api,
    provider: model.provider,
    model: model.id,
    timestamp: Date.now(),
    usage: storedUsage(null),
    stopReason: 'toolUse'
  }
  const result: ToolResultMessage = {
    role: 'toolResult',
    toolCallId,
    toolName: tool.name,
    content: found.content,
    details: found.details,
    isError: false,
    timestamp: Date.now()
  }
  return { assistant, result }
}
