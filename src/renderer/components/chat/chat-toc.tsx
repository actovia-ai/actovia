import { TEST_IDS } from '@actovia/shared/constants/test-ids'
import type { ChatMessage } from '@actovia/shared/types/chat'
import type { ChatPageQuestion } from '@actovia/shared/types/chat-page'
import { splitHealth } from '@actovia/shared/utils/health-context'
import { splitAnswer } from '@actovia/shared/utils/interactive-answer'
import { splitQuoted } from '@actovia/shared/utils/quoted-text'
import {
  memo,
  type RefObject,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState
} from 'react'
import { useTranslation } from 'react-i18next'

import { SCROLL_OFFSET, scrollRunIntoView } from '@/lib/scroll-to-run'
import { userMessageText } from '@/lib/user-message-text'
import { cn } from '@/lib/utils'

// Below this many user messages there is nothing worth navigating.
const MIN_ENTRIES = 2
const MAX_DOTS = 12

interface TocEntry {
  id: string
  text: string
}

// Keep the first and last questions as landmarks. Give the current question
// the nearest interior dot so the rail shows progress across the whole chat.
function sampleDots(entries: TocEntry[], activeId: string | null) {
  if (entries.length <= MAX_DOTS) return entries
  const last = entries.length - 1
  const step = last / (MAX_DOTS - 1)
  const active = entries.findIndex((entry) => entry.id === activeId)
  const slot =
    active > 0 && active < last
      ? Math.max(1, Math.min(MAX_DOTS - 2, Math.round(active / step)))
      : -1
  return Array.from(
    { length: MAX_DOTS },
    (_, i) => entries[i === slot ? active : Math.round(i * step)]
  )
}

interface ChatTocProps {
  scrollContainerRef: RefObject<HTMLDivElement | null>
  messages: ChatMessage[]
  /** The questions of runs not loaded yet (older pages), oldest first. */
  older?: ChatPageQuestion[]
  /** Loads the history back through a run, so its question can be shown. */
  loadThrough?: (runId: string) => Promise<void>
}

const NO_OLDER: ChatPageQuestion[] = []

/**
 * The rail only lists user messages, and those never change while a reply
 * streams — but `messages` is a new array on every frame. Compare what is
 * actually rendered, so the rail sits out the stream.
 */
function sameUserMessages(a: ChatMessage[], b: ChatMessage[]): boolean {
  let i = 0
  let j = 0
  for (;;) {
    while (i < a.length && a[i].role !== 'user') i++
    while (j < b.length && b[j].role !== 'user') j++
    if (i >= a.length || j >= b.length) return i >= a.length && j >= b.length
    if (a[i] !== b[j]) return false
    i++
    j++
  }
}

export const ChatToc = memo(ChatTocImpl, (prev, next) => {
  return (
    prev.scrollContainerRef === next.scrollContainerRef &&
    prev.older === next.older &&
    prev.loadThrough === next.loadThrough &&
    sameUserMessages(prev.messages, next.messages)
  )
})

/**
 * A message asked about a selection, or from the phone's Health workspace,
 * is named by its question; an answer to a questionnaire or a confirmation
 * by its lines as plain text, without the fence (or by the block's title).
 */
export function outlineText(text: string): string {
  const { answer, body: answered } = splitAnswer(text)
  // An answer's lines bold their questions (`**Where?** Arms`): plain here.
  const plain = answer ? answered.replaceAll('**', '') : answered
  const { quote, body } = splitQuoted(splitHealth(plain).body)
  return body || quote || answer?.title || ''
}

function ChatTocImpl({
  scrollContainerRef,
  messages,
  older = NO_OLDER,
  loadThrough
}: ChatTocProps) {
  const { t } = useTranslation('chat')
  // The whole chat's outline: the questions of the pages not loaded yet,
  // then the ones on screen.
  const entries = useMemo(
    () => [
      ...older.map((q) => ({
        id: q.runId,
        text: outlineText(q.text) || t('toc.fallbackLabel')
      })),
      ...messages
        .filter((m) => m.role === 'user')
        .map((m) => ({
          id: m.id,
          text: outlineText(userMessageText(m)) || t('toc.fallbackLabel')
        }))
    ],
    [older, messages, t]
  )
  const unloaded = useMemo(() => new Set(older.map((q) => q.runId)), [older])
  const popover = useRef<HTMLDivElement>(null)
  const [activeId, setActiveId] = useState<string | null>(null)
  const activeIdRef = useRef<string | null>(null)
  const [expanded, setExpanded] = useState(false)
  const [popoverMounted, setPopoverMounted] = useState(false)
  const collapseTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const unmountTimer = useRef<ReturnType<typeof setTimeout> | null>(null)

  const enoughEntries = entries.length >= MIN_ENTRIES

  // The last question above the offset line is active. Cache element order,
  // then read only the heights needed by a binary search once per frame.
  // Resize also covers late layout inside the transcript, such as images.
  useEffect(() => {
    const container = scrollContainerRef.current
    const transcript = container?.querySelector('[data-chat-transcript]')
    if (!container || !transcript || !enoughEntries) return
    let nodes = transcript.querySelectorAll<HTMLElement>('[data-user-msg-id]')
    let frame = 0

    const compute = () => {
      frame = 0
      // Scroll offsets round to physical pixels. A fractional row top can
      // otherwise move the highlight back one question after a jump.
      const line = container.getBoundingClientRect().top + SCROLL_OFFSET + 1
      let low = 0
      let high = nodes.length
      while (low < high) {
        const middle = Math.floor((low + high) / 2)
        if (nodes[middle].getBoundingClientRect().top <= line) low = middle + 1
        else high = middle
      }
      const current = nodes[Math.max(0, low - 1)]?.dataset.userMsgId ?? null
      if (current === activeIdRef.current) return
      activeIdRef.current = current
      setActiveId(current)
    }
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(compute)
    }
    const rows = new MutationObserver(() => {
      nodes = transcript.querySelectorAll<HTMLElement>('[data-user-msg-id]')
      schedule()
    })
    const resize = new ResizeObserver(schedule)
    rows.observe(transcript, { childList: true })
    resize.observe(container)
    resize.observe(transcript)
    container.addEventListener('scroll', schedule, { passive: true })
    schedule()
    return () => {
      cancelAnimationFrame(frame)
      container.removeEventListener('scroll', schedule)
      rows.disconnect()
      resize.disconnect()
    }
  }, [scrollContainerRef, enoughEntries])

  useEffect(() => {
    return () => {
      if (collapseTimer.current) clearTimeout(collapseTimer.current)
      if (unmountTimer.current) clearTimeout(unmountTimer.current)
    }
  }, [])

  // Position just the menu on open. Scrolling the menu manually must not
  // move the transcript or snap back as the current question changes.
  useLayoutEffect(() => {
    const list = popover.current
    if (!expanded || !list) return
    const current = list.querySelector<HTMLElement>('[aria-current="location"]')
    if (current)
      list.scrollTop =
        current.offsetTop - (list.clientHeight - current.offsetHeight) / 2
  }, [expanded])

  if (!enoughEntries) return null

  const jumpTo = (id: string) => {
    // A question of a page not loaded: load back through it, then go there.
    if (unloaded.has(id) && loadThrough) {
      void loadThrough(id).then(() =>
        requestAnimationFrame(() => scrollToEntry(id))
      )
      return
    }
    scrollToEntry(id)
  }

  const scrollToEntry = (id: string) => {
    const container = scrollContainerRef.current
    if (container && scrollRunIntoView(container, id)) {
      activeIdRef.current = id
      setActiveId(id)
    }
  }

  const open = () => {
    if (collapseTimer.current) {
      clearTimeout(collapseTimer.current)
      collapseTimer.current = null
    }
    if (unmountTimer.current) {
      clearTimeout(unmountTimer.current)
      unmountTimer.current = null
    }
    setPopoverMounted(true)
    setExpanded(true)
  }
  const scheduleClose = () => {
    if (collapseTimer.current) clearTimeout(collapseTimer.current)
    collapseTimer.current = setTimeout(() => {
      collapseTimer.current = null
      setExpanded(false)
      if (unmountTimer.current) clearTimeout(unmountTimer.current)
      unmountTimer.current = setTimeout(() => {
        unmountTimer.current = null
        setPopoverMounted(false)
      }, 160)
    }, 120)
  }

  return (
    <div
      className="absolute top-1/2 right-2 z-10 -translate-y-1/2"
      onPointerEnter={(e) => {
        if (e.pointerType !== 'touch') open()
      }}
      onPointerLeave={(e) => {
        if (e.pointerType !== 'touch') scheduleClose()
      }}
      data-testid={TEST_IDS.chatToc.rail}
    >
      <div
        aria-hidden={expanded}
        className={cn(
          '-my-3 -mr-2 -ml-3 flex flex-col items-center gap-0.5 py-3 pr-2 pl-3 transition-opacity duration-150 ease-out',
          expanded && 'pointer-events-none opacity-0'
        )}
      >
        {sampleDots(entries, activeId).map((entry) => (
          <button
            key={entry.id}
            type="button"
            tabIndex={expanded ? -1 : undefined}
            aria-label={entry.text}
            aria-current={entry.id === activeId ? 'location' : undefined}
            onClick={() => jumpTo(entry.id)}
            className="group flex h-2.5 w-4 items-center justify-center rounded-full"
          >
            <span
              className={cn(
                'size-1.5 rounded-full transition-[transform,background-color]',
                entry.id === activeId
                  ? 'bg-foreground scale-110'
                  : 'bg-muted-foreground/30 group-hover:bg-muted-foreground/65'
              )}
            />
          </button>
        ))}
      </div>

      {popoverMounted && (
        <div className="pointer-events-none absolute top-1/2 right-0 -translate-y-1/2">
          <div
            ref={popover}
            className={cn(
              'bg-popover pointer-events-auto relative flex max-h-[min(70vh,23.25rem)] w-64 max-w-[calc(100cqw-2rem)] origin-right flex-col gap-0.5 overflow-y-auto overscroll-contain rounded-xl border p-1.5 shadow-md transition-[opacity,translate,scale] duration-180 ease-out starting:translate-x-1.5 starting:scale-95 starting:opacity-0',
              !expanded &&
                'pointer-events-none translate-x-1.5 scale-95 opacity-0 duration-150'
            )}
          >
            {entries.map((entry) => (
              <button
                key={entry.id}
                type="button"
                onClick={() => jumpTo(entry.id)}
                data-testid={TEST_IDS.chatToc.entry}
                aria-current={entry.id === activeId ? 'location' : undefined}
                className={cn(
                  'shrink-0 truncate rounded-md px-2 py-1.5 text-left text-xs leading-4 transition-colors',
                  entry.id === activeId
                    ? 'bg-muted text-foreground font-medium'
                    : 'text-muted-foreground hover:bg-muted/60 hover:text-foreground'
                )}
              >
                {entry.text}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}
