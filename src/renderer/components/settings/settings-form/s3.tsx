import { UseFormReturnType } from '@actovia/shared/schemas/settings-schema'
import { Controller } from 'react-hook-form'
import { useTranslation } from 'react-i18next'

import { Input } from '@/components/ui/input'
import { Switch } from '@/components/ui/switch'

import { SecretInput } from '../secret-fields'
import { SettingsIntro } from '../settings-kit'
import { SettingsRow, SettingsSection } from '../settings-row'

export function S3({ form }: { form: UseFormReturnType }) {
  const { t } = useTranslation('settings')

  return (
    <>
      <SettingsIntro>{t('tools.s3.intro')}</SettingsIntro>
      <SettingsSection>
        <Controller
          control={form.control}
          name="s3.endpoint"
          render={({ field, fieldState }) => (
            <SettingsRow
              label={t('tools.s3.endpoint.label')}
              description={t('tools.s3.endpoint.description')}
              controlId="s3-endpoint-input"
              error={fieldState.error}
              layout="inline-input"
            >
              <Input
                {...field}
                type="url"
                id="s3-endpoint-input"
                placeholder="https://..."
                value={field.value ?? ''}
              />
            </SettingsRow>
          )}
        />
        <Controller
          control={form.control}
          name="s3.forcePathStyle"
          render={({ field }) => (
            <SettingsRow
              label={t('tools.s3.forcePathStyle.label')}
              description={t('tools.s3.forcePathStyle.description')}
            >
              <Switch
                checked={field.value ?? false}
                onCheckedChange={field.onChange}
              />
            </SettingsRow>
          )}
        />
        <Controller
          control={form.control}
          name="s3.region"
          render={({ field, fieldState }) => (
            <SettingsRow
              label={t('tools.s3.region.label')}
              description={t('tools.s3.region.description')}
              controlId="s3-region-input"
              error={fieldState.error}
              layout="inline-input"
            >
              <Input
                type="text"
                id="s3-region-input"
                placeholder="ap-northeast-1"
                {...field}
                value={field.value ?? ''}
              />
            </SettingsRow>
          )}
        />
        <Controller
          control={form.control}
          name="s3.bucket"
          render={({ field, fieldState }) => (
            <SettingsRow
              label={t('tools.s3.bucket.label')}
              description={t('tools.s3.bucket.description')}
              controlId="s3-bucket-input"
              error={fieldState.error}
              layout="inline-input"
            >
              <Input
                type="text"
                id="s3-bucket-input"
                placeholder={t('tools.s3.bucket.placeholder')}
                {...field}
                value={field.value ?? ''}
              />
            </SettingsRow>
          )}
        />
        <Controller
          control={form.control}
          name="s3.accessKeyId"
          render={({ field, fieldState }) => (
            <SettingsRow
              label={t('tools.s3.accessKeyId.label')}
              description={t('tools.s3.accessKeyId.description')}
              controlId="s3-accessKeyId-input"
              error={fieldState.error}
              layout="inline-input"
            >
              <SecretInput
                id="s3-accessKeyId-input"
                {...field}
                value={field.value}
              />
            </SettingsRow>
          )}
        />
        <Controller
          control={form.control}
          name="s3.secretAccessKey"
          render={({ field, fieldState }) => (
            <SettingsRow
              label={t('tools.s3.secretAccessKey.label')}
              description={t('tools.s3.secretAccessKey.description')}
              controlId="s3-secretAccessKey-input"
              error={fieldState.error}
              layout="inline-input"
            >
              <SecretInput
                id="s3-secretAccessKey-input"
                {...field}
                value={field.value}
              />
            </SettingsRow>
          )}
        />
      </SettingsSection>
    </>
  )
}
