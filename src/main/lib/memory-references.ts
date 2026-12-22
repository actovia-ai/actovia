import {
  remappedDetailIndex,
  type MemoryReference
} from '@actovia/shared/types/memory'

/** Retain a reference only for an unchanged bullet when details are edited. */
export function remapMemoryReferences(
  original: { details: string[]; references?: MemoryReference[] },
  details: string[],
  keepSummary = true
): MemoryReference[] {
  return (original.references ?? []).flatMap((reference) => {
    if (reference.detailIndex === undefined)
      return keepSummary ? [reference] : []
    const index = remappedDetailIndex(
      original.details,
      details,
      reference.detailIndex
    )
    return index < 0 ? [] : [{ ...reference, detailIndex: index }]
  })
}
