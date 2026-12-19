import { describe, expect, it, vi } from 'vitest'

const warn = vi.fn()
vi.mock('@main/lib/logger', () => ({ logger: { warn } }))

vi.mock('@main/lib/ai/philharmonic/workspace', () => ({
  groupWorkspace: async () => ({
    dir: '/tmp/group',
    prompt: '\nBound workspace: /tmp/group'
  })
}))
vi.mock('@main/lib/ai/philharmonic/model-router', () => ({
  modelRouter: (_setting: unknown, current: unknown) => ({
    current,
    tools: [],
    observe: vi.fn()
  })
}))
const agentLoopMock = vi.fn()
vi.mock('@earendil-works/pi-agent-core', () => ({
  agentLoop: (...args: unknown[]) => agentLoopMock(...args)
}))
vi.mock('@earendil-works/pi-ai', () => ({
  Type: {
    Object: (value: unknown) => value,
    String: (value: unknown) => value,
    Optional: (value: unknown) => value,
    Record: () => ({}),
    Unknown: () => ({})
  }
}))
vi.mock('@main/lib/db/queries', () => ({
  getSettings: async () => ({ id: 's' })
}))
const bindCallingTools = vi.fn((): Array<{ name: string }> => [])
vi.mock('@main/lib/ai/utils/chat-message-util', () => ({
  bindCallingTools: () => bindCallingTools()
}))
vi.mock('@main/lib/ai/utils/employee-model', () => ({
  resolveEmployeeModel: () => ({
    chatModel: { cost: { input: 1, output: 2 } },
    model: { cost: { input: 1, output: 2, cacheRead: 0.1, cacheWrite: 1 } },
    apiKey: 'k'
  })
}))
const getMcpTools = vi.fn(async (): Promise<unknown[]> => [])
const getMcpToolsByNames = vi.fn(async (): Promise<unknown[]> => [])
vi.mock('@main/lib/ai/mcp', () => ({
  getMcpTools: () => getMcpTools(),
  getMcpToolsByNames
}))
vi.mock('@main/lib/db/team-queries', () => ({ getTeamById: async () => null }))
const getActiveSkillsContent = vi.fn(async () => '')
const getSkillsContentBySlugs = vi.fn(async () => 'SKILL-X')
vi.mock('@main/lib/ai/skills/skills-manager', () => ({
  getActiveSkillsContent,
  getSkillsContentBySlugs
}))
const updateTaskExecution = vi.fn()
const getAgentMemories = vi.fn(
  async (): Promise<
    Array<{ conversationId: string | null; value: unknown }>
  > => []
)
vi.mock('@main/lib/db/philharmonic-queries', () => ({
  updateTaskExecution,
  createTaskExecutionEvent: vi.fn(),
  getAgentMemories
}))

const getEmployeeReports = vi.fn(
  async (): Promise<Array<{ content: string; createdAt: Date }>> => []
)
vi.mock('@main/lib/db/conversation-queries', () => ({
  getEmployeeReports: (...a: unknown[]) => getEmployeeReports(...(a as []))
}))

const { runEmployeeLoop } =
  await import('@main/lib/ai/philharmonic/employee-loop')

function fakeStream(events: unknown[]) {
  return {
    async *[Symbol.asyncIterator]() {
      for (const e of events) yield e
    }
  }
}

describe('runEmployeeLoop', () => {
  it('limits a delegation to the intersection of the request and configured access', async () => {
    getMcpToolsByNames.mockResolvedValueOnce([
      { mcpServerName: 'linear', tools: [] }
    ])
    bindCallingTools.mockReturnValueOnce(
      [
        'terminal',
        'read_file',
        'lcm_grep',
        'list_mcp_tools',
        'call_mcp_tool'
      ].map((name) => ({ name }))
    )
    getEmployeeReports.mockClear()
    getAgentMemories.mockClear()
    agentLoopMock.mockReturnValueOnce(fakeStream([]))
    await runEmployeeLoop({
      agent: {
        id: 'a',
        name: 'Avery',
        toolAllowList: [
          'read_file',
          'lcm_grep',
          'list_mcp_tools',
          'call_mcp_tool'
        ],
        mcpServerNames: ['linear'],
        skillSlugs: ['triage']
      } as never,
      instructions: 'Triage one issue',
      executionId: 'e',
      conversationId: 'c',
      emit: vi.fn(),
      scope: {
        tools: ['terminal', 'read_file', 'lcm_grep'],
        mcpServers: ['linear', 'github'],
        skills: ['triage', 'other']
      }
    })
    expect(getMcpToolsByNames).toHaveBeenLastCalledWith(['linear'])
    expect(getSkillsContentBySlugs).toHaveBeenLastCalledWith(['triage'], false)
    expect(getEmployeeReports).not.toHaveBeenCalled()
    expect(getAgentMemories).not.toHaveBeenCalled()
    expect(
      agentLoopMock.mock.calls
        .at(-1)?.[1]
        .tools.map((tool: { name: string }) => tool.name)
    ).toEqual(['read_file', 'list_mcp_tools', 'call_mcp_tool', 'ask_pm'])
  })

  it('does not inherit resources when an Actovia delegation has empty grants', async () => {
    getMcpTools.mockClear()
    getActiveSkillsContent.mockClear()
    bindCallingTools.mockReturnValueOnce([{ name: 'terminal' }])
    agentLoopMock.mockReturnValueOnce(fakeStream([]))
    await runEmployeeLoop({
      agent: { id: 'a', name: 'Avery' } as never,
      instructions: 'Summarize the task briefing',
      executionId: 'e',
      conversationId: 'c',
      emit: vi.fn(),
      scope: { tools: [], mcpServers: [], skills: [] }
    })
    expect(
      agentLoopMock.mock.calls
        .at(-1)?.[1]
        .tools.map((tool: { name: string }) => tool.name)
    ).toEqual(['ask_pm'])
    expect(getMcpTools).not.toHaveBeenCalled()
    expect(getActiveSkillsContent).not.toHaveBeenCalled()
  })

  it('logs a failed tool against the employee task execution', async () => {
    agentLoopMock.mockImplementationOnce((_messages, _context, config) => ({
      async *[Symbol.asyncIterator]() {
        await config.afterToolCall({
          toolCall: { name: 'weather', id: 'tool-1' },
          isError: true,
          result: { content: [], details: null }
        })
        yield* fakeStream([])
      }
    }))
    await runEmployeeLoop({
      agent: { id: 'a', name: 'Nora' } as never,
      instructions: 'Check weather',
      executionId: 'execution-1',
      conversationId: 'conversation-1',
      emit: vi.fn()
    })
    expect(warn).toHaveBeenCalledWith('tools', 'Tool execution failed', {
      runKind: 'philharmonic-employee',
      conversationId: 'conversation-1',
      executionId: 'execution-1',
      toolName: 'weather',
      toolCallId: 'tool-1'
    })
  })

  it('offers ask_pm even with a tool allowlist and stops the turn with a blocked report', async () => {
    const onBlocked = vi.fn()
    const safeTool = { name: 'read_file' }
    bindCallingTools.mockReturnValueOnce([safeTool, { name: 'terminal' }])
    let gate!: (context: never) => Promise<{ block?: boolean } | undefined>
    let finish!: () => Promise<{ action: string } | undefined>
    agentLoopMock.mockImplementationOnce((_messages, context, config) => {
      gate = config.beforeToolCall
      finish = config.finishTurn
      return {
        async *[Symbol.asyncIterator]() {
          const ask = context.tools.find(
            (tool: { name: string }) => tool.name === 'ask_pm'
          )
          expect(
            context.tools.map((tool: { name: string }) => tool.name)
          ).toEqual(['read_file', 'ask_pm'])
          expect(ask.executionMode).toBe('sequential')
          const result = await ask.execute('question', {
            question: 'Which environment should I use?'
          })
          expect(result.terminate).toBe(true)
          yield { type: 'tool_execution_end', toolName: 'ask_pm', result }
        }
      }
    })
    const output = await runEmployeeLoop({
      agent: { id: 'a', name: 'Avery', toolAllowList: ['read_file'] } as never,
      instructions: 'Deploy',
      executionId: 'blocked-exec',
      conversationId: 'c1',
      emit: vi.fn(),
      onBlocked
    })
    expect(output).toContain('[Blocked — question for PM]')
    expect(output).toContain('Which environment should I use?')
    expect(onBlocked).toHaveBeenCalledWith('Which environment should I use?')
    expect(finish()).toEqual({ action: 'end' })
    await expect(gate({} as never)).resolves.toMatchObject({
      block: true,
      terminate: true
    })
  })
  const promptsFor = async (tools: string[]) => {
    bindCallingTools.mockReturnValueOnce(tools.map((name) => ({ name })))
    agentLoopMock.mockReturnValue(fakeStream([]))
    await runEmployeeLoop({
      agent: {
        id: 'a',
        name: 'Nora',
        skillSlugs: [],
        mcpServerNames: [],
        toolAllowList: []
      } as never,
      instructions: 'research it',
      executionId: 'e1',
      conversationId: 'c1',
      emit: vi.fn()
    })
    const [request, context] = agentLoopMock.mock.calls.at(-1) as [
      Array<{ content: Array<{ text: string }> }>,
      { messages: Array<{ content: string }> }
    ]
    return {
      system: context.messages[0].content,
      task: request[0].content[0].text
    }
  }

  it('sends the shared writing defaults in the employee system message', async () => {
    const { RESPONSE_FORMAT_PROMPT } =
      await import('@main/lib/ai/response-format-prompt')
    expect((await promptsFor([])).system).toContain(RESPONSE_FORMAT_PROMPT)
  })

  it('an employee who searches cites by link, never by number — its readers never see the results', async () => {
    const { WEB_CITATIONS } =
      await import('@main/lib/ai/philharmonic/employee-loop')
    expect((await promptsFor(['web_search'])).system).toContain(WEB_CITATIONS)
    expect((await promptsFor(['web_fetch'])).system).toContain(WEB_CITATIONS)
    expect((await promptsFor(['read_file'])).system).not.toContain(
      WEB_CITATIONS
    )
  })

  it('is shown its own earlier reports in this group, oldest first — not only what the PM pastes back', async () => {
    getEmployeeReports.mockResolvedValueOnce([
      { content: 'second report', createdAt: new Date('2026-10-22T02:00:00Z') },
      { content: 'first report', createdAt: new Date('2026-10-22T01:00:00Z') }
    ])
    const { system, task } = await promptsFor([])
    expect(getEmployeeReports).toHaveBeenLastCalledWith('c1', 'a', 3)
    expect(task).toContain('Your earlier reports in this group')
    expect(task.indexOf('first report')).toBeLessThan(
      task.indexOf('second report')
    )
    const next = await promptsFor([])
    expect(next.task).not.toContain('earlier reports')
    expect(next.system).toBe(system)
  })

  it('combines the current Group notes with only PM-reviewed employee lessons', async () => {
    getAgentMemories.mockResolvedValueOnce([
      {
        conversationId: null,
        value: {
          lessons: [
            {
              title: 'Validate inputs',
              lesson: 'Check the source data before deriving totals.'
            }
          ]
        }
      },
      {
        conversationId: 'other-group',
        value: { lesson: 'Do not leak this Group-specific note.' }
      },
      {
        conversationId: 'c1',
        value: { outcome: 'Current Group research note.' }
      }
    ])

    const { system, task } = await promptsFor([])

    expect(task).toContain(
      'Reviewed employee experience (reusable across Groups)'
    )
    expect(task).toContain('Validate inputs: Check the source data')
    expect(task).toContain('Earlier work in this Group')
    expect(task).toContain('Current Group research note')
    expect(task).not.toContain('Do not leak this Group-specific note')
    expect(system).toBe((await promptsFor([])).system)
  })

  it('cuts a long earlier report and says how much', async () => {
    const { earlierReportsBlock, EARLIER_REPORTS } =
      await import('@main/lib/ai/philharmonic/employee-loop')
    const block = earlierReportsBlock([
      {
        content: 'x'.repeat(EARLIER_REPORTS.chars + 10),
        createdAt: new Date(0)
      }
    ])
    expect(block).toContain('[… cut, 10 more characters]')
    expect(block).not.toContain('x'.repeat(EARLIER_REPORTS.chars + 1))
  })

  it('leads the transcript with a system message the model is actually sent — the prompt and the tool declarations (pi 1.0)', async () => {
    agentLoopMock.mockReturnValue(fakeStream([]))
    await runEmployeeLoop({
      agent: {
        id: 'a',
        name: 'Avery',
        skillSlugs: [],
        mcpServerNames: [],
        toolAllowList: []
      } as never,
      instructions: 'do it',
      executionId: 'e1',
      conversationId: 'c1',
      emit: vi.fn()
    })
    const [, context, config] = agentLoopMock.mock.calls[0] as [
      unknown,
      { messages: Array<Record<string, unknown>>; tools: unknown[] },
      { convertToLlm: (m: unknown[]) => unknown[] }
    ]
    const lead = context.messages[0]
    expect(lead.role).toBe('system')
    expect(typeof lead.content).toBe('string')
    expect((lead.content as string).length).toBeGreaterThan(0)
    expect(lead.toolsAdded).toBe(context.tools)
    // The loop's own filter must let it through: pi 1.0 reads the prompt and
    // the tools from here, and 0.85's filter dropped system rows.
    const kept = config.convertToLlm([
      lead,
      { role: 'user', content: 'hi', timestamp: 1 }
    ])
    expect(kept).toHaveLength(2)
    expect((kept[0] as { role: string }).role).toBe('system')
  })

  it('lists its MCP servers in the prompt only while the toolbox is bound', async () => {
    const server = { mcpServerName: 'linear', tools: [{ name: 'x' }] }
    const agent = {
      id: 'a',
      name: 'Avery',
      skillSlugs: [],
      mcpServerNames: [],
      toolAllowList: []
    }
    const promptOf = async (allow: string[]) => {
      agentLoopMock.mockReset()
      agentLoopMock.mockReturnValue(fakeStream([]))
      getMcpTools.mockResolvedValueOnce([server])
      bindCallingTools.mockReturnValueOnce([
        { name: 'list_mcp_tools' },
        { name: 'call_mcp_tool' },
        { name: 'terminal' }
      ])
      await runEmployeeLoop({
        agent: { ...agent, toolAllowList: allow } as never,
        instructions: 'do it',
        executionId: 'e1',
        conversationId: 'c1',
        emit: vi.fn()
      }).catch(() => {})
      return agentLoopMock.mock.calls[0][1].messages[0].content as string
    }
    expect(await promptOf([])).toContain('- linear (1 tools)')
    expect(await promptOf(['terminal'])).not.toContain('<mcp_servers>')
  })

  it('uses the agent skills (not a department) and captures usage', async () => {
    agentLoopMock.mockReturnValue(
      fakeStream([
        {
          type: 'message_end',
          message: {
            role: 'assistant',
            content: [{ type: 'text', text: 'done' }],
            usage: { input: 100, output: 50 }
          }
        }
      ])
    )
    const emit = vi.fn()
    const out = await runEmployeeLoop({
      agent: {
        id: 'a',
        name: 'Avery',
        skillSlugs: ['x'],
        mcpServerNames: [],
        toolAllowList: []
      } as never,
      instructions: 'do it',
      executionId: 'e1',
      conversationId: 'c1',
      emit
    })
    expect(out).toBe('done')
    // usage written to execution
    expect(updateTaskExecution).toHaveBeenCalledWith(
      'e1',
      expect.objectContaining({
        tokenUsage: expect.objectContaining({
          inputTokens: 100,
          outputTokens: 50
        })
      })
    )
    // streamed a message_end conversation event
    expect(emit).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'message_end', conversationId: 'c1' })
    )
  })

  it('adds up every step — its tokens, the cached input included', async () => {
    const step = (usage: Record<string, number>) => ({
      type: 'message_end',
      message: {
        role: 'assistant',
        content: [{ type: 'text', text: 'step' }],
        usage
      }
    })
    agentLoopMock.mockReturnValue(
      fakeStream([
        step({ input: 1_000_000, output: 0, cacheRead: 0, cacheWrite: 0 }),
        step({
          input: 0,
          output: 1_000_000,
          cacheRead: 2_000_000,
          cacheWrite: 0
        })
      ])
    )
    updateTaskExecution.mockClear()
    await runEmployeeLoop({
      agent: {
        id: 'a',
        name: 'Nora',
        skillSlugs: [],
        mcpServerNames: [],
        toolAllowList: []
      } as never,
      instructions: 'research it',
      executionId: 'e2',
      conversationId: 'c1',
      emit: vi.fn()
    })
    expect(updateTaskExecution).toHaveBeenCalledWith(
      'e2',
      expect.objectContaining({
        tokenUsage: {
          inputTokens: 3_000_000,
          outputTokens: 1_000_000
        }
      })
    )
  })

  it('throws on stopReason error (no silent empty message)', async () => {
    agentLoopMock.mockReturnValue(
      fakeStream([
        {
          type: 'message_end',
          message: {
            role: 'assistant',
            content: [],
            stopReason: 'error',
            errorMessage: 'boom'
          }
        }
      ])
    )
    await expect(
      runEmployeeLoop({
        agent: {
          id: 'a',
          name: 'A',
          skillSlugs: [],
          mcpServerNames: [],
          toolAllowList: []
        } as never,
        instructions: 'x',
        executionId: 'e',
        conversationId: 'c',
        emit: vi.fn()
      })
    ).rejects.toThrow('boom')
  })
})

describe('runEmployeeLoop — secrets outside Actovia', () => {
  it('refuses a sensitive call outright (no one can approve in a Group run)', async () => {
    agentLoopMock.mockReset()
    agentLoopMock.mockReturnValue(fakeStream([]))
    await runEmployeeLoop({
      agent: {
        id: 'a',
        name: 'A',
        skillSlugs: [],
        mcpServerNames: [],
        toolAllowList: []
      } as never,
      instructions: 'x',
      executionId: 'e',
      conversationId: 'c1',
      emit: vi.fn()
    }).catch(() => {})
    const config = agentLoopMock.mock.calls[0][2] as {
      beforeToolCall: (ctx: unknown) => Promise<unknown>
    }
    const call = (name: string, args: unknown) =>
      config.beforeToolCall({ toolCall: { id: 't', name }, args })

    await expect(call('read_file', { path: '~/.ssh/id_rsa' })).resolves.toEqual(
      {
        block: true,
        reason: 'Access to ~/.ssh/id_rsa is not available in a Group run.'
      }
    )
    await expect(
      call('terminal', { command: 'cat ~/.aws/credentials' })
    ).resolves.toMatchObject({
      block: true,
      reason: expect.stringContaining('is not available in a Group run')
    })
    // Actovia's home (a scratch ACTOVIA_HOME in tests).
    const { getActoviaHome } = await import('@main/lib/paths')
    await expect(
      call('read_file', { path: `${getActoviaHome()}/lock.dat` })
    ).resolves.toMatchObject({ reason: expect.stringContaining('is refused') })
    await expect(call('read_file', { path: '/tmp/notes.md' })).resolves.toBe(
      undefined
    )
  })
})
