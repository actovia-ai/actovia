import { TEST_IDS } from '@actovia/shared/constants/test-ids'
import {
  LibraryBigIcon,
  Appointment02Icon,
  QuillWrite02Icon
} from '@hugeicons/core-free-icons'
import { HugeiconsIcon } from '@hugeicons/react'
import { useAtom } from 'jotai'
import * as React from 'react'
import { useTranslation } from 'react-i18next'
import { useLocation, useNavigate } from 'react-router'

import { WindowToolbar } from '@/components/app/window-drag-region'
import { WorkspaceHeading } from '@/components/app/workspace-heading'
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
import { isSearchChatsVisibleAtom } from '@/stores/chat'

import { NavFooter } from './nav-footer'
import { NavHistories } from './nav-histories'

export function AppSidebar({ ...props }: React.ComponentProps<typeof Sidebar>) {
  const { t } = useTranslation('chat')
  const navigate = useNavigate()
  const { pathname } = useLocation()
  const [searchOpen, setSearchOpen] = useAtom(isSearchChatsVisibleAtom)

  return (
    <Sidebar collapsible="none" className="h-full w-full" {...props}>
      <SidebarHeader className="pt-0">
        <WindowToolbar reserveTrafficLights className="-mx-2">
          <SidebarTrigger />
          <HistoryArrows />
        </WindowToolbar>
        <WorkspaceHeading
          searchLabel={t('sidebar.nav.search')}
          searchOpen={searchOpen}
          onSearch={() => setSearchOpen(true)}
          searchTestId={TEST_IDS.chatLayout.searchButton}
        />
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton
              data-testid={TEST_IDS.chatLayout.newChat}
              onClick={() => navigate('/')}
            >
              <HugeiconsIcon icon={QuillWrite02Icon} />
              <span>{t('sidebar.nav.new')}</span>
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
              <HugeiconsIcon icon={Appointment02Icon} />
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
