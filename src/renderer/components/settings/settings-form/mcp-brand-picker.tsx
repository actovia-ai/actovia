import { TEST_IDS } from '@actovia/shared/constants/test-ids'
import { PlugIcon } from '@hugeicons/core-free-icons'
import { HugeiconsIcon } from '@hugeicons/react'
import { useId, useState } from 'react'
import { useTranslation } from 'react-i18next'

import {
  Combobox,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxInput,
  ComboboxItem,
  ComboboxList
} from '@/components/ui/combobox'
import { Input } from '@/components/ui/input'
import { cn } from '@/lib/utils'

import { IconTile } from '../settings-kit'
import {
  MCP_BRANDS,
  type McpAppearance,
  McpBrandMark,
  McpWebsiteMark,
  mcpBrand,
  websiteHostname
} from './mcp-brands'

export function McpBrandPicker({
  value,
  onChange
}: {
  value: McpAppearance | null
  onChange: (value: McpAppearance | null) => void
}) {
  const { t } = useTranslation('settings')
  const brandId = useId()
  const siteId = useId()
  const brand = value && 'brand' in value ? mcpBrand(value.brand) : undefined
  const website = value && 'site' in value ? value.site : ''
  const [previewSite, setPreviewSite] = useState(() => websiteHostname(website))
  const [visitedSite, setVisitedSite] = useState(false)
  const hostname = websiteHostname(website)
  const showWebsite = previewSite !== null && previewSite === hostname
  const invalidWebsite = Boolean(visitedSite && website.trim() && !hostname)

  return (
    <div className="@container">
      <div className="flex flex-wrap items-start gap-3">
        <IconTile className="mt-5">
          {brand ? (
            <McpBrandMark brand={brand} className="size-full" />
          ) : showWebsite ? (
            <McpWebsiteMark key={previewSite} site={previewSite} />
          ) : (
            <HugeiconsIcon icon={PlugIcon} aria-hidden="true" />
          )}
        </IconTile>
        <div className="grid min-w-0 flex-1 basis-48 gap-3 @lg:grid-cols-2">
          <div className="grid min-w-0 content-start gap-1.5">
            <label
              htmlFor={brandId}
              className="text-muted-foreground text-xs font-medium"
            >
              {t('mcpServers.appearance.brand')}
            </label>
            <Combobox
              items={MCP_BRANDS}
              itemToStringLabel={(option) => option.name}
              itemToStringValue={(option) => option.id}
              value={brand ?? null}
              onValueChange={(option) => {
                if (option) onChange({ brand: option.id })
                else if (brand) onChange(null)
              }}
            >
              <ComboboxInput
                id={brandId}
                className="w-full"
                showClear
                autoComplete="off"
                placeholder={t('mcpServers.appearance.search')}
                data-testid={TEST_IDS.mcpServers.brand}
              />
              <ComboboxContent>
                <ComboboxEmpty>
                  {t('mcpServers.appearance.empty')}
                </ComboboxEmpty>
                <ComboboxList>
                  {(option) => (
                    <ComboboxItem key={option.id} value={option}>
                      <McpBrandMark brand={option} className="size-6" />
                      <span className="truncate">{option.name}</span>
                    </ComboboxItem>
                  )}
                </ComboboxList>
              </ComboboxContent>
            </Combobox>
          </div>
          <div className="grid min-w-0 content-start gap-1.5">
            <label
              htmlFor={siteId}
              className="text-muted-foreground text-xs font-medium"
            >
              {t('mcpServers.appearance.website')}
            </label>
            <Input
              id={siteId}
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
                'text-destructive text-xs',
                !invalidWebsite && 'hidden'
              )}
            >
              {t('mcpServers.appearance.invalid')}
            </p>
          </div>
        </div>
      </div>
    </div>
  )
}
