import type { AgentCard } from '@actovia/shared/types/agents'
import type { WeatherResult } from '@actovia/shared/types/weather'

import type { ItineraryPlace } from '@/components/calling-tools/map-itinerary/types'
import type { DeepResearch } from '@/types/db'

export const previewResearch: DeepResearch = {
  id: 'preview-research',
  toolCallId: 'preview-research-call',
  title: 'Reducing traffic on neighborhood streets',
  jobStatus: 'archived',
  errorMessage: null,
  startTime: new Date('2026-12-15T09:00:00Z'),
  endTime: new Date('2026-12-15T09:08:00Z'),
  finalReport:
    '## Reducing traffic on neighborhood streets\n\nThree approaches to compare in a pilot are **school streets**, lower speed limits and changes to through routes. Measure travel times and street use before and after each change.',
  webSources: []
}

const day = (
  offset: number,
  high: number,
  low: number,
  code: string,
  condition: string
) => {
  const date = `2026-12-${15 + offset}`
  return {
    date,
    condition,
    weatherCode: code,
    maxTempC: String(high),
    minTempC: String(low),
    sunrise: `${date}T07:00`,
    sunset: `${date}T16:45`,
    hourly: Array.from({ length: 24 }, (_, hour) => ({
      time: `${date}T${String(hour).padStart(2, '0')}:00`,
      tempC: String(
        Math.round(
          low +
            ((high - low) * (1 + Math.cos(((hour - 14) * Math.PI) / 12))) / 2
        )
      ),
      weatherCode: code,
      condition,
      rainChance: code === '63' ? '70' : '10'
    }))
  }
}

export const previewWeather: WeatherResult = {
  location: 'Kyoto, Japan',
  current: {
    condition: 'Partly cloudy',
    weatherCode: '2',
    tempC: '10',
    feelsLikeC: '8',
    humidity: '64',
    windKmph: '12',
    windDirDegree: '225',
    windDir: 'SW',
    precipMM: '0',
    uvIndex: '2',
    visibility: '10',
    pressure: '1018',
    observedAt: '2026-12-15T10:30',
    isDay: true
  },
  forecast: [
    day(0, 13, 5, '2', 'Partly cloudy'),
    day(1, 14, 6, '0', 'Clear sky'),
    day(2, 11, 7, '63', 'Rain'),
    day(3, 12, 4, '2', 'Partly cloudy')
  ]
}

export const previewStops: ItineraryPlace[] = [
  {
    name: 'Fushimi Inari Taisha',
    lat: 34.9671,
    lng: 135.7727,
    rating: 4.7,
    timeLabel: '08:00',
    type: 'Shrine',
    note: 'Allow two hours for the upper loop.',
    address: '68 Fukakusa Yabunouchicho, Kyoto'
  },
  {
    name: 'Tofuku-ji',
    lat: 34.9879,
    lng: 135.7745,
    rating: 4.6,
    timeLabel: '10:30',
    type: 'Temple',
    note: 'Walk through the gardens before lunch.'
  }
]

export const previewCodingRun: AgentCard = {
  kind: 'agent_card',
  sessionId: '',
  agentId: 'preview-coding-employee',
  runtime: 'codex',
  model: 'gpt-5.6-terra',
  projectName: 'Storefront',
  branch: 'fix/checkout-total',
  cwd: '/example/storefront',
  state: 'done',
  blocks: ['Updated checkout and verified the change.'],
  pending: '',
  prompts: [],
  notices: [],
  denials: 0,
  error: null,
  continuedInTerminal: false,
  queued: false,
  steps: [
    {
      id: 'read',
      tool: 'Read',
      summary: '/example/storefront/README.md',
      status: 'ok'
    },
    {
      id: 'edit',
      tool: 'Edit',
      summary: 'src/checkout.ts',
      status: 'ok',
      changes: [
        {
          path: 'src/checkout.ts',
          patch: '@@ -1 +1 @@\n-return subtotal\n+return subtotal + tax\n'
        }
      ]
    },
    {
      id: 'verify',
      tool: 'Bash',
      summary: 'bun test checkout',
      status: 'ok',
      exitCode: 0
    }
  ]
}
