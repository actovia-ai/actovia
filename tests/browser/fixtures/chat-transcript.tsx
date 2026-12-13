import type { ChatMessage, ChatStatus } from '@actovia/shared/types/chat'
import { useState } from 'react'

import { InteractiveProvider } from '@/components/chat/interactive/interactive-context'
import Messages from '@/components/chat/messages'

const suggestions = [
  '```actovia-follow-ups',
  JSON.stringify([
    { type: 'prompt', text: 'Compare the options by cost' },
    { type: 'schedule', text: 'Check prices every Monday at 9 AM' }
  ]),
  '```'
].join('\n')

function makeTurn(id: number, reply: string): ChatMessage[] {
  const runId = `question-${id}`
  return [
    {
      id: runId,
      runId,
      role: 'user',
      content: `Question ${id}`,
      timestamp: id
    },
    {
      id: `reply-${id}`,
      runId,
      role: 'assistant',
      content: [{ type: 'text', text: reply }],
      timestamp: id
    }
  ]
}

export function ChatTranscriptExample({
  long,
  confirmation
}: {
  long: boolean
  confirmation: boolean
}) {
  const [status, setStatus] = useState<ChatStatus>(
    long || confirmation ? 'idle' : 'streaming'
  )
  const [messages, setMessages] = useState(() => {
    if (long)
      return Array.from({ length: 140 }, (_, i) =>
        makeTurn(
          i + 1,
          'Answer with layout and **formatted content**. '.repeat(
            i === 139 ? 150 : 4
          )
        )
      ).flat()
    const answer = confirmation
      ? '```actovia-confirm\n{"title":"Add to your calendar?"}\n```'
      : 'The two options fit your budget.'
    return makeTurn(1, `${answer}\n\n${suggestions}`)
  })

  return (
    <div className="flex h-[70vh] flex-col">
      {!long && (
        <button type="button" onClick={() => setStatus('idle')}>
          Finish response
        </button>
      )}
      <InteractiveProvider
        messages={messages}
        status={status}
        send={async ({ text }) => {
          setMessages((previous) => [
            ...previous,
            {
              id: 'new-question',
              runId: 'new-question',
              role: 'user',
              content: text ?? '',
              timestamp: 200
            }
          ])
        }}
      >
        <Messages
          chatId="fixture-chat"
          status={status}
          messages={messages}
          regenerate={() => {}}
          chooseAttempt={() => {}}
        />
      </InteractiveProvider>
    </div>
  )
}
