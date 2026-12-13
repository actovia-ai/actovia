import {
  compileMarkupUI,
  evaluateExpression,
  readInteractiveUIFence
} from '@actovia-ai/interactive-ui'
import {
  COMPOSE_UI_PROMPT,
  ICON_UI_PROMPT,
  LAYERS_UI_PROMPT,
  MARKUP_UI_PROMPT,
  MEDIA_UI_PROMPT,
  SERIES_UI_PROMPT
} from '@actovia-ai/interactive-ui/prompt'
import { describe, expect, it } from 'vitest'

describe('Interactive UI markup', () => {
  it('shares a validated binding across content and layered geometry', () => {
    const examples = LAYERS_UI_PROMPT.match(/```actovia-ui\n[\s\S]*?\n```/gu)!
    const example = examples.find((fence) => fence.includes('bind="refs"'))!
    const { body } = readInteractiveUIFence(example)!
    const compiled = compileMarkupUI(body, true)
    expect(compiled?.defaults.get('refs')).toBe(0)
    expect(compiled?.nodes[0].children[1].children.at(-1)?.showIf).toBe('refs')
    expect(compiled?.nodes[0].children.at(-1)?.showIf).toBe('refs')
    expect(
      compileMarkupUI(body.replace('version="7"', 'version="6"'), true)
    ).toBeNull()
    expect(
      compileMarkupUI(body.replace('default="0"', 'default="2"'), true)
    ).toBeNull()
    expect(
      compileMarkupUI(body.replace('showIf="refs"', 'showIf="missing"'), true)
    ).toBeNull()
    expect(
      compileMarkupUI(body.replace('showIf="refs"', 'showIf="refs()"'), true)
    ).toBeNull()
    expect(
      compileMarkupUI(
        '<UI version="6"><Diagram label="Chart" width="260" height="120"><Rect x="0" y="0" width="24" height="24" fill="none" /></Diagram></UI>',
        true
      )
    ).toBeNull()
    expect(
      compileMarkupUI(
        '<UI version="7"><Layer><Toggle label="References" bind="refs" default="0" /></Layer></UI>',
        true
      )
    ).toBeNull()
  })

  it('negotiates the composition primitives and validates discrete values', () => {
    const open =
      '<UI version="6"><Details label="Options"><Select label="Plan" bind="plan" default="2">'
    const options =
      '<Choice label="Entry" value="1" /><Choice label="Team" value="2" />'
    const close =
      '</Select></Details><Metric label="Cost" value="plan * 10" /></UI>'
    const source = open + options + close
    expect(compileMarkupUI(open + options, false)?.nodes[0].children).toEqual(
      []
    )
    expect(compileMarkupUI(source, true)?.defaults.get('plan')).toBe(2)
    expect(
      compileMarkupUI(source.replace('version="6"', 'version="5"'), true)
    ).toBeNull()
    expect(
      compileMarkupUI(source.replace('default="2"', 'default="3"'), true)
    ).toBeNull()
    expect(
      compileMarkupUI(source.replace('value="1"', 'value="2"'), true)
    ).toBeNull()
    for (const example of COMPOSE_UI_PROMPT.match(
      /```actovia-ui\n[\s\S]*?\n```/gu
    )!) {
      const fence = readInteractiveUIFence(example)!
      expect(compileMarkupUI(fence.body, fence.closed)).not.toBeNull()
    }
  })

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

  it('compiles the v4 examples and preserves semantic icon attributes', () => {
    const examples =
      ICON_UI_PROMPT.match(/```actovia-ui\n[\s\S]*?\n```/gu) ?? []
    expect(examples).toHaveLength(5)
    for (const example of examples) {
      const fence = readInteractiveUIFence(example)!
      expect(compileMarkupUI(fence.body, fence.closed)).not.toBeNull()
    }
    const source =
      '<UI version="4"><Row><Icon name="check" size="large" tone="positive" label="Confirmed" /></Row></UI>'
    expect(compileMarkupUI(source, true)?.nodes[0].children[0]).toMatchObject({
      type: 'Icon',
      props: {
        name: 'check',
        label: 'Confirmed',
        size: 'large',
        tone: 'positive'
      }
    })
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

  it('compiles the v5 chart examples and evaluates points inside series', () => {
    const examples =
      SERIES_UI_PROMPT.match(/```actovia-ui\n[\s\S]*?\n```/gu) ?? []
    expect(examples).toHaveLength(6)
    for (const example of examples) {
      const fence = readInteractiveUIFence(example)!
      expect(compileMarkupUI(fence.body, fence.closed)).not.toBeNull()
    }
    const source = `<UI version="5">
      <Slider label="Price" bind="p" min="0" max="10" step="1" default="2" />
      <BarChart label="Cost">
        <Series label="Original"><Point label="May" value="-2" /></Series>
        <Series label="New"><Point label="May" value="p * 4" /></Series>
      </BarChart>
    </UI>`
    const chart = compileMarkupUI(source, true)?.nodes[1]
    expect(chart?.children.map(({ type }) => type)).toEqual([
      'Series',
      'Series'
    ])
    const point = chart?.children[1].children[0]
    if (point?.type !== 'Point') throw new Error('Missing chart point')
    expect(evaluateExpression(point.props.value, new Map([['p', 4]]))).toBe(16)
    expect(
      compileMarkupUI(source.replace('bind="p"', 'bind="q"'), true)
    ).toBeNull()
  })

  it.each([
    '<UI version="8"><Divider /></UI>',
    '<UI version="4"><LineChart label="A"><Series label="B"><Point label="C" value="1" /></Series></LineChart></UI>',
    '<UI version="5"><LineChart label="A"><Series label="B"></Series></LineChart></UI>',
    '<UI version="5"><LineChart label="A"><Series label="B"><Point label="C" value="1" /><Point label="C" value="2" /></Series></LineChart></UI>',
    '<UI version="5"><LineChart label="A"><Series label="B"><Point label="Café" value="1" /><Point label="Cafe\u0301" value="2" /></Series></LineChart></UI>',
    '<UI version="5"><BarChart label="A"><Point label="B" value="1" /><Series label="C"><Point label="B" value="2" /></Series></BarChart></UI>',
    '<UI version="3"><Icon name="plane" /></UI>',
    '<UI version="4"><Icon name="unknown" /></UI>',
    '<UI version="4"><Icon name="plane" src="https://example.test/logo.svg" /></UI>',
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
