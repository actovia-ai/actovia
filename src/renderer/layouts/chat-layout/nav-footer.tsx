import {
  ACTOVIA_DOCS,
  ACTOVIA_RELEASES
} from '@actovia/shared/constants/external-urls'
import { IS_WEB_CLIENT } from '@actovia/shared/constants/systems'
import { TEST_IDS } from '@actovia/shared/constants/test-ids'
import {
  HelpCircleIcon,
  LockIcon,
  News01Icon,
  SettingsIcon,
  SmartPhone01Icon,
  UnfoldMoreIcon
} from '@hugeicons/core-free-icons'
import { HugeiconsIcon } from '@hugeicons/react'
import { useAtomValue } from 'jotai'
import React, { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useLocation, useNavigate } from 'react-router'

import { AppsDialog } from '@/components/app/apps-dialog'
import { UpdateReadyCard } from '@/components/app/update-ready'
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu'
import {
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem
} from '@/components/ui/sidebar'
import { useSettings } from '@/hooks/use-settings'
import { lockNow } from '@/lib/lock-ipc'
import { lockWebTerminal } from '@/services/web-terminal'
import { lockStatusAtom } from '@/stores/lock'

/** Opens a page in the browser; the window-open handler sends it out safely. */
const openInBrowser = (url: string) => {
  window.open(url, '_blank', 'noopener,noreferrer')
}

export function NavFooter({
  ...props
}: React.ComponentProps<typeof SidebarMenu>) {
  const { t } = useTranslation(['common', 'chat', 'settings'])
  const navigate = useNavigate()
  const location = useLocation()
  const { data: settings } = useSettings()
  const lockStatus = useAtomValue(lockStatusAtom)
  const [appsOpen, setAppsOpen] = useState(false)

  const onSettings = location.pathname.includes('settings')
  const nickname = settings?.personality?.nickname?.trim() || 'You'
  const initial = nickname.slice(0, 1).toUpperCase()

  return (
    <SidebarMenu {...props}>
      <SidebarMenuItem>
        <UpdateReadyCard className="mb-1" />
      </SidebarMenuItem>
      <SidebarMenuItem>
        <DropdownMenu>
          {/* The trigger renders as the menu button itself: one <button>,
              never a button inside a button. */}
          <DropdownMenuTrigger
            render={
              <SidebarMenuButton
                size="lg"
                isActive={onSettings}
                data-testid={TEST_IDS.chatLayout.account}
                className="navigation-type data-popup-open:bg-sidebar-accent data-popup-open:text-sidebar-accent-foreground"
              />
            }
          >
            <Avatar size="sm">
              <AvatarImage
                src={settings?.userAvatar ?? undefined}
                alt={nickname}
              />
              <AvatarFallback className="rounded-full">
                {initial}
              </AvatarFallback>
            </Avatar>
            <div className="grid flex-1 text-left text-sm leading-tight">
              <span className="truncate font-medium">{nickname}</span>
              <span className="text-muted-foreground truncate text-xs">
                {IS_WEB_CLIENT
                  ? t('settings:webAccess.remoteTerminal')
                  : t('state.runOnLocal')}
              </span>
            </div>
            <HugeiconsIcon icon={UnfoldMoreIcon} className="ml-auto size-4" />
          </DropdownMenuTrigger>
          <DropdownMenuContent
            className="navigation-type min-w-56 rounded-lg"
            side="right"
            align="end"
            sideOffset={4}
          >
            <DropdownMenuGroup>
              <DropdownMenuLabel className="p-0 font-normal">
                <div className="flex items-center gap-2 px-1 py-1.5 text-left">
                  <Avatar className="h-8 w-8">
                    <AvatarImage
                      src={settings?.userAvatar ?? undefined}
                      alt={nickname}
                    />
                    <AvatarFallback className="rounded-full">
                      {initial}
                    </AvatarFallback>
                  </Avatar>
                  <div className="grid flex-1 text-left text-sm leading-tight">
                    <span className="truncate font-medium">{nickname}</span>
                    <span className="text-muted-foreground truncate text-xs">
                      {IS_WEB_CLIENT
                        ? t('settings:webAccess.remoteTerminal')
                        : t('state.runOnLocal')}
                    </span>
                  </div>
                </div>
              </DropdownMenuLabel>
            </DropdownMenuGroup>
            <DropdownMenuSeparator />
            <DropdownMenuGroup>
              <DropdownMenuItem
                data-testid={TEST_IDS.chatLayout.accountSettings}
                onClick={() => navigate('/settings')}
              >
                <HugeiconsIcon icon={SettingsIcon} />
                {t('nav.settings')}
              </DropdownMenuItem>
              {!IS_WEB_CLIENT && (
                <DropdownMenuItem
                  data-testid={TEST_IDS.chatLayout.accountApps}
                  onClick={() => setAppsOpen(true)}
                >
                  <HugeiconsIcon icon={SmartPhone01Icon} />
                  {t('chat:sidebar.account.apps')}
                </DropdownMenuItem>
              )}
            </DropdownMenuGroup>
            <DropdownMenuSeparator />
            <DropdownMenuGroup>
              <DropdownMenuItem onClick={() => openInBrowser(ACTOVIA_DOCS)}>
                <HugeiconsIcon icon={HelpCircleIcon} />
                {t('chat:sidebar.account.help')}
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => openInBrowser(ACTOVIA_RELEASES)}>
                <HugeiconsIcon icon={News01Icon} />
                {t('chat:sidebar.account.whatsNew')}
              </DropdownMenuItem>
            </DropdownMenuGroup>
            {(IS_WEB_CLIENT || lockStatus?.hasPin) && (
              <>
                <DropdownMenuSeparator />
                <DropdownMenuItem
                  data-testid={TEST_IDS.chatLayout.accountLock}
                  onClick={() =>
                    void (IS_WEB_CLIENT ? lockWebTerminal() : lockNow())
                  }
                >
                  <HugeiconsIcon icon={LockIcon} />
                  {IS_WEB_CLIENT
                    ? t('settings:webAccess.lock')
                    : t('chat:sidebar.account.lock')}
                </DropdownMenuItem>
              </>
            )}
          </DropdownMenuContent>
        </DropdownMenu>
        {!IS_WEB_CLIENT && (
          <AppsDialog open={appsOpen} onOpenChange={setAppsOpen} />
        )}
      </SidebarMenuItem>
    </SidebarMenu>
  )
}
