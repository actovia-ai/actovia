import { TEST_IDS } from '@actovia/shared/constants/test-ids'
import {
  Add01Icon,
  ArrowUpRight01Icon,
  CheckmarkCircle02Icon,
  Key01Icon
} from '@hugeicons/core-free-icons'
import { HugeiconsIcon } from '@hugeicons/react'
import { useId } from 'react'
import { useTranslation } from 'react-i18next'

import { Button } from '@/components/ui/button'
import type { McpServerItem } from '@/services/mcp-service'

import { McpFavicon } from './mcp-brands'

const groups = [
  'workspace',
  'development',
  'design',
  'travel',
  'business'
] as const
type McpGroup = (typeof groups)[number]

type McpCatalogEntry = {
  id: string
  name: string
  group: McpGroup
  iconSite: string
} & (
  | { setup: 'quick'; url: string }
  | { setup: 'token'; url: string; docs: string }
  | { setup: 'guide'; docs: string }
)

export const MCP_RECOMMENDATIONS = [
  {
    id: 'notion',
    name: 'Notion',
    group: 'workspace',
    iconSite:
      'https://www.google.com/s2/favicons?domain=https://notion.so&sz=256',
    setup: 'quick',
    url: 'https://mcp.notion.com/mcp'
  },
  {
    id: 'linear',
    name: 'Linear',
    group: 'workspace',
    iconSite:
      'https://www.google.com/s2/favicons?domain=https://linear.app&sz=256',
    setup: 'quick',
    url: 'https://mcp.linear.app/mcp/readonly'
  },
  {
    id: 'gmail',
    name: 'Gmail',
    group: 'workspace',
    iconSite:
      'https://www.google.com/s2/favicons?domain=https://mail.google.com&sz=256',
    setup: 'guide',
    docs: 'https://developers.google.com/workspace/guides/configure-mcp-servers'
  },
  {
    id: 'googleWorkspace',
    name: 'Google Workspace',
    group: 'workspace',
    iconSite:
      'https://www.google.com/s2/favicons?domain=https://drive.google.com&sz=256',
    setup: 'guide',
    docs: 'https://developers.google.com/workspace/guides/configure-mcp-servers'
  },
  {
    id: 'microsoftLearn',
    name: 'Microsoft Learn',
    group: 'workspace',
    iconSite:
      'https://www.google.com/s2/favicons?domain=https://microsoft.com&sz=256',
    setup: 'quick',
    url: 'https://learn.microsoft.com/api/mcp'
  },
  {
    id: 'outlook',
    name: 'Outlook',
    group: 'workspace',
    iconSite:
      'https://www.google.com/s2/favicons?domain=https://outlook.com&sz=256',
    setup: 'guide',
    docs: 'https://learn.microsoft.com/en-us/microsoft-agent-365/developer/tooling'
  },
  {
    id: 'github',
    name: 'GitHub',
    group: 'development',
    iconSite: 'https://github.githubassets.com/favicons/favicon.svg',
    setup: 'token',
    url: 'https://api.githubcopilot.com/mcp/readonly',
    docs: 'https://github.com/github/github-mcp-server/blob/main/docs/server-configuration.md'
  },
  {
    id: 'supabase',
    name: 'Supabase',
    group: 'development',
    iconSite:
      'https://www.google.com/s2/favicons?domain=https://supabase.com&sz=256',
    setup: 'quick',
    url: 'https://mcp.supabase.com/mcp?read_only=true'
  },
  {
    id: 'sentry',
    name: 'Sentry',
    group: 'development',
    iconSite:
      'https://www.google.com/s2/favicons?domain=https://sentry.io&sz=256',
    setup: 'quick',
    url: 'https://mcp.sentry.dev/mcp'
  },
  {
    id: 'context7',
    name: 'Context7',
    group: 'development',
    iconSite:
      'https://www.google.com/s2/favicons?domain=https://context7.com&sz=256',
    setup: 'quick',
    url: 'https://mcp.context7.com/mcp/oauth'
  },
  {
    id: 'cloudflare',
    name: 'Cloudflare',
    group: 'development',
    iconSite:
      'https://www.google.com/s2/favicons?domain=https://cloudflare.com&sz=256',
    setup: 'quick',
    url: 'https://mcp.cloudflare.com/mcp'
  },
  {
    id: 'vercel',
    name: 'Vercel',
    group: 'development',
    iconSite:
      'https://www.google.com/s2/favicons?domain=https://vercel.com&sz=256',
    setup: 'guide',
    docs: 'https://vercel.com/docs/agent-resources/vercel-mcp'
  },
  {
    id: 'figma',
    name: 'Figma',
    group: 'design',
    iconSite:
      'https://www.google.com/s2/favicons?domain=https://figma.com&sz=256',
    setup: 'guide',
    docs: 'https://developers.figma.com/docs/figma-mcp-server/'
  },
  {
    id: 'canva',
    name: 'Canva',
    group: 'design',
    iconSite:
      'https://www.google.com/s2/favicons?domain=https://canva.com&sz=256',
    setup: 'quick',
    url: 'https://mcp.canva.com/mcp'
  },
  {
    id: 'booking',
    name: 'Booking.com',
    group: 'travel',
    iconSite:
      'https://www.google.com/s2/favicons?domain=https://booking.com&sz=256',
    setup: 'quick',
    url: 'https://demandapi-mcp.booking.com/v1/mcp/2438770'
  },
  {
    id: 'skyscanner',
    name: 'Skyscanner',
    group: 'travel',
    iconSite:
      'https://www.google.com/s2/favicons?domain=https://skyscanner.net&sz=256',
    setup: 'guide',
    docs: 'https://developers.skyscanner.net/docs/mcp-server'
  },
  {
    id: 'tripadvisor',
    name: 'Tripadvisor',
    group: 'travel',
    iconSite:
      'https://www.google.com/s2/favicons?domain=https://tripadvisor.com&sz=256',
    setup: 'quick',
    url: 'https://docs.terra.tripadvisor.com/mcp'
  },
  {
    id: 'hubspot',
    name: 'HubSpot',
    group: 'business',
    iconSite:
      'https://www.google.com/s2/favicons?domain=https://hubspot.com&sz=256',
    setup: 'quick',
    url: 'https://mcp.hubspot.com'
  },
  {
    id: 'stripe',
    name: 'Stripe',
    group: 'business',
    iconSite:
      'https://www.google.com/s2/favicons?domain=https://stripe.com&sz=256',
    setup: 'quick',
    url: 'https://mcp.stripe.com/'
  },
  {
    id: 'paypal',
    name: 'PayPal',
    group: 'business',
    iconSite:
      'https://www.google.com/s2/favicons?domain=https://paypal.com&sz=256',
    setup: 'quick',
    url: 'https://mcp.paypal.com/mcp'
  },
  {
    id: 'ibkr',
    name: 'Interactive Brokers',
    group: 'business',
    iconSite:
      'https://www.google.com/s2/favicons?domain=https://interactivebrokers.com&sz=256',
    setup: 'quick',
    url: 'https://api.ibkr.com/v1/api/mcp-public'
  }
] as const satisfies readonly McpCatalogEntry[]

export type McpRecommendation = (typeof MCP_RECOMMENDATIONS)[number]
export type AddableMcpRecommendation = Exclude<
  McpRecommendation,
  { setup: 'guide' }
>
export type McpTokenRecommendation = Extract<
  McpRecommendation,
  { setup: 'token' }
>
type CatalogItem = { preset: McpRecommendation; description: string }

function normalizedUrl(url: string | null | undefined) {
  return url?.trim().replace(/\/$/u, '')
}

function alreadyAdded(
  servers: McpServerItem[],
  preset: AddableMcpRecommendation
) {
  return servers.some(
    (server) =>
      normalizedUrl(server.url) === normalizedUrl(preset.url) ||
      server.name.toLowerCase() === preset.name.toLowerCase()
  )
}

function ProviderIcon({ preset }: { preset: McpCatalogEntry }) {
  return (
    <span
      aria-hidden="true"
      className="bg-muted grid size-8 shrink-0 place-items-center overflow-hidden rounded-md"
    >
      <McpFavicon src={preset.iconSite} />
    </span>
  )
}

export function McpRecommendations({
  entries,
  servers,
  pending,
  onAdd
}: {
  entries: CatalogItem[]
  servers: McpServerItem[]
  pending: boolean
  onAdd: (preset: AddableMcpRecommendation, description: string) => void
}) {
  const { t } = useTranslation('settings')
  const headingId = useId()
  return (
    <section aria-labelledby={headingId} className="@container grid gap-5">
      <h2 id={headingId} className="text-base font-semibold tracking-tight">
        {t('mcpServers.recommendations.title')}
      </h2>
      {groups.map((group) => {
        const items = entries.filter(({ preset }) => preset.group === group)
        if (items.length === 0) return null
        const groupId = `${headingId}-${group}`
        return (
          <section
            key={group}
            aria-labelledby={groupId}
            className="grid gap-2.5"
          >
            <h3
              id={groupId}
              className="text-muted-foreground px-0.5 text-xs font-medium"
            >
              {t(`mcpServers.directory.groups.${group}`)}
            </h3>
            <ul role="list" className="grid gap-x-4 gap-y-2 @lg:grid-cols-2">
              {items.map(({ preset, description }) => {
                const nameId = `${headingId}-${preset.id}`
                const actionId = `${nameId}-action`
                const added =
                  preset.setup !== 'guide' && alreadyAdded(servers, preset)
                const action = added
                  ? t('mcpServers.recommendations.added')
                  : preset.setup === 'guide'
                    ? t('mcpServers.directory.guide')
                    : preset.setup === 'token'
                      ? t('mcpServers.directory.setupToken')
                      : t('mcpServers.form.addServerButton')
                return (
                  <li
                    key={preset.id}
                    className="bg-card grid min-w-0 grid-cols-[2rem_minmax(0,1fr)_auto] items-start gap-3 rounded-xl border p-3"
                  >
                    <ProviderIcon preset={preset} />
                    <div className="grid min-w-0 gap-0.5">
                      <h4
                        id={nameId}
                        className="text-sm font-semibold break-words"
                      >
                        {preset.name}
                      </h4>
                      <p className="text-muted-foreground text-xs leading-relaxed break-words">
                        {description}
                      </p>
                    </div>
                    {preset.setup === 'guide' ? (
                      <a
                        href={preset.docs}
                        target="_blank"
                        rel="noopener noreferrer"
                        aria-labelledby={`${actionId} ${nameId}`}
                        title={action}
                        className="text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:ring-ring border-border grid size-8 place-items-center rounded-lg border focus-visible:ring-2 focus-visible:outline-none pointer-coarse:size-12"
                      >
                        <HugeiconsIcon
                          icon={ArrowUpRight01Icon}
                          className="size-4"
                        />
                        <span id={actionId} className="sr-only">
                          {action}
                        </span>
                      </a>
                    ) : (
                      <Button
                        type="button"
                        size="icon"
                        variant={added ? 'ghost' : 'outline'}
                        className="pointer-coarse:size-12"
                        disabled={pending || added}
                        aria-labelledby={`${actionId} ${nameId}`}
                        title={action}
                        data-testid={`${TEST_IDS.mcpServers.recommendation}-${preset.id}`}
                        onClick={() => onAdd(preset, description)}
                      >
                        <HugeiconsIcon
                          icon={
                            added
                              ? CheckmarkCircle02Icon
                              : preset.setup === 'token'
                                ? Key01Icon
                                : Add01Icon
                          }
                        />
                        <span id={actionId} className="sr-only">
                          {action}
                        </span>
                      </Button>
                    )}
                  </li>
                )
              })}
            </ul>
          </section>
        )
      })}
    </section>
  )
}
