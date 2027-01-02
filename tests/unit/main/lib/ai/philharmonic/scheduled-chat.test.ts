import type { Variables } from '@main/lib/server/types'
import { Hono } from 'hono'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const send = vi.fn()
const pushEvent = vi.fn()
vi.mock('@main/lib/lan/push-events', () => ({ pushEvent }))
vi.mock('@main/lib/window', () => ({
  getMainWindow: () => ({ isDestroyed: () => false, webContents: { send } })
}))
vi.mock('@main/lib/logger', () => ({ logger: { warn: vi.fn() } }))
const settings = { id: 'settings' }
const observe = vi.fn()
let fail = false
let incomplete = false
let silent = false
vi.mock('@main/lib/db/queries', () => ({
  getSettings: vi.fn(async () => settings)
}))
vi.mock('@main/lib/server/routes/chat', () => {
  const chat = new Hono<{ Variables: Variables }>()
  chat.post('/', async (c) => {
    observe(await c.req.json(), c.get('settings'), c.get('scheduled'))
    const encoder = new TextEncoder()
    const data = JSON.stringify(
      fail
        ? { type: 'error', error: 'Provider failed' }
        : incomplete
          ? { type: 'message_update' }
          : {
              type: 'done',
              messages: [
                {
                  role: 'assistant',
                  content: [{ type: 'text', text: 'Checking' }]
                },
                { role: 'toolResult' },
                {
                  role: 'assistant',
                  content: silent
                    ? [{ type: 'thinking' }, { type: 'text', text: '  ' }]
                    : [{ type: 'text', text: 'Report ready' }]
                }
              ]
            }
    )
    return new Response(
      new ReadableStream({
        start(controller) {
          const frame = `data: ${data}\n\n`
          controller.enqueue(encoder.encode(frame.slice(0, 10)))
          controller.enqueue(encoder.encode(frame.slice(10)))
          controller.close()
        }
      })
    )
  })
  return { default: chat }
})

const { runScheduledChat } =
  await import('@main/lib/ai/philharmonic/scheduled-chat')
beforeEach(() => {
  vi.clearAllMocks()
  fail = false
  incomplete = false
  silent = false
})
describe('scheduled normal chat', () => {
  it('uses fresh settings and the unattended flag on the same chat route', async () => {
    await runScheduledChat('chat-1', 'Report', new AbortController().signal)
    expect(pushEvent).toHaveBeenCalledExactlyOnceWith('scheduled', {
      kind: 'chat',
      id: 'chat-1',
      body: 'Report ready'
    })
    expect(send).toHaveBeenCalledWith(
      'scheduled-chat-ready',
      'chat-1',
      observe.mock.calls[0][0].message.id
    )
    expect(observe).toHaveBeenCalledWith(
      expect.objectContaining({
        id: 'chat-1',
        message: expect.objectContaining({
          role: 'user',
          content: [{ type: 'text', text: 'Report' }]
        })
      }),
      settings,
      true
    )
  })
  it('refreshes the transcript without alerting the phone on a silent check', async () => {
    silent = true
    await runScheduledChat(
      'chat-1',
      'Only report changes',
      new AbortController().signal
    )
    expect(send).toHaveBeenCalledOnce()
    expect(pushEvent).not.toHaveBeenCalled()
  })
  it('does not signal completion when the stream closes without done', async () => {
    incomplete = true
    await expect(
      runScheduledChat('chat-1', 'Report', new AbortController().signal)
    ).rejects.toThrow('ended before completion')
    expect(send).not.toHaveBeenCalled()
  })
  it('treats an SSE error as failed even when HTTP returned 200', async () => {
    fail = true
    await expect(
      runScheduledChat('chat-1', 'Report', new AbortController().signal)
    ).rejects.toThrow('Provider failed')
    expect(send).not.toHaveBeenCalled()
  })
})
