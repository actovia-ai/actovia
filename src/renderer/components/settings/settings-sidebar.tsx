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
import {
  SETTINGS_SEARCH_KEYS,
  SETTINGS_SEARCH_NAMESPACES
} from './settings-search'

export function SettingsSidebar({ ...props }: ComponentProps<typeof Sidebar>) {
  const { t } = useTranslation(SETTINGS_SEARCH_NAMESPACES)
  const [active, setActive, activeSetting] = useSettingsTab()
  const [query, setQuery] = useState('')
  const navigate = useNavigate()
  const isFullscreen = useIsFullscreen()
  const reserveTrafficLights = HAS_MAC_TRAFFIC_LIGHTS && !isFullscreen

  const search = query.trim().normalize('NFKC').toLocaleLowerCase()
  const results = useMemo(() => {
    if (!search) return []
    const match = (text: string) => {
      const label = text.normalize('NFKC').toLocaleLowerCase()
      if (label === search) return 3
      if (label.startsWith(search)) return 2
      return Number(label.includes(search))
    }
    return menus.navMain
      .flatMap((group) => group.items)
      .flatMap(({ title, icon }) => {
        const page = t(NAV_TITLE_KEYS[title])
        return [
          {
            title,
            icon,
            page,
            label: page,
            setting: undefined,
            score: Math.max(
              match(page),
              title === SettingsLabel.Philharmonic
                ? match(t('nav.agents.title'))
                : 0,
              title === SettingsLabel.AmazonS3
                ? Math.max(
                    match('AWS S3'),
                    match('Cloudflare R2'),
                    match('Alibaba Cloud OSS'),
                    match('Aliyun OSS')
                  )
                : 0
            )
          },
          ...(SETTINGS_SEARCH_KEYS[title] ?? []).map((setting) => {
            const label = t(setting)
            return { title, icon, page, label, setting, score: match(label) }
          })
        ]
      })
      .filter((result) => result.score > 0)
      .toSorted((a, b) => b.score - a.score)
  }, [search, t])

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

        <InputGroup focusRing={false}>
          <InputGroupInput
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t('common.searchPlaceholder')}
            aria-label={t('common.searchPlaceholder')}
            data-testid={TEST_IDS.settings.search}
            onKeyDown={(event) => {
              if (event.nativeEvent.isComposing) return
              if (event.key === 'Escape' && query) {
                event.preventDefault()
                setQuery('')
              }
              if (event.key === 'Enter' && results[0]) {
                event.preventDefault()
                setActive(results[0].title, results[0].setting)
              }
            }}
          />
          <InputGroupAddon align="inline-start">
            <HugeiconsIcon icon={SearchIcon} />
          </InputGroupAddon>
        </InputGroup>
      </SidebarHeader>
      <SidebarContent>
        {search ? (
          <SidebarGroup>
            {results.length === 0 ? (
              <p
                role="status"
                className="text-muted-foreground px-2 py-3 text-sm"
              >
                {t('common.searchNoResults')}
              </p>
            ) : (
              <SidebarMenu className="gap-0.5">
                {results.map(({ title, icon, page, label, setting }) => (
                  <SidebarMenuItem key={`${title}:${setting ?? ''}`}>
                    <SidebarMenuButton
                      className="h-auto min-h-8 py-2"
                      title={label}
                      isActive={
                        title === active && (setting ?? null) === activeSetting
                      }
                      onClick={() => setActive(title, setting)}
                    >
                      {icon && <HugeiconsIcon icon={icon} aria-hidden="true" />}
                      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                        <span className="truncate">{label}</span>
                        {setting && (
                          <span className="text-muted-foreground truncate text-xs">
                            {page}
                          </span>
                        )}
                      </span>
                    </SidebarMenuButton>
                  </SidebarMenuItem>
                ))}
              </SidebarMenu>
            )}
          </SidebarGroup>
        ) : (
          menus.navMain.map((group) => (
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
          ))
        )}
      </SidebarContent>
    </Sidebar>
  )
}
