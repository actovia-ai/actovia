import { TEST_IDS } from '@actovia/shared/constants/test-ids'
import {
  SearchIcon,
  Delete02Icon,
  EditIcon,
  SmileIcon,
  Copy01Icon,
  DashboardSquare01Icon,
  UserGroupIcon
} from '@hugeicons/core-free-icons'
import { HugeiconsIcon } from '@hugeicons/react'
import { useHotkey } from '@tanstack/react-hotkeys'
import { differenceInCalendarDays, isToday, isYesterday } from 'date-fns'
import { useMemo, useState } from 'react'
import { Trans, useTranslation } from 'react-i18next'

import { ConversationSearchDialog } from '@/components/app/conversation-search-dialog'
import { WindowToolbar } from '@/components/app/window-drag-region'
import { WorkspaceSwitcher } from '@/components/app/workspace-switcher'
import { PhilharmonicEmptyState } from '@/components/philharmonic/empty-state'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle
} from '@/components/ui/alert-dialog'
import { Button } from '@/components/ui/button'
import { CommandItem, CommandShortcut } from '@/components/ui/command'
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuTrigger
} from '@/components/ui/context-menu'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Kbd } from '@/components/ui/kbd'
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
import { toast } from '@/components/ui/toast'
import { useClipboard } from '@/hooks/use-clipboard'
import { MOD_KEY } from '@/hooks/use-keyboard-shortcuts'
import { useSettings } from '@/hooks/use-settings'
import { NavFooter } from '@/layouts/chat-layout/nav-footer'
import { makeFormatters } from '@/lib/format'
import { i18n } from '@/lib/i18n'
import { plainText } from '@/lib/plain-text'
import { cn } from '@/lib/utils'
import type { AgentData, ConversationData } from '@/stores/philharmonic'

import { GroupEmojiPicker } from './group-emoji-picker'
import { NewGroupButton } from './new-group-button'
import { PmAvatar } from './pm-avatar'

export type ConfigPage = 'workforce' | 'dashboard'

export function DeleteGroupDescription({ title }: { title: string }) {
  return (
    <Trans
      ns="philharmonic"
      i18nKey="chat.conversationList.deleteDialog.description"
      values={{ title }}
    >
      <span className="bg-muted rounded-sm px-1.5 py-0.5 text-xs">{title}</span>{' '}
      and all its messages, tasks, and executions will be permanently removed.
    </Trans>
  )
}

const fmt = () => makeFormatters(i18n.resolvedLanguage ?? i18n.language ?? 'en')

/** Smart timestamp, in the user's locale: the time today, 'Yesterday', the day's name within the week, else the date. */
function smartTime(iso: string): string {
  try {
    const d = new Date(iso)
    if (isToday(d))
      return fmt().dateTime(d, { hour: 'numeric', minute: '2-digit' })
    if (isYesterday(d)) return i18n.t('philharmonic:chat.dateLabels.yesterday')
    const diff = differenceInCalendarDays(new Date(), d)
    if (diff < 7) return fmt().dateTime(d, { weekday: 'short' })
    return fmt().dateTime(d, { month: 'numeric', day: 'numeric' })
  } catch {
    return ''
  }
}

/** The list's line under a group: who spoke last and what they said, as plain text. */
export function previewLine(
  latest: ConversationData['latestMessage'],
  agentsById: Record<string, AgentData>
): string {
  if (!latest) return ''
  // The PM writes Markdown; `**Line 77:**` and backticks read as noise here.
  const text = plainText(latest.content)
  if (latest.role === 'system') return text
  const senderLabel =
    latest.role === 'user'
      ? i18n.t('common:state.you')
      : latest.role === 'pm'
        ? i18n.t('philharmonic:chat.roles.pm')
        : latest.agentId
          ? (agentsById[latest.agentId]?.name ??
            i18n.t('philharmonic:chat.roles.employeeFallback'))
          : i18n.t('philharmonic:chat.roles.employeeFallback')
  return `${senderLabel}: ${text}`
}

export function ConversationList({
  conversations,
  agentsById,
  activeId,
  activePage,
  activeRunning = false,
  onSelect,
  onCreate,
  onDelete,
  onRename,
  onNavigateConfig,
  onChangeIcon
}: {
  conversations: ConversationData[]
  agentsById: Record<string, AgentData>
  activeId: string | null
  activePage: 'chat' | ConfigPage
  activeRunning?: boolean
  onSelect: (id: string) => void
  onCreate: () => void
  onDelete: (id: string) => void | Promise<void>
  onRename: (id: string, title: string) => void | Promise<void>
  onChangeIcon: (id: string, icon: string) => Promise<void>
  onNavigateConfig: (page: ConfigPage) => void
}) {
  const [editingIcon, setEditingIcon] = useState<ConversationData | null>(null)
  const [savingIcon, setSavingIcon] = useState(false)
  const [iconError, setIconError] = useState(false)
  const { t } = useTranslation(['common', 'philharmonic', 'chat'])
  const { handleCopy } = useClipboard()
  const copyId = async (id: string) => {
    if (await handleCopy(id)) {
      toast.add({ type: 'success', title: t('chat:sidebar.history.idCopied') })
    }
  }
  const configNav = useMemo(
    () => [
      {
        page: 'workforce' as const,
        label: t('philharmonic:chat.conversationList.configNav.workforce'),
        icon: UserGroupIcon
      },
      {
        page: 'dashboard' as const,
        label: t('philharmonic:chat.conversationList.configNav.dashboard'),
        icon: DashboardSquare01Icon
      }
    ],
    [t]
  )
  const [confirming, setConfirming] = useState<ConversationData | null>(null)
  // The group being renamed and the title typed so far; as Chat's sidebar
  // does it, from the row's menu, not in the group's header.
  const [renaming, setRenaming] = useState<{
    id: string
    title: string
  } | null>(null)
  const commitRename = () => {
    if (!renaming) return
    const title = renaming.title.trim()
    const before = conversations.find((c) => c.id === renaming.id)?.title
    setRenaming(null)
    if (title && title !== before) void onRename(renaming.id, title)
  }
  const [query, setQuery] = useState('')
  const [searchOpen, setSearchOpen] = useState(false)
  const { data: settings } = useSettings()
  const searchShortcut = !settings?.keyboardShortcuts?.disabled?.includes(
    'search-chat-history'
  )
  useHotkey('Mod+Shift+F', () => setSearchOpen(true), {
    enabled: searchShortcut
  })
  const searchTitle = t('philharmonic:chat.conversationList.searchPlaceholder')
  const changeSearchOpen = (open: boolean) => {
    setSearchOpen(open)
    if (!open) setQuery('')
  }

  const filtered = useMemo(() => {
    if (!query.trim()) return conversations.slice(0, 8)
    const q = query.trim().toLowerCase()
    return conversations.filter((c) => {
      const inTitle = c.title.toLowerCase().includes(q)
      const inPreview =
        c.latestMessage?.content?.toLowerCase().includes(q) ?? false
      return inTitle || inPreview
    })
  }, [conversations, query])

  return (
    <Sidebar collapsible="none" className="h-full w-full">
      <SidebarHeader className="pt-0">
        <WindowToolbar reserveTrafficLights className="-mx-2">
          <SidebarTrigger />
          <NewGroupButton onCreate={onCreate} />
        </WindowToolbar>
        <div className="flex items-center px-1">
          <WorkspaceSwitcher />
        </div>
        <Button
          variant="outline"
          className="text-muted-foreground bg-foreground/5 hover:bg-foreground/10 focus-visible:border-input aria-expanded:border-input dark:bg-input/30 dark:focus-visible:border-input dark:aria-expanded:border-input w-full justify-start border-transparent font-normal focus-visible:ring-0 dark:border-transparent"
          aria-haspopup="dialog"
          aria-expanded={searchOpen}
          onClick={() => changeSearchOpen(true)}
        >
          <HugeiconsIcon icon={SearchIcon} />
          {searchTitle}
          {searchShortcut && <Kbd className="ms-auto">{MOD_KEY}⇧F</Kbd>}
        </Button>
      </SidebarHeader>

      <SidebarContent>
        {conversations.length === 0 ? (
          <PhilharmonicEmptyState
            title={t('philharmonic:chat.conversationList.emptyState.title')}
            description={t(
              'philharmonic:chat.conversationList.emptyState.description'
            )}
            action={{
              label: t(
                'philharmonic:chat.conversationList.emptyState.createButton'
              ),
              onClick: onCreate
            }}
          />
        ) : (
          <SidebarMenu className="gap-0.5 px-2">
            {conversations.map((c) => {
              const isActive = activePage === 'chat' && c.id === activeId
              const preview = previewLine(c.latestMessage, agentsById)
              return (
                <SidebarMenuItem key={c.id}>
                  <ContextMenu>
                    <ContextMenuTrigger>
                      <button
                        type="button"
                        onClick={() => onSelect(c.id)}
                        // Grok's list (ISSUE-272): a roomy row under a big
                        // round avatar, the group on show in the sidebar's
                        // own active fill — no outline (owner: the outlined
                        // card looked heavy).
                        className={cn(
                          'flex w-full items-center gap-2.5 rounded-lg px-2 py-2 text-left transition-colors duration-150 ease-out',
                          isActive
                            ? 'bg-sidebar-accent'
                            : 'hover:bg-sidebar-accent/60'
                        )}
                      >
                        <PmAvatar
                          seed={c.id}
                          icon={c.icon}
                          size={34}
                          motion={
                            isActive
                              ? activeRunning
                                ? 'working'
                                : 'idle'
                              : undefined
                          }
                        />
                        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                          <span className="flex items-baseline justify-between gap-2">
                            <span className="truncate text-sm font-medium">
                              {c.title}
                            </span>
                            <span className="text-muted-foreground text-2xs shrink-0 tabular-nums">
                              {smartTime(c.lastMessageAt)}
                            </span>
                          </span>
                          <span className="text-muted-foreground truncate text-xs">
                            {preview ||
                              t(
                                'philharmonic:chat.conversationList.noMessagesYetPreview'
                              )}
                          </span>
                        </span>
                      </button>
                    </ContextMenuTrigger>
                    <ContextMenuContent>
                      <ContextMenuItem
                        data-testid={TEST_IDS.philharmonic.changeIcon}
                        onClick={() => {
                          setIconError(false)
                          setEditingIcon(c)
                        }}
                      >
                        <HugeiconsIcon
                          icon={SmileIcon}
                          className="mr-1.5 h-3.5 w-3.5"
                        />
                        {t('philharmonic:emoji.change')}
                      </ContextMenuItem>
                      <ContextMenuItem
                        onClick={() =>
                          setRenaming({ id: c.id, title: c.title })
                        }
                      >
                        <HugeiconsIcon
                          icon={EditIcon}
                          className="mr-1.5 h-3.5 w-3.5"
                        />
                        {t('philharmonic:chat.conversationList.rename')}
                      </ContextMenuItem>
                      <ContextMenuItem
                        data-testid={TEST_IDS.philharmonic.copyConversationId}
                        onClick={() => copyId(c.id)}
                      >
                        <HugeiconsIcon
                          icon={Copy01Icon}
                          className="mr-1.5 h-3.5 w-3.5"
                        />
                        {t('chat:sidebar.history.copyId')}
                      </ContextMenuItem>
                      <ContextMenuSeparator />
                      <ContextMenuItem
                        variant="destructive"
                        onClick={() => setConfirming(c)}
                      >
                        <HugeiconsIcon
                          icon={Delete02Icon}

                          className="mr-1.5 h-3.5 w-3.5"
                        />
                        {t('action.delete')}
                      </ContextMenuItem>
                    </ContextMenuContent>
                  </ContextMenu>
                </SidebarMenuItem>
              )
            })}
          </SidebarMenu>
        )}
      </SidebarContent>

      <SidebarFooter>
        <SidebarMenu className="gap-0.5">
          {configNav.map((item) => {
            const Icon = item.icon
            return (
              <SidebarMenuItem key={item.page}>
                <SidebarMenuButton
                  isActive={activePage === item.page}
                  onClick={() => onNavigateConfig(item.page)}
                >
                  <HugeiconsIcon icon={Icon} />
                  {item.label}
                </SidebarMenuButton>
              </SidebarMenuItem>
            )
          })}
        </SidebarMenu>
        {/* The account menu, as Chat's sidebar has it (ISSUE-276). */}
        <NavFooter />
      </SidebarFooter>

      <ConversationSearchDialog
        open={searchOpen}
        onOpenChange={changeSearchOpen}
        title={searchTitle}
        placeholder={searchTitle}
        query={query}
        onQueryChange={setQuery}
      >
        {filtered.map((group) => (
          <CommandItem
            key={group.id}
            value={group.id}
            onSelect={() => {
              changeSearchOpen(false)
              onSelect(group.id)
            }}
            className="items-start gap-3 px-3 py-2"
          >
            <span className="flex min-w-0 flex-1 flex-col gap-0.5">
              <span className="truncate text-sm">{group.title}</span>
              <span className="text-muted-foreground line-clamp-2 text-xs">
                {previewLine(group.latestMessage, agentsById)}
              </span>
            </span>
            <CommandShortcut className="pt-0.5 tracking-normal tabular-nums">
              {smartTime(group.lastMessageAt)}
            </CommandShortcut>
          </CommandItem>
        ))}
        {filtered.length === 0 && (
          <p className="text-muted-foreground px-3 py-10 text-center text-sm">
            {query.trim()
              ? t('philharmonic:chat.conversationList.searchNoMatch', {
                  query: query.trim()
                })
              : t('philharmonic:chat.conversationList.emptyState.title')}
          </p>
        )}
      </ConversationSearchDialog>

      <AlertDialog
        open={renaming !== null}
        onOpenChange={(o) => !o && setRenaming(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {t('philharmonic:chat.conversationList.renameDialog.title')}
            </AlertDialogTitle>
          </AlertDialogHeader>
          <Input
            value={renaming?.title ?? ''}
            onChange={(e) =>
              setRenaming((r) => r && { ...r, title: e.target.value })
            }
            onKeyDown={(e) => {
              // An IME's Enter commits its composition, not the name.
              if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
                e.preventDefault()
                commitRename()
              }
            }}
            autoFocus
          />
          <AlertDialogFooter>
            <AlertDialogCancel>{t('action.cancel')}</AlertDialogCancel>
            <AlertDialogAction
              disabled={!renaming?.title.trim()}
              onClick={commitRename}
            >
              {t('action.save')}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog
        open={confirming !== null}
        onOpenChange={(o) => !o && setConfirming(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {t('philharmonic:chat.conversationList.deleteDialog.title')}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {confirming ? (
                <DeleteGroupDescription title={confirming.title} />
              ) : (
                ''
              )}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t('action.cancel')}</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              onClick={async () => {
                if (!confirming) return
                const id = confirming.id
                setConfirming(null)
                await onDelete(id)
              }}
            >
              {t('action.delete')}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      <Dialog
        open={editingIcon !== null}
        onOpenChange={(open) => {
          if (!open && !savingIcon) setEditingIcon(null)
        }}
      >
        <DialogContent className="sm:max-w-sm" showCloseButton={!savingIcon}>
          <DialogHeader>
            <DialogTitle>{t('philharmonic:emoji.change')}</DialogTitle>
          </DialogHeader>
          <GroupEmojiPicker
            saving={savingIcon}
            onSelect={(icon) => {
              if (!editingIcon || savingIcon) return
              setSavingIcon(true)
              setIconError(false)
              void onChangeIcon(editingIcon.id, icon)
                .then(() => setEditingIcon(null))
                .catch(() => setIconError(true))
                .finally(() => setSavingIcon(false))
            }}
          />
          {iconError && (
            <p role="alert" className="text-destructive text-sm">
              {t('philharmonic:emoji.failed')}
            </p>
          )}
        </DialogContent>
      </Dialog>
    </Sidebar>
  )
}
