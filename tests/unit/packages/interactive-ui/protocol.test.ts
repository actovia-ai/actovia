import {
  compileInteractiveUI,
  INTERACTIVE_UI_FENCE,
  readInteractiveUIFence
} from '@actovia-ai/interactive-ui'
import { INTERACTIVE_UI_PROMPT } from '@actovia-ai/interactive-ui/prompt'
import { describe, expect, it } from 'vitest'

const header = '{"version":1}'
const row =
  '{"id":"stay","type":"row","title":"Ueno","body":"Near the station"}'
const open = `\`\`\`${INTERACTIVE_UI_FENCE}\n`

describe('Interactive UI protocol', () => {
  it('commits complete lines and retains the visible prefix on an interrupted record', () => {
    expect(compileInteractiveUI(`${header}\n${row}`, false)).toBeNull()
    expect(compileInteractiveUI(`${header}\n${row}\n{"id":`, false)).toEqual({
      layout: 'stack',
      nodes: [
        { id: 'stay', type: 'row', title: 'Ueno', body: 'Near the station' }
      ]
    })
  })

  it('reads actual closing delimiters and both line endings', () => {
    const fence = readInteractiveUIFence(
      `${open}${header}\n${row}\n\`\`\``.replaceAll('\n', '\r\n')
    )
    expect(fence?.closed).toBe(true)
    expect(compileInteractiveUI(fence!.body, true)?.nodes[0].id).toBe('stay')
    expect(
      readInteractiveUIFence(`${open}${header}\n${row}\n\`\``)?.closed
    ).toBe(false)
    expect(readInteractiveUIFence(` ${open}${header}\n${row}`)).toBeNull()
  })

  it.each([
    `${header}\n${row}\n${row}`,
    `{"version":2}\n${row}`,
    `${header}\n{"id":"raw","type":"html","body":"<b>example</b>"}`,
    `${header}\n{"id":"meter","type":"score","label":"Score","value":11,"max":10}`,
    `${header}\n{"id":"tool","type":"callout","title":"Example","body":"Text","action":"send"}`,
    `${header}\n${' '.repeat(24_000)}${row}`
  ])('rejects malformed or unsupported closed data', (body) => {
    expect(compileInteractiveUI(body, true)).toBeNull()
  })

  it('keeps the model example in the same protocol as the compiler', () => {
    const source = INTERACTIVE_UI_PROMPT.slice(
      INTERACTIVE_UI_PROMPT.indexOf(open),
      INTERACTIVE_UI_PROMPT.lastIndexOf('```') + 3
    )
    const example = readInteractiveUIFence(source)
    expect(example?.closed).toBe(true)
    expect(compileInteractiveUI(example!.body, true)?.nodes).toHaveLength(2)
  })
})
