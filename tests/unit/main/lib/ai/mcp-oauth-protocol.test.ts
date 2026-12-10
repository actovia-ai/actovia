import { createHash } from 'node:crypto'

import type { McpOAuthState } from '@main/lib/ai/mcp-oauth/store'
import type { McpServer } from '@main/lib/db/schema'
import { auth } from '@modelcontextprotocol/sdk/client/auth.js'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  openExternal: vi.fn<(url: string) => Promise<void>>(),
  encryptionState: vi.fn<() => 'on' | 'unavailable'>(),
  state: {} as McpOAuthState
}))
vi.mock('electron', () => ({
  app: { getVersion: () => '1.0.0' },
  shell: { openExternal: mocks.openExternal }
}))
vi.mock('@main/lib/logger', () => ({
  logger: { info: vi.fn(), warn: vi.fn() }
}))
vi.mock('@main/lib/secrets/crypto', () => ({
  encryptionState: mocks.encryptionState
}))
vi.mock('@main/lib/ai/mcp-oauth/store', () => ({
  loadMcpOAuthState: async () => mocks.state,
  saveMcpOAuthState: async (_id: string, state: McpOAuthState) => {
    mocks.state = structuredClone(state)
  }
}))

const { authorizeMcpServer } = await import('@main/lib/ai/mcp-oauth/flow')
const { McpOAuthProvider } = await import('@main/lib/ai/mcp-oauth/provider')
const realFetch = globalThis.fetch
const resource = 'https://resource.example.test/mcp'
const issuer = 'https://identity.example.test'
const metadataUrl =
  'https://resource.example.test/.well-known/oauth-protected-resource/mcp'
const server = {
  id: 'fixture',
  name: 'Fixture',
  transportType: 'streamable-http',
  url: resource,
  headers: { 'X-Resource-Key': 'fixture-only' }
} as McpServer

function upstream(
  overrides: Record<string, unknown> = {},
  { oidc = false, reportedResource = resource } = {}
) {
  const registered: Record<string, unknown>[] = []
  const exchanged: URLSearchParams[] = []
  const fetch = vi.fn(async (input: string | URL, init?: RequestInit) => {
    const url = new URL(input)
    const headers = new Headers(init?.headers)
    if (url.href !== resource) expect(headers.has('x-resource-key')).toBe(false)

    if (url.href === resource) {
      if (headers.get('authorization') !== 'Bearer fixture-token') {
        return new Response(null, {
          status: 401,
          headers: {
            'WWW-Authenticate': `Bearer resource_metadata="${metadataUrl}", scope="items:read"`
          }
        })
      }
      if (init?.method !== 'POST') return new Response(null, { status: 405 })
      const message = JSON.parse(String(init.body))
      if (message.method === 'initialize') {
        return Response.json({
          jsonrpc: '2.0',
          id: message.id,
          result: {
            protocolVersion: '2025-11-25',
            capabilities: {},
            serverInfo: { name: 'Fixture', version: '1' }
          }
        })
      }
      return new Response(null, { status: 202 })
    }
    if (url.href === metadataUrl) {
      return Response.json({
        resource: reportedResource,
        authorization_servers: [issuer],
        scopes_supported: ['items:write']
      })
    }
    if (
      oidc &&
      url.href === `${issuer}/.well-known/oauth-authorization-server`
    ) {
      return new Response(null, { status: 404 })
    }
    if (
      url.href ===
      `${issuer}/.well-known/${oidc ? 'openid-configuration' : 'oauth-authorization-server'}`
    ) {
      return Response.json({
        issuer,
        authorization_endpoint: `${issuer}/authorize`,
        token_endpoint: `${issuer}/token`,
        registration_endpoint: `${issuer}/register`,
        jwks_uri: `${issuer}/jwks`,
        subject_types_supported: ['public'],
        id_token_signing_alg_values_supported: ['RS256'],
        response_types_supported: ['code'],
        token_endpoint_auth_methods_supported: ['none'],
        code_challenge_methods_supported: ['S256'],
        authorization_response_iss_parameter_supported: true,
        ...overrides
      })
    }
    if (url.href === `${issuer}/register`) {
      const data = JSON.parse(String(init?.body))
      registered.push(data)
      return Response.json(
        { ...data, client_id: 'fixture-client' },
        { status: 201 }
      )
    }
    if (url.href === `${issuer}/token`) {
      expect(init?.redirect).toBe('error')
      exchanged.push(new URLSearchParams(String(init?.body)))
      return Response.json({
        token_type: 'Bearer',
        access_token: 'fixture-token',
        refresh_token: 'fixture-refresh'
      })
    }
    throw new Error(`Unexpected mock destination ${url.origin}`)
  })
  vi.stubGlobal('fetch', fetch)
  return { registered, exchanged }
}

beforeEach(() => {
  mocks.state = {}
  mocks.openExternal.mockReset()
  mocks.encryptionState.mockReturnValue('on')
})

afterEach(() => vi.unstubAllGlobals())

describe('MCP OAuth authorization protocol', () => {
  it('validates both state and advertised issuer before exchanging an RFC 8707-bound code', async () => {
    const { registered, exchanged } = upstream()
    let challenge = ''
    mocks.openExternal.mockImplementationOnce(async (value) => {
      const consent = new URL(value)
      challenge = consent.searchParams.get('code_challenge') ?? ''
      expect(consent.origin).toBe(issuer)
      expect(consent.searchParams.get('scope')).toBe('items:read')
      expect(consent.searchParams.get('resource')).toBe(resource)
      expect(consent.searchParams.get('code_challenge_method')).toBe('S256')
      expect(registered[0]).toMatchObject({ application_type: 'native' })

      const callback = new URL(consent.searchParams.get('redirect_uri')!)
      callback.searchParams.set('state', consent.searchParams.get('state')!)
      callback.searchParams.set('error', 'access_denied')
      const missingIssuer = await realFetch(callback)
      expect(missingIssuer.status).toBe(400)
      expect(await missingIssuer.text()).not.toContain('access_denied')
      callback.searchParams.set('iss', issuer + '/')
      expect((await realFetch(callback)).status).toBe(400)
      expect(exchanged).toHaveLength(0)
      callback.searchParams.delete('error')
      callback.searchParams.set('iss', issuer)
      callback.searchParams.set('code', 'one-time-code')
      expect((await realFetch(callback)).status).toBe(200)
    })

    await expect(authorizeMcpServer(server)).resolves.toEqual({
      status: 'authorized'
    })
    expect(mocks.openExternal).toHaveBeenCalledOnce()
    expect(exchanged).toHaveLength(1)
    expect(exchanged[0].get('resource')).toBe(resource)
    expect(exchanged[0].get('code')).toBe('one-time-code')
    const verifier = exchanged[0].get('code_verifier')!
    expect(createHash('sha256').update(verifier).digest('base64url')).toBe(
      challenge
    )
    expect(mocks.state).toMatchObject({
      resource,
      tokens: { issuer },
      clientInformation: { issuer }
    })
  })

  it('requires an advertised response issuer after OIDC discovery', async () => {
    const { exchanged } = upstream({}, { oidc: true })
    mocks.openExternal.mockImplementationOnce(async (value) => {
      const consent = new URL(value)
      const callback = new URL(consent.searchParams.get('redirect_uri')!)
      callback.searchParams.set('state', consent.searchParams.get('state')!)
      callback.searchParams.set('code', 'one-time-code')
      expect((await realFetch(callback)).status).toBe(400)
      expect(exchanged).toHaveLength(0)
      callback.searchParams.set('iss', issuer)
      expect((await realFetch(callback)).status).toBe(200)
    })

    await expect(authorizeMcpServer(server)).resolves.toEqual({
      status: 'authorized'
    })
    expect(exchanged).toHaveLength(1)
  })

  it('rejects metadata for a broader resource than the challenged endpoint', async () => {
    const { registered } = upstream(
      {},
      {
        reportedResource: 'https://resource.example.test'
      }
    )
    await expect(authorizeMcpServer(server)).rejects.toThrow(/does not match/u)
    expect(registered).toHaveLength(0)
    expect(mocks.openExternal).not.toHaveBeenCalled()
  })

  it('requires secure storage before registration or the browser handoff', async () => {
    const { registered } = upstream()
    mocks.encryptionState.mockReturnValue('unavailable')
    await expect(authorizeMcpServer(server)).rejects.toThrow(
      /secure system storage/u
    )
    expect(registered).toHaveLength(0)
    expect(mocks.openExternal).not.toHaveBeenCalled()
  })

  it.each([true, false])(
    'selects the expected client identity when pre-registration is %s and adds challenged scopes',
    async (preregistered) => {
      const { registered } = upstream({
        client_id_metadata_document_supported: true
      })
      const clientMetadataUrl = 'https://actovia.example.test/oauth/client.json'
      const redirectUri = 'http://127.0.0.1:63000/oauth/callback'
      mocks.state = {
        clientMetadataUrl,
        redirectUri,
        clientInformation: preregistered
          ? { client_id: 'static-client', issuer }
          : undefined,
        requestedScopes: ['items:read'],
        requiredScopes: ['items:write']
      }
      const openBrowser = vi.fn<(url: URL) => Promise<void>>()
      const provider = new McpOAuthProvider(
        server.id,
        new URL(resource),
        redirectUri,
        {
          state: 'fixture-state',
          openBrowser
        }
      )

      await expect(
        auth(provider, {
          serverUrl: resource,
          resourceMetadataUrl: new URL(metadataUrl),
          scope: 'items:read',
          fetchFn: globalThis.fetch
        })
      ).resolves.toBe('REDIRECT')

      const url = openBrowser.mock.calls[0][0]
      expect(url.searchParams.get('client_id')).toBe(
        preregistered ? 'static-client' : clientMetadataUrl
      )
      expect(url.searchParams.get('scope')).toBe('items:read items:write')
      expect(registered).toHaveLength(0)
    }
  )

  it.each([
    [{ issuer: 'https://other.example.test' }, /different issuer/u],
    [{ code_challenge_methods_supported: undefined }, /PKCE S256/u],
    [{ token_endpoint: 'http://identity.example.test/token' }, /HTTPS/u]
  ])(
    'rejects invalid authorization metadata before opening a browser',
    async (metadata, message) => {
      const { registered, exchanged } = upstream(metadata)
      await expect(authorizeMcpServer(server)).rejects.toThrow(message)
      expect(mocks.openExternal).not.toHaveBeenCalled()
      expect(registered).toHaveLength(0)
      expect(exchanged).toHaveLength(0)
    }
  )
})
