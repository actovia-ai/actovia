import { type Dirent, existsSync } from 'fs'
import {
  cp,
  mkdir,
  readdir,
  readFile,
  rename,
  rm,
  stat,
  writeFile
} from 'fs/promises'
import { isAbsolute, join, relative, resolve, sep } from 'path'

import type {
  AgentsSkillsConfigPatch,
  AgentsSkillsStatus,
  InstalledSkill,
  MergeAgentsSkillsRequest,
  MergeAgentsSkillsResult,
  SkillDetail,
  SkillFile,
  SkillsLockfile
} from '@actovia/shared/types/skills'

import { getAgentsSkillsDir, getSkillsDir } from '../../paths'
import {
  extractSkillDescription,
  parseDisplayNameFromContent
} from './skill-markdown'

/**
 * On-disk skill store: `<skillsDir>/<slug>/…` plus `<skillsDir>/.lock.json`.
 * Same layout and lockfile shape as actovia-cli's `skills-store.ts`, so a
 * skill installed by either is visible to both. `skillsDir` is a parameter
 * (defaulting to `~/.actovia/skills`) so tests run against a temp dir.
 *
 * Also handles detecting, directly loading, and merging skills from the shared
 * `~/.agents/skills` directory (`npx skills` / coding-agent ecosystem).
 */

const LOCK_FILE = '.lock.json'
const AGENTS_CONFIG_FILE = '.agents-config.json'
const AGENTS_LOCK_FILE = '.skill-lock.json'

const RM_OPTIONS = {
  recursive: true,
  force: true,
  maxRetries: 3,
  retryDelay: 100
} as const

export interface AgentsSkillsConfig {
  useDirectly: boolean
  promptDismissed: boolean
  disabledSlugs: string[]
}

export interface ScannedAgentsSkill {
  slug: string
  displayName: string
  description: string
  installPath: string
  version: string
  installedAt: number
}

interface AgentsExternalLockEntry {
  source?: string
  sourceType?: string
  skillFolderHash?: string
  installedAt?: string
}

interface AgentsExternalLockfile {
  skills?: Record<string, AgentsExternalLockEntry>
}

function lockfilePath(skillsDir: string): string {
  return join(skillsDir, LOCK_FILE)
}

function agentsConfigPath(skillsDir: string): string {
  return join(skillsDir, AGENTS_CONFIG_FILE)
}

function isValidSkillSlug(slug: string): boolean {
  return (
    slug.length > 0 &&
    slug !== '.' &&
    slug !== '..' &&
    !slug.startsWith('.') &&
    !slug.includes('/') &&
    !slug.includes('\\') &&
    !slug.includes('\0')
  )
}

/** A registry payload could name `../../etc/x` — never write outside the slug dir. */
function resolveSafeFilePath(skillDir: string, filePath: string): string {
  const root = resolve(skillDir)
  const target = resolve(skillDir, filePath)
  const rel = relative(root, target)
  if (rel === '..' || rel.startsWith(`..${sep}`) || isAbsolute(rel)) {
    throw new Error(
      `Refusing to write outside the skill directory: ${filePath}`
    )
  }
  return target
}

async function isDirectoryEntry(
  entry: Dirent,
  fullPath: string
): Promise<boolean> {
  if (entry.isDirectory()) return true
  if (entry.isSymbolicLink()) {
    try {
      return (await stat(fullPath)).isDirectory()
    } catch {
      return false
    }
  }
  return false
}

export async function readLockfile(
  skillsDir = getSkillsDir()
): Promise<SkillsLockfile> {
  try {
    const raw = await readFile(lockfilePath(skillsDir), 'utf-8')
    const parsed = JSON.parse(raw) as Partial<SkillsLockfile>
    return { skills: parsed.skills ?? {} }
  } catch {
    return { skills: {} }
  }
}

export async function writeLockfile(
  lock: SkillsLockfile,
  skillsDir = getSkillsDir()
): Promise<void> {
  await mkdir(skillsDir, { recursive: true })
  await writeFile(
    lockfilePath(skillsDir),
    JSON.stringify(lock, null, 2),
    'utf-8'
  )
}

export async function readAgentsSkillsConfig(
  skillsDir = getSkillsDir()
): Promise<AgentsSkillsConfig> {
  try {
    const raw = await readFile(agentsConfigPath(skillsDir), 'utf-8')
    const parsed = JSON.parse(raw) as Partial<AgentsSkillsConfig>
    return {
      useDirectly: Boolean(parsed.useDirectly),
      promptDismissed: Boolean(parsed.promptDismissed),
      disabledSlugs: Array.isArray(parsed.disabledSlugs)
        ? parsed.disabledSlugs.filter((s): s is string => typeof s === 'string')
        : []
    }
  } catch {
    return { useDirectly: false, promptDismissed: false, disabledSlugs: [] }
  }
}

export async function writeAgentsSkillsConfig(
  config: AgentsSkillsConfig,
  skillsDir = getSkillsDir()
): Promise<void> {
  await mkdir(skillsDir, { recursive: true })
  await writeFile(
    agentsConfigPath(skillsDir),
    JSON.stringify(config, null, 2),
    'utf-8'
  )
}

export async function updateAgentsSkillsConfig(
  patch: AgentsSkillsConfigPatch,
  skillsDir = getSkillsDir(),
  agentsDir = getAgentsSkillsDir()
): Promise<AgentsSkillsStatus> {
  const current = await readAgentsSkillsConfig(skillsDir)
  const next: AgentsSkillsConfig = {
    useDirectly: patch.useDirectly ?? current.useDirectly,
    promptDismissed: patch.promptDismissed ?? current.promptDismissed,
    disabledSlugs: current.disabledSlugs
  }
  await writeAgentsSkillsConfig(next, skillsDir)
  return getAgentsSkillsStatus(skillsDir, agentsDir)
}

async function readExternalAgentsLockfile(
  agentsDir: string
): Promise<Record<string, AgentsExternalLockEntry>> {
  try {
    const raw = await readFile(join(agentsDir, '..', AGENTS_LOCK_FILE), 'utf-8')
    const parsed = JSON.parse(raw) as AgentsExternalLockfile
    return parsed.skills ?? {}
  } catch {
    return {}
  }
}

/**
 * Scans `~/.agents/skills` for valid skill subdirectories (including symlinks
 * and Windows directory junctions) containing a readable `SKILL.md` file.
 */
export async function scanAgentsSkills(
  agentsDir = getAgentsSkillsDir()
): Promise<ScannedAgentsSkill[]> {
  try {
    const dirStat = await stat(agentsDir)
    if (!dirStat.isDirectory()) return []
  } catch {
    return []
  }

  let entries: Dirent[]
  try {
    entries = await readdir(agentsDir, { withFileTypes: true })
  } catch {
    return []
  }

  const externalLock = await readExternalAgentsLockfile(agentsDir)
  const sorted = entries.toSorted((a, b) =>
    a.name < b.name ? -1 : a.name > b.name ? 1 : 0
  )

  const skills: ScannedAgentsSkill[] = []
  for (const entry of sorted) {
    if (!isValidSkillSlug(entry.name)) continue
    const skillPath = join(agentsDir, entry.name)
    if (!(await isDirectoryEntry(entry, skillPath))) continue

    const skillMdPath = join(skillPath, 'SKILL.md')
    try {
      const mdStat = await stat(skillMdPath)
      if (!mdStat.isFile()) continue
      const content = await readFile(skillMdPath, 'utf-8')
      const lockEntry = externalLock[entry.name]
      const parsedTime = lockEntry?.installedAt
        ? Date.parse(lockEntry.installedAt)
        : Number.NaN
      skills.push({
        slug: entry.name,
        displayName: parseDisplayNameFromContent(content, entry.name),
        description: extractSkillDescription(content),
        installPath: skillPath,
        version: lockEntry?.skillFolderHash?.slice(0, 12) || 'local',
        installedAt: Number.isNaN(parsedTime)
          ? Math.round(mdStat.mtimeMs)
          : parsedTime
      })
    } catch {
      // Unreadable skill directory or missing SKILL.md — skip gracefully.
    }
  }
  return skills
}

export async function getAgentsSkillsStatus(
  skillsDir = getSkillsDir(),
  agentsDir = getAgentsSkillsDir()
): Promise<AgentsSkillsStatus> {
  const [lock, config, scanned] = await Promise.all([
    readLockfile(skillsDir),
    readAgentsSkillsConfig(skillsDir),
    scanAgentsSkills(agentsDir)
  ])

  const skills = scanned.map((s) => ({
    slug: s.slug,
    displayName: s.displayName,
    description: s.description,
    alreadyInActovia: Boolean(lock.skills[s.slug])
  }))
  const newCount = skills.filter((s) => !s.alreadyInActovia).length

  return {
    agentsDir,
    actoviaDir: skillsDir,
    detected: skills.length > 0,
    skills,
    newCount,
    conflictCount: skills.length - newCount,
    useDirectly: config.useDirectly,
    promptDismissed: config.promptDismissed
  }
}

/**
 * Copies selected (or all) skills from `~/.agents/skills` into `~/.actovia/skills`
 * and registers them in `.lock.json`. Uses `dereference: true` so symlinks and
 * Windows junctions materialize cleanly as self-contained directories.
 */
export async function mergeAgentsSkills(
  request: MergeAgentsSkillsRequest,
  skillsDir = getSkillsDir(),
  agentsDir = getAgentsSkillsDir()
): Promise<MergeAgentsSkillsResult> {
  const scanned = await scanAgentsSkills(agentsDir)
  const slugFilter =
    request.slugs && request.slugs.length > 0 ? new Set(request.slugs) : null
  const targets = slugFilter
    ? scanned.filter((s) => slugFilter.has(s.slug))
    : scanned

  const lock = await readLockfile(skillsDir)
  await mkdir(skillsDir, { recursive: true })

  const merged: string[] = []
  const skipped: string[] = []
  const failed: Array<{ slug: string; error: string }> = []

  for (const skill of targets) {
    if (!isValidSkillSlug(skill.slug)) {
      failed.push({ slug: skill.slug, error: 'Invalid skill slug' })
      continue
    }
    const existing = lock.skills[skill.slug]
    if (existing && request.conflictStrategy === 'skip') {
      skipped.push(skill.slug)
      continue
    }

    const destDir = resolveSafeFilePath(skillsDir, skill.slug)
    const stagingDir = join(
      skillsDir,
      `.merging-${skill.slug}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
    )
    try {
      await cp(skill.installPath, stagingDir, {
        recursive: true,
        dereference: true
      })
      await rm(destDir, RM_OPTIONS)
      await rename(stagingDir, destDir)

      lock.skills[skill.slug] = {
        displayName: skill.displayName,
        version: skill.version,
        isActive: existing?.isActive ?? true,
        installPath: destDir,
        installedAt: skill.installedAt || Date.now(),
        source: 'agents-skills'
      }
      merged.push(skill.slug)
    } catch (err) {
      await rm(stagingDir, RM_OPTIONS).catch(() => {})
      failed.push({
        slug: skill.slug,
        error: err instanceof Error ? err.message : String(err)
      })
    }
  }

  if (merged.length > 0) {
    await writeLockfile(lock, skillsDir)
  }
  return { merged, skipped, failed }
}

/** `name:` from SKILL.md's frontmatter, else the slug. */
export function parseDisplayName(files: SkillFile[], fallback: string): string {
  const skillMd = files.find((f) => f.path === 'SKILL.md')
  if (!skillMd) return fallback
  return parseDisplayNameFromContent(skillMd.contents, fallback)
}

/**
 * Writes the skill's files, then records it in the lockfile — files first so
 * a crash mid-install never leaves a lockfile entry pointing at a partial
 * directory. Re-installing replaces the directory wholesale.
 */
export async function installSkill(
  detail: SkillDetail,
  skillsDir = getSkillsDir()
): Promise<InstalledSkill> {
  if (!isValidSkillSlug(detail.slug)) {
    throw new Error(`Invalid skill slug: ${detail.slug}`)
  }
  const skillDir = resolveSafeFilePath(skillsDir, detail.slug)
  await rm(skillDir, RM_OPTIONS)
  await mkdir(skillDir, { recursive: true })

  for (const file of detail.files) {
    const target = resolveSafeFilePath(skillDir, file.path)
    await mkdir(join(target, '..'), { recursive: true })
    await writeFile(target, file.contents, 'utf-8')
  }

  const lock = await readLockfile(skillsDir)
  const entry: Omit<InstalledSkill, 'slug'> = {
    displayName: parseDisplayName(detail.files, detail.slug),
    // skills.sh has no semver per skill; its content hash is the version.
    version: detail.hash.slice(0, 12),
    isActive: true,
    installPath: skillDir,
    installedAt: Date.now(),
    source: 'skills.sh',
    registryId: detail.id
  }
  lock.skills[detail.slug] = entry
  await writeLockfile(lock, skillsDir)
  return { slug: detail.slug, ...entry, origin: 'actovia' }
}

export async function uninstallSkill(
  slug: string,
  skillsDir = getSkillsDir()
): Promise<void> {
  const lock = await readLockfile(skillsDir)
  const entry = lock.skills[slug]
  if (!entry) return
  if (existsSync(entry.installPath)) {
    await rm(entry.installPath, RM_OPTIONS)
  }
  delete lock.skills[slug]
  await writeLockfile(lock, skillsDir)
}

export async function toggleSkillActive(
  slug: string,
  isActive: boolean,
  skillsDir = getSkillsDir(),
  agentsDir = getAgentsSkillsDir()
): Promise<void> {
  const lock = await readLockfile(skillsDir)
  const entry = lock.skills[slug]
  if (entry) {
    entry.isActive = isActive
    await writeLockfile(lock, skillsDir)
    return
  }

  const config = await readAgentsSkillsConfig(skillsDir)
  if (!config.useDirectly) return
  const scanned = await scanAgentsSkills(agentsDir)
  if (!scanned.some((s) => s.slug === slug)) return

  const disabled = new Set(config.disabledSlugs)
  if (isActive) disabled.delete(slug)
  else disabled.add(slug)
  await writeAgentsSkillsConfig(
    { ...config, disabledSlugs: [...disabled].toSorted() },
    skillsDir
  )
}

export async function listInstalledSkills(
  skillsDir = getSkillsDir(),
  agentsDir = getAgentsSkillsDir()
): Promise<InstalledSkill[]> {
  const [lock, config] = await Promise.all([
    readLockfile(skillsDir),
    readAgentsSkillsConfig(skillsDir)
  ])
  const list: InstalledSkill[] = Object.entries(lock.skills).map(
    ([slug, info]) => ({
      slug,
      ...info,
      origin: 'actovia'
    })
  )

  if (!config.useDirectly) return list

  const disabled = new Set(config.disabledSlugs)
  const scanned = await scanAgentsSkills(agentsDir)
  for (const skill of scanned) {
    if (lock.skills[skill.slug]) continue
    list.push({
      slug: skill.slug,
      displayName: skill.displayName,
      version: skill.version,
      isActive: !disabled.has(skill.slug),
      installPath: skill.installPath,
      installedAt: skill.installedAt,
      source: 'agents-skills',
      origin: 'agents'
    })
  }
  return list
}
