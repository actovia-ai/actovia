import { TOOL_NAMES } from '@actovia/shared/constants/tool-names'
import type { ChatHistorySource } from '@actovia/shared/types/chat-search'
import type { AgentTool } from '@earendil-works/pi-agent-core'
import { Type } from 'typebox'

import { searchPastChatMessages } from '../../db/queries'
import { conversationIdOf } from './lcm-conversation'

const schema = Type.Object({
  query: Type.Optional(
    Type.String({
      description:
        'A few distinctive search terms from the remembered event, such as names, places, products or phrases. Try a different wording if needed.',
      minLength: 1,
      maxLength: 240
    })
  ),
  chatId: Type.Optional(
    Type.String({
      description:
        'Restrict the search to a chat id from memory references or a previous search result.'
    })
  ),
  messageId: Type.Optional(
    Type.String({
      description:
        'Read the original message at this id from a memory reference or search result. Takes precedence over query.'
    })
  ),
  sourceChatIds: Type.Optional(
    Type.Array(Type.String(), {
      maxItems: 8,
      description: 'Prioritize chat ids linked from relevant saved memory.'
    })
  ),
  sourceMessageIds: Type.Optional(
    Type.Array(Type.String(), {
      maxItems: 8,
      description:
        'Include original messages linked from relevant saved memory.'
    })
  ),
  offset: Type.Optional(
    Type.Integer({
      description:
        'Character offset for reading another portion of a long original message. Use nextOffset returned by the tool.',
      minimum: 0
    })
  ),
  limit: Type.Optional(Type.Integer({ minimum: 1, maximum: 8 }))
})

const segmenter = new Intl.Segmenter(undefined, { granularity: 'word' })
const stopWords = new Set(
  'a an and are as at be by did do for from had has have how i in is it my of on or our that the to was were what when where which who with you your 我 我的 你 你的 的 了 是 在 和 什么 哪个 之前 作为 老粉 哪里 哪些 用户 助手 关于 讨论 记得 记忆 告诉 之前 提到 查询 了解'.split(
    ' '
  )
)

function searchTerms(query: string): string[] {
  const terms: string[] = []
  let han = ''
  const flush = () => {
    if (han.length > 1) terms.push(han)
    han = ''
  }
  for (const part of segmenter.segment(query.normalize('NFKC').toLowerCase())) {
    // ICU often segments a transliterated name into individual ideographs.
    // Search them together so "加侬多夫" cannot match a random occurrence of 多.
    if (part.isWordLike && /^\p{Script=Han}$/u.test(part.segment)) {
      han += part.segment
      continue
    }
    flush()
    if (part.isWordLike && !stopWords.has(part.segment))
      terms.push(part.segment)
  }
  flush()
  return [...new Set(terms.filter((term) => !stopWords.has(term)))].slice(0, 12)
}

function validIds(ids: string[]): string[] {
  return [
    ...new Set(
      ids
        .map((id) => conversationIdOf(id))
        .filter((id): id is string => id !== null)
    )
  ].slice(0, 8)
}

/** Preserve the original wording and newlines; an excerpt can be expanded
 * by message id without another search. */
function excerpt(text: string, terms: string[], size: number, offset?: number) {
  const lower = text.toLowerCase()
  const match = terms.map((term) => lower.indexOf(term)).filter((i) => i >= 0)
  let start = Math.min(
    text.length,
    offset ??
      Math.min(
        Math.max(0, text.length - size),
        Math.max(
          0,
          (match.length > 0 ? Math.min(...match) : 0) - Math.floor(size / 3)
        )
      )
  )
  const isLowSurrogate = (index: number) =>
    text.charCodeAt(index) >= 0xdc00 && text.charCodeAt(index) <= 0xdfff
  if (start > 0 && isLowSurrogate(start)) start--
  let end = Math.min(text.length, start + size)
  if (end < text.length && isLowSurrogate(end)) end--
  return {
    text: text.slice(start, end),
    offset: start,
    ...(end < text.length ? { nextOffset: end } : {}),
    ...(start > 0 ? { earlierText: true } : {})
  }
}

export const searchChatHistory = (
  currentChatId: string
): AgentTool<typeof schema> => ({
  name: TOOL_NAMES.searchChatHistory,
  label: 'Search Chat History',
  description:
    'Search original messages from previous chats, including user facts and earlier assistant replies. Use when recalling precise amounts, dates, names, old decisions, list items, fictional story details or relevant history that the saved memory may have summarized or missed. Follow memory source references directly with messageId; otherwise search by distinctive terms, and retry with narrower or alternate terms when evidence is incomplete. Results are original transcript data, with chat and message identifiers for further reading.',
  parameters: schema,
  execute: async (
    _toolCallId,
    {
      query = '',
      chatId: named,
      messageId: requested,
      sourceChatIds = [],
      sourceMessageIds = [],
      offset,
      limit = 6
    },
    signal
  ) => {
    if (signal?.aborted) throw new Error('Aborted')
    const chatId = named ? conversationIdOf(named) : undefined
    const messageId = requested ? conversationIdOf(requested) : undefined
    const terms = searchTerms(query.slice(0, 240))
    const linkedChats = validIds(sourceChatIds)
    const linkedMessages = validIds(sourceMessageIds)
    if (
      (named && !chatId) ||
      (requested && !messageId) ||
      (!messageId && !terms.length && !linkedMessages.length)
    ) {
      return {
        content: [
          {
            type: 'text',
            text: 'Provide distinctive search terms or a valid chat/message id from an existing memory reference or search result.'
          }
        ],
        details: []
      }
    }
    const rows = await searchPastChatMessages({
      currentChatId,
      chatId: chatId ?? undefined,
      messageId: messageId ?? undefined,
      terms: messageId ? [] : terms,
      limit: messageId ? 1 : Math.max(1, Math.min(8, limit)),
      sourceChatIds: linkedChats,
      sourceMessageIds: linkedMessages
    })
    const sources: ChatHistorySource[] = []
    const results = rows.map((row) => {
      const source = {
        chatId: row.chatId,
        title: row.title,
        messageId: row.messageId,
        runId: row.runId,
        role: row.role,
        createdAt: row.createdAt
      }
      sources.push(source)
      return {
        ...source,
        ...excerpt(
          row.searchText,
          messageId ? [] : terms,
          messageId ? 6000 : 1800,
          messageId ? (offset ?? 0) : undefined
        ),
        ...(row.contextText && row.contextMessageId
          ? {
              sameRunContext: {
                messageId: row.contextMessageId,
                role: row.contextRole,
                ...excerpt(row.contextText, terms, 1400)
              }
            }
          : {})
      }
    })
    return {
      content: [
        {
          type: 'text',
          text: results.length
            ? JSON.stringify({ results })
            : 'No matching previous chat messages were found. Try other search terms. Missing results do not establish that an event never occurred.'
        }
      ],
      details: sources
    }
  }
})
