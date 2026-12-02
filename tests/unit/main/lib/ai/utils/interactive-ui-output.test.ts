import type { ChatMessage } from '@actovia/shared/types/chat'
import { countInteractiveUIOutput } from '@main/lib/ai/utils/interactive-ui-output'
import { describe, expect, it } from 'vitest'

const fence = '```actovia-ui'
const steelChart =
  '<UI version="2"><BarChart label="Tensile strength" suffix=" MPa"><Point label="A" value="420" /><Point label="B" value="610" /><Point label="C" value="530" /></BarChart></UI>'
const complete = [fence, steelChart, '```'].join('\n')

function assistant(text: string): ChatMessage {
  return { role: 'assistant', content: [{ type: 'text', text }] } as ChatMessage
}

describe('Interactive UI response diagnostics', () => {
  it('distinguishes ordinary text, a compiled chart, and truncated markup', () => {
    expect(
      countInteractiveUIOutput([assistant('B exceeds C by 80 MPa.')])
    ).toEqual({ valid: 0, invalid: 0 })
    expect(
      countInteractiveUIOutput([
        assistant(['B exceeds C by 80 MPa.', '', complete].join('\n')),
        assistant([fence, steelChart].join('\n'))
      ])
    ).toEqual({ valid: 1, invalid: 1 })
  })

  it('ignores protocol examples inside a wider code fence and any tool result', () => {
    const tool = {
      role: 'toolResult',
      content: [{ type: 'text', text: complete }]
    } as ChatMessage
    const quoted = ['````markdown', complete, '````'].join('\n')
    expect(countInteractiveUIOutput([assistant(quoted), tool])).toEqual({
      valid: 0,
      invalid: 0
    })
  })
})
