import { resolveChatAttachments } from '@main/lib/chat/attachments'
import { describe, expect, it, vi } from 'vitest'

const { transcribe } = vi.hoisted(() => ({ transcribe: vi.fn() }))
vi.mock('openai', async (importOriginal) => ({
  ...(await importOriginal<typeof import('openai')>()),
  default: class {
    audio = { transcriptions: { create: transcribe } }
  }
}))

function samplePdf(): Buffer {
  const page = 'BT /F1 16 Tf 20 80 Td (Reference total: 42) Tj ET'
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 300 120] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
    `<< /Length ${page.length} >>\nstream\n${page}\nendstream`
  ]
  let pdf = '%PDF-1.4\n'
  const offsets = objects.map((object, index) => {
    const offset = pdf.length
    pdf += `${index + 1} 0 obj\n${object}\nendobj\n`
    return String(offset).padStart(10, '0')
  })
  const xref = pdf.length
  pdf += `xref\n0 6\n0000000000 65535 f \n${offsets.map((offset) => `${offset} 00000 n \n`).join('')}trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`
  return Buffer.from(pdf)
}

const signal = new AbortController().signal

describe('chat attachments', () => {
  it('extracts PDF text for the model and replaces the draft placeholder', async () => {
    const file = { name: 'report.pdf', contentType: 'application/pdf' as const }
    const result = await resolveChatAttachments(
      [
        { type: 'text', text: 'What was the total?' },
        { type: 'text', file, text: '' }
      ],
      [
        {
          ...file,
          data: `data:application/pdf;base64,${samplePdf().toString('base64')}`
        }
      ],
      {} as never,
      signal
    )
    expect(result).toEqual([
      { type: 'text', text: 'What was the total?' },
      {
        type: 'text',
        file,
        text: 'Attached file "report.pdf"\nReference total: 42'
      }
    ])
  })

  it('stores the configured speech-to-text result as model text, without the audio bytes', async () => {
    transcribe.mockResolvedValueOnce({ text: 'Packed the release.' })
    const file = { name: 'note.wav', contentType: 'audio/wav' as const }
    const result = await resolveChatAttachments(
      'Summarize this recording.',
      [{ ...file, data: 'data:audio/wav;base64,UklGRg==' }],
      {
        providers: { openaiApiKey: 'test' },
        voice: { speechToTextModel: 'whisper-1' }
      } as never,
      signal
    )
    expect(transcribe).toHaveBeenCalledWith(
      expect.objectContaining({ model: 'whisper-1' }),
      { signal }
    )
    expect(result).toEqual([
      { type: 'text', text: 'Summarize this recording.' },
      {
        type: 'text',
        file,
        text: 'Attached file "note.wav"\nPacked the release.'
      }
    ])
  })
})
