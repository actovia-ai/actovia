import {
  ComputerUseSchema,
  SettingsSchema
} from '@actovia/shared/schemas/settings-schema'
import { settings } from '@main/lib/db/schema'
import { describe, expect, it } from 'vitest'

describe('computer use schema', () => {
  it('ComputerUseSchema.parse({}) applies the three defaults', () => {
    expect(ComputerUseSchema.parse({})).toEqual({
      enabled: false,
      targetAllowlist: [],
      model: 'claude'
    })
  })

  it('drops retired step limits from existing desktop and browser settings', () => {
    const parsed = ComputerUseSchema.parse({
      enabled: true,
      maxSteps: 40,
      browser: { enabled: false, headed: true, maxSteps: 80 }
    })
    expect(parsed).not.toHaveProperty('maxSteps')
    expect(parsed.enabled).toBe(true)
    expect(parsed.browser).toEqual({ enabled: false, headed: true })
  })

  it('SettingsSchema accepts a computerUse block', () => {
    expect(() =>
      SettingsSchema.parse({
        id: 'global',
        computerUse: { enabled: true },
        createdAt: new Date(),
        updatedAt: new Date()
      })
    ).not.toThrow()
  })

  it('settings table has a computerUse column', () => {
    expect(Object.keys(settings)).toContain('computerUse')
  })
})
