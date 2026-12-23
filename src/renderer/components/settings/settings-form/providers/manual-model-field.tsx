import type { UseFormReturnType } from '@actovia/shared/schemas/settings-schema'
import type { AiProviders } from '@actovia/shared/types/ai'
import { Controller } from 'react-hook-form'

import { Input } from '@/components/ui/input'

import { SettingsRow, SettingsSection } from '../../settings-row'

export function ManualModelField({
  form,
  provider,
  label,
  description,
  placeholder
}: {
  form: UseFormReturnType
  provider: AiProviders
  label: string
  description: string
  placeholder: string
}) {
  const active = form.watch('providerConfig.provider') === provider
  return (
    <SettingsSection>
      <Controller
        control={form.control}
        name="providerConfig.model"
        render={({ field, fieldState }) => (
          <SettingsRow
            label={label}
            description={description}
            error={fieldState.error}
            layout="inline-input"
          >
            <Input
              type="text"
              placeholder={placeholder}
              {...field}
              value={active ? (field.value ?? '') : ''}
              onChange={(event) => {
                form.setValue('providerConfig.provider', provider, {
                  shouldDirty: true
                })
                form.setValue('providerConfig.modelSnapshot', null, {
                  shouldDirty: true
                })
                field.onChange(event)
              }}
            />
          </SettingsRow>
        )}
      />
    </SettingsSection>
  )
}
