// @vitest-environment happy-dom
import { TEST_IDS } from '@actovia/shared/constants/test-ids'
import type { AgentsSkillsStatus } from '@actovia/shared/types/skills'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'

const getAgentsSkillsStatusMock = vi.fn()
const updateAgentsSkillsConfigMock = vi.fn()
const mergeAgentsSkillsMock = vi.fn()
const getInstalledSkillsMock = vi.fn()

vi.mock('@/services/skills', () => ({
  getAgentsSkillsStatus: (...args: unknown[]) =>
    getAgentsSkillsStatusMock(...args),
  updateAgentsSkillsConfig: (...args: unknown[]) =>
    updateAgentsSkillsConfigMock(...args),
  mergeAgentsSkills: (...args: unknown[]) => mergeAgentsSkillsMock(...args),
  getInstalledSkills: (...args: unknown[]) => getInstalledSkillsMock(...args),
  installSkill: vi.fn(),
  uninstallSkill: vi.fn(),
  toggleSkill: vi.fn()
}))

vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string, params?: Record<string, unknown>) =>
      params ? `${key}:${JSON.stringify(params)}` : key
  }),
  Trans: ({ i18nKey }: { i18nKey: string }) => i18nKey
}))

vi.mock('@/lib/i18n', () => ({
  i18n: {
    t: (key: string) => key
  }
}))

const { AgentsSkillsBanner, AgentsSkillsInstalledFallback } =
  await import('@/components/skills-market/agents-skills-card')
const { MergeAgentsDialog } =
  await import('@/components/skills-market/merge-agents-dialog')

;(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true

const sampleStatus: AgentsSkillsStatus = {
  agentsDir: '/home/user/.agents/skills',
  actoviaDir: '/home/user/.actovia/skills',
  detected: true,
  skills: [
    {
      slug: 'alpha',
      displayName: 'Alpha',
      description: 'Alpha skill',
      alreadyInActovia: false
    },
    {
      slug: 'beta',
      displayName: 'Beta',
      description: 'Beta skill',
      alreadyInActovia: true
    }
  ],
  newCount: 1,
  conflictCount: 1,
  useDirectly: false,
  promptDismissed: false
}

const roots: Array<{ root: Root; el: HTMLElement }> = []

async function render(node: React.ReactNode) {
  const el = document.createElement('div')
  document.body.append(el)
  const root = createRoot(el)
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } }
  })
  await act(() => {
    root.render(
      createElement(QueryClientProvider, { client: queryClient }, node)
    )
  })
  roots.push({ root, el })
  return { el, queryClient }
}

afterEach(async () => {
  for (const { root, el } of roots.splice(0)) {
    await act(() => {
      root.unmount()
    })
    el.remove()
  }
  getAgentsSkillsStatusMock.mockReset()
  updateAgentsSkillsConfigMock.mockReset()
  mergeAgentsSkillsMock.mockReset()
  getInstalledSkillsMock.mockReset()
})

describe('AgentsSkillsBanner & MergeAgentsDialog', () => {
  it('shows the prompt banner when ~/.agents/skills has unmerged skills and wires switch, merge, and dismiss controls', async () => {
    getAgentsSkillsStatusMock.mockResolvedValue(sampleStatus)
    updateAgentsSkillsConfigMock.mockImplementation(
      (patch: Record<string, unknown>) =>
        Promise.resolve({ ...sampleStatus, ...patch })
    )

    const { el } = await render(createElement(AgentsSkillsBanner))

    await act(async () => {
      await vi.waitFor(() =>
        expect(
          el.querySelector(
            `[data-testid="${TEST_IDS.skillsMarket.agentsBanner}"]`
          )
        ).not.toBeNull()
      )
    })

    const switchEl = el.querySelector(
      `[data-testid="${TEST_IDS.skillsMarket.agentsUseDirectlySwitch}"]`
    ) as HTMLElement
    const mergeBtn = el.querySelector(
      `[data-testid="${TEST_IDS.skillsMarket.agentsMergeButton}"]`
    ) as HTMLButtonElement
    const dismissBtn = el.querySelector(
      `[data-testid="${TEST_IDS.skillsMarket.agentsDismissButton}"]`
    ) as HTMLButtonElement

    expect(switchEl).not.toBeNull()
    expect(mergeBtn).not.toBeNull()
    expect(dismissBtn).not.toBeNull()

    await act(() => {
      switchEl.click()
    })
    expect(updateAgentsSkillsConfigMock).toHaveBeenCalledWith({
      useDirectly: true,
      promptDismissed: false
    })
  })

  it('dismisses the prompt banner when dismiss is clicked', async () => {
    getAgentsSkillsStatusMock.mockResolvedValue(sampleStatus)
    updateAgentsSkillsConfigMock.mockResolvedValue({
      ...sampleStatus,
      promptDismissed: true
    })

    const { el } = await render(createElement(AgentsSkillsBanner))

    await act(async () => {
      await vi.waitFor(() =>
        expect(
          el.querySelector(
            `[data-testid="${TEST_IDS.skillsMarket.agentsDismissButton}"]`
          )
        ).not.toBeNull()
      )
    })

    const dismissBtn = el.querySelector(
      `[data-testid="${TEST_IDS.skillsMarket.agentsDismissButton}"]`
    ) as HTMLButtonElement
    await act(() => {
      dismissBtn.click()
    })
    expect(updateAgentsSkillsConfigMock).toHaveBeenCalledWith({
      promptDismissed: true
    })
  })

  it('shows the fallback card in Installed tab after prompt dismissal', async () => {
    getAgentsSkillsStatusMock.mockResolvedValue({
      ...sampleStatus,
      promptDismissed: true
    })

    const { el } = await render(createElement(AgentsSkillsInstalledFallback))

    await act(async () => {
      await vi.waitFor(() =>
        expect(
          el.querySelector(
            `[data-testid="${TEST_IDS.skillsMarket.agentsBanner}"]`
          )
        ).not.toBeNull()
      )
    })
  })

  it('submits merge confirmation from MergeAgentsDialog', async () => {
    mergeAgentsSkillsMock.mockResolvedValue({
      merged: ['alpha'],
      skipped: ['beta'],
      failed: []
    })
    const onOpenChange = vi.fn()

    await render(
      createElement(MergeAgentsDialog, {
        open: true,
        onOpenChange,
        status: sampleStatus
      })
    )

    const confirmBtn = document.body.querySelector(
      `[data-testid="${TEST_IDS.skillsMarket.agentsConfirmMergeButton}"]`
    ) as HTMLButtonElement
    expect(confirmBtn).not.toBeNull()

    await act(() => {
      confirmBtn.click()
    })

    expect(mergeAgentsSkillsMock).toHaveBeenCalledWith({
      conflictStrategy: 'skip'
    })
    expect(onOpenChange).toHaveBeenCalledWith(false)
  })
})
