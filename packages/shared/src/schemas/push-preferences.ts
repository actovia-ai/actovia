import { z } from 'zod'

export const pushPreferencesSchema = z.strictObject({
  enabled: z.boolean(),
  scheduled: z.boolean(),
  chat: z.boolean(),
  philharmonic: z.boolean()
})

export type PushPreferences = z.infer<typeof pushPreferencesSchema>
export type PushTestResult = 'accepted' | 'expired' | 'rejected' | 'unavailable'

export const defaultPushPreferences: PushPreferences = {
  enabled: false,
  scheduled: true,
  chat: true,
  philharmonic: true
}
