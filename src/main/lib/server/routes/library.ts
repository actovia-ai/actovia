import { ErrorCode } from '@actovia/shared/constants/error-codes'
import { NotFoundError } from '@actovia/shared/errors/app-error'
import { Hono, type Handler } from 'hono'

import { getArtifact, listArtifacts } from '../../ai/artifacts'
import {
  getLibraryItemCode,
  listLibraryItems,
  updateArtifactCodeByArtifactId
} from '../../db/queries'
import { Variables } from '../types'
import { successResponse } from '../utils'

const libraryRouter = new Hono<{ Variables: Variables }>()
export const artifactSourceRouter = new Hono<{ Variables: Variables }>()

// Every artifact the chats made, newest first: the Library page.
libraryRouter.get('/', async (c) => {
  return successResponse(c, await listLibraryItems())
})

// One artifact's code from its row, for the Library page's preview.
libraryRouter.get('/:chatId/:artifactId/code', async (c) => {
  const result = await getLibraryItemCode(
    c.req.param('chatId'),
    c.req.param('artifactId')
  )
  if (!result)
    throw new NotFoundError(ErrorCode.RESOURCE_NOT_FOUND, 'Artifact not found')
  return successResponse(c, result)
})

libraryRouter.get('/:chatId', async (c) => {
  const chatId = c.req.param('chatId')
  return successResponse(c, listArtifacts(chatId))
})

const readSavedArtifact: Handler<
  { Variables: Variables },
  '/:chatId/:artifactId'
> = (c) => {
  const chatId = c.req.param('chatId')
  const artifactId = c.req.param('artifactId')
  const result = getArtifact(chatId, artifactId)
  if (!result)
    throw new NotFoundError(ErrorCode.RESOURCE_NOT_FOUND, 'Artifact not found')
  return successResponse(c, result)
}

libraryRouter.get('/:chatId/:artifactId', readSavedArtifact)
artifactSourceRouter.get('/:chatId/:artifactId', async (c, next) => {
  const result = await getLibraryItemCode(
    c.req.param('chatId'),
    c.req.param('artifactId')
  )
  return result ? successResponse(c, result) : readSavedArtifact(c, next)
})

// Re-sync a hand-edited .tsx file on disk back into the DB row the card
// actually renders from. Useful after manually fixing an artifact (e.g.
// converting hardcoded colors to theme tokens) without regenerating it.
libraryRouter.post('/:chatId/:artifactId/resync', async (c) => {
  const chatId = c.req.param('chatId')
  const artifactId = c.req.param('artifactId')
  const onDisk = getArtifact(chatId, artifactId)
  if (!onDisk)
    throw new NotFoundError(
      ErrorCode.RESOURCE_NOT_FOUND,
      'Artifact file not found'
    )
  const updated = await updateArtifactCodeByArtifactId({
    artifactId,
    code: onDisk.code
  })
  if (updated === 0) {
    throw new NotFoundError(
      ErrorCode.RESOURCE_NOT_FOUND,
      'No matching artifact message in DB'
    )
  }
  return successResponse(c, { updated, bytes: onDisk.code.length })
})

export default libraryRouter
