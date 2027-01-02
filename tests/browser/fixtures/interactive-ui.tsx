import {
  DATA_UI_PROMPT,
  MARKUP_UI_PROMPT
} from '@actovia-ai/interactive-ui/prompt'
import type { WebSearchResult } from '@actovia/shared/types/web-search'
import { useState } from 'react'

import Markdown from '@/components/markdown/markdown'

const thumbnail = 'https://illustrations.example.test/ueno.png'
const stale = 'https://illustrations.example.test/prior-run.png'
const sources: WebSearchResult[] = [
  {
    rank: 1,
    title: 'Transit Guide',
    siteName: 'Transit Guide',
    link: 'https://example.test/trains',
    content: '',
    snippet: '',
    thumbnail,
    media: [
      {
        mediaRef: 'm-1111111111-1',
        kind: 'image',
        title: 'Ueno station entrance',
        url: 'https://originals.example.test/station.jpg',
        thumbnailUrl: 'https://illustrations.example.test/station.png',
        sourceUrl: 'https://example.test/station'
      },
      {
        mediaRef: 'm-1111111111-2',
        kind: 'video',
        title: 'Station walking tour',
        url: 'https://video.example.test/watch',
        thumbnailUrl: 'https://illustrations.example.test/video.png',
        sourceUrl: 'https://video.example.test/watch',
        creator: 'Transit Guide Video',
        duration: '3:15'
      },
      {
        mediaRef: 'm-1111111111-3',
        kind: 'image',
        title: 'Tall station sign',
        url: 'https://originals.example.test/sign.jpg',
        thumbnailUrl: 'https://illustrations.example.test/portrait.png',
        sourceUrl: 'https://example.test/sign',
        width: 600,
        height: 900
      },
      {
        mediaRef: 'm-1111111111-4',
        kind: 'image',
        title: 'Portrait without metadata',
        url: 'https://originals.example.test/poster.jpg',
        thumbnailUrl:
          'https://illustrations.example.test/portrait-fallback.png',
        sourceUrl: 'https://example.test/poster'
      }
    ]
  },
  {
    rank: 2,
    title: 'Previous trip',
    link: 'https://example.test/old',
    content: '',
    snippet: '',
    thumbnail: stale,
    media: [
      {
        mediaRef: 'm-2222222222-1',
        kind: 'image',
        title: 'Image from an earlier run',
        url: stale,
        thumbnailUrl: stale,
        sourceUrl: 'https://example.test/old'
      }
    ]
  }
]
const ownSources = sources.slice(0, 1)
const begin = [
  'Compare the routes before you choose.',
  '',
  '```actovia-ui',
  '{"version":1,"layout":"grid"}',
  JSON.stringify({
    type: 'row',
    id: 'ueno',
    title: 'Ueno',
    badge: 'Easy transfers',
    body: '**Direct access** to the Yamanote Line. 【1-source】',
    thumbnail
  }),
  JSON.stringify({
    type: 'choice',
    id: 'quiz',
    prompt: 'Which train is direct?',
    options: [
      { label: 'Express', feedback: 'Correct. No transfer is needed.' },
      { label: 'Local', feedback: 'The local route requires a transfer.' }
    ]
  }),
  '{"type":"score","id":"connection","label":"Connection convenience","value":'
].join('\n')
const grown =
  begin +
  [
    '8.5,"max":10,"tone":"positive"}',
    '{"type":"metric","id":"time","label":"Express journey","value":"45 min","detail":"One train from the airport"}',
    '{"type":"callout","id":"advice","title":"Check the last train","tone":"caution","body":"Service frequency drops after midnight."}',
    ''
  ].join('\n')
const finished =
  grown +
  [
    '```',
    '',
    'One more neighborhood worth comparing.',
    '',
    '```actovia-ui',
    '{"version":1}',
    JSON.stringify({
      type: 'row',
      id: 'asakusa',
      title: 'Asakusa',
      body: 'A calmer base for early starts.',
      thumbnail: stale
    }),
    '```',
    '',
    '```actovia-ui',
    '{"version":9}',
    '{"type":"row","id":"unsupported","title":"Unknown protocol","body":"Sample"}',
    '```'
  ].join('\n')
const calculator = MARKUP_UI_PROMPT.match(
  /```actovia-ui\n[\s\S]*?\n```/gu
)!.find((example) => example.includes('bind="input"'))!
const markup = calculator
  .slice(0, calculator.lastIndexOf('</UI>'))
  .replace('version="2"', 'version="5"')
const markupEnd = [
  '<Card title="Measured throughput">',
  '<BarChart label="Tokens per second" suffix=" t/s">',
  '<Point label="Standard" value="400" tone="neutral" />',
  '<Point label="Turbo" value="2200" tone="positive" />',
  '</BarChart>',
  '<BarChart label="Week-over-week change" suffix="%">',
  '<Series label="First team"><Point label="May" value="-2" /><Point label="June" value="4" /></Series>',
  '<Series label="Second team"><Point label="June" value="5" /></Series>',
  '</BarChart>',
  '<LineChart label="Three samples"><Point label="First" value="400" /><Point label="Second" value="700" /><Point label="Third" value="900" /></LineChart>',
  '<LineChart label="Usage scenarios" suffix="M">',
  '<Series label="Projected"><Point label="May" value="input" /><Point label="June" value="input + 20" /></Series>',
  '<Series label="Measured"><Point label="May" value="145" /><Point label="June" value="170" /></Series>',
  '</LineChart>',
  '<Diagram label="Core connects to renderers" width="320" height="70"><Rect x="10" y="15" width="100" height="40" /><Label x="60" y="35" text="Core" /><Line x1="110" y1="35" x2="210" y2="35" /><Rect x="210" y="15" width="100" height="40" /><Label x="260" y="35" text="Renderer" /></Diagram>',
  '</Card></UI>',
  '```'
].join('\n')
const mixed = [
  '```actovia-ui',
  '<UI version="4">',
  '<Row><Media ref="m-1111111111-1" size="compact" fit="contain" alt="Station entrance" /><Stack><Row gap="small"><Icon name="train" /><Heading text="Arriving in Ueno" /></Row><Text text="The pictured entrance is closest to the station." /></Stack></Row>',
  '<Row><Media ref="m-1111111111-2" size="compact" /><Stack gap="small"><Heading text="See the transfer on foot" /><Text text="Watch how to get from the entrance to the platform." /></Stack></Row>',
  '<Row><Media ref="m-1111111111-3" size="compact" /><Stack><Heading text="Tall station sign" /><Text text="Read the sign before entering." /></Stack></Row>',
  '<Row><Media ref="m-1111111111-4" size="compact" /><Stack><Heading text="Portrait poster" /><Text text="Check the poster for details." /></Stack></Row>',
  '<Grid><Diagram label="Platform directions" width="180" height="100"><Circle cx="10" cy="10" radius="3" /><Path d="M 10 10 L 60 10 L 60 40" /><Rect x="34" y="42" width="112" height="52" text="Platform 4" detail="Southbound" /></Diagram><Media ref="m-1111111111-2" /></Grid>',
  '<Media ref="m-2222222222-1" />',
  '<Icon name="info" label="Transfer information" size="small" tone="accent" />',
  '</UI>',
  '```'
].join('\n')
const quiz = [
  '```actovia-ui',
  '<UI version="3">',
  '<Quiz title="自動詞と他動詞" submit="提交答案" retry="再练一次" progress="已完成" score="答对" correct="正确" incorrect="再看看">',
  '<Question text="1. 我打开了灯。" explanation="人主动开灯，用他动词「つける」，灯前面用を。"><Option text="電気がつきました。" /><Option text="電気をつけました。" correct="true" /></Question>',
  '<Question text="门开了。" explanation="门自己打开，用自动词「開く」，主语用が。"><Option text="ドアが開きました。" correct="true" /><Option text="ドアを開けました。" /></Question>',
  '</Quiz></UI>',
  '```'
].join('\n')
const frames = [
  begin,
  grown,
  finished,
  finished + '\n\n' + markup,
  finished + '\n\n' + markup + markupEnd,
  mixed,
  quiz,
  [
    'Both options fit the budget.',
    mixed,
    'Try the grammar check next.',
    quiz
  ].join('\n\n'),
  'A short answer in plain text.'
]

export function InteractiveUIExample() {
  const [frame, setFrame] = useState(0)
  return (
    <div>
      <Markdown
        src={frames[frame]}
        webSearchResults={sources}
        interactiveUISources={ownSources}
        interactiveUI={frame < 2 || frame === 3 ? 'streaming' : 'settled'}
      />
      <button
        type="button"
        onClick={() =>
          setFrame((current) => Math.min(current + 1, frames.length - 1))
        }
      >
        Advance stream
      </button>
    </div>
  )
}

const composedOptions = [
  '```actovia-ui',
  '<UI version="6">',
  '<Row><Select label="Billing plan" bind="price" default="19"><Choice label="Starter" value="19" /><Choice label="Team" value="49" /></Select>',
  '<Metric label="Annual total" value="12 * price" format="currency" /></Row>',
  '<Details label="Monthly breakdown"><Metric label="Monthly cost" value="price" format="currency" /></Details>',
  '<Button text="Reset plan" action="reset" />',
  '</UI>',
  '```'
].join('\n')

export function InteractiveCompositionExample() {
  return <Markdown src={composedOptions} interactiveUI="settled" />
}

const fields = [
  { label: 'Username', y: 78, ref: 'e1' },
  { label: 'Email', y: 123, ref: 'e2' },
  { label: 'Password', y: 168, ref: 'e3' }
]

const setOfMark = [
  '```actovia-ui',
  '<UI version="7"><Card title="Set-of-Mark demo">',
  '<Toggle label="Show Ref" bind="refs" default="0" />',
  '<Diagram label="Account form mockup" width="260" height="252">',
  '<Rect x="1" y="1" width="258" height="250" tone="neutral" rx="10" />',
  '<Rect x="12" y="12" width="236" height="22" text="example.com/account" tone="neutral" />',
  '<Label x="130" y="58" text="Create account" />',
  ...fields.flatMap(({ label, y }) => [
    `<Label x="33" y="${y}" text="${label}" anchor="start" />`,
    `<Rect x="32" y="${y + 10}" width="196" height="24" tone="neutral" rx="4" />`
  ]),
  '<Rect x="32" y="214" width="196" height="24" text="Create account" rx="4" />',
  '<Layer showIf="refs">',
  ...[
    ...fields.map(({ y, ref }) => ({ y: y + 10, ref })),
    { y: 214, ref: 'e4' }
  ].flatMap(({ y, ref }) => [
    `<Rect x="32" y="${y}" width="196" height="24" rx="4" stroke="negative" fill="none" />`,
    `<Badge x="210" y="${y - 8}" text="${ref}" tone="negative" />`
  ]),
  '</Layer></Diagram>',
  '<Text text="e1 – username · e2 – email · e3 – password · e4 – create account" showIf="refs" />',
  '<Button text="Reset mockup" action="reset" />',
  '</Card></UI>',
  '```'
].join('\n')

export function SetOfMarkExample() {
  const compact = [
    '```actovia-ui',
    '<UI version="7"><Diagram label="Compact labels" width="230" height="50">',
    '<Rect x="2" y="2" width="102" height="45" text="Google Pixel" detail="Google 官方定制" />',
    '<Rect x="116" y="2" width="102" height="45" text="Other" detail="An intentionally long label" />',
    '</Diagram></UI>',
    '```'
  ].join('\n')
  return (
    <Markdown
      src={location.search.includes('compact-labels') ? compact : setOfMark}
      interactiveUI="settled"
    />
  )
}

const roomDrawing = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 360 236">
  <title>明治在活动区追逐光点的路线示意</title>
  <defs>
    <marker id="arrow" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="5" markerHeight="5" orient="auto">
      <path d="M0 0 8 4 0 8z" fill="#bd6b33" />
    </marker>
  </defs>
  <rect x="2" y="2" width="356" height="232" rx="18" fill="#f7f5ed" />
  <path d="M18 62v-25q0-14 14-14h296q14 0 14 14v145q0 14-14 14H32q-14 0-14-14z" fill="#ecf0e5" stroke="#718770" stroke-width="1.5" stroke-dasharray="5 4" />
  <text x="34" y="48" fill="#384d3b" font-size="13" font-weight="700">活动区 · 路线示意</text>
  <g transform="translate(26 74)">
    <path d="M36 70C9 71 7 53 14 44" fill="none" stroke="#ae733e" stroke-width="8" stroke-linecap="round" />
    <ellipse cx="56" cy="73" rx="25" ry="16" fill="#c18a51" />
    <path d="m35 40 2-28 21 13 17-10 8 24z" fill="#bf8952" />
    <ellipse cx="58" cy="44" rx="26" ry="24" fill="#d6a36a" />
    <path d="M48 55q6 7 13 0" fill="none" stroke="#69472e" stroke-width="1.5" stroke-linecap="round" />
    <circle cx="46" cy="45" r="2.8" fill="#3e2a23" /><circle cx="67" cy="46" r="2.8" fill="#3e2a23" />
  </g>
  <text x="78" y="182" fill="#384d3b" font-size="12" text-anchor="middle">明治</text>
  <path d="M112 106C143 77 162 114 186 100S223 69 245 91 270 105 309 70" fill="none" stroke="#c04559" stroke-width="2.5" stroke-dasharray="4 5" stroke-linecap="round" />
  <path d="M121 150Q192 185 291 119" fill="none" stroke="#bd6b33" stroke-width="2.5" stroke-linecap="round" marker-end="url(#arrow)" />
  <circle cx="309" cy="70" r="12" fill="#e59ba8" opacity="0.34" />
  <circle cx="309" cy="70" r="5" fill="#c04559" />
  <circle cx="36" cy="215" r="3.5" fill="#c04559" /><text x="46" y="219" fill="#58363e" font-size="11">光点轨迹</text>
  <line x1="203" y1="215" x2="216" y2="215" stroke="#bd6b33" stroke-width="2" /><text x="226" y="219" fill="#664126" font-size="11">追逐方向</text>
</svg>`

export function InlineIllustrationExample() {
  const [complete, setComplete] = useState(false)
  const example = complete
    ? [
        '```actovia-svg',
        roomDrawing,
        '```',
        '',
        '```actovia-svg',
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><title>Remote content example</title><image href="https://illustrations.example.test/blocked.png" /></svg>',
        '```'
      ].join('\n')
    : '```actovia-svg\n' + roomDrawing.slice(0, 100)
  return (
    <>
      <Markdown
        src={example}
        interactiveUI={complete ? 'settled' : 'streaming'}
      />
      <button type="button" onClick={() => setComplete(true)}>
        Finish illustration
      </button>
    </>
  )
}

export function InteractiveDataExample() {
  const example = DATA_UI_PROMPT.match(/```actovia-ui\n[\s\S]*?\n```/gu)!.find(
    (fence) => fence.includes('Memory Retrieval Playground')
  )!
  return <Markdown src={example} interactiveUI="settled" />
}

export function InteractiveIconsExample() {
  const source = [
    '```actovia-ui',
    '<UI version="9"><Row>',
    '<Icon name="Rocket01Icon" label="Rocket" size="large" tone="accent" />',
    '<Icon name="rocket-01" label="Rocket alias" />',
    '<Icon name="GitBranchIcon" label="Branch" />',
    '<Icon name="DoesNotExistIcon" label="Unknown" />',
    '</Row></UI>',
    '```'
  ].join('\n')
  return <Markdown src={source} interactiveUI="settled" />
}

export function InteractiveUIInvalidExample() {
  const tone = location.search.includes('interactive-ui-label-tone')
    ? 'positive'
    : 'urgent'
  const source = [
    '```actovia-ui',
    `<UI version="9"><Diagram label="Timeline" width="100" height="50"><Label x="50" y="25" text="12:00" tone="${tone}" /></Diagram></UI>`,
    '```'
  ].join('\n')
  return <Markdown src={source} interactiveUI="settled" />
}
