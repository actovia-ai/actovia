import type { AiProviders } from '@actovia/shared/types/ai'
// src/main/lib/ai/philharmonic/pm-tools.ts
import type { AgentTool } from '@earendil-works/pi-agent-core'
import { StringEnum } from '@earendil-works/pi-ai'
import { Type } from 'typebox'

import type { DelegationScope } from './delegation-scope'
import type { RecruitmentModelOption } from './recruit'

interface EmployeeRosterEntry {
  id: string
  name: string
  description: string | null
  runtime?: string
  provider?: string | null
  model?: string | null
  team?: string | null
  tools?: string[] | null
  mcpServers?: string[] | null
  skills?: string[] | null
}

export function createInspectWorkforceTool(
  roster: EmployeeRosterEntry[],
  loadResources: () => Promise<{
    tools: string[]
    mcpServers: Array<{ name: string; description?: string }>
    skills: Array<{ slug: string; displayName: string; isActive: boolean }>
    models: RecruitmentModelOption[]
  }>
): AgentTool {
  return {
    name: 'inspectWorkforce',
    label: 'Inspect Workforce',
    description:
      'Discover active employees and their runtime, role and configured access, plus available tools, MCP servers, skills and recruitment models. Use their exact IDs and names when delegating or recruiting. An empty employee list of tools, servers or skills inherits the app defaults; each Actovia task still needs its own scope.',
    parameters: Type.Object({}),
    execute: async () => {
      const resources = await loadResources()
      const result = {
        employees: roster,
        tools: resources.tools,
        mcpServers: resources.mcpServers,
        skills: resources.skills,
        models: resources.models.map((option) => ({
          id: option.value,
          name: option.displayName,
          reasoning: option.snapshot.reasoningLevels.filter(
            (level) => level !== 'off'
          ),
          contextWindow: option.snapshot.contextWindow,
          isDefault: option.isDefault
        }))
      }
      return {
        content: [{ type: 'text' as const, text: JSON.stringify(result) }],
        details: {}
      }
    }
  }
}

/**
 * `roster` is read again on every call: an employee recruited later in the
 * turn is pushed onto it. An id outside it is refused — the PM model's word
 * alone never starts an employee (a CLI one runs on the owner's machine).
 */
export function createDelegateTaskTool(
  roster: EmployeeRosterEntry[],
  onDelegate: (p: {
    employeeId: string
    instructions: string
    stepId?: string
    mode?: 'await' | 'background'
    scope?: DelegationScope
  }) => Promise<string | { error: string }>
): AgentTool {
  return {
    name: 'delegateTask',
    label: 'Delegate Task',
    description:
      'Assign a task to an employee from inspectWorkforce. Provide stepId for a plan step. For an Actovia employee, grant only the capabilities required by this task. A missing or empty scope grants no tools, servers or skills. Coding-agent employees use their CLI permissions.',
    parameters: Type.Object({
      employeeId: Type.String({ description: 'id of the employee to assign' }),
      instructions: Type.String({
        description: 'clear, complete instructions'
      }),
      stepId: Type.String({
        description:
          'optional id of the plan step this delegation fulfills; review the report before marking the step done',
        default: ''
      }),
      mode: Type.String({
        description:
          '"await" waits here; "background" wakes the PM with the employee report when finished',
        default: 'await'
      }),
      scope: Type.Optional(
        Type.Object({
          tools: Type.Array(Type.String(), {
            description: 'Built-in tool names needed for this task'
          }),
          mcpServers: Type.Array(Type.String(), {
            description: 'MCP server names needed for this task'
          }),
          skills: Type.Array(Type.String(), {
            description: 'Installed skill slugs needed for this task'
          })
        })
      )
    }),
    execute: async (
      _id: string,
      p: {
        employeeId: string
        instructions: string
        stepId?: string
        mode?: string
        scope?: DelegationScope
      }
    ) => {
      const employee = roster.find((a) => a.id === p.employeeId)
      if (!employee) {
        const error = `Unknown employee id ${p.employeeId}. Choose an active employee from inspectWorkforce.`
        return {
          content: [{ type: 'text' as const, text: error }],
          details: { employeeId: p.employeeId, stepId: p.stepId, error },
          isError: true
        }
      }
      const isActovia = !employee.runtime || employee.runtime === 'actovia'
      if (
        !isActovia &&
        p.scope &&
        Object.values(p.scope).some((values) => values.length > 0)
      ) {
        return {
          content: [
            {
              type: 'text' as const,
              text: 'This employee uses CLI permissions. Omit the scope or choose an Actovia employee for task-scoped access.'
            }
          ],
          details: { employeeId: p.employeeId, stepId: p.stepId },
          isError: true
        }
      }
      const result = await onDelegate({
        employeeId: p.employeeId,
        instructions: p.instructions,
        stepId: p.stepId && p.stepId.length > 0 ? p.stepId : undefined,
        mode: p.mode === 'background' ? 'background' : 'await',
        scope: isActovia
          ? (p.scope ?? { tools: [], mcpServers: [], skills: [] })
          : undefined
      })
      if (typeof result !== 'string') {
        return {
          content: [{ type: 'text' as const, text: result.error }],
          details: {
            employeeId: p.employeeId,
            stepId: p.stepId,
            error: result.error
          },
          isError: true
        }
      }
      return {
        content: [{ type: 'text' as const, text: result }],
        details: { employeeId: p.employeeId, stepId: p.stepId, result }
      }
    }
  } as AgentTool
}

export function createRecruitEmployeeTool(
  modelOptions: RecruitmentModelOption[],
  onRecruit: (p: {
    role: string
    skills: string[]
    name?: string
    provider?: AiProviders
    model?: string
  }) => Promise<{
    id: string
    name: string
    provider?: string | null
    model?: string | null
  }>
): AgentTool {
  return {
    name: 'recruitEmployee',
    label: 'Recruit Employee',
    description:
      'Create an Actovia employee when the roster lacks a suitable one. The employee joins the group immediately. Choose a configured model from inspectWorkforce, or use the app default if no models are listed.',
    parameters: Type.Object({
      role: Type.String({ description: 'what this employee specializes in' }),
      skills: Type.Array(Type.String(), {
        description: 'skill slugs',
        default: []
      }),
      name: Type.String({
        description: 'optional name; auto-assigned if omitted',
        default: ''
      }),
      model:
        modelOptions.length > 0
          ? StringEnum(
              modelOptions.map((option) => option.value) as [
                string,
                ...string[]
              ],
              { description: 'configured provider::model choice' }
            )
          : Type.String({
              description: 'configured provider::model choice',
              default: ''
            })
    }),
    execute: async (
      _id: string,
      p: { role: string; skills: string[]; name?: string; model?: string }
    ) => {
      const selectedModel = modelOptions.find(
        (option) => option.value === p.model
      )
      if (modelOptions.length > 0 && !selectedModel) {
        throw new Error('Choose an employee model from the configured list.')
      }
      const emp = await onRecruit({
        role: p.role,
        skills: p.skills ?? [],
        name: p.name || undefined,
        provider: selectedModel?.provider,
        model: selectedModel?.model
      })
      return {
        content: [
          {
            type: 'text' as const,
            text: `Recruited ${emp.name} (id: ${emp.id})${emp.provider && emp.model ? ` with ${emp.provider} · ${emp.model}` : ' on the app default model'}.`
          }
        ],
        details: {
          ...emp,
          provider: emp.provider ?? null,
          model: emp.model ?? null
        }
      }
    }
  } as AgentTool
}

/** Park a step until the quota that blocks its employee resets (spec 2026-10-16 §5). */
export function createWaitForQuotaTool(
  onWait: (p: {
    stepId: string
    employeeId: string
    reason: string
  }) => Promise<string>
): AgentTool {
  return {
    name: 'waitForQuota',
    label: 'Wait for Quota',
    description:
      'The step needs an employee whose quota is used up and no other employee can do it well: leave the step pending and get woken when the quota resets. Then end your turn with one line saying what you are waiting for. Do not use it while the employee can still run, or when another employee could do the step.',
    parameters: Type.Object({
      stepId: Type.String({ description: 'the plan step that waits' }),
      employeeId: Type.String({
        description: 'the employee the step waits for'
      }),
      reason: Type.String({
        description:
          'one line for the owner: what waits for what, and why not someone else'
      })
    }),
    execute: async (
      _id: string,
      p: { stepId: string; employeeId: string; reason: string }
    ) => {
      const result = await onWait(p)
      return {
        content: [{ type: 'text' as const, text: result }],
        details: { ...p, result }
      }
    }
  } as AgentTool
}

export function createWatchForTool(
  onWatch: (p: {
    stepId: string
    path: string
    intervalSec: number
    deadline: string
    reason: string
  }) => Promise<string>
): AgentTool {
  return {
    name: 'watchFor',
    label: 'Watch for Completion',
    description:
      'Wait for a completion marker file written inside this Group workspace. The path must be relative; check at least every 60 seconds and set a deadline.',
    parameters: Type.Object({
      stepId: Type.String({ description: 'plan step to park' }),
      path: Type.String({ description: 'relative completion-marker path' }),
      intervalSec: Type.Number({
        description: 'seconds between checks (minimum 60)',
        default: 60
      }),
      deadline: Type.String({
        description: 'ISO-8601 deadline, at most 24 hours away'
      }),
      reason: Type.String({
        description: 'what is running and what the marker means'
      })
    }),
    execute: async (
      _id: string,
      p: {
        stepId: string
        path: string
        intervalSec: number
        deadline: string
        reason: string
      }
    ) => ({
      content: [{ type: 'text' as const, text: await onWatch(p) }],
      details: p
    })
  } as AgentTool
}

/** Two minutes after the reset (a past one counts as now); an unknown reset is checked again in an hour. */
export const quotaWaitRunAt = (resetsAt: number | null, now: number) =>
  new Date(
    resetsAt === null ? now + 60 * 60_000 : Math.max(resetsAt, now) + 2 * 60_000
  )
