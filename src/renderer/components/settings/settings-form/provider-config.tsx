import { faviconUrl } from '@actovia/shared/constants/external-urls'
import { UseFormReturnType } from '@actovia/shared/schemas/settings-schema'
import { AiProviders } from '@actovia/shared/types/ai'
import { PlugIcon } from '@hugeicons/core-free-icons'
import { HugeiconsIcon } from '@hugeicons/react'
import { type ReactNode, useState } from 'react'
import { Controller } from 'react-hook-form'
import { useTranslation } from 'react-i18next'

import { SettingsRow, SettingsSection } from '../settings-row'
import { SettingsSelect } from '../settings-select'

function ProviderFavicon({ site }: { site: string }) {
  const [failed, setFailed] = useState(false)
  return (
    <span
      aria-hidden="true"
      className="grid size-5 shrink-0 place-items-center overflow-hidden rounded-sm"
    >
      {failed ? (
        <HugeiconsIcon icon={PlugIcon} className="size-full" />
      ) : (
        <img
          src={faviconUrl(`https://${site}`, 256)}
          alt=""
          referrerPolicy="no-referrer"
          loading="lazy"
          className="size-full object-contain"
          onError={() => setFailed(true)}
        />
      )}
    </span>
  )
}

/**
 * One name per provider, the same in the Provider select and on the key
 * tabs below it — they used to ask the same question in two vocabularies.
 */
export const PROVIDER_LABELS: Record<
  AiProviders,
  { label: string; value: string; icon: ReactNode }
> = {
  [AiProviders.OpenAiGpt]: {
    label: 'OpenAI',
    value: 'openai',
    icon: <ProviderFavicon site="openai.com" />
  },
  [AiProviders.AzureOpenAi]: {
    label: 'Azure',
    value: 'azure',
    icon: <ProviderFavicon site="azure.microsoft.com" />
  },
  [AiProviders.AmazonBedrock]: {
    label: 'Bedrock',
    value: 'bedrock',
    icon: <ProviderFavicon site="aws.amazon.com" />
  },
  [AiProviders.AnthropicClaude]: {
    label: 'Claude',
    value: 'claude',
    icon: <ProviderFavicon site="claude.ai" />
  },
  [AiProviders.GoogleGemini]: {
    label: 'Gemini',
    value: 'gemini',
    icon: <ProviderFavicon site="gemini.google.com" />
  },
  [AiProviders.XaiGrok]: {
    label: 'Grok',
    value: 'grok',
    icon: <ProviderFavicon site="x.ai" />
  },
  [AiProviders.Ollama]: {
    label: 'Ollama',
    value: 'ollama',
    icon: <ProviderFavicon site="ollama.com" />
  }
}

const providerOptions = Object.values(AiProviders).map((val) => ({
  value: val,
  label: PROVIDER_LABELS[val].label,
  icon: PROVIDER_LABELS[val].icon
}))

export function ProviderConfig({ form }: { form: UseFormReturnType }) {
  const { t } = useTranslation('settings')

  return (
    <SettingsSection>
      <Controller
        control={form.control}
        name="providerConfig.provider"
        render={({ field, fieldState }) => (
          <SettingsRow
            label={t('providers.config.label')}
            description={t('providers.config.description')}
            error={fieldState.error}
          >
            <SettingsSelect
              value={field.value ?? ''}
              onValueChange={(value) => {
                field.onChange(value)
                form.setValue('providerConfig.model', '')
                form.setValue('providerConfig.modelSnapshot', null)
              }}
              options={providerOptions}
              placeholder={t('providers.config.placeholder')}
            />
          </SettingsRow>
        )}
      />
    </SettingsSection>
  )
}
