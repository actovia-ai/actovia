import { ErrorCode, DatabaseError } from '@actovia/shared'
import { TOOL_NAMES } from '@actovia/shared/constants/tool-names'
import type { ChatContextSnapshot } from '@actovia/shared/types/chat-context'
import type {
  ChatHistorySource,
  ChatSearchResult
} from '@actovia/shared/types/chat-search'
import type { LibraryItem } from '@actovia/shared/types/library'
import type { LinkedMemory } from '@actovia/shared/types/memory'
import { chatHistoryCursor } from '@actovia/shared/utils/chat-history-cursor'
import { orderMessagesByRun } from '@actovia/shared/utils/run-order'
import type { PGliteInterface, Transaction } from '@electric-sql/pglite'
import {
  and,
  asc,
  desc,
  eq,
  getTableColumns,
  lt,
  or,
  sql,
  type SQL
} from 'drizzle-orm'

import { logger } from '../logger'
import { addLogSecrets } from '../logger/secret-mask'
import {
  buildChatSearchResults,
  CHAT_SEARCH_LIMIT,
  type ChatHit,
  type MessageHit,
  SNIPPETS_PER_CHAT
} from '../search/chat-search-results'
import { extractSearchableText } from '../search/extract-searchable-text'
import { searchWords } from '../search/snippet'
import { secretSafeWriteError, settingsColumnHasSecrets } from '../secrets'
import {
  decryptSettingsRow,
  planSettingsWrite,
  type StoredSettingsState
} from '../secrets/at-rest'
import { recordSettingsWrite } from '../secrets/moved'
import { SETTINGS_SECRET_PATHS } from '../secrets/registry'
import { recordSettingsDecryptFailures } from '../secrets/status'
import { settingsSecretValues } from '../secrets/values'
import { importCsv, IMPORTABLE_TABLES, type CsvImport } from './csv-import'
import { db, pglite } from './db'
import {
  chat,
  DBMessage,
  deepResearch,
  deepResearchMessage,
  memory,
  memoryReference,
  message,
  settings,
  vote,
  type Chat,
  type DeepResearch,
  type DeepResearchMessage,
  type Message,
  type Settings
} from './schema'

function logDbError(logMessage: string, error: unknown) {
  logger.error('database', logMessage, {
    error
  })
}

export async function saveChat({
  title,
  id,
  provider = null,
  model = null
}: {
  id: string
  title: string
  /** The model the chat starts with: the default at the time. */
  provider?: string | null
  model?: string | null
}) {
  try {
    return await db.insert(chat).values({ id, title, provider, model })
  } catch (error) {
    logDbError('Failed to save chat', error)
    throw error
  }
}

export async function updateChat(
  payload: Pick<Chat, 'id'> & Partial<Omit<Chat, 'createdAt'>>
) {
  try {
    return await db.update(chat).set(payload).where(eq(chat.id, payload.id))
  } catch (error) {
    logDbError('Failed to update chat', error)
    throw error
  }
}

/**
 * A chat as the lists carry it: without its context snapshot (ISSUE-235),
 * which only `GET /api/v1/chat/:id/context` serves — `getAllChats` returns
 * every chat.
 */
export type ChatListRow = Omit<Chat, 'contextSnapshot'>
const { contextSnapshot: _contextSnapshot, ...chatListColumns } =
  getTableColumns(chat)

export async function getAllChats() {
  try {
    return await db
      .select(chatListColumns)
      .from(chat)
      .orderBy(desc(chat.createdAt))
  } catch (error) {
    logDbError('Failed to get chats', error)
    throw error
  }
}

// The list's order, to the millisecond: `createdAt` is stored to the
// microsecond (`defaultNow()`), but a cursor carries a JS Date. Ordering and
// comparing on the same truncated value keeps a row that shares the cursor's
// millisecond from being skipped or sent twice; `id` breaks the tie.
const chatCreatedAtMs = sql<Date>`date_trunc('milliseconds', ${chat.createdAt})`

/**
 * A page of the chat list (`GET /api/v1/history?limit=`): the `limit` newest
 * chats strictly older than `before`'s `(createdAt, id)`, newest first, and
 * the last one's cursor when more exist.
 */
export async function getChatsPage({
  limit,
  before
}: {
  limit: number
  before?: { createdAt: Date; id: string }
}): Promise<{ chats: ChatListRow[]; olderCursor: string | null }> {
  try {
    const at = before && sql`${before.createdAt.toISOString()}::timestamp`
    const rows = await db
      .select(chatListColumns)
      .from(chat)
      .where(
        before
          ? or(
              sql`${chatCreatedAtMs} < ${at}`,
              and(sql`${chatCreatedAtMs} = ${at}`, lt(chat.id, before.id))
            )
          : undefined
      )
      .orderBy(desc(chatCreatedAtMs), desc(chat.id))
      .limit(limit + 1)
    const chats = rows.slice(0, limit)
    const last = chats.at(-1)
    return {
      chats,
      olderCursor: rows.length > limit && last ? chatHistoryCursor(last) : null
    }
  } catch (error) {
    logDbError('Failed to get a page of chats', error)
    throw error
  }
}

/** Every favourite chat, newest first — the list's first page carries them. */
export async function getFavoriteChats() {
  try {
    return await db
      .select(chatListColumns)
      .from(chat)
      .where(eq(chat.favorite, true))
      .orderBy(desc(chat.createdAt), desc(chat.id))
  } catch (error) {
    logDbError('Failed to get favourite chats', error)
    throw error
  }
}

export async function getLinkedMemories(
  chatId: string
): Promise<LinkedMemory[]> {
  return db
    .selectDistinct({
      id: memory.id,
      key: memory.key,
      shared: sql<boolean>`EXISTS (SELECT 1 FROM ${memoryReference} other WHERE other."memoryId" = ${memory.id} AND other."chatId" <> ${chatId})`
    })
    .from(memory)
    .innerJoin(memoryReference, eq(memoryReference.memoryId, memory.id))
    .where(eq(memoryReference.chatId, chatId))
    .orderBy(memory.key, memory.id)
}

export async function deleteChatById({
  id,
  deleteMemories = false
}: {
  id: string
  deleteMemories?: boolean
}) {
  try {
    return await db.transaction(async (tx) => {
      // Serialize with a memory capture that began before the deletion.
      await tx
        .select({ id: chat.id })
        .from(chat)
        .where(eq(chat.id, id))
        .for('update')
      if (deleteMemories) {
        await tx
          .delete(memory)
          .where(
            sql`EXISTS (SELECT 1 FROM ${memoryReference} r WHERE r."memoryId" = ${memory.id} AND r."chatId" = ${id})`
          )
      }
      await tx.delete(vote).where(eq(vote.chatId, id))
      await tx.delete(message).where(eq(message.chatId, id))
      return tx.delete(chat).where(eq(chat.id, id))
    })
  } catch (error) {
    logDbError('Failed to delete chat', error)
    throw error
  }
}

export async function getChatById({ id }: { id: string }) {
  try {
    const [selectedChat] = await db.select().from(chat).where(eq(chat.id, id))
    return selectedChat
  } catch (error) {
    logDbError('Failed to get chat by id', error)
    throw error
  }
}

/** What filled a chat's context on its last run that answered (ISSUE-235). */
export async function saveChatContextSnapshot(
  chatId: string,
  snapshot: ChatContextSnapshot
) {
  try {
    await db
      .update(chat)
      .set({ contextSnapshot: snapshot })
      .where(eq(chat.id, chatId))
  } catch (error) {
    logDbError('Failed to save context snapshot', error)
    throw error
  }
}

export async function getChatContextSnapshot(
  chatId: string
): Promise<ChatContextSnapshot | null> {
  try {
    const [row] = await db
      .select({ snapshot: chat.contextSnapshot })
      .from(chat)
      .where(eq(chat.id, chatId))
    return row?.snapshot ?? null
  } catch (error) {
    logDbError('Failed to get context snapshot', error)
    throw error
  }
}

export async function saveMessages({
  messages
}: {
  messages: Array<Omit<Message, 'searchText'>>
}) {
  try {
    const rows = messages.map((m) => ({
      ...m,
      searchText: extractSearchableText(m)
    }))
    return await db.insert(message).values(rows)
  } catch (error) {
    logDbError('Failed to save messages', error)
    throw error
  }
}

export async function getMessagesByChatId({ id }: { id: string }) {
  try {
    const rows = await db
      .select()
      .from(message)
      .where(eq(message.chatId, id))
      .orderBy(asc(message.createdAt))
    return orderMessagesByRun(rows)
  } catch (error) {
    logDbError('Failed to get messages by chat id', error)
    throw error
  }
}

export async function updateChatTitleById({
  id,
  title
}: {
  id: string
  title: string
}) {
  try {
    return await db.update(chat).set({ title }).where(eq(chat.id, id))
  } catch (error) {
    logDbError(`Failed to update title for chat ${id}`, error)
    throw error
  }
}

// Currently unused (zero call sites) — kept for a future message-edit
// feature. NOTE: if wired up, this must also recompute `searchText` via
// `extractSearchableText()`, the same way `saveMessages()` does — otherwise
// an edited message's old text stays searchable and its new text doesn't.
export async function updateMessage({
  id,
  content
}: {
  id: string
  content: DBMessage['content']
}) {
  try {
    return await db.update(message).set({ content }).where(eq(message.id, id))
  } catch {
    throw new DatabaseError(
      ErrorCode.DB_QUERY_FAILED,
      'Failed to update message'
    )
  }
}

/**
 * Every artifact the chats made, newest first (ISSUE-237's Library page):
 * a `create_artifact` result that did not fail and carries an artifact id,
 * with its chat's title and the run it came from. The code stays in the row.
 */
export async function listLibraryItems(): Promise<LibraryItem[]> {
  try {
    const rows = await db
      .select({
        artifactId: sql<string>`${message.details}->>'artifactId'`,
        title: sql<string | null>`${message.details}->>'title'`,
        chatId: message.chatId,
        chatTitle: chat.title,
        runId: message.runId,
        toolCallId: message.toolCallId,
        createdAt: message.createdAt
      })
      .from(message)
      .innerJoin(chat, eq(chat.id, message.chatId))
      .where(
        and(
          eq(message.role, 'toolResult'),
          eq(message.toolName, TOOL_NAMES.createArtifact),
          sql`coalesce(${message.isError}, false) = false`,
          sql`${message.details}->>'artifactId' is not null`
        )
      )
      .orderBy(desc(message.createdAt))
    const documents = await db
      .select({
        artifactId: message.id,
        path: sql<string>`${message.details}->>'path'`,
        chatId: message.chatId,
        chatTitle: chat.title,
        runId: message.runId,
        toolCallId: message.toolCallId,
        createdAt: message.createdAt
      })
      .from(message)
      .innerJoin(chat, eq(chat.id, message.chatId))
      .where(
        and(
          eq(message.role, 'toolResult'),
          or(
            eq(message.toolName, TOOL_NAMES.writeFile),
            eq(message.toolName, TOOL_NAMES.editFile)
          ),
          sql`coalesce(${message.isError}, false) = false`,
          sql`${message.details}->>'path' ~* '\\.(md|markdown|mdown)$'`
        )
      )
      .orderBy(desc(message.createdAt))
    const research = await db
      .select({
        artifactId: deepResearch.id,
        title: deepResearch.title,
        chatId: message.chatId,
        chatTitle: chat.title,
        runId: message.runId,
        toolCallId: message.toolCallId,
        createdAt:
          sql<Date>`coalesce(${deepResearch.endTime}, ${deepResearch.startTime})`.mapWith(
            deepResearch.startTime
          ),
        previewText: sql<string>`left(${deepResearch.finalReport}, 1000)`
      })
      .from(message)
      .innerJoin(chat, eq(chat.id, message.chatId))
      .innerJoin(deepResearch, eq(deepResearch.toolCallId, message.toolCallId))
      .where(
        and(
          eq(message.role, 'toolResult'),
          eq(message.toolName, TOOL_NAMES.deepResearch),
          sql`coalesce(${message.isError}, false) = false`,
          eq(deepResearch.jobStatus, 'archived'),
          sql`length(${deepResearch.finalReport}) > 0`
        )
      )
    const seen = new Set<string>()
    const uniqueDocuments = documents.filter((r) => {
      const key = `${r.chatId}:${r.path}`
      if (seen.has(key)) return false
      seen.add(key)
      return true
    })
    const artifacts: LibraryItem[] = rows.map((r) => ({
      ...r,
      title: r.title ?? '',
      // Every tool result carries its call's id; the column is nullable only
      // for the other roles.
      toolCallId: r.toolCallId ?? '',
      createdAt: r.createdAt.toISOString()
    }))
    return [
      ...artifacts,
      ...uniqueDocuments.map((r) => ({
        ...r,
        kind: 'workspace-file' as const,
        title: r.path.split(/[\\/]/u).pop() || r.path,
        toolCallId: r.toolCallId ?? '',
        createdAt: r.createdAt.toISOString()
      })),
      ...research.map((r) => ({
        ...r,
        kind: 'research' as const,
        researchId: r.artifactId,
        title: r.title ?? '',
        toolCallId: r.toolCallId ?? '',
        createdAt: r.createdAt.toISOString()
      }))
    ].sort((a, b) => b.createdAt.localeCompare(a.createdAt))
  } catch (error) {
    logDbError('Failed to list library items', error)
    throw new DatabaseError(
      ErrorCode.DB_QUERY_FAILED,
      'Failed to list library items'
    )
  }
}

/**
 * One artifact's code as the chat's card renders it (ISSUE-265: the
 * Library page draws each card's page): the newest successful
 * `create_artifact` result of that artifact in that chat, or null.
 */
export async function getLibraryItemCode(
  chatId: string,
  artifactId: string
): Promise<{ title: string; code: string } | null> {
  try {
    const [row] = await db
      .select({
        title: sql<string | null>`${message.details}->>'title'`,
        code: sql<string | null>`${message.details}->>'code'`
      })
      .from(message)
      .where(
        and(
          eq(message.chatId, chatId),
          eq(message.role, 'toolResult'),
          eq(message.toolName, TOOL_NAMES.createArtifact),
          sql`coalesce(${message.isError}, false) = false`,
          sql`${message.details}->>'artifactId' = ${artifactId}`
        )
      )
      .orderBy(desc(message.createdAt))
      .limit(1)
    if (!row?.code) return null
    return { title: row.title ?? '', code: row.code }
  } catch (error) {
    logDbError('Failed to read an artifact', error)
    throw new DatabaseError(
      ErrorCode.DB_QUERY_FAILED,
      'Failed to read an artifact'
    )
  }
}

/** Rewrite an artifact toolResult message's `details.code` (used to re-sync
 * a hand-edited .tsx on disk back into the DB row that the card actually
 * renders from). Returns the number of rows updated. */
export async function updateArtifactCodeByArtifactId({
  artifactId,
  code
}: {
  artifactId: string
  code: string
}): Promise<number> {
  try {
    const result = await db
      .update(message)
      .set({
        details: sql`jsonb_set(${message.details}, '{code}', to_jsonb(${code}::text), false)`
      })
      .where(
        and(
          eq(message.role, 'toolResult'),
          eq(message.toolName, TOOL_NAMES.createArtifact),
          sql`${message.details}->>'artifactId' = ${artifactId}`
        )
      )
      .returning({ id: message.id })
    return result.length
  } catch (error) {
    logDbError('Failed to update artifact code', error)
    throw new DatabaseError(
      ErrorCode.DB_QUERY_FAILED,
      'Failed to update artifact code'
    )
  }
}

/**
 * Escapes LIKE/ILIKE's three special characters (`%`, `_`, and the escape
 * character itself, `\`) so a literal search term containing them is matched
 * literally instead of as a wildcard. Postgres's default LIKE escape
 * character is `\`, so no explicit `ESCAPE` clause is needed at the call
 * site as long as this is applied first.
 */
export function escapeLikePattern(term: string): string {
  return term.replace(/\\/g, '\\\\').replace(/%/g, '\\%').replace(/_/g, '\\_')
}

/** A timestamp as the ISO string drizzle reads the column as (stored as UTC). */
const isoText = (value: SQL) =>
  sql`to_char(${value}, 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')`

/** `column ILIKE %word%` for every word, ANDed. */
function containsEvery(column: SQL, words: string[]): SQL {
  return sql.join(
    words.map((word) => sql`${column} ILIKE ${`%${escapeLikePattern(word)}%`}`),
    sql` AND `
  )
}

/**
 * Chat search on PGlite (`GET /api/v1/chat/search`): strict substring
 * matching via `pg_trgm` (not Postgres's built-in text search), so CJK text —
 * which the built-in parser doesn't segment into words at all — is matched
 * the same way as any other language. A message matches when its search text
 * holds every word (AND, in any order); a chat when one of its messages does
 * or its title holds every word. One query: the 30 chats with the newest
 * match, their titles, and their 3 newest matching messages' search text —
 * nothing else of a row leaves the database.
 */
export async function searchChats(query: string): Promise<ChatSearchResult[]> {
  try {
    const words = searchWords(query)
    if (words.length === 0) return []

    const result = await db.execute(sql`
      WITH hit AS (
        SELECT m.id, m."chatId", m."runId", m.role, m."searchText", m."createdAt",
          row_number() OVER (PARTITION BY m."chatId" ORDER BY m."createdAt" DESC) AS rank
        FROM ${message} m
        WHERE m.role IN ('user', 'assistant')
          AND ${containsEvery(sql`m."searchText"`, words)}
      ),
      found AS (
        SELECT c.id, c.title,
          COALESCE(
            (SELECT max(h."createdAt") FROM hit h WHERE h."chatId" = c.id),
            (SELECT max(a."createdAt") FROM ${message} a WHERE a."chatId" = c.id),
            c."createdAt"
          ) AS "matchedAt"
        FROM ${chat} c
        WHERE EXISTS (SELECT 1 FROM hit h WHERE h."chatId" = c.id)
          OR (${containsEvery(sql`c.title`, words)})
        ORDER BY "matchedAt" DESC
        LIMIT ${CHAT_SEARCH_LIMIT}
      )
      SELECT f.id AS "chatId", f.title,
        ${isoText(sql`f."matchedAt"`)} AS "matchedAt",
        h.id AS "messageId", h."runId", h.role, h."searchText",
        ${isoText(sql`h."createdAt"`)} AS "createdAt"
      FROM found f
      LEFT JOIN hit h ON h."chatId" = f.id AND h.rank <= ${SNIPPETS_PER_CHAT}
    `)
    // db.execute on pglite returns { rows }.
    const rows = (
      result as unknown as {
        rows: Array<{
          chatId: string
          title: string
          matchedAt: string
          messageId: string | null
          runId: string | null
          role: string | null
          searchText: string | null
          createdAt: string | null
        }>
      }
    ).rows

    const messages: MessageHit[] = []
    for (const row of rows) {
      if (!row.messageId || !row.role || !row.createdAt) continue
      messages.push({
        id: row.messageId,
        chatId: row.chatId,
        runId: row.runId,
        role: row.role,
        searchText: row.searchText,
        createdAt: row.createdAt
      })
    }
    const chats = rows.map((row): ChatHit => ({
      chatId: row.chatId,
      title: row.title,
      activityAt: row.matchedAt
    }))
    return buildChatSearchResults(chats, messages, words)
  } catch (error) {
    logDbError('Failed to complete full-text search', error)
    throw error
  }
}

export interface PastChatMessage extends ChatHistorySource {
  searchText: string
  contextMessageId: string | null
  contextRole: 'user' | 'assistant' | null
  contextText: string | null
}

/** Search the original visible transcript for memory recall. Unlike the
 * sidebar's exact AND search, rank by the number of matching terms, so a
 * question spanning more than one event can find evidence in several chats.
 * The run head also supplies the original request for a matching reply. */
export async function searchPastChatMessages({
  currentChatId,
  chatId,
  messageId,
  terms,
  limit,
  sourceChatIds = [],
  sourceMessageIds = []
}: {
  currentChatId: string
  chatId?: string
  messageId?: string
  terms: string[]
  limit: number
  sourceChatIds?: string[]
  sourceMessageIds?: string[]
}): Promise<PastChatMessage[]> {
  if (!messageId && terms.length === 0 && sourceMessageIds.length === 0)
    return []

  const matches = terms.map(
    (term) => sql`m."searchText" ILIKE ${`%${escapeLikePattern(term)}%`}`
  )
  const indexedMessage = sourceMessageIds.length
    ? sql`m.id IN (${sql.join(
        sourceMessageIds.map((id) => sql`${id}`),
        sql`, `
      )})`
    : sql`FALSE`
  const indexedChat = sourceChatIds.length
    ? sql`m."chatId" IN (${sql.join(
        sourceChatIds.map((id) => sql`${id}`),
        sql`, `
      )})`
    : sql`FALSE`
  const lexicalScore = matches.length
    ? sql.join(
        matches.map((match) => sql`CASE WHEN ${match} THEN 1 ELSE 0 END`),
        sql` + `
      )
    : sql`0`
  const score = sql`(${lexicalScore}) + CASE WHEN ${indexedMessage} THEN 3 ELSE 0 END + CASE WHEN ${indexedChat} THEN 1 ELSE 0 END`
  const result = await db.execute(sql`
    WITH hit AS (
      SELECT m.id AS "messageId", m."chatId", m."runId", m.role,
        m."searchText", m."createdAt", c.title, ${score} AS score
      FROM ${message} m
      JOIN ${chat} c ON c.id = m."chatId"
      WHERE m."chatId" <> ${currentChatId}
        ${chatId ? sql`AND m."chatId" = ${chatId}` : sql``}
        AND m.role IN ('user', 'assistant')
        AND m."searchText" IS NOT NULL
        AND (m."stopReason" IS NULL OR m."stopReason" NOT IN ('error', 'aborted'))
        AND NOT EXISTS (
          SELECT 1 FROM ${message} head
          WHERE head.id = m."runId" AND head."chatId" = m."chatId"
            AND head.attempt IN ('hidden', 'folded', 'comparing')
        )
        AND (${messageId ? sql`m.id = ${messageId}` : sql.join([...matches, indexedMessage], sql` OR `)})
    ), ranked AS (
      SELECT *, row_number() OVER (
        PARTITION BY "chatId", "runId"
        ORDER BY score DESC, (role = 'user') DESC, "createdAt" DESC, "messageId"
      ) AS rank
      FROM hit
    ), diversified AS (
      SELECT *, row_number() OVER (
        PARTITION BY "chatId"
        ORDER BY score DESC, (role = 'user') DESC, "createdAt" DESC, "messageId"
      ) AS chat_rank
      FROM ranked WHERE rank = 1
    )
    SELECT d."messageId", d."chatId", d."runId", d.role, d.title,
      d."searchText", ${isoText(sql`d."createdAt"`)} AS "createdAt",
      companion.id AS "contextMessageId", companion.role AS "contextRole",
      companion."searchText" AS "contextText"
    FROM diversified d
    LEFT JOIN LATERAL (
      SELECT c.id, c.role, c."searchText"
      FROM ${message} c
      WHERE c."chatId" = d."chatId" AND c."runId" = d."runId"
        AND c.role = CASE WHEN d.role = 'user' THEN 'assistant' ELSE 'user' END
        AND c."searchText" IS NOT NULL
        AND (c."stopReason" IS NULL OR c."stopReason" NOT IN ('error', 'aborted'))
      ORDER BY c."createdAt" DESC, c.id
      LIMIT 1
    ) companion ON TRUE
    WHERE ${chatId || messageId ? sql`TRUE` : sql`d.chat_rank <= 3`}
    ORDER BY d.score DESC, (d.role = 'user') DESC, d."createdAt" DESC, d."messageId"
    LIMIT ${limit}
  `)
  return (result as unknown as { rows: PastChatMessage[] }).rows
}

export async function voteMessage({
  chatId,
  messageId,
  type
}: {
  chatId: string
  messageId: string
  type: 'up' | 'down'
}) {
  try {
    const [existingVote] = await db
      .select()
      .from(vote)
      .where(and(eq(vote.messageId, messageId)))

    if (existingVote) {
      return await db
        .update(vote)
        .set({ isUpvoted: type === 'up' })
        .where(and(eq(vote.messageId, messageId), eq(vote.chatId, chatId)))
    }
    return await db.insert(vote).values({
      chatId,
      messageId,
      isUpvoted: type === 'up'
    })
  } catch (error) {
    logDbError('Failed to vote on message', error)
    throw error
  }
}

export async function getVotesByChatId({ id }: { id: string }) {
  return await db.select().from(vote).where(eq(vote.chatId, id))
}

// The settings row is read on every `/api/*` request (app.ts) and by most
// background work, and it used to cost two PGlite round trips each time — an
// upsert-if-missing plus the select — on a single-threaded WASM database that
// every other query queues behind. It only ever changes through the two
// update functions below, so it is read through a cache they invalidate.
//
// The row holds every registry secret encrypted (`secrets/at-rest.ts`); the
// cache keeps the row as stored and as decrypted, so the rest of the process
// sees plaintext and a write can still find a ciphertext that would not open.
let settingsCache: StoredSettingsState<Settings> | null = null
// Bumped on every write. A read that was already in flight when a write landed
// carries the old row; the version check keeps it from re-filling the cache.
let settingsVersion = 0

export function invalidateSettingsCache() {
  settingsCache = null
  settingsVersion++
}

async function loadSettingsState(): Promise<StoredSettingsState<Settings>> {
  if (settingsCache) return settingsCache
  const version = settingsVersion
  await db.insert(settings).values({ id: 'global' }).onConflictDoNothing()
  const [data] = await db.select().from(settings)
  const state = decryptSettingsRow(data!)
  recordSettingsDecryptFailures(state.undecryptable)
  // The logger masks these from now on (M4).
  addLogSecrets(settingsSecretValues(state.plain))
  if (version === settingsVersion) settingsCache = state
  return state
}

export async function getSettings(): Promise<Settings> {
  // A copy, so a caller that edits what it got can't rewrite everyone's view.
  return structuredClone((await loadSettingsState()).plain)
}

/**
 * A settings write in its stored form (spec 2026-09-25 §2.2–2.3): posted masks
 * back to the stored plaintext (the API hands out masks only, and a client
 * that posts one back — the desktop autosave posts whole sections, actovia-ios
 * whole columns — means "unchanged"), a secret whose destination moves
 * cleared, and every secret encrypted. See `prepareSettingsWrite`.
 */
async function toStoredForm<T extends object>(payload: T) {
  return planSettingsWrite(payload, await loadSettingsState())
}

export async function updateSettings(payload: Settings) {
  const plan = await toStoredForm(payload)
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { createdAt, updatedAt, lastBackupAt, ...rest } = plan.write
  try {
    const result = await db
      .update(settings)
      .set({
        ...rest,
        // lastBackupAt arrives as ISO string from frontend; convert to Date for DB
        lastBackupAt: lastBackupAt
          ? new Date(lastBackupAt as unknown as string)
          : null,
        updatedAt: new Date()
      })
      .where(eq(settings.id, payload.id))
    // A key cleared for a new base URL is asked for again, across restarts.
    recordSettingsWrite(plan)
    return result
  } catch (error) {
    const safe = secretSafeWriteError('Failed to update settings', error)
    logDbError(safe.message, safe)
    throw safe
  } finally {
    invalidateSettingsCache()
  }
}

export async function updateSettingField(
  field: keyof Settings,
  value: unknown
) {
  const plan = settingsColumnHasSecrets(field)
    ? await toStoredForm({ [field]: value })
    : null
  const resolved = plan ? plan.write[field] : value
  try {
    const result = await db
      .update(settings)
      .set({ [field]: resolved, updatedAt: new Date() })
      .where(eq(settings.id, 'global'))
    if (plan) recordSettingsWrite(plan)
    return result
  } catch (error) {
    const safe = secretSafeWriteError(
      `Failed to update setting field: ${field}`,
      error
    )
    logDbError(safe.message, safe)
    throw safe
  } finally {
    invalidateSettingsCache()
  }
}

export async function resetAllData(
  client: Pick<PGliteInterface | Transaction, 'query'> = pglite
) {
  // Order matters for foreign key constraints — children before parents
  const tables = [
    'vote',
    'deep_research_message',
    'deep_research',
    'task_execution_event',
    'task_execution',
    'task',
    'lcm_context_items',
    'lcm_summary_messages',
    'lcm_summary_parents',
    'lcm_summary',
    'memory_usage_log',
    'memory_reference',
    'memory',
    'agent_memory',
    'agent',
    'chat_source',
    'message',
    'chat'
  ]

  for (const table of tables) {
    await client.query(`TRUNCATE "${table}" CASCADE`)
  }
}

export async function importData(tableName: string, blob: Blob) {
  await importCsv(pglite, tableName, blob)
}

/** A failed import must leave the user's existing database intact. */
export async function replaceImportedData(files: CsvImport[]) {
  await pglite.transaction(async (tx) => {
    await resetAllData(tx)
    for (const tableName of IMPORTABLE_TABLES) {
      const file = files.find((entry) => entry.tableName === tableName)
      if (file) await importCsv(tx, tableName, file.blob)
    }
  })
}

export async function exportData(tableName: string) {
  if (tableName === 'settings') return exportSettingsWithoutSecrets()
  const ret = await pglite.query(
    `COPY "${tableName}" TO '/dev/blob' DELIMITER ',' CSV HEADER;`
  )
  return ret.blob
}

/**
 * The settings table for a db-io export, with every registry secret removed
 * (spec 2026-09-25 §2.2–2.3: an export carries neither plaintext nor
 * ciphertext). A copy in a temp table has the secret keys deleted from its
 * jsonb columns (`#-`) and a whole-value secret column nulled, then that copy
 * is what COPY writes — same columns, same order, as before.
 */
function exportSettingsWithoutSecrets() {
  const byColumn = new Map<string, string[][]>()
  for (const path of SETTINGS_SECRET_PATHS) {
    const [column, ...rest] = path.split('.')
    byColumn.set(column, [...(byColumn.get(column) ?? []), rest])
  }
  const sets = [...byColumn].map(([column, rests]) =>
    rests.some((r) => r.length === 0)
      ? `"${column}" = NULL`
      : `"${column}" = "${column}"${rests.map((r) => ` #- '{${r.join(',')}}'`).join('')}`
  )
  return pglite.transaction(async (tx) => {
    await tx.exec(
      `CREATE TEMP TABLE settings_export ON COMMIT DROP AS SELECT * FROM settings;
       UPDATE settings_export SET ${sets.join(', ')};`
    )
    const ret = await tx.query(
      `COPY settings_export TO '/dev/blob' DELIMITER ',' CSV HEADER;`
    )
    return ret.blob
  })
}

export async function saveDeepResearch(payload: DeepResearch) {
  try {
    return await db.insert(deepResearch).values(payload)
  } catch (error) {
    logDbError('Failed to save deep research', error)
    throw error
  }
}

export async function getDeepResearchById({ id }: { id: string }) {
  try {
    const [selectedDeepSearch] = await db
      .select()
      .from(deepResearch)
      .where(eq(deepResearch.id, id))
    return selectedDeepSearch
  } catch (error) {
    logDbError('Failed to get deep research by id', error)
    throw error
  }
}

export async function updateDeepResearch(payload: DeepResearch) {
  try {
    return await db
      .update(deepResearch)
      .set(payload)
      .where(eq(deepResearch.id, payload.id))
  } catch (error) {
    logDbError('Failed to update deep research', error)
    throw error
  }
}

/**
 * Every `deep_research` tool result whose job has ended, with the job: the
 * rows `settleDeepResearchResults()` brings up to date.
 */
export async function listEndedDeepResearchResults() {
  try {
    return await db
      .select({
        messageId: message.id,
        content: message.content,
        job: deepResearch
      })
      .from(message)
      .innerJoin(deepResearch, eq(deepResearch.toolCallId, message.toolCallId))
      .where(
        and(
          eq(message.role, 'toolResult'),
          eq(message.toolName, TOOL_NAMES.deepResearch),
          or(
            eq(deepResearch.jobStatus, 'archived'),
            eq(deepResearch.jobStatus, 'failed')
          )
        )
      )
  } catch (error) {
    logDbError('Failed to list deep research results', error)
    throw error
  }
}

/** Replaces the text of the `deep_research` tool result for one call. */
export async function setDeepResearchResultText(
  toolCallId: string,
  text: string
) {
  try {
    return await db
      .update(message)
      .set({ content: [{ type: 'text', text }] })
      .where(
        and(
          eq(message.role, 'toolResult'),
          eq(message.toolName, TOOL_NAMES.deepResearch),
          eq(message.toolCallId, toolCallId)
        )
      )
  } catch (error) {
    logDbError('Failed to update a deep research result', error)
    throw error
  }
}

export async function saveDeepResearchMessage(payload: DeepResearchMessage) {
  try {
    return await db.insert(deepResearchMessage).values(payload)
  } catch (error) {
    logDbError('Failed to save deep research message', error)
    throw error
  }
}

export async function getDeepResearchMessagesById({ id }: { id: string }) {
  try {
    const deepResearchMessages = await db
      .select()
      .from(deepResearchMessage)
      .where(eq(deepResearchMessage.deepResearchId, id))
      .orderBy(asc(deepResearchMessage.createdAt))
    return deepResearchMessages
  } catch (error) {
    logDbError('Failed to get deep research messages', error)
    throw error
  }
}

/**
 * Aggregate token usage from all assistant messages.
 * Returns per-row data so the caller can group however they want.
 */
export async function getUsageRows() {
  const rows = await db
    .select({
      model: message.model,
      provider: message.provider,
      usage: message.usage,
      createdAt: message.createdAt
    })
    .from(message)
    .where(
      and(eq(message.role, 'assistant'), sql`${message.usage} is not null`)
    )
    .orderBy(desc(message.createdAt))
  return rows
}
