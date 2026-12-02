import { UseFormReturnType } from '@actovia/shared/schemas/settings-schema'
import { AiProviders } from '@actovia/shared/types/ai'
import { useTranslation } from 'react-i18next'

import { ManualModelField } from './manual-model-field'
import { ProviderFields } from './provider-fields'

export function AzureOpenAi({ form }: { form: UseFormReturnType }) {
  const { t } = useTranslation('settings')

  return (
    <>
      <ProviderFields
        form={form}
        fields={[
          {
            name: 'providers.azureOpenaiApiKey',
            label: t('providers.fields.apiKey.label'),
            description: t('providers.fields.apiKey.description', {
              provider: AiProviders.AzureOpenAi
            }),
            type: 'password'
          },
          {
            name: 'providers.azureOpenAiEndpoint',
            label: t('providers.azure.endpoint.label'),
            description: t('providers.azure.endpoint.description'),
            placeholder:
              'https://{resource}.openai.azure.com/openai/deployments/{model}'
          },
          {
            name: 'providers.azureOpenAiApiVersion',
            label: t('providers.azure.apiVersion.label'),
            description: t('providers.azure.apiVersion.description'),
            placeholder: '2024-12-01-preview'
          }
        ]}
      />
      <ManualModelField
        form={form}
        provider={AiProviders.AzureOpenAi}
        label={t('providers.azure.model.label')}
        description={t('providers.azure.model.description')}
        placeholder="gpt-5.6"
      />
    </>
  )
}
