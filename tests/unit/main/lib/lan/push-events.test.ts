import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { defaultPushPreferences } from '@actovia/shared/schemas/push-preferences'
import { deviceRevoked } from '@main/lib/lan/device-events'
import {
  allowsPush,
  shouldNotifyChat,
  pushEvent,
  setChatVisibility,
  setPushDelivery
} from '@main/lib/lan/push-events'
import {
  readPushPreferences,
  setPushPreferences
} from '@main/lib/lan/push-preferences'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

let home: string
vi.mock('@main/lib/paths', () => ({ getActoviaHome: () => home }))
vi.mock('@main/lib/logger', () => ({ logger: { warn: vi.fn() } }))
vi.mock('@main/lib/lan/devices', () => ({
  listDevices: () =>
    Promise.resolve([
      { id: 'a', kind: 'ios' },
      { id: 'b', kind: 'web' },
      { id: 'd', kind: 'android' },
      { id: 'c', kind: 'ios' }
    ])
}))
const enabled = { ...defaultPushPreferences, enabled: true }
beforeEach(() => {
  home = mkdtempSync(join(tmpdir(), 'actovia-push-'))
})
afterEach(() => {
  setChatVisibility(undefined)
  setPushDelivery(undefined)
  rmSync(home, { recursive: true, force: true })
})
describe('phone notifications', () => {
  it('only suppresses an ordinary reply when the chat is visible and unlocked', () => {
    expect(shouldNotifyChat(true, true, false)).toBe(false)
    expect(shouldNotifyChat(false, true, false)).toBe(true)
    expect(shouldNotifyChat(true, false, false)).toBe(true)
    expect(shouldNotifyChat(true, true, true)).toBe(true)
  })
  it('suppresses only the chat currently being read on the computer', async () => {
    const send = vi.fn().mockResolvedValue(undefined)
    setPushDelivery(send)
    setPushPreferences(enabled)
    setChatVisibility((id) => id === 'open')
    pushEvent('chat', { kind: 'chat', id: 'open' })
    pushEvent('chat', { kind: 'chat', id: 'other' })
    await vi.waitFor(() =>
      expect(send).toHaveBeenCalledWith('a', 'chat', {
        kind: 'chat',
        id: 'other'
      })
    )
    expect(send.mock.calls).toHaveLength(3)
    expect(send.mock.calls.every((call) => call[2].id === 'other')).toBe(true)
  })
  it('requires opt-in and checks the category', () => {
    expect(allowsPush(defaultPushPreferences, 'scheduled')).toBe(false)
    expect(allowsPush({ ...enabled, chat: false }, 'chat')).toBe(false)
    expect(
      allowsPush({ ...enabled, philharmonic: false }, 'group-question')
    ).toBe(false)
    expect(allowsPush({ ...enabled, scheduled: false }, 'group-complete')).toBe(
      true
    )
  })
  it('applies global consent to mobile devices and skips browsers', async () => {
    const send = vi.fn().mockResolvedValue(undefined)
    setPushDelivery(send)
    setPushPreferences(enabled)
    pushEvent('scheduled')
    await vi.waitFor(() =>
      expect(send.mock.calls).toEqual([
        ['a', 'scheduled'],
        ['d', 'scheduled'],
        ['c', 'scheduled']
      ])
    )
  })
  it('merges legacy settings conservatively and fails closed on corrupt data', () => {
    const file = join(home, 'push-preferences.json')
    writeFileSync(file, JSON.stringify({ a: enabled }))
    expect(readPushPreferences()).toEqual(enabled)
    writeFileSync(
      file,
      JSON.stringify({
        a: enabled,
        c: { ...enabled, chat: false, enabled: false }
      })
    )
    expect(readPushPreferences()).toEqual({
      ...enabled,
      chat: false,
      enabled: false
    })
    setPushPreferences(enabled)
    deviceRevoked('a')
    expect(readPushPreferences()).toEqual(enabled)
    writeFileSync(file, '{"a":{"enabled":true}}')
    expect(readPushPreferences()).toEqual(defaultPushPreferences)
  })
})
