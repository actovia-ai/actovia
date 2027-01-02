import '@/assets/stylesheets/globals.css'
import 'react-medium-image-zoom/dist/styles.css'
import type { Settings } from '@actovia/shared/schemas/settings-schema'
import type { AgentCard } from '@actovia/shared/types/agents'
import type { PlanDto } from '@actovia/shared/types/philharmonic'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { useSetAtom } from 'jotai'
import { useState } from 'react'
import { createRoot } from 'react-dom/client'
import { useForm } from 'react-hook-form'
import { I18nextProvider } from 'react-i18next'
import { BrowserRouter, MemoryRouter, Route, Routes } from 'react-router'

import { AppsDialog } from '@/components/app/apps-dialog'
import { ThemeProvider } from '@/components/app/theme-provider'
import { ArtifactCard } from '@/components/calling-tools/artifact/artifact-card'
import { MapItineraryCard } from '@/components/calling-tools/map-itinerary/itinerary-card'
import { WorkspaceFilePreview } from '@/components/calling-tools/workspace-file/workspace-file-preview'
import ChatComposer from '@/components/chat/composer/composer'
import { UsedMemories } from '@/components/chat/used-memories'
import { UserBubble } from '@/components/chat/user-bubble'
import { LibraryPreview } from '@/components/library/library-preview'
import { ReportThumbnail } from '@/components/library/report-preview'
import { Composer as GroupComposer } from '@/components/philharmonic/chat/composer'
import { ConversationList } from '@/components/philharmonic/chat/conversation-list'
import { GroupEmojiPicker } from '@/components/philharmonic/chat/group-emoji-picker'
import { GroupMessageBubble } from '@/components/philharmonic/chat/group-message-bubble'
import { MonitorCharts } from '@/components/philharmonic/dashboard/monitor-charts'
import { ScheduleTab } from '@/components/philharmonic/schedule/schedule-tab'
import { SettingsForm } from '@/components/settings/settings-form'
import { ComputerUse } from '@/components/settings/settings-form/computer-use'
import { General } from '@/components/settings/settings-form/generals'
import { PhilharmonicSettings } from '@/components/settings/settings-form/philharmonic'
import { WebAccessSettings } from '@/components/settings/settings-form/web-access'
import { SettingsSidebar } from '@/components/settings/settings-sidebar'
import { Button } from '@/components/ui/button'
import { SidebarProvider } from '@/components/ui/sidebar'
import { useChat } from '@/hooks/use-chat'
import { mapsKeyKeys } from '@/hooks/use-maps-key'
import { ChatDeletionConfirmationDialog } from '@/layouts/chat-layout/chat-deletion-confirmation-dialog'
import { SettingsLayout } from '@/layouts/settings-layout'
import { i18n, i18nReady } from '@/lib/i18n'
import { toBeDeletedChatAtom } from '@/stores/chat'
import type { AgentData } from '@/stores/philharmonic'

import { ApprovalsExample } from './approvals'
import {
  ChatTranscriptExample,
  ImageTranscriptExample
} from './chat-transcript'
import {
  InlineIllustrationExample,
  InteractiveCompositionExample,
  InteractiveDataExample,
  InteractiveUIInvalidExample,
  InteractiveUIExample,
  InteractiveIconsExample,
  SetOfMarkExample
} from './interactive-ui'
import { ReadingExample } from './reading'
const client = new QueryClient({
  defaultOptions: { queries: { retry: false } }
})

function MapItineraryExample() {
  return (
    <MapItineraryCard
      toolResult={{
        type: 'mapItinerary',
        title: 'Long trip',
        days: Array.from({ length: 15 }, (_, i) => ({
          label: `Day ${i + 1}`,
          places: [
            { name: `Stop ${i + 1}`, lat: 48.2, lng: 16.37, type: 'Museum' }
          ]
        }))
      }}
    />
  )
}

// Maps JS is blocked in the layout test. A cached fake key opens the real card without IPC.
if (location.search.includes('map-itinerary')) {
  client.setQueryData(mapsKeyKeys.forMask('fixture-key'), 'fixture-key')
}

function ChatDeletionExample() {
  const setDeleting = useSetAtom(toBeDeletedChatAtom)
  return (
    <main className="p-8">
      <Button
        onClick={() =>
          setDeleting({
            id: '00000000-0000-4000-8000-000000000001',
            title: 'Trip planning',
            createdAt: new Date(),
            favorite: false,
            provider: null,
            model: null,
            contextSnapshot: null
          })
        }
      >
        Delete trip chat
      </Button>
      <ChatDeletionConfirmationDialog />
    </main>
  )
}

function AppsDialogExample() {
  const [open, setOpen] = useState(true)
  return (
    <main className="bg-background h-screen">
      <AppsDialog open={open} onOpenChange={setOpen} />
    </main>
  )
}

function SearchAndAttachmentsExample() {
  const [active, setActive] = useState('atlas')
  const time = '2026-12-15T09:00:00Z'
  const { sendMessage } = useChat({
    id: '00000000-0000-4000-8000-000000000001',
    chatTitle: 'Attachment fixture',
    api: '/api/v1/chat',
    prepareBody: ({ id, messages, body }) => ({
      ...body,
      id,
      message: messages.at(-1),
      advancedTools: []
    })
  })
  return (
    <SidebarProvider>
      <div className="h-screen w-64 shrink-0">
        <ConversationList
          conversations={[
            { id: 'atlas', title: 'Atlas', note: 'Prototype' },
            { id: 'harbor', title: 'Harbor', note: 'Checkout regression' }
          ].map(({ id, title, note }) => ({
            id,
            title,
            icon: null,
            memberAgentIds: [],
            archived: false,
            createdAt: time,
            updatedAt: time,
            lastMessageAt: time,
            latestMessage: {
              role: 'user',
              content: note,
              createdAt: time,
              agentId: null
            }
          }))}
          agentsById={{}}
          activeId={active}
          activePage="chat"
          activeRunning={new URLSearchParams(location.search).has(
            'working-ody'
          )}
          onSelect={setActive}
          onCreate={() => setActive('new-group')}
          onDelete={() => {}}
          onRename={() => {}}
          onChangeIcon={async () => {}}
          onNavigateConfig={() => {}}
        />
      </div>
      <main className="flex min-w-0 flex-1 flex-col p-8">
        <output>{active}</output>
        <ChatComposer
          chatId="00000000-0000-4000-8000-000000000001"
          sendMessage={sendMessage}
        />
      </main>
    </SidebarProvider>
  )
}

function CodingRunExample() {
  const text = 'Updated checkout and verified the change.'
  const card: AgentCard = {
    kind: 'agent_card',
    sessionId: 'coding-fixture',
    agentId: 'coding-employee',
    runtime: 'codex',
    model: 'gpt-5.6-terra',
    projectName: 'Storefront',
    branch: 'fix/checkout-total',
    cwd: '/fixture/storefront',
    state: 'done',
    blocks: [text],
    pending: '',
    prompts: [],
    notices: [],
    denials: 0,
    error: null,
    continuedInTerminal: false,
    queued: false,
    steps: [
      {
        id: 'first',
        tool: 'Read',
        summary: '/fixture/storefront/README.md',
        status: 'ok'
      },
      ...Array.from({ length: 6 }, (_, i) => ({
        id: `read-${i}`,
        tool: 'Read',
        summary: `src/fixture-${i}.ts`,
        status: 'ok' as const
      })),
      {
        id: 'change',
        tool: 'Edit',
        summary: 'src/checkout.ts (+1)',
        status: 'ok',
        changes: [
          {
            path: '/fixture/storefront/src/checkout.ts',
            patch: '@@ -1 +1 @@\n-return subtotal\n+return subtotal + tax\n'
          },
          { path: 'tests/checkout.test.ts' }
        ]
      },
      {
        id: 'fail',
        tool: 'Edit',
        summary: 'src/denied.ts',
        status: 'error',
        changes: [{ path: 'src/denied.ts' }]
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
  return (
    <GroupMessageBubble
      bubble={{
        messageId: 'coding-run',
        agentId: card.agentId,
        role: 'employee',
        text,
        agentCard: card
      }}
      agentsById={{}}
      teamsById={{}}
    />
  )
}

// Real Settings controls, with example values isolated from the owner's app.
function ComputerUseExample() {
  const form = useForm<Settings>({
    defaultValues: {
      computerUse: {
        enabled: true,
        targetAllowlist: ['Notes', 'Calendar'],
        browser: { enabled: true, headed: false }
      }
    }
  })
  return (
    <div className="flex flex-col gap-8">
      <h1 className="text-xl font-semibold">Computer &amp; Browser Use</h1>
      <ComputerUse form={form} />
    </div>
  )
}

function IterationExample() {
  const form = useForm<Settings>({
    defaultValues: { agents: { philharmonic: {} } }
  })
  return (
    <div className="flex flex-col gap-8">
      <h1 className="text-xl font-semibold">Philharmonic</h1>
      <GroupMessageBubble
        bubble={{
          messageId: 'pm1',
          role: 'pm',
          text: 'The report is ready. Review `report.md` for the findings.',
          createdAt: '2026-11-21T08:00:00Z',
          conversationId: 'fixture'
        }}
        agentsById={{}}
        teamsById={{}}
      />
      <GroupMessageBubble
        bubble={{
          messageId: 'pm2',
          role: 'pm',
          text: 'The next step is to compare the results.',
          conversationId: 'fixture'
        }}
        continued
        agentsById={{}}
        teamsById={{}}
      />
      <GroupEmojiPicker saving={false} onSelect={() => {}} />
      <GroupComposer
        conversationId="fixture"
        onSend={() => {}}
        employees={
          [
            {
              id: 'a1',
              name: 'Avery',
              isActive: true,
              description: 'Research',
              avatarSeed: 'avery',
              avatarStyle: 'notionists',
              type: 'api'
            }
          ] as AgentData[]
        }
      />
      <MemoryRouter>
        <ChatComposer chatId="fixture" sendMessage={() => {}} />
      </MemoryRouter>
      <PhilharmonicSettings form={form} />
    </div>
  )
}

// Real General settings and navigation; the form is local to this fixture.
function ColorToneExample() {
  const form = useForm<Settings>({
    defaultValues: { colorTone: 'neutral', language: 'auto' }
  })
  return (
    <BrowserRouter>
      <SidebarProvider className="h-screen">
        <SettingsSidebar />
        <main className="bg-background text-foreground h-screen min-w-0 flex-1 overflow-auto px-12 py-16">
          <div className="mx-auto flex max-w-3xl flex-col gap-8">
            <h1 className="text-xl font-semibold">General</h1>
            <General form={form} />
            <div className="flex items-center gap-4">
              <Button>Save changes</Button>
              <Button variant="outline">Cancel</Button>
              <Button variant="link">Learn more</Button>
            </div>
            <div className="flex justify-end">
              <UserBubble
                text={
                  '> A quoted note\n\nCheck these notes against the [theme guide](https://ui.shadcn.com/docs/theming).'
                }
              />
            </div>
            <div data-tone-scope="neutral">
              <div data-tone-scope="tone">
                <GroupMessageBubble
                  bubble={{
                    messageId: 'color-tone-group',
                    role: 'user',
                    text: 'Check the same notes with the group.'
                  }}
                  agentsById={{}}
                  teamsById={{}}
                />
              </div>
            </div>
            <ChatComposer chatId="color-tone" sendMessage={() => {}} />
          </div>
        </main>
      </SidebarProvider>
    </BrowserRouter>
  )
}

const plans: PlanDto[] = ['completed', 'active', 'aborted'].map(
  (status, index) => ({
    id: String(index),
    conversationId: 'demo',
    summary: 'Example plan',
    status: status as PlanDto['status'],
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    steps: []
  })
)
void i18nReady.then(() =>
  createRoot(document.getElementById('root')!).render(
    <QueryClientProvider client={client}>
      <I18nextProvider i18n={i18n}>
        <ThemeProvider connected={false}>
          {new URLSearchParams(location.search).has(
            'search-and-attachments'
          ) ? (
            <MemoryRouter
              initialEntries={['/chat/00000000-0000-4000-8000-000000000001']}
            >
              <SearchAndAttachmentsExample />
            </MemoryRouter>
          ) : new URLSearchParams(location.search).has('chat-deletion') ? (
            <MemoryRouter>
              <ChatDeletionExample />
            </MemoryRouter>
          ) : new URLSearchParams(location.search).has('used-memories') ? (
            <MemoryRouter>
              <Routes>
                <Route path="/settings" element={<SettingsLayout />} />
                <Route
                  path="/"
                  element={
                    <main className="p-8">
                      <UsedMemories chatId="chat-fixture" runId="run-fixture" />
                    </main>
                  }
                />
              </Routes>
            </MemoryRouter>
          ) : new URLSearchParams(location.search).has('settings-search') ? (
            <BrowserRouter>
              <SettingsLayout />
            </BrowserRouter>
          ) : new URLSearchParams(location.search).has('scheduled') ? (
            <MemoryRouter>
              <div className="h-screen">
                <ScheduleTab
                  conversations={[]}
                  chats={[{ id: 'origin', title: 'Research' }]}
                />
              </div>
            </MemoryRouter>
          ) : new URLSearchParams(location.search).has('apps-dialog') ? (
            <MemoryRouter>
              <AppsDialogExample />
            </MemoryRouter>
          ) : location.search.includes('color-tone') ? (
            <ColorToneExample />
          ) : (
            <main className="bg-background text-foreground min-h-screen p-8">
              <div className="mx-auto max-w-3xl">
                {location.search.includes('map-itinerary') ? (
                  <MapItineraryExample />
                ) : location.search.includes('approvals') ? (
                  <ApprovalsExample client={client} />
                ) : location.search.includes('chat-transcript') ? (
                  <ChatTranscriptExample
                    long={location.search.includes('long')}
                    confirmation={location.search.includes('confirm')}
                  />
                ) : location.search.includes('image-transcript') ? (
                  <ImageTranscriptExample />
                ) : location.search.includes('reading') ? (
                  <ReadingExample />
                ) : location.search.includes('interactive-ui-invalid') ||
                  location.search.includes('interactive-ui-label-tone') ? (
                  <InteractiveUIInvalidExample />
                ) : location.search.includes('interactive-ui') ? (
                  <InteractiveUIExample />
                ) : location.search.includes('interactive-icons') ? (
                  <InteractiveIconsExample />
                ) : location.search.includes('interactive-data') ? (
                  <InteractiveDataExample />
                ) : location.search.includes('interactive-composition') ? (
                  <InteractiveCompositionExample />
                ) : location.search.includes('set-of-mark') ? (
                  <SetOfMarkExample />
                ) : location.search.includes('inline-illustration') ? (
                  <InlineIllustrationExample />
                ) : /tab=(?:personality|mcp-servers)/u.test(location.search) ? (
                  <BrowserRouter>
                    <SettingsForm />
                  </BrowserRouter>
                ) : location.search.includes('computer-use') ? (
                  <ComputerUseExample />
                ) : location.search.includes('iteration') ? (
                  <IterationExample />
                ) : location.search.includes('coding-run') ? (
                  <CodingRunExample />
                ) : location.search.includes('dashboard') ? (
                  <MonitorCharts
                    plans={location.search.includes('empty') ? [] : plans}
                  />
                ) : location.search.includes('workspace') ? (
                  <WorkspaceFilePreview
                    path="notes.md"
                    chatId="fixture-chat"
                    open
                    onOpenChange={() => {}}
                  />
                ) : location.search.includes('library-markdown') ? (
                  <div className="w-72">
                    <ReportThumbnail
                      item={{
                        kind: 'workspace-file',
                        chatId: 'fixture-chat',
                        path: 'notes.md',
                        artifactId: 'notes',
                        title: 'Notes',
                        chatTitle: 'Fixture',
                        runId: 'fixture-run',
                        toolCallId: '',
                        createdAt: ''
                      }}
                    />
                  </div>
                ) : location.search.includes('library') ? (
                  <LibraryPreview
                    chatId="fixture"
                    artifactId="fixture"
                    title="Library artifact"
                  />
                ) : location.search.includes('artifact') ? (
                  <ArtifactCard
                    chatId="fixture"
                    toolResult={{
                      type: 'artifact',
                      title: 'Untrusted source',
                      artifactId: 'fixture',
                      code: `import React, { useState } from 'react'
export default function Artifact() {
  const [count, setCount] = useState(0)
  let isolated = false
  try { void window.parent.document } catch { isolated = true }
  return <main><h1>Interactive artifact</h1><p>{isolated ? 'Parent isolated' : 'Unsafe parent'}</p><button onClick={() => setCount(count + 1)}>Count {count}</button></main>
}`
                    }}
                  />
                ) : (
                  <WebAccessSettings />
                )}
              </div>
            </main>
          )}
        </ThemeProvider>
      </I18nextProvider>
    </QueryClientProvider>
  )
)
