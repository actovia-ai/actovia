import crypto from 'crypto'

import type { Model } from '@earendil-works/pi-ai'

import type { LcmContextItem } from '../../db/schema'
import { completeSimple } from '../utils/complete'
import { digestAll } from './aging'
import {
  dbMessageToLlmMessage,
  projectedContextRuns,
  type RunGroup
} from './context-assembler'
import { getSummaryPromptForDepth } from './prompts'
import {
  getContextItems,
  getLatestLeafSummary,
  getMessageById,
  getMessagesByIds,
  getSummariesByIds,
  insertSummary,
  linkSummaryToMessages,
  linkSummaryToParents,
  replaceContextRange
} from './queries'
import { estimateTokens } from './token-counter'

const LEAF_CHUNK_TOKENS = 20_000
const LEAF_TARGET_MAX = 1_200
const CONDENSED_TARGET_MAX = 2_000
const LEAF_MIN_FANOUT = 8
const CONDENSED_MIN_FANOUT = 4

interface CompactionBudget {
  targetTokens?: number
  freshTailTokens?: number
  onStart?: () => void
}

function totalTokens(items: LcmContextItem[]): number {
  return items.reduce((sum, item) => sum + (item.tokenCount ?? 0), 0)
}

function generateSummaryId(content: string): string {
  const hash = crypto
    .createHash('sha256')
    .update(content + Date.now())
    .digest('hex')
  return `sum_${hash.slice(0, 16)}`
}

function extractText(content: unknown): string {
  if (Array.isArray(content)) {
    return content
      .filter((c): c is { type: 'text'; text: string } => c?.type === 'text')
      .map((c) => c.text)
      .join('\n')
  }
  if (typeof content === 'string') return content
  return JSON.stringify(content)
}

async function callLlm(
  model: Model<string>,
  apiKey: string,
  systemPrompt: string,
  userContent: string,
  targetMax: number,
  retry: boolean
): Promise<string> {
  const limit = retry ? Math.max(1, Math.floor(targetMax * 0.7)) : targetMax
  const targetNote = `Use at most ${limit} tokens. Keep only the details the next turn needs and references for retrieving the rest.`

  const result = await completeSimple(
    model,
    {
      systemPrompt: `${systemPrompt}\n\n${targetNote}`,
      messages: [
        {
          role: 'user',
          content: [{ type: 'text', text: userContent }],
          timestamp: Date.now()
        }
      ]
    },
    {
      apiKey,
      maxTokens: Math.min(
        model.maxTokens || 4096,
        Math.max(1024, targetMax * 3)
      )
    }
  )

  const text = result.content
    .filter((c): c is { type: 'text'; text: string } => c.type === 'text')
    .map((c) => c.text)
    .join('')
    .trim()

  return text || ''
}

async function summarizeWithFallback(
  model: Model<string>,
  apiKey: string,
  systemPrompt: string,
  userContent: string,
  targetMax: number
): Promise<string | null> {
  if (targetMax < 1) return null
  let shortest: string | null = null
  for (const retry of [false, true]) {
    const text = await callLlm(
      model,
      apiKey,
      systemPrompt,
      userContent,
      targetMax,
      retry
    )
    if (text && estimateTokens(text) <= targetMax) return text
    if (text && (shortest === null || text.length < shortest.length))
      shortest = text
  }
  // A provider may return no text or ignore the requested size. Bound the
  // excerpt too, with the original messages linked for recall.
  const marker = '\n[Excerpt; retrieve the full context with recall]'
  if (estimateTokens(marker) >= targetMax) return null
  const source = shortest ?? userContent
  let end = Math.min(
    source.length,
    Math.floor((targetMax - estimateTokens(marker)) * 3.5)
  )
  if (end < source.length && /[\uD800-\uDBFF]/u.test(source[end - 1])) end--
  return source.slice(0, end).trimEnd() + marker
}

/**
 * The runs before the fresh tail. Keep the newest answer whole, and keep
 * earlier runs verbatim while both the run limit and the token budget allow.
 * Runs the model does not see (a regenerate
 * group's folded and hidden attempts) are not among them, so such an answer
 * never reaches a summary; the span a summary replaces takes their context
 * items with it.
 */
async function compactableRuns(
  items: LcmContextItem[],
  freshTailRuns: number,
  budget: CompactionBudget
): Promise<RunGroup[]> {
  const rows = await getMessagesByIds(
    items.filter((i) => i.kind === 'message').map((i) => i.refId)
  )
  const runs = projectedContextRuns(items, rows)
  if (
    runs.reduce((sum, run) => sum + totalTokens(run.items), 0) <=
    (budget.targetTokens ?? -1)
  )
    return []
  let tail = runs.length
  let remaining = budget.freshTailTokens ?? Infinity
  while (tail > 0 && runs.length - tail < freshTailRuns) {
    const tokens = totalTokens(runs[tail - 1].items)
    if (tail < runs.length && tokens > remaining) break
    remaining -= tokens
    tail--
  }
  return runs.slice(0, tail)
}

/**
 * Leaf pass: find the oldest compactable runs, summarize them.
 * Returns true if any compaction was performed.
 */
export async function runLeafPass(
  chatId: string,
  model: Model<string>,
  apiKey: string,
  freshTailRuns: number,
  budget: CompactionBudget = {}
): Promise<boolean> {
  const items = await getContextItems(chatId)
  const runs = await compactableRuns(items, freshTailRuns, budget)

  // Accumulate whole runs up to LEAF_CHUNK_TOKENS: a run is summarized whole
  // or kept whole, never split. The chunk is one contiguous span of message
  // runs — summaries already made stay where they are, so a summary run ends
  // the chunk once it has begun (and is skipped before it has).
  const chunkItems: LcmContextItem[] = []
  let chunkTokens = 0

  for (const run of runs) {
    if (run.key.startsWith('summary:')) {
      if (chunkItems.length > 0) break
      continue
    }
    let runTokens = 0
    for (const item of run.items) {
      if (item.tokenCount != null) {
        runTokens += item.tokenCount
        continue
      }
      const msg = await getMessageById(item.refId)
      if (msg) runTokens += estimateTokens(extractText(msg.content))
    }
    if (chunkTokens + runTokens > LEAF_CHUNK_TOKENS && chunkItems.length > 0) {
      break
    }
    chunkItems.push(...run.items)
    chunkTokens += runTokens
  }

  const summaryLimit = Math.min(LEAF_TARGET_MAX, Math.floor(chunkTokens * 0.3))
  if (chunkItems.length === 0 || summaryLimit < 1) return false

  // Build conversation text. Tool output goes in as its digest (`aging.ts`):
  // a search dump is not paid for a second time, and sources stay cited by
  // number, which `recall` resolves.
  const rows = []
  for (const item of chunkItems) {
    const msg = await getMessageById(item.refId)
    if (msg) rows.push(msg)
  }
  const digested = digestAll(rows.map(dbMessageToLlmMessage))
  if (digested.length === 0) return false
  const chunkMessages = rows.map((msg, i) => ({
    role: msg.role,
    text: extractText(digested[i].content),
    ts: msg.createdAt
  }))

  const userContent = chunkMessages
    .map((m) => `[${m.role.toUpperCase()} @ ${m.ts.toISOString()}]\n${m.text}`)
    .join('\n\n---\n\n')

  // Get previous context for continuity
  const prevSummary = await getLatestLeafSummary(chatId)
  const previousContext = prevSummary?.content ?? ''

  const systemPrompt = getSummaryPromptForDepth(0, previousContext)
  budget.onStart?.()
  const summaryText = await summarizeWithFallback(
    model,
    apiKey,
    systemPrompt,
    userContent,
    summaryLimit
  )
  if (!summaryText) return false

  const summaryId = generateSummaryId(summaryText)
  const tokenCount = estimateTokens(summaryText)
  const earliestAt = chunkMessages[0].ts
  const latestAt = chunkMessages[chunkMessages.length - 1].ts

  await insertSummary({
    id: summaryId,
    chatId,
    kind: 'leaf',
    depth: 0,
    content: summaryText,
    tokenCount,
    descendantCount: chunkItems.length,
    earliestAt,
    latestAt
  })

  await linkSummaryToMessages(
    summaryId,
    chunkItems.map((i) => i.refId)
  )

  // Replace the compacted message range in context_items
  const fromOrdinal = chunkItems[0].ordinal
  const toOrdinal = chunkItems[chunkItems.length - 1].ordinal
  await replaceContextRange(
    chatId,
    fromOrdinal,
    toOrdinal,
    summaryId,
    tokenCount
  )

  return true
}

/**
 * Condensed pass: find eligible groups of same-depth summaries and condense them.
 * Returns true if any condensation was performed.
 */
export async function runCondensedPass(
  chatId: string,
  model: Model<string>,
  apiKey: string,
  freshTailRuns: number,
  budget: CompactionBudget = {}
): Promise<boolean> {
  const items = await getContextItems(chatId)
  const compactable = (
    await compactableRuns(items, freshTailRuns, budget)
  ).flatMap((run) => run.items)

  // Find contiguous groups of same-depth summaries
  let groupDepth = -1
  let groupIds: string[] = []
  let groupOrdinals: number[] = []
  let didCondense = false

  const flush = async () => {
    if (groupIds.length === 0) return
    const minFanout =
      budget.targetTokens === undefined
        ? groupDepth === 0
          ? LEAF_MIN_FANOUT
          : CONDENSED_MIN_FANOUT
        : 2
    if (groupIds.length < minFanout) return

    const parentSummaries = await getSummariesByIds(groupIds)
    if (parentSummaries.length === 0) return
    const summaryLimit = Math.min(
      CONDENSED_TARGET_MAX,
      Math.floor(
        parentSummaries.reduce((sum, parent) => sum + parent.tokenCount, 0) *
          0.45
      )
    )
    if (summaryLimit < 1) return

    const userContent = parentSummaries
      .map(
        (s) =>
          `[${s.kind.toUpperCase()} depth=${s.depth} from=${s.earliestAt.toISOString()} to=${s.latestAt.toISOString()}]\n${s.content}`
      )
      .join('\n\n---\n\n')

    const targetDepth = groupDepth + 1
    const systemPrompt = getSummaryPromptForDepth(targetDepth)
    budget.onStart?.()
    const summaryText = await summarizeWithFallback(
      model,
      apiKey,
      systemPrompt,
      userContent,
      summaryLimit
    )
    if (!summaryText) return

    const summaryId = generateSummaryId(summaryText)
    const tokenCount = estimateTokens(summaryText)
    const earliestAt = parentSummaries[0].earliestAt
    const latestAt = parentSummaries[parentSummaries.length - 1].latestAt
    const totalDescendants = parentSummaries.reduce(
      (n, s) => n + s.descendantCount,
      0
    )

    await insertSummary({
      id: summaryId,
      chatId,
      kind: 'condensed',
      depth: targetDepth,
      content: summaryText,
      tokenCount,
      descendantCount: totalDescendants,
      earliestAt,
      latestAt
    })

    await linkSummaryToParents(summaryId, groupIds)

    const fromOrdinal = groupOrdinals[0]
    const toOrdinal = groupOrdinals[groupOrdinals.length - 1]
    await replaceContextRange(
      chatId,
      fromOrdinal,
      toOrdinal,
      summaryId,
      tokenCount
    )

    didCondense = true
  }

  for (const item of compactable) {
    if (item.kind !== 'summary') {
      await flush()
      groupDepth = -1
      groupIds = []
      groupOrdinals = []
      continue
    }

    const [summary] = await getSummariesByIds([item.refId])
    if (!summary) continue

    if (summary.depth === groupDepth) {
      groupIds.push(summary.id)
      groupOrdinals.push(item.ordinal)
    } else {
      await flush()
      groupDepth = summary.depth
      groupIds = [summary.id]
      groupOrdinals = [item.ordinal]
    }
  }
  await flush()

  return didCondense
}

/**
 * Full compaction sweep: run leaf passes until no more eligible chunks,
 * then run condensed passes.
 */
export async function runFullCompaction(
  chatId: string,
  model: Model<string>,
  apiKey: string,
  freshTailRuns: number,
  budget: CompactionBudget = {}
): Promise<void> {
  const maxRounds = 10
  for (let round = 0; round < maxRounds; round++) {
    const leafDone = await runLeafPass(
      chatId,
      model,
      apiKey,
      freshTailRuns,
      budget
    )
    if (!leafDone) break
  }
  for (let round = 0; round < maxRounds; round++) {
    const condenseDone = await runCondensedPass(
      chatId,
      model,
      apiKey,
      freshTailRuns,
      budget
    )
    if (!condenseDone) break
  }
}
