import { TEST_IDS } from '@actovia/shared/constants/test-ids'
import type { AgentsSkillsStatus } from '@actovia/shared/types/skills'
import { Loading03Icon } from '@hugeicons/core-free-icons'
import { HugeiconsIcon } from '@hugeicons/react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog'
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group'
import { useMergeAgentsSkills } from '@/hooks/use-installed-skills'

type ConflictStrategy = 'skip' | 'overwrite'

export function MergeAgentsDialog({
  open,
  onOpenChange,
  status
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  status: AgentsSkillsStatus
}) {
  const { t } = useTranslation(['settings', 'common'])
  const merge = useMergeAgentsSkills()
  const [strategy, setStrategy] = useState<ConflictStrategy>('skip')

  const mergeCount =
    strategy === 'overwrite' ? status.skills.length : status.newCount

  const handleConfirm = async () => {
    try {
      await merge.mutateAsync({ conflictStrategy: strategy })
      onOpenChange(false)
    } catch {
      // Reported and toasted by the global mutation handler.
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>
            {t('settings:skillsMarket.agentsDir.mergeDialog.title')}
          </DialogTitle>
          <DialogDescription>
            {t('settings:skillsMarket.agentsDir.mergeDialog.description', {
              count: status.skills.length,
              source: status.agentsDir,
              target: status.actoviaDir
            })}
          </DialogDescription>
        </DialogHeader>

        <div className="flex flex-col gap-4">
          <div className="border-border divide-border max-h-52 divide-y overflow-y-auto rounded-xl border">
            {status.skills.map((skill) => (
              <div
                key={skill.slug}
                className="flex items-center justify-between gap-3 px-3.5 py-2"
              >
                <div className="flex min-w-0 flex-col">
                  <span className="truncate text-sm font-medium">
                    {skill.displayName}
                  </span>
                  {skill.displayName !== skill.slug && (
                    <span className="text-muted-foreground truncate text-xs">
                      {skill.slug}
                    </span>
                  )}
                </div>
                <Badge
                  variant={skill.alreadyInActovia ? 'outline' : 'secondary'}
                  className="shrink-0"
                >
                  {skill.alreadyInActovia
                    ? t('settings:skillsMarket.agentsDir.mergeDialog.exists')
                    : t('settings:skillsMarket.agentsDir.mergeDialog.new')}
                </Badge>
              </div>
            ))}
          </div>

          {status.conflictCount > 0 && (
            <div className="flex flex-col gap-2">
              <p className="text-muted-foreground text-xs font-medium">
                {t(
                  'settings:skillsMarket.agentsDir.mergeDialog.conflictTitle',
                  {
                    count: status.conflictCount
                  }
                )}
              </p>
              <RadioGroup
                value={strategy}
                onValueChange={(val) => setStrategy(val as ConflictStrategy)}
                className="gap-2"
              >
                <label className="border-border hover:bg-muted/40 flex cursor-pointer items-center gap-2.5 rounded-lg border px-3 py-2 text-sm">
                  <RadioGroupItem value="skip" />
                  <span>
                    {t(
                      'settings:skillsMarket.agentsDir.mergeDialog.skipExisting'
                    )}
                  </span>
                </label>
                <label className="border-border hover:bg-muted/40 flex cursor-pointer items-center gap-2.5 rounded-lg border px-3 py-2 text-sm">
                  <RadioGroupItem value="overwrite" />
                  <span>
                    {t(
                      'settings:skillsMarket.agentsDir.mergeDialog.overwriteExisting'
                    )}
                  </span>
                </label>
              </RadioGroup>
            </div>
          )}
        </div>

        <DialogFooter>
          <Button
            type="button"
            variant="outline"
            disabled={merge.isPending}
            onClick={() => onOpenChange(false)}
          >
            {t('common:action.cancel')}
          </Button>
          <Button
            type="button"
            data-testid={TEST_IDS.skillsMarket.agentsConfirmMergeButton}
            disabled={merge.isPending || mergeCount === 0}
            onClick={handleConfirm}
          >
            {merge.isPending && (
              <HugeiconsIcon icon={Loading03Icon} className="animate-spin" />
            )}
            {t('settings:skillsMarket.agentsDir.mergeDialog.confirm', {
              count: mergeCount
            })}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
