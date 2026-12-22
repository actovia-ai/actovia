import {
  parseMemoryDetail,
  type MemoryReference,
  type MemoryDetailEvidence
} from '@actovia/shared/types/memory'

import type { MemoryRow } from '../../db/memory-queries'
import { localDateStr } from '../../local-date'

/** Source ids live in the reference index, outside the text a user edits. */
export function withoutMessageId(detail: string): string {
  return detail.replace(
    /^(\[(?:User reported|Assistant replied)(?: · \d{4}-\d{2}-\d{2})?) · message [^\]]+\]/u,
    '$1]'
  )
}

/** A model may need the source id when it updates or recalls a detail. */
export function memoryDetailForModel(row: MemoryRow, index: number): string {
  const parsed = parseMemoryDetail(row.details[index])
  const evidence: Omit<MemoryDetailEvidence, 'detailIndex'> | undefined =
    row.detailEvidence?.find((item) => item.detailIndex === index) ??
    parsed.evidence
  if (!evidence) return parsed.text
  const reference = row.references?.find(
    (r) => r.detailIndex === index && r.messageId
  )
  const messageId = reference?.messageId ?? parsed.messageId
  const origin = [
    evidence.role === 'user' ? 'User reported' : 'Assistant replied',
    evidence.reportedOn ??
      (evidence.reportedAt
        ? localDateStr(new Date(evidence.reportedAt))
        : undefined),
    messageId ? `message ${messageId}` : undefined
  ]
    .filter(Boolean)
    .join(' · ')
  return `[${origin}] ${parsed.text}`
}

export function memoryReferenceLines(
  references: MemoryReference[] = []
): string {
  if (references.length === 0) return ''
  return (
    '\nSource references (internal, use to retrieve original history):\n' +
    references
      .slice(0, 24)
      .map((reference) => {
        const subject =
          reference.detailIndex === undefined
            ? 'entry'
            : `detail ${reference.detailIndex + 1}`
        return `- ${subject}: chat ${reference.chatId}${reference.messageId ? `, message ${reference.messageId}` : ''}`
      })
      .join('\n')
  )
}
