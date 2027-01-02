import {
  type AgentCard,
  type AgentFileChange,
  CLI_NAMES,
  isAgentEditTool
} from '@actovia/shared/types/agents'

import { maskLogText } from '../logger/secret-mask'
import type { AgentEvent } from './driver'

// Cards are sent in full as they update and are persisted in the Group transcript.
const PATCH_BUDGET = 32_768
const FILE_PATCH_LIMIT = 8_192

function previewChanges(
  card: AgentCard,
  stepId: string,
  changes: AgentFileChange[]
): AgentFileChange[] {
  let remaining = PATCH_BUDGET
  for (const step of card.steps) {
    if (step.id === stepId) continue
    for (const change of step.changes ?? [])
      remaining -= change.patch?.length ?? 0
  }
  return changes.map(({ path, patch }) => {
    if (!patch || patch.length > FILE_PATCH_LIMIT || patch.length > remaining)
      return { path }
    const preview = maskLogText(patch)
    if (preview.length > remaining) return { path }
    remaining -= preview.length
    return { path, patch: preview }
  })
}

export function newCard(
  init: Pick<
    AgentCard,
    | 'sessionId'
    | 'agentId'
    | 'runtime'
    | 'model'
    | 'projectName'
    | 'cwd'
    | 'branch'
  >
): AgentCard {
  return {
    kind: 'agent_card',
    ...init,
    state: 'working',
    steps: [],
    blocks: [],
    pending: '',
    prompts: [],
    notices: [],
    denials: 0,
    error: null,
    continuedInTerminal: false,
    queued: false
  }
}

export function cardText(card: AgentCard): string {
  return [...card.blocks, card.pending].filter((t) => t.trim()).join('\n\n')
}

export function touchedFiles(card: AgentCard): string[] {
  return [
    ...new Set(
      card.steps
        .filter((s) => isAgentEditTool(s.tool) && s.status === 'ok')
        .flatMap(
          (s) =>
            s.changes?.map((change) => change.path) ??
            (s.summary ? [s.summary] : [])
        )
    )
  ]
}

export function applyAgentEvent(card: AgentCard, e: AgentEvent): AgentCard {
  switch (e.type) {
    case 'init':
      return {
        ...card,
        state: card.prompts.length > 0 ? 'blocked' : 'working',
        error: null,
        queued: false
      }
    case 'text_delta':
      return { ...card, pending: card.pending + e.delta }
    case 'text':
      return { ...card, blocks: [...card.blocks, e.text], pending: '' }
    case 'step_start':
      if (card.steps.some((s) => s.id === e.id)) return card
      return {
        ...card,
        steps: [
          ...card.steps,
          {
            id: e.id,
            tool: e.tool,
            summary: e.summary,
            status: 'running',
            ...(e.changes ? { changes: e.changes } : {})
          }
        ]
      }
    case 'step_end': {
      const changes = e.changes && previewChanges(card, e.id, e.changes)
      return {
        ...card,
        steps: card.steps.map((s) =>
          s.id === e.id
            ? {
                ...s,
                status: e.isError ? 'error' : 'ok',
                ...(changes ? { changes } : {}),
                ...(e.exitCode !== undefined ? { exitCode: e.exitCode } : {})
              }
            : s
        )
      }
    }
    case 'blocked':
      return { ...card, state: 'blocked', prompts: [...card.prompts, e.prompt] }
    case 'answered': {
      const prompts = card.prompts.filter((p) => p.requestId !== e.requestId)
      return {
        ...card,
        prompts,
        state: prompts.length > 0 ? 'blocked' : 'working'
      }
    }
    case 'notice':
      return card.notices.at(-1) === e.text
        ? card
        : { ...card, notices: [...card.notices, e.text] }
    case 'turn_end': {
      // Claude may send the only complete answer in result. Both CLIs can
      // also repeat a block we have already committed. Keep progress blocks
      // and replace an unfinished stream only when it prefixes the answer.
      const final = e.ok && !e.interrupted && e.text.trim() ? e.text : ''
      const blocks = [...card.blocks]
      if (card.pending.trim() && !final.startsWith(card.pending))
        blocks.push(card.pending)
      if (final && card.blocks.at(-1) !== final) blocks.push(final)
      const state = e.interrupted ? 'stopped' : e.ok ? 'done' : 'error'
      return {
        ...card,
        blocks,
        pending: '',
        prompts: [],
        denials: card.denials + e.denials,
        state,
        error:
          state === 'error'
            ? maskLogText(e.text) || 'The turn ended with an error.'
            : null
      }
    }
    case 'quota':
    case 'background_tasks':
      // Kept by the quota store; the card shows the CLI's notice line only.
      return card
    case 'exit':
      if (card.state !== 'working' && card.state !== 'blocked') return card
      return {
        ...card,
        prompts: [],
        state: e.expected ? 'stopped' : 'error',
        error: e.expected
          ? null
          : maskLogText(e.stderrTail) ||
            `${CLI_NAMES[card.runtime]} exited (code ${e.code ?? '?'}).`
      }
  }
}
