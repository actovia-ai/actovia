import { ErrorCode } from '@actovia/shared/constants/error-codes'
import { ValidationError } from '@actovia/shared/errors/app-error'
import {
  BedrockRegionSchema,
  BrowserUseSchema,
  InteractiveUIIntensitySchema,
  PhilharmonicSettingsSchema,
  S3Schema
} from '@actovia/shared/schemas/settings-schema'
import { AiProviders } from '@actovia/shared/types/ai'
import { Hono } from 'hono'

import { assertProjectsDirAllowed } from '../../agents/projects-dir'
import { listModelsByProvider } from '../../ai/providers/list-models'
import {
  ModelListError,
  modelListErrorMessage
} from '../../ai/providers/list-models/error'
import { getAllMcpServers } from '../../db/mcp-queries'
import { getSettings, updateSettings } from '../../db/queries'
import { Settings as DBSettings } from '../../db/schema'
import { logger } from '../../logger'
import { stackFramesOf } from '../../logger/record'
import { isPresenceToken, PRESENCE_HEADER } from '../../presence'
import { looksLikeMask, maskSettings, normalizeBaseUrl } from '../../secrets'
import { pendingMovedSecrets } from '../../secrets/moved'
import { PROVIDER_BASE_URL, PROVIDER_KEY_FIELD } from '../../secrets/registry'
import { getSecretsStatus } from '../../secrets/status'
import {
  listModelsRequestSchema,
  updateSettingsSchema
} from '../schemas/settings'
import { listenerOf, Variables } from '../types'
import {
  handleDatabaseOperation,
  successResponse,
  validateSchema
} from '../utils'

const settingsRouter = new Hono<{ Variables: Variables }>()

// Secrets leave the main process as masks only (spec 2026-09-25 §2.2); the
// in-process `c.get('settings')` stays plaintext for everything else.
settingsRouter.get('/', (c) => {
  return successResponse(c, maskSettings(c.get('settings')))
})

// Whether secrets are encrypted at rest, and which stored ones did not decrypt
// (they read as unset until entered again) — for the Settings notice. The
// settings row was decrypted for this request already; the MCP rows are read
// so their failures are current too.
settingsRouter.get('/secrets-status', async (c) => {
  const rows = await getAllMcpServers()
  // Plus what a destination move cleared (`secrets/moved.ts`), until re-entered.
  const moved = pendingMovedSecrets(await getSettings(), rows)
  return successResponse(c, getSecretsStatus(moved))
})

settingsRouter.post('/', async (c) => {
  const payload = validateSchema(
    updateSettingsSchema,
    await c.req.json(),
    'Invalid setting configuration'
  )

  if (payload.providers?.bedrockRegion !== undefined) {
    payload.providers.bedrockRegion = validateSchema(
      BedrockRegionSchema,
      payload.providers.bedrockRegion,
      'Invalid Amazon Bedrock region'
    )
  }

  if (payload.s3 !== undefined) {
    payload.s3 = validateSchema(
      S3Schema.nullable(),
      payload.s3,
      'Invalid object storage configuration'
    )
  }

  if (payload.interactiveUIIntensity !== undefined) {
    payload.interactiveUIIntensity = validateSchema(
      InteractiveUIIntensitySchema.nullable(),
      payload.interactiveUIIntensity,
      'Invalid Interactive UI preference'
    )
  }

  // `agents.cliPaths` names a binary Actovia executes and `agents.projectsDir`
  // where it works: only the Actovia window may change them, never a paired
  // phone or a process on loopback without the presence token.
  const fromWindow =
    listenerOf(c) === 'loopback' &&
    isPresenceToken(c.req.header(PRESENCE_HEADER))
  if (fromWindow) {
    const dir = payload.agents?.projectsDir
    if (dir) await assertProjectsDirAllowed(dir)
  } else if (payload.agents !== undefined) {
    const stored = (await getSettings()).agents
    payload.agents =
      payload.agents && typeof payload.agents === 'object'
        ? {
            ...payload.agents,
            cliPaths: stored?.cliPaths as never,
            projectsDir: stored?.projectsDir
          }
        : (stored as never)
  }

  // Whether each CLI's default employee was added is the server's to
  // record (default-employees.ts): a whole-section save never changes it.
  if (payload.agents && typeof payload.agents === 'object') {
    const stored = (await getSettings()).agents
    payload.agents = {
      ...payload.agents,
      philharmonic: validateSchema(
        PhilharmonicSettingsSchema.nullish(),
        payload.agents.philharmonic === undefined
          ? stored?.philharmonic
          : payload.agents.philharmonic,
        'Invalid Philharmonic settings'
      ),
      defaultEmployeesCreated: stored?.defaultEmployeesCreated
    } as never
  }

  // Older clients do not know these nested controls; unrelated saves retain them.
  if (payload.computerUse && typeof payload.computerUse === 'object') {
    const stored = (await getSettings()).computerUse
    const { maxSteps: _legacyMaxSteps, ...computerUse } =
      payload.computerUse as typeof payload.computerUse & { maxSteps?: unknown }
    payload.computerUse = {
      ...computerUse,
      browser: validateSchema(
        BrowserUseSchema.nullish(),
        computerUse.browser === undefined
          ? stored?.browser
          : computerUse.browser,
        'Invalid browser settings'
      )
    }
  }

  // A posted mask means "unchanged" — `updateSettings` swaps it back for the
  // stored key. The answer is the driver's write result (no row data in it).
  const updatedSettings = await handleDatabaseOperation(
    () => updateSettings(payload as unknown as DBSettings),
    'Failed to update settings'
  )

  return successResponse(c, updatedSettings)
})

settingsRouter.post('/models', async (c) => {
  const {
    provider,
    apiKey: postedKey,
    baseUrl,
    apiVersion
  } = validateSchema(
    listModelsRequestSchema,
    await c.req.json(),
    'Invalid model-list request'
  )

  const listFn = listModelsByProvider[provider]
  if (!listFn || provider === AiProviders.AmazonBedrock) {
    throw new ValidationError(
      ErrorCode.VALIDATION_FAILED,
      'Live model listing is not available for this provider'
    )
  }

  // The Settings page posts what its key field holds — the mask it was given,
  // unless the user typed a new key. A mask stands for the stored key, but only
  // toward the stored destination: otherwise any caller could post a mask with
  // its own base URL and have the real key sent there.
  let apiKey = postedKey
  let effectiveBaseUrl = baseUrl
  if (looksLikeMask(postedKey) && provider !== AiProviders.Ollama) {
    const stored = c.get('settings').providers as
      | Record<string, string | null | undefined>
      | null
      | undefined
    const { field, fallback } = PROVIDER_BASE_URL[provider]
    const storedBaseUrl = stored?.[field] || null
    const requested = normalizeBaseUrl(baseUrl)
    if (
      requested !== null &&
      requested !== normalizeBaseUrl(storedBaseUrl ?? fallback)
    ) {
      throw new ValidationError(
        ErrorCode.SECRET_REENTRY_REQUIRED,
        'The base URL differs from the saved one: re-enter the API key to use it with a new base URL',
        // The model picker shows this inline, asking for the key.
        { field: 'apiKey' }
      )
    }
    apiKey = stored?.[PROVIDER_KEY_FIELD[provider]] ?? null
    effectiveBaseUrl = storedBaseUrl
  }

  if (provider !== AiProviders.Ollama && !apiKey) {
    throw new ValidationError(
      ErrorCode.VALIDATION_FAILED,
      'API key is required'
    )
  }

  try {
    const models = await listFn({
      apiKey: apiKey ?? '',
      baseUrl: effectiveBaseUrl,
      apiVersion
    })
    return successResponse(c, { models })
  } catch (error) {
    logger.error('settings', 'Model list refresh failed', {
      provider,
      ...(error instanceof ModelListError
        ? {
            status: error.status,
            requestId: error.requestId,
            providerCode: error.providerCode
          }
        : {}),
      'exception.type': error instanceof Error ? error.name : 'UnknownError',
      'exception.stacktrace': stackFramesOf(error)
    })
    throw new ValidationError(
      ErrorCode.VALIDATION_FAILED,
      modelListErrorMessage(error)
    )
  }
})

export default settingsRouter
