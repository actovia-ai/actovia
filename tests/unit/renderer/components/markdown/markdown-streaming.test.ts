import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key })
}))

import { Markdown } from '@/components/markdown/markdown'

describe('Markdown streaming styles', () => {
  it('marks streaming content and removes the marker when settled', () => {
    const streaming = renderToStaticMarkup(
      createElement(Markdown, {
        src: 'A growing paragraph.',
        interactiveUI: 'streaming'
      })
    )
    const settled = renderToStaticMarkup(
      createElement(Markdown, {
        src: 'A finished paragraph.',
        interactiveUI: 'settled'
      })
    )

    expect(streaming).toContain('data-streaming=""')
    expect(settled).not.toContain('data-streaming')
  })
})
