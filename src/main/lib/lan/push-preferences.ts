import { readFileSync, renameSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

import {
  defaultPushPreferences,
  pushPreferencesSchema,
  type PushPreferences
} from '@actovia/shared/schemas/push-preferences'
import { z } from 'zod'

import { getActoviaHome } from '../paths'

const legacy = z.record(z.string(), pushPreferencesSchema)
const path = () => join(getActoviaHome(), 'push-preferences.json')

export function readPushPreferences(): PushPreferences {
  try {
    const data: unknown = JSON.parse(readFileSync(path(), 'utf8'))
    const current = pushPreferencesSchema.safeParse(data)
    if (current.success) return current.data
    // Never broaden an explicit opt-out when merging legacy phone settings.
    const rows = Object.values(legacy.parse(data))
    if (rows.length > 0)
      return {
        enabled: rows.every((p) => p.enabled),
        scheduled: rows.every((p) => p.scheduled),
        chat: rows.every((p) => p.chat),
        philharmonic: rows.every((p) => p.philharmonic)
      }
  } catch {
    // Missing or malformed consent defaults to off.
  }
  return { ...defaultPushPreferences }
}

export function setPushPreferences(prefs: PushPreferences) {
  const tmp = path() + '.tmp'
  writeFileSync(tmp, JSON.stringify(pushPreferencesSchema.parse(prefs)), {
    mode: 0o600
  })
  renameSync(tmp, path())
}
