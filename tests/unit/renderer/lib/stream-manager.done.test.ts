// @vitest-environment happy-dom
import type { ChatMessage, ChatSseEvent } from '@actovia/shared/types/chat'
import { act, createElement } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { useChat } from '@/hooks/use-chat'

vi.mock('@/lib/i18n', () => ({ i18n: { t: (key: string) => key } }))
vi.mock('@/components/ui/toast', () => {
  // `toast.add({ type, ...options })` → the spy for that type.
  const byType: Record<string, (options: unknown) => void> = {
    success: vi.fn(),
    error: vi.fn(),
    info: vi.fn(),
    warning: vi.fn()
  }
  return {
    toast: {
      add: ({ type, ...options }: { type: string }) => byType[type]?.(options)
    }
  }
})

const {
  isStreaming,
  startStream,
  stopStream,
  subscribe,
  subscribeToStreams,
  unsubscribe,
  syncStreamHistory
} = await import('@/lib/stream-manager')

function sseResponse(events: ChatSseEvent[]) {
  const encoder = new TextEncoder()
  const chunks = events.map((e) =>
    encoder.encode(`data: ${JSON.stringify(e)}\n\n`)
  )
  let i = 0
  const reader = {
    read: vi.fn(() =>
      Promise.resolve(
        i < chunks.length
          ? { done: false, value: chunks[i++] }
          : { done: true, value: undefined }
      )
    ),
    cancel: vi.fn(async () => {})
  }
  return {
    ok: true,
    body: { getReader: () => reader },
    headers: { get: () => null },
    json: () => Promise.resolve({})
  } as unknown as Response
}

const user = (id: string, extra: object = {}) =>
  ({
    id,
    runId: id,
    role: 'user',
    content: id,
    timestamp: 1,
    ...extra
  }) as ChatMessage
const answer = (id: string, runId: string) =>
  ({
    id,
    runId,
    role: 'assistant',
    content: [{ type: 'text', text: id }],
    timestamp: 2
  }) as ChatMessage

afterEach(() => {
  vi.unstubAllGlobals()
})

async function finish(initial: ChatMessage[], done: ChatSseEvent) {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(sseResponse([done])))
  const onFinish = vi.fn()
  startStream({
    chatId: 'chat-1',
    chatTitle: 'Chat',
    api: '/api/v1/chat',
    body: {},
    initialMessages: initial,
    subscriber: {
      onMessages: vi.fn(),
      onStatus: vi.fn(),
      onTitle: vi.fn(),
      onError: vi.fn(),
      onFinish
    }
  })
  await vi.waitFor(() => expect(isStreaming('chat-1')).toBe(false))
  return onFinish.mock.calls[0][0] as ChatMessage[]
}

// Protocol 2 (spec 2026-10-01 §C2): `done` brings the run and the regenerate
// states; the conversation the client already holds stays where it is.
describe('stream-manager: done', () => {
  it('recovers an interrupted Node stream by reading the same run, without submitting twice', async () => {
    const question = user('u1')
    const reply = answer('r1', 'u1')
    const fetch = vi
      .fn()
      .mockResolvedValueOnce(
        sseResponse([{ type: 'message_update', message: reply }])
      )
      .mockResolvedValueOnce(
        sseResponse([
          { type: 'done', messages: [question, reply], attempts: {} }
        ])
      )
    vi.stubGlobal('fetch', fetch)
    const onFinish = vi.fn()
    startStream({
      chatId: 'chat-1',
      chatTitle: 'Chat',
      api: '/api/v1/chat',
      body: { serverRun: true, message: question, protocol: 2 },
      initialMessages: [question],
      subscriber: {
        onMessages: vi.fn(),
        onStatus: vi.fn(),
        onTitle: vi.fn(),
        onError: vi.fn(),
        onFinish
      }
    })
    await vi.waitFor(() => expect(onFinish).toHaveBeenCalledTimes(1), {
      timeout: 3000
    })
    expect(
      fetch.mock.calls.map(([url, init]) => [url, init.method ?? 'GET'])
    ).toEqual([
      ['/api/v1/chat', 'POST'],
      ['/api/v1/chat/chat-1/runs/u1', 'GET']
    ])
    expect(onFinish.mock.calls[0][0]).toEqual([question, reply])
  })

  it.each(['A', 'B'])(
    'reports visibility when A completes with chat %s open',
    async (visible) => {
      const send = vi.fn()
      const reply = Promise.withResolvers<Response>()
      vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
      vi.stubGlobal('electron', { ipcRenderer: { send } })
      vi.stubGlobal('fetch', vi.fn().mockReturnValue(reply.promise))
      const root = createRoot(document.createElement('div'))
      let chat!: ReturnType<typeof useChat>
      function Page({ id }: { id: string }) {
        chat = useChat({
          id,
          chatTitle: id,
          api: '/api/v1/chat',
          messages: []
        })
        return null
      }
      const open = (id: string) =>
        act(() => root.render(createElement(Page, { id, key: id })))
      try {
        await open('A')
        await act(() => chat.sendMessage({ text: 'hello' }))
        await open('B')
        expect(isStreaming('A')).toBe(true)
        if (visible === 'A') await open('A')
        await act(async () => {
          reply.resolve(
            sseResponse([
              { type: 'done', messages: [user('new'), answer('reply', 'new')] }
            ])
          )
          await vi.waitFor(() => expect(isStreaming('A')).toBe(false))
        })
        expect(send.mock.calls).toEqual([
          [
            'chat-reply-complete',
            visible === 'A',
            { id: 'A', title: 'A', body: 'reply' }
          ]
        ])
      } finally {
        await act(() => root.unmount())
        stopStream('A')
      }
    }
  )

  it('reports the final answer to the local main process, and clears the indicator', async () => {
    const send = vi.fn()
    vi.stubGlobal('electron', { ipcRenderer: { send } })
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        sseResponse([
          { type: 'message_update', message: answer('reply', 'new') },
          { type: 'done', messages: [user('new'), answer('reply', 'new')] }
        ])
      )
    )
    const states: boolean[] = []
    const dispose = subscribeToStreams(() => states.push(isStreaming('chat-1')))
    try {
      startStream({
        chatId: 'chat-1',
        chatTitle: 'Private',
        api: '/api/v1/chat',
        body: {},
        initialMessages: [user('new')],
        subscriber: {
          onMessages: vi.fn(),
          onStatus: vi.fn(),
          onTitle: vi.fn(),
          onError: vi.fn(),
          onFinish: vi.fn()
        }
      })
      unsubscribe('chat-1')
      expect(states).toEqual([true])
      await vi.waitFor(() => expect(states).toEqual([true, false]))
      expect(send.mock.calls).toEqual([
        [
          'chat-reply-complete',
          false,
          { id: 'chat-1', title: 'Private', body: 'reply' }
        ]
      ])
    } finally {
      dispose()
      stopStream('chat-1')
    }
  })

  it('keeps history loaded between stream updates and rejects stale snapshots', async () => {
    const current = [user('new')]
    const result = finish(current, {
      type: 'done',
      messages: [...current, answer('reply', 'new')],
      attempts: {}
    })
    syncStreamHistory('chat-1', current, [user('older'), ...current])
    syncStreamHistory('chat-1', current, [user('stale')])
    expect((await result).map((m) => m.id)).toEqual(['older', 'new', 'reply'])
  })

  it('ignores a stopped stream that resolves after its replacement starts', async () => {
    const oldResponse = Promise.withResolvers<Response>()
    const newResponse = Promise.withResolvers<Response>()
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockReturnValueOnce(oldResponse.promise)
        .mockReturnValueOnce(newResponse.promise)
    )
    const begin = (id: string) => {
      const subscriber = {
        onMessages: vi.fn(),
        onStatus: vi.fn(),
        onTitle: vi.fn(),
        onError: vi.fn(),
        onFinish: vi.fn()
      }
      startStream({
        chatId: 'chat-1',
        chatTitle: 'Chat',
        api: '/api/v1/chat',
        body: {},
        initialMessages: [user(id)],
        subscriber
      })
      return subscriber
    }

    const stopped = begin('u1')
    stopStream('chat-1')
    const replacement = begin('u2')
    oldResponse.resolve(sseResponse([{ type: 'title', title: 'Old' }]))
    await oldResponse.promise

    expect(stopped.onStatus.mock.calls).toEqual([['submitted']])
    expect(stopped.onTitle).not.toHaveBeenCalled()
    expect(stopped.onFinish).not.toHaveBeenCalled()
    expect(isStreaming('chat-1')).toBe(true)
    subscribe('chat-1', replacement)
    expect(replacement.onMessages).toHaveBeenLastCalledWith([user('u2')])

    newResponse.resolve(
      sseResponse([
        {
          type: 'done',
          messages: [user('u2'), answer('a2', 'u2')],
          attempts: {}
        }
      ])
    )
    await vi.waitFor(() => expect(replacement.onFinish).toHaveBeenCalledOnce())
    expect(replacement.onFinish).toHaveBeenCalledWith([
      user('u2'),
      answer('a2', 'u2')
    ])
  })

  it('merges a protocol-2 done into the conversation it already holds', async () => {
    const earlier = answer('a1', 'u1')
    const messages = await finish([user('u1'), earlier, user('u2')], {
      type: 'done',
      messages: [user('u2', { timestamp: 9 }), answer('a2', 'u2')],
      attempts: {}
    })
    expect(messages.map((m) => m.id)).toEqual(['u1', 'a1', 'u2', 'a2'])
    expect(messages[1]).toBe(earlier)
  })

  it('still takes a whole conversation from a done without attempts', async () => {
    const messages = await finish([user('u2')], {
      type: 'done',
      messages: [user('u1'), answer('a1', 'u1'), user('u2'), answer('a2', 'u2')]
    })
    expect(messages.map((m) => m.id)).toEqual(['u1', 'a1', 'u2', 'a2'])
  })
})
