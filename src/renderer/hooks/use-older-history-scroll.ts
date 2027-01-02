import {
  type RefObject,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef
} from 'react'

import type { LoadOlder } from './use-older-pages'

const SCROLL_QUIET_MS = 80
const MAX_WAIT_MS = 240

/**
 * The transcript's side of older history (spec 2026-10-01 §C4): scrolling
 * near the top loads the page before (`useOlderPages().loadOlder`), and so
 * does a first page shorter than the window, which cannot be scrolled. The
 * page goes in above what is being read, so the scroll position moves down
 * by exactly what was added and the reader stays where they were — the
 * container sets `overflow-anchor: none`, or the browser's own anchoring
 * would move it a second time.
 */
export function useOlderHistoryScroll(
  ref: RefObject<HTMLElement | null>,
  {
    firstId,
    hasOlder,
    loadingOlder,
    loadOlder
  }: {
    /** The first message shown: it changes when a page goes in above. */
    firstId: string | undefined
    hasOlder: boolean
    loadingOlder: boolean
    loadOlder?: LoadOlder
  }
) {
  const anchor = useRef<{
    marker: HTMLElement | null
    offset: number
    height: number
  } | null>(null)
  const lastScroll = useRef(-Infinity)

  // Start the I/O early, but give a moving trackpad priority over mounting a
  // page of Markdown. Never wait at the edge, or indefinitely during a fling.
  const waitForScroll = useCallback(async () => {
    const deadline = performance.now() + MAX_WAIT_MS
    while (ref.current && ref.current.scrollTop > 96) {
      const delay =
        Math.min(deadline, lastScroll.current + SCROLL_QUIET_MS) -
        performance.now()
      if (delay <= 0) break
      await new Promise<void>((resolve) => {
        setTimeout(resolve, delay)
      })
    }
  }, [ref])

  /** Loads the page before — or back through a run — keeping the place. */
  const requestOlder = useCallback(
    (through?: string) => {
      const $el = ref.current
      if (!$el || !loadOlder) return Promise.resolve()
      const marker = $el.querySelector<HTMLElement>('[data-user-msg-id]')
      anchor.current = {
        marker,
        offset: marker?.offsetTop ?? 0,
        height: $el.scrollHeight
      }
      return loadOlder(through, through ? undefined : waitForScroll)
    },
    [ref, loadOlder, waitForScroll]
  )

  useLayoutEffect(() => {
    const $el = ref.current
    const saved = anchor.current
    if (!$el || !saved) return
    anchor.current = null
    // Keep all movement since the request. Only compensate for growth
    // above the old first row, not a streamed answer growing below it.
    $el.scrollTop +=
      saved.marker && $el.contains(saved.marker)
        ? saved.marker.offsetTop - saved.offset
        : $el.scrollHeight - saved.height
  }, [ref, firstId])

  useEffect(() => {
    const $el = ref.current
    if (!$el || !hasOlder || loadingOlder) return
    if ($el.scrollHeight <= $el.clientHeight) void requestOlder()
  }, [ref, hasOlder, loadingOlder, firstId, requestOlder])

  /** For the container's scroll handler. */
  const nearTop = useCallback(
    (upwards: boolean) => {
      const $el = ref.current
      if (!$el || !hasOlder) return
      lastScroll.current = performance.now()
      if (loadingOlder || !upwards) return
      const threshold = Math.max(600, Math.min(1800, $el.clientHeight * 1.5))
      if ($el.scrollTop < threshold) void requestOlder()
    },
    [ref, hasOlder, loadingOlder, requestOlder]
  )

  return { requestOlder, nearTop }
}
