import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key })
}))

import { Markdown } from '@/components/markdown/markdown'

describe('Markdown streaming styles', () => {
  it.each(['streaming', 'settled'] as const)(
    'preserves spaces after half-width punctuation when %s',
    (interactiveUI) => {
      const html = renderToStaticMarkup(
        createElement(Markdown, {
          src: '示例: **模型**, 版本 1.2. Review at 09:30, then run `a,b`.',
          interactiveUI
        })
      )
      expect(html).toContain(
        '示例: <strong>模型</strong>, 版本 1.2. Review at 09:30, then run '
      )
      expect(html).toContain('a,b</code>')
    }
  )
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
