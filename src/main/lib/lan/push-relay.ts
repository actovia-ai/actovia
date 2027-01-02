import {
  createCipheriv,
  createHash,
  generateKeyPairSync,
  randomBytes,
  randomUUID,
  sign
} from 'node:crypto'
import { readFileSync, renameSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

import type { PushTestResult } from '@actovia/shared/schemas/push-preferences'
import { z } from 'zod'

import { logger } from '../logger'
import { getActoviaHome } from '../paths'
import {
  decryptSecret,
  encryptSecret,
  encryptionState,
  isEncryptedSecret
} from '../secrets/crypto'
import { onDeviceRevoked } from './device-events'
import {
  allowsPush,
  setPushDelivery,
  pushEvents,
  type PushEvent,
  type PushDetail
} from './push-events'
import { readPushPreferences } from './push-preferences'

const relay = 'https://actovia-push.yancey.app/v1'
const storePath = () => join(getActoviaHome(), 'push-senders.json')
const schema = z.array(
  z.object({
    device: z.string(),
    sender: z.string(),
    sealed: z.string().refine(isEncryptedSecret),
    previewKey: z.string().refine(isEncryptedSecret).optional(),
    activated: z.number(),
    retired: z.number(),
    pending: z
      .array(
        z.object({
          id: z.uuidv4(),
          event: z.enum(pushEvents),
          box: z.string().length(2108).base64().optional(),
          created: z.number()
        })
      )
      .max(16)
      .default([])
  })
)
type Sender = z.infer<typeof schema>[number]
const expiry = 90 * 86400_000
function read(): Sender[] {
  try {
    return schema.parse(JSON.parse(readFileSync(storePath(), 'utf8')))
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return []
    throw new Error('Cannot read push credentials', { cause: error })
  }
}
function save(rows: Sender[]) {
  const tmp = storePath() + '.tmp'
  writeFileSync(tmp, JSON.stringify(rows), { mode: 0o600 })
  renameSync(tmp, storePath())
}
function active(id: string) {
  return read().find((r) => r.device === id && !r.retired)
}
export function connectedPhones() {
  try {
    return new Set(
      read()
        .filter((r) => !r.retired && r.activated > Date.now() - expiry)
        .map((r) => r.device)
    )
  } catch {
    return new Set<string>()
  }
}

// The LAN sends only this pairing's public key. Neither the desktop signing
// key nor Apple's provider key is shared with the phone.
export function senderForPhone(device: string) {
  if (!readPushPreferences().enabled) return null
  if (encryptionState() !== 'on') throw new Error('Secure storage required')
  const existing = active(device)
  if (existing) return existing.sender
  const keys = generateKeyPairSync('ec', { namedCurve: 'prime256v1' })
  const sender = keys.publicKey
    .export({ format: 'der', type: 'spki' })
    .toString('base64')
  const sealed = encryptSecret(
    keys.privateKey.export({ format: 'pem', type: 'pkcs8' }).toString()
  )
  if (!isEncryptedSecret(sealed)) throw new Error('Secure storage required')
  save([
    ...read(),
    { device, sender, sealed, activated: 0, retired: 0, pending: [] }
  ])
  return sender
}
export function acknowledgePhone(
  device: string,
  sender: string,
  registered = true,
  previewKey?: string
) {
  const rows = read()
  const target = rows.find(
    (r) => r.device === device && r.sender === sender && !r.retired
  )
  if (!target || !readPushPreferences().enabled) return false
  if (!registered) {
    retireSender(device)
    return true
  }
  if (previewKey) {
    if (
      encryptionState() !== 'on' ||
      Buffer.from(previewKey, 'base64').length !== 32
    )
      return false
    const sealed = encryptSecret(previewKey)
    if (!isEncryptedSecret(sealed)) return false
    target.previewKey = sealed
  }
  target.activated = Date.now()
  save(rows)
  return true
}
// The paired phone supplies the FCM token over pinned TLS. It is never
// persisted on the desktop. The preview key never goes to the relay.
export async function registerAndroid(
  device: string,
  sender: string,
  token: string,
  previewKey?: string
) {
  const row = active(device)
  if (
    !row ||
    row.sender !== sender ||
    (!previewKey && !row.previewKey) ||
    !readPushPreferences().enabled
  )
    return false
  const key = decryptSecret(row.sealed)
  if (!key.ok) return false
  const signal = AbortSignal.timeout(12000)
  const request = (method: string, body: unknown) =>
    fetch(relay + '/' + method, {
      method: 'POST',
      redirect: 'error',
      signal,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body)
    })
  try {
    const first = await request('challenge', { sender, provider: 'fcm' })
    if (!first.ok) return false
    const { challenge } = z
      .object({ challenge: z.string().regex(/^[0-9a-f]{64}$/u) })
      .parse(await first.json())
    if (active(device)?.sender !== sender || !readPushPreferences().enabled)
      return false
    const signature = sign(
      'sha256',
      Buffer.from(['actovia.fcm.v1', sender, challenge, token].join('\n')),
      { key: key.value, dsaEncoding: 'ieee-p1363' }
    ).toString('base64')
    const result = await request('fcm', { sender, challenge, token, signature })
    if (result.status !== 204) return false
    if (acknowledgePhone(device, sender, true, previewKey)) return true
    await post(row, 'revoke', randomUUID())
  } catch {
    // Provider errors can contain the token. Never log the response.
  }
  return false
}

// The preview key comes only over the pinned phone connection. A fixed-size
// box hides text length and keeps the outbox and APNs payload free of plaintext.
function previewBox(row: Sender, detail?: PushDetail) {
  if (!row.previewKey || !detail || !/^[\w-]{1,64}$/.test(detail.id)) return
  const secret = decryptSecret(row.previewKey)
  if (!secret.ok) return
  const key = Buffer.from(secret.value, 'base64')
  if (key.length !== 32) return
  const label = (value: string | undefined, size: number) => {
    const chars = Array.from(
      (value ?? '')
        .slice(0, 1024)
        .replace(/!?(?:\[([^\]]*)\])\([^)]+\)/g, '$1')
        .replace(/(?:^|\n)#{1,6}\s+|\*\*|`{1,3}/g, '')
        .replace(/\s+/g, ' ')
        .trim()
    )
    return chars.slice(0, size).join('') + (chars.length > size ? '…' : '')
  }
  const preview = {
    kind: detail.kind,
    id: detail.id,
    title: label(detail.title, 60),
    body: label(detail.body, 160)
  }
  const payload = Buffer.alloc(1536, 32)
  payload.write(JSON.stringify(preview))
  const tag = createHash('sha256').update(row.sender).digest().subarray(0, 16)
  const nonce = randomBytes(12)
  const cipher = createCipheriv('aes-256-gcm', key, nonce)
  cipher.setAAD(Buffer.from('actovia.preview.v1'))
  return Buffer.concat([
    tag,
    nonce,
    cipher.update(payload),
    cipher.final(),
    cipher.getAuthTag()
  ]).toString('base64')
}

async function post(
  row: Sender,
  event: PushEvent | 'revoke' | 'test',
  id: string,
  box?: string
) {
  const key = decryptSecret(row.sealed)
  if (!key.ok) throw new Error('Push signing key unavailable')
  const time = Date.now()
  const sender = row.sender
  const signature = sign(
    'sha256',
    Buffer.from(
      (box
        ? ['actovia.push.v2', sender, event, id, time, box]
        : ['actovia.push.v1', sender, event, id, time]
      ).join('\n')
    ),
    { key: key.value, dsaEncoding: 'ieee-p1363' }
  ).toString('base64')
  const response = await fetch(relay + '/notify', {
    method: 'POST',
    redirect: 'error',
    signal: AbortSignal.timeout(event === 'test' ? 18000 : 10000),
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ sender, id, event, time, signature, box })
  })
  await response.body?.cancel()
  return response.status
}

// Test once, without retrying after the user has left Settings. The Worker
// waits for the push provider on this path. A regular 202 would only mean queued.
export async function testPhonePush(device: string): Promise<PushTestResult> {
  const row = active(device)
  if (
    !readPushPreferences().enabled ||
    !row ||
    row.activated <= Date.now() - expiry
  )
    return 'expired'
  const status = await post(row, 'test', randomUUID()).catch(() => 0)
  if (status === 200) return 'accepted'
  logger.warn('push', 'Notification test failed', { status })
  if (status === 410) {
    const rows = read()
    const current = rows.find((r) => r.sender === row.sender && !r.retired)
    if (current && current.activated === row.activated) {
      current.activated = 0
      current.pending = []
      save(rows)
    }
    return 'expired'
  }
  return status === 502 ? 'rejected' : 'unavailable'
}

// An offline computer can sleep or quit before the first acknowledgement. Persist
// the template, encrypted preview, time and idempotency key. Each attempt has
// a fresh signature but uses the same ID, even across an app restart.
const flushing = new Set<string>()
const maxAge = 15 * 60_000

export async function deliverPush(
  device: string,
  event: PushEvent,
  detail?: PushDetail
) {
  const rows = read()
  const row = rows.find((r) => r.device === device && !r.retired)
  const prefs = readPushPreferences()
  if (
    !allowsPush(prefs, event) ||
    !row?.activated ||
    row.activated <= Date.now() - expiry
  )
    return
  row.pending = [
    ...row.pending.slice(-15),
    {
      id: randomUUID(),
      event,
      created: Date.now(),
      box: previewBox(row, detail)
    }
  ]
  save(rows)
  await flushPending(row.sender)
}

async function flushPending(sender: string) {
  if (flushing.has(sender)) return
  flushing.add(sender)
  try {
    for (;;) {
      const rows = read()
      const row = rows.find((r) => r.sender === sender && !r.retired)
      if (!row?.pending.length) return
      const prefs = readPushPreferences()
      const job = row.pending[0]
      if (
        !allowsPush(prefs, job.event) ||
        job.created <= Date.now() - maxAge ||
        row.activated <= Date.now() - expiry
      ) {
        row.pending.shift()
        save(rows)
        continue
      }
      const status = await post(row, job.event, job.id, job.box).catch(() => 0)
      if (status === 202) logger.info('push', 'Relay queued notification')
      else logger.warn('push', 'Relay did not accept notification', { status })
      if (!status || status === 429 || status >= 500) return
      // The sender may have been retired, re-acknowledged or gained new
      // jobs during the network round trip. Never write back the old row.
      const latest = read()
      const current = latest.find((r) => r.sender === sender && !r.retired)
      if (!current) return
      if (status === 410 && current.activated === row.activated) {
        current.activated = 0
        current.pending = []
      } else current.pending = current.pending.filter((j) => j.id !== job.id)
      save(latest)
      if (status !== 202 && status !== 410)
        throw new Error('Relay rejected notification')
    }
  } finally {
    flushing.delete(sender)
  }
}

export function retryPending() {
  try {
    for (const row of read())
      if (!row.retired && row.pending.length)
        void flushPending(row.sender).catch(() =>
          logger.warn('push', 'Unable to retry delivery')
        )
  } catch {
    logger.warn('push', 'Unable to open notification outbox')
  }
}

const retiring = new Set<string>()
async function flushRetired() {
  for (const row of read()) {
    if (!row.retired || retiring.has(row.sender)) continue
    retiring.add(row.sender)
    try {
      if (
        row.retired < Date.now() - expiry ||
        (await post(row, 'revoke', randomUUID())) === 204
      )
        save(read().filter((r) => r.sender !== row.sender))
    } catch {
      // Keep the sealed key only for revocation. Retry after reconnect/restart.
    } finally {
      retiring.delete(row.sender)
    }
  }
}
function retryRetired() {
  void flushRetired().catch(() =>
    logger.warn('push', 'Unable to retry revocation')
  )
}
export function retireSender(device?: string) {
  const rows = read()
  let changed = false
  for (const row of rows) {
    if (!row.retired && (!device || device === row.device)) {
      row.pending = []
      delete row.previewKey
      row.retired = Date.now()
      row.activated = 0
      changed = true
    }
  }
  if (changed) {
    save(rows)
    retryRetired()
  }
}
export function setupPushRelay() {
  onDeviceRevoked((id) => {
    try {
      retireSender(id)
    } catch {
      logger.warn('push', 'Unable to retire notification credential')
    }
  })
  setPushDelivery(deliverPush)
  retryPending()
  setInterval(retryPending, 60000).unref()
  retryRetired()
  setInterval(retryRetired, 300000).unref()
}
