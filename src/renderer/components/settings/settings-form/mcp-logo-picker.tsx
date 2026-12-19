import { TEST_IDS } from '@actovia/shared/constants/test-ids'
import { PlugIcon } from '@hugeicons/core-free-icons'
import { HugeiconsIcon } from '@hugeicons/react'
import { useId, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { Input } from '@/components/ui/input'
import { cn } from '@/lib/utils'

import { IconTile } from '../settings-kit'
import {
  type McpAppearance,
  McpBrandMark,
  McpWebsiteMark,
  mcpBrand,
  websiteHostname
} from './mcp-brands'

export function McpLogoPicker({
  value,
  automaticBrand,
  onChange
}: {
  value: McpAppearance | null
  automaticBrand?: ReturnType<typeof mcpBrand>
  onChange: (value: McpAppearance | null) => void
}) {
  const { t } = useTranslation('settings')
  const siteId = useId()
  const brand = value && 'brand' in value ? mcpBrand(value.brand) : undefined
  // Previously selected brands remain editable as their public website.
  const website =
    value && 'site' in value ? value.site : (brand?.iconSite ?? '')
  const previewBrand = brand ?? (!website.trim() ? automaticBrand : undefined)
  const [previewSite, setPreviewSite] = useState(() => websiteHostname(website))
  const [visitedSite, setVisitedSite] = useState(false)
  const hostname = websiteHostname(website)
  const showWebsite = previewSite !== null && previewSite === hostname
  const invalidWebsite = Boolean(visitedSite && website.trim() && !hostname)

  return (
    <div className="grid grid-cols-[2rem_minmax(0,1fr)] items-center gap-x-3 gap-y-1.5">
      <label
        htmlFor={siteId}
        className="text-muted-foreground col-start-2 text-xs font-medium"
      >
        {t('mcpServers.appearance.website')}
      </label>
      <IconTile className="col-start-1 row-start-2 overflow-hidden">
        {previewBrand ? (
          <McpBrandMark brand={previewBrand} className="size-full" />
        ) : showWebsite ? (
          <McpWebsiteMark key={previewSite} site={previewSite} />
        ) : (
          <HugeiconsIcon icon={PlugIcon} aria-hidden="true" />
        )}
      </IconTile>
      <Input
        id={siteId}
        className="col-start-2 row-start-2"
        inputMode="url"
        value={website}
        autoCapitalize="none"
        autoCorrect="off"
        spellCheck={false}
        placeholder={t('examplePlaceholder', { example: 'example.com' })}
        data-testid={TEST_IDS.mcpServers.website}
        aria-invalid={invalidWebsite || undefined}
        aria-describedby={invalidWebsite ? `${siteId}-error` : undefined}
        onChange={(event) => {
          setVisitedSite(false)
          const site = event.currentTarget.value
          onChange(site ? { site } : null)
        }}
        onBlur={() => {
          setVisitedSite(true)
          setPreviewSite(hostname)
        }}
        onKeyDown={(event) => {
          if (event.key === 'Enter' && !event.nativeEvent.isComposing) {
            event.preventDefault()
            setVisitedSite(true)
            setPreviewSite(hostname)
          }
        }}
      />
      <p
        id={`${siteId}-error`}
        role="status"
        className={cn(
          'text-destructive col-start-2 text-xs',
          !invalidWebsite && 'hidden'
        )}
      >
        {t('mcpServers.appearance.invalid')}
      </p>
    </div>
  )
}
