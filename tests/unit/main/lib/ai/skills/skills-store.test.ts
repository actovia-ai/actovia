// src/main/lib/ai/skills/skills-store.ts
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync
} from 'fs'
import { tmpdir } from 'os'
import { join } from 'path'

import type { SkillDetail } from '@actovia/shared/types/skills'
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('electron', () => ({ app: { getPath: () => '/tmp' } }))

const root = mkdtempSync(join(tmpdir(), 'actovia-skills-store-'))
let skillsDir: string
let agentsDir: string

const detail: SkillDetail = {
  id: 'acme/tools/hello',
  source: 'acme/tools',
  slug: 'hello',
  installs: 42,
  hash: 'abcdef0123456789abcdef',
  files: [
    { path: 'SKILL.md', contents: '---\nname: Hello World\n---\n# Hi\n' },
    { path: 'scripts/run.sh', contents: 'echo hi\n' }
  ]
}

afterAll(() => rmSync(root, { recursive: true, force: true }))

beforeEach(() => {
  skillsDir = mkdtempSync(join(root, 'dir-'))
  agentsDir = join(mkdtempSync(join(root, 'agents-root-')), '.agents', 'skills')
})

describe('skills-store', () => {
  it('installs files under <skillsDir>/<slug> and records the lockfile last', async () => {
    const { installSkill, readLockfile } =
      await import('@main/lib/ai/skills/skills-store')
    const installed = await installSkill(detail, skillsDir)

    expect(installed).toMatchObject({
      slug: 'hello',
      displayName: 'Hello World',
      version: 'abcdef012345',
      isActive: true,
      source: 'skills.sh',
      registryId: 'acme/tools/hello',
      installPath: join(skillsDir, 'hello')
    })
    expect(
      readFileSync(join(skillsDir, 'hello', 'SKILL.md'), 'utf8')
    ).toContain('# Hi')
    expect(existsSync(join(skillsDir, 'hello', 'scripts', 'run.sh'))).toBe(true)

    const lock = await readLockfile(skillsDir)
    expect(lock.skills.hello.displayName).toBe('Hello World')
  })

  it('refuses a file path that escapes the skill directory', async () => {
    const { installSkill } = await import('@main/lib/ai/skills/skills-store')
    await expect(
      installSkill(
        {
          ...detail,
          files: [{ path: '../../evil.txt', contents: 'x' }]
        },
        skillsDir
      )
    ).rejects.toThrow(/outside the skill directory/)
    expect(existsSync(join(skillsDir, '..', 'evil.txt'))).toBe(false)
  })

  it('lists, toggles and uninstalls through the lockfile', async () => {
    const {
      installSkill,
      listInstalledSkills,
      toggleSkillActive,
      uninstallSkill
    } = await import('@main/lib/ai/skills/skills-store')
    await installSkill(detail, skillsDir)

    expect(await listInstalledSkills(skillsDir, agentsDir)).toHaveLength(1)

    await toggleSkillActive('hello', false, skillsDir, agentsDir)
    expect((await listInstalledSkills(skillsDir, agentsDir))[0].isActive).toBe(
      false
    )

    await uninstallSkill('hello', skillsDir)
    expect(await listInstalledSkills(skillsDir, agentsDir)).toEqual([])
    expect(existsSync(join(skillsDir, 'hello'))).toBe(false)

    // Unknown slugs are a no-op, not an error.
    await expect(uninstallSkill('ghost', skillsDir)).resolves.toBeUndefined()
  })

  it('tolerates a missing or malformed lockfile', async () => {
    const { readLockfile } = await import('@main/lib/ai/skills/skills-store')
    expect(await readLockfile(skillsDir)).toEqual({ skills: {} })
  })

  it('scans ~/.agents/skills across CRLF/BOM, symlinks, broken links, and lock metadata', async () => {
    const { getAgentsSkillsStatus, scanAgentsSkills } =
      await import('@main/lib/ai/skills/skills-store')

    mkdirSync(agentsDir, { recursive: true })
    // Skill with Windows UTF-8 BOM + CRLF line endings
    mkdirSync(join(agentsDir, 'win-skill'))
    writeFileSync(
      join(agentsDir, 'win-skill', 'SKILL.md'),
      '\uFEFF---\r\nname: "Windows Skill"\r\ndescription: Works on Windows\r\n---\r\nBody\r\n'
    )
    // Symlinked skill (like `npx skills` creates on POSIX/Windows junctions)
    const linkTarget = mkdtempSync(join(root, 'symlink-target-'))
    writeFileSync(
      join(linkTarget, 'SKILL.md'),
      '---\nname: Linked Skill\n---\nLinked body\n'
    )
    symlinkSync(linkTarget, join(agentsDir, 'linked-skill'))
    // Broken symlink and hidden folder and directory without SKILL.md -> skipped
    symlinkSync(join(root, 'does-not-exist'), join(agentsDir, 'broken-link'))
    mkdirSync(join(agentsDir, '.hidden'))
    writeFileSync(join(agentsDir, '.hidden', 'SKILL.md'), 'ignored')
    mkdirSync(join(agentsDir, 'not-a-skill'))

    // Optional .skill-lock.json in parent ~/.agents/
    writeFileSync(
      join(agentsDir, '..', '.skill-lock.json'),
      JSON.stringify({
        skills: {
          'win-skill': {
            skillFolderHash: '1234567890abcdef',
            installedAt: '2026-06-01T00:00:00.000Z'
          }
        }
      })
    )

    const scanned = await scanAgentsSkills(agentsDir)
    expect(scanned.map((s) => s.slug)).toEqual(['linked-skill', 'win-skill'])
    expect(scanned[1]).toMatchObject({
      slug: 'win-skill',
      displayName: 'Windows Skill',
      description: 'Works on Windows',
      version: '1234567890ab'
    })

    const status = await getAgentsSkillsStatus(skillsDir, agentsDir)
    expect(status.detected).toBe(true)
    expect(status.newCount).toBe(2)
    expect(status.conflictCount).toBe(0)
    expect(status.useDirectly).toBe(false)
  })

  it('merges skills into Actovia with skip or overwrite conflict strategy and dereferences symlinks', async () => {
    const {
      installSkill,
      listInstalledSkills,
      mergeAgentsSkills,
      readLockfile
    } = await import('@main/lib/ai/skills/skills-store')

    await installSkill(detail, skillsDir)

    mkdirSync(agentsDir, { recursive: true })
    // Conflicting slug `hello`
    mkdirSync(join(agentsDir, 'hello'))
    writeFileSync(
      join(agentsDir, 'hello', 'SKILL.md'),
      '---\nname: Hello From Agents\n---\nNewer body\n'
    )
    // Symlinked new skill
    const targetDir = mkdtempSync(join(root, 'merge-target-'))
    writeFileSync(
      join(targetDir, 'SKILL.md'),
      '---\nname: Extra\n---\nExtra body\n'
    )
    writeFileSync(join(targetDir, 'helper.txt'), 'helper')
    symlinkSync(targetDir, join(agentsDir, 'extra'))

    const skipResult = await mergeAgentsSkills(
      { conflictStrategy: 'skip' },
      skillsDir,
      agentsDir
    )
    expect(skipResult).toEqual({
      merged: ['extra'],
      skipped: ['hello'],
      failed: []
    })
    expect(readFileSync(join(skillsDir, 'extra', 'helper.txt'), 'utf8')).toBe(
      'helper'
    )
    expect((await readLockfile(skillsDir)).skills.hello.displayName).toBe(
      'Hello World'
    )

    const overwriteResult = await mergeAgentsSkills(
      { conflictStrategy: 'overwrite', slugs: ['hello'] },
      skillsDir,
      agentsDir
    )
    expect(overwriteResult).toEqual({
      merged: ['hello'],
      skipped: [],
      failed: []
    })
    expect((await readLockfile(skillsDir)).skills.hello.displayName).toBe(
      'Hello From Agents'
    )
    expect(
      (await listInstalledSkills(skillsDir, agentsDir))
        .map((s) => s.slug)
        .toSorted()
    ).toEqual(['extra', 'hello'])
  })

  it('loads ~/.agents/skills directly when useDirectly is enabled and toggles per-skill active state', async () => {
    const {
      installSkill,
      listInstalledSkills,
      toggleSkillActive,
      uninstallSkill,
      updateAgentsSkillsConfig
    } = await import('@main/lib/ai/skills/skills-store')

    await installSkill(detail, skillsDir)
    mkdirSync(agentsDir, { recursive: true })
    mkdirSync(join(agentsDir, 'hello'))
    writeFileSync(
      join(agentsDir, 'hello', 'SKILL.md'),
      '---\nname: Duplicate Hello\n---\nExternal\n'
    )
    mkdirSync(join(agentsDir, 'external-only'))
    writeFileSync(
      join(agentsDir, 'external-only', 'SKILL.md'),
      '---\nname: External Only\n---\nExternal body\n'
    )

    const status = await updateAgentsSkillsConfig(
      { useDirectly: true },
      skillsDir,
      agentsDir
    )
    expect(status.useDirectly).toBe(true)

    const list = await listInstalledSkills(skillsDir, agentsDir)
    expect(list).toHaveLength(2)
    // Actovia skill wins on duplicate slug `hello`
    expect(list.find((s) => s.slug === 'hello')).toMatchObject({
      displayName: 'Hello World',
      origin: 'actovia'
    })
    expect(list.find((s) => s.slug === 'external-only')).toMatchObject({
      displayName: 'External Only',
      isActive: true,
      origin: 'agents'
    })

    await toggleSkillActive('external-only', false, skillsDir, agentsDir)
    const afterToggle = await listInstalledSkills(skillsDir, agentsDir)
    expect(afterToggle.find((s) => s.slug === 'external-only')?.isActive).toBe(
      false
    )

    // Uninstalling an external-only slug must not delete files from ~/.agents/skills
    await uninstallSkill('external-only', skillsDir)
    expect(existsSync(join(agentsDir, 'external-only', 'SKILL.md'))).toBe(true)
  })
})
