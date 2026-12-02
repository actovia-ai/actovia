import { TEST_IDS } from '@actovia/shared/constants/test-ids'
import {
  PlusIcon,
  SearchIcon,
  LibraryBigIcon,
  Clock01Icon
} from '@hugeicons/core-free-icons'
import { HugeiconsIcon } from '@hugeicons/react'
import { useSetAtom } from 'jotai'
import * as React from 'react'
import { useTranslation } from 'react-i18next'
import { useLocation, useNavigate } from 'react-router'

import { WindowToolbar } from '@/components/app/window-drag-region'
import { WorkspaceSwitcher } from '@/components/app/workspace-switcher'
import { HistoryArrows } from '@/components/chat/header/history-arrows'
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarTrigger
} from '@/components/ui/sidebar'
import { MOD_KEY } from '@/hooks/use-keyboard-shortcuts'
import { isSearchChatsVisibleAtom } from '@/stores/chat'

import { NavFooter } from './nav-footer'
import { NavHistories } from './nav-histories'

export function AppSidebar({ ...props }: React.ComponentProps<typeof Sidebar>) {
  const { t } = useTranslation('chat')
  const navigate = useNavigate()
  const { pathname } = useLocation()
  const setIsSearchChatsVisible = useSetAtom(isSearchChatsVisibleAtom)

  return (
    <Sidebar collapsible="none" className="h-full w-full" {...props}>
      <SidebarHeader className="pt-0">
        <WindowToolbar reserveTrafficLights className="-mx-2">
          <SidebarTrigger />
          <HistoryArrows />
        </WindowToolbar>
        <div className="flex items-center px-1">
          <WorkspaceSwitcher />
        </div>
        <SidebarMenu className="gap-0.5">
          <SidebarMenuItem>
            <SidebarMenuButton
              data-testid={TEST_IDS.chatLayout.newChat}
              onClick={() => navigate('/')}
            >
              <HugeiconsIcon icon={PlusIcon} />
              <span>{t('sidebar.nav.new')}</span>
            </SidebarMenuButton>
          </SidebarMenuItem>
          <SidebarMenuItem>
            <SidebarMenuButton
              data-testid={TEST_IDS.chatLayout.searchButton}
              onClick={() => setIsSearchChatsVisible(true)}
            >
              <HugeiconsIcon icon={SearchIcon} />
              <span className="flex-1">{t('sidebar.nav.search')}</span>
              <span className="text-muted-foreground text-xs tracking-wide">
                {MOD_KEY}⇧F
              </span>
            </SidebarMenuButton>
          </SidebarMenuItem>
          <SidebarMenuItem>
            <SidebarMenuButton
              data-testid={TEST_IDS.chatLayout.library}
              isActive={pathname === '/library'}
              onClick={() => navigate('/library')}
            >
              <HugeiconsIcon icon={LibraryBigIcon} />
              <span>{t('sidebar.nav.library')}</span>
            </SidebarMenuButton>
          </SidebarMenuItem>
          <SidebarMenuItem>
            <SidebarMenuButton
              data-testid={TEST_IDS.chatLayout.scheduled}
              isActive={pathname === '/scheduled'}
              onClick={() => navigate('/scheduled')}
            >
              <HugeiconsIcon icon={Clock01Icon} />
              <span>{t('sidebar.nav.scheduled')}</span>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarHeader>
      <SidebarContent>
        <NavHistories />
      </SidebarContent>
      <SidebarFooter>
        <NavFooter className="mt-auto" />
      </SidebarFooter>
    </Sidebar>
  )
}
