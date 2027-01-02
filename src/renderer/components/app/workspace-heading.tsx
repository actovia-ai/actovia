import { SearchIcon } from '@hugeicons/core-free-icons'
import { HugeiconsIcon } from '@hugeicons/react'

import { WorkspaceSwitcher } from '@/components/app/workspace-switcher'
import { Button } from '@/components/ui/button'
import { Kbd } from '@/components/ui/kbd'
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger
} from '@/components/ui/tooltip'
import { MOD_KEY } from '@/hooks/use-keyboard-shortcuts'
import { useSettings } from '@/hooks/use-settings'

/** Each workspace opens its own search dialog from the same position. */
export function WorkspaceHeading({
  searchLabel,
  searchOpen,
  onSearch,
  searchTestId
}: {
  searchLabel: string
  searchOpen: boolean
  onSearch: () => void
  searchTestId?: string
}) {
  const { data: settings } = useSettings()
  const showShortcut = !settings?.keyboardShortcuts?.disabled?.includes(
    'search-chat-history'
  )
  return (
    <div className="flex items-center justify-between gap-1 pl-1">
      <WorkspaceSwitcher />
      <Tooltip>
        <TooltipTrigger
          render={
            <Button
              data-testid={searchTestId}
              variant="ghost"
              size="icon"
              className="no-drag text-muted-foreground hover:bg-sidebar-accent hover:text-sidebar-foreground aria-expanded:bg-sidebar-accent aria-expanded:text-sidebar-foreground"
              aria-label={searchLabel}
              aria-haspopup="dialog"
              aria-expanded={searchOpen}
              onClick={onSearch}
            />
          }
        >
          <HugeiconsIcon icon={SearchIcon} />
        </TooltipTrigger>
        <TooltipContent side="bottom" align="end">
          {searchLabel}
          {showShortcut && (
            <Kbd>{MOD_KEY === '⌘' ? '⌘⇧F' : 'Ctrl+Shift+F'}</Kbd>
          )}
        </TooltipContent>
      </Tooltip>
    </div>
  )
}
