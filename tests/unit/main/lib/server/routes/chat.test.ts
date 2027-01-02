// src/main/lib/server/routes/chat.ts
//
// The route's own job — validate, build the run, map kernel events onto SSE,
// persist however it ends — with the kernel (`runAgent`) mocked to a scripted
// event stream. The kernel itself is tested in tests/unit/main/lib/ai/kernel/,
// and chat.faux.test.ts drives this route through the real kernel on pi's
// faux provider. The route is wrapped in a bare Hono app and driven with
// app.request(), the pattern of middlewares/trace.test.ts.
import { once } from 'node:events'

import { serve } from '@hono/node-server'
import { ChatRun } from '@main/lib/server/routes/chat-runs'
import { Hono } from 'hono'
import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('electron', () => ({ app: { getPath: () => '/tmp' } }))
// The queries are mocked below; without this the route's imports would still
// open a real PGlite in the file's scratch dir, which is deleted after the
// file — sometimes while PGlite is still writing to it.
vi.mock('@main/lib/db/db', () => ({ pglite: {}, db: {} }))

const pushEventMock = vi.fn()
vi.mock('@main/lib/lan/push-events', () => ({
  pushEvent: (...args: unknown[]) => pushEventMock(...args)
}))

const loadChatRunMock = vi.fn()
vi.mock('@main/lib/chat/history', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@main/lib/chat/history')>()),
  loadChatRun: (...args: unknown[]) => loadChatRunMock(...args)
}))

const runAgentMock = vi.fn()
vi.mock('@main/lib/ai/kernel/run', () => ({
  runAgent: (...args: unknown[]) => runAgentMock(...args)
}))

vi.mock('@main/lib/ai/context-management', () => ({
  contextTokens: vi.fn(async () => 0),
  trackContextMessages: vi.fn(async () => {}),
  freshTailRuns: () => 6,
  LcmManager: class {
    trackNewMessages = vi.fn(async () => {})
    assembleContext = vi.fn(async () => ({ messages: [] }))
    compactAfterTurn = vi.fn(async () => {})
  }
}))

vi.mock('@main/lib/ai/mcp', () => ({
  getMcpTools: vi.fn(async () => []),
  getMcpToolsByIds: vi.fn(async () => [])
}))

vi.mock('@main/lib/ai/memory/manager', () => ({
  loadRunMemoryBlocks: vi.fn(async () => new Map()),
  loadRelevantMemories: vi.fn(async () => [])
}))

vi.mock('@main/lib/ai/prompts', () => ({
  buildPersonalityPrompt: vi.fn(() => ''),
  deepResearchBootPrompt: 'DEEP_RESEARCH_BOOT',
  getSystemPrompt: vi.fn(() => 'SYSTEM')
}))

vi.mock('@main/lib/ai/skills/skills-manager', () => ({
  getActiveSkillsIndex: vi.fn(async () => '')
}))

const getModelFromProviderMock = vi.fn()
const bindCallingToolsMock = vi.fn(() => [])
vi.mock('@main/lib/ai/utils/chat-message-util', () => ({
  bindCallingTools: (...args: unknown[]) => bindCallingToolsMock(...args),
  generateTitleFromUserMessage: vi.fn(async () => 'A title'),
  getModelFromProvider: (...args: unknown[]) =>
    getModelFromProviderMock(...args),
  getTextFromMessage: vi.fn((m: { content: unknown }) =>
    typeof m.content === 'string' ? m.content : ''
  )
}))

vi.mock('@main/lib/ai/utils/cost', () => ({
  calculateCost: vi.fn(() => ({ total: 0 }))
}))

// Regenerate-group transitions (lib/chat/attempts.ts) are tested on a real
// PGlite in attempts.test.ts; no run here is a regenerate.
vi.mock('@main/lib/chat/attempts', () => ({
  applyAttempts: (messages: unknown[]) => messages,
  chooseAttempt: vi.fn(),
  getChatAttempts: vi.fn(async () => ({})),
  recordRegenerate: vi.fn(async () => {}),
  settleOpenComparison: vi.fn(async () => {})
}))
vi.mock('@main/lib/chat/sources', () => ({
  highestSourceRank: () => Promise.resolve(0),
  saveChatSources: () => Promise.resolve(),
  sourcesOfRows: () => []
}))
vi.mock('@main/lib/db/queries', () => ({
  deleteChatById: vi.fn(async () => {}),
  getLinkedMemories: vi.fn(async () => []),
  getChatById: vi.fn(async () => null),
  getMessagesByChatId: vi.fn(async () => []),
  saveChat: vi.fn(async () => {}),
  saveChatContextSnapshot: vi.fn(async () => {}),
  saveMessages: vi.fn(async () => {}),
  searchChats: vi.fn(async () => []),
  updateChat: vi.fn(async () => {}),
  updateChatTitleById: vi.fn(async () => {})
}))

const enqueueAndProcessMock = vi.fn(async () => {})
vi.mock('@main/lib/jobs/worker', () => ({
  enqueueAndProcess: (...args: unknown[]) => enqueueAndProcessMock(...args),
  logEnqueueFailure: vi.fn()
}))

vi.mock('@main/lib/logger', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() }
}))

vi.mock('@main/lib/logger/trace-context', () => ({
  bindTraceAttributes: vi.fn()
}))

const removeChatMediaMock = vi.fn(async () => {})
vi.mock('@main/lib/media/store', () => ({
  removeChatMedia: (...args: unknown[]) => removeChatMediaMock(...args)
}))

const { default: chat } = await import('@main/lib/server/routes/chat')
const { getSystemPrompt } = await import('@main/lib/ai/prompts')
const { getMcpTools, getMcpToolsByIds } = await import('@main/lib/ai/mcp')
const { saveMessages, searchChats } = await import('@main/lib/db/queries')
const saveMessagesMock = vi.mocked(saveMessages)

const FAKE_MODEL = { id: 'fake-model', cost: { input: 1, output: 2 } }
const CHAT_ID = '11111111-1111-4111-8111-111111111111'

function buildApp(interactiveUIIntensity?: 'auto' | 'more' | 'less' | 'off') {
  const app = new Hono()
  app.use('*', async (c, next) => {
    c.set('settings', {
      id: 'settings-1',
      interactiveUIIntensity,
      memory: { lcmEnabled: true, autoCapture: true, useInChat: true }
    } as never)
    await next()
  })
  app.route('/', chat)
  return app
}

const RUN_ID = 'u1'

function fakeRun(events: unknown[]) {
  return {
    async *[Symbol.asyncIterator]() {
      for (const e of events) yield e
    }
  }
}

function assistant(overrides: Record<string, unknown> = {}) {
  return {
    id: overrides.id ?? 'a1',
    runId: RUN_ID,
    role: 'assistant',
    content: [{ type: 'text', text: 'partial answer' }],
    usage: { input: 1, output: 1, totalTokens: 2 },
    api: 'anthropic-messages',
    provider: 'anthropic',
    model: 'claude-x',
    stopReason: 'stop',
    timestamp: Date.now(),
    ...overrides
  }
}

/** A run that answers "Hello world" in one step. */
function successfulRun() {
  const message = assistant({
    content: [{ type: 'text', text: 'Hello world' }]
  })
  return fakeRun([
    { type: 'message_end', runId: RUN_ID, message },
    { type: 'run_end', runId: RUN_ID, messages: [message], durationMs: 10 }
  ])
}

/** Rows handed to saveMessages for the assistant side of the turn. */
function savedAssistantRows() {
  return saveMessagesMock.mock.calls
    .flatMap(([arg]) => arg.messages)
    .filter((row) => row.role === 'assistant')
}

function sseEvents(body: string): Array<{ type: string }> {
  return body
    .split('\n\n')
    .filter((frame) => frame.startsWith('data: '))
    .map((frame) => JSON.parse(frame.slice(6)))
}

function postChat(
  body: Record<string, unknown>,
  interactiveUIIntensity?: Parameters<typeof buildApp>[0]
) {
  const app = buildApp(interactiveUIIntensity)
  return app.request('/', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      id: CHAT_ID,
      messages: [{ id: 'u1', role: 'user', content: 'hi' }],
      advancedTools: [],
      ...body
    })
  })
}

describe('POST /api/v1/chat', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    getModelFromProviderMock.mockReturnValue({
      model: FAKE_MODEL,
      apiKey: 'test-key'
    })
    runAgentMock.mockReturnValue(successfulRun())
  })

  it('keeps a server run alive with no readers and replays the latest answer to a new reader', async () => {
    const runId = '22222222-2222-4222-8222-222222222222'
    const ready = Promise.withResolvers<void>()
    const finish = Promise.withResolvers<void>()
    const message = assistant({ runId })
    runAgentMock.mockImplementationOnce(async function* () {
      yield { type: 'message_end', runId, message }
      ready.resolve()
      await finish.promise
      yield { type: 'run_end', runId, messages: [message], durationMs: 10 }
    })
    const input = {
      serverRun: true,
      protocol: 2,
      message: { id: runId, role: 'user', content: 'hi' }
    }
    const response = await postChat(input)
    await ready.promise
    await response.body!.cancel()
    const app = buildApp()
    try {
      expect(runAgentMock.mock.calls[0][0].signal.aborted).toBe(false)
      const duplicate = await postChat(input)
      expect(duplicate.status).toBe(200)
      await duplicate.body!.cancel()
      const busy = await postChat({
        ...input,
        message: { ...input.message, id: crypto.randomUUID() }
      })
      expect(busy.status).toBe(409)
      const other = await app.request('/' + CHAT_ID + '/runs/' + runId)
      finish.resolve()
      expect(sseEvents(await other.text()).map((e) => e.type)).toEqual([
        'message_update',
        'message_update',
        'title',
        'done'
      ])
      expect(savedAssistantRows()).toHaveLength(1)
      expect(runAgentMock).toHaveBeenCalledTimes(1)
      expect(pushEventMock).toHaveBeenCalledExactlyOnceWith('chat', {
        kind: 'chat',
        id: CHAT_ID,
        title: 'A title',
        body: 'partial answer'
      })
    } finally {
      finish.resolve()
    }
  })

  it('finishes and notifies once when the last HTTP connection disappears', async () => {
    const runId = crypto.randomUUID()
    const release = Promise.withResolvers<void>()
    const message = assistant({ runId })
    runAgentMock.mockImplementationOnce(async function* () {
      yield { type: 'message_end', runId, message }
      await release.promise
      yield { type: 'run_end', runId, messages: [message], durationMs: 10 }
    })
    const server = serve({
      fetch: buildApp().fetch,
      hostname: '127.0.0.1',
      port: 0
    })
    const controller = new AbortController()
    try {
      await once(server, 'listening')
      const address = server.address()
      if (!address || typeof address === 'string')
        throw new Error('Expected a TCP server')
      const first = await fetch('http://127.0.0.1:' + address.port + '/', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: CHAT_ID,
          serverRun: true,
          protocol: 2,
          advancedTools: [],
          message: { id: runId, role: 'user', content: 'hi' }
        }),
        signal: controller.signal
      })
      expect(first.status).toBe(200)
      expect((await first.body!.getReader().read()).done).toBe(false)
      controller.abort()
      await vi.waitFor(() =>
        expect(ChatRun.get(CHAT_ID)?.hasReaders).toBe(false)
      )
      expect(runAgentMock.mock.calls[0][0].signal.aborted).toBe(false)
      release.resolve()
      await vi.waitFor(() => expect(ChatRun.get(CHAT_ID)).toBeUndefined())
      expect(savedAssistantRows()).toHaveLength(1)
      expect(pushEventMock).toHaveBeenCalledTimes(1)
      expect(runAgentMock).toHaveBeenCalledTimes(1)
    } finally {
      release.resolve()
      controller.abort()
      server.close()
    }
  })

  it('reads a finished turn from storage without running the model again', async () => {
    const runId = crypto.randomUUID()
    const messages = [
      { id: runId, role: 'user', content: 'hi', runId },
      assistant({ runId })
    ]
    loadChatRunMock.mockResolvedValueOnce(messages).mockResolvedValueOnce([])
    const app = buildApp()
    const response = await app.request('/' + CHAT_ID + '/runs/' + runId)
    expect(loadChatRunMock).toHaveBeenCalledWith(CHAT_ID, runId)
    expect(sseEvents(await response.text())).toEqual([
      { type: 'done', messages, attempts: {} }
    ])
    expect(
      (await app.request('/' + CHAT_ID + '/runs/' + crypto.randomUUID())).status
    ).toBe(404)
    expect(runAgentMock).not.toHaveBeenCalled()
  })

  it('keeps the error frame after a partial result', async () => {
    const runId = crypto.randomUUID()
    runAgentMock.mockReturnValueOnce(
      fakeRun([
        { type: 'run_end', runId, messages: [], durationMs: 1 },
        { type: 'error', runId, error: 'boom' }
      ])
    )
    const response = await postChat({
      serverRun: true,
      protocol: 2,
      message: { id: runId, role: 'user', content: 'hi' }
    })
    expect(
      sseEvents(await response.text())
        .slice(-2)
        .map((e) => e.type)
    ).toEqual(['done', 'error'])
    expect(pushEventMock).not.toHaveBeenCalled()
  })

  it('stops only the named server run, even after the original device left', async () => {
    const runId = crypto.randomUUID()
    runAgentMock.mockImplementationOnce(async function* ({ signal }) {
      await new Promise<void>((resolve) =>
        signal.addEventListener('abort', () => resolve(), { once: true })
      )
      yield { type: 'run_end', runId, messages: [], durationMs: 10 }
    })
    const a = await postChat({
      serverRun: true,
      protocol: 2,
      message: { id: runId, role: 'user', content: 'stop' }
    })
    await a.body!.cancel()
    const app = buildApp()
    const stop = (target: string) =>
      app.request('/stop', {
        method: 'POST',
        body: JSON.stringify({ id: CHAT_ID, runId: target })
      })
    const b = await app.request('/' + CHAT_ID + '/runs/' + runId)
    expect((await stop(crypto.randomUUID())).status).toBe(404)
    expect(runAgentMock.mock.calls[0][0].signal.aborted).toBe(false)
    expect((await stop(runId)).status).toBe(200)
    await b.text()
    expect(runAgentMock.mock.calls[0][0].signal.aborted).toBe(true)
    expect((await stop(runId)).status).toBe(404)
    expect(pushEventMock).not.toHaveBeenCalled()
  })

  it('passes the saved Interactive UI preference with the client capability', async () => {
    const response = await postChat({ interactiveUI: 3 }, 'less')
    await response.text()

    expect(getSystemPrompt).toHaveBeenCalledWith(
      expect.objectContaining({
        interactiveUI: 3,
        interactiveUIIntensity: 'less'
      })
    )
  })

  it('selects markup v4 for clients that advertise icons alongside their v3 fallback', async () => {
    const response = await postChat(
      { interactiveUI: 3, interactiveUIIcons: true },
      'less'
    )
    await response.text()
    expect(getSystemPrompt).toHaveBeenCalledWith(
      expect.objectContaining({
        interactiveUI: 4,
        interactiveUIIntensity: 'less'
      })
    )
  })

  it('selects markup v5 for clients that advertise chart series', async () => {
    const response = await postChat({
      interactiveUI: 3,
      interactiveUIIcons: true,
      interactiveUIChartSeries: true
    })
    await response.text()
    expect(getSystemPrompt).toHaveBeenCalledWith(
      expect.objectContaining({ interactiveUI: 5 })
    )
  })

  it('negotiates composition and follow-ups independently of the legacy UI fallback', async () => {
    const response = await postChat({
      interactiveUI: 3,
      interactiveUIIcons: true,
      interactiveUIChartSeries: true,
      interactiveUIComposition: true,
      followUps: true
    })
    await response.text()
    expect(getSystemPrompt).toHaveBeenCalledWith(
      expect.objectContaining({ interactiveUI: 6, followUps: true })
    )
  })

  it('negotiates V8 data interaction only for advertising clients', async () => {
    const response = await postChat({
      interactiveUI: 3,
      interactiveUILayers: true,
      interactiveUIData: true
    })
    await response.text()
    expect(getSystemPrompt).toHaveBeenCalledWith(
      expect.objectContaining({ interactiveUI: 8 })
    )
  })

  it('negotiates pure functions with the new capability', async () => {
    const response = await postChat({
      interactiveUI: 3,
      interactiveUIData: true,
      interactiveUIFunctions: true
    })
    await response.text()
    expect(getSystemPrompt).toHaveBeenCalledWith(
      expect.objectContaining({ interactiveUI: 9 })
    )
  })

  it('negotiates layers and freeform illustrations for clients that can render both', async () => {
    const response = await postChat({
      interactiveUI: 3,
      interactiveUIComposition: true,
      interactiveUILayers: true,
      interactiveUIIllustrations: true
    })
    await response.text()
    expect(getSystemPrompt).toHaveBeenCalledWith(
      expect.objectContaining({
        interactiveUI: 7,
        interactiveUIIllustrations: true
      })
    )
  })

  it('passes reasoningEffort through to the kernel as the reasoning level', async () => {
    const response = await postChat({ reasoningEffort: 'high' })
    await response.text() // drain the SSE stream so start() finishes

    expect(runAgentMock).toHaveBeenCalledTimes(1)
    const input = runAgentMock.mock.calls[0][0]
    expect(input).toMatchObject({
      chatId: CHAT_ID,
      model: FAKE_MODEL,
      apiKey: 'test-key',
      reasoning: 'high',
      userMessage: { id: RUN_ID, runId: RUN_ID, role: 'user' }
    })
  })

  it('scopes MCP tools to the server ids selected for this run', async () => {
    const mcpServerIds = ['11111111-1111-4111-8111-111111111112']
    const response = await postChat({ mcpServerIds })
    await response.text()

    expect(getMcpToolsByIds).toHaveBeenCalledWith(mcpServerIds)
    expect(getMcpTools).not.toHaveBeenCalled()
  })

  it('keeps all active MCP servers available when older clients omit the selection', async () => {
    const response = await postChat({})
    await response.text()

    expect(getMcpTools).toHaveBeenCalledTimes(1)
    expect(getMcpToolsByIds).not.toHaveBeenCalled()
  })

  it('omits reasoning when reasoningEffort is "off"', async () => {
    const response = await postChat({ reasoningEffort: 'off' })
    await response.text()

    const input = runAgentMock.mock.calls[0][0]
    expect(input.reasoning).toBeUndefined()
  })

  it('omits reasoning when reasoningEffort is absent', async () => {
    const response = await postChat({})
    await response.text()

    const input = runAgentMock.mock.calls[0][0]
    expect(input.reasoning).toBeUndefined()
  })

  it('passes reasoningEffort "max" through (a ThinkingLevel since pi 0.85)', async () => {
    const response = await postChat({ reasoningEffort: 'max' })
    await response.text()

    const input = runAgentMock.mock.calls[0][0]
    expect(input.reasoning).toBe('max')
  })

  it('forces reasoning "high" for Deep Research regardless of reasoningEffort', async () => {
    const response = await postChat({
      advancedTools: ['Deep Research'],
      reasoningEffort: 'off'
    })
    await response.text()

    const input = runAgentMock.mock.calls[0][0]
    expect(input.reasoning).toBe('high')
  })

  // No `apiKey` in either payload (ledger ruling R3): the handler reads the
  // key from settings when the job runs.
  it('enqueues lcm-post-turn and memory-consolidate payloads with the renamed model field and no key', async () => {
    const response = await postChat({ reasoningEffort: 'low' })
    await response.text()

    const lcmCall = enqueueAndProcessMock.mock.calls.find(
      (c) => c[0] === 'lcm-post-turn'
    )
    const memoryCall = enqueueAndProcessMock.mock.calls.find(
      (c) => c[0] === 'memory-consolidate'
    )
    expect(lcmCall?.[1]).toMatchObject({ model: FAKE_MODEL })
    expect(lcmCall?.[1]).not.toHaveProperty('chatModel')
    expect(lcmCall?.[1]).not.toHaveProperty('apiKey')
    expect(memoryCall?.[1]).toMatchObject({ model: FAKE_MODEL })
    expect(memoryCall?.[1]).not.toHaveProperty('chatModel')
    expect(memoryCall?.[1]).not.toHaveProperty('apiKey')
  })

  describe('saving the run', () => {
    it('saves the steps that finished when a later step fails, and still reports the error', async () => {
      const stepOne = assistant({
        content: [{ type: 'text', text: 'step one' }]
      })
      runAgentMock.mockReturnValue(
        fakeRun([
          { type: 'message_end', runId: RUN_ID, message: stepOne },
          {
            type: 'run_end',
            runId: RUN_ID,
            messages: [stepOne],
            durationMs: 5
          },
          { type: 'error', runId: RUN_ID, error: 'provider 500' }
        ])
      )

      const response = await postChat({})
      const events = sseEvents(await response.text())

      expect(events.map((e) => e.type)).toContain('error')
      const rows = savedAssistantRows()
      expect(rows).toHaveLength(1)
      expect(JSON.stringify(rows[0].content)).toContain('step one')
      expect(rows[0]).toMatchObject({ runId: RUN_ID, durationMs: 5 })
      // LCM must learn about what was saved, or its context drifts from the DB.
      expect(
        enqueueAndProcessMock.mock.calls.some((c) => c[0] === 'lcm-post-turn')
      ).toBe(true)
    })

    it('keeps the partial answer of a stopped run', async () => {
      const partial = assistant({ stopReason: 'aborted' })
      runAgentMock.mockReturnValue(
        fakeRun([
          { type: 'run_end', runId: RUN_ID, messages: [partial], durationMs: 5 }
        ])
      )

      const response = await postChat({})
      const events = sseEvents(await response.text())

      expect(events.map((e) => e.type)).not.toContain('error')
      const rows = savedAssistantRows()
      expect(rows).toHaveLength(1)
      expect(JSON.stringify(rows[0].content)).toContain('partial answer')
    })

    it('a run that produced nothing saves nothing and is not an error', async () => {
      runAgentMock.mockReturnValue(
        fakeRun([
          { type: 'run_end', runId: RUN_ID, messages: [], durationMs: 1 }
        ])
      )

      const response = await postChat({})
      const events = sseEvents(await response.text())

      expect(events.map((e) => e.type)).not.toContain('error')
      expect(savedAssistantRows()).toHaveLength(0)
    })

    it('maps a tool step onto tool_call_start / message_update / tool_call_end, with the notice', async () => {
      const call = assistant({
        id: 'a1',
        stopReason: 'toolUse',
        content: [
          { type: 'toolCall', id: 'c1', name: 'weather', arguments: {} }
        ]
      })
      const result = {
        id: 't1',
        runId: RUN_ID,
        role: 'toolResult',
        toolCallId: 'c1',
        toolName: 'weather',
        content: [{ type: 'text', text: 'sunny' }],
        details: { notice: { level: 'warning', message: 'key expiring' } },
        isError: false,
        timestamp: Date.now()
      }
      const answer = assistant({
        id: 'a2',
        content: [{ type: 'text', text: 'Sunny.' }]
      })
      runAgentMock.mockReturnValue(
        fakeRun([
          { type: 'message_end', runId: RUN_ID, message: call },
          {
            type: 'tool_start',
            runId: RUN_ID,
            toolCallId: 'c1',
            toolName: 'weather',
            messageId: 't1'
          },
          { type: 'tool_end', runId: RUN_ID, message: result },
          { type: 'message_end', runId: RUN_ID, message: answer },
          {
            type: 'run_end',
            runId: RUN_ID,
            messages: [call, result, answer],
            durationMs: 7
          }
        ])
      )

      const response = await postChat({})
      const events = sseEvents(await response.text())

      expect(events.map((e) => e.type)).toEqual([
        'message_update', // finalized assistant tool call
        'tool_call_start',
        'message_update',
        'notice',
        'tool_call_end',
        'message_update', // finalized assistant answer
        'title', // a new chat: its title is generated in the background
        'done'
      ])
      const done = events.at(-1) as {
        messages: Array<{ runId?: string; role: string }>
      }
      expect(done.messages.map((m) => m.role)).toEqual([
        'user',
        'assistant',
        'toolResult',
        'assistant'
      ])
      expect(done.messages.every((m) => m.runId === RUN_ID)).toBe(true)
      expect(savedAssistantRows()).toHaveLength(2)
    })

    it('still saves the run when the client has hung up (Stop cancels the response stream)', async () => {
      let release!: () => void
      const gate = new Promise<void>((resolve) => (release = resolve))
      const partial = assistant({ stopReason: 'aborted' })
      runAgentMock.mockReturnValue({
        async *[Symbol.asyncIterator]() {
          yield {
            type: 'message_update',
            runId: RUN_ID,
            message: assistant({ stopReason: 'pending' })
          }
          await gate
          yield {
            type: 'run_end',
            runId: RUN_ID,
            messages: [partial],
            durationMs: 3
          }
        }
      })

      const response = await postChat({})
      const reader = response.body!.getReader()
      await reader.read() // first frame arrived — the run is streaming
      await reader.cancel()
      release()

      await vi.waitFor(() => expect(savedAssistantRows()).toHaveLength(1))
    })
  })
})

describe('DELETE /api/v1/chat/:id', () => {
  it('removes the chat’s generated media along with its rows', async () => {
    const { deleteChatById } = await import('@main/lib/db/queries')
    removeChatMediaMock.mockClear()
    const res = await buildApp().request(`/${CHAT_ID}`, { method: 'DELETE' })

    expect(res.status).toBe(200)
    expect(vi.mocked(deleteChatById)).toHaveBeenCalledWith({ id: CHAT_ID })
    expect(removeChatMediaMock).toHaveBeenCalledWith(CHAT_ID)
  })

  it('discards linked memory only when the user selected that option', async () => {
    const { deleteChatById, getLinkedMemories } =
      await import('@main/lib/db/queries')
    vi.mocked(getLinkedMemories).mockResolvedValueOnce([
      { id: 'memory-1', key: 'Trip', shared: true }
    ])
    const preview = await buildApp().request(`/${CHAT_ID}/linked-memories`)
    expect(await preview.json()).toEqual([
      { id: 'memory-1', key: 'Trip', shared: true }
    ])
    const res = await buildApp().request(`/${CHAT_ID}?deleteMemories=true`, {
      method: 'DELETE'
    })
    expect(res.status).toBe(200)
    expect(vi.mocked(deleteChatById)).toHaveBeenCalledWith({
      id: CHAT_ID,
      deleteMemories: true
    })
  })
})

describe('GET /api/v1/chat/search', () => {
  it('answers the one-row-per-chat results for the query, as they are', async () => {
    const results = [
      {
        chatId: CHAT_ID,
        title: 'Peking duck',
        matchedAt: '2026-10-14T00:00:00.000Z',
        snippets: [
          {
            messageId: 'm1',
            role: 'assistant',
            text: '…the best 北京烤鸭 in town',
            createdAt: '2026-10-14T00:00:00.000Z'
          }
        ]
      }
    ]
    vi.mocked(searchChats).mockResolvedValueOnce(results as never)

    const res = await buildApp().request(
      `/search?query=${encodeURIComponent('北京 duck')}`
    )

    expect(res.status).toBe(200)
    expect(await res.json()).toEqual(results)
    expect(vi.mocked(searchChats)).toHaveBeenCalledWith('北京 duck')
  })

  it('passes a missing query on as empty', async () => {
    vi.mocked(searchChats).mockResolvedValueOnce([])

    const res = await buildApp().request('/search')

    expect(await res.json()).toEqual([])
    expect(vi.mocked(searchChats)).toHaveBeenLastCalledWith('')
  })
})

describe('GET /api/v1/chat/:id', () => {
  it('answers an id that is not a uuid with a 400, never reaching the database', async () => {
    const { getMessagesByChatId } = await import('@main/lib/db/queries')
    vi.mocked(getMessagesByChatId).mockClear()

    const { errorHandler } =
      await import('@main/lib/server/middlewares/error-handler')
    const app = buildApp()
    app.onError(errorHandler)

    const res = await app.request('/history')

    expect(res.status).toBe(400)
    expect(vi.mocked(getMessagesByChatId)).not.toHaveBeenCalled()
  })

  it('answers a chat’s rows', async () => {
    const res = await buildApp().request(`/${CHAT_ID}`)

    expect(res.status).toBe(200)
    expect(await res.json()).toEqual([])
  })
})
