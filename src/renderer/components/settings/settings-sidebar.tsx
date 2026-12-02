import { TEST_IDS } from '@actovia/shared/constants/test-ids'
import { ArrowLeft02Icon, SearchIcon } from '@hugeicons/core-free-icons'
import { HugeiconsIcon } from '@hugeicons/react'
import { ComponentProps, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router'

import { WindowDragStrip } from '@/components/app/window-drag-region'
import { Button } from '@/components/ui/button'
import {
  Sidebar,
  SidebarContent,
  SidebarGroup,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem
} from '@/components/ui/sidebar'
import { useIsFullscreen } from '@/hooks/use-is-full-screen'
import { useSettingsTab } from '@/hooks/use-settings-tab'
import { HAS_MAC_TRAFFIC_LIGHTS } from '@/lib/platform'
import { cn } from '@/lib/utils'

import { InputGroup, InputGroupInput, InputGroupAddon } from '../ui/input-group'
import { menus, NAV_TITLE_KEYS, SettingsLabel } from './settings-menu'

export function SettingsSidebar({ ...props }: ComponentProps<typeof Sidebar>) {
  const { t } = useTranslation('settings')
  const [active, setActive] = useSettingsTab()
  const [query, setQuery] = useState('')
  const navigate = useNavigate()
  const isFullscreen = useIsFullscreen()
  const reserveTrafficLights = HAS_MAC_TRAFFIC_LIGHTS && !isFullscreen

  const groups = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return menus.navMain

    return menus.navMain
      .map((group) => ({
        label: group.label,
        items: group.items.filter((item) =>
          [
            t(NAV_TITLE_KEYS[item.title]),
            item.title === SettingsLabel.Philharmonic
              ? t('nav.agents.title')
              : ''
          ].some((label) => label.toLowerCase().includes(q))
        )
      }))
      .filter((group) => group.items.length > 0)
  }, [query, t])

  return (
    <Sidebar {...props} collapsible="none" className="select-none">
      <SidebarHeader
        className={cn(
          'relative shrink-0',
          reserveTrafficLights ? 'pt-11' : 'pt-2'
        )}
      >
        {reserveTrafficLights && <WindowDragStrip />}
        <Button
          variant="ghost"
          onClick={() => navigate(-1)}
          className="justify-start"
        >
          <HugeiconsIcon icon={ArrowLeft02Icon} />
          {t('common.backToApp')}
        </Button>

        <InputGroup>
          <InputGroupInput
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t('common.searchPlaceholder')}
          />
          <InputGroupAddon align="inline-start">
            <HugeiconsIcon icon={SearchIcon} />
          </InputGroupAddon>
        </InputGroup>
      </SidebarHeader>
      <SidebarContent>
        {groups.map((group) => (
          <SidebarGroup key={group.label}>
            {group.label && (
              <SidebarGroupLabel>{t(group.label)}</SidebarGroupLabel>
            )}
            <SidebarMenu className="gap-0.5">
              {group.items.map((item) => (
                <SidebarMenuItem key={item.title}>
                  <SidebarMenuButton
                    data-testid={TEST_IDS.settings.navItem}
                    data-tab={item.title}
                    title={t(NAV_TITLE_KEYS[item.title])}
                    isActive={item.title === active}
                    onClick={() => setActive(item.title)}
                  >
                    {item.icon && <HugeiconsIcon icon={item.icon} />}
                    <span className="min-w-0 flex-1 truncate">
                      {t(NAV_TITLE_KEYS[item.title])}
                    </span>
                  </SidebarMenuButton>
                </SidebarMenuItem>
              ))}
            </SidebarMenu>
          </SidebarGroup>
        ))}
      </SidebarContent>
    </Sidebar>
  )
}
