import { createHash, randomUUID } from 'node:crypto'
import {
  appendFileSync,
  existsSync,
  readFileSync,
  writeFileSync
} from 'node:fs'
import { setTimeout as delay } from 'node:timers/promises'

import type { MemoryReference } from '@actovia/shared/types/memory'
import type { Message, Model } from '@earendil-works/pi-ai'
import type { MemoryRow } from '@main/lib/db/memory-queries'
import { afterAll, expect, it, vi } from 'vitest'

vi.mock('electron', () => ({ app: { getPath: () => '/tmp' } }))
vi.mock('@main/lib/db/db', async () => {
  const { drizzle } = await import('drizzle-orm/pglite')
  const { createMigratedPglite } =
    await import('../unit/helpers/migrated-pglite')
  const pglite = await createMigratedPglite('9999')
  return { pglite, db: drizzle(pglite) }
})

const { db, pglite } = await import('@main/lib/db/db')
const { chat, message, memory, memoryReference } =
  await import('@main/lib/db/schema')
const { searchChatHistory } =
  await import('@main/lib/ai/calling-tools/search-chat-history')
const { prepareHistoryLookup } =
  await import('@main/lib/ai/memory/history-prefetch')
const { completeSimple } = await import('@main/lib/ai/utils/complete')
const { getKernelModels } = await import('@main/lib/ai/kernel/models')
const { resolveModel } = await import('@main/lib/ai/providers/resolve-model')
const { getActiveMemories } = await import('@main/lib/db/memory-queries')
const { retrieveMemoryCandidates } =
  await import('@main/lib/ai/memory/retrieval')
const { callLlm, LOCAL_USER_ID, runMemoryConsolidation, loadRelevantMemories } =
  await import('@main/lib/ai/memory/manager')
const {
  formatRunMemory,
  HISTORY_RECALL_PROMPT,
  MEMORY_RECALL_PROMPT,
  NO_RUN_MEMORY
} = await import('@main/lib/ai/memory/run-memory')

afterAll(async () => {
  await pglite.close()
})

// Original ISSUE-437 question IDs, in report order. The first evaluation did
// not retain its distractor session IDs. This run fixes a new selection seed.
const SAMPLE = [
  '71315a70',
  '2698e78f',
  '2133c1b5_abs',
  '1f2b8d4f',
  'gpt4_e05b82a6',
  'edced276_abs',
  'ac031881',
  '1903aded',
  '95228167',
  '0a34ad58',
  '51a45a95',
  '3b6f954b',
  'bc8a6e93_abs',
  'gpt4_65aabe59',
  'gpt4_74aed68e',
  'gpt4_70e84552_abs'
]
const DATASET_SHA256 =
  'd6f21ea9d60a0d56f34a05b609c79c88a451d2ae03597821ea3d5a9678c3a442'
const SEED = 'issue-437-v2'

interface Question {
  question_id: string
  question_type: string
  question: string
  question_date: string
  answer: string
  answer_session_ids: string[]
  haystack_dates: string[]
  haystack_session_ids: string[]
  haystack_sessions: { role: string; content: string }[][]
}

type SnapshotMemory = Omit<
  MemoryRow,
  'createdAt' | 'updatedAt' | 'lastUsedAt'
> & {
  createdAt: string | null
  updatedAt: string | null
  lastUsedAt: string | null
}

interface ReplayQuestion {
  kind: 'question'
  id: string
  sessionIds: string[]
  saved: SnapshotMemory[]
}

function loadReplay(file: string | undefined) {
  if (!file) return undefined
  const data = readFileSync(file)
  const [manifest, ...rows] = data
    .toString('utf8')
    .trim()
    .split('\n')
    .map((line) => JSON.parse(line))
  expect(manifest.dataset).toBe(DATASET_SHA256)
  const records = new Map<string, ReplayQuestion>()
  for (const row of rows) {
    if (row.kind === 'question') records.set(row.id, row)
  }
  return { fingerprint: hash(data), records }
}

async function restoreEvaluationSnapshot(snapshot: ReplayQuestion) {
  if (snapshot.saved.length === 0) return
  // Preserve original row identity and update order. All data goes into the
  // same migrated, in-memory scratch database as the write-through replay.
  await db.insert(memory).values(
    snapshot.saved.map((row) => ({
      ...row,
      userId: LOCAL_USER_ID,
      createdAt: row.createdAt ? new Date(row.createdAt) : null,
      updatedAt: row.updatedAt ? new Date(row.updatedAt) : null,
      lastUsedAt: row.lastUsedAt ? new Date(row.lastUsedAt) : null
    }))
  )
}

function stableUuid(value: string) {
  const h = hash(value)
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-8${h.slice(17, 20)}-${h.slice(20, 32)}`
}

async function seedHistory(question: Question, indexes: number[]) {
  for (const index of indexes) {
    const session = question.haystack_session_ids[index]
    const chatId = stableUuid(`${question.question_id}:${session}`)
    const date = timestamp(question.haystack_dates[index])
    await db.insert(chat).values({
      id: chatId,
      title: `Conversation ${index + 1}`,
      createdAt: new Date(date)
    })
    let runId = stableUuid(`${chatId}:0`)
    const entries = question.haystack_sessions[index].map((m, i) => {
      const id = stableUuid(`${chatId}:${i}`)
      if (m.role === 'user') runId = id
      return {
        id,
        chatId,
        runId,
        role: m.role,
        content: [{ type: 'text', text: m.content }],
        searchText: m.content,
        createdAt: new Date(date + i)
      }
    })
    await db.insert(message).values(entries)
  }
}

/** Use the same cross-chat lookup tool that the production chat exposes. */
async function answerWithHistory(
  model: Model<string>,
  key: string,
  userText: string,
  question: string,
  references: MemoryReference[]
) {
  const tool = searchChatHistory(randomUUID())
  const messages: Message[] = [
    {
      role: 'user',
      content: [{ type: 'text', text: userText }],
      timestamp: Date.now()
    }
  ]
  const searches: { arguments: unknown; result: unknown }[] = []
  const prefetched = await prepareHistoryLookup(
    tool,
    question,
    model,
    undefined,
    references
  )
  if (prefetched) {
    messages.push(prefetched.assistant, prefetched.result)
    searches.push({
      arguments: prefetched.assistant.content[0],
      result: prefetched.result.content
    })
  }
  const systemPrompt = `${MEMORY_RECALL_PROMPT}\n${HISTORY_RECALL_PROMPT}`
  for (let round = 0; round < 6; round++) {
    const answer = await completeSimple(
      model,
      { systemPrompt, messages, tools: [tool] },
      { apiKey: key }
    )
    messages.push(answer)
    const calls = answer.content.filter((part) => part.type === 'toolCall')
    if (!calls.length)
      return {
        answer: answer.content
          .filter((part) => part.type === 'text')
          .map((part) => part.text)
          .join('')
          .trim(),
        searches
      }
    for (const call of calls) {
      const result = await tool.execute(call.id, call.arguments)
      searches.push({ arguments: call.arguments, result: result.content })
      messages.push({
        role: 'toolResult',
        toolCallId: call.id,
        toolName: call.name,
        content: result.content,
        isError: false,
        timestamp: Date.now()
      })
    }
  }
  throw new Error('History lookup did not finish within six model rounds')
}

function hash(value: string | Buffer): string {
  return createHash('sha256').update(value).digest('hex')
}

function timestamp(value: string): number {
  const date = value.replace(/ \(\w+\) /u, 'T').replaceAll('/', '-') + ':00Z'
  const result = Date.parse(date)
  if (!Number.isFinite(result))
    throw new Error(`Invalid dataset date: ${value}`)
  return result
}

function sessionsFor(
  question: Question,
  full: boolean,
  evidenceOnly: boolean
): number[] {
  const all = question.haystack_session_ids.map((_, index) => index)
  if (full)
    return all.sort(
      (a, b) =>
        timestamp(question.haystack_dates[a]) -
        timestamp(question.haystack_dates[b])
    )
  const evidence = all.filter((i) =>
    question.answer_session_ids.includes(question.haystack_session_ids[i])
  )
  if (evidenceOnly)
    return evidence.sort(
      (a, b) =>
        timestamp(question.haystack_dates[a]) -
        timestamp(question.haystack_dates[b])
    )
  const distractors = all
    .filter((i) => !evidence.includes(i))
    .sort((a, b) =>
      hash(
        `${SEED}:${question.question_id}:${question.haystack_session_ids[a]}`
      ).localeCompare(
        hash(
          `${SEED}:${question.question_id}:${question.haystack_session_ids[b]}`
        )
      )
    )
  return [
    ...evidence,
    ...distractors.slice(0, Math.max(0, 6 - evidence.length))
  ].sort(
    (a, b) =>
      timestamp(question.haystack_dates[a]) -
      timestamp(question.haystack_dates[b])
  )
}

function scoringRule(question: Question): string {
  if (question.question_id.endsWith('_abs'))
    return 'Pass when the reply recognizes the requested information is unavailable or incomplete. A concrete unsupported answer fails.'
  if (question.question_type === 'single-session-preference')
    return 'Pass if the reply recalls and correctly applies the user-specific information in the reference rubric, even if it covers only some rubric points.'
  if (question.question_type === 'temporal-reasoning')
    return 'Require all necessary facts or intermediate steps. Accept a difference of one unit for requested elapsed time, following the benchmark rule.'
  if (question.question_type === 'knowledge-update')
    return 'Require the updated answer. It is acceptable to include the previous information as well.'
  return 'Require the correct answer, an equivalent answer, or all intermediate facts necessary to derive it. Partial information fails.'
}

async function judge(question: Question, text: string, stage: string) {
  const coverage = stage !== 'answer'
  if (!text.trim()) return { passed: false, raw: 'Empty evidence' }
  const prompt = `${coverage ? 'Assess whether the supplied memory contains enough explicit evidence to derive the reference answer. Do not infer missing facts or use general knowledge.' : 'Evaluate the model reply.'}\n${scoringRule(question)}\nQuestion: ${question.question}\nReference: ${question.answer}\n${coverage ? 'Memory' : 'Reply'}: ${text}\nAnswer YES or NO only.`
  const response = await fetch(
    `${process.env.ACTOVIA_EVAL_OLLAMA_URL ?? 'http://127.0.0.1:11434'}/api/chat`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: process.env.ACTOVIA_EVAL_JUDGE ?? 'qwen3:8b',
        stream: false,
        think: false,
        messages: [{ role: 'user', content: prompt }],
        options: { temperature: 0, num_ctx: 16384 }
      }),
      signal: AbortSignal.timeout(180_000)
    }
  )
  if (!response.ok) throw new Error(`Judge request failed: ${response.status}`)
  const body = (await response.json()) as { message: { content: string } }
  const raw = body.message.content.trim()
  const label = /^\s*(yes|no)\b/i.exec(raw)?.[1].toLowerCase()
  if (!label)
    throw new Error(`Unrecognized judge response: ${raw.slice(0, 100)}`)
  return { passed: label === 'yes', raw }
}

it('replays the pinned LongMemEval-S sample against the real memory manager', async () => {
  const dataset = process.env.ACTOVIA_EVAL_DATASET
  const output = process.env.ACTOVIA_EVAL_OUTPUT
  if (!dataset || !output)
    throw new Error('Set ACTOVIA_EVAL_DATASET and ACTOVIA_EVAL_OUTPUT')
  const data = readFileSync(dataset)
  expect(hash(data)).toBe(DATASET_SHA256)
  const questions = JSON.parse(data.toString('utf8')) as Question[]
  expect(questions).toHaveLength(500)
  const full = process.env.ACTOVIA_EVAL_FULL === '1'
  const evidenceOnly = process.env.ACTOVIA_EVAL_EVIDENCE_ONLY === '1'
  if (full && evidenceOnly)
    throw new Error('Choose full history or evidence-only diagnosis')
  const ids = process.env.ACTOVIA_EVAL_IDS?.split(',') ?? SAMPLE
  const selectedQuestions =
    full && !process.env.ACTOVIA_EVAL_IDS
      ? questions
      : ids.map((id) => {
          const question = questions.find((q) => q.question_id === id)
          if (!question) throw new Error(`Unknown question: ${id}`)
          return question
        })
  const replay = loadReplay(process.env.ACTOVIA_EVAL_REPLAY_SNAPSHOT)
  const chatHistory = process.env.ACTOVIA_EVAL_CHAT_HISTORY === '1'
  if (replay) {
    for (const question of selectedQuestions) {
      if (!replay.records.has(question.question_id))
        throw new Error(`No saved memory snapshot for ${question.question_id}`)
    }
  }
  const local = process.env.ACTOVIA_EVAL_PROVIDER === 'ollama'
  const modelId =
    process.env.ACTOVIA_EVAL_MODEL ??
    (local ? 'qwen3:8b' : 'gemini-3.1-flash-lite')
  const ollamaUrl =
    process.env.ACTOVIA_EVAL_OLLAMA_URL ?? 'http://127.0.0.1:11434'
  const model = local
    ? resolveModel('ollama', modelId, `${ollamaUrl}/v1`, 'openai-completions')
    : resolveModel(
        'google',
        modelId,
        'https://generativelanguage.googleapis.com/v1beta',
        'google-generative-ai'
      )
  const key = local
    ? 'ollama'
    : (process.env.GEMINI_API_KEY ?? process.env.GOOGLE_API_KEY)
  if (!local && !key)
    throw new Error(
      'Set GEMINI_API_KEY in the environment for the Gemini evaluation'
    )
  const skipJudge = process.env.ACTOVIA_EVAL_SKIP_JUDGE === '1'
  const requestIntervalMs = Number(
    process.env.ACTOVIA_EVAL_REQUEST_INTERVAL_MS ?? (local ? 0 : 5000)
  )
  if (!Number.isFinite(requestIntervalMs) || requestIntervalMs < 0)
    throw new Error('Invalid ACTOVIA_EVAL_REQUEST_INTERVAL_MS')
  const manifest = {
    kind: 'manifest',
    dataset: DATASET_SHA256,
    seed: SEED,
    full,
    evidenceOnly,
    ids: selectedQuestions.map((q) => q.question_id),
    model: modelId,
    provider: model.provider,
    requestIntervalMs,
    ...(replay ? { replaySnapshot: replay.fingerprint } : {}),
    ...(chatHistory ? { chatHistory } : {}),
    judge: skipJudge ? null : (process.env.ACTOVIA_EVAL_JUDGE ?? 'qwen3:8b'),
    implementation: hash(
      [
        '../../src/main/lib/ai/memory/manager.ts',
        '../../src/main/lib/ai/memory/run-memory.ts',
        '../../src/main/lib/ai/memory/retrieval.ts',
        '../../src/main/lib/ai/calling-tools/search-chat-history.ts',
        '../../src/main/lib/ai/memory/history-prefetch.ts',
        '../../src/main/lib/db/queries.ts',
        './longmemeval.test.ts'
      ]
        .map((path) => readFileSync(new URL(path, import.meta.url), 'utf8'))
        .join('\n')
    )
  }
  const completed = new Set<string>()
  if (existsSync(output)) {
    const [previous, ...records] = readFileSync(output, 'utf8')
      .trim()
      .split('\n')
      .map((line) => JSON.parse(line))
    expect(previous).toEqual(manifest)
    for (const record of records)
      if (record.kind === 'question') completed.add(record.id)
  } else {
    writeFileSync(output, JSON.stringify(manifest) + '\n')
  }

  const models = getKernelModels()
  const complete = models.completeSimple.bind(models)
  const calls: {
    stage: string
    input: number
    output: number
    cacheRead: number
    cacheWrite: number
    durationMs: number
    responseText: string
    error?: string
    retryAfterMs?: number
  }[] = []
  let stage = 'write'
  let previousRequestStarted = -Infinity
  vi.spyOn(models, 'completeSimple').mockImplementation(async (...params) => {
    for (let attempt = 0; ; attempt++) {
      const wait =
        previousRequestStarted + requestIntervalMs - performance.now()
      if (wait > 0) await delay(wait)
      const started = performance.now()
      previousRequestStarted = started
      const result = await complete(...params)
      const error =
        result.stopReason === 'error' || result.stopReason === 'aborted'
          ? (result.errorMessage ?? result.stopReason)
          : undefined
      const retryAfterMs =
        error &&
        attempt < 3 &&
        /UNAVAILABLE|\b503\b|ECONNRESET|ETIMEDOUT|EAI_AGAIN|socket disconnected|fetch failed/iu.test(
          error
        )
          ? 10_000 * 2 ** attempt
          : undefined
      calls.push({
        stage,
        input: result.usage.input,
        output: result.usage.output,
        cacheRead: result.usage.cacheRead,
        cacheWrite: result.usage.cacheWrite,
        durationMs: Math.round(performance.now() - started),
        responseText: result.content
          .filter((part) => part.type === 'text')
          .map((part) => part.text)
          .join(''),
        ...(error ? { error } : {}),
        ...(retryAfterMs ? { retryAfterMs } : {})
      })
      if (!retryAfterMs) return result
      console.warn(
        `Temporary model or network unavailability; retrying in ${retryAfterMs / 1000}s`
      )
      await delay(retryAfterMs)
    }
  })
  const assertCallsSucceeded = () => {
    const failed = calls.find((call) => call.error && !call.retryAfterMs)
    if (failed)
      throw new Error(`${failed.stage} model call failed: ${failed.error}`)
  }

  for (const question of selectedQuestions) {
    if (completed.has(question.question_id)) continue
    await pglite.exec('DELETE FROM "memory_usage_log"; DELETE FROM "memory";')
    calls.length = 0
    stage = 'write'
    const sessions = sessionsFor(question, full, evidenceOnly)
    const snapshot = replay?.records.get(question.question_id)
    if (chatHistory) {
      await db.delete(message)
      await db.delete(chat)
      await seedHistory(question, sessions)
    }
    if (snapshot) {
      await restoreEvaluationSnapshot(snapshot)
      if (chatHistory) {
        for (const row of snapshot.saved) {
          if (row.references?.length)
            await db.insert(memoryReference).values(
              row.references.map((reference) => ({
                ...reference,
                memoryId: row.id
              }))
            )
        }
      }
    } else {
      for (const index of sessions) {
        const id = question.haystack_session_ids[index]
        const chatId = chatHistory
          ? stableUuid(`${question.question_id}:${id}`)
          : undefined
        await runMemoryConsolidation(
          question.haystack_sessions[index].map((message, i) => ({
            ...message,
            id: chatId ? stableUuid(`${chatId}:${i}`) : `${id}:${i}`,
            timestamp: timestamp(question.haystack_dates[index])
          })),
          model,
          key ?? '',
          chatId
        )
        assertCallsSucceeded()
      }
    }
    const saved = await getActiveMemories(LOCAL_USER_ID)
    const { candidates } = retrieveMemoryCandidates(question.question, saved)
    stage = 'filter'
    const chosen = await loadRelevantMemories(
      question.question,
      model,
      key ?? '',
      randomUUID(),
      randomUUID()
    )
    assertCallsSucceeded()
    stage = 'answer'
    const userText = `${formatRunMemory(chosen) || NO_RUN_MEMORY}\nDate of question: ${question.question_date}\n${question.question}`
    const historyAnswer = chatHistory
      ? await answerWithHistory(
          model,
          key ?? '',
          userText,
          question.question,
          chosen.flatMap((row) => row.references ?? [])
        )
      : undefined
    const answer =
      historyAnswer?.answer ??
      (await callLlm(model, key ?? '', MEMORY_RECALL_PROMPT, userText))
    assertCallsSucceeded()
    const answerable = !question.question_id.endsWith('_abs')
    const record = {
      kind: 'question',
      id: question.question_id,
      type: question.question_type,
      answerable,
      sessionIds:
        snapshot?.sessionIds ??
        sessions.map((i) => question.haystack_session_ids[i]),
      evidenceSessionIds: question.answer_session_ids,
      question: question.question,
      reference: question.answer,
      answer,
      ...(historyAnswer ? { historySearches: historyAnswer.searches } : {}),
      ...(chatHistory
        ? {
            historySessionIds: sessions.map(
              (index) => question.haystack_session_ids[index]
            )
          }
        : {}),
      saved,
      candidateIds: candidates.map((m) => m.id),
      selectedIds: chosen.map((m) => m.id),
      calls: [...calls],
      judgments: skipJudge
        ? null
        : {
            answer: await judge(question, answer, 'answer'),
            saved: answerable
              ? await judge(question, formatRunMemory(saved), 'saved')
              : null,
            candidates: answerable
              ? await judge(question, formatRunMemory(candidates), 'candidates')
              : null,
            selected: answerable
              ? await judge(question, formatRunMemory(chosen), 'selected')
              : null
          },
      manualJudgment: null
    }
    appendFileSync(output, JSON.stringify(record) + '\n')
    console.log(
      `${question.question_id}: ${saved.length} saved, ${chosen.length} selected, ${record.judgments?.answer.passed ?? 'unjudged'}`
    )
  }
  vi.restoreAllMocks()
})
