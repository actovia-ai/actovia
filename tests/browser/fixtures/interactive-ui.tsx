import { MARKUP_UI_PROMPT } from '@actovia-ai/interactive-ui/prompt'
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
  '<Row><Media ref="m-1111111111-1" size="compact" ratio="square" alt="Station entrance" /><Stack><Row gap="small"><Icon name="train" /><Heading text="Arriving in Ueno" /></Row><Text text="The pictured entrance is closest to the station." /></Stack></Row>',
  '<Row><Media ref="m-1111111111-2" size="compact" /><Stack gap="small"><Heading text="See the transfer on foot" /><Text text="Watch how to get from the entrance to the platform." /></Stack></Row>',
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
