import type { AgentTool } from '@earendil-works/pi-agent-core'
import { Type } from 'typebox'

/** Yield a blocked employee back to its waiting PM, without starting a nested PM round. */
export function createAskPmTool(
  onQuestion: (question: string) => void
): AgentTool {
  return {
    name: 'ask_pm',
    label: 'Ask PM',
    description:
      'Return a blocker to the PM only after checking available sources and completing independent work. Include what you tried, current progress, and the specific decision, permission, or missing information needed. This ends the employee turn.',
    parameters: Type.Object({
      question: Type.String({
        minLength: 1,
        description:
          'The decision or information needed from the PM, with relevant context.'
      })
    }),
    executionMode: 'sequential',
    execute: async (_id: string, { question }: { question: string }) => {
      const text = question.trim()
      if (!text) throw new Error('A question for the PM is required.')
      onQuestion(text)
      return {
        content: [
          {
            type: 'text',
            text: 'Task paused. The question is being returned to the PM.'
          }
        ],
        details: { blockedQuestion: text },
        terminate: true
      }
    }
  } as AgentTool
}

/**
 * Creates the `delegateTask` tool that allows an agent to delegate work to another agent.
 * The actual execution is injected via the `onDelegate` callback.
 */
export function createDelegateTaskTool(
  availableAgents: Array<{
    id: string
    name: string
    description: string | null
  }>,
  onDelegate: (params: {
    targetAgentId: string
    taskDescription: string
  }) => Promise<string>
): AgentTool {
  const agentList = availableAgents
    .map(
      (a) => `- ${a.name} (id: ${a.id}): ${a.description ?? 'No description'}`
    )
    .join('\n')

  const schema = Type.Object({
    targetAgentId: Type.String({
      description: 'The ID of the agent to delegate to'
    }),
    taskDescription: Type.String({
      description: 'Clear description of what the target agent should do'
    })
  })

  return {
    name: 'delegateTask',
    label: 'Delegate Task',
    description: `Delegate a sub-task to another agent. Use this when the task requires expertise from a different agent. Available agents:\n${agentList}`,
    parameters: schema,
    execute: async (
      _toolCallId: string,
      params: { targetAgentId: string; taskDescription: string }
    ) => {
      const result = await onDelegate(params)
      return {
        content: [{ type: 'text' as const, text: result }],
        details: { delegatedTo: params.targetAgentId, result }
      }
    }
  } as AgentTool
}

/**
 * Creates the `escalateToUser` tool that allows an agent to pause and ask the user for input.
 */
export function createEscalateToUserTool(
  onEscalate: (params: {
    question: string
    options: string[]
  }) => Promise<string>
): AgentTool {
  const asked = new Set<string>()
  const schema = Type.Object({
    reason: Type.Union(
      [
        Type.Literal('owner_decision'),
        Type.Literal('permission'),
        Type.Literal('missing_access_or_information')
      ],
      { description: 'Why the owner must intervene.' }
    ),
    evidence: Type.String({
      minLength: 1,
      description:
        'What you verified and why a safe assumption or another available path cannot unblock the work.'
    }),
    question: Type.String({
      minLength: 1,
      description: 'The smallest standalone question that unblocks the work.'
    }),
    options: Type.Array(Type.String(), {
      description:
        'Optional predefined answer options for the user to choose from',
      default: []
    })
  })

  return {
    name: 'escalateToUser',
    label: 'Escalate to User',
    description:
      'Pause for a material owner decision, permission, or unavailable access or information. Check available sources and complete independent work first. Use safe defaults for routine choices. Permission requests must precede the action they authorize.',
    parameters: schema,
    executionMode: 'sequential',
    execute: async (
      _toolCallId: string,
      {
        evidence,
        question,
        options
      }: { evidence: string; question: string; options?: string[] }
    ) => {
      const text = question?.trim()
      if (!evidence?.trim() || !text)
        throw new Error(
          'Provide the verified blocker and the question that resolves it.'
        )
      const key = text.normalize('NFKC').toLowerCase().replace(/\s+/gu, ' ')
      if (asked.has(key))
        throw new Error(
          'This question was already asked this round. If the decision has changed, specify what changed.'
        )
      const response = await onEscalate({
        question: text,
        options: options ?? []
      })
      asked.add(key)
      return {
        content: [
          { type: 'text' as const, text: `User responded: ${response}` }
        ],
        details: { question: text, response }
      }
    }
  } as AgentTool
}
