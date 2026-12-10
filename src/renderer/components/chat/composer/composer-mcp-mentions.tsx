import { PlugIcon } from '@hugeicons/core-free-icons'
import { HugeiconsIcon } from '@hugeicons/react'

import {
  McpFavicon,
  inferMcpBrand,
  mcpBrand,
  savedMcpAppearance
} from '@/components/settings/settings-form/mcp-brands'
import { composerTrigger } from '@/lib/group-composer'
import type { McpServerItem } from '@/services/mcp-service'

import {
  ComposerSuggestions,
  useComposerSuggestions,
  type ComposerSuggestion
} from './composer-suggestions'

export type McpServerMention = Pick<McpServerItem, 'id' | 'name'>

interface McpServerOption extends ComposerSuggestion {
  server: McpServerMention
}

function McpMentionIcon({ server }: { server: McpServerItem }) {
  const appearance = savedMcpAppearance(server.extraConfig)
  const site = appearance && 'site' in appearance ? appearance.site : undefined
  const brand =
    appearance && 'brand' in appearance
      ? mcpBrand(appearance.brand)
      : inferMcpBrand(server)
  const iconSite = site ?? brand?.iconSite

  return (
    <span
      aria-hidden="true"
      className="bg-accent grid size-4 shrink-0 place-items-center overflow-hidden rounded-xs"
    >
      {iconSite ? (
        <McpFavicon site={iconSite} className="rounded-xs" />
      ) : (
        <HugeiconsIcon icon={PlugIcon} className="size-4" />
      )}
    </span>
  )
}

export function useComposerMcpMentions({
  text,
  caret,
  servers,
  mentions,
  noDescription,
  onMention
}: {
  text: string
  caret: number
  servers: McpServerItem[]
  mentions: McpServerMention[]
  noDescription: (name: string) => string
  onMention: (mention: McpServerMention, start: number, end: number) => void
}) {
  const trigger = composerTrigger(text, caret)
  const query = trigger?.query.toLocaleLowerCase() ?? ''
  return useComposerSuggestions<McpServerOption>({
    active: trigger?.kind === 'mention',
    options: servers
      .filter(
        (server) =>
          server.isActive === true &&
          server.authStatus !== 'unauthorized' &&
          server.authStatus !== 'authorizing' &&
          !mentions.some((mention) => mention.id === server.id) &&
          `${server.name} ${server.description ?? ''}`
            .toLocaleLowerCase()
            .includes(query)
      )
      .map((server) => ({
        id: server.id,
        label: server.name,
        description: server.description || noDescription(server.name),
        server: { id: server.id, name: server.name },
        icon: <McpMentionIcon server={server} />
      })),
    onSelect: (option) => {
      if (trigger?.kind === 'mention')
        onMention(option.server, trigger.start, trigger.end)
    }
  })
}

export const ComposerMcpMentionMenu = ComposerSuggestions<McpServerOption>
