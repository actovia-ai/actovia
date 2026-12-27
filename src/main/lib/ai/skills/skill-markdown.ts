/** The longest a skill's one-line description gets in the prompt. */
const MAX_DESCRIPTION_CHARS = 500

/** Strips an optional UTF-8 BOM and normalizes CRLF/CR to LF (Windows safety). */
export function normalizeLineEndings(text: string): string {
  return text.replace(/^\uFEFF/u, '').replaceAll(/\r\n?/gu, '\n')
}

export function stripFrontmatter(content: string): string {
  return normalizeLineEndings(content).replace(/^---[\s\S]*?---\n?/u, '')
}

/** `name:` from SKILL.md's YAML frontmatter, else the fallback slug. */
export function parseDisplayNameFromContent(
  content: string,
  fallback: string
): string {
  const normalized = normalizeLineEndings(content)
  const fm = /^---\n([\s\S]*?)\n---/u.exec(normalized)
  if (!fm) return fallback
  const match = /^name:[ \t]*(.+)$/mu.exec(fm[1])
  const raw = match?.[1]
    ?.trim()
    .replace(/^(["'])(.*)\1$/u, '$2')
    .trim()
  return raw || fallback
}

function clip(text: string): string {
  return text.length > MAX_DESCRIPTION_CHARS
    ? `${text.slice(0, MAX_DESCRIPTION_CHARS - 1)}…`
    : text
}

function readBlockScalar(fmBody: string, afterMatchIndex: number): string {
  const rest = fmBody.slice(afterMatchIndex).split('\n')
  const block: string[] = []
  for (const line of rest) {
    if (/^[ \t]+\S/u.test(line)) block.push(line.trim())
    else if (line.trim() === '') continue
    else break
  }
  return block.join(' ')
}

/**
 * A skill's `description` from its SKILL.md frontmatter — the Agent Skills
 * spec's "when to use this" field — folded onto one line. Handles the plain
 * `description: text`, quoted, and the `>` / `|` block forms. Without one,
 * the body's first paragraph (after any heading) stands in.
 */
export function extractSkillDescription(content: string): string {
  const normalized = normalizeLineEndings(content)
  const fm = /^---\n([\s\S]*?)\n---/u.exec(normalized)
  if (fm) {
    const m = /^description:[ \t]*(.*)$/mu.exec(fm[1])
    if (m) {
      let text = m[1].trim()
      if (text === '>' || text === '|' || text === '>-' || text === '|-') {
        text = readBlockScalar(fm[1], m.index + m[0].length)
      }
      text = text.replace(/^(["'])(.*)\1$/u, '$2')
      if (text) return clip(text)
    }
  }
  const body = normalized.replace(/^---[\s\S]*?---\n?/u, '')
  const paragraph = body
    .split(/\n\s*\n/u)
    .map((p) => p.trim())
    .find((p) => p && !p.startsWith('#'))
  return clip((paragraph ?? '').replaceAll(/\s+/gu, ' '))
}
