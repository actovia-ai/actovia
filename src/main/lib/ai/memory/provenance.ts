import type { MemoryReference } from '@actovia/shared/types/memory'

import type { MemoryRow } from '../../db/memory-queries'

/** Source ids live in the reference index, outside the text a user edits. */
export function withoutMessageId(detail: string): string {
  return detail.replace(
    /^(\[(?:User reported|Assistant replied)(?: · \d{4}-\d{2}-\d{2})?) · message [^\]]+\]/u,
    '$1]'
  )
}

/** A model may need the source id when it updates or recalls a detail. */
export function memoryDetailForModel(row: MemoryRow, index: number): string {
  const detail = row.details[index]
  const reference = row.references?.find(
    (r) => r.detailIndex === index && r.messageId
  )
  if (!reference?.messageId) return detail
  return withoutMessageId(detail).replace(
    /^(\[(?:User reported|Assistant replied)(?: · \d{4}-\d{2}-\d{2})?)\]/u,
    `$1 · message ${reference.messageId}]`
  )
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
