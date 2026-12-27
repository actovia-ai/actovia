import type {
  AgentsSkillsConfigPatch,
  InstalledSkill,
  MergeAgentsSkillsRequest
} from '@actovia/shared/types/skills'
import {
  type QueryClient,
  useMutation,
  useQuery,
  useQueryClient
} from '@tanstack/react-query'

import { toast } from '@/components/ui/toast'
import { i18n } from '@/lib/i18n'
import {
  getAgentsSkillsStatus,
  getInstalledSkills,
  installSkill,
  mergeAgentsSkills,
  toggleSkill,
  uninstallSkill,
  updateAgentsSkillsConfig
} from '@/services/skills'

export const installedSkillsKeys = { all: ['installed-skills'] as const }
export const agentsSkillsKeys = { status: ['agents-skills'] as const }

export function useInstalledSkills() {
  const { data, isLoading } = useQuery({
    queryKey: installedSkillsKeys.all,
    queryFn: () => getInstalledSkills(),
    // `actovia-cli` installs into the same ~/.actovia/skills directory, so the
    // list can change under a running app; the window coming back is when
    // the user would look for it. Off app-wide, on for this one read.
    refetchOnWindowFocus: true
  })
  return { data, isLoading }
}

// Returned, not voided: the mutation then settles after the mounted lists have
// re-read, so the Switch and the "Installed" badge never flicker back.
const refreshInstalled = (queryClient: QueryClient) =>
  queryClient.invalidateQueries({ queryKey: installedSkillsKeys.all })

export function useInstallSkill() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (id: string) => installSkill(id),
    // The global mutation handler is the only error surface — a local catch
    // and toast would make one failed write toast twice.
    meta: { errorTitle: i18n.t('settings:skillsMarket.toast.installFailed') },
    onSuccess: (installed) => {
      toast.add({
        type: 'success',
        title: i18n.t('settings:skillsMarket.toast.installedTitle', {
          name: installed.displayName
        })
      })
      return refreshInstalled(queryClient)
    }
  })
}

export function useUninstallSkill() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ slug }: Pick<InstalledSkill, 'slug' | 'displayName'>) =>
      uninstallSkill(slug),
    meta: { errorTitle: i18n.t('settings:skillsMarket.toast.uninstallFailed') },
    onSuccess: (_done, { displayName }) => {
      toast.add({
        type: 'success',
        title: i18n.t('settings:skillsMarket.toast.uninstalledTitle', {
          name: displayName
        })
      })
      return refreshInstalled(queryClient)
    }
  })
}

// No success toast: the Switch moving is the confirmation.
export function useToggleSkill() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({
      slug,
      isActive
    }: Pick<InstalledSkill, 'slug' | 'isActive'>) =>
      toggleSkill(slug, isActive),
    meta: { errorTitle: i18n.t('settings:skillsMarket.toast.updateFailed') },
    onSuccess: () => refreshInstalled(queryClient)
  })
}

export function useAgentsSkillsStatus() {
  const { data, isLoading } = useQuery({
    queryKey: agentsSkillsKeys.status,
    queryFn: () => getAgentsSkillsStatus(),
    refetchOnWindowFocus: true
  })
  return { data, isLoading }
}

export function useUpdateAgentsSkillsConfig() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (patch: AgentsSkillsConfigPatch) =>
      updateAgentsSkillsConfig(patch),
    meta: { errorTitle: i18n.t('settings:skillsMarket.toast.updateFailed') },
    onSuccess: (status) => {
      queryClient.setQueryData(agentsSkillsKeys.status, status)
      return refreshInstalled(queryClient)
    }
  })
}

export function useMergeAgentsSkills() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (request: MergeAgentsSkillsRequest) =>
      mergeAgentsSkills(request),
    meta: { errorTitle: i18n.t('settings:skillsMarket.toast.mergeFailed') },
    onSuccess: (result) => {
      if (result.failed.length > 0 && result.merged.length === 0) {
        toast.add({
          type: 'error',
          title: i18n.t('settings:skillsMarket.toast.mergeFailed'),
          description: result.failed[0].error
        })
      } else {
        toast.add({
          type: 'success',
          title: i18n.t('settings:skillsMarket.toast.mergedTitle', {
            count: result.merged.length
          })
        })
      }
      return Promise.all([
        queryClient.invalidateQueries({ queryKey: agentsSkillsKeys.status }),
        refreshInstalled(queryClient)
      ])
    }
  })
}
