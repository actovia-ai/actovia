/** A memory entry's durable classification — set once at creation. */
export type MemorySection = 'profile' | 'topic' | 'person'

/** Internal provenance for a memory piece and, when known, its exact bullet. */
export interface MemoryReference {
  chatId: string
  messageId?: string
  detailIndex?: number
}

/** Provenance that survives independently of the original chat. */
export interface MemoryDetailEvidence {
  detailIndex: number
  role: 'user' | 'assistant'
  reportedOn?: string
  reportedAt?: string
}

/** A memory affected when the user deletes one of its source chats. */
export interface LinkedMemory {
  id: string
  key: string
  shared: boolean
}

/** A memory entry's field values at a point in time, independent of its id —
 *  what `MemoryChange.before` / `.after` and undo compare and restore. */
export interface MemorySnapshot {
  section: MemorySection
  key: string
  summary: string
  details: string[]
  detailEvidence?: MemoryDetailEvidence[]
  isActive: boolean
  references?: MemoryReference[]
}

/** One create/update/delete the instruction engine applied. `before` is
 *  `null` for a create, `after` is `null` for a delete — the shape undo
 *  reverses. */
export interface MemoryChange {
  op: 'create' | 'update' | 'delete'
  id: string
  before: MemorySnapshot | null
  after: MemorySnapshot | null
}

/** `runMemoryInstruction`'s result: `applied` is `changes.length`. */
export interface MemoryInstructionResult {
  applied: number
  changes: MemoryChange[]
  unchangedReason?: 'already_saved' | 'no_change_requested'
}

/** A memory entry as a run used it — its own copy of the title/section
 *  (`memory_usage_log.key`/`.section`), kept even after the entry itself is
 *  later edited or deleted. What `ChatSseEvent`'s `memories_used` carries and
 *  `GET /api/v1/memory/usage` returns, grouped by run id. */
export interface UsedMemory {
  id: string
  key: string
  section: MemorySection
}

/** Decode the provenance annotation stored by releases before structured evidence. */
export function parseMemoryDetail(detail: string) {
  const match =
    /^\[(User reported|Assistant replied)(?: · (\d{4}-\d{2}-\d{2}))?(?: · message ([^\]]+))?\]\s*/u.exec(
      detail
    )
  if (!match) return { text: detail }
  const role: MemoryDetailEvidence['role'] =
    match[1] === 'User reported' ? 'user' : 'assistant'
  return {
    text: detail.slice(match[0].length),
    evidence: { role, ...(match[2] ? { reportedOn: match[2] } : {}) },
    messageId: match[3]
  }
}

/** Normalize legacy input without losing the date or author of a report. */
export function normalizeMemoryDetails(
  details: string[],
  evidence: MemoryDetailEvidence[] = []
): { details: string[]; detailEvidence: MemoryDetailEvidence[] } {
  const parsed = details.map(parseMemoryDetail)
  return {
    details: parsed.map((detail) => detail.text),
    detailEvidence: parsed.flatMap((detail, detailIndex) => {
      const origin =
        evidence.find((item) => item.detailIndex === detailIndex) ??
        detail.evidence
      return origin ? [{ ...origin, detailIndex }] : []
    })
  }
}

/** Old chat tool results may still store the original annotated snapshots. */
export function normalizeMemorySnapshot(
  snapshot: MemorySnapshot | null
): MemorySnapshot | null {
  if (!snapshot) return null
  const { detailEvidence: evidence, ...fields } = snapshot
  const { details, detailEvidence } = normalizeMemoryDetails(
    fields.details,
    evidence
  )
  return {
    ...fields,
    details,
    ...(detailEvidence.length ? { detailEvidence } : {})
  }
}

/** A legacy tool snapshot predates evidence recovered from its source links. */
export function memorySnapshotForComparison(
  current: MemorySnapshot | null,
  expected: MemorySnapshot | null
): MemorySnapshot | null {
  const normalized = normalizeMemorySnapshot(current)
  if (!normalized || !expected || expected.detailEvidence !== undefined)
    return normalized
  const prior = normalizeMemorySnapshot(expected)
  const { detailEvidence, ...fields } = normalized
  const retained = (detailEvidence ?? []).filter(
    (item) =>
      prior?.detailEvidence?.some(
        (old) => old.detailIndex === item.detailIndex
      ) || !item.reportedAt
  )
  return { ...fields, ...(retained.length ? { detailEvidence: retained } : {}) }
}

/** Match repeated identical bullets by occurrence, preserving their own provenance. */
export function remappedDetailIndex(
  previous: string[],
  next: string[],
  index: number
): number {
  const text = previous[index]
  if (text === undefined) return -1
  const occurrence = previous
    .slice(0, index)
    .filter((value) => value === text).length
  return (
    next.flatMap((value, i) => (value === text ? [i] : []))[occurrence] ?? -1
  )
}
