import type { ChatMessage } from '@actovia/shared/types/chat'
import type {
  ChatPage,
  ChatPageQuestion,
  ChatPageRow,
  ChatPageSource
} from '@actovia/shared/types/chat-page'
import type { WebSearchResult } from '@actovia/shared/types/web-search'
import { useMutation } from '@tanstack/react-query'
import { useCallback, useEffect, useRef, useState, useTransition } from 'react'

import { i18n } from '@/lib/i18n'
import { reportRendererError } from '@/lib/report-error'
import { convertToUIMessages } from '@/lib/utils'
import { fetchChatPage, fetchChatRow } from '@/services/chat'

/**
 * A chat's history a page at a time (spec 2026-10-01 §C4). The chat opens on
 * its newest page; `loadOlder()` puts the page before it in front of what is
 * shown — or, given a run picked in the outline, everything back through it.
 *
 * What a client needs of the runs it has not loaded comes with the first page:
 * their sources (`olderSources` — a `【3-source】` found ten pages up still
 * resolves, and Copy still lists it) and their questions (`olderQuestions`,
 * for the outline). `historyIds` holds every message that came from history
 * rather than from this visit, so only runs sent now animate in.
 */

type SetMessages = (
  next: ChatMessage[] | ((prev: ChatMessage[]) => ChatMessage[])
) => void

interface OlderRequest {
  before: string
  through?: string
  waitForScroll?: () => Promise<void>
}

export type LoadOlder = (
  through?: string,
  waitForScroll?: () => Promise<void>
) => Promise<void>

interface HistoryState {
  hasOlder: boolean
  olderCursor: string | null
  olderSources: WebSearchResult[]
  olderQuestions: ChatPageQuestion[]
}

/** A page source as the citation code reads a search result. */
function asSearchResult(s: ChatPageSource): WebSearchResult {
  return {
    rank: s.rank,
    link: s.link,
    title: s.title,
    content: '',
    snippet: s.snippet ?? '',
    ...(s.siteName ? { siteName: s.siteName } : {}),
    ...(s.hostname ? { hostname: s.hostname } : {}),
    ...(s.favicon ? { favicon: s.favicon } : {}),
    ...(s.thumbnail ? { thumbnail: s.thumbnail } : {}),
    ...(s.age ? { age: s.age } : {})
  }
}

/** What a page says about the runs not loaded, given the ones that are. */
function stateOf(
  page: ChatPage,
  loadedRuns: ReadonlySet<string>,
  index = page
) {
  return {
    hasOlder: page.hasOlder,
    olderCursor: page.olderCursor,
    olderSources: index.sources
      .filter((s) => !loadedRuns.has(s.runId))
      .map(asSearchResult),
    olderQuestions: index.questions.filter((q) => !loadedRuns.has(q.runId))
  }
}

export function useOlderPages({
  chatId,
  initial,
  replying = false,
  setMessages
}: {
  chatId: string
  /** The page the chat opened with; none for a new chat. */
  initial?: ChatPage
  replying?: boolean
  setMessages: SetMessages
}) {
  const historyIds = useRef<Set<string>>(null)
  const loadedRuns = useRef<Set<string>>(null)
  if (historyIds.current === null || loadedRuns.current === null) {
    historyIds.current = new Set(initial?.messages.map((m) => m.id))
    loadedRuns.current = new Set(initial?.messages.map((m) => m.runId))
  }
  const [state, setState] = useState<HistoryState>(() =>
    initial
      ? stateOf(initial, loadedRuns.current ?? new Set())
      : {
          hasOlder: false,
          olderCursor: null,
          olderSources: [],
          olderQuestions: []
        }
  )

  /** A row too large for a page comes cut; the whole one replaces it. */
  const fillCut = useCallback(
    (rows: ChatPageRow[]) => {
      for (const cut of rows.filter((r) => r.truncated)) {
        fetchChatRow(chatId, cut.id)
          .then((whole) => {
            const [message] = convertToUIMessages([whole])
            setMessages((prev) =>
              prev.map((m) => (m.id === message.id ? message : m))
            )
          })
          .catch((error: unknown) => reportRendererError('chat-history', error))
      }
    },
    [chatId, setMessages]
  )

  useEffect(() => {
    if (initial) fillCut(initial.messages)
    // Once, for the page the chat opened with.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // A scheduled run has its own stream in the main process. Keep these
  // updates out of the foreground stream, which owns its message snapshot.
  const [pendingRuns, setPendingRuns] = useState<string[]>([])
  useEffect(() => {
    return window.electron?.ipcRenderer?.on(
      'scheduled-chat-ready',
      (_, id: string, runId: string) => {
        if (id === chatId)
          setPendingRuns((prev) =>
            prev.includes(runId) ? prev : [...prev, runId]
          )
      }
    )
  }, [chatId])

  const nextRun = pendingRuns[0]
  useEffect(() => {
    if (!nextRun || replying) return
    let cancelled = false
    void fetchChatPage(chatId, { through: nextRun, metadata: 'omit' })
      .then((page) => {
        if (cancelled) return
        const rows = page.messages.filter((row) => row.runId === nextRun)
        if (rows.length === 0) return
        const run = convertToUIMessages(rows)
        loadedRuns.current?.add(nextRun)
        for (const row of rows) historyIds.current?.add(row.id)
        setMessages((prev) => {
          // Opening a chat mid-task may already have loaded its question.
          const rest = prev.filter((m) => m.runId !== nextRun)
          const index = rest.findIndex(
            (m) => m.role === 'user' && m.timestamp > run[0].timestamp
          )
          if (index < 0) return [...rest, ...run]
          return [...rest.slice(0, index), ...run, ...rest.slice(index)]
        })
        fillCut(rows)
      })
      .catch((error: unknown) => reportRendererError('chat-history', error))
      .finally(() => {
        if (!cancelled) setPendingRuns((prev) => prev.slice(1))
      })
    return () => {
      cancelled = true
    }
  }, [chatId, nextRun, replying, setMessages, fillCut])

  const [prepending, startTransition] = useTransition()
  const inFlight = useRef<OlderRequest | null>(null)
  const { mutateAsync, isPending } = useMutation({
    mutationFn: ({ before, through }: OlderRequest) =>
      fetchChatPage(chatId, { before, through, metadata: 'omit' }),
    meta: { errorTitle: i18n.t('chat:history.olderFailed') },
    onSuccess: async (page, request) => {
      // A search or outline jump can supersede a speculative scroll fetch.
      if (request.waitForScroll) await request.waitForScroll()
      if (inFlight.current !== request) return
      const older = convertToUIMessages(page.messages)
      for (const m of older) {
        historyIds.current?.add(m.id)
        loadedRuns.current?.add(m.runId)
      }
      const insert = () => {
        setMessages((prev) => {
          const shown = new Set(prev.map((m) => m.id))
          return [...older.filter((m) => !shown.has(m.id)), ...prev]
        })
        setState(stateOf(page, loadedRuns.current ?? new Set(), initial))
      }
      // Explicit jumps need the target in the DOM on the following frame.
      if (request.through) insert()
      else startTransition(insert)
      fillCut(page.messages)
    }
  })

  const loadOlder = useCallback<LoadOlder>(
    async (through, waitForScroll) => {
      if (!state.hasOlder || !state.olderCursor) return
      if (!through && (inFlight.current || prepending)) return
      const request = { before: state.olderCursor, through, waitForScroll }
      inFlight.current = request
      try {
        await mutateAsync(request)
      } catch {
        // Reported and shown by the query client; the next scroll retries.
      } finally {
        if (inFlight.current === request) inFlight.current = null
      }
    },
    [state.hasOlder, state.olderCursor, prepending, mutateAsync]
  )

  return {
    ...state,
    loadingOlder: isPending || prepending,
    loadOlder,
    historyIds: historyIds.current
  }
}
