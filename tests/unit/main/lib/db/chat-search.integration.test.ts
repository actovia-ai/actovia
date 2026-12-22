import { randomUUID } from 'crypto'

import { eq } from 'drizzle-orm'
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest'

// Real SQL on an in-memory PGlite with every migration applied (the pattern
// of `jobs/queries.integration.test.ts`): what this proves is the chat-search
// statement itself — the CTEs, the window, the casts.
vi.mock('electron', () => ({ app: { getPath: () => '/tmp' } }))
vi.mock('@main/lib/logger', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() }
}))
vi.mock('@main/lib/db/db', async () => {
  const { drizzle } = await import('drizzle-orm/pglite')
  const { createMigratedPglite } =
    await import('../../../helpers/migrated-pglite')
  const pglite = await createMigratedPglite('9999')
  return { pglite, db: drizzle(pglite) }
})

const { pglite, db } = await import('@main/lib/db/db')
const { chat, message, memory } = await import('@main/lib/db/schema')
const { searchChats, deleteChatById, getLinkedMemories } =
  await import('@main/lib/db/queries')
const { createMemory, getMemoryById, updateMemory } =
  await import('@main/lib/db/memory-queries')
const { searchChatHistory } =
  await import('@main/lib/ai/calling-tools/search-chat-history')

afterAll(async () => {
  await pglite.close()
})

beforeEach(async () => {
  await db.delete(memory)
  await db.delete(message)
  await db.delete(chat)
})

const at = (minute: number) => new Date(Date.UTC(2026, 9, 14, 0, minute))

async function addChat(title: string, createdAt = at(0)) {
  const id = randomUUID()
  await db.insert(chat).values({ id, title, createdAt })
  return id
}

async function addMessage(
  chatId: string,
  text: string,
  minute: number,
  role = 'assistant'
) {
  const id = randomUUID()
  await db.insert(message).values({
    id,
    chatId,
    runId: id,
    role,
    content: [{ type: 'text', text }],
    searchText: role === 'toolResult' ? null : text,
    createdAt: at(minute)
  })
  return id
}

describe('searchChats', () => {
  it('answers [] for an empty or blank query', async () => {
    await addChat('Anything')
    expect(await searchChats('')).toEqual([])
    expect(await searchChats('   ')).toEqual([])
  })

  it('answers one row per chat with its three newest matches as plain-text snippets', async () => {
    const id = await addChat('Trip planning')
    await addMessage(
      id,
      '## Duck\n\n**Peking duck**【1-source】 is roasted',
      1,
      'user'
    )
    const m2 = await addMessage(id, 'More duck facts', 2)
    const m3 = await addMessage(id, 'Duck sauce', 3, 'user')
    const m4 = await addMessage(id, 'The last DUCK', 4)
    await addMessage(id, 'Nothing here', 5)

    const [result, ...rest] = await searchChats('duck')

    expect(rest).toEqual([])
    expect(result).toEqual({
      chatId: id,
      title: 'Trip planning',
      matchedAt: at(4).toISOString(),
      snippets: [
        {
          messageId: m4,
          runId: m4,
          role: 'assistant',
          text: 'The last DUCK',
          createdAt: at(4).toISOString()
        },
        {
          messageId: m3,
          runId: m3,
          role: 'user',
          text: 'Duck sauce',
          createdAt: at(3).toISOString()
        },
        {
          messageId: m2,
          runId: m2,
          role: 'assistant',
          text: 'More duck facts',
          createdAt: at(2).toISOString()
        }
      ]
    })
  })

  it('requires every word, in any order, CJK included, and reads % and _ literally', async () => {
    const both = await addChat('A')
    await addMessage(both, '我想吃北京烤鸭和 100% 果汁', 1)
    const one = await addChat('B')
    await addMessage(one, '北京的天气', 2)

    expect((await searchChats('烤鸭 北京')).map((r) => r.chatId)).toEqual([
      both
    ])
    expect((await searchChats('100%')).map((r) => r.chatId)).toEqual([both])
    expect(await searchChats('1_0')).toEqual([])
  })

  it("matches titles too, dated by the chat's newest message, and orders chats newest match first", async () => {
    const titled = await addChat('Weekly duck review')
    await addMessage(titled, 'unrelated', 10)
    const older = await addChat('Other')
    await addMessage(older, 'a duck', 5)
    const newer = await addChat('Third')
    await addMessage(newer, 'duck again', 20)

    const results = await searchChats('duck')

    expect(results.map((r) => [r.chatId, r.matchedAt])).toEqual([
      [newer, at(20).toISOString()],
      [titled, at(10).toISOString()],
      [older, at(5).toISOString()]
    ])
    expect(results[1].snippets).toEqual([])
  })

  it('never searches tool results', async () => {
    const id = await addChat('Tools')
    await addMessage(id, 'duck', 1, 'toolResult')
    expect(await searchChats('duck')).toEqual([])
  })

  it('keeps 30 chats', async () => {
    for (let i = 0; i < 32; i++) {
      await addMessage(await addChat(`Chat ${i}`), 'duck', i)
    }
    const results = await searchChats('duck')
    expect(results).toHaveLength(30)
    expect(results[0].matchedAt).toBe(at(31).toISOString())
  })
})

describe('cross-chat recall and memory sources', () => {
  it('finds original messages from several chats, including the paired reply, but excludes current, hidden and tool messages', async () => {
    const current = await addChat('Current')
    const story = await addChat('Story')
    const shopping = await addChat('Shopping')
    const user = await addMessage(
      story,
      'What was the designation on the jumpsuit?',
      1,
      'user'
    )
    const answer = await addMessage(
      story,
      'The designation on my jumpsuit was LIV, file 54.',
      2
    )
    await db.update(message).set({ runId: user }).where(eq(message.id, answer))
    await addMessage(current, 'designation jumpsuit file 54', 3, 'user')
    const hidden = await addMessage(
      story,
      'designation jumpsuit file 99',
      4,
      'user'
    )
    await db
      .update(message)
      .set({ attempt: 'hidden' })
      .where(eq(message.id, hidden))
    await addMessage(story, 'designation jumpsuit file secret', 5, 'toolResult')
    const price = await addMessage(
      shopping,
      'Found similar boots at a budget store for $50.',
      6,
      'user'
    )
    const result = await searchChatHistory(current).execute('call', {
      query: 'designation jumpsuit file'
    })
    expect(result.content[0]).toMatchObject({ type: 'text' })
    expect(JSON.stringify(result.content)).toContain('LIV')
    expect(JSON.stringify(result.content)).not.toContain('file 99')
    expect(result.details).toEqual([expect.objectContaining({ chatId: story })])
    const exact = await searchChatHistory(current).execute('call', {
      messageId: price
    })
    expect(JSON.stringify(exact.content)).toContain('$50')
    const linked = await searchChatHistory(current).execute('call', {
      query: 'unrelated wording',
      sourceChatIds: [shopping],
      sourceMessageIds: [price]
    })
    expect(JSON.stringify(linked.content)).toContain('$50')
    expect(linked.details).toEqual([
      expect.objectContaining({ messageId: price })
    ])
    const combined = await searchChatHistory(current).execute('call', {
      query: 'jumpsuit budget boots'
    })
    expect(combined.details).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ chatId: story }),
        expect.objectContaining({ chatId: shopping })
      ])
    )
  })

  it('does not recall unrelated Chinese chats from single-character matches', async () => {
    const current = await addChat('Current')
    const travel = await addChat('日本七日游')
    const zelda = await addChat('塞尔达')
    await addMessage(travel, '大阪有很多美食，多加一天也不错。', 1)
    await addMessage(zelda, '我喜欢加侬多夫的设计。', 2, 'user')
    const result = await searchChatHistory(current).execute('call', {
      query: '作为老粉 加侬多夫'
    })
    expect(result.details).toEqual([expect.objectContaining({ chatId: zelda })])
  })

  it('keeps summary and other sources when a chat is deleted; deletes linked memories only when requested', async () => {
    const first = await addChat('First')
    const second = await addChat('Second')
    const firstMessage = await addMessage(
      first,
      'Paid $800 for boots',
      1,
      'user'
    )
    const secondMessage = await addMessage(second, 'Found $50 boots', 2, 'user')
    const userId = randomUUID()
    const entry = await createMemory({
      userId,
      section: 'topic',
      key: 'Boots',
      summary: 'Boot prices',
      details: ['Paid $800', 'Found $50'],
      source: 'implicit',
      originChatId: first,
      references: [
        { chatId: first, messageId: firstMessage, detailIndex: 0 },
        { chatId: second, messageId: secondMessage, detailIndex: 1 }
      ]
    })
    expect(entry.references).toHaveLength(2)
    expect(await getLinkedMemories(first)).toEqual([
      { id: entry.id, key: 'Boots', shared: true }
    ])
    await deleteChatById({ id: first })
    expect(await getMemoryById(entry.id)).toMatchObject({
      details: ['Paid $800', 'Found $50'],
      references: [{ chatId: second, messageId: secondMessage, detailIndex: 1 }]
    })
    expect(await getLinkedMemories(first)).toEqual([])
    await expect(
      createMemory({
        userId,
        section: 'topic',
        key: 'Late capture',
        summary: 'Stale chat',
        source: 'implicit',
        originChatId: first
      })
    ).rejects.toThrow('deleted')
    const updated = await updateMemory(entry.id, {
      details: ['Found $50', 'Paid $800']
    })
    expect(updated?.references).toEqual([
      { chatId: second, messageId: secondMessage, detailIndex: 0 }
    ])
    await deleteChatById({ id: second, deleteMemories: true })
    expect(await getMemoryById(entry.id)).toBeNull()
  })
})
