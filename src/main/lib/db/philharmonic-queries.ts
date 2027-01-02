import {
  and,
  asc,
  desc,
  eq,
  inArray,
  isNotNull,
  isNull,
  lte,
  or,
  sql
} from 'drizzle-orm'

import { db } from './db'
import {
  agent,
  agentMemory,
  conversationMessage,
  task,
  taskExecution,
  taskExecutionEvent,
  type Task
} from './schema'

/** Saved employee tool results for the Group's files/tools/sources panel. */
export async function getConversationToolResults(conversationId: string) {
  return db
    .select({
      id: taskExecutionEvent.id,
      messageId: sql<
        string | null
      >`(select ${conversationMessage.id} from ${conversationMessage} where ${conversationMessage.taskId} = ${task.id} order by ${conversationMessage.createdAt} desc limit 1)`,
      payload: taskExecutionEvent.payload,
      createdAt: taskExecutionEvent.createdAt
    })
    .from(taskExecutionEvent)
    .innerJoin(
      taskExecution,
      eq(taskExecution.id, taskExecutionEvent.executionId)
    )
    .innerJoin(task, eq(task.id, taskExecution.taskId))
    .where(
      and(
        eq(task.conversationId, conversationId),
        eq(taskExecutionEvent.eventType, 'tool_end')
      )
    )
    .orderBy(desc(taskExecutionEvent.createdAt))
    .limit(2000)
}

// ─── Agent CRUD ─────────────────────────────────────────────────────────────

export async function getAllAgents() {
  return db.select().from(agent).orderBy(asc(agent.createdAt))
}

export async function getAgentById(id: string) {
  const [result] = await db.select().from(agent).where(eq(agent.id, id))
  return result
}

export async function createAgent(data: typeof agent.$inferInsert) {
  const [result] = await db.insert(agent).values(data).returning()
  return result
}

export async function updateAgent(
  id: string,
  data: Partial<typeof agent.$inferInsert>
) {
  const [result] = await db
    .update(agent)
    .set({ ...data, updatedAt: new Date() })
    .where(eq(agent.id, id))
    .returning()
  return result
}

export async function deleteAgent(id: string) {
  return db.delete(agent).where(eq(agent.id, id))
}

export async function getActiveAgents() {
  return db
    .select()
    .from(agent)
    .where(eq(agent.isActive, true))
    .orderBy(asc(agent.createdAt))
}

// ─── Agent Memory ───────────────────────────────────────────────────────────

/**
 * Read an agent's memories.
 *
 * - When `conversationId` is provided, returns rows from that Group plus
 *   PM-reviewed employee experience (`conversationId IS NULL`).
 * - When omitted, returns every row for the Workforce inspection view.
 */
export async function getAgentMemories(
  agentId: string,
  conversationId?: string
) {
  if (conversationId) {
    const [groupMemories, employeeExperience] = await Promise.all([
      db
        .select()
        .from(agentMemory)
        .where(
          and(
            eq(agentMemory.agentId, agentId),
            eq(agentMemory.conversationId, conversationId),
            eq(agentMemory.isActive, true)
          )
        )
        .orderBy(desc(agentMemory.createdAt))
        .limit(12),
      db
        .select()
        .from(agentMemory)
        .where(
          and(
            eq(agentMemory.agentId, agentId),
            isNull(agentMemory.conversationId),
            eq(agentMemory.isActive, true)
          )
        )
        .orderBy(desc(agentMemory.createdAt))
        .limit(12)
    ])
    return [...groupMemories, ...employeeExperience].sort(
      (a, b) => b.createdAt.getTime() - a.createdAt.getTime()
    )
  }

  return db
    .select()
    .from(agentMemory)
    .where(eq(agentMemory.agentId, agentId))
    .orderBy(desc(agentMemory.createdAt))
}

export async function createAgentMemory(data: typeof agentMemory.$inferInsert) {
  const [result] = await db.insert(agentMemory).values(data).returning()
  return result
}

export async function getEmployeeExperience(agentId: string, taskId: string) {
  const [result] = await db
    .select({ id: agentMemory.id })
    .from(agentMemory)
    .where(
      and(
        eq(agentMemory.agentId, agentId),
        eq(agentMemory.key, `reviewed-task:${taskId}`),
        isNull(agentMemory.conversationId)
      )
    )
    .limit(1)
  return result
}

export async function createEmployeeExperience(
  data: typeof agentMemory.$inferInsert
) {
  const [result] = await db
    .insert(agentMemory)
    .values(data)
    .onConflictDoNothing()
    .returning()
  return result
}

// ─── Task CRUD ──────────────────────────────────────────────────────────────

export async function getAllTasks() {
  // Only return top-level tasks (no parentTaskId) — child tasks (cron instances, delegated sub-tasks) are excluded
  return db
    .select()
    .from(task)
    .where(isNull(task.parentTaskId))
    .orderBy(desc(task.createdAt))
}

export async function getChildTasksByParentId(parentTaskId: string) {
  return db
    .select()
    .from(task)
    .where(eq(task.parentTaskId, parentTaskId))
    .orderBy(desc(task.createdAt))
}

/**
 * All cron (recurring) task rows, regardless of status. Used by
 * `initScheduler()` to re-register pending jobs on process restart; the caller
 * checks status so cancelled/completed/failed rows are never re-armed.
 */
export async function getCronTasks() {
  return db.select().from(task).where(isNotNull(task.cronExpression))
}

/** Manageable recurring tasks, including failures awaiting recovery. */
export async function getActiveCronTasks() {
  return db
    .select()
    .from(task)
    .where(
      and(
        isNotNull(task.cronExpression),
        inArray(task.status, ['pending', 'running', 'failed'])
      )
    )
}

/** Pending/running/failed one-off tasks, soonest first, for the manager. */
export async function getUpcomingOneOffTasks() {
  return db
    .select()
    .from(task)
    .where(
      and(
        inArray(task.status, ['pending', 'running', 'failed']),
        isNotNull(task.runAt),
        isNull(task.cronExpression)
      )
    )
    .orderBy(asc(task.runAt))
}

/** Deadlines are normalized to UTC ISO strings at save time. Check the
 * current value in the update itself so a concurrent edit/cancel wins. */
export function archiveExpiredChatSchedules(now = new Date()) {
  return db
    .update(task)
    .set({ status: 'completed', completedAt: now, updatedAt: now })
    .where(
      and(
        isNull(task.conversationId),
        isNotNull(task.cronExpression),
        eq(task.status, 'pending'),
        sql`${task.input}->>'kind' = 'chat-schedule'`,
        sql`${task.input}->>'endsAt' <= ${now.toISOString()}`
      )
    )
    .returning({ id: task.id })
}

/** Terminal schedules only. PM wake-ups are internal timers, not user schedules. */
export async function getArchivedSchedules() {
  return db
    .select({
      id: task.id,
      conversationId: task.conversationId,
      title: task.title,
      description: task.description,
      input: task.input,
      status: task.status,
      priority: task.priority,
      cronExpression: task.cronExpression,
      runAt: task.runAt,
      lastRunAt: task.lastRunAt,
      lastRunStatus: task.lastRunStatus,
      createdAt: task.createdAt,
      updatedAt: task.updatedAt
    })
    .from(task)
    .where(
      and(
        inArray(task.status, ['completed', 'cancelled']),
        or(isNotNull(task.cronExpression), isNotNull(task.runAt)),
        sql`coalesce(${task.input}->>'kind', '') not in ('watch', 'quota-wait')`
      )
    )
    .orderBy(desc(task.updatedAt), desc(task.id))
}

/** Pending one-off tasks whose runAt has passed and haven't fired yet. */
export async function getDueOneOffTasks() {
  return db
    .select()
    .from(task)
    .where(
      and(
        eq(task.status, 'pending'),
        isNull(task.cronExpression),
        isNotNull(task.runAt),
        lte(task.runAt, new Date())
      )
    )
}

export async function getTaskById(id: string) {
  const [result] = await db.select().from(task).where(eq(task.id, id))
  return result
}

export async function getTasksByStatus(statuses: string[]) {
  return db
    .select()
    .from(task)
    .where(inArray(task.status, statuses as Task['status'][]))
    .orderBy(desc(task.createdAt))
}

export async function createTask(data: typeof task.$inferInsert) {
  const [result] = await db.insert(task).values(data).returning()
  return result
}

export async function updateTask(
  id: string,
  data: Partial<typeof task.$inferInsert>,
  expectedStatus?: Task['status']
) {
  const [result] = await db
    .update(task)
    .set({ ...data, updatedAt: new Date() })
    .where(
      and(
        eq(task.id, id),
        expectedStatus ? eq(task.status, expectedStatus) : undefined
      )
    )
    .returning()
  return result
}

/** Do not overwrite a task claimed for execution or adopted by another Chat. */
export async function updateChatScheduledTask(
  id: string,
  owner: string,
  data: Partial<typeof task.$inferInsert>,
  deleting = false
) {
  const [row] = await db
    .update(task)
    .set({ ...data, updatedAt: new Date() })
    .where(
      and(
        eq(task.id, id),
        isNull(task.conversationId),
        sql`${task.input}->>'kind' = 'chat-schedule'`,
        sql`${task.input}->>'chatId' = ${owner}`,
        inArray(
          task.status,
          deleting ? ['pending', 'failed', 'running'] : ['pending', 'failed']
        )
      )
    )
    .returning()
  return row
}

export async function restoreChatScheduledTask(id: string, owner: string) {
  const [row] = await db
    .update(task)
    .set({ status: 'pending', updatedAt: new Date() })
    .where(
      and(
        eq(task.id, id),
        isNull(task.conversationId),
        sql`${task.input}->>'kind' = 'chat-schedule'`,
        sql`${task.input}->>'chatId' = ${owner}`,
        eq(task.status, 'cancelled'),
        or(isNotNull(task.cronExpression), isNotNull(task.runAt))
      )
    )
    .returning()
  return row
}

/**
 * Conditionally claims a pending one-off task by flipping it to 'running' —
 * only if it's still 'pending'. Returns the updated row on success, or
 * undefined if another sweep already claimed it first (no row matched).
 */
export async function claimOneOffTask(id: string) {
  const [result] = await db
    .update(task)
    .set({ status: 'running', updatedAt: new Date() })
    .where(and(eq(task.id, id), eq(task.status, 'pending')))
    .returning()
  return result
}

/** Bump retryCount by 1 and return the new value. Used by execution-engine
 * on each backoff before re-entering runEmployeeLoop. */
export async function incrementTaskRetryCount(id: string): Promise<number> {
  const [row] = await db
    .update(task)
    .set({
      retryCount: sql`${task.retryCount} + 1`,
      updatedAt: new Date()
    })
    .where(eq(task.id, id))
    .returning({ retryCount: task.retryCount })
  return row?.retryCount ?? 0
}

// ─── Task Execution ─────────────────────────────────────────────────────────

export async function createTaskExecution(
  data: typeof taskExecution.$inferInsert
) {
  const [result] = await db.insert(taskExecution).values(data).returning()
  return result
}

export async function updateTaskExecution(
  id: string,
  data: Partial<typeof taskExecution.$inferInsert>
) {
  const [result] = await db
    .update(taskExecution)
    .set(data)
    .where(eq(taskExecution.id, id))
    .returning()
  return result
}

export async function getExecutionsByTaskId(taskId: string) {
  return db
    .select()
    .from(taskExecution)
    .where(eq(taskExecution.taskId, taskId))
    .orderBy(desc(taskExecution.startedAt))
}

// ─── Task Execution Events ──────────────────────────────────────────────────

export async function createTaskExecutionEvent(
  data: typeof taskExecutionEvent.$inferInsert
) {
  const [result] = await db.insert(taskExecutionEvent).values(data).returning()
  return result
}

export async function getEventsByExecutionId(executionId: string) {
  return db
    .select()
    .from(taskExecutionEvent)
    .where(eq(taskExecutionEvent.executionId, executionId))
    .orderBy(asc(taskExecutionEvent.createdAt))
}

/** One-time cleanup: tasks stuck in waiting_for_user → failed */
export async function cleanupStaleWaitingTasks() {
  await db
    .update(task)
    .set({ status: 'failed', updatedAt: new Date() })
    .where(eq(task.status, 'waiting_for_user'))
}

/**
 * One-time cleanup: one-off tasks stuck in `running` → `failed`.
 *
 * `running` is only ever set by `claimOneOffTask()`'s compare-and-swap and
 * cleared once execution finishes (to `completed` or `failed`). A task still
 * `running` at startup means the previous process died mid-execution —
 * reconciled to `failed` (not reset to `pending`) since a crash mid-run may
 * have left partial side effects, and silently auto-retrying risks
 * duplicating work. Matches `cleanupStaleWaitingTasks()`'s precedent.
 */
export async function cleanupStaleRunningTasks() {
  await db
    .update(task)
    .set({ status: 'failed', updatedAt: new Date() })
    .where(eq(task.status, 'running'))
}

// MCP Server queries moved to mcp-queries.ts
export {
  createMcpServer,
  deleteMcpServer,
  getAllMcpServers,
  getMcpServerById,
  getMcpServersByNames,
  updateMcpServer
} from './mcp-queries'
