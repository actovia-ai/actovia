import { resolvePhilharmonicSettings } from '@actovia/shared/constants/philharmonic-settings'
// src/main/lib/ai/philharmonic/employee-loop.ts
import { TOOL_NAMES } from '@actovia/shared/constants/tool-names'
import type { PhilharmonicSseEvent } from '@actovia/shared/types/philharmonic'
import type { AgentMessage, AgentTool } from '@earendil-works/pi-agent-core'
import { agentLoop } from '@earendil-works/pi-agent-core'
import type { Message } from '@earendil-works/pi-ai'
import { v4 as uuidV4 } from 'uuid'

import { getEmployeeReports } from '../../db/conversation-queries'
import {
  createTaskExecutionEvent,
  getAgentMemories,
  updateTaskExecution
} from '../../db/philharmonic-queries'
import { getSettings } from '../../db/queries'
import type { Agent, Team } from '../../db/schema'
import { getTeamById } from '../../db/team-queries'
import { closeAutomationTools } from '../calling-tools/automation-lifecycle'
import { mcpDirectory } from '../calling-tools/mcp-toolbox'
import { streamFn } from '../kernel/models'
import { getMcpTools, getMcpToolsByNames } from '../mcp'
import { RESPONSE_FORMAT_PROMPT } from '../response-format-prompt'
import {
  getActiveSkillsContent,
  getSkillsContentBySlugs
} from '../skills/skills-manager'
import { bindCallingTools } from '../utils/chat-message-util'
import { resolveEmployeeModel } from '../utils/employee-model'
import { logToolFailure } from '../utils/log-tool-failure'
import { createAskPmTool } from './agent-tools'
import {
  isDelegatableTool,
  isEmployeeMcpTool,
  type DelegationScope
} from './delegation-scope'
import { modelRouter } from './model-router'
import { progressGuard } from './progress-guard'
import { groupBeforeToolCall } from './sensitive-guard'
import { groupWorkspace } from './workspace'

export type SseEmitter = (event: PhilharmonicSseEvent) => void

function reviewedLessons(value: unknown): string[] {
  if (typeof value !== 'object' || value === null) return []
  const lessons = (value as Record<string, unknown>).lessons
  if (!Array.isArray(lessons)) return []
  return lessons.flatMap((item) => {
    if (typeof item !== 'object' || item === null) return []
    const lesson = item as Record<string, unknown>
    return typeof lesson.title === 'string' && typeof lesson.lesson === 'string'
      ? [`${lesson.title}: ${lesson.lesson}`]
      : []
  })
}

export interface RunEmployeeLoopArgs {
  onBlocked?: (question: string) => void
  agent: Agent
  instructions: string
  executionId: string
  conversationId: string
  emit: SseEmitter
  scope?: DelegationScope
  /** Additional tools besides the employee loadout and its built-in ask_pm. */
  extraTools?: AgentTool[]
  signal?: AbortSignal
  /** The id its live bubble streams under — the saved row takes the same one,
   * so the transcript shows it once. A fresh one when not given. */
  messageId?: string
}

function permitted(requested: string[], allowed: string[]) {
  const allow = new Set(allowed)
  return [...new Set(requested)].filter(
    (key) => allow.size === 0 || allow.has(key)
  )
}

/**
 * Who reads an employee's report — the PM, then the owner — never sees its
 * search results, so a numbered marker ("【8】") points nowhere: it cites by
 * link, which the group's transcript renders and opens.
 */
export const WEB_CITATIONS = `

Citing the web: whoever reads your report cannot see your search results, so never cite by number (no 【3】, [3] or 【3-source】). Put the source after the sentence it supports as a Markdown link with the site or page title as its text — ([The Verge](https://www.theverge.com/...)) — using the URL a web_search result or web_fetch gave you, never one you made up.`

/** How many of an employee's own earlier reports it is shown, and how much of each. */
export const EARLIER_REPORTS = { count: 3, chars: 6000 }

/**
 * An employee's own earlier reports in this group, oldest first. Each run of
 * the loop starts fresh, so without them a second task found the employee
 * unaware of its own work, and the PM pasted the report back in.
 */
export function earlierReportsBlock(
  reports: Array<{ content: string; createdAt: Date }>
): string {
  if (reports.length === 0) return ''
  const items = [...reports]
    .reverse()
    .map((r) => {
      const text =
        r.content.length > EARLIER_REPORTS.chars
          ? `${r.content.slice(0, EARLIER_REPORTS.chars)}\n[… cut, ${r.content.length - EARLIER_REPORTS.chars} more characters]`
          : r.content
      return `<report at="${r.createdAt.toISOString()}">\n${text}\n</report>`
    })
    .join('\n')
  return `\n\nYour earlier reports in this group (oldest first). Build on them instead of redoing the work; where the PM's new instructions differ, follow the instructions.\n${items}`
}

/** The MCP servers this employee can reach, as the chat's prompt lists them. */
function mcpServersBlock(directory: string): string {
  return `\n\n<mcp_servers>\nThese MCP servers are connected. Use list_mcp_tools to find tools and pass the exact server and tool name to the same function for its arguments, then call_mcp_tool to run one — look first, then call; never guess a tool name.\n${directory}\n</mcp_servers>`
}

function buildEmployeeSystemPrompt(agent: Agent, team: Team | null): string {
  const parts = [`You are "${agent.name}", a virtual employee on a team.`]
  if (team) parts.push(`Team: ${team.name}`)
  if (agent.description) parts.push(`Role: ${agent.description}`)
  // Team's systemPrompt applies to every member; the agent's own prompt layers on top.
  if (team?.systemPrompt) parts.push(team.systemPrompt)
  if (agent.systemPrompt) parts.push(agent.systemPrompt)
  parts.push(
    '\nYou were given a task by the team PM. Use your tools to complete it.',
    'Execute, inspect and verify the work yourself. Never hand the owner a list of commands or clicks you can perform. When finished, report verified outcomes, deliverable paths and any remaining blocker.',
    'Resolve ordinary uncertainty yourself. Inspect the workspace and available sources, use existing conventions, and make reasonable, reversible choices within your assignment. When progress stalls, try a different approach and finish any independent work you can.',
    'Stop a blocked approach when further attempts produce no new evidence. Respect access refusals and report your verified partial result and what made the remaining work impossible.',
    'Use ask_pm only when a material decision, required permission, or unavailable information prevents further work. Include what you checked, what you completed, and the smallest input you need. Respect the task scope and permission boundaries.',
    RESPONSE_FORMAT_PROMPT
  )
  return parts.join('\n\n')
}

/**
 * Run a single employee's agent loop. Tools/skills/MCP come from the AGENT
 * (no department). Streams bubbles into the conversation, persists usage on the
 * execution row, and returns the final text output.
 */
export async function runEmployeeLoop(
  args: RunEmployeeLoopArgs
): Promise<string> {
  const {
    agent,
    instructions,
    executionId,
    conversationId,
    emit,
    signal,
    scope
  } = args
  const setting = await getSettings()
  const { model, apiKey } = resolveEmployeeModel(agent, setting)

  const configuredServers = agent.mcpServerNames ?? []
  const mcpNames = scope
    ? permitted(scope.mcpServers, configuredServers)
    : configuredServers
  const mcpTools =
    mcpNames.length > 0
      ? await getMcpToolsByNames(mcpNames)
      : scope
        ? []
        : await getMcpTools()
  const workspace = await groupWorkspace(conversationId)
  const allTools = bindCallingTools({
    advancedTools: [],
    setting,
    mcpTools,
    groupId: conversationId,
    workspaceDir: workspace.dir
  })

  const allowList = new Set(agent.toolAllowList ?? [])
  const requestedTools = scope && new Set(scope.tools)
  let tools = allTools.filter(({ name }) => {
    if (allowList.size > 0 && !allowList.has(name)) return false
    if (!requestedTools) return true
    if (isEmployeeMcpTool(name)) return mcpTools.length > 0
    return isDelegatableTool(name) && requestedTools.has(name)
  })
  if (!scope && args.extraTools?.length) tools = [...tools, ...args.extraTools]
  let blockedQuestion: string | undefined
  tools = [
    ...tools,
    createAskPmTool((question) => {
      blockedQuestion ??= question
    })
  ]
  const guard = groupBeforeToolCall(conversationId, workspace.dir)
  const router = modelRouter(setting, { model, apiKey })
  if (!scope) tools.push(...router.tools)
  const controls = resolvePhilharmonicSettings(setting.agents)
  const progress = progressGuard(controls.failureLimit)

  const configuredSkills = agent.skillSlugs ?? []
  const skillSlugs = scope
    ? permitted(scope.skills, configuredSkills)
    : configuredSkills
  const skillsContent =
    skillSlugs.length > 0
      ? await getSkillsContentBySlugs(
          skillSlugs,
          !!scope && !configuredSkills.length
        )
      : scope
        ? ''
        : await getActiveSkillsContent()
  const memories = scope ? [] : await getAgentMemories(agent.id, conversationId)
  const employeeLessons = memories
    .filter((memory) => memory.conversationId === null)
    .flatMap((memory) => reviewedLessons(memory.value))
    .slice(0, 8)
  const groupNotes = memories
    .filter((memory) => memory.conversationId === conversationId)
    .slice(0, 5)
  const memoryBlock = [
    employeeLessons.length > 0
      ? `\n\nReviewed employee experience (reusable across Groups):\n${employeeLessons.map((lesson) => `- ${lesson}`).join('\n')}`
      : '',
    groupNotes.length > 0
      ? `\n\nEarlier work in this Group:\n${groupNotes.map((memory) => `- ${JSON.stringify(memory.value).slice(0, 700)}`).join('\n')}`
      : ''
  ].join('')
  const reportsBlock = scope
    ? ''
    : earlierReportsBlock(
        await getEmployeeReports(
          conversationId,
          agent.id,
          EARLIER_REPORTS.count
        )
      )
  const team = agent.teamId ? ((await getTeamById(agent.teamId)) ?? null) : null
  const searches = tools.some(
    (t) => t.name === TOOL_NAMES.webSearch || t.name === TOOL_NAMES.webFetch
  )
  const systemPrompt =
    buildEmployeeSystemPrompt(agent, team) +
    workspace.prompt +
    (searches ? WEB_CITATIONS : '') +
    skillsContent +
    (tools.some((t) => t.name === TOOL_NAMES.callMcpTool)
      ? mcpServersBlock(mcpDirectory(mcpTools))
      : '')

  const userMessage: Message = {
    role: 'user',
    content: [
      { type: 'text', text: instructions + memoryBlock + reportsBlock }
    ],
    timestamp: Date.now()
  }

  const messageId = args.messageId ?? uuidV4()
  emit({
    type: 'message_start',
    conversationId,
    messageId,
    role: 'employee',
    agentId: agent.id
  })

  let finalOutput = ''
  // Every step of the loop is a request of its own: its tokens are added up.
  // Input counts what the
  // model read, the cached part included (the dashboard's "total processed").
  let totalInput = 0
  let totalOutput = 0

  const stream = agentLoop(
    [userMessage as AgentMessage],
    // pi 1.0: the system prompt and the tool declarations lead the transcript
    // as a system message; `tools` stays the executable set.
    {
      messages: [
        {
          role: 'system',
          content: systemPrompt,
          toolsAdded: tools,
          timestamp: Date.now()
        }
      ],
      tools
    },
    {
      model,
      apiKey,
      getApiKey: () => router.current.apiKey,
      prepareRequest: ({ context }) => {
        router.observe(Math.ceil(JSON.stringify(context.messages).length / 3))
        return { model: router.current.model }
      },
      convertToLlm: (msgs: AgentMessage[]): Message[] =>
        // `system` too: since pi 1.0 the leading system message carries the
        // prompt and the tool declarations — dropping it would send the
        // model a bare conversation with no tools.
        msgs.filter(
          (m): m is Message =>
            (m as Message).role === 'system' ||
            (m as Message).role === 'user' ||
            (m as Message).role === 'assistant' ||
            (m as Message).role === 'toolResult'
        ),
      // Secrets outside Actovia: refused in a Group run (sensitive-guard.ts).
      beforeToolCall: async (context) =>
        blockedQuestion
          ? Promise.resolve({
              block: true,
              terminate: true,
              reason: 'Task paused while waiting for the PM.'
            })
          : (progress.before(context) ?? guard(context)),
      afterToolCall: async (context, toolSignal) => {
        logToolFailure(
          context,
          { runKind: 'philharmonic-employee', conversationId, executionId },
          toolSignal ?? signal
        )
      },
      finishTurn: (turn) =>
        blockedQuestion ? { action: 'end' as const } : progress.finish(turn),
      prepareNextTurn: ({ context }) => {
        if (progress.reason) finalOutput = ''
        return progress.nextTurn(context)
      }
    },
    signal,
    streamFn
  )

  try {
    for await (const event of stream) {
      if (event.type === 'message_update') {
        const msg = event.message as Message
        if (msg.role !== 'assistant') continue
        const text = msg.content
          .filter((c): c is { type: 'text'; text: string } => c.type === 'text')
          .map((c) => c.text)
          .join('')
        finalOutput = text
        emit({ type: 'message_delta', conversationId, messageId, delta: text })
      } else if (event.type === 'message_end') {
        const msg = event.message as Message & { role: 'assistant' }
        if (msg.role === 'assistant') {
          if (msg.stopReason === 'error') {
            throw new Error(
              msg.errorMessage || 'The model returned an error without details.'
            )
          }
          // Capture the authoritative final text from message_end content
          const endText = msg.content
            .filter(
              (c): c is { type: 'text'; text: string } => c.type === 'text'
            )
            .map((c) => c.text)
            .join('')
          if (endText) finalOutput = endText
          if (msg.usage) {
            totalInput +=
              (msg.usage.input ?? 0) +
              (msg.usage.cacheRead ?? 0) +
              (msg.usage.cacheWrite ?? 0)
            totalOutput += msg.usage.output ?? 0
          }
        }
      } else if (event.type === 'tool_execution_start') {
        emit({
          type: 'tool_card',
          toolCallId: event.toolCallId,
          args: event.args as Record<string, unknown>,
          conversationId,
          messageId,
          toolName: event.toolName,
          phase: 'start'
        })
        await createTaskExecutionEvent({
          executionId,
          eventType: 'tool_start',
          payload: { toolName: event.toolName }
        })
      } else if (event.type === 'tool_execution_end') {
        const result =
          event.result &&
          typeof event.result === 'object' &&
          'details' in event.result
            ? event.result.details
            : event.result
        emit({
          type: 'tool_card',
          toolCallId: event.toolCallId,
          conversationId,
          messageId,
          toolName: event.toolName,
          phase: 'end',
          result
        })
        await createTaskExecutionEvent({
          executionId,
          eventType: 'tool_end',
          payload: {
            toolName: event.toolName,
            result: typeof result === 'string' ? result : JSON.stringify(result)
          }
        })
      }
    }

    blockedQuestion ??= progress.reason || undefined
    await updateTaskExecution(executionId, {
      status: 'completed',
      completedAt: new Date(),
      tokenUsage: {
        inputTokens: totalInput,
        outputTokens: totalOutput
      }
    })

    if (blockedQuestion) {
      args.onBlocked?.(blockedQuestion)
      return `[Blocked — question for PM]\n${blockedQuestion}${finalOutput ? `\n\nProgress before pausing:\n${finalOutput}` : ''}`
    }
    return finalOutput
  } finally {
    await closeAutomationTools(tools)
    // Always close the live bubble — even on error — so the UI doesn't spin
    // forever. execution-engine.ts marks the execution `failed` separately.
    emit({ type: 'message_end', conversationId, messageId })
  }
}
