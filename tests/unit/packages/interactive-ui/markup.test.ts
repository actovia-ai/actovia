import {
  compileMarkupUI,
  evaluateExpression,
  readInteractiveUIFence
} from '@actovia-ai/interactive-ui'
import {
  MARKUP_UI_PROMPT,
  MEDIA_UI_PROMPT
} from '@actovia-ai/interactive-ui/prompt'
import { describe, expect, it } from 'vitest'

describe('Interactive UI markup', () => {
  it('compiles the prompt examples, including the calculator and composed itinerary', () => {
    const examples = MARKUP_UI_PROMPT.match(/```actovia-ui\n[\s\S]*?\n```/gu)!
    expect(examples).toHaveLength(3)
    const [comparison, ui, itinerary] = examples.map((example) => {
      const fence = readInteractiveUIFence(example)!
      return compileMarkupUI(fence.body, fence.closed)!
    })
    const chart = comparison.nodes[0].children[0]
    const route = itinerary.nodes[0].children.find(({ type }) => type === 'Row')
    expect(route?.children.map(({ type }) => type)).toEqual(['Stack', 'Stack'])
    expect(chart.type).toBe('BarChart')
    expect(chart.children).toHaveLength(3)
    const total = ui.nodes[0].children.find((node) => node.type === 'Metric')!
    expect(ui.nodes[0].type).toBe('Card')
    expect(evaluateExpression(total.props.value, ui.defaults)).toBeCloseTo(
      95.84
    )
    expect(
      evaluateExpression(
        total.props.value,
        new Map(ui.defaults).set('input', 170)
      )
    ).toBeCloseTo(98.08)
  })

  it('keeps completed tags while a leaf or the closing fence is still arriving', () => {
    const first = '<UI version="2"><Card><Text text="First &amp; second" />'
    expect(
      compileMarkupUI(first + '<Slider label="Unfinished', false)?.nodes[0]
        .children
    ).toHaveLength(1)
    expect(compileMarkupUI(first, true)).toBeNull()
    expect(
      compileMarkupUI(first + '</Card></UI>\n``', false)?.nodes[0].children[0]
        .props
    ).toEqual({ text: 'First & second' })
  })

  it('compiles the media, diagram and quiz examples in v3', () => {
    const examples =
      MEDIA_UI_PROMPT.match(/```actovia-ui\n[\s\S]*?\n```/gu) ?? []
    expect(examples).toHaveLength(5)
    for (const example of examples) {
      const fence = readInteractiveUIFence(example)!
      expect(compileMarkupUI(fence.body, fence.closed)).not.toBeNull()
    }
  })

  it('keeps a quiz unavailable until its questions and answer key are complete', () => {
    const open =
      '<UI version="3"><Heading text="Practice" /><Quiz title="Quiz" submit="Check" retry="Retry" progress="Answered" score="Score" correct="Correct" incorrect="Incorrect"><Question text="Which unit?" explanation="Meters measure length."><Option text="Meters" correct="true" /><Option text="Seconds" /></Question>'
    expect(compileMarkupUI(open, false)?.nodes.map(({ type }) => type)).toEqual(
      ['Heading']
    )
    expect(
      compileMarkupUI(`${open}</Quiz>`, false)?.nodes.map(({ type }) => type)
    ).toEqual(['Heading', 'Quiz'])
    expect(
      compileMarkupUI(
        `${open.replace('text="Seconds"', 'text="Seconds" correct="true"')}</Quiz></UI>`,
        true
      )
    ).toBeNull()
    expect(
      compileMarkupUI(
        `${open.replace('text="Seconds"', 'text="Meters"')}</Quiz></UI>`,
        true
      )
    ).toBeNull()
  })

  it.each([
    '<UI version="4"><Divider /></UI>',
    '<UI version="2"><Media ref="m-1234567890-1" /></UI>',
    '<UI version="3"><Media ref="https://example.test/asset.png" /></UI>',
    '<UI version="3"><Media ref="m-1234567890-1" src="https://example.test/asset.png" /></UI>',
    '<UI version="3"><Diagram label="Shapes" width="40" height="20"><Path d="M 0 0 L 20 20" stroke="red" /></Diagram></UI>',
    '<UI version="2"><Text text="Hi" text="Again" /></UI>',
    '<UI version="2"><Image src="example.png" /></UI>',
    '<UI version="2"><BarChart label="Scores"><Heading text="Wrong child" /></BarChart></UI>',
    '<UI version="2"><Card><Divider /></Row></UI>',
    '<UI version="2"><Metric label="Unbound" value="missing + 1" /></UI>',
    '<UI version="2"><Metric label="Invalid" value="2(1 + 1)" /></UI>',
    '<UI version="2"><Slider label="A" bind="a" min="0" max="10" step="2" default="3" /></UI>',
    `<UI version="2">${'<Divider />'.repeat(97)}</UI>`
  ])('rejects unsupported structure and values %s', (source) => {
    expect(compileMarkupUI(source, true)).toBeNull()
  })
})
