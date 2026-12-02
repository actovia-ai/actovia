import {
  compileInteractiveUI,
  compileMarkupUI,
  INTERACTIVE_UI_FENCE,
  readInteractiveUIFence
} from '@actovia-ai/interactive-ui'
import type { ChatMessage } from '@actovia/shared/types/chat'
import remarkParse from 'remark-parse'
import { unified } from 'unified'

const markdown = unified().use(remarkParse).freeze()

/** Count valid or rejected fences without exposing the reply or its data. */
export function countInteractiveUIOutput(messages: readonly ChatMessage[]) {
  const count = { valid: 0, invalid: 0 }
  for (const message of messages) {
    if (message.role !== 'assistant') continue
    for (const part of message.content) {
      if (
        part.type !== 'text' ||
        !part.text.includes(`\`\`\`${INTERACTIVE_UI_FENCE}`)
      ) {
        continue
      }
      const text = part.text
      for (const node of markdown.parse(text).children) {
        if (node.type !== 'code' || node.lang !== INTERACTIVE_UI_FENCE) continue
        const start = node.position?.start.offset
        const end = node.position?.end.offset
        if (
          start === undefined ||
          end === undefined ||
          (start !== 0 && text[start - 1] !== '\n')
        ) {
          count.invalid++
          continue
        }
        const fence = readInteractiveUIFence(text.slice(start, end))
        const compile = fence?.body.trimStart().startsWith('<')
          ? compileMarkupUI
          : compileInteractiveUI
        if (fence?.closed && compile(fence.body, true)) {
          count.valid++
        } else {
          count.invalid++
        }
      }
    }
  }
  return count
}
