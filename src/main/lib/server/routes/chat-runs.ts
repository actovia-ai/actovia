import type { ChatSseEvent } from '@actovia/shared/types/chat'

const active = new Map<string, ChatRun>()
const encoder = new TextEncoder()
const heartbeat = encoder.encode(': heartbeat\n\n')
const headers = {
  'Content-Type': 'text/event-stream',
  'Cache-Control': 'no-store',
  'X-Accel-Buffering': 'no'
}

/** One producer per conversation, independent of the lifetime of any HTTP reader.
 * A fresh reader needs the latest snapshot of each message, never every token.
 * Completed turns live only in the normal chat history. */
export class ChatRun {
  static get(chatId: string) {
    return active.get(chatId)
  }

  static begin(chatId: string, runId: string) {
    if (active.has(chatId)) return
    const run = new ChatRun(chatId, runId)
    active.set(chatId, run)
    return run
  }

  private constructor(
    readonly chatId: string,
    readonly id: string
  ) {}
  readonly controller = new AbortController()
  private readonly latest = new Map<string, Uint8Array>()
  private readonly readers = new Set<{
    write(bytes: Uint8Array): void
    close(): void
  }>()
  private readonly terminal: Uint8Array[] = []
  private closed = false

  publish(event: ChatSseEvent) {
    if (this.closed || (this.terminal.length > 0 && event.type !== 'error'))
      return
    const frame = encoder.encode('data: ' + JSON.stringify(event) + '\n\n')
    switch (event.type) {
      case 'done':
      case 'error':
        // A finished client may immediately fetch history or start its next turn.
        // Publish the final frame only once the recorder has flushed.
        // A provider failure can follow done (the saved partial steps).
        this.terminal.push(frame)
        return
      case 'message_update':
        this.latest.set('message:' + event.message.id, frame)
        break
      case 'title':
      case 'memories_used':
        this.latest.set(event.type, frame)
        break
      case 'approval_required':
      case 'approval_resolved':
        this.latest.set('approval:' + event.toolCallId, frame)
        break
    }
    for (const reader of this.readers) reader.write(frame)
  }

  get hasReaders() {
    return this.readers.size > 0
  }

  subscribe(signal: AbortSignal) {
    let detach: (() => void) | undefined
    const body = new ReadableStream<Uint8Array>(
      {
        start: (output) => {
          if (signal.aborted || this.closed) return output.close()
          const reader = {
            write: (bytes: Uint8Array) => {
              // A suspended phone must not hold an unlimited queue of snapshots.
              if ((output.desiredSize ?? 0) <= 0) {
                detach?.()
                output.error(new Error('Slow chat subscriber'))
                return
              }
              output.enqueue(bytes)
            },
            close: () => {
              detach?.()
              output.close()
            }
          }
          const timer = setInterval(() => reader.write(heartbeat), 15000)
          timer.unref?.()
          detach = () => {
            clearInterval(timer)
            this.readers.delete(reader)
            signal.removeEventListener('abort', reader.close)
          }
          signal.addEventListener('abort', reader.close, { once: true })
          this.readers.add(reader)
          for (const frame of this.latest.values()) output.enqueue(frame)
        },
        cancel: () => detach?.()
      },
      new ByteLengthQueuingStrategy({ highWaterMark: 8 * 1024 * 1024 })
    )
    return new Response(body, { headers })
  }

  close() {
    if (this.closed) return
    this.closed = true
    if (active.get(this.chatId) === this) active.delete(this.chatId)
    for (const reader of this.readers) {
      for (const frame of this.terminal) {
        if (this.readers.has(reader)) reader.write(frame)
      }
      if (this.readers.has(reader)) reader.close()
    }
    this.latest.clear()
    this.terminal.length = 0
  }
}
