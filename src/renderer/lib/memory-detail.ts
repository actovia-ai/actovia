/** Provenance is stored for recall, but does not belong in editable prose. */
export function displayMemoryDetail(detail: string): string {
  return detail.replace(
    /^\[(?:User reported|Assistant replied)(?: · \d{4}-\d{2}-\d{2})?(?: · message [^\]]+)?\]\s*/u,
    ''
  )
}
