// ISSUE-135: a LAN certificate this Mac cannot decrypt is reported to the
// Devices page, pairing is refused with a code that says why, and Reset all
// is the way back.
import { Hono } from 'hono'
import { beforeEach, describe, expect, it, vi } from 'vitest'

let status: 'ok' | 'unreadable' = 'ok'
const openPairingWindow = vi.fn(() => ({
  code: 'c',
  expiresAt: Date.now() + 60_000
}))
const resetCertificate = vi.fn(async () => {
  status = 'ok'
  return { certPem: '', keyPem: '', fingerprint: 'new' }
})
vi.mock('@main/lib/lan', () => ({
  pairing: { current: () => null, close: vi.fn() },
  isLanRunning: () => false,
  openPairingWindow: () => openPairingWindow(),
  syncLan: vi.fn(async () => {})
}))
vi.mock('@main/lib/lan/certificate', () => ({
  certificateStatus: () => status,
  loadOrCreateCertificate: vi.fn(async () => ({ fingerprint: 'fp' })),
  resetCertificate: () => resetCertificate()
}))
const listDevices = vi.fn().mockResolvedValue([])
const savePush = vi.fn()
const testPush = vi.fn()
vi.mock('@main/lib/lan/push-relay', () => ({
  testPhonePush: (id: string) => testPush(id),
  connectedPhones: () => new Set(),
  retireSender: vi.fn()
}))
vi.mock('@main/lib/lan/push-preferences', () => ({
  readPushPreferences: () => ({}),
  setPushPreferences: (...args: unknown[]) => savePush(...args)
}))
vi.mock('@main/lib/lan/devices', () => ({
  listDevices: () => listDevices(),
  revokeAllDevices: vi.fn(async () => {}),
  revokeDevice: vi.fn(async () => {})
}))
vi.mock('@main/lib/lan/revoked', () => ({ pendingRevocations: () => [] }))
vi.mock('@main/lib/logger', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() }
}))

const { default: devicesRouter } =
  await import('@main/lib/server/routes/devices')

const app = new Hono()
app.route('/api/v1/devices', devicesRouter)

beforeEach(() => {
  vi.clearAllMocks()
  status = 'ok'
})

describe('/api/v1/devices and an unreadable certificate', () => {
  it('GET says whether the certificate can be read', async () => {
    expect(
      (await (await app.request('/api/v1/devices')).json()).certificate
    ).toBe('ok')
    status = 'unreadable'
    expect(
      (await (await app.request('/api/v1/devices')).json()).certificate
    ).toBe('unreadable')
  })

  it('refuses to open a pairing window while it cannot be read', async () => {
    status = 'unreadable'
    const res = await app.request('/api/v1/devices/pairing', { method: 'POST' })

    expect(res.status).toBe(409)
    expect((await res.json()).error.code).toBe('LAN_CERTIFICATE_UNREADABLE')
    expect(openPairingWindow).not.toHaveBeenCalled()
  })

  it('Reset all makes a new certificate and pairing works again', async () => {
    status = 'unreadable'
    await app.request('/api/v1/devices/reset', { method: 'POST' })

    expect(resetCertificate).toHaveBeenCalled()
    const res = await app.request('/api/v1/devices/pairing', { method: 'POST' })
    expect(res.status).toBe(200)
  })
})

describe('push preferences on the local devices API', () => {
  const prefs = {
    enabled: true,
    scheduled: true,
    chat: false,
    philharmonic: true
  }
  const request = (path: string) =>
    app.request('/api/v1/devices/' + path, {
      method: 'PATCH',
      body: JSON.stringify(prefs),
      headers: { 'Content-Type': 'application/json' }
    })
  it('saves one preference set, independent of the paired device list', async () => {
    expect((await request('phone/push')).status).toBe(404)
    expect((await request('push')).status).toBe(200)
    expect(savePush).toHaveBeenCalledExactlyOnceWith(prefs)
  })
  it('lists Android as a phone without per-device preferences', async () => {
    const android = {
      id: 'pixel',
      name: 'Desk',
      kind: 'android',
      createdAt: new Date()
    }
    listDevices.mockResolvedValueOnce([android])
    const result = await app.request('/api/v1/devices')
    const { devices, push } = await result.json()
    expect(push).toBeDefined()
    expect(devices[0].kind).toBe('android')
    expect(devices[0]).not.toHaveProperty('push')
    expect(devices[0].pushConnected).toBe(false)
  })
  const sendTest = (id: string) =>
    app.request('/api/v1/devices/' + id + '/push/test', { method: 'POST' })
  it('targets one paired phone for a fixed notification test', async () => {
    listDevices.mockResolvedValueOnce([{ id: 'web', kind: 'web' }])
    expect((await sendTest('web')).status).toBe(404)
    expect((await sendTest('gone')).status).toBe(404)
    listDevices.mockResolvedValueOnce([{ id: 'phone', kind: 'ios' }])
    testPush.mockResolvedValueOnce('accepted')
    expect(await (await sendTest('phone')).json()).toEqual({
      result: 'accepted'
    })
    expect(testPush).toHaveBeenCalledExactlyOnceWith('phone')
  })
})
