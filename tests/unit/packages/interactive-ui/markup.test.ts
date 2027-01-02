import {
  compileMarkupUI,
  createMarkupUICompiler,
  evaluateExpression,
  readInteractiveUIFence,
  resolveMarkupUI
} from '@actovia-ai/interactive-ui'
import {
  COMPOSE_UI_PROMPT,
  DATA_UI_PROMPT,
  FUNCTIONS_UI_PROMPT,
  ICON_UI_PROMPT,
  LAYERS_UI_PROMPT,
  MARKUP_UI_PROMPT,
  MEDIA_UI_PROMPT,
  SERIES_UI_PROMPT
} from '@actovia-ai/interactive-ui/prompt'
import { describe, expect, it } from 'vitest'

describe('Interactive UI markup', () => {
  it('accepts semantic tones on diagram labels and rejects unknown tones', () => {
    const source =
      '<UI version="9"><Diagram label="Timeline" width="100" height="50"><Label x="50" y="25" text="12:00" tone="positive" /></Diagram></UI>'
    const document = compileMarkupUI(source, true)

    expect(document?.nodes[0].children[0]).toMatchObject({
      type: 'Label',
      props: { x: 50, y: 25, text: '12:00', tone: 'positive' }
    })
    expect(
      compileMarkupUI(source.replace('positive', 'urgent'), true)
    ).toBeNull()
  })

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
    '<UI version="10"><Divider /></UI>',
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

describe('V8 data interaction', () => {
  const examples = DATA_UI_PROMPT.match(/```actovia-ui\n[\s\S]*?\n```/gu)!
  const body = readInteractiveUIFence(
    examples.find((fence) => fence.includes('Memory Retrieval Playground'))!
  )!.body
  it('compiles every V8 prompt example', () => {
    for (const example of examples)
      expect(
        compileMarkupUI(readInteractiveUIFence(example)!.body, true)
      ).not.toBeNull()
  })
  it('re-ranks the same data, applies the range and top K, and evaluates the displayed evidence', () => {
    const document = compileMarkupUI(body, true)!
    const output = (strategy: number, since: number, k: number) => {
      const nodes = resolveMarkupUI(
        document,
        new Map([
          ['strategy', strategy],
          ['since', since],
          ['k', k]
        ])
      )
      const card = nodes[0].children
      const list = card.find((node) => node.type === 'Stack')!
      return {
        titles: list.children.map((row) => row.children[0].props),
        statuses: card
          .filter((node) => node.type === 'Status')
          .map((node) => node.matched)
      }
    }
    expect(output(1, 20261017, 1)).toEqual({
      titles: [{ title: 'Project was renamed' }],
      statuses: [true, false, false]
    })
    expect(output(1, 20261017, 3)).toEqual({
      titles: [
        { title: 'Project was renamed' },
        { title: 'Selected the AI SDK' },
        { title: 'Designed sandboxed artifacts' }
      ],
      statuses: [true, true, true]
    })
    expect(output(0, 20261017, 1).titles).toEqual([
      { title: 'Unrelated recent update' }
    ])
    expect(output(0, 0, 1).titles).toEqual([{ title: 'Earlier draft' }])
  })
  it('rejects missing references, old versions, nested controls, mismatched schema and illegal predicates', () => {
    expect(
      compileMarkupUI(body.replace('version="8"', 'version="7"'), true)
    ).toBeNull()
    expect(
      compileMarkupUI(
        body.replace('row_date &gt;= since', 'row_missing &gt;= since'),
        true
      )
    ).toBeNull()
    expect(
      compileMarkupUI(body.replace('limit="k"', 'limit="unknown"'), true)
    ).toBeNull()
    expect(
      compileMarkupUI(body.replace('list="retrieved"', 'list="missing"'), true)
    ).toBeNull()
    expect(
      compileMarkupUI(body.replace('{{row_title}}', '{{row_unknown}}'), true)
    ).toBeNull()
    expect(
      compileMarkupUI(
        body.replace(
          'row_raw + strategy * (row_fact - row_raw)',
          'fetch(row_raw)'
        ),
        true
      )
    ).toBeNull()
    expect(
      compileMarkupUI(
        body.replace(
          '<Card title="{{row_title}}">',
          '<Card title="{{row_title}}"><Toggle label="No" bind="bad" default="0" />'
        ),
        true
      )
    ).toBeNull()
    expect(
      compileMarkupUI(
        body.replace('&quot;name&quot;:1', '&quot;unmatched&quot;:1'),
        true
      )
    ).toBeNull()
  })
  it('rejects nested list templates before any streaming result can expand and renders bound text as plain data', () => {
    const nested = body.replace(
      '<Card title="{{row_title}}">',
      '<List name="nested" data="memories"><Text text="Nested" /></List><Card title="{{row_title}}">'
    )
    expect(
      compileMarkupUI(nested.slice(0, nested.indexOf('</UI>')), false)
    ).toBeNull()
    const document = compileMarkupUI(body, true)!
    const card = resolveMarkupUI(document, document.defaults)[0]
    const list = card.children.find((node) => node.type === 'Stack')!
    const text = list.children[0].children[0].children[0]
    expect(text).toMatchObject({
      type: 'Text',
      props: { text: '#1 · 2026-10-17' },
      boundText: true
    })
  })

  it('supports comparisons in V8 while preserving V7 conditions', () => {
    const doc = compileMarkupUI(
      '<UI version="8"><Toggle label="Flag" bind="flag" default="0" /><Text text="Yes" showIf="flag == 1" /><Text text="No" showIf="!flag" /></UI>',
      true
    )!
    expect(
      resolveMarkupUI(doc, doc.defaults).map((node) => node.props)
    ).toEqual([{ label: 'Flag', bind: 'flag', default: 0 }, { text: 'No' }])
    expect(
      resolveMarkupUI(doc, new Map([['flag', 1]])).map((node) => node.props)
    ).toEqual([{ label: 'Flag', bind: 'flag', default: 0 }, { text: 'Yes' }])
    expect(
      compileMarkupUI(
        '<UI version="7"><Toggle label="Flag" bind="flag" default="0" /><Text text="Yes" showIf="flag == 1" /></UI>',
        true
      )
    ).toBeNull()
  })

  it('keeps undefined row formulas unavailable regardless of control names', () => {
    const document = compileMarkupUI(
      '<UI version="8"><Data name="rows" rows="[{&quot;n&quot;:0}]" /><Toggle label="Available" bind="unavailable" default="1" /><List name="result" data="rows"><Metric label="Ratio" value="1 / row_n" /></List></UI>',
      true
    )!
    const metric = resolveMarkupUI(document, document.defaults)[1].children[0]
      .children[0]
    expect(metric.type).toBe('Metric')
    if (metric.type !== 'Metric') throw new Error('Expected metric')
    expect(evaluateExpression(metric.props.value, document.defaults)).toBeNaN()
  })
})

describe('incremental markup and numeric functions', () => {
  it('matches one-shot validation throughout a stream and resets on replacement', () => {
    const source =
      '<UI version="9"><Toggle label="Show" bind="flag" default="0" /><Card showIf="flag"><Text text="Hi &amp; bye" /></Card><Metric label="Cost" value="round(clamp(4.5, 0, 10))" /></UI>'
    const compile = createMarkupUICompiler()
    for (let length = 1; length <= source.length; length++) {
      const prefix = source.slice(0, length)
      expect(compile(prefix, false)).toEqual(compileMarkupUI(prefix, false))
    }
    const document = compile(source, true)!
    const hidden = resolveMarkupUI(document, document.defaults)
    const shown = resolveMarkupUI(document, new Map([['flag', 1]]))
    expect(hidden.at(-1)?.key).toBe(shown.at(-1)?.key)
    expect(compile(source.replace('4.5', '1.5'), true)).toEqual(
      compileMarkupUI(source.replace('4.5', '1.5'), true)
    )
    expect(document.nodes[2].type).toBe('Metric')
    expect(compile(source + '<Text text="Invalid" />', true)).toBeNull()
  })

  it('validates the new functions and rejects them in earlier versions', () => {
    const source =
      '<UI version="9"><Slider label="Input" bind="x" min="0" max="10" step="1" default="5" /><Metric label="Cost" value="max(0, round(clamp(x * 1.5 - 2, 0, 10))) + abs(-2)" /></UI>'
    const document = compileMarkupUI(source, true)!
    const node = document.nodes[1]
    expect(node.type).toBe('Metric')
    if (node.type !== 'Metric') throw new Error('Expected a metric')
    expect(evaluateExpression(node.props.value, document.defaults)).toBe(8)
    expect(evaluateExpression(node.props.value, new Map([['x', 10]]))).toBe(12)
    expect(
      compileMarkupUI(source.replace('version="9"', 'version="8"'), true)
    ).toBeNull()
    expect(
      compileMarkupUI(source.replace('abs(-2)', 'sqrt(2)'), true)
    ).toBeNull()
    expect(
      compileMarkupUI(source.replace('abs(-2)', 'abs(1,2)'), true)
    ).toBeNull()
    expect(
      compileMarkupUI(source.replace('abs(-2)', 'abs(missing)'), true)
    ).toBeNull()
    for (const example of FUNCTIONS_UI_PROMPT.match(
      /```actovia-ui\n[\s\S]*?\n```/gu
    )!) {
      expect(
        compileMarkupUI(readInteractiveUIFence(example)!.body, true)
      ).not.toBeNull()
    }
  })
})

it('opens all named Hugeicons in V9 without accepting markup or URLs', () => {
  const body =
    '<UI version="9"><Icon name="Rocket01Icon" /><Icon name="git-branch" /><Icon name="DoesNotExistIcon" /></UI>'
  expect(compileMarkupUI(body, true)?.nodes).toHaveLength(3)
  expect(
    compileMarkupUI(body.replace('version="9"', 'version="8"'), true)
  ).toBeNull()
  expect(
    compileMarkupUI(
      body.replace('Rocket01Icon', 'https://example.test/icon.svg'),
      true
    )
  ).toBeNull()
})
