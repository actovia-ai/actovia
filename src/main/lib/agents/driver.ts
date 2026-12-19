import type {
  AgentAnswer,
  AgentFileChange,
  AgentPrompt,
  CliQuota,
  PermissionMode
} from '@actovia/shared/types/agents'

/**
 * A model name safe to hand a CLI: a word of model-id characters that cannot
 * be read as a flag. The route refuses anything else for a CLI employee, and
 * `claude`'s argv drops it, should one reach it anyway.
 */
export const isCliModel = (model: string) =>
  /^[\w.:[\]-]+$/u.test(model) && !model.startsWith('-')

export type AgentEvent =
  /** Claude's complete live set, excluding ambient watchers. */
  | { type: 'background_tasks'; taskIds: string[] }
  | { type: 'init'; cliSessionId: string; model: string | null }
  | { type: 'text_delta'; delta: string }
  | { type: 'text'; text: string }
  | {
      type: 'step_start'
      id: string
      tool: string
      summary: string
      changes?: AgentFileChange[]
    }
  | {
      type: 'step_end'
      id: string
      isError: boolean
      changes?: AgentFileChange[]
      exitCode?: number
    }
  | { type: 'blocked'; prompt: AgentPrompt }
  | { type: 'answered'; requestId: string }
  | { type: 'notice'; text: string }
  /** What the CLI said of the owner's quota; `merge`: a sparse update. */
  | { type: 'quota'; quota: CliQuota; merge?: boolean }
  | {
      type: 'turn_end'
      ok: boolean
      interrupted: boolean
      text: string
      /** The turn's tokens, cache reads and writes in the input; absent when the CLI does not say. */
      usage?: { inputTokens: number; outputTokens: number } | null
      denials: number
    }
  | { type: 'exit'; code: number | null; stderrTail: string; expected: boolean }

export interface StartInput {
  binPath: string
  cwd: string
  env: Record<string, string>
  model?: string | null
  permissionMode: PermissionMode
  resume?: string | null
  logPath: string
}

export interface AgentRun {
  /** Work outside the current turn; does not make the CLI unavailable for another prompt. */
  readonly backgroundTasks?: number
  readonly cliSessionId: string | null
  readonly alive: boolean
  /** True between a `send` and its `turn_end` (and during an unprompted turn). */
  readonly busy: boolean
  on(listener: (e: AgentEvent) => void): () => void
  send(text: string): boolean
  /** False when that request is not pending (answered elsewhere, or the turn moved on). */
  respond(requestId: string, answer: AgentAnswer): boolean
  interrupt(): boolean
  stop(): Promise<void>
}
