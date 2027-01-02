import { TOOL_NAMES } from '@actovia/shared/constants/tool-names'
import type {
  AssistantTurn,
  ChatAssistantMessage,
  CompareSegment,
  ChatMessage,
  ChatStatus,
  ChatToolResultMessage,
  ImageContent,
  ImageGenerationDetails,
  RunError,
  Segment,
  TextContent,
  TimelineStep,
  TurnBlock
} from '@actovia/shared/types/chat'
import { isChatFilePart } from '@actovia/shared/types/chat'
import type { ChatPageQuestion } from '@actovia/shared/types/chat-page'
import type { ChatHistorySource } from '@actovia/shared/types/chat-search'
import { splitFollowUps } from '@actovia/shared/types/interactive'
import type { WebSearchResult } from '@actovia/shared/types/web-search'
import { isLocked, runAttemptInfos } from '@actovia/shared/utils/attempts'
import { splitThinkingTagsInContent } from '@actovia/shared/utils/thinking-tags'
import { ArrowDownIcon, File01Icon } from '@hugeicons/core-free-icons'
import { HugeiconsIcon } from '@hugeicons/react'
import {
  memo,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState
} from 'react'
import { useTranslation } from 'react-i18next'

import { OdyMark } from '@/components/app/ody-mark'
import { Button } from '@/components/ui/button'
import { Spinner } from '@/components/ui/spinner'
import { useDelayed } from '@/hooks/use-delayed'
import { useDiscoverFeed } from '@/hooks/use-discover-feed'
import { useOlderHistoryScroll } from '@/hooks/use-older-history-scroll'
import type { LoadOlder } from '@/hooks/use-older-pages'
import { useRevealSearchHit } from '@/hooks/use-reveal-search-hit'
import { useSettings } from '@/hooks/use-settings'
import { displayFilePath } from '@/lib/display-path'
import { imageSrcOf } from '@/lib/generated-image'
import { i18n } from '@/lib/i18n'
import { ENTER_UP } from '@/lib/motion'
import { toolLabel } from '@/lib/tool-label'
import { userMessageText } from '@/lib/user-message-text'
import { cn } from '@/lib/utils'

import { foldsIntoTimeline } from '../calling-tools/folded-tools'
import { hasToolCard, keepsTextInAnswer } from '../calling-tools/tool-cards'
import { DiscoverFeed } from '../home/discover-feed'
import { searchMediaUrls } from '../web-search/search-media'
import { AssistantTurnSegment } from './assistant-turn-segment'
import { ZoomableAttachment } from './attachment-frame'
import { ChatToc } from './chat-toc'
import { COMPARE_FRAME, CompareTurns } from './compare-turns'
import { MessageSpinner, shouldShowMessageSpinner } from './message-spinner'
import { UserBubble } from './user-bubble'

type MessagesProps = {
  chatId: string
  status: ChatStatus
  messages: ChatMessage[]
  regenerate: () => void
  /** Keeps one answer of a regenerate group (`useChooseAttempt`). */
  chooseAttempt: (runId: string) => void
  showDiscover?: boolean
  /** The run that failed last; its message shows the error at its foot. */
  runError?: RunError | null
  /** Older history (`useOlderPages`): whether there is more, and loading it. */
  hasOlder?: boolean
  loadingOlder?: boolean
  loadOlder?: LoadOlder
  /** The sources of the runs not loaded, oldest first: citations resolve. */
  olderSources?: WebSearchResult[]
  /** The questions of the runs not loaded, for the outline. */
  olderQuestions?: ChatPageQuestion[]
  /** Every message that came from history, not from this visit. */
  historyIds?: ReadonlySet<string>
}

const NO_SOURCES: WebSearchResult[] = []
const NO_QUESTIONS: ChatPageQuestion[] = []

const AT_BOTTOM_THRESHOLD = 80
const FOLLOW_END_THRESHOLD = 2

/** Whether a run has an answer on screen, its own or in a comparison. */
function showsRun(segments: Segment[], runId: string): boolean {
  return segments.some((s) =>
    s.type === 'assistantTurn'
      ? s.turn.runId === runId
      : s.type === 'compare' && s.columns.some((turn) => turn.runId === runId)
  )
}

/** The questions on screen, in order: what the navigation rail lists. */
function questionsOf(segments: Segment[]): ChatMessage[] {
  const questions: ChatMessage[] = []
  for (const segment of segments) {
    if (segment.type === 'user') questions.push(segment.message)
    else if (segment.type === 'compare') questions.push(segment.question)
  }
  return questions
}

/** How many of a question's pictures show before the rest fold into "+N". */
export const USER_IMAGES_SHOWN = 4

/**
 * A question's pictures as the composer shows them while attaching: rounded
 * squares, whatever their shape, so several sit in an even row. Past
 * `USER_IMAGES_SHOWN` the last square reads "+N" and opens the rest in place.
 * Each one zooms on a click.
 */
function UserImages({ message }: { message: ChatMessage }) {
  const { t } = useTranslation('chat')
  const [expanded, setExpanded] = useState(false)
  if (!Array.isArray(message.content)) return null
  const images = (message.content as Array<TextContent | ImageContent>).filter(
    (part): part is ImageContent => part.type === 'image'
  )
  if (images.length === 0) return null
  const folds = !expanded && images.length > USER_IMAGES_SHOWN
  const shown = folds ? images.slice(0, USER_IMAGES_SHOWN - 1) : images
  const hidden = images.length - shown.length
  return (
    <div className="mb-4 flex max-w-full flex-wrap justify-end gap-2">
      {shown.map((part) => (
        // part.data is the base64 data URL, unique per image attachment
        <ZoomableAttachment
          key={part.data}
          attachment={{ url: part.data, kind: 'image' }}
        >
          <img
            className="size-24 rounded-xl object-cover"
            src={part.data}
            alt={t('messageList.attachmentAlt')}
          />
        </ZoomableAttachment>
      ))}
      {folds && (
        <button
          type="button"
          onClick={() => setExpanded(true)}
          aria-label={t('messageList.moreImages', { count: hidden })}
          className="focus-visible:ring-ring relative size-24 overflow-hidden rounded-xl focus-visible:ring-2 focus-visible:outline-none"
        >
          <img
            className="size-full object-cover"
            src={images[shown.length].data}
            alt=""
          />
          <span className="absolute inset-0 flex items-center justify-center bg-black/50 text-lg font-semibold text-white tabular-nums">
            +{hidden}
          </span>
        </button>
      )}
    </div>
  )
}

const UserSegment = memo(function UserSegment({
  message,
  fresh
}: {
  message: ChatMessage
  /** Sent during this visit (not loaded with the chat): it rises in. */
  fresh: boolean
}) {
  // Pictures alone: no empty bubble under them.
  const text = userMessageText(message)
  const files =
    message.role === 'user' && Array.isArray(message.content)
      ? message.content.filter(isChatFilePart)
      : []
  return (
    <div
      data-user-msg-id={message.id}
      data-run-id={message.runId ?? message.id}
      className={cn(
        'mb-8 flex flex-col items-end first:mt-0 last:mb-4',
        fresh && ENTER_UP
      )}
    >
      {files.length > 0 && (
        <ul className="mb-3 flex max-w-full flex-wrap justify-end gap-2">
          {files.map(({ file }, index) => (
            <li
              key={index}
              className="bg-muted flex max-w-64 min-w-0 items-center gap-2 rounded-lg px-3 py-2 text-sm"
              title={file.name}
            >
              <HugeiconsIcon
                icon={File01Icon}
                className="text-muted-foreground size-4 shrink-0"
              />
              <span className="truncate">{file.name}</span>
            </li>
          ))}
        </ul>
      )}
      <UserImages message={message} />
      {text.trim() !== '' && <UserBubble text={text} />}
    </div>
  )
})

/**
 * Build a timeline preview for a tool call. Most tools get an inline
 * summary ("Web Search: <query>"); terminal commands get pulled out into a
 * separate monospace block so heredocs, pipes, and multi-line scripts stay
 * legible instead of collapsing into a single messy line.
 *
 * The raw tool name is the canonical identifier (used as the SSE event
 * key, the DB column, and the dispatch key in messages-calling-tools); we
 * format it for display only here, at the rendering boundary, via
 * toolLabel ('web_search' → 'Web Search').
 */
function getToolCallPreview(
  name: string,
  args: Record<string, unknown> | undefined
): { text: string; codeArgument?: string; imagePrompt?: string } {
  const label = toolLabel(name)
  if (!args) return { text: label }
  const pick = (key: string): string =>
    typeof args[key] === 'string' ? (args[key] as string) : ''

  switch (name) {
    case 'terminal': {
      const cmd = pick('command')
      return cmd ? { text: label, codeArgument: cmd } : { text: label }
    }
    case TOOL_NAMES.imageGeneration:
      return { text: label, imagePrompt: pick('prompt') || undefined }
    case TOOL_NAMES.webSearch:
    case TOOL_NAMES.searchChatHistory:
      return withInline(label, pick('query'))
    case TOOL_NAMES.webFetch:
      return withInline(label, pick('url'))
    case TOOL_NAMES.listMcpTools:
      return withInline(label, pick('server') || pick('query'))
    case TOOL_NAMES.callMcpTool:
      // Which server's tool ran — "Call MCP Tool" alone says nothing.
      return withInline(
        label,
        [pick('server'), pick('tool')].filter(Boolean).join(' · ')
      )
    case TOOL_NAMES.readFile:
    case TOOL_NAMES.writeFile:
    case TOOL_NAMES.editFile:
      return withInline(
        label,
        displayFilePath(pick('path') || pick('filePath'))
      )
    case 'weather':
      return withInline(label, pick('location'))
    case TOOL_NAMES.mapItinerary: {
      // Show "Map Itinerary: 3 days, 12 stops" so the timeline conveys the
      // scale of the itinerary the LLM just built.
      const days = Array.isArray(args.days) ? (args.days as unknown[]) : []
      const stops = days.reduce<number>((acc, d) => {
        const places = (d as { places?: unknown[] } | null)?.places
        return acc + (Array.isArray(places) ? places.length : 0)
      }, 0)
      // Days and stops pluralize independently, so each gets its own
      // CLDR-keyed lookup; the outer "{{days}}, {{stops}}" template composes
      // the two already-translated fragments (same technique
      // common.composer.reasoningPill already uses for its {{label}} param).
      // This is a plain helper (not a component or hook), so translated text
      // uses the shared `i18n` singleton directly rather than useTranslation().
      const dayCount = days.length
      const daysText = i18n.t('chat:toolPreview.mapItineraryDayCount', {
        count: dayCount
      })
      const stopsText = i18n.t('chat:toolPreview.mapItineraryStopCount', {
        count: stops
      })
      const summary = i18n.t('chat:toolPreview.mapItinerarySummary', {
        days: daysText,
        stops: stopsText
      })
      return withInline(label, summary)
    }
    default:
      return { text: label }
  }
}

function withInline(label: string, value: string): { text: string } {
  return { text: value ? `${label}: ${value}` : label }
}

type CardBlock = Exclude<TurnBlock, { kind: 'text' | 'media' }>

/**
 * A turn's blocks as they are built: text goes to the text before it when
 * nothing with a card stands between them, and a card's place is where its
 * call was made — so a block is only ever added at the end, and a run that
 * called nothing with a card is one text, as it always was.
 */
function createBlocks() {
  const blocks: TurnBlock[] = []
  const cards = new Map<string, CardBlock>()
  // Legacy gallery URLs the run's searches have shown so far.
  const shown: string[] = []
  let texts = 0

  const card = (block: CardBlock) => {
    blocks.push(block)
    cards.set(block.key, block)
  }

  const searchMedia = (result: ChatToolResultMessage) => {
    if (result.isError || !Array.isArray(result.details)) return
    const results = result.details as WebSearchResult[]
    const fresh = searchMediaUrls(results).filter((url) => !shown.includes(url))
    if (fresh.length === 0) return
    blocks.push({
      kind: 'media',
      key: `media:${result.toolCallId}`,
      results,
      shown: shown.join('\n')
    })
    shown.push(...fresh)
  }

  return {
    blocks,
    searchMedia,
    text(
      text: string,
      compiledInteractiveUI?: ChatAssistantMessage['compiledInteractiveUI']
    ) {
      const compiled = compiledInteractiveUI?.filter((fence) =>
        text.includes(fence.body)
      )
      const last = blocks.at(-1)
      if (last?.kind === 'text') {
        last.text += `\n\n${text}`
        if (compiled?.length)
          last.compiledInteractiveUI = [
            ...(last.compiledInteractiveUI ?? []),
            ...compiled
          ]
      } else {
        blocks.push({
          kind: 'text',
          key: `text:${texts++}`,
          text,
          ...(compiled?.length ? { compiledInteractiveUI: compiled } : {})
        })
      }
    },
    call(id: string, name: string, args?: Record<string, unknown>) {
      if (name === TOOL_NAMES.imageGeneration) {
        const prompt = typeof args?.prompt === 'string' ? args.prompt : ''
        card({ kind: 'image', key: id, prompt })
      } else if (name === TOOL_NAMES.createArtifact) {
        // The code is written into the call's arguments token by token: the
        // card's place shows it being written until the result lands.
        const pick = (key: string) =>
          typeof args?.[key] === 'string' ? (args[key] as string) : ''
        card({
          kind: 'tool',
          key: id,
          toolName: name,
          draft: { title: pick('title'), code: pick('code') }
        })
      } else if (hasToolCard(name) && !foldsIntoTimeline(name)) {
        // A folded tool's card (a command run, a file written) hangs under
        // its timeline row, not here.
        card({ kind: 'tool', key: id, toolName: name })
      }
    },
    result(result: ChatToolResultMessage) {
      const { toolCallId: id, toolName } = result
      const held = cards.get(id)
      if (toolName === TOOL_NAMES.webSearch) {
        // Older rows can carry a result without its call.
        searchMedia(result)
      } else if (held?.kind === 'tool' && result.isError) {
        // A failed tool is a line of the timeline, not a card.
        blocks.splice(blocks.indexOf(held), 1)
      } else if (held) {
        held.result = result
      } else if (toolName === TOOL_NAMES.imageGeneration) {
        // A result whose call the run does not hold: a row from before calls
        // were kept. Its card goes where the result arrived.
        card({ kind: 'image', key: id, prompt: '', result })
      } else if (
        !result.isError &&
        hasToolCard(toolName ?? '') &&
        !foldsIntoTimeline(toolName ?? '')
      ) {
        card({ kind: 'tool', key: id, toolName, result })
      }
    }
  }
}

/**
 * A run's assistant/toolResult messages as one turn: thinking and tools as a
 * timeline above the answer — its text and its tools' cards, in run order.
 */
function buildAssistantTurn(
  runId: string,
  turnMessages: ChatMessage[]
): AssistantTurn {
  const steps: TimelineStep[] = []
  const answer = createBlocks()
  let timestamp = 0
  const pendingToolCalls: AssistantTurn['pendingToolCalls'] = []
  const toolCards: ChatToolResultMessage[] = []
  const webSearchResults: WebSearchResult[] = []
  // A run that searched more than once names each result row's query: rows
  // of parallel searches look alike otherwise.
  const searchQueries = new Map<string, string>()
  const searchResultsByCall = new Map<string, ChatToolResultMessage>()
  const placedSearchCalls = new Set<string>()
  for (const msg of turnMessages) {
    if (msg.role === 'toolResult' && msg.toolName === TOOL_NAMES.webSearch) {
      searchResultsByCall.set(msg.toolCallId, msg)
    }
    if (msg.role !== 'assistant') continue
    for (const block of (msg as ChatAssistantMessage).content) {
      const query = (block as { arguments?: { query?: unknown } }).arguments
        ?.query
      if (
        block.type === 'toolCall' &&
        block.name === TOOL_NAMES.webSearch &&
        typeof query === 'string' &&
        query.trim()
      )
        searchQueries.set(block.id, query.trim())
    }
  }
  const namesQueries = searchQueries.size > 1

  for (const msg of turnMessages) {
    if (msg.role === 'assistant') {
      const assistantMsg = msg as ChatAssistantMessage
      timestamp = assistantMsg.timestamp
      // Text beside calls that only fetch something is the model at work:
      // it goes into the timeline, not the answer.
      const calls = assistantMsg.content.filter((b) => b.type === 'toolCall')
      const narrates =
        calls.length > 0 && !calls.some((c) => keepsTextInAnswer(c.name))
      for (const block of assistantMsg.content) {
        if (block.type === 'thinking' && block.thinking?.trim()) {
          steps.push({ type: 'thinking', text: block.thinking })
        } else if (block.type === 'toolCall') {
          const preview = getToolCallPreview(block.name, block.arguments)
          steps.push({
            type: 'toolCall',
            text: preview.text,
            toolName: block.name,
            toolCallId: block.id,
            codeArgument: preview.codeArgument,
            ...(preview.imagePrompt ? { imagePrompt: preview.imagePrompt } : {})
          })
          pendingToolCalls.push({ name: block.name, id: block.id })
          if (block.name === TOOL_NAMES.webSearch) {
            // Parallel searches can finish in either order. Anchor historical
            // media without Interactive UI references at its original call.
            const result = searchResultsByCall.get(block.id)
            if (result) {
              answer.searchMedia(result)
              placedSearchCalls.add(block.id)
            }
          } else {
            answer.call(block.id, block.name, block.arguments)
          }
        } else if (block.type === 'text' && block.text.trim()) {
          if (narrates) {
            steps.push({ type: 'narration', text: block.text })
          } else {
            answer.text(block.text, assistantMsg.compiledInteractiveUI)
          }
        }
      }
    } else if (msg.role === 'toolResult') {
      const toolResult = msg as ChatToolResultMessage
      // Remove the matching pending tool call
      // react-doctor/js-index-maps: false positive — pendingToolCalls mutates
      // (splice) each iteration, so a pre-built Map would be stale mid-loop.
      const pendingIdx = pendingToolCalls.findIndex(
        (tc) => tc.id === toolResult.toolCallId
      )
      if (pendingIdx >= 0) pendingToolCalls.splice(pendingIdx, 1)
      if (
        toolResult.toolName !== TOOL_NAMES.webSearch ||
        !placedSearchCalls.has(toolResult.toolCallId)
      ) {
        answer.result(toolResult)
      }

      if (toolResult.toolName === TOOL_NAMES.imageGeneration) {
        const call = steps.find(
          (step) =>
            step.type === 'toolCall' &&
            step.toolCallId === toolResult.toolCallId
        )
        if (call) {
          const images = (
            toolResult.details as ImageGenerationDetails | undefined
          )?.images
          const ready =
            Array.isArray(images) &&
            images.some((image) => image && imageSrcOf(image))
          const status = toolResult.isError
            ? 'error'
            : ready
              ? 'complete'
              : 'unavailable'
          call.text = i18n.t(`chat:imageGeneration.status.${status}`)
        }
      }

      if (!toolResult.isError && foldsIntoTimeline(toolResult.toolName ?? '')) {
        // A folded tool's card hangs under its call's row in the timeline.
        // react-doctor/js-index-maps: false positive — one lookup per result
        // on a run's short step list.
        const call = steps.find(
          (s) => s.type === 'toolCall' && s.toolCallId === toolResult.toolCallId
        )
        if (call) call.toolResult = toolResult
      }

      if (toolResult.isError) {
        // react-doctor/js-index-maps: false positive — one-shot lookup on a
        // local array per iteration; overhead of building a Map exceeds benefit.
        const errorText =
          toolResult.content.find((c) => c.type === 'text')?.text ??
          i18n.t('chat:toolPreview.toolFailed', {
            tool: toolLabel(toolResult.toolName)
          })
        steps.push({
          type: 'toolResult',
          text: errorText,
          isError: true,
          toolName: toolResult.toolName
        })
      }

      if (
        toolResult.toolName === TOOL_NAMES.searchChatHistory &&
        !toolResult.isError &&
        Array.isArray(toolResult.details)
      ) {
        const results = toolResult.details as ChatHistorySource[]
        steps.push({
          type: 'toolResult',
          text: i18n.t('chat:thinkingTimeline.searchResultCount', {
            count: results.length
          }),
          toolName: toolResult.toolName,
          chatHistoryResults: results
        })
      }

      if (
        toolResult.toolName === TOOL_NAMES.webSearch &&
        !toolResult.isError &&
        Array.isArray(toolResult.details) &&
        toolResult.details.length > 0
      ) {
        // Collect webSearch results and add as timeline step
        const results = toolResult.details as WebSearchResult[]
        webSearchResults.push(...results)
        steps.push({
          type: 'toolResult',
          text:
            namesQueries && searchQueries.has(toolResult.toolCallId)
              ? i18n.t('chat:toolPreview.webSearchResultCountFor', {
                  count: results.length,
                  query: searchQueries.get(toolResult.toolCallId)
                })
              : i18n.t('chat:toolPreview.webSearchResultCount', {
                  count: results.length
                }),
          toolName: TOOL_NAMES.webSearch,
          webSearchResults: results
        })
      } else if (
        toolResult.toolName === TOOL_NAMES.webFetch &&
        !toolResult.isError &&
        toolResult.details &&
        typeof toolResult.details === 'object' &&
        !Array.isArray(toolResult.details) &&
        typeof (toolResult.details as { link?: unknown }).link === 'string' &&
        typeof (toolResult.details as { rank?: unknown }).rank === 'number'
      ) {
        // A fetched page is a citeable source too — register it so the
        // model's 【N-source】 markers resolve, and still show the card.
        webSearchResults.push(toolResult.details as unknown as WebSearchResult)
        toolCards.push(toolResult)
      } else if (!toolResult.isError) {
        // Non-webSearch successful tool results → render as cards
        toolCards.push(toolResult)
      }
    }
  }

  // The server-stamped turn duration on the last assistant message; a run
  // still streaming has none yet, and the header shows none for it.
  let durationMs = 0
  for (let i = turnMessages.length - 1; i >= 0; i--) {
    const m = turnMessages[i]
    if (m.role === 'assistant') {
      const stamped = (m as ChatAssistantMessage).durationMs
      if (typeof stamped === 'number') {
        durationMs = stamped
        break
      }
    }
  }
  const lastBlock = answer.blocks.at(-1)
  const followUpBlock =
    lastBlock?.kind === 'text' ? splitFollowUps(lastBlock.text) : null
  if (lastBlock?.kind === 'text' && followUpBlock)
    lastBlock.text = followUpBlock.body
  const body = answer.blocks
    .flatMap((block) =>
      block.kind === 'text' && block.text ? [block.text] : []
    )
    .join('\n\n')
  return {
    runId,
    messages: turnMessages,
    steps,
    blocks: answer.blocks,
    body,
    followUps: followUpBlock?.followUps,
    timestamp,
    pendingToolCalls,
    toolCards,
    durationMs,
    hasContent:
      steps.length > 0 ||
      body.length > 0 ||
      pendingToolCalls.length > 0 ||
      toolCards.length > 0,
    webSearchResults
  }
}

/**
 * Segments from the previous pass, keyed by their first message's id. While a
 * reply streams, `messages` is a new array on every frame but only its last
 * element is a new object; with a cache, every segment whose messages are the
 * same objects as last time comes back as the *same* segment. That identity is
 * what `AssistantTurnSegment`'s memo (and the citation arrays below) key on —
 * without it each frame rebuilt, and re-rendered, the entire transcript.
 */
export type SegmentCache = Map<string, Segment>

const splitMessages = new WeakMap<ChatMessage, ChatMessage>()

/**
 * An assistant message with a `<thinking>` span the model wrote into its text
 * split out as a thinking block, for the timeline — the kernel does this as it
 * streams, but messages saved before it did hold the span as text. The same
 * object for the same message (and the message itself when there is nothing
 * to split), so the segment cache still sees the turn as unchanged.
 */
function withThinkingTagsSplit(message: ChatMessage): ChatMessage {
  if (message.role !== 'assistant') return message
  const cached = splitMessages.get(message)
  if (cached) return cached
  const content = splitThinkingTagsInContent(message.content)
  const split =
    content === message.content
      ? message
      : ({ ...message, content } as ChatAssistantMessage)
  splitMessages.set(message, split)
  return split
}

function sameMessages(a: ChatMessage[], b: ChatMessage[]): boolean {
  if (a.length !== b.length) return false
  for (let i = 0; i < a.length; i++) {
    if (a[i] !== b[i]) return false
  }
  return true
}

/**
 * Group messages into segments: a user message, the assistant + toolResult
 * messages of one run (keyed by `runId`), or a regenerate group — its question
 * and the answers on show — where the group's first run stands. A message
 * without a `runId` — a fixture, a row older than the column — joins the run
 * of the user message before it, which is the same grouping.
 */
// eslint-disable-next-line react-refresh/only-export-components -- pure helper, exported for tests
export function groupIntoSegments(
  messages: ChatMessage[],
  cache?: SegmentCache
): Segment[] {
  // `null` holds the place of a group until all of its messages are in.
  const segments: Array<Segment | null> = []
  const seen: SegmentCache = new Map()
  let turnBuffer: ChatMessage[] = []
  let turnRunId = ''
  let currentRun = ''

  const runs = runAttemptInfos(messages)
  const groupOfRun = regenerateGroups(runs)
  const groups = new Map<string, { at: number; messages: ChatMessage[] }>()

  const turnOf = (runId: string, raw: ChatMessage[]) => {
    const key = `run:${runId}`
    const cached = cache?.get(key)
    const turnMessages = raw.map((m) => withThinkingTagsSplit(m))
    const segment: Segment =
      cached?.type === 'assistantTurn' &&
      sameMessages(cached.turn.messages, turnMessages)
        ? cached
        : {
            type: 'assistantTurn',
            turn: buildAssistantTurn(runId, turnMessages)
          }
    seen.set(key, segment)
    return segment
  }

  const flushTurn = () => {
    if (turnBuffer.length > 0) {
      const segment = turnOf(turnRunId, turnBuffer)
      if (segment.turn.hasContent) segments.push(segment)
      turnBuffer = []
    }
  }

  for (const msg of messages) {
    const runId =
      msg.role === 'user'
        ? (msg.runId ?? msg.id)
        : (msg.runId ?? currentRun ?? msg.id)
    const groupId = groupOfRun.get(runId)
    if (groupId) {
      flushTurn()
      if (msg.role === 'user') currentRun = runId
      let group = groups.get(groupId)
      if (!group) {
        group = { at: segments.length, messages: [] }
        groups.set(groupId, group)
        segments.push(null)
      }
      group.messages.push(msg)
    } else if (msg.role === 'user') {
      flushTurn()
      currentRun = runId
      const key = `user:${msg.id}`
      const cached = cache?.get(key)
      const segment: Segment =
        cached?.type === 'user' && cached.message === msg
          ? cached
          : { type: 'user', message: msg }
      seen.set(key, segment)
      segments.push(segment)
    } else {
      if (turnBuffer.length > 0 && runId !== turnRunId) flushTurn()
      turnRunId = runId
      turnBuffer.push(msg)
    }
  }
  flushTurn()

  for (const [groupId, group] of groups) {
    const key = `group:${groupId}`
    const locked = isLocked(runs, groupId)
    const cached = cache?.get(key)
    const segment =
      cached?.type === 'compare' &&
      cached.locked === locked &&
      sameMessages(cached.messages, group.messages)
        ? cached
        : buildCompareSegment(groupId, group.messages, locked, turnOf)
    if (!segment) continue
    // A reused segment's turns are in use too: they stay in the cache.
    if (segment === cached) {
      for (const turn of [...segment.columns, segment.folded]) {
        if (turn) turnOf(turn.runId, turn.messages)
      }
    }
    seen.set(key, segment)
    segments[group.at] = segment
  }

  // Keep only what this pass saw, so a long-lived cache can't outgrow the chat.
  if (cache) {
    cache.clear()
    for (const [key, segment] of seen) cache.set(key, segment)
  }

  return segments.filter((segment) => segment !== null)
}

/**
 * The group each run of a regenerate group belongs to, by run id: every run
 * that re-asks another (`alternateOf`) or carries a state, and the run they
 * name. An ordinary run is in no group.
 */
function regenerateGroups(
  runs: ReturnType<typeof runAttemptInfos>
): Map<string, string> {
  const groupIds = new Set<string>()
  for (const run of runs) {
    if (run.alternateOf || run.attempt) {
      groupIds.add(run.alternateOf ?? run.runId)
    }
  }
  const groupOfRun = new Map<string, string>()
  if (groupIds.size === 0) return groupOfRun
  for (const run of runs) {
    const groupId = run.alternateOf ?? run.runId
    if (groupIds.has(groupId)) groupOfRun.set(run.runId, groupId)
  }
  return groupOfRun
}

/**
 * A regenerate group's messages as what is on show: the newest two answers
 * that are neither folded nor hidden (one, once the group is settled), and
 * the folded one. `null` for a group with nothing to show.
 */
function buildCompareSegment(
  groupId: string,
  messages: ChatMessage[],
  locked: boolean,
  turnOf: (
    runId: string,
    messages: ChatMessage[]
  ) => Extract<Segment, { type: 'assistantTurn' }>
): CompareSegment | null {
  const runs = new Map<string, { asked: ChatMessage; rest: ChatMessage[] }>()
  let current = ''
  for (const msg of messages) {
    if (msg.role === 'user') {
      current = msg.runId ?? msg.id
      runs.set(current, { asked: msg, rest: [] })
    } else {
      runs.get(msg.runId ?? current)?.rest.push(msg)
    }
  }

  const shown: Array<{ asked: ChatMessage; turn: AssistantTurn }> = []
  let folded: AssistantTurn | null = null
  for (const [runId, { asked, rest }] of runs) {
    const attempt = asked.role === 'user' ? asked.attempt : null
    if (attempt === 'hidden') continue
    const { turn } = turnOf(runId, rest)
    if (attempt === 'folded') folded = turn
    else shown.push({ asked, turn })
  }
  if (shown.length === 0 && folded === null) return null

  const columns = shown.slice(-2)
  return {
    type: 'compare',
    groupId,
    question: columns[0]?.asked ?? messages[0],
    columns:
      columns.length > 0
        ? columns.map((c) => c.turn)
        : [folded as AssistantTurn],
    folded: columns.length > 0 ? folded : null,
    locked,
    messages
  }
}

/** What `buildCitationSources` returned last time, to reuse arrays from. */
export interface CitationSourcesCache {
  base?: WebSearchResult[]
  turns: AssistantTurn[]
  sources: WebSearchResult[][]
}

// An unloaded source has no extract. A compact history row omits that
// same empty field. Keep the previous citation array only when the two
// representations agree, including metadata used by cards and images.
function sameCitation(a: WebSearchResult, b: WebSearchResult) {
  return (
    a === b ||
    (a.rank === b.rank &&
      a.link === b.link &&
      a.title === b.title &&
      (a.content ?? '') === (b.content ?? '') &&
      (a.snippet ?? '') === (b.snippet ?? '') &&
      a.siteName === b.siteName &&
      a.hostname === b.hostname &&
      a.age === b.age &&
      a.favicon === b.favicon &&
      a.thumbnail === b.thumbnail &&
      a.media === b.media &&
      a.rich === b.rich)
  )
}

/**
 * Every web-search source seen through each assistant turn, in chat order — a
 * turn can cite a source an earlier turn found, so badge resolution needs the
 * cumulative set. A turn's array only changes if that turn or one before it
 * did; otherwise the previous array is handed back, because `Markdown` is
 * memoized on its identity: a fresh array per frame re-parsed every message in
 * any chat that had run a web search.
 *
 * The answers of a regenerate group are attempts at one question: each sees
 * what came before the group and its own sources, never the other's; what
 * follows the group sees the answers on show.
 */
// eslint-disable-next-line react-refresh/only-export-components -- pure helper, exported for tests
export function buildCitationSources(
  segments: Segment[],
  cache?: CitationSourcesCache,
  // The sources of the runs before the first one loaded (`olderSources`):
  // every turn can cite them.
  base: WebSearchResult[] = NO_SOURCES
): Map<AssistantTurn, WebSearchResult[]> {
  const map = new Map<AssistantTurn, WebSearchResult[]>()
  const turns: AssistantTurn[] = []
  const sources: WebSearchResult[][] = []
  const acc: WebSearchResult[] = base.slice()
  let previousIndex = 0
  let prefixUnchanged = cache?.base === base

  const record = (turn: AssistantTurn, build: () => WebSearchResult[]) => {
    const sameTurn = cache?.turns[previousIndex] === turn
    prefixUnchanged = prefixUnchanged && sameTurn
    let forTurn =
      prefixUnchanged && cache ? cache.sources[previousIndex] : build()
    // Prepending moves the old first turn down. Compare the cumulative
    // sources once at that seam, then reuse the entire unchanged suffix.
    if (!prefixUnchanged && previousIndex === 0 && sameTurn && cache) {
      const old = cache.sources[0]
      if (
        old.length === forTurn.length &&
        old.every((s, i) => sameCitation(s, forTurn[i]))
      ) {
        prefixUnchanged = true
        forTurn = old
      }
    }
    if (sameTurn) previousIndex++
    turns.push(turn)
    sources.push(forTurn)
    map.set(turn, forTurn)
  }

  for (const segment of segments) {
    if (segment.type === 'assistantTurn') {
      acc.push(...segment.turn.webSearchResults)
      record(segment.turn, () => acc.slice())
    } else if (segment.type === 'compare') {
      const before = acc.slice()
      for (const turn of [...segment.columns, segment.folded]) {
        if (!turn) continue
        record(turn, () => [...before, ...turn.webSearchResults])
      }
      for (const turn of segment.columns) acc.push(...turn.webSearchResults)
    }
  }

  if (cache) {
    cache.base = base
    cache.turns = turns
    cache.sources = sources
  }
  return map
}

function Messages({
  chatId,
  status,
  messages,
  regenerate,
  chooseAttempt,
  showDiscover,
  runError,
  hasOlder = false,
  loadingOlder = false,
  loadOlder,
  olderSources = NO_SOURCES,
  olderQuestions = NO_QUESTIONS,
  historyIds
}: MessagesProps) {
  const { t } = useTranslation('chat')
  const isLoading = status === 'streaming' || status === 'submitted'
  const { data: settings } = useSettings()
  const chatBoxRef = useRef<HTMLDivElement>(null)
  const transcriptRef = useRef<HTMLDivElement>(null)
  // Follow intent is independent of the current distance: a growing media
  // card can push the end past the viewport before the resize is delivered.
  const followingEnd = useRef(true)
  const seekingEnd = useRef(false)
  const lastScrollTop = useRef(0)
  const programmaticTop = useRef<number | null>(null)
  const [showScrollButton, setShowScrollButton] = useState(false)

  // Discover only reshapes the landing screen when it's the true home route
  // AND the user has opted in. Gating on `showDiscover` alone would top-align
  // every existing user's greeting even though Discover defaults off.
  const discoverActive =
    (showDiscover ?? false) && (settings?.discover?.enabled ?? false)

  // The greeting only gives up its centered position once the feed actually
  // has recommendations to show. Enabled-but-empty (first opt-in, a warming
  // feed, a failed refresh) keeps the original, uncluttered welcome page.
  const { feed: discoverFeed } = useDiscoverFeed(discoverActive)
  const discoverHasContent =
    discoverActive && (discoverFeed?.groups.length ?? 0) > 0

  // Caches of the previous pass, so unchanged segments (and their citation
  // arrays) keep their identity from frame to frame — see `SegmentCache`. Both
  // are pure memo tables: same input, same output, whatever is in them. Turn
  // labels are translated when a turn is built, hence a fresh pair per `t`.
  const caches = useMemo(
    () => ({
      segments: new Map() as SegmentCache,
      citations: { turns: [], sources: [] } as CitationSourcesCache
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- turn labels depend on the locale
    [t]
  )

  const segments = useMemo(
    () => groupIntoSegments(messages, caches.segments),
    [messages, caches]
  )

  // The messages the chat opened with: history, rendered in place. Only a
  // run that starts after that is "fresh" and gets an entrance — the whole
  // transcript rising on every open would be motion without a purpose.
  // So is a page of older history loaded since (`historyIds`).
  const [openedWith] = useState(() => {
    const ids = new Set(messages.map((m) => m.id))
    for (const id of historyIds ?? []) ids.add(id)
    return ids
  })
  const isFresh = (runId: string) =>
    !openedWith.has(runId) && !historyIds?.has(runId)

  // The rail lists what is on screen: a regenerate group asks its question
  // once, however many attempts stand behind it.
  const questions = useMemo(() => questionsOf(segments), [segments])

  // Keyed by the segment object (same memoized refs used in render below).
  const citationSourcesByTurn = useMemo(
    () => buildCitationSources(segments, caches.citations, olderSources),
    [segments, caches, olderSources]
  )

  const scrollToBottom = useCallback((behavior: ScrollBehavior = 'instant') => {
    const el = chatBoxRef.current
    if (!el) return
    followingEnd.current = true
    seekingEnd.current = behavior === 'smooth'
    const top = Math.max(0, el.scrollHeight - el.clientHeight)
    programmaticTop.current = seekingEnd.current ? null : top
    lastScrollTop.current = el.scrollTop
    el.scrollTo({ top, behavior })
    setShowScrollButton(false)
  }, [])

  // An existing chat opens at its latest reply before the first paint.
  useLayoutEffect(() => {
    scrollToBottom('instant')
  }, [scrollToBottom])

  useLayoutEffect(() => {
    const el = chatBoxRef.current
    const transcript = transcriptRef.current
    if (!el || !transcript) return
    // ResizeObserver sees real layout growth, including charts, thumbnails,
    // completed streamed cards and changes to the composer/viewport. It
    // coalesces growth to a frame instead of animating every token.
    const observer = new ResizeObserver(() => {
      if (followingEnd.current) {
        scrollToBottom('instant')
      } else {
        setShowScrollButton(
          el.scrollHeight - el.scrollTop - el.clientHeight >=
            AT_BOTTOM_THRESHOLD
        )
      }
    })
    observer.observe(transcript)
    observer.observe(el)
    return () => observer.disconnect()
  }, [scrollToBottom])

  // Submit: force-scroll to bottom so user sees their message + spinner.
  useEffect(() => {
    if (status === 'submitted') {
      // False positive for react-doctor/no-adjust-state-on-prop-change:
      // scrollToBottom() is an imperative DOM scroll — not a setState that copies
      // a prop into state. The rule flags all calls inside prop-keyed effects but
      // this side-effect on a status transition is intentional and correct.
      // react-doctor-disable-next-line react-doctor/no-adjust-state-on-prop-change -- DOM scroll, not a prop copy
      scrollToBottom('instant')
    }
  }, [status, scrollToBottom])

  const { requestOlder, nearTop } = useOlderHistoryScroll(chatBoxRef, {
    firstId: messages[0]?.id,
    hasOlder,
    loadingOlder,
    loadOlder
  })

  // Opened from Search chats: at the message that matched, its words marked.
  useRevealSearchHit(chatBoxRef, requestOlder)

  const handleScroll = useCallback(() => {
    const el = chatBoxRef.current
    if (!el) return
    const distance = el.scrollHeight - el.scrollTop - el.clientHeight
    const atEnd = distance <= FOLLOW_END_THRESHOLD
    const reachedProgrammaticTop =
      programmaticTop.current !== null &&
      Math.abs(el.scrollTop - programmaticTop.current) <= FOLLOW_END_THRESHOLD
    programmaticTop.current = null

    if (atEnd) {
      followingEnd.current = true
      seekingEnd.current = false
    } else if (
      !reachedProgrammaticTop &&
      (!seekingEnd.current || el.scrollTop < lastScrollTop.current - 1)
    ) {
      followingEnd.current = false
      seekingEnd.current = false
    }
    nearTop(el.scrollTop < lastScrollTop.current)
    lastScrollTop.current = el.scrollTop
    setShowScrollButton(
      !followingEnd.current && distance >= AT_BOTTOM_THRESHOLD
    )
  }, [nearTop])

  // A trackpad scroll away from the end must win even if a card grows in
  // the same frame, before the browser has dispatched its scroll event.
  const handleWheel = useCallback((event: React.WheelEvent<HTMLElement>) => {
    const el = chatBoxRef.current
    if (
      !event.ctrlKey &&
      event.deltaY < 0 &&
      Math.abs(event.deltaY) > Math.abs(event.deltaX) &&
      el &&
      el.scrollTop > 0
    ) {
      followingEnd.current = false
      seekingEnd.current = false
      programmaticTop.current = null
    }
  }, [])

  const showOlderSpinner = useDelayed(loadingOlder)
  const hasToc = (olderQuestions?.length ?? 0) + questions.length >= 2

  return (
    <div className="relative flex min-w-0 flex-1 flex-col overflow-hidden">
      <section
        className={cn(
          // A query container: a comparison takes its width from the chat
          // area (`cqw`), not from the reading column it stands in.
          'no-scrollbar @container flex flex-1 flex-col items-center gap-8 overflow-y-scroll px-6 pt-[calc(1rem+var(--chat-header-inset,0rem))] transition-[padding] duration-200 ease-out [overflow-anchor:none]',
          // Reserve right gutter on narrow panes (e.g. minimum width with the
          // right drawer open) so the floating TOC dots never collide with text;
          // wider panes already center `max-w-(--chat-measure)` with spare margin.
          hasToc && 'pr-9 @[50rem]:pr-6',
          // Room for the floating composer to clear the last message — but
          // only once it's floating (the landing screen keeps it in flow).
          // The height of the dock in `chat.tsx` (`--composer-dock`: its
          // 48px button space, the pill and the 24px under it), never under 10rem.
          messages.length === 0
            ? 'pb-6'
            : 'pb-[max(10rem,calc(var(--composer-dock,0px)+1rem))]'
        )}
        data-chat-scroll=""
        ref={chatBoxRef}
        onScroll={handleScroll}
        onWheel={handleWheel}
      >
        {messages.length === 0 && (
          <div
            className={cn(
              ENTER_UP,
              'mx-auto flex size-full max-w-(--chat-measure) flex-col px-8',
              discoverHasContent
                ? 'justify-start pt-4'
                : 'justify-center md:mt-20'
            )}
          >
            {/* The generic greeting is filler once a personalized feed fills
                the screen — drop it and let Discover be the landing content. */}
            {!discoverHasContent && (
              <>
                <OdyMark className="mb-5 -ml-1 size-13" />
                <p className="text-3xl leading-[1.15] font-semibold tracking-tight text-balance">
                  {t('messageList.greetingTitle')}
                </p>
                <p className="text-muted-foreground mt-2 text-base">
                  {t('messageList.greetingSubtitle')}
                </p>
              </>
            )}
            {discoverActive && <DiscoverFeed />}
          </div>
        )}

        {/* Only in-flow rows should set the scroll range. A positioned child
            extending past the final row must not create extra screens below
            it. Clip just that axis: comparisons can still use the gutters. */}
        <div
          ref={transcriptRef}
          className="w-full max-w-(--chat-measure) shrink-0 overflow-y-clip [overflow-clip-margin:8px]"
          data-chat-transcript=""
        >
          {showOlderSpinner && (
            <div
              className="text-muted-foreground pointer-events-none flex h-0 items-start justify-center"
              aria-label={t('history.loadingOlder')}
            >
              <Spinner />
            </div>
          )}
          {segments.map((segment, segIdx) => {
            if (segment.type === 'user') {
              return (
                <UserSegment
                  key={segment.message.id}
                  message={segment.message}
                  fresh={isFresh(segment.message.runId ?? segment.message.id)}
                />
              )
            }

            const isLastSegment = segIdx === segments.length - 1
            const turnIsStreaming = isLoading && isLastSegment

            if (segment.type === 'compare') {
              // While two answers are compared they take the width of the
              // chat; the question stays in the reading column, where every
              // other question is.
              return (
                <div key={`group-${segment.groupId}`}>
                  <UserSegment
                    message={segment.question}
                    fresh={isFresh(segment.groupId)}
                  />
                  <div
                    className={cn(segment.columns.length > 1 && COMPARE_FRAME)}
                  >
                    <CompareTurns
                      chatId={chatId}
                      segment={segment}
                      citationSources={citationSourcesByTurn}
                      streaming={turnIsStreaming}
                      regenerate={isLastSegment ? regenerate : undefined}
                      choose={chooseAttempt}
                      runError={runError}
                      opened={openedWith}
                    />
                  </div>
                </div>
              )
            }

            return (
              <AssistantTurnSegment
                key={`run-${segment.turn.runId}`}
                chatId={chatId}
                turn={segment.turn}
                citationSources={citationSourcesByTurn.get(segment.turn)}
                isStreaming={turnIsStreaming}
                // Only the last question can be asked again: Regenerate
                // re-asks it, whichever answer the button stands under.
                regenerate={isLastSegment ? regenerate : undefined}
                fresh={isFresh(segment.turn.runId)}
                error={
                  runError?.runId === segment.turn.runId
                    ? runError.message
                    : undefined
                }
              />
            )
          })}

          {/* A run that failed before any step completed has no turn to
              carry its error; it shows under the prompt. */}
          {runError && !showsRun(segments, runError.runId) && (
            <p role="alert" className="text-destructive mb-8 text-sm">
              {t('run.error', { message: runError.message })}
            </p>
          )}

          {shouldShowMessageSpinner(segments, isLoading) && <MessageSpinner />}
        </div>
      </section>

      <ChatToc
        scrollContainerRef={chatBoxRef}
        messages={questions}
        older={olderQuestions}
        loadThrough={requestOlder}
      />

      {showScrollButton && messages.length > 0 && (
        <Button
          variant="secondary"
          size="icon-lg"
          onClick={() =>
            scrollToBottom(
              settings?.reduceMotion ||
                window.matchMedia('(prefers-reduced-motion: reduce)').matches
                ? 'instant'
                : 'smooth'
            )
          }
          className="bg-popover border-border absolute bottom-[max(5.5rem,calc(var(--composer-dock,0px)-3.375rem))] left-1/2 z-30 -translate-x-1/2 rounded-full shadow-sm"
          aria-label={t('messageList.scrollToBottom')}
        >
          <HugeiconsIcon icon={ArrowDownIcon} />
        </Button>
      )}
    </div>
  )
}

export default memo(Messages)
