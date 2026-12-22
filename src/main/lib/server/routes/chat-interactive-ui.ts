import {
  createMarkupUICompiler,
  INTERACTIVE_UI_FENCE,
  markupToWire,
  readInteractiveUIFence,
  type CompiledMarkupFence
} from '@actovia-ai/interactive-ui'
import type { ChatMessage } from '@actovia/shared/types/chat'
import remarkParse from 'remark-parse'
import { unified } from 'unified'

const markdown = unified().use(remarkParse).freeze()

interface CachedFence {
  body: string
  closed: boolean
  compile: ReturnType<typeof createMarkupUICompiler>
  result: CompiledMarkupFence
}

/** One cache per chat stream. Only SSE snapshots carry compiled markup; model
 * history, persistence, and token accounting keep the original message. */
export function createInteractiveUISnapshots() {
  const messages = new Map<string, Map<string, CachedFence>>()

  function decorate(message: ChatMessage): ChatMessage {
    if (message.role !== 'assistant') return message
    const previous = messages.get(message.id)
    const next = new Map<string, CachedFence>()
    const blocks: CompiledMarkupFence[] = []
    for (const [index, part] of message.content.entries()) {
      if (
        part.type !== 'text' ||
        !part.text.includes(`\`\`\`${INTERACTIVE_UI_FENCE}`)
      )
        continue
      for (const node of markdown.parse(part.text).children) {
        if (node.type !== 'code' || node.lang !== INTERACTIVE_UI_FENCE) continue
        const start = node.position?.start.offset
        const end = node.position?.end.offset
        if (
          start === undefined ||
          end === undefined ||
          (start !== 0 && part.text[start - 1] !== '\n')
        )
          continue
        const fence = readInteractiveUIFence(part.text.slice(start, end))
        if (
          !fence?.body.trimStart().startsWith('<') ||
          fence.body.length > 24_000
        )
          continue
        const key = `${index}:${start}`
        const cached = previous?.get(key)
        const body = fence.body.trimEnd()
        const { closed } = fence
        if (cached?.body === body && cached.closed === closed) {
          next.set(key, cached)
          blocks.push(cached.result)
          continue
        }
        const compile = cached?.compile ?? createMarkupUICompiler()
        const document = compile(body, closed)
        const result = {
          body,
          closed,
          document: document
            ? markupToWire(document)
            : !closed && cached && body.startsWith(cached.body)
              ? cached.result.document
              : null
        }
        next.set(key, { body, closed, compile, result })
        blocks.push(result)
      }
    }
    messages.set(message.id, next)
    return blocks.length
      ? { ...message, compiledInteractiveUI: blocks }
      : message
  }

  return {
    decorate,
    finish(message: ChatMessage) {
      // Protocol 1's done frame also contains historical messages. Compile
      // only messages belonging to the running turn.
      return messages.has(message.id) ? decorate(message) : message
    }
  }
}
