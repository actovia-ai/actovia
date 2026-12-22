import { TOOL_NAMES } from '@actovia/shared/constants/tool-names'
import type { Model } from '@earendil-works/pi-ai'

import { LcmManager, trackContextMessages } from '../ai/context-management'
import { runMemoryConsolidation } from '../ai/memory/manager'
import { trustedContextWindow } from '../ai/providers/resolve-model'
import { getKnowledgeDocById, setIndexStatus } from '../db/knowledge-queries'
import { getMessagesByChatId, getSettings } from '../db/queries'
import { runDiscoverRefresh } from '../discover/manager'
import { contentHash } from '../knowledge-base/reconcile'
import { resolveKnowledgeBase } from '../knowledge-base/resolve-knowledge-base'
import { logger } from '../logger'
import { jobApiKey } from './job-api-key'
import type { KbSyncPayload, QueueName } from './types'

// No `apiKey` in a payload (ledger ruling R3): `jobApiKey` reads it from
// settings when the job runs. A payload queued by an earlier build may still
// carry one; it is ignored (and stripped at launch, `queries.ts`).
interface LcmPostTurnPayload {
  chatId: string
  model: Model<string>
  freshTailRuns: number
  contextWindowPercent: number
  /** Only in a job an earlier build queued: the run's rows enter the
   *  context as they are saved now (`RunRecorder.persist`). */
  newMessages?: Array<{ id: string; content: unknown }>
}

/** `chatId` now; `messages` (the whole conversation) in a job an earlier
 *  build queued. */
type MemoryConsolidatePayload = { model: Model<string> } & (
  | { chatId: string; runId?: string; messages?: undefined }
  | { messages: Array<{ role: string; content: unknown }>; chatId?: undefined }
)

async function readMemoryConversation(chatId: string, runId?: string) {
  const rows = await getMessagesByChatId({ id: chatId })
  const excludedRuns = new Set(
    rows
      .filter(
        (m) =>
          m.role === 'user' &&
          (m.attempt === 'hidden' ||
            m.attempt === 'folded' ||
            m.attempt === 'comparing')
      )
      .map((m) => m.runId)
  )
  const visible = rows
    .filter(
      (m) =>
        !excludedRuns.has(m.runId) &&
        m.stopReason !== 'error' &&
        m.stopReason !== 'aborted'
    )
    .filter((m) => m.role === 'user' || m.role === 'assistant')
  const selectedRun = runId ?? visible.at(-1)?.runId
  const start = visible.findIndex((m) => m.runId === selectedRun)
  if (start < 0) return []
  // Explicit memory instructions own this turn, including unsuccessful calls.
  // Reinterpreting the same request in the background can undo a forget or
  // silently write facts after the visible instruction reported failure.
  if (
    rows.some(
      (row) =>
        row.runId === selectedRun &&
        (row.toolName === TOOL_NAMES.updateMemory ||
          (row.role === 'assistant' &&
            Array.isArray(row.content) &&
            row.content.some(
              (part) =>
                part.type === 'toolCall' &&
                part.name === TOOL_NAMES.updateMemory
            )))
    )
  )
    return []
  // Preceding turns help resolve "that movie" and similar references. Only
  // the queued run can introduce new memory facts; later turns have jobs of
  // their own, and old turns cannot recreate forgotten entries.
  return [
    ...visible.slice(Math.max(0, start - 4), start),
    ...visible.filter((m) => m.runId === selectedRun)
  ].map((m) => ({
    role: m.role,
    content: m.content,
    id: m.id,
    timestamp: m.createdAt.getTime(),
    ...(m.runId !== selectedRun ? { contextOnly: true } : {})
  }))
}

async function keyFor(
  queue: QueueName,
  model: Model<string>
): Promise<string | null> {
  const key = jobApiKey(model, await getSettings())
  if (!key) {
    logger.warn('jobs', 'No API key saved for the job model — skipped', {
      queue,
      provider: model.provider
    })
  }
  return key
}

export const handlers: Record<QueueName, (payload: unknown) => Promise<void>> =
  {
    'lcm-post-turn': async (payload) => {
      const p = payload as LcmPostTurnPayload
      // Tracking needs no key; skipping it with the key gone left the run out
      // of the context for good.
      if (p.newMessages?.length) {
        await trackContextMessages(p.chatId, p.newMessages)
      }
      const apiKey = await keyFor('lcm-post-turn', p.model)
      if (!apiKey) return
      const lcm = new LcmManager(p.chatId, p.model, apiKey, {
        freshTailRuns: p.freshTailRuns,
        contextWindowPercent: p.contextWindowPercent,
        contextWindow: trustedContextWindow(p.model)
      })
      await lcm.compactAfterTurn()
    },

    'memory-consolidate': async (payload) => {
      const p = payload as MemoryConsolidatePayload
      const apiKey = await keyFor('memory-consolidate', p.model)
      if (!apiKey) return
      const messages =
        p.messages ?? (await readMemoryConversation(p.chatId, p.runId))
      if (messages.length)
        await runMemoryConsolidation(messages, p.model, apiKey, p.chatId)
    },

    'kb-sync': async (payload) => {
      const p = payload as KbSyncPayload
      const kb = resolveKnowledgeBase(await getSettings())
      if (!kb) return

      if (p.op === 'delete') {
        try {
          await kb.deleteDoc(p.lightragDocId)
        } catch {
          // The doc is already gone from Actovia; an orphan in LightRAG is
          // harmless and Reindex all never recreates it. Nothing to retry.
        }
        return
      }

      const doc = await getKnowledgeDocById(p.docId)
      if (!doc) return
      const hash = contentHash(doc.title, doc.content)
      if (hash === doc.syncedHash && doc.indexStatus === 'processed') return

      try {
        if (doc.lightragDocId) await kb.deleteDoc(doc.lightragDocId)
        const { trackId } = await kb.insertText(
          `# ${doc.title}\n\n${doc.content}`,
          doc.id
        )
        await setIndexStatus(doc.id, {
          lightragTrackId: trackId,
          syncedHash: hash,
          indexStatus: 'processing',
          indexError: null,
          lightragDocId: null
        })
      } catch (error) {
        await setIndexStatus(doc.id, {
          indexStatus: 'failed',
          indexError: String(error)
        })
        throw error // let pgmq retry the transient case
      }
    },

    'discover-refresh': async (payload) => {
      const p = payload as { force?: boolean }
      await runDiscoverRefresh({ force: p?.force })
    }
  }
