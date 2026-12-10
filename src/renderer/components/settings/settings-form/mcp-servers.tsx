import { ErrorCode } from '@actovia/shared/constants/error-codes'
import { MCP_HOMEPAGE } from '@actovia/shared/constants/external-urls'
import { IS_WEB_CLIENT } from '@actovia/shared/constants/systems'
import { TEST_IDS } from '@actovia/shared/constants/test-ids'
import { HttpError } from '@actovia/shared/utils/http'
import { argsHoldSecret } from '@actovia/shared/utils/secret-detect'
import { useQueryClient } from '@tanstack/react-query'
import { lazy, Suspense, useCallback, useId, useState } from 'react'
import { Trans, useTranslation } from 'react-i18next'

import Markdown from '@/components/markdown/markdown'
import { toast } from '@/components/ui/toast'

const CodeEditor = lazy(() =>
  import('@/components/markdown/code-editor.js').then((m) => ({
    default: m.StandaloneCodeEditor
  }))
)
import {
  ArrowDown01Icon,
  Loading03Icon,
  EditIcon,
  Add01Icon,
  PlugIcon,
  Delete02Icon,
  Cancel01Icon,
  ViewIcon,
  LockKeyIcon,
  CheckmarkCircle02Icon,
  Logout03Icon,
  Search01Icon
} from '@hugeicons/core-free-icons'
import { HugeiconsIcon } from '@hugeicons/react'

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
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput
} from '@/components/ui/input-group'
import { Switch } from '@/components/ui/switch'
import {
  mcpKeys,
  useAuthorizeMcpServer,
  useCreateMcpServer,
  useDeleteMcpServer,
  useMcpServers,
  useMcpTools,
  useSignOutMcpServer,
  useToggleMcpServer,
  useUpdateMcpServer
} from '@/hooks/use-mcp'
import { useSecretsStatus } from '@/hooks/use-secrets-status'
import { maskUrlSecrets } from '@/lib/mask-url'
import { holdsMask } from '@/lib/secrets'
import { cn } from '@/lib/utils'
import type {
  McpServerItem,
  McpToolInfo,
  McpToolsResponse,
  McpTransportType
} from '@/services/mcp-service'

import { DestinationInput } from '../secret-fields'
import {
  ENTER,
  ENTER_UP,
  SettingsItem,
  SettingsNotice,
  staggerDelay
} from '../settings-kit'
import { SettingsRow, SettingsSection } from '../settings-row'
import { SettingsSelect } from '../settings-select'
import { McpBrandPicker } from './mcp-brand-picker'
import {
  MCP_APPEARANCE_KEY,
  type McpAppearance,
  McpBrandMark,
  McpWebsiteMark,
  inferMcpBrand,
  isLocalMcpServer,
  mcpBrand,
  mcpServerEndpoint,
  savedMcpAppearance,
  websiteHostname
} from './mcp-brands'
import { McpConfigPreview, McpTokenSetup } from './mcp-directory-dialogs'
import {
  MCP_RECOMMENDATIONS,
  McpRecommendations,
  type AddableMcpRecommendation,
  type McpTokenRecommendation
} from './mcp-recommendations'

// ─── JSON serialisation (read-only view) ────────────────────────────────────

function transportExtraConfig(extraConfig: McpServerItem['extraConfig']) {
  const config = { ...extraConfig }
  delete config[MCP_APPEARANCE_KEY]
  return Object.keys(config).length > 0 ? config : null
}

function serversToJson(servers: McpServerItem[]): string {
  const obj: Record<string, Record<string, unknown>> = Object.create(null)
  for (const s of servers) {
    if (s.transportType === 'stdio') {
      obj[s.name] = { command: s.command }
      if (s.args?.length) obj[s.name].args = s.args
      if (s.env && Object.keys(s.env).length > 0) obj[s.name].env = s.env
    } else {
      obj[s.name] = { transport: s.transportType, url: s.url }
      if (s.headers && Object.keys(s.headers).length > 0)
        obj[s.name].headers = s.headers
    }
    // Merge extra config last so it can supplement or override standard fields
    Object.assign(obj[s.name], transportExtraConfig(s.extraConfig))
  }
  return JSON.stringify({ mcpServers: obj }, null, 2)
}

// ─── Intro Notice ────────────────────────────────────────────────────────────

export function McpIntroNotice() {
  return (
    <Trans ns="settings" i18nKey="mcpServers.intro">
      Register{' '}
      <a
        href={MCP_HOMEPAGE}
        target="_blank"
        rel="noopener noreferrer"
        className="font-semibold underline"
      >
        MCP
      </a>{' '}
      servers (local or remote), then toggle the switch to enable their tools in
      chat.
    </Trans>
  )
}

// ─── Secrets to enter again ──────────────────────────────────────────────────

/**
 * `<column>.<name>` of each secret of this server the status lists for
 * re-entry (`mcp:<server>:<column>.<name>` — a destination move cleared it,
 * or it will not decrypt).
 */
function pendingSecrets(
  needsReentry: readonly string[] | undefined,
  serverName: string
): string[] {
  const prefix = `mcp:${serverName}:`
  return (needsReentry ?? [])
    .filter((label) => label.startsWith(prefix))
    .map((label) => label.slice(prefix.length))
}

// ─── Server Card with Tools Preview ─────────────────────────────────────────

function ServerCard({
  server,
  tools,
  onToggle,
  onEdit,
  onDelete,
  onAuthorize,
  onSignOut,
  authorizing,
  reenter
}: {
  server: McpServerItem
  tools: McpToolInfo[]
  onToggle: () => void
  onEdit: () => void
  onDelete: () => void
  /** Start the browser OAuth flow for this (remote, OAuth-capable) server. */
  onAuthorize: () => void
  /** Clear this server's stored OAuth tokens. */
  onSignOut: () => void
  /** Whether its OAuth flow is in progress (button spins, stays disabled). */
  authorizing: boolean
  /** Its secrets to enter again (`pendingSecrets`). */
  reenter: string[]
}) {
  const { t } = useTranslation('settings')
  const [expanded, setExpanded] = useState(false)
  const isActive = server.isActive ?? false
  const endpoint = mcpServerEndpoint(server)
  const local = isLocalMcpServer(endpoint)
  const appearance = savedMcpAppearance(server.extraConfig)
  const site = appearance && 'site' in appearance ? appearance.site : undefined
  const brand =
    appearance && 'brand' in appearance
      ? mcpBrand(appearance.brand)
      : inferMcpBrand(server)
  // A remote, OAuth-capable server: the flow has run (authorized) or has not.
  const needsAuth = server.authStatus === 'unauthorized'
  const isAuthorized = server.authStatus === 'authorized'

  return (
    <SettingsItem
      wrapActions
      className={ENTER_UP}
      icon={
        site ? (
          <McpWebsiteMark key={site} site={site} />
        ) : brand ? (
          <McpBrandMark brand={brand} />
        ) : (
          <HugeiconsIcon icon={PlugIcon} aria-hidden="true" />
        )
      }
      title={
        <div className="flex min-w-0 flex-wrap items-center gap-1.5">
          <span className="min-w-0 truncate">{server.name}</span>
          <Badge variant="outline" className="text-muted-foreground">
            {t(
              local
                ? 'mcpServers.serverCard.local'
                : 'mcpServers.serverCard.remote'
            )}
          </Badge>
          {tools.length > 0 && (
            <Badge variant="secondary" className="tabular-nums">
              {t('mcpServers.serverCard.toolCount', { count: tools.length })}
            </Badge>
          )}
          {isAuthorized && (
            <Badge variant="secondary" className="gap-1">
              <HugeiconsIcon icon={CheckmarkCircle02Icon} className="h-3 w-3" />
              {t('mcpServers.serverCard.authorized')}
            </Badge>
          )}
          {needsAuth && (
            <Badge variant="outline" className="text-muted-foreground gap-1">
              <HugeiconsIcon icon={LockKeyIcon} className="h-3 w-3" />
              {t('mcpServers.serverCard.needsAuth')}
            </Badge>
          )}
        </div>
      }
      description={
        <p className="truncate text-xs">
          {endpoint
            ? maskUrlSecrets(endpoint)
            : `${server.command} ${(server.args ?? []).join(' ')}`}
        </p>
      }
      actions={
        <>
          <Switch checked={isActive} onCheckedChange={onToggle} />
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label={t('mcpServers.serverCard.editAria')}
            onClick={onEdit}
          >
            <HugeiconsIcon icon={EditIcon} />
          </Button>
          <Button
            variant="ghost"
            size="icon-sm"
            className="text-muted-foreground hover:text-destructive"
            aria-label={t('mcpServers.serverCard.deleteAria')}
            onClick={onDelete}
          >
            <HugeiconsIcon icon={Delete02Icon} />
          </Button>
        </>
      }
    >
      {reenter.length > 0 && (
        <p
          className={cn('text-destructive pl-[54px] text-xs', ENTER)}
          data-testid={TEST_IDS.secrets.reenterPrompt}
          data-field={`mcp:${server.name}`}
        >
          {t('mcpServers.serverCard.reenter', { fields: reenter.join(', ') })}
        </p>
      )}
      {(needsAuth || isAuthorized || authorizing) && (
        // Browser OAuth for a remote server: authorize when it has no tokens,
        // sign out when it does. The flow runs in the system browser.
        <div className="flex flex-col items-start gap-1.5 pl-[54px]">
          {needsAuth || authorizing ? (
            <>
              <Button
                variant="outline"
                size="sm"
                onClick={onAuthorize}
                disabled={authorizing}
              >
                <HugeiconsIcon
                  icon={authorizing ? Loading03Icon : LockKeyIcon}
                  className={cn('h-3.5 w-3.5', authorizing && 'animate-spin')}
                />
                {authorizing
                  ? t('mcpServers.serverCard.authorizing')
                  : t('mcpServers.serverCard.authorize')}
              </Button>
              {authorizing && (
                <p className="text-muted-foreground text-xs">
                  {t('mcpServers.serverCard.authorizingHint')}
                </p>
              )}
            </>
          ) : (
            <Button
              variant="ghost"
              size="sm"
              className="text-muted-foreground hover:text-destructive"
              onClick={onSignOut}
            >
              <HugeiconsIcon icon={Logout03Icon} className="h-3.5 w-3.5" />
              {t('mcpServers.serverCard.signOut')}
            </Button>
          )}
        </div>
      )}
      {(server.description || tools.length > 0) && (
        // Lined up under the name, past the icon tile.
        <div className="flex min-w-0 flex-col items-start gap-2 pl-[54px]">
          {server.description && (
            <p className="text-muted-foreground text-xs">
              {server.description}
            </p>
          )}
          {tools.length > 0 && (
            <Button
              variant="ghost"
              size="xs"
              className="text-muted-foreground -ml-2.5"
              aria-expanded={expanded}
              onClick={() => setExpanded(!expanded)}
            >
              <HugeiconsIcon
                icon={ArrowDown01Icon}

                className={cn(
                  'transition-transform duration-200',
                  !expanded && '-rotate-90'
                )}
              />
              {expanded
                ? t('mcpServers.serverCard.hideTools')
                : t('mcpServers.serverCard.showTools')}
            </Button>
          )}
          {expanded && (
            // Stretched, not `items-start`: a long description has to wrap
            // inside the card rather than size the list to its own width.
            <div className="flex w-full min-w-0 flex-col gap-1.5 self-stretch break-words">
              {tools.map((tool, index) => (
                <div
                  key={tool.name}
                  className={cn('flex min-w-0 flex-col', ENTER_UP)}
                  style={staggerDelay(index)}
                >
                  <p className="text-xs font-medium">{tool.name}</p>
                  {tool.description && (
                    <div className="[&_.markdown]:text-muted-foreground [&_.markdown]:text-2xs [&_.markdown]:leading-snug [&_.markdown_li]:leading-normal [&_.markdown_ol]:mb-0.5 [&_.markdown_ul]:mb-0.5">
                      <Markdown src={tool.description} />
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </SettingsItem>
  )
}

// ─── Main Component ─────────────────────────────────────────────────────────

export function McpServers() {
  const { t } = useTranslation(['common', 'settings'])
  const queryClient = useQueryClient()
  const { data: servers } = useMcpServers()
  const { data: toolsData } = useMcpTools()
  const { data: secretsStatus } = useSecretsStatus()
  const { mutateAsync: createServer, isPending: creating } =
    useCreateMcpServer()
  const { mutateAsync: updateServer, isPending: updating } =
    useUpdateMcpServer()
  const { mutateAsync: deleteServer } = useDeleteMcpServer()
  const { mutateAsync: toggleServer } = useToggleMcpServer()
  const {
    mutate: authorizeServer,
    variables: authorizingServer,
    isPending: authorizing
  } = useAuthorizeMcpServer()
  const { mutate: signOutServer } = useSignOutMcpServer()
  const [serverSearch, setServerSearch] = useState('')
  const [tokenSetup, setTokenSetup] = useState<{
    preset: McpTokenRecommendation
    description: string
  } | null>(null)
  const serverSearchId = useId()
  const serverNameId = useId()

  const toolsByServer = new Map<string, McpToolInfo[]>()
  for (const group of toolsData?.tools ?? []) {
    toolsByServer.set(group.mcpServerName, group.tools)
  }

  // Form state
  const [editing, setEditing] = useState<McpServerItem | null>(null)
  const [isNew, setIsNew] = useState(false)
  // Removing a server drops its headers and config for good, so it is confirmed.
  const [deleting, setDeleting] = useState<McpServerItem | null>(null)
  const [transportType, setTransportType] = useState<McpTransportType>('stdio')
  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  const [appearance, setAppearance] = useState<McpAppearance | null>(null)
  const website =
    appearance && 'site' in appearance ? appearance.site.trim() : ''
  const site = websiteHostname(website)
  // stdio
  const [command, setCommand] = useState('')
  const [args, setArgs] = useState<string[]>([])
  const [envStr, setEnvStr] = useState('')
  // remote
  const [url, setUrl] = useState('')
  const [headersStr, setHeadersStr] = useState('')
  // extra config (arbitrary JSON object)
  const [extraConfigStr, setExtraConfigStr] = useState('{}')
  // The field a save was refused for: it still holds a mask the server cannot
  // restore (`SECRET_REENTRY_REQUIRED`, `params.field`: url, args, env,
  // headers, extraConfig). Cleared once that field is edited.
  const [refused, setRefused] = useState<string | null>(null)
  const edited = (field: string) =>
    setRefused((current) => (current === field ? null : current))

  const saving = creating || updating

  // JSON (read-only)
  const jsonValue = servers ? serversToJson(servers) : '{}'

  const resetForm = useCallback(() => {
    setEditing(null)
    setIsNew(false)
    setTransportType('stdio')
    setName('')
    setDescription('')
    setAppearance(null)
    setCommand('')
    setArgs([])
    setEnvStr('')
    setUrl('')
    setHeadersStr('')
    setExtraConfigStr('{}')
    setRefused(null)
  }, [])

  const startNew = useCallback(() => {
    resetForm()
    setIsNew(true)
  }, [resetForm])

  const authorizeIfNeeded = useCallback(
    (server: Pick<McpServerItem, 'id' | 'name'>) => {
      if (IS_WEB_CLIENT) return
      // Mutations finish after the mounted tool query has probed enabled servers.
      const status = queryClient.getQueryData<McpToolsResponse>(mcpKeys.tools)
        ?.authStatusById?.[server.id]
      if (status === 'unauthorized') authorizeServer(server)
    },
    [authorizeServer, queryClient]
  )

  const toggleAndAuthorize = async (server: McpServerItem) => {
    try {
      await toggleServer(server)
      if (!server.isActive) authorizeIfNeeded(server)
    } catch {
      // The mutation handler reports the error.
    }
  }

  const addRecommendation = async (
    preset: AddableMcpRecommendation,
    presetDescription: string,
    token?: string
  ) => {
    try {
      const server = await createServer({
        name: preset.name,
        description: presetDescription,
        transportType: 'streamable-http',
        url: preset.url,
        ...(token ? { headers: { Authorization: `Bearer ${token}` } } : {}),
        isActive: true
      })
      authorizeIfNeeded(server)
      return true
    } catch {
      // The mutation handler reports the error.
      return false
    }
  }

  const startEdit = useCallback((server: McpServerItem) => {
    setEditing(server)
    setIsNew(false)
    setTransportType(server.transportType ?? 'stdio')
    setName(server.name)
    setDescription(server.description ?? '')
    setCommand(server.command ?? '')
    setArgs(server.args ?? [])
    // As the API gives it: a secret value is its mask, which posted back
    // unchanged keeps the stored value.
    setEnvStr(
      server.env && Object.keys(server.env).length > 0
        ? JSON.stringify(server.env, null, 2)
        : ''
    )
    setRefused(null)
    setUrl(server.url ?? '')
    setHeadersStr(server.headers ? JSON.stringify(server.headers, null, 2) : '')
    setAppearance(savedMcpAppearance(server.extraConfig))
    setExtraConfigStr(
      JSON.stringify(transportExtraConfig(server.extraConfig) ?? {}, null, 2)
    )
  }, [])

  const handleSave = useCallback(async () => {
    if (!name.trim()) return
    if (transportType === 'stdio' && !command.trim()) return
    if (transportType !== 'stdio' && !url.trim()) return
    if (website && !site) return

    let parsedHeaders: Record<string, string> | null = null
    if (headersStr.trim()) {
      try {
        parsedHeaders = JSON.parse(headersStr)
      } catch {
        toast.add({
          type: 'error',
          title: t('settings:mcpServers.toast.invalidHeaders')
        })
        return
      }
    }

    let parsedEnv: Record<string, string> | null = null
    if (transportType === 'stdio' && envStr.trim()) {
      try {
        const parsed: unknown = JSON.parse(envStr)
        if (
          typeof parsed !== 'object' ||
          Array.isArray(parsed) ||
          parsed === null
        ) {
          throw new Error('not an object')
        }
        parsedEnv = parsed as Record<string, string>
      } catch {
        toast.add({
          type: 'error',
          title: t('settings:mcpServers.toast.invalidEnv')
        })
        return
      }
    }

    let parsedExtraConfig: Record<string, unknown> | null = null
    const trimmedExtra = extraConfigStr.trim()
    if (trimmedExtra && trimmedExtra !== '{}') {
      try {
        const parsed = JSON.parse(trimmedExtra)
        if (
          typeof parsed !== 'object' ||
          Array.isArray(parsed) ||
          parsed === null
        ) {
          throw new Error(t('settings:mcpServers.toast.mustBeJsonObject'))
        }
        parsedExtraConfig = parsed
      } catch (e) {
        toast.add({
          type: 'error',
          title: t('settings:mcpServers.toast.invalidExtraConfig'),
          description:
            e instanceof Error
              ? e.message
              : t('settings:mcpServers.toast.mustBeJsonObject')
        })
        return
      }
    }

    const config = transportExtraConfig(parsedExtraConfig)
    const logo = site
      ? { site }
      : appearance && 'brand' in appearance
        ? appearance
        : null
    const data: Partial<McpServerItem> & { name: string } = {
      name: name.trim(),
      description: description.trim() || null,
      transportType,
      extraConfig: logo ? { ...config, [MCP_APPEARANCE_KEY]: logo } : config
    }

    if (transportType === 'stdio') {
      data.command = command.trim()
      data.args = args.map((a) => a.trim()).filter(Boolean)
      // What the form shows: masks the user left alone keep the stored values.
      data.env = parsedEnv
    } else {
      data.url = url.trim()
      data.headers = parsedHeaders
    }

    try {
      if (editing) {
        await updateServer({ id: editing.id, data })
        if (
          editing.isActive &&
          (editing.url !== data.url || editing.transportType !== transportType)
        ) {
          authorizeIfNeeded({ id: editing.id, name: data.name })
        }
      } else {
        await createServer(data)
      }
    } catch (err) {
      // The form stays open so the input is not lost. A secret to re-enter is
      // shown under its field (the hooks leave that code out of the global
      // toast); anything else was already reported and toasted there.
      if (
        err instanceof HttpError &&
        err.code === ErrorCode.SECRET_REENTRY_REQUIRED
      ) {
        setRefused(String(err.params?.field ?? 'form'))
      }
      return
    }
    resetForm()
  }, [
    name,
    description,
    appearance,
    site,
    website,
    transportType,
    command,
    args,
    envStr,
    url,
    headersStr,
    extraConfigStr,
    editing,
    createServer,
    authorizeIfNeeded,
    updateServer,
    resetForm,
    t
  ])

  const handleDelete = useCallback(
    async (server: McpServerItem) => {
      try {
        await deleteServer(server)
      } catch {
        // Already reported and toasted by the global mutation handler.
        return
      }
      if (editing?.id === server.id) resetForm()
    },
    [deleteServer, editing, resetForm]
  )

  const showForm = isNew || editing !== null
  const list = servers ?? []
  const searchTerm = serverSearch.trim().toLocaleLowerCase()
  const matchesSearch = (name: string, description: string | null) =>
    name.toLocaleLowerCase().includes(searchTerm) ||
    description?.toLocaleLowerCase().includes(searchTerm)
  const visibleServers = list.filter(({ name, description }) =>
    matchesSearch(name, description)
  )
  const recommendations = MCP_RECOMMENDATIONS.map((preset) => ({
    preset,
    description: t(`settings:mcpServers.recommendations.${preset.id}`)
  })).filter(({ preset, description }) =>
    matchesSearch(preset.name, description)
  )
  const noMatches =
    Boolean(searchTerm) && !visibleServers.length && !recommendations.length
  const searchLabel = t('settings:mcpServers.directory.search')
  const activeCount = list.filter((s) => s.isActive).length
  const totalToolCount = (toolsData?.tools ?? []).reduce(
    (acc, g) => acc + g.tools.length,
    0
  )

  const canSave =
    name.trim() &&
    (transportType === 'stdio' ? command.trim() : url.trim()) &&
    (!website || site)

  const refusal = (field: string) =>
    refused === field && (
      <p
        className={cn('text-destructive text-xs', ENTER)}
        data-testid={TEST_IDS.mcpServers.fieldError}
        data-field={field}
      >
        {t('settings:mcpServers.form.reenterError')}
      </p>
    )
  const shownFields =
    transportType === 'stdio'
      ? ['args', 'env', 'extraConfig']
      : ['url', 'headers', 'extraConfig']
  // After a save that cleared some (a new url or command), the status lists
  // them: each column's names, under that column's field.
  const pendingHere = editing
    ? pendingSecrets(secretsStatus?.needsReentry, editing.name)
    : []
  const reenterFields = (column: 'env' | 'headers' | 'extraConfig') => {
    const names = pendingHere
      .filter((label) => label.startsWith(`${column}.`))
      .map((label) => label.slice(column.length + 1))
    return (
      names.length > 0 && (
        <p
          className={cn('text-destructive text-xs', ENTER)}
          data-testid={TEST_IDS.secrets.reenterPrompt}
          data-field={column}
        >
          {t('settings:mcpServers.form.reenterFields', {
            fields: names.join(', ')
          })}
        </p>
      )
    )
  }
  const maskedHint = (
    <p className="text-muted-foreground text-xs">
      {t('settings:mcpServers.form.maskedHint')}
    </p>
  )

  return (
    <div className="flex flex-col gap-8">
      {!showForm && (
        <>
          <div className="bg-card @container grid gap-4 rounded-2xl border p-4 @lg:p-5">
            <div className="flex flex-wrap items-start gap-x-5 gap-y-3 @2xl:justify-between">
              <div className="grid max-w-md min-w-0 flex-1 basis-64 gap-1">
                <p className="text-foreground text-sm leading-relaxed">
                  <McpIntroNotice />
                </p>
                {activeCount > 0 && (
                  <p className="text-muted-foreground text-xs tabular-nums">
                    <Trans
                      ns="settings"
                      i18nKey="mcpServers.activeSummary"
                      values={{ totalToolCount, activeCount }}
                    >
                      Active servers <strong>{activeCount}</strong> · Tools{' '}
                      <strong>{totalToolCount}</strong>
                    </Trans>
                  </p>
                )}
              </div>
              <div className="flex flex-wrap gap-2">
                <McpConfigPreview json={jsonValue} disabled={!servers} />
                <Button type="button" size="lg" onClick={startNew}>
                  <HugeiconsIcon icon={Add01Icon} />
                  {t('settings:mcpServers.directory.addCustom')}
                </Button>
              </div>
            </div>
            <search>
              <label htmlFor={serverSearchId} className="sr-only">
                {searchLabel}
              </label>
              <InputGroup className="bg-background dark:bg-background h-10">
                <InputGroupAddon aria-hidden="true">
                  <HugeiconsIcon icon={Search01Icon} />
                </InputGroupAddon>
                <InputGroupInput
                  id={serverSearchId}
                  type="search"
                  name="mcp-search"
                  placeholder={searchLabel}
                  autoComplete="off"
                  autoCorrect="off"
                  autoCapitalize="none"
                  spellCheck={false}
                  value={serverSearch}
                  data-testid={TEST_IDS.mcpServers.search}
                  onChange={(event) =>
                    setServerSearch(event.currentTarget.value)
                  }
                  onKeyDown={(event) => {
                    if (event.key === 'Enter' && !event.nativeEvent.isComposing)
                      event.preventDefault()
                  }}
                />
              </InputGroup>
            </search>
          </div>

          {visibleServers.length > 0 && (
            <SettingsSection
              title={t('settings:mcpServers.directory.installed')}
            >
              {visibleServers.map((server) => (
                <ServerCard
                  key={server.id}
                  server={{
                    ...server,
                    authStatus:
                      toolsData?.authStatusById?.[server.id] ??
                      server.authStatus
                  }}
                  tools={toolsByServer.get(server.name) ?? []}
                  onToggle={() => void toggleAndAuthorize(server)}
                  onEdit={() => startEdit(server)}
                  onDelete={() => setDeleting(server)}
                  onAuthorize={() => authorizeServer(server)}
                  onSignOut={() => signOutServer(server)}
                  authorizing={
                    (toolsData?.authStatusById?.[server.id] ??
                      server.authStatus) === 'authorizing' ||
                    (authorizing && authorizingServer?.id === server.id)
                  }
                  reenter={pendingSecrets(
                    secretsStatus?.needsReentry,
                    server.name
                  )}
                />
              ))}
            </SettingsSection>
          )}

          {servers && recommendations.length > 0 && (
            <McpRecommendations
              entries={recommendations}
              servers={list}
              pending={creating || authorizing}
              onAdd={(preset, presetDescription) => {
                if (preset.setup === 'token')
                  setTokenSetup({ preset, description: presetDescription })
                else void addRecommendation(preset, presetDescription)
              }}
            />
          )}

          {servers && noMatches && (
            <p
              role="status"
              className="text-muted-foreground py-8 text-center text-sm"
            >
              {t('settings:mcpServers.directory.noMatches')}
            </p>
          )}
        </>
      )}

      {showForm && (
        <SettingsSection
          title={
            editing
              ? t('settings:mcpServers.form.updateButton')
              : t('settings:mcpServers.form.registerButton')
          }
        >
          <SettingsRow
            label={t('settings:mcpServers.form.transport.label')}
            description={t('settings:mcpServers.form.transport.description')}
            layout="vertical"
          >
            <SettingsSelect
              value={transportType}
              onValueChange={(v) => setTransportType(v as McpTransportType)}
              options={[
                {
                  value: 'stdio',
                  label: t('settings:mcpServers.form.transport.options.stdio')
                },
                {
                  value: 'streamable-http',
                  label: t(
                    'settings:mcpServers.form.transport.options.streamableHttp'
                  )
                }
              ]}
            />
          </SettingsRow>

          <SettingsRow
            label={t('settings:mcpServers.form.name.label')}
            description={t('settings:mcpServers.form.name.description')}
            controlId={serverNameId}
            layout="vertical"
          >
            <Input
              id={serverNameId}
              aria-describedby={`${serverNameId}-description`}
              autoFocus={isNew}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder={t('settings:examplePlaceholder', {
                example: 'Filesystem'
              })}
            />
          </SettingsRow>

          <SettingsRow
            label={t('settings:mcpServers.appearance.label')}
            description={t('settings:mcpServers.appearance.description')}
            layout="vertical"
          >
            <McpBrandPicker value={appearance} onChange={setAppearance} />
          </SettingsRow>

          {transportType === 'stdio' ? (
            <>
              <SettingsRow
                label={t('settings:mcpServers.form.command.label')}
                description={t('settings:mcpServers.form.command.description')}
                layout="vertical"
              >
                <DestinationInput
                  value={command}
                  onChange={(e) => {
                    setCommand(e.target.value)
                    edited('args')
                  }}
                  placeholder={t('settings:examplePlaceholder', {
                    example: 'npx -y @modelcontextprotocol/server-filesystem'
                  })}
                  guarded={args.some((a) => holdsMask(a)) || holdsMask(envStr)}
                  isDirty={
                    !!editing &&
                    (command !== (editing.command ?? '') ||
                      JSON.stringify(args) !==
                        JSON.stringify(editing.args ?? []))
                  }
                  hint={t('settings:mcpServers.form.reenterHint')}
                />
              </SettingsRow>
              <SettingsRow
                label={t('settings:mcpServers.form.args.label')}
                description={t('settings:mcpServers.form.args.description')}
                layout="vertical"
              >
                <div className="flex flex-col gap-2">
                  {args.map((arg, i) => (
                    <div key={i} className="flex items-center gap-2">
                      <Input
                        value={arg}
                        onChange={(e) => {
                          setArgs((prev) =>
                            prev.map((a, j) => (j === i ? e.target.value : a))
                          )
                          edited('args')
                        }}
                        placeholder={
                          i === 0
                            ? 'e.g. -y'
                            : 'e.g. @modelcontextprotocol/server-filesystem'
                        }
                      />
                      <Button
                        variant="ghost"
                        size="icon"
                        className="h-9 w-9 shrink-0"
                        onClick={() =>
                          setArgs((prev) => prev.filter((_, j) => j !== i))
                        }
                        aria-label={t(
                          'settings:mcpServers.form.args.removeAria',
                          { index: i + 1 }
                        )}
                      >
                        <HugeiconsIcon
                          icon={Cancel01Icon}

                          className="h-4 w-4"
                        />
                      </Button>
                    </div>
                  ))}
                  <Button
                    variant="outline"
                    size="sm"
                    className="self-start"
                    onClick={() => setArgs((prev) => [...prev, ''])}
                  >
                    <HugeiconsIcon
                      icon={Add01Icon}

                      className="h-3.5 w-3.5"
                    />
                    {t('settings:mcpServers.form.args.addButton')}
                  </Button>
                  {refusal('args')}
                  {(argsHoldSecret(args) || args.some((a) => holdsMask(a))) && (
                    <div
                      className={ENTER}
                      data-testid={TEST_IDS.mcpServers.argsSecretNotice}
                    >
                      <SettingsNotice icon={ViewIcon}>
                        {t('settings:mcpServers.form.args.secretNotice')}
                      </SettingsNotice>
                    </div>
                  )}
                </div>
              </SettingsRow>
              <SettingsRow
                label={t('settings:mcpServers.form.env.label')}
                description={t('settings:mcpServers.form.env.description')}
                layout="vertical"
              >
                <Input
                  value={envStr}
                  onChange={(e) => {
                    setEnvStr(e.target.value)
                    edited('env')
                  }}
                  placeholder='{"GITHUB_TOKEN": "ghp_..."}'
                  className="font-mono text-xs"
                  data-testid={TEST_IDS.mcpServers.envInput}
                />
                {holdsMask(envStr) && maskedHint}
                {reenterFields('env')}
                {refusal('env')}
              </SettingsRow>
            </>
          ) : (
            <>
              <SettingsRow
                label={t('settings:mcpServers.form.url.label')}
                description={t('settings:mcpServers.form.url.description', {
                  protocol: 'HTTP'
                })}
                layout="vertical"
              >
                <DestinationInput
                  value={url}
                  onChange={(e) => {
                    setUrl(e.target.value)
                    edited('url')
                  }}
                  placeholder={t('settings:examplePlaceholder', {
                    example: 'https://mcp.example.com/mcp'
                  })}
                  guarded={holdsMask(headersStr) || holdsMask(extraConfigStr)}
                  isDirty={
                    !!editing &&
                    (url !== (editing.url ?? '') ||
                      transportType !== editing.transportType)
                  }
                  hint={t('settings:mcpServers.form.urlHint')}
                />
                {refusal('url')}
              </SettingsRow>
              <SettingsRow
                label={t('settings:mcpServers.form.headers.label')}
                description={t('settings:mcpServers.form.headers.description')}
                layout="vertical"
              >
                {/* A Monaco JSON editor, like `extraConfig` above: syntax
                          highlighting and inline validation for the headers
                          object, themed with the app. The value is still the
                          headers JSON string wired to the same state, so the
                          mask ("••••" for a saved value, posted back unchanged)
                          and the save handler are untouched. */}
                <div className="border-border overflow-hidden rounded-md border">
                  <Suspense
                    fallback={
                      <div className="flex h-32 items-center justify-center">
                        <HugeiconsIcon
                          icon={Loading03Icon}

                          className="text-muted-foreground h-4 w-4 animate-spin"
                        />
                      </div>
                    }
                  >
                    <CodeEditor
                      className="h-32"
                      value={headersStr}
                      onChange={(value: string) => {
                        setHeadersStr(value)
                        edited('headers')
                      }}
                      monacoEditorOption={{
                        language: 'json',
                        lineNumbers: 'off',
                        minimap: { enabled: false },
                        scrollBeyondLastLine: false,
                        folding: false
                      }}
                    />
                  </Suspense>
                </div>
                {holdsMask(headersStr) && maskedHint}
                {reenterFields('headers')}
                {refusal('headers')}
              </SettingsRow>
            </>
          )}

          <SettingsRow
            label={t('settings:mcpServers.form.description.label')}
            description={t('settings:mcpServers.form.description.description')}
            layout="vertical"
          >
            <Input
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder={t(
                'settings:mcpServers.form.description.placeholder'
              )}
            />
          </SettingsRow>

          <SettingsRow
            label={t('settings:mcpServers.form.extraConfig.label')}
            description={t('settings:mcpServers.form.extraConfig.description')}
            layout="vertical"
          >
            <div className="border-border overflow-hidden rounded-md border">
              <Suspense
                fallback={
                  <div className="flex h-32 items-center justify-center">
                    <HugeiconsIcon
                      icon={Loading03Icon}

                      className="text-muted-foreground h-4 w-4 animate-spin"
                    />
                  </div>
                }
              >
                <CodeEditor
                  className="h-32"
                  value={extraConfigStr}
                  onChange={(value: string) => {
                    setExtraConfigStr(value)
                    edited('extraConfig')
                  }}
                  monacoEditorOption={{
                    language: 'json',
                    lineNumbers: 'off',
                    minimap: { enabled: false },
                    scrollBeyondLastLine: false,
                    folding: false
                  }}
                />
              </Suspense>
            </div>
            {reenterFields('extraConfig')}
            {refusal('extraConfig')}
          </SettingsRow>

          {refused && !shownFields.includes(refused) && refusal(refused)}

          <div className="flex gap-2 pt-1">
            <Button
              variant="outline"
              size="sm"
              className="flex-1"
              onClick={resetForm}
            >
              {t('action.cancel')}
            </Button>
            <Button
              size="sm"
              className="flex-1"
              onClick={handleSave}
              disabled={!canSave || saving}
            >
              {saving && (
                <HugeiconsIcon
                  icon={Loading03Icon}

                  className="mr-1 h-3.5 w-3.5 animate-spin"
                />
              )}
              {editing
                ? t('settings:mcpServers.form.updateButton')
                : t('settings:mcpServers.form.registerButton')}
            </Button>
          </div>
        </SettingsSection>
      )}
      {tokenSetup && (
        <McpTokenSetup
          preset={tokenSetup.preset}
          pending={creating}
          onClose={() => setTokenSetup(null)}
          onAdd={(token) =>
            addRecommendation(tokenSetup.preset, tokenSetup.description, token)
          }
        />
      )}

      <AlertDialog
        open={deleting !== null}
        onOpenChange={(open) => !open && setDeleting(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {t('settings:mcpServers.deleteDialog.title', {
                name: deleting?.name ?? ''
              })}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {t('settings:mcpServers.deleteDialog.description')}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t('action.cancel')}</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              onClick={() => {
                const server = deleting
                setDeleting(null)
                if (server) void handleDelete(server)
              }}
            >
              {t('settings:mcpServers.deleteDialog.confirm')}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}
