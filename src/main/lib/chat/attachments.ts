import { ErrorCode } from '@actovia/shared/constants/error-codes'
import { ValidationError } from '@actovia/shared/errors/app-error'
import {
  CHAT_FILE_MAX_BYTES,
  CHAT_FILE_TEXT_LIMIT,
  isChatFilePart,
  type ChatFilePart,
  type ChatUserMessage
} from '@actovia/shared/types/chat'
import OpenAI, { toFile } from 'openai'
import type { z } from 'zod'

import type { Settings } from '../db/schema'
import type { uploadedChatFileSchema } from '../server/schemas/chat'
import { validateOpenAIConfig } from '../server/utils/validation'

const PDF_PAGE_LIMIT = 24
type UploadedChatFile = z.infer<typeof uploadedChatFileSchema>

function unreadable(name: string): ValidationError {
  return new ValidationError(
    ErrorCode.VALIDATION_FAILED,
    `Could not read attachment ${JSON.stringify(name)}.`
  )
}

async function extractPdf(data: Uint8Array) {
  const { PDFParse } = await import('pdf-parse')
  const parser = new PDFParse({ data, isEvalSupported: false })
  try {
    const result = await parser.getText({ first: PDF_PAGE_LIMIT })
    const text = result.pages
      .map((page) => page.text.trim())
      .filter(Boolean)
      .join('\n\n')
    return { text, truncated: result.total > PDF_PAGE_LIMIT }
  } finally {
    await parser.destroy()
  }
}

async function readFile(
  file: UploadedChatFile,
  settings: Settings,
  signal: AbortSignal
): Promise<ChatFilePart> {
  const name = file.name.split(/[/\\]/u).at(-1) || file.name
  const prefix = `data:${file.contentType};base64,`
  if (!file.data.startsWith(prefix)) throw unreadable(name)
  const body = Buffer.from(file.data.slice(prefix.length), 'base64')
  if (!body.length || body.length > CHAT_FILE_MAX_BYTES) throw unreadable(name)

  let text: string
  let truncated = false
  if (file.contentType === 'application/pdf') {
    if (body.subarray(0, 5).toString() !== '%PDF-') throw unreadable(name)
    try {
      const parsed = await extractPdf(body)
      text = parsed.text
      truncated = parsed.truncated
    } catch {
      throw unreadable(name)
    }
  } else {
    const client = new OpenAI(validateOpenAIConfig(settings))
    try {
      const result = await client.audio.transcriptions.create(
        {
          file: await toFile(body, name, { type: file.contentType }),
          model: settings.voice?.speechToTextModel ?? 'gpt-4o-mini-transcribe'
        },
        { signal }
      )
      text = result.text.trim()
    } catch {
      throw unreadable(name)
    }
  }

  if (!text && file.contentType === 'application/pdf') {
    throw new ValidationError(
      ErrorCode.VALIDATION_FAILED,
      `No selectable text found in ${JSON.stringify(name)}. Attach images of the pages for visual analysis.`
    )
  }
  return {
    type: 'text',
    file: { name, contentType: file.contentType },
    text: `Attached file ${JSON.stringify(name)}\n${text.slice(0, CHAT_FILE_TEXT_LIMIT) || '[No speech detected.]'}${truncated || text.length > CHAT_FILE_TEXT_LIMIT ? '\n[Attachment text truncated.]' : ''}`
  }
}

export async function resolveChatAttachments(
  content: ChatUserMessage['content'],
  files: UploadedChatFile[],
  settings: Settings,
  signal: AbortSignal
): Promise<ChatUserMessage['content']> {
  if (!files.length) return content
  const prepared = await Promise.all(
    files.map(async (file) => ({
      file,
      part: await readFile(file, settings, signal)
    }))
  )
  const parts =
    typeof content === 'string'
      ? [{ type: 'text' as const, text: content }]
      : content
  const resolved = parts.flatMap((part) => {
    if (!isChatFilePart(part) || part.text) return [part]
    const index = prepared.findIndex(
      ({ file }) =>
        file.name === part.file.name &&
        file.contentType === part.file.contentType
    )
    return index < 0 ? [] : [prepared.splice(index, 1)[0].part]
  })
  return [...resolved, ...prepared.map(({ part }) => part)]
}
