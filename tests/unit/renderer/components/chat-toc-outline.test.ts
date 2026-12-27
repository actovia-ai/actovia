// @vitest-environment happy-dom
// The rail names each user message by its question: a Health context, a
// quote and an answer's fence are not the question, and never shown raw.
import { TEST_IDS } from '@actovia/shared/constants/test-ids'
import type { ChatMessage } from '@actovia/shared/types/chat'
import {
  composeConfirmAnswer,
  type AnswerLabels
} from '@actovia/shared/utils/interactive-answer'
import { act, createElement, createRef } from 'react'
import { createRoot } from 'react-dom/client'
import { describe, expect, it, vi } from 'vitest'

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key })
}))

const { ChatToc, outlineText } = await import('@/components/chat/chat-toc')

;(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true

const LABELS: AnswerLabels = {
  other: 'Other',
  addition: 'Also',
  note: 'Note',
  approved: 'Approved',
  rejected: 'Rejected'
}

describe('outlineText', () => {
  it('names an answer by its lines as plain text, without the fence or bold markers', () => {
    const answer = composeConfirmAnswer(
      { title: 'Send the report?' },
      'run-1',
      true,
      '',
      LABELS
    )
    const text = outlineText(answer)
    expect(text).toBe('Send the report? Approved')
    expect(text).not.toContain('actovia-answer')
    expect(text).not.toContain('**')
  })

  it("falls back to the block's title when an answer has no lines", () => {
    const fenceOnly =
      '```actovia-answer\n{"block":"ask","ref":"run-1","title":"A few details first"}\n```'
    expect(outlineText(fenceOnly)).toBe('A few details first')
  })

  it('leaves an ordinary message as it is', () => {
    expect(outlineText('How tall is K2?')).toBe('How tall is K2?')
  })
})

describe('ChatToc dot rail', () => {
  it('renders a compact dot rail for 2+ user messages and expands on hover', async () => {
    const el = document.createElement('div')
    document.body.append(el)
    const root = createRoot(el)
    const scrollContainerRef = createRef<HTMLDivElement>()
    const messages: ChatMessage[] = [
      {
        id: 'm1',
        role: 'user',
        parts: [{ type: 'text', text: 'First question' }]
      },
      {
        id: 'm2',
        role: 'user',
        parts: [{ type: 'text', text: 'Second question' }]
      }
    ]

    await act(() => {
      root.render(createElement(ChatToc, { scrollContainerRef, messages }))
    })

    const rail = el.querySelector(
      `[data-testid="${TEST_IDS.chatToc.rail}"]`
    ) as HTMLElement
    expect(rail).not.toBeNull()
    const dots = rail.querySelectorAll('button span.rounded-full')
    expect(dots).toHaveLength(2)
    expect(dots[0].className).toContain('size-1.5')
    expect(
      rail.querySelectorAll(`[data-testid="${TEST_IDS.chatToc.entry}"]`)
    ).toHaveLength(0)

    await act(() => {
      rail.dispatchEvent(
        new MouseEvent('pointerover', { bubbles: true, cancelable: true })
      )
    })
    expect(
      rail.querySelectorAll(`[data-testid="${TEST_IDS.chatToc.entry}"]`)
    ).toHaveLength(2)

    await act(() => {
      root.unmount()
    })
    el.remove()
  })
})
