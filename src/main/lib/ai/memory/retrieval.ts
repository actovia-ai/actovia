import type { MemoryRow } from '../../db/memory-queries'

const CANDIDATE_LIMIT = 8
const segmenter = new Intl.Segmenter(undefined, { granularity: 'word' })
const commonWords = new Set(
  `a an and are as at be by can could did do does for from had has have how i in
   is it its me my of on or our please should so tell than that the their them
   then there these they this those to us was we were what when where which who
   why will with would you your
   我 我的 我们 我們 你 你的 你们 你們 的 了 和 是 有 在 与 與 可以 什么 什麼 这个 這個 那个 那個 一下 吗 嗎 呢
   の に を は が です ます`.split(/\s+/u)
)
// Explicit personalization still gets a small candidate set when the
// question and stored entries use different words or languages.
const personalQuery =
  /\b(?:my|mine|me|about us|our|i (?:am|do|have|like|prefer|use|own))\b|我(?:的|喜[欢歡]|常用|有哪些|是[谁誰]|之前|平[时時])|(?:私|僕)(?:の|が|は)|(?:记得|記得|覚えて|覚えています)/u

function normalize(text: string): string {
  return text.normalize('NFKC').toLowerCase()
}

function words(text: string): string[] {
  return Array.from(segmenter.segment(text))
    .filter(({ isWordLike }) => isWordLike)
    .map(({ segment }) => segment)
}

function meaningful(word: string): boolean {
  return word.length > 1 && !commonWords.has(word) && /\p{Letter}/u.test(word)
}

/** Local lexical shortlist. Search full details before the model ranks the
 * resulting candidates from their bounded summaries and detail excerpts. */
export function retrieveMemoryCandidates(question: string, rows: MemoryRow[]) {
  const query = normalize(question)
  const queryWords = words(query)
  const terms = new Set(queryWords.filter(meaningful))
  const queryPhrase = ` ${queryWords.join(' ')} `
  const matches = rows.flatMap((row) => {
    const title = words(normalize(row.key))
    const titleTerms = new Set(title)
    const summary = new Set(words(normalize(row.summary)))
    const details = new Set(words(normalize(row.details.join('\n'))))
    let score = 0
    let hits = 0
    for (const term of terms) {
      const weight = titleTerms.has(term)
        ? 4
        : summary.has(term)
          ? 2
          : details.has(term)
            ? 1
            : 0
      score += weight
      if (weight) hits++
    }
    if (!score) return []

    const significantTitle = title.filter(meaningful)
    const exactTitle =
      (significantTitle.length > 1 ||
        significantTitle.some(
          (word) => word.length >= 4 || /\p{Script=Han}/u.test(word)
        )) &&
      queryPhrase.includes(` ${title.join(' ')} `)
    return [{ row, score: score + (exactTitle ? 8 : 0), hits, exactTitle }]
  })

  if (matches.length === 0) {
    // Rows arrive in last-updated order. Keep this fallback bounded even if
    // the user asks broadly what the assistant remembers about them.
    return {
      direct: undefined,
      candidates: personalQuery.test(query)
        ? rows.slice(0, CANDIDATE_LIMIT)
        : []
    }
  }

  matches.sort((a, b) => b.score - a.score || a.row.id.localeCompare(b.row.id))
  const [best] = matches
  return {
    direct:
      matches.length === 1 && (best.exactTitle || best.hits >= 2)
        ? best.row
        : undefined,
    candidates: matches.slice(0, CANDIDATE_LIMIT).map(({ row }) => row)
  }
}
