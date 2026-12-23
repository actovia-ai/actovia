import {
  ACTOVIA_CLI_DOCS,
  ACTOVIA_APP_STORE,
  ACTOVIA_HEALTH_DOCS,
  ACTOVIA_IPHONE_DOCS
} from '@actovia/shared/constants/external-urls'
import { TEST_IDS } from '@actovia/shared/constants/test-ids'
import { LinkSquare02Icon } from '@hugeicons/core-free-icons'
import { HugeiconsIcon } from '@hugeicons/react'
import { useRef } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router'

import appStoreBadge from '@/assets/images/app-store-badge.svg'
import cliIllustration from '@/assets/images/apps/cli.webp'
import healthIllustration from '@/assets/images/apps/health.webp'
import iphoneIllustration from '@/assets/images/apps/iphone.webp'
import { SettingsLabel } from '@/components/settings/settings-menu'
import { CommandLine } from '@/components/skills-market/command-line'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog'
import { SETTINGS_TAB_SLUGS } from '@/hooks/use-settings-tab'
import { cn } from '@/lib/utils'

export const CLI_INSTALL_COMMAND = 'npm i -g @actovia-ai/cli'

const illustrations = {
  iphone: {
    src: iphoneIllustration,
    background:
      'from-[#edf2ff] to-[#dce8fb] dark:from-[#25364e] dark:to-[#1d293c]'
  },
  health: {
    src: healthIllustration,
    background:
      'from-[#fff4ef] to-[#f4dfdb] dark:from-[#49332e] dark:to-[#342522]'
  },
  cli: {
    src: cliIllustration,
    background:
      'from-[#eff8f2] to-[#dceee5] dark:from-[#284339] dark:to-[#1c3028]'
  }
} as const

type Illustration = keyof typeof illustrations

/**
 * "Actovia everywhere" (ISSUE-237): the rest of the family — the iPhone app,
 * its Health workspace and the CLI — each with what it is for and where to
 * read more. Opened from the account menu.
 */
export function AppsDialog({
  open,
  onOpenChange
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  const { t } = useTranslation('chat')
  const navigate = useNavigate()
  const dialogRef = useRef<HTMLDivElement>(null)

  const pairIphone = () => {
    onOpenChange(false)
    navigate(`/settings?tab=${SETTINGS_TAB_SLUGS[SettingsLabel.Devices]}`)
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        ref={dialogRef}
        initialFocus={dialogRef}
        className="max-h-[85dvh] gap-6 overflow-y-auto p-4 sm:max-w-5xl sm:p-6"
        data-testid={TEST_IDS.chatLayout.appsDialog}
      >
        <DialogHeader className="pr-8">
          <DialogTitle className="text-2xl font-semibold tracking-tight">
            {t('apps.title')}
          </DialogTitle>
          <DialogDescription className="max-w-3xl leading-relaxed">
            {t('apps.description')}
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-4 sm:grid-cols-2 min-[56.25rem]:grid-cols-3">
          <AppCard
            illustration="iphone"
            title={t('apps.iphone.title')}
            body={t('apps.iphone.body')}
            href={ACTOVIA_IPHONE_DOCS}
          >
            <a
              href={ACTOVIA_APP_STORE}
              target="_blank"
              rel="noopener noreferrer"
              className="focus-visible:outline-ring inline-flex shrink-0 rounded-md focus-visible:outline-2 focus-visible:outline-offset-4"
            >
              <img
                src={appStoreBadge}
                width={120}
                height={40}
                alt={t('apps.iphone.download')}
                className="h-10 w-auto"
              />
            </a>
            <Button
              size="sm"
              variant="secondary"
              className="h-auto min-h-10 max-w-full px-4 py-2 whitespace-normal"
              onClick={pairIphone}
              data-testid={TEST_IDS.chatLayout.appsPairIphone}
            >
              {t('apps.iphone.pair')}
            </Button>
          </AppCard>
          <AppCard
            illustration="health"
            title={t('apps.health.title')}
            body={t('apps.health.body')}
            href={ACTOVIA_HEALTH_DOCS}
          />
          <AppCard
            illustration="cli"
            title={t('apps.cli.title')}
            body={t('apps.cli.body')}
            href={ACTOVIA_CLI_DOCS}
          >
            <CommandLine
              command={CLI_INSTALL_COMMAND}
              wrap
              className="bg-muted/50 min-h-10 w-full px-2 text-xs"
            />
          </AppCard>
        </div>
      </DialogContent>
    </Dialog>
  )
}

function AppCard({
  illustration,
  title,
  body,
  href,
  children
}: {
  illustration: Illustration
  title: string
  body: string
  href: string
  children?: React.ReactNode
}) {
  const { t } = useTranslation('chat')
  const { src, background } = illustrations[illustration]

  return (
    <article
      className={cn(
        'bg-card flex min-w-0 flex-col overflow-hidden rounded-2xl border border-foreground/10',
        illustration === 'cli' &&
          'sm:col-span-2 sm:flex-row min-[56.25rem]:col-span-1 min-[56.25rem]:flex-col'
      )}
    >
      <div
        aria-hidden="true"
        className={cn(
          'mx-2 mt-2 flex h-48 items-center justify-center overflow-hidden rounded-[var(--group-radius)] bg-linear-to-br',
          background,
          illustration === 'cli' &&
            'sm:mb-2 sm:w-[45%] sm:shrink-0 min-[56.25rem]:mb-0 min-[56.25rem]:w-auto'
        )}
      >
        <img
          src={src}
          alt=""
          width={960}
          height={640}
          className="size-full object-contain"
          draggable={false}
        />
      </div>
      <div className="flex flex-1 flex-col gap-4 p-4">
        <div className="flex flex-col gap-2">
          <h3 className="text-lg font-semibold tracking-tight">{title}</h3>
          <p className="text-muted-foreground text-sm leading-relaxed">
            {body}
          </p>
        </div>
        <div className="mt-auto flex flex-col gap-4">
          {children && (
            <div className="flex flex-wrap items-center gap-2">{children}</div>
          )}
          <a
            href={href}
            target="_blank"
            rel="noopener noreferrer"
            className="text-primary-ink focus-visible:ring-ring/50 inline-flex w-fit items-center gap-2 rounded-sm text-sm font-medium transition-opacity outline-none hover:opacity-75 focus-visible:ring-3"
          >
            {t('apps.learnMore')}
            <HugeiconsIcon icon={LinkSquare02Icon} size={14} />
          </a>
        </div>
      </div>
    </article>
  )
}
