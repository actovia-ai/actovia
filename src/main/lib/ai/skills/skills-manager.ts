import { readFile } from 'fs/promises'
import { join } from 'path'

import type { InstalledSkill } from '@actovia/shared/types/skills'

import { extractSkillDescription, stripFrontmatter } from './skill-markdown'
import {
  listInstalledSkills as listFromStore,
  readAgentsSkillsConfig,
  readLockfile,
  scanAgentsSkills
} from './skills-store'

/**
 * Skills integration seam — what the chat route, Philharmonic's employee loop
 * and the agent CRUD route consume. Backed by the skills.sh install store
 * (`skills-store.ts`) plus optional direct loading from `~/.agents/skills`;
 * the marketplace itself lives behind `/api/v1/skills`.
 */

/** Skills the user has installed (and any directly loaded `~/.agents/skills`), for pickers such as the agent editor. */
export function listInstalledSkills(): Promise<InstalledSkill[]> {
  return listFromStore()
}

interface ResolvedSkillEntry {
  slug: string
  installPath: string
  isActive: boolean
}

async function resolveSkillMap(): Promise<Map<string, ResolvedSkillEntry>> {
  const [lock, config] = await Promise.all([
    readLockfile(),
    readAgentsSkillsConfig()
  ])
  const entries = new Map<string, ResolvedSkillEntry>()
  for (const [slug, info] of Object.entries(lock.skills)) {
    entries.set(slug, {
      slug,
      installPath: info.installPath,
      isActive: info.isActive
    })
  }
  if (config.useDirectly) {
    const disabled = new Set(config.disabledSlugs)
    const external = await scanAgentsSkills()
    for (const skill of external) {
      if (entries.has(skill.slug)) continue
      entries.set(skill.slug, {
        slug: skill.slug,
        installPath: skill.installPath,
        isActive: !disabled.has(skill.slug)
      })
    }
  }
  return entries
}

/**
 * Reads a skill's SKILL.md into a `<skill>` block: frontmatter stripped, and
 * `$SKILL_DIR` / `${SKILL_DIR}` replaced with the absolute install path —
 * skills reference bundled scripts through that variable, but the terminal
 * tool runs raw shell with nothing pre-set, so the model needs ready-to-run
 * absolute paths. Missing or empty SKILL.md → `null` (the skill is skipped).
 */
async function renderSkillBlock(
  slug: string,
  installPath: string
): Promise<string | null> {
  try {
    const content = await readFile(join(installPath, 'SKILL.md'), 'utf-8')
    const body = stripFrontmatter(content)
      .replaceAll(/\$\{SKILL_DIR\}|\$SKILL_DIR/gu, () => installPath)
      .trim()
    return body ? `<skill name="${slug}">\n${body}\n</skill>` : null
  } catch {
    return null
  }
}

async function renderSkillsSection(
  entries: Array<{ slug: string; installPath: string }>
): Promise<string> {
  const blocks: string[] = []
  for (const { slug, installPath } of entries) {
    const block = await renderSkillBlock(slug, installPath)
    if (block) blocks.push(block)
  }
  return blocks.length > 0
    ? `\n\n<active_skills>\n${blocks.join('\n\n')}\n</active_skills>`
    : ''
}

/**
 * Prompt block for the given skill slugs (a Philharmonic agent's picks),
 * regardless of their active flag unless the caller is using the active
 * defaults. An empty string means there are no instructions to inject.
 */
export async function getSkillsContentBySlugs(
  slugs: string[],
  activeOnly = false
): Promise<string> {
  const skillMap = await resolveSkillMap()
  const entries = slugs.flatMap((slug) => {
    const info = skillMap.get(slug)
    return info && (!activeOnly || info.isActive)
      ? [{ slug, installPath: info.installPath }]
      : []
  })
  return renderSkillsSection(entries)
}

/**
 * Prompt block for every currently-active skill, bodies inline — what a
 * Philharmonic employee without picks of its own gets. Chat uses the index
 * below instead.
 */
export async function getActiveSkillsContent(): Promise<string> {
  const skillMap = await resolveSkillMap()
  const entries = [...skillMap.values()]
    .filter((info) => info.isActive)
    .map(({ slug, installPath }) => ({ slug, installPath }))
  return renderSkillsSection(entries)
}

export function skillDescription(content: string): string {
  return extractSkillDescription(content)
}

/**
 * The index the chat prompt carries: one line per active skill — slug,
 * description, the absolute path of its SKILL.md — so the model knows what
 * is installed and reads a skill's body only when a task matches. Constant
 * prompt cost however many skills are installed (the Agent Skills spec's
 * own model). Empty string when nothing is active. A skill whose SKILL.md is
 * missing or blank is left out.
 */
export async function getActiveSkillsIndex(): Promise<string> {
  const skillMap = await resolveSkillMap()
  const lines: string[] = []
  // By slug: the index is part of the system prompt, which the provider
  // caches by its exact bytes — the lockfile's order is install order.
  const entries = [...skillMap.values()].toSorted((a, b) =>
    a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0
  )
  for (const info of entries) {
    if (!info.isActive) continue
    const file = join(info.installPath, 'SKILL.md')
    let content: string
    try {
      content = await readFile(file, 'utf-8')
    } catch {
      continue
    }
    if (!stripFrontmatter(content).trim()) continue
    lines.push(`- ${info.slug}: ${skillDescription(content)} — ${file}`)
  }
  return lines.join('\n')
}
