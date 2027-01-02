import { IS_WEB_CLIENT } from '@actovia/shared/constants/systems'
import { TOOL_NAMES } from '@actovia/shared/constants/tool-names'
import type {
  ChatMessage,
  ChatSseEvent,
  ChatStatus,
  ToolNoticeLevel
} from '@actovia/shared/types/chat'
import type { UsedMemory } from '@actovia/shared/types/memory'
import {
  WEB_CLIENT_HEADER,
  WEB_SESSION_EVENT
} from '@actovia/shared/types/web-terminal'
import { mergeRun } from '@actovia/shared/utils/run-merge'

import { toast } from '@/components/ui/toast'
import {
  recordApprovalRequired,
  recordApprovalResolved
} from '@/hooks/use-approvals'
import { chatContextKeys } from '@/hooks/use-chat-context'
import { invalidateHistory } from '@/hooks/use-chat-history'
import { memoryKeys } from '@/hooks/use-memory'
import { i18n } from '@/lib/i18n'
import { presenceHeaders } from '@/lib/presence'
import { queryClient } from '@/lib/query-client'

// ── Types ────────────────────────────────────────────────────────────────────

export interface StreamSubscriber {
  onMessages: (messages: ChatMessage[]) => void
  onStatus: (status: ChatStatus) => void
  onTitle: (title: string) => void
  onError: (error: Error) => void
  onFinish: (messages: ChatMessage[]) => void
}

interface ActiveStream {
  chatId: string
  chatTitle: string
  abortController: AbortController
  status: ChatStatus
  messages: ChatMessage[]
  completed?: boolean
  server?: { api: string; runId: string }
  subscriber: StreamSubscriber | null
  // Tool notices already toasted this turn — a 12-stop itinerary hitting the
  // same expired key toasts once, not per place.
  seenNotices: Set<string>
}

// ── Singleton state ──────────────────────────────────────────────────────────

const streams = new Map<string, ActiveStream>()
const streamListeners = new Set<() => void>()

// Sidebar snapshots only depend on membership, never individual tokens.
export function subscribeToStreams(listener: () => void) {
  streamListeners.add(listener)
  return () => {
    streamListeners.delete(listener)
  }
}

function publishStreams() {
  for (const listener of streamListeners) listener()
}

function removeStream(stream: ActiveStream) {
  if (streams.get(stream.chatId) !== stream) return
  streams.delete(stream.chatId)
  publishStreams()
}

// ── Toast notifications ──────────────────────────────────────────────────────

function notifyCompletion(chatId: string, title: string) {
  toast.add({
    type: 'success',
    title: i18n.t('chat:toast.responseReadyTitle'),
    description: title || i18n.t('chat:toast.chatFallbackTitle'),
    actionProps: {
      children: i18n.t('chat:toast.viewButton'),
      onClick: () => {
        window.location.hash = `#/chat/${chatId}`
      }
    }
  })
}

function notifyError(chatId: string, title: string, error: Error) {
  toast.add({
    type: 'error',
    title: i18n.t('chat:toast.chatFailedTitle'),
    description:
      error.message || title || i18n.t('chat:toast.genericErrorFallback'),
    actionProps: {
      children: i18n.t('chat:toast.viewButton'),
      onClick: () => {
        window.location.hash = `#/chat/${chatId}`
      }
    }
  })
}

function notifyApproval(chatId: string, title: string) {
  toast.add({
    type: 'warning',
    title: i18n.t('chat:toast.approvalTitle'),
    description: title || i18n.t('chat:toast.chatFallbackTitle'),
    actionProps: {
      children: i18n.t('chat:toast.viewButton'),
      onClick: () => {
        window.location.hash = `#/chat/${chatId}`
      }
    }
  })
}

function notifyNotice(
  stream: ActiveStream,
  level: ToolNoticeLevel,
  message: string
) {
  const key = `${level}:${message}`
  if (stream.seenNotices.has(key)) return
  stream.seenNotices.add(key)
  if (level === 'info') {
    toast.add({
      type: 'info',
      title: i18n.t('chat:toast.headsUpTitle'),
      description: message
    })
  } else {
    toast.add({
      type: 'warning',
      title: i18n.t('chat:toast.headsUpTitle'),
      description: message
    })
  }
}

// ── SSE parsing ──────────────────────────────────────────────────────────────

async function checkStreamResponse(response: Response) {
  if (!response.ok) {
    if (IS_WEB_CLIENT && (response.status === 401 || response.status === 423))
      window.dispatchEvent(new Event(WEB_SESSION_EVENT))
    let errorMessage = `HTTP ${response.status}: ${response.statusText}`
    try {
      const ct = response.headers.get('content-type') || ''
      if (ct.includes('application/json')) {
        const errorData = await response.json()
        if (errorData?.error?.message) errorMessage = errorData.error.message
        else if (errorData?.message) errorMessage = errorData.message
      }
    } catch {
      /* ignore parse errors */
    }
    throw new Error(errorMessage)
  }

  if (!response.body) throw new Error('No response body')
}

async function consumeStream(stream: ActiveStream, response: Response) {
  const reader = response.body!.getReader()
  const decoder = new TextDecoder()
  let buffer = ''

  try {
    while (true) {
      const { done, value } = await reader.read()
      if (done || stream.abortController.signal.aborted) break

      buffer += decoder.decode(value, { stream: true })
      const lines = buffer.split('\n')
      buffer = lines.pop() ?? ''

      for (const line of lines) {
        if (stream.abortController.signal.aborted) return
        if (!line.startsWith('data: ')) continue
        const jsonStr = line.slice(6).trim()
        if (!jsonStr) continue

        let event: ChatSseEvent
        try {
          event = JSON.parse(jsonStr) as ChatSseEvent
        } catch {
          // Skip malformed SSE frames
          continue
        }

        // Event handling lives outside the parse try/catch: an `error` frame
        // must propagate to `startStream`'s catch (→ toast / onError), not be
        // mistaken for a malformed frame and swallowed.
        if (event.type === 'message_update') {
          const updatedMsg = event.message
          const idx = stream.messages.findIndex((m) => m.id === updatedMsg.id)
          if (idx >= 0) {
            // slice() + index assignment beats double-spread+slice for the
            // hot per-token update path (single allocation vs. three).
            const next = stream.messages.slice()
            next[idx] = updatedMsg
            stream.messages = next
          } else {
            stream.messages = [...stream.messages, updatedMsg]
          }
          // The new array is already a fresh ref; skip the redundant copy
          // that subscribers used to receive.
          stream.subscriber?.onMessages(stream.messages)
        } else if (event.type === 'done') {
          stream.completed = true
          // Protocol 2: the run as stored and the regenerate states, merged
          // into the conversation already held; otherwise the whole of it.
          stream.messages = event.attempts
            ? mergeRun(stream.messages, event.messages, event.attempts)
            : event.messages
          stream.subscriber?.onMessages(stream.messages)
        } else if (event.type === 'title') {
          stream.chatTitle = event.title
          stream.subscriber?.onTitle(event.title)
          void invalidateHistory(queryClient)
        } else if (event.type === 'notice') {
          notifyNotice(stream, event.level, event.message)
        } else if (event.type === 'memories_used') {
          // Which memories this run used, straight into the cache the
          // history read (`GET /api/v1/memory/usage`) also fills — the
          // chat's "used memories" line stays live without a refetch.
          queryClient.setQueryData<Record<string, UsedMemory[]>>(
            memoryKeys.usage(stream.chatId),
            (old) => ({ ...old, [event.runId]: event.memories })
          )
        } else if (event.type === 'approval_required') {
          // A tool call waits for the user (a secret outside Actovia): the
          // run's foot shows the card. Someone looking at another chat is
          // told where to answer.
          recordApprovalRequired(queryClient, stream.chatId, event)
          if (!stream.subscriber)
            notifyApproval(stream.chatId, stream.chatTitle)
        } else if (event.type === 'approval_resolved') {
          recordApprovalResolved(queryClient, stream.chatId, event)
        } else if (event.type === 'tool_call_end') {
          if (event.toolName === TOOL_NAMES.updateMemory) {
            // The `update_memory` tool just wrote the memory table (whether
            // it succeeded or errored — either way the strip and an open
            // Settings → Memory page need the current state) — same
            // treatment as the undo mutation's `onSettled`.
            queryClient.invalidateQueries({ queryKey: memoryKeys.all })
          }
        } else if (event.type === 'error') {
          throw new Error(event.error)
        }
      }
    }
  } finally {
    // Release the connection whether we finished cleanly or bailed out on an
    // `error` frame.
    reader.cancel().catch(() => {})
  }
}

// ── Public API ───────────────────────────────────────────────────────────────

export function startStream(opts: {
  chatId: string
  chatTitle: string
  api: string
  body: Record<string, unknown>
  resumeRunId?: string
  subscriber: StreamSubscriber
  initialMessages: ChatMessage[]
}): void {
  // Only an explicit Stop can cancel a server run.
  const previous = streams.get(opts.chatId)
  if (previous?.server) {
    subscribe(opts.chatId, opts.subscriber)
    return
  }
  stopStream(opts.chatId)
  const sent = opts.body.message as ChatMessage | undefined
  const runId = opts.resumeRunId ?? (opts.body.serverRun ? sent?.id : undefined)

  const abortController = new AbortController()
  const stream: ActiveStream = {
    chatId: opts.chatId,
    chatTitle: opts.chatTitle,
    server: runId ? { api: opts.api, runId } : undefined,
    abortController,
    status: 'submitted',
    messages: opts.initialMessages,
    subscriber: opts.subscriber,
    seenNotices: new Set()
  }
  streams.set(opts.chatId, stream)
  publishStreams()
  opts.subscriber.onStatus('submitted')

  // Fire-and-forget — lifecycle managed via subscriber + toast
  ;(async () => {
    try {
      const headers: Record<string, string> = IS_WEB_CLIENT
        ? { [WEB_CLIENT_HEADER]: '1' }
        : {}
      let resume = !!opts.resumeRunId
      for (let retry = 0; ; retry++) {
        if (abortController.signal.aborted) return
        try {
          const response = resume
            ? await fetch(`${opts.api}/${opts.chatId}/runs/${runId}`, {
                headers,
                signal: abortController.signal
              })
            : await fetch(opts.api, {
                method: 'POST',
                headers: {
                  'Content-Type': 'application/json',
                  ...headers
                },
                body: JSON.stringify(opts.body),
                signal: abortController.signal
              })
          if (abortController.signal.aborted) return

          await checkStreamResponse(response)
          stream.status = 'streaming'
          stream.subscriber?.onStatus('streaming')

          await consumeStream(stream, response)
          if (abortController.signal.aborted) return
          if (stream.completed || !runId) break
          throw new TypeError('Chat stream interrupted')
        } catch (error) {
          if (stream.completed && error instanceof TypeError) break
          // A failed fetch or a premature EOF may leave the producer running.
          // Only GETs can be retried, including when POST lost its response.
          if (
            !runId ||
            !(error instanceof TypeError) ||
            retry >= 3 ||
            abortController.signal.aborted
          )
            throw error
          resume = true
          await new Promise<void>((resolve) => {
            setTimeout(resolve, 400 * 2 ** retry)
          })
        }
      }

      // Only the final visible answer goes to main. Never preview tools or reasoning.
      const last = stream.messages.at(-1)
      const preview =
        last?.role === 'assistant'
          ? last.content
              .flatMap((part) => (part.type === 'text' ? [part.text] : []))
              .join(' ')
              .slice(0, 640)
          : ''
      if (
        stream.completed &&
        !runId &&
        !IS_WEB_CLIENT &&
        typeof window !== 'undefined'
      )
        window.electron?.ipcRenderer?.send?.(
          'chat-reply-complete',
          !!stream.subscriber && !document.hidden,
          {
            id: stream.chatId,
            title: stream.chatTitle.slice(0, 240),
            body: preview
          }
        )
      // ── Success ──
      stream.status = 'idle'
      if (stream.subscriber) {
        stream.subscriber.onStatus('idle')
        stream.subscriber.onFinish(stream.messages)
      } else {
        notifyCompletion(stream.chatId, stream.chatTitle)
      }
    } catch (err) {
      if (abortController.signal.aborted) return
      if ((err as Error).name === 'AbortError') {
        stream.status = 'idle'
        stream.subscriber?.onStatus('idle')
      } else {
        stream.status = 'error'
        const error = err instanceof Error ? err : new Error(String(err))
        if (stream.subscriber) {
          stream.subscriber.onStatus('error')
          stream.subscriber.onError(error)
        } else {
          notifyError(stream.chatId, stream.chatTitle, error)
        }
      }
    } finally {
      removeStream(stream)
      // However the run ended — the chat was saved before it started, and
      // the list orders by the latest message. Done here rather than by the
      // chat page, which is gone when the user has opened another chat.
      void invalidateHistory(queryClient)
      // The run saved what filled its context (ISSUE-235).
      void queryClient.invalidateQueries({
        queryKey: chatContextKeys.detail(stream.chatId)
      })
    }
  })()
}

// A history prepend or a full replacement for a cut row can arrive between
// tokens. Apply it to the active snapshot too, so the next token keeps it.
export function syncStreamHistory(
  chatId: string,
  previous: ChatMessage[],
  next: ChatMessage[]
) {
  const stream = streams.get(chatId)
  if (!stream?.subscriber) return
  // A subscriber may have been replaced while its history request was in flight.
  if (
    stream.messages === previous ||
    (stream.messages.length === previous.length &&
      stream.messages.every((m, i) => m === previous[i]))
  ) {
    stream.messages = next
  }
}

async function stopServerRun(api: string, id: string, runId: string) {
  const headers: Record<string, string> = IS_WEB_CLIENT
    ? { [WEB_CLIENT_HEADER]: '1' }
    : await presenceHeaders()
  const response = await fetch(api + '/stop', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...headers },
    body: JSON.stringify({ id, runId }),
    signal: AbortSignal.timeout(8000)
  })
  if (!response.ok && response.status !== 404)
    throw new Error('HTTP ' + response.status)
}

export function stopStream(chatId: string): void {
  const stream = streams.get(chatId)
  if (stream) {
    stream.abortController.abort()
    removeStream(stream)
    if (stream.server && !stream.completed) {
      const { api, runId } = stream.server
      void stopServerRun(api, chatId, runId).catch((error) =>
        stream.subscriber?.onError(error)
      )
    }
  }
}

export function subscribe(chatId: string, subscriber: StreamSubscriber): void {
  const stream = streams.get(chatId)
  if (stream) {
    stream.subscriber = subscriber
    subscriber.onMessages([...stream.messages])
    subscriber.onStatus(stream.status)
  }
}

export function unsubscribe(chatId: string): void {
  const stream = streams.get(chatId)
  if (stream) {
    stream.subscriber = null
  }
}

export function isStreaming(chatId: string): boolean {
  const s = streams.get(chatId)
  return s != null && (s.status === 'submitted' || s.status === 'streaming')
}
