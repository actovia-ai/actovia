import {
  UnauthorizedError,
  extractWWWAuthenticateParams
} from '@modelcontextprotocol/sdk/client/auth.js'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js'
import type { FetchLike } from '@modelcontextprotocol/sdk/shared/transport.js'
import { shell } from 'electron'

import type { McpServer } from '../../db/schema'
import { logger } from '../../logger'
import { CALLBACK_PATH, startLoopbackCallback } from './callback-server'
import { McpOAuthProvider, oauthScopes, requireOAuthHttps } from './provider'
import { loadMcpOAuthState, markMcpOAuthRequired } from './store'

export function isRemoteMcpServer(
  server: Pick<McpServer, 'transportType' | 'url'>
): boolean {
  const type = server.transportType ?? 'stdio'
  return type === 'streamable-http' && !!server.url?.trim()
}

function remoteTransport(
  url: URL,
  authProvider: McpOAuthProvider,
  headers?: Record<string, string>,
  signal?: AbortSignal
) {
  const requestInit =
    headers || signal
      ? { ...(headers ? { headers } : {}), ...(signal ? { signal } : {}) }
      : undefined
  const options = {
    authProvider,
    requestInit,
    fetch: mcpOAuthFetch(url, {
      resourceHeaders: headers,
      authProvider
    })
  }
  return new StreamableHTTPClientTransport(url, options)
}

/** Metadata and credential exchanges use HTTPS even for a loopback MCP resource. */
export function mcpOAuthFetch(
  resource: URL,
  {
    serverId,
    resourceHeaders,
    authProvider
  }: {
    serverId?: string
    resourceHeaders?: Record<string, string>
    authProvider: McpOAuthProvider
  }
): FetchLike {
  return async (destination, init) => {
    const url = new URL(destination)
    const isResource = url.href === resource.href
    if (!isResource) {
      requireOAuthHttps(url)
      // The SDK can merge the transport's headers into its discovery requests.
      // Keep user-configured resource credentials out of authorization requests.
      const headers = new Headers(init?.headers)
      for (const [name, value] of Object.entries(resourceHeaders ?? {})) {
        if (headers.get(name) === value.trim()) headers.delete(name)
      }
      init = { ...init, headers }
    }
    // Redirects must not send a code or refresh token to a different endpoint.
    const response = await fetch(url, { ...init, redirect: 'error' })
    if (
      response.ok &&
      url.href === `${resource.origin}/.well-known/oauth-protected-resource`
    ) {
      authProvider.rememberWellKnownResourceRoot()
    }
    if (
      response.ok &&
      url.pathname.split('/').includes('openid-configuration')
    ) {
      const metadata: unknown = await response
        .clone()
        .json()
        .catch(() => {})
      authProvider.rememberOidcIssuerRequirement(metadata)
    }
    if (serverId && isResource && response.status === 403) {
      const challenge = extractWWWAuthenticateParams(response)
      const scopes = oauthScopes(challenge.scope)
      if (challenge.error === 'insufficient_scope' && scopes.length > 0) {
        await response.body?.cancel().catch(() => {})
        await markMcpOAuthRequired(serverId, scopes)
        throw new UnauthorizedError(
          'MCP server requires additional OAuth permissions'
        )
      }
    }
    return response
  }
}

export interface AuthorizeResult {
  status: 'authorized' | 'ready'
}

export async function openMcpConsentPage(url: URL) {
  requireOAuthHttps(url)
  try {
    await shell.openExternal(url.href)
  } catch {
    throw new Error('Could not open MCP authorization in the browser')
  }
}

function registeredLoopbackPort(uri: string | undefined): number {
  if (!uri) return 0
  const url = new URL(uri)
  if (!url.port || uri !== `http://127.0.0.1:${url.port}${CALLBACK_PATH}`) {
    throw new Error(
      'MCP OAuth redirect URI must use 127.0.0.1 with an explicit port and /oauth/callback.'
    )
  }
  return Number(url.port)
}

/**
 * Start the MCP OAuth Authorization Code flow with PKCE and persist the
 * resulting resource-bound tokens.
 *
 *  1. Spin up a loopback callback listener on an ephemeral port; its
 *     `http://127.0.0.1:<port>/oauth/callback` is the OAuth `redirect_uri`.
 *  2. Connect with the SDK's `authProvider`. With valid saved tokens this just
 *     succeeds; otherwise the SDK discovers the server's OAuth metadata
 *     (RFC 9728 / RFC 8414 or OIDC) and resolves the client identity,
 *     builds the authorize URL with a PKCE `code_challenge` and `state`, opens
 *     it in the system browser (`redirectToAuthorization` →
 *     `openMcpConsentPage`), and throws `UnauthorizedError`.
 *  3. The user approves; the provider redirects to the loopback callback with
 *     the authorization code. We verify `state` and `iss`, exchange the code for tokens
 *     (`transport.finishAuth`, which goes through the provider's PKCE verifier),
 *     and the provider persists them.
 *
 * The listener is always closed, and the probe client always disconnected,
 * before returning. The caller can cancel by aborting `signal`.
 */
export async function authorizeMcpServer(
  server: McpServer,
  signal?: AbortSignal
): Promise<AuthorizeResult> {
  if (!isRemoteMcpServer(server) || !server.url) {
    throw new Error(
      `MCP server "${server.name}" is not a remote server that can use OAuth`
    )
  }
  const url = new URL(server.url)
  if (!(url.protocol === 'http:' && url.hostname === '127.0.0.1'))
    requireOAuthHttps(url)
  const headers = (server.headers as Record<string, string> | null) ?? undefined

  const stored = await loadMcpOAuthState(server.id)
  const info = stored?.clientInformation
  if (
    !stored?.redirectUri &&
    (stored?.clientMetadataUrl || (info && !('redirect_uris' in info)))
  ) {
    throw new Error(
      'Set the registered loopback redirect URI for this MCP OAuth client.'
    )
  }
  const state = crypto.randomUUID()
  let provider: McpOAuthProvider | undefined
  const callback = await startLoopbackCallback({
    state,
    port: registeredLoopbackPort(stored?.redirectUri),
    validateIssuer: (issuer) => provider?.acceptsIssuer(issuer) ?? false
  })
  provider = new McpOAuthProvider(server.id, url, callback.redirectUri, {
    openBrowser: openMcpConsentPage,
    state,
    signal
  })
  // A probe connection: we only need it to drive the auth handshake, then we
  // discard it. The chat/tool path reconnects with its own cached client.
  const client = new Client({ name: 'actovia', version: '1.0.0' })
  let transport = remoteTransport(url, provider, headers, signal)

  const onAbort = () => callback.close()
  signal?.addEventListener('abort', onAbort, { once: true })

  try {
    try {
      await client.connect(transport)
      // Already authorized (valid saved tokens) — nothing to do.
      logger.info('mcp', 'MCP server already authorized', { name: server.name })
      return {
        status: (await provider.tokens())?.access_token ? 'authorized' : 'ready'
      }
    } catch (err) {
      if (!(err instanceof UnauthorizedError)) throw err
    }

    // The browser is open on the consent page; wait for the redirect.
    if (signal?.aborted) throw new Error('Authorization cancelled')
    const { code, state: responseState } = await callback.waitForCode()

    const expected = provider.expectedState()
    if (!expected || responseState !== expected) {
      throw new Error('OAuth state mismatch — the callback was not trusted')
    }

    // Exchange the code for tokens (PKCE). The provider persists them.
    await transport.finishAuth(code)

    // Reconnect once to confirm the tokens work before reporting success.
    await transport.close().catch(() => {})
    transport = remoteTransport(url, provider, headers, signal)
    await client.connect(transport)
    logger.info('mcp', 'MCP server authorized', { name: server.name })
    return { status: 'authorized' }
  } finally {
    signal?.removeEventListener('abort', onAbort)
    callback.close()
    await client.close().catch(() => {})
  }
}

/**
 * A provider bound to a server, for the connection path (`createTransport` in
 * `../mcp.ts`). It reuses the saved tokens and refreshes them silently; it does
 * not open a browser (no interactive redirect during a chat request) — a server
 * whose tokens expired without a refresh token is surfaced as needing
 * re-authorization in the UI instead.
 */
export function connectionAuthProvider(
  server: Pick<McpServer, 'id' | 'url'>
): McpOAuthProvider {
  const url = new URL(server.url ?? '')
  if (!(url.protocol === 'http:' && url.hostname === '127.0.0.1'))
    requireOAuthHttps(url)
  return new McpOAuthProvider(server.id, url, 'http://127.0.0.1/oauth/callback')
}
