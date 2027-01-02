import { createDecipheriv, createPublicKey, verify } from 'node:crypto'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { defaultPushPreferences } from '@actovia/shared/schemas/push-preferences'
import { setPushPreferences } from '@main/lib/lan/push-preferences'
import {
  acknowledgePhone,
  connectedPhones,
  registerAndroid,
  deliverPush,
  retireSender,
  retryPending,
  senderForPhone,
  testPhonePush
} from '@main/lib/lan/push-relay'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'

let home: string
let available = true
vi.mock('@main/lib/paths', () => ({ getActoviaHome: () => home }))
vi.mock('@main/lib/logger', () => ({
  logger: { warn: vi.fn(), info: vi.fn() }
}))
vi.mock('electron', () => ({
  safeStorage: {
    isEncryptionAvailable: () => available,
    getSelectedStorageBackend: () => 'gnome_libsecret',
    encryptString: (s: string) => Buffer.from('v10' + s),
    decryptString: (b: Buffer) => b.subarray(3).toString()
  }
}))
const send = vi.fn<typeof fetch>()
const enabled = { ...defaultPushPreferences, enabled: true }
beforeEach(() => {
  home = mkdtempSync(join(tmpdir(), 'actovia-sender-'))
  vi.stubGlobal('fetch', send.mockReset())
  available = true
})
afterEach(() => {
  vi.unstubAllGlobals()
  rmSync(home, { recursive: true, force: true })
})
it('binds the Android token to a fresh relay challenge without storing or forwarding preview secrets', async () => {
  setPushPreferences(enabled)
  const sender = senderForPhone('pixel')!
  const token = 'phone-token'.repeat(15)
  const preview = Buffer.alloc(32, 7).toString('base64')
  const challenge = '9'.repeat(64)
  await deliverPush('pixel', 'chat')
  expect(await testPhonePush('pixel')).toBe('expired')
  expect(await registerAndroid('other', sender, token, preview)).toBe(false)
  expect(send).not.toHaveBeenCalled()
  send
    .mockResolvedValueOnce(Response.json({ challenge }))
    .mockResolvedValueOnce(new Response(null, { status: 204 }))
  expect(await registerAndroid('pixel', sender, token, preview)).toBe(true)
  expect(connectedPhones().has('pixel')).toBe(true)
  expect(JSON.stringify(send.mock.calls)).not.toContain(preview)
  expect(readFileSync(join(home, 'push-senders.json'), 'utf8')).not.toContain(
    token
  )
  const [challengeUrl, challengeInit] = send.mock.calls[0]!
  expect(challengeUrl).toBe('https://actovia-push.yancey.app/v1/challenge')
  expect(JSON.parse(String(challengeInit?.body))).toEqual({
    sender,
    provider: 'fcm'
  })
  const [url, init] = send.mock.calls[1]!
  expect(url).toBe('https://actovia-push.yancey.app/v1/fcm')
  const body = JSON.parse(String(init?.body))
  expect(
    verify(
      'sha256',
      Buffer.from(['actovia.fcm.v1', sender, challenge, token].join('\n')),
      {
        key: createPublicKey({
          key: Buffer.from(sender, 'base64'),
          type: 'spki',
          format: 'der'
        }),
        dsaEncoding: 'ieee-p1363'
      },
      Buffer.from(body.signature, 'base64')
    )
  ).toBe(true)
})

it('never marks a failed Android enrollment connected or registers when disabled', async () => {
  setPushPreferences(enabled)
  const sender = senderForPhone('pixel')!
  send.mockResolvedValueOnce(new Response(null, { status: 503 }))
  const attempt = () =>
    registerAndroid(
      'pixel',
      sender,
      'x'.repeat(100),
      Buffer.alloc(32).toString('base64')
    )
  expect(await attempt()).toBe(false)
  setPushPreferences(defaultPushPreferences)
  expect(await attempt()).toBe(false)
  expect(send).toHaveBeenCalledTimes(1)
  expect(connectedPhones().size).toBe(0)
})

it('seals the destination and text for only this phone before queuing', async () => {
  setPushPreferences(enabled)
  const sender = senderForPhone('a')!
  const key = Buffer.alloc(32, 11)
  expect(acknowledgePhone('a', sender, true, key.toString('base64'))).toBe(true)
  send.mockResolvedValueOnce(new Response(null, { status: 503 }))
  await deliverPush('a', 'chat', {
    kind: 'chat',
    id: 'private-chat',
    title: 'My title',
    body: '**你好** [here](https://example.com)'
  })
  const raw = String(send.mock.calls[0]![1]?.body)
  for (const text of [
    raw,
    readFileSync(join(home, 'push-senders.json'), 'utf8')
  ]) {
    expect(text).not.toMatch(/private-chat|My title|你好|example.com/)
  }
  const n = JSON.parse(raw)
  expect(
    verify(
      'sha256',
      Buffer.from(
        ['actovia.push.v2', sender, n.event, n.id, n.time, n.box].join('\n')
      ),
      {
        key: createPublicKey({
          key: Buffer.from(sender, 'base64'),
          format: 'der',
          type: 'spki'
        }),
        dsaEncoding: 'ieee-p1363'
      },
      Buffer.from(n.signature, 'base64')
    )
  ).toBe(true)
  const b = Buffer.from(n.box, 'base64')
  expect(b.length).toBe(1580)
  const open = createDecipheriv('aes-256-gcm', key, b.subarray(16, 28))
  open.setAAD(Buffer.from('actovia.preview.v1'))
  open.setAuthTag(b.subarray(-16))
  expect(
    JSON.parse(
      Buffer.concat([open.update(b.subarray(28, -16)), open.final()]).toString()
    )
  ).toEqual({
    kind: 'chat',
    id: 'private-chat',
    title: 'My title',
    body: '你好 here'
  })
})

it('requires opt-in, protected storage and an acknowledgement for this phone', async () => {
  expect(senderForPhone('a')).toBeNull()
  setPushPreferences(enabled)
  available = false
  expect(() => senderForPhone('a')).toThrow('Secure storage')
  available = true
  const key = senderForPhone('a')!
  expect(key).toHaveLength(124)
  expect(senderForPhone('a')).toBe(key)
  expect(readFileSync(join(home, 'push-senders.json'), 'utf8')).not.toContain(
    'PRIVATE KEY'
  )
  expect(acknowledgePhone('b', key)).toBe(false)
  await deliverPush('a', 'chat')
  expect(send).not.toHaveBeenCalled()
  expect(acknowledgePhone('a', key)).toBe(true)
  expect(connectedPhones().has('a')).toBe(true)
  send.mockResolvedValueOnce(new Response(null, { status: 202 }))
  await deliverPush('a', 'chat')
  const [url, req] = send.mock.calls[0]!
  expect(url).toBe('https://actovia-push.yancey.app/v1/notify')
  expect(req?.redirect).toBe('error')
  const n = JSON.parse(String(req?.body))
  expect(Object.keys(n).toSorted()).toEqual([
    'event',
    'id',
    'sender',
    'signature',
    'time'
  ])
  expect(
    verify(
      'sha256',
      Buffer.from(['actovia.push.v1', key, 'chat', n.id, n.time].join('\n')),
      {
        key: createPublicKey({
          key: Buffer.from(key, 'base64'),
          format: 'der',
          type: 'spki'
        }),
        dsaEncoding: 'ieee-p1363'
      },
      Buffer.from(n.signature, 'base64')
    )
  ).toBe(true)
})
it('tests only an enabled, registered phone and never retries or mistakes queuing for acceptance', async () => {
  setPushPreferences(enabled)
  const key = senderForPhone('a')!
  expect(await testPhonePush('a')).toBe('expired')
  expect(send).not.toHaveBeenCalled()
  acknowledgePhone('a', key)
  for (const [status, result] of [
    [202, 'unavailable'],
    [200, 'accepted'],
    [502, 'rejected'],
    [410, 'expired']
  ] as const) {
    send.mockResolvedValueOnce(new Response(null, { status }))
    expect(await testPhonePush('a')).toBe(result)
  }
  expect(JSON.parse(String(send.mock.calls[0]?.[1]?.body)).event).toBe('test')
  expect(connectedPhones().size).toBe(0)
  retryPending()
  expect(send).toHaveBeenCalledTimes(4)
})

it('does not invalidate a registration refreshed during a test', async () => {
  setPushPreferences(enabled)
  const key = senderForPhone('a')!
  acknowledgePhone('a', key)
  const response = Promise.withResolvers<Response>()
  send.mockReturnValueOnce(response.promise)
  const test = testPhonePush('a')
  const clock = vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 1000)
  try {
    acknowledgePhone('a', key)
    response.resolve(new Response(null, { status: 410 }))
    await test
    expect(connectedPhones().has('a')).toBe(true)
  } finally {
    clock.mockRestore()
  }
})

it('stops after an expired registration and rotates the sender on revocation even offline', async () => {
  setPushPreferences(enabled)
  const key = senderForPhone('a')!
  acknowledgePhone('a', key)
  send.mockResolvedValueOnce(new Response(null, { status: 410 }))
  await deliverPush('a', 'scheduled')
  await deliverPush('a', 'scheduled')
  expect(send).toHaveBeenCalledTimes(1)
  expect(connectedPhones().size).toBe(0)
  send.mockRejectedValueOnce(new Error('offline'))
  retireSender('a')
  expect(JSON.parse(String(send.mock.calls[1]?.[1]?.body)).event).toBe('revoke')
  expect(senderForPhone('a')).not.toBe(key)
  expect(acknowledgePhone('a', key)).toBe(false)
})

it('keeps a stable ID after an offline first attempt, and stops retrying on phone opt-out', async () => {
  setPushPreferences(enabled)
  const key = senderForPhone('a')!
  acknowledgePhone('a', key)
  send.mockRejectedValueOnce(new Error('offline'))
  await deliverPush('a', 'chat')
  const payload = (i: number) =>
    JSON.parse(String(send.mock.calls[i]?.[1]?.body))
  const pending = () =>
    JSON.parse(readFileSync(join(home, 'push-senders.json'), 'utf8'))[0].pending
  expect(pending()[0].id).toBe(payload(0).id)
  send.mockResolvedValueOnce(new Response(null, { status: 202 }))
  retryPending()
  await vi.waitFor(() => expect(pending()).toEqual([]))
  expect(payload(1).id).toBe(payload(0).id)
  send.mockResolvedValueOnce(new Response(null, { status: 503 }))
  await deliverPush('a', 'scheduled')
  send.mockRejectedValueOnce(new Error('offline'))
  expect(acknowledgePhone('a', key, false)).toBe(true)
  expect(pending()).toEqual([])
  expect(payload(3).event).toBe('revoke')
  retryPending()
  expect(send).toHaveBeenCalledTimes(4)
})
