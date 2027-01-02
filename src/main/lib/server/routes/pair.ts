import { Hono } from 'hono'
import { z } from 'zod'

import { pairing, syncLan } from '../../lan'
import { deviceNameSchema, renameDeviceSchema } from '../../lan/device-name'
import {
  findDevice,
  leaveDevice,
  registerDevice,
  renameDevice
} from '../../lan/devices'
import { readPushPreferences } from '../../lan/push-preferences'
import {
  acknowledgePhone,
  connectedPhones,
  registerAndroid,
  senderForPhone
} from '../../lan/push-relay'
import { logger } from '../../logger'
import { phonePlatform } from '../phone-platform'
import { listenerOf, type Variables } from '../types'
import { successResponse, validateSchema } from '../utils'

const pairSchema = z.object({
  code: z.string().min(1).max(64),
  deviceName: deviceNameSchema
})

const pairRouter = new Hono<{ Variables: Variables }>()

/**
 * The one request a device makes without a token: it trades the one-time code
 * from the QR code for one. Guarded by the pairing window (see lan/pairing.ts)
 * rather than by authGate.
 */
pairRouter.post('/', async (c) => {
  // No window, no endpoint — indistinguishable from an unknown route.
  if (!pairing.current()) return c.notFound()
  // Validated before the code is tried: a malformed request costs no attempt.
  const { code, deviceName } = validateSchema(
    pairSchema,
    await c.req.json(),
    'Invalid request body'
  )

  const result = pairing.verify(code)
  if (result === 'closed') return c.notFound()
  if (result === 'wrong') {
    return c.json(
      {
        type: 'error',
        error: {
          code: 'PAIRING_CODE_INVALID',
          message: 'That pairing code is not valid.'
        }
      },
      403
    )
  }

  const device = await registerDevice(
    deviceName,
    phonePlatform(c.req.raw.headers)
  )
  logger.info('lan', 'Device paired', {
    deviceId: device.deviceId,
    deviceName
  })
  await syncLan()
  return successResponse(c, device)
})

/**
 * A paired device asking whether it still is: authGate has matched its token
 * (a revoked one got a 401 and never reaches this), so the answer is who it
 * is here. The iOS app checks each computer it is paired with this way when
 * Settings → Computer opens. Loopback has no device, and no route.
 */
pairRouter.get('/', async (c) => {
  const deviceId = c.get('deviceId')
  if (!deviceId) return c.notFound()
  const device = await findDevice(deviceId)
  if (!device) return c.notFound()
  return successResponse(c, { deviceId: device.id, name: device.name })
})

/**
 * A paired device renaming itself: how it appears in Settings → Devices here.
 * Only a device can ask — authGate has matched its token; on loopback there
 * is no device, and no route.
 */
pairRouter.patch('/', async (c) => {
  const deviceId = c.get('deviceId')
  if (!deviceId) return c.notFound()
  const { name } = validateSchema(
    renameDeviceSchema,
    await c.req.json().catch(() => null),
    'Invalid device name'
  )
  const renamed = await renameDevice(deviceId, name)
  return renamed ? successResponse(c, renamed) : c.notFound()
})

/**
 * A paired device unpairing itself: it says so before it forgets its token,
 * so it leaves Settings → Devices here too. Only a device can ask — authGate
 * has matched its token on the LAN listener; on loopback there is no device,
 * and no route.
 */
pairRouter.delete('/', async (c) => {
  const deviceId = c.get('deviceId')
  if (!deviceId) return c.notFound()
  await leaveDevice(deviceId)
  logger.info('lan', 'Device unpaired itself', { deviceId })
  await syncLan()
  return successResponse(c, { ok: true })
})

// A status check must not generate a signing key or contact the relay.
pairRouter.get('/push', async (c) => {
  const id = c.get('deviceId')
  if (!id || listenerOf(c) !== 'lan') return c.notFound()
  const kind = (await findDevice(id))?.kind
  if (kind !== 'ios' && kind !== 'android') return c.notFound()
  c.header('Cache-Control', 'no-store')
  if (c.req.query('status') === '1')
    return successResponse(c, {
      enabled: readPushPreferences().enabled,
      registered: connectedPhones().has(id)
    })
  return successResponse(c, { sender: senderForPhone(id), previewVersion: 1 })
})
pairRouter.post('/push', async (c) => {
  const id = c.get('deviceId')
  if (!id || listenerOf(c) !== 'lan') return c.notFound()
  const kind = (await findDevice(id))?.kind
  if (kind !== 'ios' && kind !== 'android') return c.notFound()
  const input = z
    .strictObject({
      sender: z.string().length(124),
      registered: z.boolean().optional(),
      token: z
        .string()
        .min(32)
        .max(4096)
        .regex(/^[a-zA-Z0-9_:-]+$/u)
        .optional(),
      previewKey: z
        .string()
        .length(44)
        .base64()
        .refine((key) => Buffer.from(key, 'base64').length === 32)
        .optional()
    })
    .safeParse(await c.req.json().catch(() => null))
  if (!input.success) return c.notFound()
  const { sender, registered, previewKey, token } = input.data
  if (kind === 'android' && registered !== false) {
    if (!token) return c.notFound()
    if (!(await registerAndroid(id, sender, token, previewKey)))
      return c.body(null, 503)
  } else if (token || !acknowledgePhone(id, sender, registered, previewKey))
    return c.notFound()
  return successResponse(c, { ok: true })
})

export default pairRouter
