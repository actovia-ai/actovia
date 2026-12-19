import { APP_DISPLAY_NAME } from '@actovia/shared/constants/brand'
import { TOOL_NAMES } from '@actovia/shared/constants/tool-names'
import { TOOL_REGISTRY } from '@actovia/shared/constants/tools'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { Provider } from 'jotai'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import appIcon from '@/assets/images/logo-light.png'
import { ArtifactCard } from '@/components/calling-tools/artifact/artifact-card'
import { ComputerUseCard } from '@/components/calling-tools/computer-use/computer-use-card'
import { DeepResearchCard } from '@/components/calling-tools/deep-research/deep-research-card'
import { GenericToolCard } from '@/components/calling-tools/generic-tool-card'
import { ImageGenerationFrame } from '@/components/calling-tools/image-generation/image-generation-card'
import { MapItineraryCard } from '@/components/calling-tools/map-itinerary/itinerary-card'
import { PlaceDetail } from '@/components/calling-tools/map-itinerary/place-detail'
import { TerminalCard } from '@/components/calling-tools/terminal/terminal-card'
import { WeatherCard } from '@/components/calling-tools/weather/weather-card'
import { WorkspaceFileCard } from '@/components/calling-tools/workspace-file/workspace-file-card'
import { AgentCardView } from '@/components/philharmonic/chat/agent-card'
import { Button } from '@/components/ui/button'
import { deepResearchKeys } from '@/hooks/use-deep-research'
import { settingsKeys } from '@/hooks/use-settings'
import { toolLabel } from '@/lib/tool-label'

import {
  previewCodingRun,
  previewResearch,
  previewStops,
  previewWeather
} from './tool-card-preview-data'

const TOOLS = [
  TOOL_NAMES.terminal,
  TOOL_NAMES.writeFile,
  TOOL_NAMES.computerUse,
  TOOL_NAMES.deepResearch,
  TOOL_NAMES.weather,
  TOOL_NAMES.imageGeneration,
  TOOL_NAMES.mapItinerary,
  TOOL_NAMES.createArtifact,
  'mcp',
  'philharmonic'
] as const
type PreviewTool = (typeof TOOLS)[number]

const cwd = '/example/storefront'
const itinerary = {
  type: 'mapItinerary' as const,
  title: 'A morning in Kyoto',
  days: [{ label: 'Day 1', title: 'Southern Kyoto', places: previewStops }]
}

function MapExample() {
  const [index, setIndex] = useState<number | null>(0)
  const stop = index === null ? null : previewStops[index]
  const step = (delta: number) =>
    setIndex(
      (current) =>
        ((current ?? 0) + delta + previewStops.length) % previewStops.length
    )
  return (
    <>
      <MapItineraryCard toolResult={itinerary} />
      <div className="overflow-hidden rounded-lg border">
        {stop && index !== null ? (
          <PlaceDetail
            place={stop}
            dayLabel={itinerary.days[0].label}
            index={index}
            total={previewStops.length}
            onPrev={() => step(-1)}
            onNext={() => step(1)}
            onClose={() => setIndex(null)}
            layout="panel"
          />
        ) : (
          <ul className="divide-border divide-y">
            {previewStops.map((place, i) => (
              <li key={place.name}>
                <Button
                  variant="ghost"
                  className="w-full justify-start rounded-none"
                  onClick={() => setIndex(i)}
                >
                  {place.name}
                </Button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </>
  )
}

function ToolExamples({ tool }: { tool: PreviewTool }) {
  switch (tool) {
    case TOOL_NAMES.terminal:
      return (
        <>
          <TerminalCard
            toolResult={{
              command: 'bun test checkout',
              cwd,
              stdout: '12 pass\n0 fail',
              stderr: '',
              exitCode: 0
            }}
          />
          <TerminalCard
            toolResult={{
              command: 'bun run typecheck',
              cwd,
              stdout: '',
              stderr:
                'src/checkout.ts(18,7): Type error: tax may be undefined.',
              exitCode: 1
            }}
          />
        </>
      )
    case TOOL_NAMES.writeFile:
      return (
        <>
          <WorkspaceFileCard
            inspectFile={false}
            toolName={TOOL_NAMES.writeFile}
            output={{ path: 'notes/checkout.md', bytes: 1250, created: true }}
          />
          <WorkspaceFileCard
            inspectFile={false}
            toolName={TOOL_NAMES.editFile}
            output={{ path: 'src/checkout.ts', replacements: 2 }}
          />
        </>
      )
    case TOOL_NAMES.computerUse:
      return (
        <>
          <ComputerUseCard
            isStreaming={false}
            toolResult={{
              outcome: 'success',
              summary: 'Exported the sample report as a PDF.',
              step: 4,
              action: 'Export PDF'
            }}
          />
          <ComputerUseCard
            isStreaming={false}
            toolResult={{ step: 2, action: 'Open the print dialog' }}
          />
        </>
      )
    case TOOL_NAMES.deepResearch:
      return <DeepResearchCard toolResult={previewResearch} />
    case TOOL_NAMES.weather:
      return <WeatherCard toolResult={previewWeather} />
    case TOOL_NAMES.imageGeneration:
      return (
        <div className="flex flex-wrap gap-3">
          <ImageGenerationFrame
            status="complete"
            prompt="A desktop app icon"
            url={appIcon}
            alt={APP_DISPLAY_NAME}
            aspectRatio="1 / 1"
          />
          <ImageGenerationFrame
            status="generating"
            prompt="A landscape in winter"
            alt=""
            aspectRatio="1 / 1"
          />
        </div>
      )
    case TOOL_NAMES.mapItinerary:
      return <MapExample />
    case TOOL_NAMES.createArtifact:
      return (
        <ArtifactCard
          chatId=""
          toolResult={{
            type: 'artifact',
            title: 'Weekly activity',
            artifactId: 'preview-weekly-activity',
            code: `export default function App() {
          return <main className="p-6"><h2 className="text-lg font-semibold">Weekly activity</h2><div className="mt-5 flex flex-col gap-3">{[['Monday', 72], ['Tuesday', 46], ['Wednesday', 91]].map(([day, value]) => <div key={day}><p>{day}</p><progress aria-label={day} max={100} value={value} className="w-full" /></div>)}</div></main>
        }`
          }}
        />
      )
    case 'mcp':
      return (
        <GenericToolCard
          toolName="mcp__example__list_projects"
          output={{
            projects: [
              { name: 'Storefront', status: 'active' },
              { name: 'Design system', status: 'archived' }
            ]
          }}
        />
      )
    case 'philharmonic':
      return (
        <AgentCardView
          card={previewCodingRun}
          messageId="preview-coding-run"
          superseded
        />
      )
  }
}

export default function ToolCardPreview() {
  const { t } = useTranslation('settings')
  const [client] = useState(() => {
    const local = new QueryClient({
      defaultOptions: { queries: { staleTime: Infinity, retry: false } }
    })
    local.setQueryData(settingsKeys.all, {})
    local.setQueryData(
      deepResearchKeys.result(previewResearch.id),
      previewResearch
    )
    return local
  })
  const label = (name: PreviewTool) => {
    switch (name) {
      case TOOL_NAMES.writeFile:
        return t('toolCardPreview.files')
      case TOOL_NAMES.computerUse:
        return t('nav.computerUse.title')
      case TOOL_NAMES.deepResearch:
        return t('nav.deepResearch.title')
      case 'philharmonic':
        return t('nav.philharmonic.title')
      case 'mcp':
        return 'MCP'
      default: {
        const key = TOOL_REGISTRY.find((entry) => entry.key === name)?.labelKey
        return key ? t(key) : toolLabel(name)
      }
    }
  }

  return (
    <Provider>
      <QueryClientProvider client={client}>
        <div className="-mt-4 min-w-0">
          <p className="text-muted-foreground mb-5 text-sm">
            {t('toolCardPreview.description')}
          </p>
          <div className="divide-border border-border divide-y border-t">
            {TOOLS.map((tool) => (
              <section
                key={tool}
                aria-labelledby={`preview-${tool}`}
                className="flex min-w-0 flex-col gap-4 py-6 last:pb-0"
              >
                <h2 id={`preview-${tool}`} className="text-base font-semibold">
                  {label(tool)}
                </h2>
                <ToolExamples tool={tool} />
              </section>
            ))}
          </div>
        </div>
      </QueryClientProvider>
    </Provider>
  )
}
