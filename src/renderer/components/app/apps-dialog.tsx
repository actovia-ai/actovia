import {
  ACTOVIA_ANDROID_APK,
  ACTOVIA_CLI_DOCS,
  ACTOVIA_APP_STORE,
  ACTOVIA_HEALTH_DOCS,
  ACTOVIA_MOBILE_DOCS
} from '@actovia/shared/constants/external-urls'
import { TEST_IDS } from '@actovia/shared/constants/test-ids'
import { LinkSquare02Icon } from '@hugeicons/core-free-icons'
import { HugeiconsIcon } from '@hugeicons/react'
import { useRef } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router'

import androidBadge from '@/assets/images/android-apk-badge.svg'
import appStoreBadge from '@/assets/images/app-store-badge.svg'
import {
  AppIllustration,
  type AppKind
} from '@/components/app/app-illustration'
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

  const pairPhone = () => {
    onOpenChange(false)
    navigate(`/settings?tab=${SETTINGS_TAB_SLUGS[SettingsLabel.Devices]}`)
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        ref={dialogRef}
        initialFocus={dialogRef}
        className="max-h-[92dvh] w-[calc(100%-2rem)] gap-5 overflow-y-auto p-4 sm:max-w-3xl sm:p-5"
        data-testid={TEST_IDS.chatLayout.appsDialog}
      >
        <DialogHeader className="pr-8">
          <DialogTitle className="text-xl font-semibold tracking-tight">
            {t('apps.title')}
          </DialogTitle>
          <DialogDescription className="max-w-3xl leading-relaxed">
            {t('apps.description')}
          </DialogDescription>
        </DialogHeader>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <AppCard
            illustration="mobile"
            title={t('apps.mobile.title')}
            body={t('apps.mobile.body')}
            href={ACTOVIA_MOBILE_DOCS}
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
                alt={t('apps.mobile.download')}
                className="h-10 w-auto"
              />
            </a>
            <a
              href={ACTOVIA_ANDROID_APK}
              target="_blank"
              rel="noopener noreferrer"
              className="focus-visible:outline-ring inline-flex shrink-0 rounded-md hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-4"
            >
              <img
                src={androidBadge}
                width={124}
                height={40}
                alt=""
                className="h-10 w-auto"
              />
              <span className="sr-only">{t('apps.mobile.apk')}</span>
            </a>
            <Button
              size="sm"
              variant="secondary"
              className="h-auto min-h-10 max-w-full min-w-32 flex-1 rounded-full px-5 py-1.5 whitespace-normal sm:ml-auto sm:flex-none"
              onClick={pairPhone}
              data-testid={TEST_IDS.chatLayout.appsPairPhone}
            >
              {t('apps.mobile.pair')}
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
  illustration: Exclude<AppKind, 'iphone' | 'android'> | 'mobile'
  title: string
  body: string
  href?: string
  children?: React.ReactNode
}) {
  const { t } = useTranslation('chat')
  const docs = href && (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className={cn(
        'focus-visible:ring-ring/50 inline-flex items-center justify-center rounded-full transition-opacity outline-none hover:opacity-75 focus-visible:ring-3',
        children
          ? 'text-muted-foreground -mr-1 size-7 shrink-0'
          : 'bg-foreground text-background min-h-10 w-full gap-2 px-3 py-2 text-sm font-semibold'
      )}
      title={t('apps.learnMore')}
    >
      <span className={children ? 'sr-only' : undefined}>
        {t('apps.learnMore')}
      </span>
      <HugeiconsIcon icon={LinkSquare02Icon} size={15} />
    </a>
  )

  return (
    <article
      className={cn(
        'bg-card border-foreground/10 flex min-w-0 flex-col overflow-hidden rounded-2xl border',
        illustration === 'mobile' && 'col-span-full'
      )}
    >
      {illustration === 'mobile' ? (
        <div className="grid sm:grid-cols-2">
          <AppIllustration kind="iphone" />
          <div className="hidden sm:block">
            <AppIllustration kind="android" />
          </div>
        </div>
      ) : (
        <AppIllustration kind={illustration} />
      )}
      <div className="flex flex-1 flex-col gap-4 p-4">
        <div>
          <div className="flex min-h-7 items-center justify-between gap-2">
            <h3 className="text-base leading-snug font-semibold tracking-tight">
              {title}
            </h3>
            {children && docs}
          </div>
          <p className="text-muted-foreground mt-1 text-sm leading-normal">
            {body}
          </p>
        </div>
        <div className="mt-auto flex flex-wrap items-center gap-2">
          {children ?? docs}
        </div>
      </div>
    </article>
  )
}
