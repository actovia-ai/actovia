import { TEST_IDS } from '@actovia/shared/constants/test-ids'
import { CodeIcon, Copy01Icon } from '@hugeicons/core-free-icons'
import { HugeiconsIcon } from '@hugeicons/react'
import { useId, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { useClipboard } from '@/hooks/use-clipboard'

import type { McpTokenRecommendation } from './mcp-recommendations'

export function McpConfigPreview({
  json,
  disabled
}: {
  json: string
  disabled: boolean
}) {
  const { t } = useTranslation(['settings', 'common'])
  const { copied, handleCopy } = useClipboard()
  const label = t('settings:mcpServers.json.preview')
  return (
    <Dialog>
      <DialogTrigger
        render={
          <Button
            type="button"
            disabled={disabled}
            variant="outline"
            size="lg"
            className="w-9 px-0 @sm:w-auto @sm:px-2.5"
            aria-label={label}
            title={label}
            data-testid={TEST_IDS.mcpServers.preview}
          />
        }
      >
        <HugeiconsIcon icon={CodeIcon} />
        <span className="hidden @sm:inline">{label}</span>
      </DialogTrigger>
      <DialogContent className="sm:max-w-2xl" showCloseButton={false}>
        <DialogHeader>
          <DialogTitle>{label}</DialogTitle>
          <DialogDescription>
            {t('settings:mcpServers.json.description')}
          </DialogDescription>
        </DialogHeader>
        <pre
          className="bg-muted/60 max-h-[60dvh] min-w-0 overflow-auto overscroll-contain rounded-lg p-3 font-mono text-xs leading-relaxed select-text"
          tabIndex={0}
          aria-label={label}
        >
          <code>{json}</code>
        </pre>
        <DialogFooter>
          <DialogClose render={<Button type="button" variant="outline" />}>
            {t('common:action.close')}
          </DialogClose>
          <Button type="button" onClick={() => void handleCopy(json)}>
            <HugeiconsIcon icon={Copy01Icon} />
            {copied === json
              ? t('common:state.copied')
              : t('common:action.copy')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

export function McpTokenSetup({
  preset,
  pending,
  onClose,
  onAdd
}: {
  preset: McpTokenRecommendation
  pending: boolean
  onClose: () => void
  onAdd: (token: string) => Promise<boolean>
}) {
  const { t } = useTranslation(['settings', 'common'])
  const [token, setToken] = useState('')
  const tokenId = useId()
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !pending) onClose()
      }}
    >
      <DialogContent showCloseButton={false}>
        <DialogHeader>
          <DialogTitle>{preset.name}</DialogTitle>
          <DialogDescription>
            {t('settings:mcpServers.directory.tokenHelp')}{' '}
            <a href={preset.docs} target="_blank" rel="noopener noreferrer">
              {t('settings:mcpServers.directory.guide')}
            </a>
          </DialogDescription>
        </DialogHeader>
        <form
          className="grid gap-4"
          onSubmit={(event) => {
            event.preventDefault()
            event.stopPropagation()
            if (token.trim() && !pending)
              void onAdd(token.trim()).then((added) => {
                if (added) onClose()
              })
          }}
        >
          <div className="grid gap-1.5">
            <label htmlFor={tokenId} className="text-sm font-medium">
              {t('settings:mcpServers.directory.accessToken')}
            </label>
            <Input
              id={tokenId}
              type="password"
              autoComplete="off"
              required
              value={token}
              onChange={(event) => setToken(event.currentTarget.value)}
            />
          </div>
          <DialogFooter>
            <DialogClose
              render={
                <Button type="button" variant="outline" disabled={pending} />
              }
            >
              {t('common:action.cancel')}
            </DialogClose>
            <Button type="submit" disabled={pending || !token.trim()}>
              {t('settings:mcpServers.form.addServerButton')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
