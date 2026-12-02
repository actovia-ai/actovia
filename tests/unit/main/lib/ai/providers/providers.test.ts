import { AiProviders } from '@actovia/shared/types/ai'
import {
  BedrockRuntimeClient,
  ConverseStreamCommand
} from '@aws-sdk/client-bedrock-runtime'
import { normalizeContext } from '@earendil-works/pi-ai'
import { streamFn } from '@main/lib/ai/kernel/models'
import { providers } from '@main/lib/ai/providers'
import { getApiKeyFromSetting } from '@main/lib/ai/utils/model-util'
import type { Settings } from '@main/lib/db/schema'
import { describe, expect, it, vi } from 'vitest'

const settings = (over: Partial<Settings> = {}): Settings =>
  ({ id: 's', ...over }) as unknown as Settings

describe('providers table', () => {
  it('each registry-backed provider resolves its pi-ai provider + default id + api', () => {
    const cases: [AiProviders, string, string, string][] = [
      [AiProviders.OpenAiGpt, 'openai', 'gpt-5.6', 'openai-responses'],
      [AiProviders.AzureOpenAi, 'azure', 'gpt-5.6', 'azure-openai-responses'],
      [
        AiProviders.AmazonBedrock,
        'amazon-bedrock',
        'us.anthropic.claude-sonnet-4-6',
        'bedrock-converse-stream'
      ],
      [
        AiProviders.AnthropicClaude,
        'anthropic',
        'claude-opus-5',
        'anthropic-messages'
      ],
      [
        AiProviders.GoogleGemini,
        'google',
        'gemini-3.1-pro-preview',
        'google-generative-ai'
      ],
      // pi 0.85's xai provider serves the Responses API only.
      [AiProviders.XaiGrok, 'xai', 'grok-4.6', 'openai-responses']
    ]
    for (const [key, provider, defaultId, api] of cases) {
      const model = providers[key](settings())
      expect(model.provider, key).toBe(provider)
      expect(model.id, key).toBe(defaultId)
      expect(model.api, key).toBe(api)
    }
  })

  it('honours an explicit model id, snapshot, and a custom base URL', () => {
    const model = providers[AiProviders.AnthropicClaude](
      settings({
        providers: { anthropicBaseUrl: 'https://proxy.example.com' },
        providerConfig: {
          model: 'my-model',
          modelSnapshot: {
            contextWindow: 12345,
            maxOutputTokens: 999,
            reasoningLevels: ['off', 'max']
          }
        }
      } as Partial<Settings>)
    )
    expect(model.id).toBe('my-model')
    expect(model.baseUrl).toBe('https://proxy.example.com')
    expect(model.contextWindow).toBe(12345)
    expect(model.cost.input).toBe(0)
  })

  it('falls back to each provider default base URL', () => {
    expect(providers[AiProviders.OpenAiGpt](settings()).baseUrl).toBe(
      'https://api.openai.com/v1'
    )
    expect(providers[AiProviders.XaiGrok](settings()).baseUrl).toBe(
      'https://api.x.ai/v1'
    )
  })

  it('streams a Bedrock model with its saved key and configured region', async () => {
    const config = settings({
      providers: {
        bedrockRegion: 'eu-central-1',
        bedrockApiKey: 'fixture-key'
      },
      providerConfig: {
        provider: AiProviders.AmazonBedrock,
        model: 'eu.anthropic.claude-sonnet-4-6'
      }
    })
    const model = providers[AiProviders.AmazonBedrock](config)
    expect(model.baseUrl).toBe(
      'https://bedrock-runtime.eu-central-1.amazonaws.com'
    )
    const send = vi
      .spyOn(BedrockRuntimeClient.prototype, 'send')
      .mockImplementation(async function (this: BedrockRuntimeClient, command) {
        expect(command).toBeInstanceOf(ConverseStreamCommand)
        expect((command as ConverseStreamCommand).input.modelId).toBe(model.id)
        expect(await this.config.region()).toBe('eu-central-1')
        expect(await this.config.token?.()).toEqual({ token: 'fixture-key' })
        return {
          $metadata: { httpStatusCode: 200 },
          stream: [
            { messageStart: { role: 'assistant' } },
            {
              contentBlockDelta: {
                contentBlockIndex: 0,
                delta: { text: 'Bedrock reply' }
              }
            },
            { contentBlockStop: { contentBlockIndex: 0 } },
            { messageStop: { stopReason: 'end_turn' } }
          ]
        }
      })
    try {
      const stream = await streamFn(
        model,
        normalizeContext({
          messages: [{ role: 'user', content: 'Hello', timestamp: 0 }]
        }),
        {
          apiKey: getApiKeyFromSetting(config),
          env: { AWS_REGION: 'us-west-2' }
        }
      )
      expect(await stream.result()).toMatchObject({
        stopReason: 'stop',
        content: [{ type: 'text', text: 'Bedrock reply' }]
      })
      expect(send).toHaveBeenCalledOnce()
    } finally {
      send.mockRestore()
    }
  })

  it('ollama builds a hand-rolled model from the typed id', () => {
    const model = providers[AiProviders.Ollama](
      settings({
        providerConfig: { model: 'llama3.1:70b' }
      } as Partial<Settings>)
    )
    expect(model.id).toBe('llama3.1:70b')
    expect(model.contextWindow).toBe(128000)
    expect(model.cost.input).toBe(0)
  })
})
