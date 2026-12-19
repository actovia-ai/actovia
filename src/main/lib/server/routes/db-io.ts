import { ErrorCode } from '@actovia/shared/constants/error-codes'
import {
  DatabaseError,
  ValidationError
} from '@actovia/shared/errors/app-error'
import { Hono } from 'hono'
import JSZip from 'jszip'

import { forgetAllQuotas } from '../../agents/quota'
import { createAutoBackup } from '../../backup'
import { IMPORTABLE_TABLES, type CsvImport } from '../../db/csv-import'
import {
  exportData,
  importData,
  replaceImportedData,
  resetAllData
} from '../../db/queries'
import { removeAllMedia } from '../../media/store'
import { forgetAllMovedSecrets } from '../../secrets/moved'
import { importDataSchema } from '../schemas/db-io'
import { Variables } from '../types'
import {
  handleDatabaseOperation,
  successResponse,
  validateSchema
} from '../utils'
import { bufferToArrayBuffer } from '../utils/helpers'

const dbIo = new Hono<{ Variables: Variables }>()

const tableNames = [
  'chat',
  'message',
  'vote',
  'settings',
  'memory',
  'memory_reference',
  'deep_research',
  'deep_research_message'
]

/**
 * What an import may write: the tables an export writes, bar `settings`. A
 * zip from another machine carries that machine's ciphertext (safeStorage is
 * bound to it), and a crafted one could carry anything — neither may land in
 * `settings`, `mcp_server` or `paired_device` as if it were this machine's.
 */
const importableTables = new Set<string>(IMPORTABLE_TABLES)

async function createZipFromBlobs(
  files: { filename: string; arraybuffer: ArrayBuffer }[]
) {
  const zip = new JSZip()

  files.forEach(({ filename, arraybuffer }) => {
    zip.file(filename, arraybuffer)
  })

  try {
    return await zip.generateAsync({ type: 'nodebuffer' })
  } catch (error) {
    throw new DatabaseError(
      ErrorCode.DB_QUERY_FAILED,
      error instanceof Error ? error.message : 'Failed to create zip file'
    )
  }
}

dbIo.post('/import', async (c) => {
  const body = await c.req.parseBody()
  const { tableName, file } = validateSchema<{ tableName: string; file: File }>(
    importDataSchema,
    {
      tableName: body['tableName'],
      file: body['file']
    },
    'Invalid request body'
  )

  if (!importableTables.has(tableName)) {
    throw new ValidationError(
      ErrorCode.VALIDATION_FAILED,
      'This table cannot be imported'
    )
  }

  await handleDatabaseOperation(
    () => importData(tableName, file),
    'Failed to import data'
  )

  return successResponse(c, { success: true })
})

dbIo.post('/export', async () => {
  const blobs = await Promise.all(
    tableNames.map(async (tableName) => {
      const blob = await handleDatabaseOperation(
        () => exportData(tableName),
        `Failed to export ${tableName}`
      )
      return {
        arraybuffer: await (blob ?? new Blob([])).arrayBuffer(),
        filename: `${tableName}.csv`
      }
    })
  )

  const zipBlob = await createZipFromBlobs(blobs)

  return new Response(bufferToArrayBuffer(zipBlob), {
    headers: {
      'Content-Type': 'application/zip'
    }
  })
})

// Full import: receives a ZIP, clears data, imports all CSVs
dbIo.post('/import-all', async (c) => {
  const body = await c.req.parseBody()
  const file = body['file']
  if (!(file instanceof File)) {
    throw new DatabaseError(ErrorCode.DB_QUERY_FAILED, 'No file uploaded')
  }

  const zip = await JSZip.loadAsync(await file.arrayBuffer())
  const files: CsvImport[] = []
  // Read and validate the archive before backing up or changing any data.
  for (const [fileName, zipEntry] of Object.entries(zip.files)) {
    if (!fileName.endsWith('.csv') || zipEntry.dir) continue
    const tableName = fileName.replace('.csv', '')
    // Settings, or a table an export never writes.
    if (!importableTables.has(tableName)) continue
    files.push({
      tableName,
      blob: new Blob([await zipEntry.async('arraybuffer')])
    })
  }
  if (!files.some((entry) => entry.tableName === 'chat')) {
    throw new ValidationError(
      ErrorCode.VALIDATION_FAILED,
      'The archive does not contain chat.csv'
    )
  }
  await createAutoBackup()
  await handleDatabaseOperation(
    () => replaceImportedData(files),
    'Failed to import data'
  )

  return successResponse(c, { success: true })
})

// Reset: delete all data except settings
dbIo.delete('/reset', async (c) => {
  await createAutoBackup()
  await handleDatabaseOperation(() => resetAllData(), 'Failed to reset data')
  // A reset starts over: no "re-enter this key" prompt outlives it.
  forgetAllMovedSecrets()
  // The chats that referenced it are gone. (Not on /import-all: that restores
  // chats, possibly this machine's own, whose images are still on disk.)
  await removeAllMedia()
  // What the CLIs said of the quota is this machine's, and starts over too.
  await forgetAllQuotas()
  return successResponse(c, { success: true })
})

export default dbIo
