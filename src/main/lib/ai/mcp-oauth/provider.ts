import {
  UnauthorizedError,
  type OAuthClientProvider,
  type OAuthDiscoveryState
} from '@modelcontextprotocol/sdk/client/auth.js'
import type {
  OAuthClientInformationMixed,
  OAuthClientMetadata,
  OAuthTokens
} from '@modelcontextprotocol/sdk/shared/auth.js'
import { app } from 'electron'

import { logger } from '../../logger'
import { encryptionState } from '../../secrets/crypto'
import {
  loadMcpOAuthState,
  saveMcpOAuthState,
  type McpOAuthState
} from './store'

/**
 * How Actovia identifies itself to an MCP authorization server, per the MCP
 * authorization spec (OAuth 2.1). A public client — no secret — doing the
 * Authorization Code + PKCE flow, so `token_endpoint_auth_method` is `none`.
 * The SDK registers it dynamically when the server supports it (RFC 7591); a
 * server with a pre-registered client id reads it from `clientInformation()`.
 */
function clientMetadata(
  redirectUri: string
): OAuthClientMetadata & { application_type: 'native' } {
  return {
    client_name: 'Actovia',
    client_uri: 'https://actovia.yancey.app',
    redirect_uris: [redirectUri],
    grant_types: ['authorization_code', 'refresh_token'],
    response_types: ['code'],
    token_endpoint_auth_method: 'none',
    application_type: 'native',
    software_id: 'app.yancey.actovia',
    software_version: app.getVersion()
  }
}

export function requireOAuthHttps(value: string | URL) {
  const url = new URL(value)
  if (url.protocol !== 'https:' || url.username || url.password || url.hash) {
    throw new Error('MCP authorization endpoints must use HTTPS.')
  }
  return url
}

/**
 * Conservative same-origin, segment-boundary resource matching.
 * See draft-mcguinness-oauth-rfc9728bis-02, sections 4.2–4.3.
 * Keep query strings identical and reject ambiguous encoded separators.
 */
function resourceCoversServer(resource: URL, server: URL): boolean {
  if (
    resource.protocol !== 'https:' ||
    resource.origin !== server.origin ||
    resource.username ||
    resource.password ||
    resource.hash ||
    server.username ||
    server.password ||
    server.hash ||
    resource.search !== server.search
  ) {
    return false
  }

  if (resource.href === server.href) return true
  // Do not broaden access across ambiguous encoded path boundaries.
  if (/%(?:2f|5c|25|2e)/iu.test(resource.pathname + server.pathname)) {
    return false
  }
  const prefix = resource.pathname.endsWith('/')
    ? resource.pathname
    : `${resource.pathname}/`
  return (
    server.pathname === resource.pathname || server.pathname.startsWith(prefix)
  )
}

export function oauthScopes(value: string | undefined) {
  return (value ?? '').trim().split(/ +/u).filter(Boolean)
}

export function requireMcpOAuthStorage() {
  if (encryptionState() !== 'on') {
    throw new Error(
      'MCP authorization requires access to secure system storage.'
    )
  }
}

/**
 * The OAuth client the MCP SDK drives for one remote server, backed by the
 * `mcp_server` row's `extraConfig.oauth` (its tokens and dynamic registration
 * are encrypted at rest with the rest of the row's secrets — `store.ts`).
 *
 * One provider instance belongs to one authorization attempt or one connected
 * session. The PKCE verifier and `state` are held in memory for the life of
 * the instance (they must not outlive the flow or cross sessions); tokens and
 * the registered client id are persisted so a later connection reuses them and
 * refreshes rather than prompting again.
 *
 * Only an interactive attempt supplies a browser hand-off. The background
 * provider is limited to refreshing an existing registration.
 */
export class McpOAuthProvider implements OAuthClientProvider {
  /** PKCE code verifier for the current attempt — memory only. */
  private pkceVerifier: string | undefined
  /** OAuth `state` for the current attempt — memory only, checked on callback. */
  private stateValue: string | undefined
  private cachedState: McpOAuthState | undefined
  private discovery: OAuthDiscoveryState | undefined
  private readonly issuersRequiringIss = new Set<string>()
  private foundWellKnownResourceRoot = false
  private requestedScopes: string[] | undefined
  private useStoredTokens = true

  constructor(
    private readonly serverId: string,
    private readonly serverUrl: URL,
    private readonly redirectUri: string,
    private readonly options?: {
      openBrowser: (url: URL) => Promise<void>
      state: string
      signal?: AbortSignal
    }
  ) {}

  get redirectUrl(): string {
    return this.redirectUri
  }

  get clientMetadata(): OAuthClientMetadata {
    return clientMetadata(this.redirectUri)
  }

  get clientMetadataUrl() {
    const value = this.cachedState?.clientMetadataUrl
    if (!this.options || !value) return
    requireOAuthHttps(value)
    return value
  }

  saveDiscoveryState(discovery: OAuthDiscoveryState): void {
    const {
      resourceMetadata,
      resourceMetadataUrl,
      authorizationServerMetadata: metadata,
      authorizationServerUrl
    } = discovery
    if (
      !resourceMetadata?.authorization_servers?.includes(authorizationServerUrl)
    ) {
      throw new Error(
        'MCP server did not provide protected resource metadata with an authorization server.'
      )
    }
    const resource = requireOAuthHttps(resourceMetadata.resource)
    const exactResource = resource.href === this.serverUrl.href
    const wellKnownRoot =
      !resourceMetadataUrl &&
      this.foundWellKnownResourceRoot &&
      resource.href === `${this.serverUrl.origin}/` &&
      resourceCoversServer(resource, this.serverUrl)
    if (!exactResource && !wellKnownRoot) {
      throw new Error(
        'MCP protected resource does not match the configured server.'
      )
    }
    const issuer = requireOAuthHttps(authorizationServerUrl)
    if (
      issuer.search ||
      !metadata ||
      metadata.issuer !== authorizationServerUrl
    ) {
      throw new Error('MCP authorization server returned a different issuer.')
    }
    if (!metadata.code_challenge_methods_supported?.includes('S256')) {
      throw new Error('MCP authorization server did not advertise PKCE S256.')
    }
    requireOAuthHttps(metadata.authorization_endpoint)
    requireOAuthHttps(metadata.token_endpoint)
    if (metadata.registration_endpoint)
      requireOAuthHttps(metadata.registration_endpoint)
    if (this.options) requireMcpOAuthStorage()
    this.discovery = discovery
  }

  discoveryState() {
    return this.discovery
  }

  rememberWellKnownResourceRoot() {
    this.foundWellKnownResourceRoot = true
  }

  rememberOidcIssuerRequirement(document: unknown) {
    // SDK v1 strips the RFC 9207 flag from its parsed OIDC document.
    if (
      document &&
      typeof document === 'object' &&
      'issuer' in document &&
      typeof document.issuer === 'string' &&
      'authorization_response_iss_parameter_supported' in document &&
      document.authorization_response_iss_parameter_supported === true
    )
      this.issuersRequiringIss.add(document.issuer)
  }

  acceptsIssuer(issuer: string | null): boolean {
    const metadata = this.discovery?.authorizationServerMetadata
    if (!metadata) return false
    const advertised =
      'authorization_response_iss_parameter_supported' in metadata &&
      metadata.authorization_response_iss_parameter_supported === true
    return issuer === null
      ? !advertised && !this.issuersRequiringIss.has(metadata.issuer)
      : issuer === metadata.issuer
  }

  state(): string {
    // A fresh, unguessable value per authorization attempt. Reused within the
    // attempt (the SDK reads it once to build the URL; the callback checks it).
    this.stateValue ??= this.options?.state ?? crypto.randomUUID()
    return this.stateValue
  }

  /** The `state` this attempt is expecting back, for the callback check. */
  expectedState(): string | undefined {
    return this.stateValue
  }

  private async load(): Promise<McpOAuthState> {
    this.cachedState ??= (await loadMcpOAuthState(this.serverId)) ?? {}
    return this.cachedState
  }

  private async persist(patch: Partial<McpOAuthState>): Promise<void> {
    if (this.options?.signal?.aborted)
      throw new Error('Authorization cancelled')
    const next = { ...(await this.load()), ...patch }
    if (this.options?.signal?.aborted)
      throw new Error('Authorization cancelled')
    this.cachedState = next
    await saveMcpOAuthState(this.serverId, next)
    if (this.options?.signal?.aborted)
      throw new Error('Authorization cancelled')
  }

  async clientInformation(): Promise<OAuthClientInformationMixed | undefined> {
    const stored = await this.load()
    const info = stored.clientInformation
    const issuer = this.discovery?.authorizationServerMetadata?.issuer
    const wrongIssuer = !info?.issuer || info.issuer !== issuer
    if (!this.options && wrongIssuer) {
      throw new UnauthorizedError('MCP server needs browser authorization')
    }
    if (
      info &&
      !('redirect_uris' in info) &&
      info.issuer !== issuer &&
      info.client_id !== stored.clientMetadataUrl
    ) {
      throw new Error(
        'The configured MCP OAuth Client ID belongs to a different issuer.'
      )
    }
    if (
      wrongIssuer ||
      (this.options &&
        info &&
        'redirect_uris' in info &&
        (!info.redirect_uris.includes(this.redirectUri) ||
          (stored.clientMetadataUrl &&
            this.discovery?.authorizationServerMetadata
              ?.client_id_metadata_document_supported)))
    ) {
      this.useStoredTokens = false
      return undefined
    }
    return info
  }

  async saveClientInformation(
    clientInformation: OAuthClientInformationMixed
  ): Promise<void> {
    requireMcpOAuthStorage()
    if (
      !this.options ||
      clientInformation.issuer !==
        this.discovery?.authorizationServerMetadata?.issuer
    ) {
      throw new UnauthorizedError('MCP server needs browser authorization')
    }
    await this.persist({ clientInformation })
  }

  async tokens(): Promise<OAuthTokens | undefined> {
    const stored = await this.load()
    const tokens = stored.tokens
    if (
      !this.useStoredTokens ||
      !tokens?.issuer ||
      !stored.resource ||
      !resourceCoversServer(new URL(stored.resource), this.serverUrl) ||
      (this.options && stored.requiredScopes?.length) ||
      (this.discovery &&
        (tokens.issuer !== this.discovery.authorizationServerMetadata?.issuer ||
          stored.resource !== this.discovery.resourceMetadata?.resource))
    )
      return undefined
    return tokens
  }

  async saveTokens(tokens: OAuthTokens): Promise<void> {
    requireMcpOAuthStorage()
    if (tokens.token_type.toLowerCase() !== 'bearer') {
      throw new Error(
        'MCP authorization server returned an unsupported token type.'
      )
    }
    const resource = this.discovery?.resourceMetadata?.resource
    if (
      !resource ||
      !tokens.issuer ||
      tokens.issuer !== this.discovery?.authorizationServerMetadata?.issuer
    ) {
      throw new Error(
        'MCP token exchange is missing its issuer or resource binding.'
      )
    }
    this.useStoredTokens = true
    await this.persist({
      tokens,
      resource,
      required: false,
      requiredScopes: undefined,
      ...(this.requestedScopes ? { requestedScopes: this.requestedScopes } : {})
    })
  }

  async redirectToAuthorization(authorizationUrl: URL): Promise<void> {
    if (!this.options)
      throw new UnauthorizedError('MCP server needs browser authorization')
    if (!this.discovery?.authorizationServerMetadata || !this.pkceVerifier) {
      throw new Error(
        'MCP authorization has no validated issuer or PKCE verifier.'
      )
    }
    requireMcpOAuthStorage()
    const stored = await this.load()
    const scopes = oauthScopes(
      authorizationUrl.searchParams.get('scope') ?? undefined
    )
    const required = stored.requiredScopes ?? []
    this.requestedScopes = [
      ...new Set(
        required.length > 0
          ? [
              ...(stored.requestedScopes ?? []),
              ...oauthScopes(stored.tokens?.scope),
              ...scopes,
              ...required
            ]
          : scopes
      )
    ]
    if (this.requestedScopes.length > 0) {
      authorizationUrl.searchParams.set('scope', this.requestedScopes.join(' '))
    }
    logger.info('mcp', 'Opening MCP OAuth consent page', {
      server: this.serverId,
      authority: authorizationUrl.host
    })
    await this.options.openBrowser(authorizationUrl)
  }

  saveCodeVerifier(codeVerifier: string): void {
    this.pkceVerifier = codeVerifier
  }

  codeVerifier(): string {
    if (!this.pkceVerifier) {
      throw new Error('No PKCE code verifier for this MCP OAuth attempt')
    }
    return this.pkceVerifier
  }

  async invalidateCredentials(
    scope: 'all' | 'client' | 'tokens' | 'verifier' | 'discovery'
  ): Promise<void> {
    if (scope === 'all' || scope === 'client') {
      const { clientInformation: info, clientMetadataUrl } = await this.load()
      if (
        info &&
        !('redirect_uris' in info) &&
        info.client_id !== clientMetadataUrl
      ) {
        throw new Error(
          'The configured MCP OAuth client credentials were rejected.'
        )
      }
    }
    if (scope === 'discovery' || scope === 'all') this.discovery = undefined
    if (scope === 'verifier') {
      this.pkceVerifier = undefined
      return
    }
    if (scope === 'all') {
      this.pkceVerifier = undefined
      this.stateValue = undefined
      await this.persist({ clientInformation: undefined, tokens: undefined })
      return
    }
    if (scope === 'client') {
      await this.persist({ clientInformation: undefined })
      return
    }
    if (scope === 'tokens') {
      await this.persist({ tokens: undefined })
    }
  }
}
