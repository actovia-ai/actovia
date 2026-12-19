import {
  CHAT_FILE_MAX_BYTES,
  CHAT_FILE_TEXT_LIMIT,
  type Attachment
} from '@actovia/shared/types/chat'

import { prepareImageFile } from './prepare-image'
import { convertFileToBase64 } from './utils'

const AUDIO = {
  mp3: 'audio/mpeg',
  m4a: 'audio/mp4',
  wav: 'audio/wav',
  flac: 'audio/flac',
  ogg: 'audio/ogg',
  oga: 'audio/ogg',
  weba: 'audio/webm'
}
const VIDEO = {
  mp4: 'video/mp4',
  m4v: 'video/mp4',
  mov: 'video/quicktime',
  webm: 'video/webm',
  ogv: 'video/ogg'
}
const TEXT = {
  txt: 'text/plain',
  md: 'text/markdown',
  csv: 'text/csv',
  json: 'application/json'
}
const FILE_TYPES: Record<string, string> = {
  ...AUDIO,
  ...VIDEO,
  ...TEXT,
  pdf: 'application/pdf'
}
export const CHAT_ATTACHMENT_ACCEPT = [
  'image/*',
  ...new Set(Object.values(FILE_TYPES)),
  ...Object.keys(FILE_TYPES).map((ext) => `.${ext}`)
].join(',')

function mediaEvent(
  video: HTMLVideoElement,
  event: 'loadeddata' | 'seeked',
  start: () => void
): Promise<void> {
  return new Promise((resolve, reject) => {
    const finish = (error?: Error) => {
      window.clearTimeout(timer)
      video.removeEventListener(event, ready)
      video.removeEventListener('error', failed)
      if (error) reject(error)
      else resolve()
    }
    const ready = () => finish()
    const failed = () => finish(new Error('Could not decode video'))
    const timer = window.setTimeout(failed, 8_000)
    video.addEventListener(event, ready)
    video.addEventListener('error', failed)
    start()
  })
}

/** Sample the visual track locally. Only JPEG frames leave the renderer. */
async function videoContext(file: File) {
  const video = document.createElement('video')
  const src = URL.createObjectURL(file)
  video.muted = true
  video.preload = 'auto'
  try {
    await mediaEvent(video, 'loadeddata', () => {
      video.src = src
    })
    if (
      !Number.isFinite(video.duration) ||
      video.duration <= 0 ||
      !video.videoWidth
    )
      throw new Error('Unknown video duration')
    const scale = Math.min(
      1,
      768 / Math.max(video.videoWidth, video.videoHeight)
    )
    const canvas = document.createElement('canvas')
    canvas.width = Math.max(1, Math.round(video.videoWidth * scale))
    canvas.height = Math.max(1, Math.round(video.videoHeight * scale))
    const context = canvas.getContext('2d')
    if (!context) throw new Error('Could not sample video')

    const frameCount = Math.min(6, Math.max(1, Math.ceil(video.duration / 2)))
    const timestamps: string[] = []
    const frames = []
    for (let i = 0; i < frameCount; i++) {
      const time = (video.duration * (i + 0.5)) / frameCount
      if (Math.abs(video.currentTime - time) > 0.001) {
        await mediaEvent(video, 'seeked', () => {
          video.currentTime = time
        })
      }
      context.drawImage(video, 0, 0, canvas.width, canvas.height)
      frames.push(canvas.toDataURL('image/jpeg', 0.8))
      timestamps.push(`${time.toFixed(2)}s`)
    }
    return {
      extractedText: `Visual keyframes sampled at ${timestamps.join(', ')} from a ${video.duration.toFixed(2)}s video. The audio track was not analyzed.`,
      videoFrames: frames
    }
  } finally {
    video.removeAttribute('src')
    video.load()
    URL.revokeObjectURL(src)
  }
}

export function chatAttachmentMime(file: File): string {
  const extension = file.name.split('.').at(-1)?.toLowerCase() ?? ''
  if (extension === 'webm' && file.type === 'audio/webm') return file.type
  return FILE_TYPES[extension] ?? file.type
}

export async function prepareChatAttachment(
  original: File
): Promise<Attachment> {
  const contentType = chatAttachmentMime(original)
  if (
    original.size === 0 ||
    (!contentType.startsWith('image/') && original.size > CHAT_FILE_MAX_BYTES)
  )
    throw new Error('Invalid attachment size')
  const file =
    original.type === contentType
      ? original
      : new File([original], original.name, { type: contentType })
  if (contentType.startsWith('image/')) {
    const image = await prepareImageFile(file)
    return {
      name: image.name,
      contentType: image.type,
      url: await convertFileToBase64(image)
    }
  }
  const attachment = { name: file.name, contentType, url: '' }
  if (contentType.startsWith('video/'))
    return { ...attachment, ...(await videoContext(file)) }
  if (contentType.startsWith('text/') || contentType === 'application/json') {
    const sample = await file.slice(0, CHAT_FILE_TEXT_LIMIT * 4).text()
    if (!sample.trim() || sample.includes('\0'))
      throw new Error('Unreadable text attachment')
    const clipped =
      sample.length > CHAT_FILE_TEXT_LIMIT ||
      file.size > CHAT_FILE_TEXT_LIMIT * 4
    return {
      ...attachment,
      extractedText:
        sample.slice(0, CHAT_FILE_TEXT_LIMIT) +
        (clipped ? '\n[File text truncated.]' : '')
    }
  }
  if (
    contentType === 'application/pdf' ||
    Object.values(AUDIO).includes(contentType)
  ) {
    return { ...attachment, url: await convertFileToBase64(file) }
  }
  throw new Error('Unsupported attachment type')
}
