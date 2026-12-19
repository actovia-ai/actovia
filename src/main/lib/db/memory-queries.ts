import type {
  MemoryReference,
  MemorySection,
  MemorySnapshot,
  UsedMemory
} from '@actovia/shared/types/memory'
import { and, desc, eq, getTableColumns, inArray, sql } from 'drizzle-orm'
import { v4 as uuidV4 } from 'uuid'

import { remapMemoryReferences } from '../memory-references'
import { db } from './db'
import {
  chat,
  memory,
  memoryReference,
  memoryUsageLog,
  message
} from './schema'

export type { MemorySection, UsedMemory }
export type MemorySource = 'explicit' | 'implicit' | 'system'

export interface MemoryRow {
  id: string
  userId: string
  section: MemorySection
  key: string
  summary: string
  details: string[]
  references?: MemoryReference[]
  confidence: number | null
  source: MemorySource
  createdAt: Date | null
  updatedAt: Date | null
  lastUsedAt: Date | null
  isActive: boolean | null
}

const memoryFields = {
  ...getTableColumns(memory),
  references: sql<MemoryReference[]>`COALESCE((
    SELECT jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
      'chatId', r."chatId", 'messageId', r."messageId", 'detailIndex', r."detailIndex"
    )) ORDER BY r."detailIndex", r."chatId", r."messageId")
    FROM ${memoryReference} r WHERE r."memoryId" = "memory"."id"
  ), '[]'::jsonb)`.as('references')
}

type MemoryTransaction = Parameters<Parameters<typeof db.transaction>[0]>[0]

async function lockOriginChat(tx: MemoryTransaction, chatId?: string) {
  if (!chatId) return
  const [origin] = await tx
    .select({ id: chat.id })
    .from(chat)
    .where(eq(chat.id, chatId))
    .for('update')
  if (!origin)
    throw new Error(
      'The original chat was deleted before memory capture completed'
    )
}

/** The chat and message must still exist and belong together. Restoring a
 * memory snapshot after deleting a source must never resurrect its link. */
async function replaceReferences(
  tx: MemoryTransaction,
  memoryId: string,
  references: MemoryReference[],
  detailCount: number
) {
  await tx.delete(memoryReference).where(eq(memoryReference.memoryId, memoryId))
  const valid = references.filter(
    (r) =>
      r.detailIndex === undefined ||
      (r.detailIndex >= 0 && r.detailIndex < detailCount)
  )
  if (!valid.length) return
  const values = sql.join(
    valid.map(
      (r) =>
        sql`(${r.chatId}::uuid, ${r.messageId ?? null}::uuid, ${r.detailIndex ?? null}::integer)`
    ),
    sql`, `
  )
  await tx.execute(sql`
    INSERT INTO ${memoryReference} ("memoryId", "chatId", "messageId", "detailIndex")
    SELECT DISTINCT ${memoryId}::uuid, s."chatId", s."messageId", s."detailIndex"
    FROM (VALUES ${values}) AS s("chatId", "messageId", "detailIndex")
    JOIN ${chat} c ON c.id = s."chatId"
    LEFT JOIN ${message} m ON m.id = s."messageId" AND m."chatId" = c.id
    WHERE s."messageId" IS NULL OR m.id IS NOT NULL
  `)
}

// ─── CRUD ─────────────────────────────────────────────────────────────────────

export async function createMemory(data: {
  userId: string
  section: MemorySection
  key: string
  summary: string
  details?: string[]
  references?: MemoryReference[]
  originChatId?: string
  confidence?: number
  source: MemorySource
}): Promise<MemoryRow> {
  return db.transaction(async (tx) => {
    await lockOriginChat(tx, data.originChatId)
    const [row] = await tx
      .insert(memory)
      .values({
        id: uuidV4(),
        userId: data.userId,
        section: data.section,
        key: data.key,
        summary: data.summary,
        details: data.details ?? [],
        confidence: data.confidence ?? 0.8,
        source: data.source
      })
      .returning()
    await replaceReferences(
      tx,
      row.id,
      data.references ?? [],
      row.details.length
    )
    const [result] = await tx
      .select(memoryFields)
      .from(memory)
      .where(eq(memory.id, row.id))
    return result as MemoryRow
  })
}

export async function getActiveMemories(userId: string): Promise<MemoryRow[]> {
  const rows = await db
    .select(memoryFields)
    .from(memory)
    .where(and(eq(memory.userId, userId), eq(memory.isActive, true)))
    .orderBy(desc(memory.updatedAt))
  return rows as unknown as MemoryRow[]
}

export async function getAllMemories(userId: string): Promise<MemoryRow[]> {
  const rows = await db
    .select(memoryFields)
    .from(memory)
    .where(eq(memory.userId, userId))
    .orderBy(desc(memory.updatedAt))
  return rows as unknown as MemoryRow[]
}

export async function getMemoryById(id: string): Promise<MemoryRow | null> {
  const [row] = await db
    .select(memoryFields)
    .from(memory)
    .where(eq(memory.id, id))
  return (row as unknown as MemoryRow) ?? null
}

export async function updateMemory(
  id: string,
  data: Partial<{
    section: MemorySection
    key: string
    summary: string
    details: string[]
    references: MemoryReference[]
    originChatId: string
    confidence: number
    source: MemorySource
    isActive: boolean
  }>
): Promise<MemoryRow | null> {
  const { references, originChatId, ...fields } = data
  return db.transaction(async (tx) => {
    await lockOriginChat(tx, originChatId)
    const [previous] = await tx
      .select(memoryFields)
      .from(memory)
      .where(eq(memory.id, id))
      .for('update')
    if (!previous) return null
    const [row] = await tx
      .update(memory)
      .set({ ...fields, updatedAt: new Date() })
      .where(eq(memory.id, id))
      .returning()
    if (
      references !== undefined ||
      fields.details !== undefined ||
      fields.summary !== undefined
    ) {
      await replaceReferences(
        tx,
        id,
        references ??
          remapMemoryReferences(
            previous as MemoryRow,
            row.details,
            previous.summary === row.summary
          ),
        row.details.length
      )
    }
    const [result] = await tx
      .select(memoryFields)
      .from(memory)
      .where(eq(memory.id, id))
    return result as MemoryRow
  })
}

export async function softDeleteMemory(
  id: string,
  originChatId?: string
): Promise<void> {
  await db.transaction(async (tx) => {
    await lockOriginChat(tx, originChatId)
    await tx
      .update(memory)
      .set({ isActive: false, updatedAt: new Date() })
      .where(eq(memory.id, id))
  })
}

export async function hardDeleteMemory(
  id: string,
  originChatId?: string
): Promise<void> {
  await db.transaction(async (tx) => {
    await lockOriginChat(tx, originChatId)
    await tx.delete(memory).where(eq(memory.id, id))
  })
}

/** Re-inserts a snapshot under its original id — what undo uses to reverse a
 *  `create` (the deleted row) or a `delete` (the snapshot it removed). */
export async function restoreMemory(
  id: string,
  userId: string,
  s: MemorySnapshot,
  source: MemorySource
): Promise<MemoryRow> {
  return db.transaction(async (tx) => {
    await tx.insert(memory).values({
      id,
      userId,
      section: s.section,
      key: s.key,
      summary: s.summary,
      details: s.details,
      isActive: s.isActive,
      source
    })
    await replaceReferences(tx, id, s.references ?? [], s.details.length)
    const [row] = await tx
      .select(memoryFields)
      .from(memory)
      .where(eq(memory.id, id))
    return row as MemoryRow
  })
}

/** Bump `lastUsedAt` for memories that were surfaced into a chat. */
export async function touchMemories(ids: string[]): Promise<void> {
  if (ids.length === 0) return
  await db
    .update(memory)
    .set({ lastUsedAt: new Date() })
    .where(inArray(memory.id, ids))
}

// ─── Usage Log ────────────────────────────────────────────────────────────────

export async function logMemoryUsage(data: {
  memoryId: string
  sessionId: string
  runId: string
  key: string
  section: MemorySection
  reason: string
}): Promise<void> {
  await db.insert(memoryUsageLog).values(data)
}

/** Which memories each run of a chat used, newest-logged-last within a run.
 *  Rows from before migration 0009 (`runId IS NULL`) are skipped — old
 *  history shows no "used memories" line rather than erroring or grouping
 *  under a fake run. An entry logged twice in the same run is deduplicated. */
export async function getMemoryUsageByChat(
  chatId: string
): Promise<Record<string, UsedMemory[]>> {
  const rows = await db
    .select({
      runId: memoryUsageLog.runId,
      memoryId: memoryUsageLog.memoryId,
      key: memoryUsageLog.key,
      section: memoryUsageLog.section
    })
    .from(memoryUsageLog)
    .where(eq(memoryUsageLog.sessionId, chatId))
    .orderBy(memoryUsageLog.createdAt)

  const result: Record<string, UsedMemory[]> = {}
  const seen = new Set<string>()
  for (const row of rows) {
    if (!row.runId || !row.memoryId) continue
    const dedupeKey = `${row.runId}:${row.memoryId}`
    if (seen.has(dedupeKey)) continue
    seen.add(dedupeKey)
    ;(result[row.runId] ??= []).push({
      id: row.memoryId,
      key: row.key ?? '',
      section: (row.section as MemorySection | null) ?? 'topic'
    })
  }
  return result
}
