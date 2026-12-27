import { TEST_IDS } from '@actovia/shared/constants/test-ids'
import type { AgentsSkillsStatus } from '@actovia/shared/types/skills'
import { Cancel01Icon, Folder01Icon } from '@hugeicons/core-free-icons'
import { HugeiconsIcon } from '@hugeicons/react'
import { useId, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { SettingsItem } from '@/components/settings/settings-kit'
import {
  SettingsRow,
  SettingsSection
} from '@/components/settings/settings-row'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Switch } from '@/components/ui/switch'
import {
  useAgentsSkillsStatus,
  useUpdateAgentsSkillsConfig
} from '@/hooks/use-installed-skills'

import { MergeAgentsDialog } from './merge-agents-dialog'

/**
 * Top banner shown in Settings → Skills Market when `~/.agents/skills` is
 * detected (with unmerged skills and not yet dismissed), or when direct loading
 * from `~/.agents/skills` is currently active.
 */
export function AgentsSkillsBanner() {
  const { data: status } = useAgentsSkillsStatus()
  if (!status) return null
  if (
    !status.useDirectly &&
    (!status.detected || status.newCount === 0 || status.promptDismissed)
  ) {
    return null
  }
  return <AgentsSkillsCard status={status} allowDismiss={!status.useDirectly} />
}

/**
 * Quiet fallback card inside the Installed tab when `~/.agents/skills` is
 * present on disk but the user dismissed the top prompt or already merged
 * everything — keeps the switch and merge option reachable without nagging.
 */
export function AgentsSkillsInstalledFallback() {
  const { data: status } = useAgentsSkillsStatus()
  if (!status || !status.detected || status.useDirectly) return null
  if (status.newCount > 0 && !status.promptDismissed) return null
  return <AgentsSkillsCard status={status} allowDismiss={false} />
}

function AgentsSkillsCard({
  status,
  allowDismiss
}: {
  status: AgentsSkillsStatus
  allowDismiss: boolean
}) {
  const { t } = useTranslation(['settings', 'common'])
  const updateConfig = useUpdateAgentsSkillsConfig()
  const [mergeOpen, setMergeOpen] = useState(false)
  const switchId = useId()

  const title = status.useDirectly ? (
    <>
      <span className="truncate">
        {t('settings:skillsMarket.agentsDir.activeTitle')}
      </span>
      <Badge
        variant="secondary"
        className="shrink-0 bg-emerald-500/10 text-emerald-600 tabular-nums dark:bg-emerald-500/15 dark:text-emerald-400"
      >
        {t('settings:skillsMarket.agentsDir.skillCount', {
          count: status.skills.length
        })}
      </Badge>
    </>
  ) : (
    <>
      <span className="truncate">
        {t('settings:skillsMarket.agentsDir.detectedTitle', {
          count: status.skills.length
        })}
      </span>
      {status.newCount > 0 && (
        <Badge
          variant="secondary"
          className="shrink-0 bg-emerald-500/10 text-emerald-600 tabular-nums dark:bg-emerald-500/15 dark:text-emerald-400"
        >
          {t('settings:skillsMarket.agentsDir.newCount', {
            count: status.newCount
          })}
        </Badge>
      )}
    </>
  )

  return (
    <>
      <SettingsSection>
        <SettingsItem
          data-testid={TEST_IDS.skillsMarket.agentsBanner}
          icon={<HugeiconsIcon icon={Folder01Icon} />}
          title={title}
          description={
            <code className="block truncate font-mono text-xs">
              {status.agentsDir}
            </code>
          }
          actions={
            <>
              {status.detected && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  data-testid={TEST_IDS.skillsMarket.agentsMergeButton}
                  onClick={() => setMergeOpen(true)}
                >
                  {t('settings:skillsMarket.agentsDir.mergeAction')}
                </Button>
              )}
              {allowDismiss && (
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  data-testid={TEST_IDS.skillsMarket.agentsDismissButton}
                  aria-label={t('common:action.close')}
                  className="text-muted-foreground"
                  disabled={updateConfig.isPending}
                  onClick={() => updateConfig.mutate({ promptDismissed: true })}
                >
                  <HugeiconsIcon icon={Cancel01Icon} />
                </Button>
              )}
            </>
          }
        />

        <SettingsRow
          controlId={switchId}
          label={t('settings:skillsMarket.agentsDir.useDirectlyLabel')}
          description={t(
            'settings:skillsMarket.agentsDir.useDirectlyDescription'
          )}
        >
          <Switch
            id={switchId}
            data-testid={TEST_IDS.skillsMarket.agentsUseDirectlySwitch}
            checked={status.useDirectly}
            disabled={updateConfig.isPending}
            onCheckedChange={(checked) =>
              updateConfig.mutate({
                useDirectly: checked,
                ...(checked ? { promptDismissed: false } : {})
              })
            }
            aria-label={t('settings:skillsMarket.agentsDir.useDirectlyLabel')}
          />
        </SettingsRow>
      </SettingsSection>

      <MergeAgentsDialog
        open={mergeOpen}
        onOpenChange={setMergeOpen}
        status={status}
      />
    </>
  )
}
