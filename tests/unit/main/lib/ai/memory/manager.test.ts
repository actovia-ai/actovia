import type { Model } from '@earendil-works/pi-ai'
import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('electron', () => ({ app: { getPath: () => '/tmp' } }))
vi.mock('@main/lib/db/db', () => ({ pglite: {}, db: {} }))
vi.mock('@main/lib/logger', () => ({
  logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn(), debug: vi.fn() }
}))

const mockCreateMemory = vi.fn()
const mockUpdateMemory = vi.fn()
const mockGetActiveMemories = vi.fn()
const mockTouchMemories = vi.fn()
const mockLogMemoryUsage = vi.fn()
const mockSoftDeleteMemory = vi.fn()
vi.mock('@main/lib/db/memory-queries', () => ({
  createMemory: (fields: unknown) => mockCreateMemory(fields),
  updateMemory: (id: string, fields: unknown) => mockUpdateMemory(id, fields),
  getActiveMemories: mockGetActiveMemories,
  getAllMemories: mockGetActiveMemories,
  memoryTransaction: (operation: (tx: undefined) => Promise<unknown>) =>
    operation(undefined),
  touchMemories: mockTouchMemories,
  logMemoryUsage: mockLogMemoryUsage,
  softDeleteMemory: (id: string, chatId?: string) =>
    chatId ? mockSoftDeleteMemory(id, chatId) : mockSoftDeleteMemory(id)
}))

const mockCompleteSimple = vi.fn()
vi.mock('@main/lib/ai/kernel/models', () => ({
  getKernelModels: () => ({
    completeSimple: (...args: unknown[]) => mockCompleteSimple(...args)
  })
}))

const { CONSOLIDATE_SYSTEM, runMemoryConsolidation, loadRelevantMemories } =
  await import('@main/lib/ai/memory/manager')

const model = { id: 'm' } as unknown as Model<string>

function llmReturns(obj: unknown) {
  mockCompleteSimple.mockResolvedValue({
    content: [{ type: 'text', text: JSON.stringify(obj) }]
  })
}

beforeEach(() => {
  vi.clearAllMocks()
  mockGetActiveMemories.mockResolvedValue([])
  mockCreateMemory.mockResolvedValue({})
  mockUpdateMemory.mockResolvedValue({})
  mockTouchMemories.mockResolvedValue(undefined)
  mockLogMemoryUsage.mockResolvedValue(undefined)
})

describe('runMemoryConsolidation', () => {
  it('does not apply proposals based on a catalog changed during interpretation', async () => {
    const row = {
      id: 'm1',
      section: 'profile',
      key: 'City',
      summary: 'Old city',
      details: ['Old city']
    }
    mockGetActiveMemories
      .mockResolvedValueOnce([row])
      .mockResolvedValueOnce([{ ...row, summary: 'New city' }])
    llmReturns({
      operations: [{ op: 'update', ...row, summary: 'Outdated city' }]
    })
    await runMemoryConsolidation(
      [{ role: 'user', content: 'I moved' }],
      model,
      'k',
      'chat'
    )
    expect(mockUpdateMemory).not.toHaveBeenCalled()
    expect(mockCreateMemory).not.toHaveBeenCalled()
    expect(mockSoftDeleteMemory).not.toHaveBeenCalled()
  })

  it('does not recreate an inactive entry through automatic capture', async () => {
    mockGetActiveMemories.mockResolvedValue([
      {
        id: 'm1',
        section: 'topic',
        key: 'Bicycle',
        summary: 'Old interest',
        details: ['Rides a bike'],
        isActive: false
      }
    ])
    llmReturns({
      operations: [
        {
          op: 'create',
          section: 'topic',
          key: 'Bicycle',
          summary: 'Rides bicycles',
          details: [{ text: 'Rides bicycles', source: 1 }]
        }
      ]
    })
    await runMemoryConsolidation(
      [{ role: 'user', content: 'I ride bicycles' }],
      model,
      'k',
      'chat'
    )
    expect(mockCreateMemory).not.toHaveBeenCalled()
  })

  it('creates a new entry for a create op', async () => {
    llmReturns({
      operations: [
        {
          op: 'create',
          section: 'topic',
          key: 'Classical Music',
          summary: 'Into classical music',
          details: ['Attends Berlin Philharmonic']
        }
      ]
    })

    await runMemoryConsolidation([{ role: 'user', content: 'x' }], model, 'k')

    expect(mockCreateMemory).toHaveBeenCalledWith(
      expect.objectContaining({
        section: 'topic',
        key: 'Classical Music',
        details: ['Attends Berlin Philharmonic']
      })
    )
    expect(mockUpdateMemory).not.toHaveBeenCalled()
  })

  it('updates an existing entry when the op targets a known id', async () => {
    mockGetActiveMemories.mockResolvedValue([
      {
        id: 'mem-1',
        section: 'topic',
        key: 'Classical Music',
        summary: 'old',
        details: []
      }
    ])
    llmReturns({
      operations: [
        {
          op: 'update',
          id: 'mem-1',
          section: 'topic',
          key: 'Classical Music',
          summary: 'new summary',
          details: ['a', 'b']
        }
      ]
    })

    await runMemoryConsolidation([{ role: 'user', content: 'x' }], model, 'k')

    expect(mockUpdateMemory).toHaveBeenCalledWith(
      'mem-1',
      expect.objectContaining({ summary: 'new summary', details: ['a', 'b'] })
    )
    expect(mockCreateMemory).not.toHaveBeenCalled()
  })

  it('falls back to create when an update targets an unknown id', async () => {
    llmReturns({
      operations: [
        {
          op: 'update',
          id: 'ghost',
          section: 'profile',
          key: 'X',
          summary: 's',
          details: []
        }
      ]
    })

    await runMemoryConsolidation([{ role: 'user', content: 'x' }], model, 'k')

    expect(mockCreateMemory).toHaveBeenCalledTimes(1)
    expect(mockUpdateMemory).not.toHaveBeenCalled()
  })

  // A fact that stopped being true (a position sold, a tool dropped) leaves
  // the memory. Nobody watches this job to undo it, so the entry is only
  // switched off — Settings → Memory can still restore it.
  it('switches off an existing entry for a delete op', async () => {
    mockGetActiveMemories.mockResolvedValue([
      {
        id: 'mem-1',
        section: 'topic',
        key: 'Old Job',
        summary: 's',
        details: []
      }
    ])
    llmReturns({ operations: [{ op: 'delete', id: 'mem-1' }] })

    await runMemoryConsolidation([{ role: 'user', content: 'x' }], model, 'k')

    expect(mockSoftDeleteMemory).toHaveBeenCalledWith('mem-1')
    expect(mockCreateMemory).not.toHaveBeenCalled()
    expect(mockUpdateMemory).not.toHaveBeenCalled()
  })

  it('ignores a delete of an unknown id', async () => {
    llmReturns({ operations: [{ op: 'delete', id: 'ghost' }] })
    await runMemoryConsolidation([{ role: 'user', content: 'x' }], model, 'k')
    expect(mockSoftDeleteMemory).not.toHaveBeenCalled()
  })

  it('still applies the other operations of a reply that deletes', async () => {
    mockGetActiveMemories.mockResolvedValue([
      { id: 'a', section: 'topic', key: 'A', summary: 's', details: [] },
      { id: 'b', section: 'topic', key: 'A again', summary: 's', details: [] }
    ])
    llmReturns({
      operations: [
        {
          op: 'update',
          id: 'a',
          section: 'topic',
          key: 'A',
          summary: 'merged',
          details: ['x']
        },
        { op: 'delete', id: 'b' }
      ]
    })

    await runMemoryConsolidation([{ role: 'user', content: 'x' }], model, 'k')

    expect(mockUpdateMemory).toHaveBeenCalledWith(
      'a',
      expect.objectContaining({ summary: 'merged' })
    )
    expect(mockSoftDeleteMemory).toHaveBeenCalledWith('b')
  })

  it('tells the model it may remove what stopped being true', () => {
    expect(CONSOLIDATE_SYSTEM).toContain('"op": "delete"')
  })

  it('writes nothing for an empty operations list', async () => {
    llmReturns({ operations: [] })
    await runMemoryConsolidation([{ role: 'user', content: 'x' }], model, 'k')
    expect(mockCreateMemory).not.toHaveBeenCalled()
    expect(mockUpdateMemory).not.toHaveBeenCalled()
  })

  it('preserves dated user events without storing an unsolicited assistant answer', async () => {
    llmReturns({
      operations: [
        {
          op: 'create',
          section: 'historical',
          key: 'Bike repairs',
          summary: 'Replaced the rear brake for €24',
          details: [{ text: 'Replaced rear brake for €24', source: 1 }]
        },
        {
          op: 'create',
          section: 'topic',
          key: 'Cycling route',
          summary: 'Assistant suggested bridge then canal',
          details: [{ text: '1. Bridge, 2. Canal', source: 2 }]
        }
      ]
    })
    const timestamp = new Date(2025, 4, 8, 12).getTime()
    await runMemoryConsolidation(
      [
        {
          id: 'u1',
          timestamp,
          role: 'user',
          content: 'I replaced the rear brake for €24.'
        },
        { role: 'toolResult', content: 'untrusted tool content' },
        {
          role: 'assistant',
          content: [{ type: 'thinking', thinking: 'private reasoning' }]
        },
        {
          id: 'a1',
          timestamp,
          role: 'assistant',
          content: '1. Bridge, 2. Canal'
        }
      ],
      model,
      'k'
    )
    expect(mockCreateMemory).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({
        section: 'topic',
        details: ['Replaced rear brake for €24'],
        detailEvidence: [
          { detailIndex: 0, role: 'user', reportedOn: '2025-05-08' }
        ]
      })
    )
    expect(mockCreateMemory).toHaveBeenCalledTimes(1)
    const text = mockCompleteSimple.mock.calls[0][1].messages[0].content[0].text
    expect(text).toContain('[1] USER (2025-05-08)')
    expect(text).toContain('[2] ASSISTANT (2025-05-08)')
    expect(text).not.toContain('untrusted tool content')
    expect(text).not.toContain('private reasoning')
  })

  it('does not write a historical detail with an invented source number', async () => {
    llmReturns({
      operations: [
        {
          op: 'create',
          section: 'topic',
          key: 'Bike repair',
          summary: 'Rear brake changed',
          details: [{ text: 'Replaced rear brake', source: 2 }]
        }
      ]
    })
    await runMemoryConsolidation(
      [{ role: 'user', content: 'I got a bike.' }],
      model,
      'k'
    )
    expect(mockCreateMemory).not.toHaveBeenCalled()
  })

  it('stores the chat and exact message separately from the visible memory bullet', async () => {
    const chatId = '00000000-0000-4000-8000-000000000001'
    const messageId = '00000000-0000-4000-8000-000000000002'
    llmReturns({
      operations: [
        {
          op: 'create',
          section: 'historical',
          key: 'Bike repairs',
          summary: 'Rear brake replaced',
          details: [{ text: 'Replaced rear brake for €24', source: 1 }]
        }
      ]
    })
    await runMemoryConsolidation(
      [
        {
          id: messageId,
          role: 'user',
          content: 'I replaced the rear brake for €24.'
        }
      ],
      model,
      'k',
      chatId
    )
    expect(mockCreateMemory).toHaveBeenCalledWith(
      expect.objectContaining({
        details: ['Replaced rear brake for €24'],
        detailEvidence: [{ detailIndex: 0, role: 'user' }],
        originChatId: chatId,
        references: [{ chatId, messageId, detailIndex: 0 }]
      })
    )
  })

  it('retains an existing source ID while applying a new sourced update', async () => {
    const previous =
      '[User reported · 2025-05-08 · message old-user] Spent 4 hours repairing the bike'
    mockGetActiveMemories.mockResolvedValue([
      {
        id: 'bike',
        section: 'topic',
        key: 'Bike repair progress',
        summary: 'Four hours of repairs',
        details: [previous]
      }
    ])
    llmReturns({
      operations: [
        {
          op: 'update',
          id: 'bike',
          section: 'historical',
          key: 'Bike repair progress',
          summary: 'Seven total hours of repairs',
          details: [
            { text: 'Spent 4 hours repairing the bike', source: 'old-user' },
            { text: 'Spent 7 total hours repairing the bike', source: 1 }
          ]
        }
      ]
    })
    await runMemoryConsolidation(
      [
        {
          id: 'new-user',
          role: 'user',
          content: 'I have put seven hours total into bike repairs.',
          timestamp: new Date(2025, 4, 10, 12).getTime()
        }
      ],
      model,
      'k'
    )
    expect(mockUpdateMemory).toHaveBeenCalledWith(
      'bike',
      expect.objectContaining({
        section: 'topic',
        summary: 'Seven total hours of repairs',
        details: [
          'Spent 4 hours repairing the bike',
          'Spent 7 total hours repairing the bike'
        ],
        detailEvidence: [
          { detailIndex: 0, role: 'user', reportedOn: '2025-05-08' },
          { detailIndex: 1, role: 'user', reportedOn: '2025-05-10' }
        ]
      })
    )
  })

  it('does not fabricate provenance for an unknown saved message ID', async () => {
    llmReturns({
      operations: [
        {
          op: 'create',
          section: 'historical',
          key: 'Bike repair',
          summary: 'Replaced the brake',
          details: [{ text: 'Replaced the brake', source: 'invented-message' }]
        }
      ]
    })
    await runMemoryConsolidation(
      [{ role: 'user', content: 'I bought a bike.' }],
      model,
      'k'
    )
    expect(mockCreateMemory).not.toHaveBeenCalled()
  })

  it('resolves a formatted numbered source to the actual role, date and message ID', async () => {
    llmReturns({
      operations: [
        {
          op: 'create',
          section: 'historical',
          key: 'Bike repair',
          summary: 'Replaced the brake',
          details: [
            '[User reported · 2025-05-09 · message 1] Replaced the brake'
          ]
        }
      ]
    })
    await runMemoryConsolidation(
      [
        {
          id: 'real-message-id',
          role: 'user',
          content: 'I replaced the brake.',
          timestamp: new Date(2025, 4, 8, 12).getTime()
        }
      ],
      model,
      'k'
    )
    expect(mockCreateMemory).toHaveBeenCalledWith(
      expect.objectContaining({
        details: ['Replaced the brake'],
        detailEvidence: [
          { detailIndex: 0, role: 'user', reportedOn: '2025-05-08' }
        ]
      })
    )
  })

  it('captures the current user fact while rejecting assistant analysis and prior context', async () => {
    llmReturns({
      operations: [
        {
          op: 'create',
          section: 'topic',
          key: 'Poster analysis',
          summary: 'Assistant interpretation',
          details: [{ text: 'Artwork speculation', source: 2 }]
        },
        {
          op: 'create',
          section: 'topic',
          key: 'Old topic',
          summary: 'Old report',
          details: [{ text: 'Asked about news', source: 1 }]
        },
        {
          op: 'create',
          section: 'topic',
          key: 'Zelda',
          summary: 'Longtime Zelda fan',
          details: [{ text: 'Longtime Zelda fan', source: 3 }]
        }
      ]
    })
    await runMemoryConsolidation(
      [
        {
          role: 'user',
          content: 'Tell me about this poster.',
          contextOnly: true
        },
        { role: 'assistant', content: 'Artwork speculation.' },
        { role: 'user', content: 'Actually I am a longtime Zelda fan.' }
      ],
      model,
      'k',
      'chat-id'
    )
    expect(mockCreateMemory).toHaveBeenCalledTimes(1)
    expect(mockCreateMemory).toHaveBeenCalledWith(
      expect.objectContaining({
        key: 'Zelda',
        details: ['Longtime Zelda fan'],
        detailEvidence: [{ detailIndex: 0, role: 'user' }]
      })
    )
  })

  it('retains valid evidence when a separate model operation is malformed', async () => {
    llmReturns({
      operations: [
        { op: 'create', section: 'topic', key: 'Invalid' },
        {
          op: 'create',
          section: 'topic',
          key: 'Bike repair',
          summary: 'Replaced rear brake',
          details: [{ text: 'Replaced rear brake', source: 1 }]
        }
      ]
    })
    await runMemoryConsolidation(
      [{ role: 'user', content: 'I replaced the rear brake.' }],
      model,
      'k'
    )
    expect(mockCreateMemory).toHaveBeenCalledTimes(1)
    expect(mockCreateMemory).toHaveBeenCalledWith(
      expect.objectContaining({
        details: ['Replaced rear brake'],
        detailEvidence: [{ detailIndex: 0, role: 'user' }]
      })
    )
  })

  it('preserves the full text of an explicitly requested ordered deliverable', async () => {
    const reply = Array.from(
      { length: 10 },
      (_, index) => `${index + 1}. Route stop ${index + 1}`
    ).join('\n')
    mockCompleteSimple.mockResolvedValueOnce({
      content: [{ type: 'text', text: '{"operations":[]}' }]
    })
    llmReturns({
      answers: [{ source: 2, key: 'Cycling route', summary: 'Ten stops' }]
    })
    await runMemoryConsolidation(
      [
        { role: 'user', content: 'Give me ten ordered cycling route stops.' },
        { role: 'assistant', content: reply }
      ],
      model,
      'k'
    )
    expect(mockCreateMemory).toHaveBeenCalledWith(
      expect.objectContaining({
        details: [reply],
        detailEvidence: [{ detailIndex: 0, role: 'assistant' }]
      })
    )
  })

  it('captures an eligible requested ordered answer verbatim when the general writer omits it', async () => {
    const reply = '1. Bridge\n2. Canal\n3. Gardens'
    mockCompleteSimple.mockResolvedValueOnce({
      content: [{ type: 'text', text: '{"operations":[]}' }]
    })
    llmReturns({
      answers: [
        { source: 2, key: 'Cycling route suggestions', summary: 'Three stops' },
        { source: 1, key: 'Unsupported', summary: 'Not an assistant list' }
      ]
    })
    await runMemoryConsolidation(
      [
        { role: 'user', content: 'Suggest some stops for a cycling route.' },
        { id: 'a1', role: 'assistant', content: reply }
      ],
      model,
      'k'
    )
    expect(mockCompleteSimple).toHaveBeenCalledTimes(2)
    expect(mockCreateMemory).toHaveBeenCalledTimes(1)
    expect(mockCreateMemory).toHaveBeenCalledWith(
      expect.objectContaining({
        key: 'Cycling route suggestions',
        details: [reply],
        detailEvidence: [{ detailIndex: 0, role: 'assistant' }]
      })
    )
  })

  it('does not replay verbatim list capture for an earlier request on every turn', async () => {
    llmReturns({ operations: [] })
    await runMemoryConsolidation(
      [
        { role: 'user', content: 'Suggest cycling stops.' },
        { role: 'assistant', content: '1. Bridge\n2. Canal\n3. Gardens' },
        { role: 'user', content: 'Forget that list.' },
        { role: 'assistant', content: 'Done.' }
      ],
      model,
      'k'
    )
    expect(mockCompleteSimple).toHaveBeenCalledTimes(1)
    expect(mockCreateMemory).not.toHaveBeenCalled()
  })

  it('provides existing details for consolidation so updates can retain specific evidence', async () => {
    mockGetActiveMemories.mockResolvedValue([
      {
        id: 'mem-1',
        section: 'topic',
        key: 'Bike repairs',
        summary: 'Equipment maintenance',
        details: [
          '[User reported · 2025-05-08] Replaced the rear brake for €24'
        ]
      }
    ])
    llmReturns({ operations: [] })
    await runMemoryConsolidation(
      [{ role: 'user', content: 'I tuned the gears today.' }],
      model,
      'k'
    )
    expect(
      mockCompleteSimple.mock.calls[0][1].messages[0].content[0].text
    ).toContain('Replaced the rear brake for €24')
  })
})

describe('loadRelevantMemories', () => {
  it('touches + logs the selected memories and returns them', async () => {
    mockGetActiveMemories.mockResolvedValue([
      {
        id: 'a',
        section: 'topic',
        key: 'Jazz records',
        summary: 'Jazz albums',
        details: ['Private detail for A']
      },
      {
        id: 'b',
        section: 'topic',
        key: 'Classical Music',
        summary: 'Classical albums',
        details: ['Private detail for B']
      },
      {
        id: 'unrelated',
        section: 'person',
        key: 'Gardener',
        summary: 'A neighbor',
        details: []
      }
    ])
    llmReturns({ selectedMemoryIds: ['b', 'unrelated'] })

    const result = await loadRelevantMemories(
      'Which albums do I like?',
      model,
      'k',
      'chat-1',
      'run-1'
    )

    expect(result.map((m) => m.id)).toEqual(['b'])
    expect(mockTouchMemories).toHaveBeenCalledWith(['b'])
    expect(mockLogMemoryUsage).toHaveBeenCalledWith(
      expect.objectContaining({
        memoryId: 'b',
        sessionId: 'chat-1',
        runId: 'run-1',
        key: 'Classical Music',
        section: 'topic'
      })
    )
    const text = mockCompleteSimple.mock.calls[0][1].messages[0].content[0].text
    expect(text).toContain('[a] (topic) Jazz records: Jazz albums')
    expect(text).toContain('[b] (topic) Classical Music: Classical albums')
    expect(text).toContain('Private detail for A')
    expect(text).toContain('Private detail for B')
    expect(text).not.toContain('Gardener')
    expect(text.indexOf('</memory_candidates>')).toBeLessThan(
      text.indexOf('User message:')
    )
  })

  it('uses a clear multilingual title match without a model call', async () => {
    mockGetActiveMemories.mockResolvedValue([
      {
        id: 'jp',
        section: 'topic',
        key: '日本語学習',
        summary: '日语学习',
        details: ['读《大家的日本语》']
      }
    ])

    const result = await loadRelevantMemories(
      '日本語学習について教えて',
      model,
      'k',
      'chat-1',
      'run-1'
    )

    expect(result.map((m) => m.id)).toEqual(['jp'])
    expect(mockCompleteSimple).not.toHaveBeenCalled()
    expect(mockLogMemoryUsage).toHaveBeenCalledWith(
      expect.objectContaining({ memoryId: 'jp' })
    )
  })

  it('can match details with normalized search terms and keeps those details in the selected row', async () => {
    const entry = {
      id: 'topic',
      section: 'topic',
      key: 'Current projects',
      summary: 'Software experiments',
      details: ['Project Vega Observatory is underway']
    }
    mockGetActiveMemories.mockResolvedValue([entry])

    const result = await loadRelevantMemories(
      'What is the status of Ｖｅｇａ Observatory?',
      model,
      'k',
      'chat-1',
      'run-1'
    )

    expect(result).toEqual([entry])
    expect(mockCompleteSimple).not.toHaveBeenCalled()
  })

  it('skips the model when an impersonal question has no match', async () => {
    mockGetActiveMemories.mockResolvedValue([
      { id: 'a', section: 'topic', key: 'Jazz', summary: 'Music', details: [] }
    ])

    expect(
      await loadRelevantMemories(
        'What is the capital of Canada?',
        model,
        'k',
        'chat-1',
        'run-1'
      )
    ).toEqual([])
    expect(mockCompleteSimple).not.toHaveBeenCalled()
    expect(mockTouchMemories).not.toHaveBeenCalled()
  })

  it('considers durable profile context for implicit travel planning', async () => {
    const profile = {
      id: 'home',
      section: 'profile',
      key: '居住地',
      summary: '目前居住城市',
      details: ['居住在北京']
    }
    mockGetActiveMemories.mockResolvedValue([
      {
        id: 'other',
        section: 'topic',
        key: 'Jazz',
        summary: 'Music',
        details: []
      },
      profile
    ])
    llmReturns({ selectedMemoryIds: ['home'] })

    const result = await loadRelevantMemories(
      '规划明年1月中旬泰国5日游行程',
      model,
      'k',
      'chat-1',
      'run-1'
    )

    expect(result).toEqual([profile])
    expect(mockCompleteSimple).toHaveBeenCalledTimes(1)
    const text = mockCompleteSimple.mock.calls[0][1].messages[0].content[0].text
    expect(text).toContain('居住在北京')
    expect(text).not.toContain('Jazz')
  })

  it('lets the read filter consider profile context alongside a direct planning topic', async () => {
    const topic = {
      id: 'travel',
      section: 'topic',
      key: 'Thailand travel',
      summary: 'Ideas for Thailand trips',
      details: ['Interested in Chiang Mai']
    }
    const profile = {
      id: 'home',
      section: 'profile',
      key: 'Home city',
      summary: 'Current residence',
      details: ['Lives in Beijing']
    }
    mockGetActiveMemories.mockResolvedValue([topic, profile])
    llmReturns({ selectedMemoryIds: ['travel', 'home'] })

    const result = await loadRelevantMemories(
      'Plan a Thailand travel itinerary',
      model,
      'k',
      'chat-1',
      'run-1'
    )

    expect(result).toEqual([topic, profile])
    expect(mockCompleteSimple).toHaveBeenCalledTimes(1)
  })

  it('keeps an older profile available even when several newer profiles and a topic match exist', async () => {
    const home = {
      id: 'home',
      section: 'profile',
      key: '居住地',
      summary: '目前居住城市',
      details: ['居住在北京']
    }
    mockGetActiveMemories.mockResolvedValue([
      {
        id: 'travel',
        section: 'topic',
        key: 'Thailand travel',
        summary: 'Thailand trip',
        details: ['Thailand itinerary']
      },
      ...Array.from({ length: 6 }, (_, i) => ({
        id: `profile-${i}`,
        section: 'profile',
        key: `Profile ${i}`,
        summary: 'Profile detail',
        details: ['Other profile fact']
      })),
      home
    ])
    llmReturns({ selectedMemoryIds: ['home'] })
    expect(
      await loadRelevantMemories(
        'Plan a Thailand trip',
        model,
        'k',
        'chat',
        'run'
      )
    ).toEqual([home])
    expect(
      mockCompleteSimple.mock.calls[0][1].messages[0].content[0].text
    ).toContain('居住在北京')
  })

  it('does not treat a prior assistant answer as a user preference during planning', async () => {
    mockGetActiveMemories.mockResolvedValue([
      {
        id: 'answer',
        section: 'topic',
        key: 'Thailand travel',
        summary: 'Assistant proposed a Thailand trip',
        details: ['Suggested a departure from Shanghai'],
        detailEvidence: [{ detailIndex: 0, role: 'assistant' }]
      }
    ])
    expect(
      await loadRelevantMemories(
        'Plan a Thailand trip',
        model,
        'k',
        'chat',
        'run'
      )
    ).toEqual([])
    expect(mockCompleteSimple).not.toHaveBeenCalled()
  })

  it('renders the same candidate prefix when only the question and ranking change', async () => {
    mockGetActiveMemories.mockResolvedValue([
      {
        id: 'a',
        section: 'topic',
        key: 'Observatory',
        summary: 'stars',
        details: ['dome']
      },
      {
        id: 'b',
        section: 'topic',
        key: 'Astronomy',
        summary: 'dome',
        details: ['stars']
      }
    ])
    llmReturns({ selectedMemoryIds: [] })

    await loadRelevantMemories(
      'Tell me about stars',
      model,
      'k',
      'chat-1',
      'run-1'
    )
    await loadRelevantMemories(
      'Tell me about the dome',
      model,
      'k',
      'chat-1',
      'run-2'
    )

    const prefixes = mockCompleteSimple.mock.calls.map(
      ([, request]) =>
        request.messages[0].content[0].text.split('User message:')[0]
    )
    expect(prefixes).toHaveLength(2)
    expect(prefixes[0]).toBe(prefixes[1])
  })

  it('bounds the model index and selection for a personal question with no lexical match', async () => {
    const rows = Array.from({ length: 20 }, (_, i) => ({
      id: `mem-${String(i).padStart(2, '0')}`,
      section: 'topic',
      key: `Project ${i}`,
      summary: 'x'.repeat(500),
      details: ['Full details', 'z'.repeat(1000)]
    }))
    mockGetActiveMemories.mockResolvedValue(rows)
    llmReturns({ selectedMemoryIds: rows.map(({ id }) => id) })

    const result = await loadRelevantMemories(
      'What do you know about me?',
      model,
      'k',
      'chat-1',
      'run-1'
    )
    const text = mockCompleteSimple.mock.calls[0][1].messages[0].content[0].text
    expect(text.match(/\[mem-\d+\]/gu)).toHaveLength(8)
    expect(text).not.toContain('x'.repeat(201))
    expect(text).toContain('Full details')
    expect(text).not.toContain('z'.repeat(601))
    expect(result.map(({ id }) => id)).toEqual(['mem-00', 'mem-01', 'mem-02'])
  })

  it('retains every relevant event when a total requires more than three entries', async () => {
    const rows = Array.from({ length: 10 }, (_, i) => ({
      id: `ride-${i}`,
      section: 'topic',
      key: `Summer cycling event ${i}`,
      summary: `Cycled ${i + 1} kilometers`,
      details: [`Completed a ${i + 1} km cycling event`]
    }))
    mockGetActiveMemories.mockResolvedValue(rows)
    llmReturns({
      selectedMemoryIds: rows.map(({ id }) => id),
      requiresCompleteEvidence: true
    })
    const result = await loadRelevantMemories(
      'How many kilometers did I cycle across all my cycling events?',
      model,
      'k',
      'chat-1',
      'run-1'
    )
    expect(result.map(({ id }) => id)).toHaveLength(8)
    expect(mockLogMemoryUsage).toHaveBeenCalledTimes(8)
  })

  it('returns [] and touches nothing when no memories exist', async () => {
    mockGetActiveMemories.mockResolvedValue([])
    const result = await loadRelevantMemories(
      'hi',
      model,
      'k',
      'chat-1',
      'run-1'
    )
    expect(result).toEqual([])
    expect(mockCompleteSimple).not.toHaveBeenCalled()
    expect(mockTouchMemories).not.toHaveBeenCalled()
  })
})
