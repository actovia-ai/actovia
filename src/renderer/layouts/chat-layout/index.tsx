import type { CSSProperties } from 'react'
import { Outlet, useMatch } from 'react-router'

import { HeaderSidebarTrigger } from '@/components/app/update-ready'
import {
  WindowDragStrip,
  WindowToolbar
} from '@/components/app/window-drag-region'
import { ChatHeader } from '@/components/chat/header/chat-header'
import { HistoryArrows } from '@/components/chat/header/history-arrows'
import { ChatPanel } from '@/components/chat/panel/chat-panel'
import { DeepResearchProcess } from '@/components/deep-research'
import {
  SidebarInset,
  SidebarProvider,
  useSidebar
} from '@/components/ui/sidebar'
import { Toaster } from '@/components/ui/toast'
import { useKeyboardShortcuts } from '@/hooks/use-keyboard-shortcuts'
import { useRouteHistoryRecorder } from '@/hooks/use-route-history'
import { ResizableSidebarShell } from '@/layouts/shared/resizable-sidebar'
import { HAS_MAC_TRAFFIC_LIGHTS } from '@/lib/platform'

import { AppSidebar } from './app-sidebar'
import { ChatDeletionConfirmationDialog } from './chat-deletion-confirmation-dialog'
import { RenameChatDialog } from './rename-chat-dialog'
import { SearchDialog } from './search-dialog'

function ContentHeader({ chat }: { chat: boolean }) {
  const { open } = useSidebar()
  if (!chat && open) return <WindowDragStrip className="z-10" />
  return (
    <WindowToolbar
      reserveTrafficLights={!open}
      className={
        chat
          ? 'bg-card/70 absolute inset-x-0 top-0 z-30 backdrop-blur-xl'
          : 'relative z-30'
      }
    >
      {!open && (
        <>
          <HeaderSidebarTrigger />
          <HistoryArrows />
        </>
      )}
      {chat && <ChatHeader />}
    </WindowToolbar>
  )
}

function InsertedSidebar() {
  const chat = useMatch('/chat/:id') !== null
  const { open } = useSidebar()
  return (
    <SidebarInset
      className="relative flex h-full min-w-0 flex-col overflow-hidden"
      style={
        {
          '--chat-header-inset': chat ? '2.75rem' : '0rem',
          '--window-drag-inset':
            !chat && open && HAS_MAC_TRAFFIC_LIGHTS ? '2.75rem' : '0rem'
        } as CSSProperties
      }
    >
      <ContentHeader chat={chat} />
      <Outlet />
      <Toaster />
      <SearchDialog />
      <RenameChatDialog />
      <ChatDeletionConfirmationDialog />
    </SidebarInset>
  )
}

function ChatWorkspace() {
  return (
    <ResizableSidebarShell id="chat" sidebar={<AppSidebar />}>
      <InsertedSidebar />
    </ResizableSidebarShell>
  )
}

export function Layout() {
  // The pages shown, for the header's arrows; and the central keyboard
  // shortcuts (Mod+N, Mod+W, Mod+[, Mod+], Mod+,, Mod+Shift+F, Escape, etc.).
  useRouteHistoryRecorder()
  useKeyboardShortcuts()

  return (
    <SidebarProvider className="h-screen overflow-hidden">
      <ChatWorkspace />
      <DeepResearchProcess />
      <ChatPanel />
    </SidebarProvider>
  )
}
