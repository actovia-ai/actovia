import type { PushPreferences } from '@actovia/shared/schemas/push-preferences'

import { logger } from '../logger'

export const pushEvents = [
  'scheduled',
  'chat',
  'group-complete',
  'group-question',
  'group-error'
] as const
export type PushEvent = (typeof pushEvents)[number]
export type PushDetail = {
  kind: 'chat' | 'group'
  id: string
  title?: string
  body?: string
}
type Delivery = (
  pairedDeviceId: string,
  event: PushEvent,
  detail?: PushDetail
) => Promise<void>

// The transport encrypts detail independently for each paired phone.
let delivery: Delivery | undefined
export function setPushDelivery(next: Delivery | undefined) {
  delivery = next
}

export function allowsPush(prefs: PushPreferences, event: PushEvent) {
  return (
    prefs.enabled &&
    prefs[event === 'chat' || event === 'scheduled' ? event : 'philharmonic']
  )
}

// Electron supplies window visibility. The chat producer can finish with no renderer attached.
let isReadingChat: ((id: string) => boolean) | undefined
export function setChatVisibility(
  check: ((id: string) => boolean) | undefined
) {
  isReadingChat = check
}

export function shouldNotifyChat(
  viewingChat: boolean,
  focused: boolean,
  locked: boolean
) {
  return !viewingChat || !focused || locked
}

// No transport until a relay is configured. A delivery failure must never
// fail the task or cause it to be run twice.
export function pushEvent(event: PushEvent, detail?: PushDetail) {
  const send = delivery
  if (!send) return
  if (event === 'chat' && detail?.kind === 'chat' && isReadingChat?.(detail.id))
    return
  void dispatch(event, send, detail).catch(() =>
    logger.warn('push', 'Could not prepare notifications')
  )
}

async function dispatch(event: PushEvent, send: Delivery, detail?: PushDetail) {
  const { listDevices } = await import('./devices')
  const { readPushPreferences } = await import('./push-preferences')
  if (!allowsPush(readPushPreferences(), event)) return
  for (const device of await listDevices()) {
    if (
      (device.kind === 'ios' || device.kind === 'android') &&
      delivery === send
    )
      void (
        detail ? send(device.id, event, detail) : send(device.id, event)
      ).catch(() => logger.warn('push', 'Notification delivery failed'))
  }
}
