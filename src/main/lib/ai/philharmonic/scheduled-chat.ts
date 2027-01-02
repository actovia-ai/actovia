import { randomUUID } from 'node:crypto'

import type { ChatSseEvent } from '@actovia/shared/types/chat'
import { Hono } from 'hono'

import { getSettings } from '../../db/queries'
import { pushEvent } from '../../lan/push-events'
import { logger } from '../../logger'
import type { Variables } from '../../server/types'
import { getMainWindow } from '../../window'

/** Reuse the normal chat pipeline: context, tools, model, persistence and jobs. */
export async function runScheduledChat(
  chatId: string,
  prompt: string,
  signal: AbortSignal
): Promise<void> {
  const { default: chat } = await import('../../server/routes/chat')
  const app = new Hono<{ Variables: Variables }>()
  app.use('*', async (c, next) => {
    c.set('settings', await getSettings())
    c.set('scheduled', true)
    await next()
  })
  app.route('/', chat)
  const runId = randomUUID()
  const response = await app.request('http://localhost/', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      id: chatId,
      message: {
        id: runId,
        role: 'user',
        content: [{ type: 'text', text: prompt }]
      },
      advancedTools: [],
      protocol: 2
    }),
    signal
  })
  if (!response.ok || !response.body)
    throw new Error(`Scheduled chat failed (${response.status})`)
  // Drain incrementally, without retaining the transcript. Stream errors must
  // fail the task too: a 200 SSE response alone does not mean the model ran.
  const reader = response.body.pipeThrough(new TextDecoderStream()).getReader()
  let pending = ''
  let completed = false
  let hasReport = false
  let report = ''
  let failure: string | undefined
  try {
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      pending += value
      let end
      while ((end = pending.indexOf('\n\n')) >= 0) {
        const frame = pending.slice(0, end)
        pending = pending.slice(end + 2)
        if (!frame.startsWith('data: ')) continue
        const event: ChatSseEvent = JSON.parse(frame.slice(6))
        if (event.type === 'done') {
          completed = true
          // A monitor asked to stay silent may finish with only reasoning.
          // Tool calls and progress text earlier in the run aren't a report.
          const last = event.messages.at(-1)
          if (last?.role === 'assistant')
            report = last.content
              .flatMap((part) => (part.type === 'text' ? [part.text] : []))
              .join(' ')
              .slice(0, 640)
          hasReport =
            last?.role === 'assistant' &&
            last.content.some(
              (part) => part.type === 'text' && part.text.trim().length > 0
            )
        }
        if (event.type === 'error') failure = String(event.error)
      }
    }
  } finally {
    reader.releaseLock()
  }
  if (signal.aborted) throw new Error('Scheduled chat interrupted')
  if (failure) throw new Error(failure)

  if (!completed) throw new Error('Scheduled chat ended before completion')
  if (hasReport)
    pushEvent('scheduled', { kind: 'chat', id: chatId, body: report })

  // The route closes the stream after persistence. Send IDs only, so the
  // renderer reads the same authorized rows as a freshly opened chat.
  try {
    const win = getMainWindow()
    if (win && !win.isDestroyed())
      win.webContents.send('scheduled-chat-ready', chatId, runId)
  } catch (error) {
    logger.warn('scheduler', 'Could not refresh open chat', { error })
  }
}
