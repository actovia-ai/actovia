import type { UseFormReturnType } from '@actovia/shared/schemas/settings-schema'
import { AiProviders } from '@actovia/shared/types/ai'
import { useTranslation } from 'react-i18next'

import { ManualModelField } from './manual-model-field'
import { ProviderFields } from './provider-fields'

export function AmazonBedrock({ form }: { form: UseFormReturnType }) {
  const { t } = useTranslation('settings')
  return (
    <>
      <ProviderFields
        form={form}
        fields={[
          {
            name: 'providers.bedrockApiKey',
            label: t('providers.fields.apiKey.label'),
            description: t('providers.fields.apiKey.description', {
              provider: AiProviders.AmazonBedrock
            }),
            type: 'password'
          },
          {
            name: 'providers.bedrockRegion',
            label: t('providers.bedrock.region.label', {
              defaultValue: 'AWS Region'
            }),
            description: t('providers.bedrock.region.description', {
              defaultValue:
                'Use the region where your API key and model can be used.'
            }),
            placeholder: 'us-east-1'
          }
        ]}
      />
      <ManualModelField
        form={form}
        provider={AiProviders.AmazonBedrock}
        label={t('providers.bedrock.model.label', {
          defaultValue: 'Model ID or inference profile'
        })}
        description={t('providers.bedrock.model.description', {
          defaultValue:
            'Copy the model ID, inference profile ID, or ARN from the Amazon Bedrock console.'
        })}
        placeholder="us.anthropic.claude-sonnet-4-6"
      />
    </>
  )
}
