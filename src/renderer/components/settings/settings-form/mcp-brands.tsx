import { faviconUrl } from '@actovia/shared/constants/external-urls'
import { mcpRemoteBridgeUrl } from '@actovia/shared/utils/mcp-remote-bridge'
import { PlugIcon } from '@hugeicons/core-free-icons'
import { HugeiconsIcon } from '@hugeicons/react'
import { useTheme } from 'next-themes'
import { useState } from 'react'

import { cn } from '@/lib/utils'
import type { McpServerItem } from '@/services/mcp-service'

type Brand = {
  id: string
  name: string
  iconSite: string
  hosts?: readonly string[]
}

const MCP_BRANDS: readonly Brand[] = [
  {
    id: 'alphaVantage',
    name: 'Alpha Vantage',
    iconSite: 'alphavantage.co',
    hosts: ['alphavantage.co']
  },
  {
    id: 'booking',
    name: 'Booking.com',
    iconSite: 'booking.com',
    hosts: ['booking.com']
  },
  {
    id: 'canva',
    name: 'Canva',
    iconSite: 'canva.com',
    hosts: ['canva.com']
  },
  {
    id: 'cloudflare',
    name: 'Cloudflare',
    iconSite: 'cloudflare.com',
    hosts: ['mcp.cloudflare.com']
  },
  {
    id: 'cloudflareDocs',
    name: 'Cloudflare Docs',
    iconSite: 'cloudflare.com',
    hosts: ['cloudflare.com']
  },
  {
    id: 'context7',
    name: 'Context7',
    iconSite: 'context7.com',
    hosts: ['context7.com']
  },
  {
    id: 'drawio',
    name: 'draw.io',
    iconSite: 'diagrams.net',
    hosts: ['draw.io', 'diagrams.net', 'drawio.com']
  },
  { id: 'figma', name: 'Figma', iconSite: 'figma.com', hosts: ['figma.com'] },
  {
    id: 'github',
    name: 'GitHub',
    iconSite: 'github.com',
    hosts: ['github.com', 'githubcopilot.com']
  },
  {
    id: 'gmail',
    name: 'Gmail',
    iconSite: 'mail.google.com',
    hosts: ['gmailmcp.googleapis.com', 'mail.google.com', 'gmail.com']
  },
  {
    id: 'googleMaps',
    name: 'Google Maps',
    iconSite: 'google.com',
    hosts: ['mapstools.googleapis.com']
  },
  {
    id: 'googleWorkspace',
    name: 'Google Workspace',
    iconSite: 'drive.google.com',
    hosts: [
      'workspace.google.com',
      'drive.google.com',
      'calendar.google.com',
      'docs.google.com',
      'drivemcp.googleapis.com',
      'calendarmcp.googleapis.com',
      'docsmcp.googleapis.com'
    ]
  },
  { id: 'hikki', name: 'Hikki', iconSite: 'hikki.app' },
  {
    id: 'hubspot',
    name: 'HubSpot',
    iconSite: 'hubspot.com',
    hosts: ['hubspot.com']
  },
  {
    id: 'ibkr',
    name: 'Interactive Brokers',
    iconSite: 'interactivebrokers.com',
    hosts: ['ibkr.com', 'interactivebrokers.com']
  },
  {
    id: 'intercom',
    name: 'Intercom',
    iconSite: 'intercom.com',
    hosts: ['intercom.com']
  },
  {
    id: 'linear',
    name: 'Linear',
    iconSite: 'linear.app',
    hosts: ['linear.app']
  },
  {
    id: 'microsoftLearn',
    name: 'Microsoft Learn',
    iconSite: 'microsoft.com',
    hosts: ['learn.microsoft.com']
  },
  {
    id: 'notion',
    name: 'Notion',
    iconSite: 'notion.so',
    hosts: ['notion.com', 'notion.so']
  },
  {
    id: 'outlook',
    name: 'Outlook',
    iconSite: 'outlook.com',
    hosts: ['outlook.com', 'outlook.office.com', 'outlook.office365.com']
  },
  {
    id: 'paypal',
    name: 'PayPal',
    iconSite: 'paypal.com',
    hosts: ['paypal.com']
  },
  {
    id: 'sentry',
    name: 'Sentry',
    iconSite: 'sentry.io',
    hosts: ['sentry.dev', 'sentry.io']
  },
  { id: 'slack', name: 'Slack', iconSite: 'slack.com', hosts: ['slack.com'] },
  {
    id: 'stripe',
    name: 'Stripe',
    iconSite: 'stripe.com',
    hosts: ['stripe.com']
  },
  {
    id: 'skyscanner',
    name: 'Skyscanner',
    iconSite: 'skyscanner.net',
    hosts: ['skyscanner.net', 'skyscanner.com']
  },
  {
    id: 'supabase',
    name: 'Supabase',
    iconSite: 'supabase.com',
    hosts: ['supabase.com']
  },
  {
    id: 'tripadvisor',
    name: 'Tripadvisor',
    iconSite: 'tripadvisor.com',
    hosts: ['tripadvisor.com']
  },
  {
    id: 'vercel',
    name: 'Vercel',
    iconSite: 'vercel.com',
    hosts: ['vercel.com']
  },
  {
    id: 'webflow',
    name: 'Webflow',
    iconSite: 'webflow.com',
    hosts: ['webflow.com']
  }
]

const byId = new Map(MCP_BRANDS.map((brand) => [brand.id, brand]))
export const mcpBrand = (id: string) => byId.get(id)

// Appearance is application metadata. A site stores the public hostname only.
export const MCP_APPEARANCE_KEY = 'actoviaAppearance'
export type McpAppearance = { brand: string } | { site: string }

export function websiteHostname(value: string): string | null {
  const input = value.trim()
  if (!input) return null
  try {
    const url = new URL(
      /^[a-z][a-z0-9+.-]*:\/\//iu.test(input) ? input : `https://${input}`
    )
    if (
      !['http:', 'https:'].includes(url.protocol) ||
      url.username ||
      url.password
    )
      return null
    const hostname = url.hostname.replace(/\.$/u, '')
    if (
      !/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z][a-z0-9-]{1,62}$/iu.test(
        hostname
      )
    )
      return null
    if (/\.(?:local|localhost|internal|home|lan|onion)$/iu.test(hostname))
      return null
    return hostname
  } catch {
    return null
  }
}

export function savedMcpAppearance(
  extraConfig: McpServerItem['extraConfig']
): McpAppearance | null {
  const value = extraConfig?.[MCP_APPEARANCE_KEY]
  if (typeof value !== 'object' || value === null) return null
  if (
    'brand' in value &&
    typeof value.brand === 'string' &&
    mcpBrand(value.brand)
  )
    return { brand: value.brand }
  if ('site' in value && typeof value.site === 'string') {
    const site = websiteHostname(value.site)
    if (site) return { site }
  }
  return null
}

export function mcpServerEndpoint(
  server: Pick<McpServerItem, 'transportType' | 'url' | 'command' | 'args'>
) {
  return server.transportType === 'streamable-http'
    ? server.url
    : mcpRemoteBridgeUrl(server.command, server.args)
}

export function isLocalMcpServer(endpoint: string | null) {
  if (!endpoint) return true
  try {
    const hostname = new URL(endpoint).hostname
    return (
      hostname === 'localhost' ||
      hostname.endsWith('.localhost') ||
      hostname === '[::1]' ||
      /^127(?:\.\d{1,3}){3}$/u.test(hostname)
    )
  } catch {
    return false
  }
}

export function inferMcpBrand(
  server: Pick<
    McpServerItem,
    'name' | 'transportType' | 'url' | 'command' | 'args'
  >
) {
  const endpoint = mcpServerEndpoint(server)
  if (endpoint) {
    const hostname = websiteHostname(endpoint)
    if (!hostname) return
    const exactMatch = MCP_BRANDS.find((brand) =>
      brand.hosts?.includes(hostname)
    )
    if (exactMatch) return exactMatch
    return MCP_BRANDS.find((brand) =>
      brand.hosts?.some(
        (host) => hostname === host || hostname.endsWith(`.${host}`)
      )
    )
  }
  if (/(?:^|[\\/])Hikki\.app[\\/]/iu.test(server.command ?? ''))
    return mcpBrand('hikki')
  const name = server.name.toLowerCase().replaceAll(/[^a-z0-9]+/gu, '')
  return (
    byId.get(name) ??
    MCP_BRANDS.find(
      (brand) =>
        brand.name.toLowerCase().replaceAll(/[^a-z0-9]+/gu, '') === name
    )
  )
}

export function McpBrandMark({
  brand,
  className
}: {
  brand: Brand
  className?: string
}) {
  return (
    <span
      aria-hidden="true"
      data-mcp-brand={brand.id}
      className={cn(
        'bg-accent grid size-8 shrink-0 place-items-center overflow-hidden rounded-md',
        className
      )}
    >
      <McpFavicon key={brand.iconSite} site={brand.iconSite} />
    </span>
  )
}

type McpFaviconProps =
  | { site: string; className?: string }
  | { src: string; className?: string }

export function McpFavicon(props: McpFaviconProps) {
  const { resolvedTheme } = useTheme()
  const [loadedSrc, setLoadedSrc] = useState<string>()
  const [failedSrc, setFailedSrc] = useState<string>()
  let src =
    'site' in props ? faviconUrl(`https://${props.site}`, 256) : props.src
  // GitHub ships a transparent dark mark and a white variant for dark surfaces.
  // Use the app's resolved theme consistently in the directory, picker and chat.
  if (
    src === 'https://github.githubassets.com/favicons/favicon.svg' ||
    ('site' in props && /^(?:www\.)?github\.com$/iu.test(props.site))
  ) {
    src =
      resolvedTheme === 'dark'
        ? 'https://github.githubassets.com/favicons/favicon-dark.svg'
        : 'https://github.githubassets.com/favicons/favicon.svg'
  }
  const loaded = loadedSrc === src && failedSrc !== src
  return (
    <span className="relative grid size-full place-items-center">
      {!loaded && (
        <HugeiconsIcon
          icon={PlugIcon}
          aria-hidden="true"
          className="absolute size-1/2 max-h-5 max-w-5"
        />
      )}
      {failedSrc !== src && (
        <img
          key={src}
          src={src}
          alt=""
          referrerPolicy="no-referrer"
          loading="lazy"
          className={cn(
            'size-full rounded-md object-contain',
            !loaded && 'opacity-0',
            props.className
          )}
          onLoad={() => setLoadedSrc(src)}
          onError={() => setFailedSrc(src)}
        />
      )}
    </span>
  )
}

export function McpWebsiteMark({ site }: { site: string }) {
  return <McpFavicon site={site} />
}
