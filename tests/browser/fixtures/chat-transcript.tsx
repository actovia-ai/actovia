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
  const [streamedCards, setStreamedCards] = useState(0)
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

  function growResponse() {
    const count = streamedCards + 1
    setStreamedCards(count)
    const text = Array.from(
      { length: count },
      (_, index) =>
        `<Card title="Streamed card ${index + 1}">${Array.from(
          { length: 6 },
          () =>
            `<Text text="${'Streamed content with further details and flowing text. '.repeat(7)}" />`
        ).join('')}</Card>`
    ).join('\n')
    setMessages((previous) =>
      previous.map((message) =>
        message.id === 'reply-1' && message.role === 'assistant'
          ? {
              ...message,
              content: [
                {
                  type: 'text',
                  text:
                    'Generating cards.\n\n```actovia-ui\n<UI version="9">\n' +
                    text
                }
              ]
            }
          : message
      )
    )
  }

  return (
    <div className="flex h-[70vh] flex-col">
      {!long && (
        <button type="button" onClick={() => setStatus('idle')}>
          Finish response
        </button>
      )}
      {!long && !confirmation && (
        <button type="button" onClick={growResponse}>
          Grow streamed response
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

export function ImageTranscriptExample() {
  const runId = 'image-question'
  const messages = [
    {
      id: runId,
      runId,
      role: 'user',
      content: 'Draw a lighthouse',
      timestamp: 1
    },
    {
      id: 'image-call',
      runId,
      role: 'assistant',
      stopReason: 'toolUse',
      content: [
        {
          type: 'toolCall',
          id: 'call-image',
          name: 'image_generation',
          arguments: {
            prompt:
              'Paint a lighthouse by the sea. Keep every detail in the full prompt.'
          }
        }
      ],
      timestamp: 2
    },
    {
      id: 'image-result',
      runId,
      role: 'toolResult',
      toolName: 'image_generation',
      toolCallId: 'call-image',
      isError: false,
      content: [{ type: 'text', text: 'One image' }],
      details: {
        images: [
          {
            chatId: 'fixture-chat',
            mediaId: 'lighthouse.png',
            mimeType: 'image/png',
            width: 240,
            height: 360
          }
        ]
      },
      timestamp: 3
    },
    {
      id: 'image-answer',
      runId,
      role: 'assistant',
      content: [{ type: 'text', text: 'Here is the lighthouse.' }],
      timestamp: 4,
      durationMs: 2000
    }
  ] as unknown as ChatMessage[]
  return (
    <div className="flex h-[90vh] w-full flex-col">
      <header
        data-window-drag=""
        className="fixed inset-x-0 top-0 h-11"
        aria-hidden="true"
      />
      <InteractiveProvider
        messages={messages}
        status="idle"
        send={async () => {}}
      >
        <Messages
          chatId="fixture-chat"
          status="idle"
          messages={messages}
          regenerate={() => {}}
          chooseAttempt={() => {}}
        />
      </InteractiveProvider>
    </div>
  )
}
