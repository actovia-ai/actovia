import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'

import { Command, CommandInput, CommandList } from '@/components/ui/command'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog'
import { Kbd, KbdGroup } from '@/components/ui/kbd'

/** The shared search palette for chats and groups. */
export function ConversationSearchDialog({
  open,
  onOpenChange,
  title,
  description,
  placeholder,
  query,
  onQueryChange,
  children
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  title: string
  description?: string
  placeholder: string
  query: string
  onQueryChange: (query: string) => void
  children: ReactNode
}) {
  const { t } = useTranslation('chat')
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        showCloseButton={false}
        // Pinned near the top, so the input stays where it is as the list
        // grows and shrinks; past the cap the list scrolls under it.
        className="top-[10vh] flex max-h-[min(80vh,560px)] translate-y-0 flex-col gap-0 overflow-hidden p-0 md:max-w-[680px] md:min-w-[680px]"
      >
        <DialogHeader className="sr-only">
          <DialogTitle>{title}</DialogTitle>
          {description && <DialogDescription>{description}</DialogDescription>}
        </DialogHeader>
        <Command
          shouldFilter={false}
          className="min-h-0 flex-1 rounded-none bg-transparent p-1.5"
        >
          <CommandInput
            value={query}
            onValueChange={onQueryChange}
            placeholder={placeholder}
            aria-label={title}
            autoFocus
          />
          <CommandList className="max-h-none min-h-0 flex-1 pt-1.5">
            {children}
          </CommandList>
        </Command>
        {/* What the keys do, once, at the foot — the rows stay clean. */}
        <footer className="border-border text-muted-foreground flex shrink-0 items-center gap-4 border-t px-4 py-2 text-xs">
          <span className="flex items-center gap-1.5">
            <KbdGroup>
              <Kbd>↑</Kbd>
              <Kbd>↓</Kbd>
            </KbdGroup>
            {t('sidebar.search.hint.move')}
          </span>
          <span className="flex items-center gap-1.5">
            <Kbd>↵</Kbd>
            {t('sidebar.search.hint.open')}
          </span>
          <span className="flex items-center gap-1.5">
            <Kbd>{'esc'}</Kbd>
            {t('sidebar.search.hint.close')}
          </span>
        </footer>
      </DialogContent>
    </Dialog>
  )
}
