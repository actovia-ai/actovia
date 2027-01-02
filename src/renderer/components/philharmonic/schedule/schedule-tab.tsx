import { TEST_IDS } from '@actovia/shared/constants/test-ids'
import type { SendMessageOptions } from '@actovia/shared/types/chat'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useSetAtom } from 'jotai'
import { useCallback, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router'

import MultimodalInput from '@/components/chat/composer/composer'
import { Button } from '@/components/ui/button'
import { Spinner } from '@/components/ui/spinner'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { toast } from '@/components/ui/toast'
import {
  cancelScheduledTask,
  getRecurringTasks,
  getUpcomingTasks,
  restoreScheduledTask
} from '@/services/philharmonic-tasks'
import { advancedToolsAtom, attachmentAtom } from '@/stores/chat'
import {
  chatInputAtom,
  chatQuoteAtom,
  pendingChatSendAtom
} from '@/stores/input'
import type { ConversationData, TaskData } from '@/stores/philharmonic'

import { ArchiveConfirmationDialog } from './archive-confirmation-dialog'
import { ArchivedList } from './archived-list'
import { RecurringList } from './recurring-list'
import { ScheduleEmptyState } from './schedule-empty-state'
import { UpcomingList } from './upcoming-list'

export function ScheduleTab({
  conversations,
  chats
}: {
  conversations: ConversationData[]
  chats: Array<{ id: string; title: string }>
}) {
  const { t } = useTranslation(['philharmonic', 'common'])
  const queryClient = useQueryClient()
  const navigate = useNavigate()
  const setInput = useSetAtom(chatInputAtom)
  const setPendingSend = useSetAtom(pendingChatSendAtom)
  const setTools = useSetAtom(advancedToolsAtom)
  const setAttachments = useSetAtom(attachmentAtom)
  const setQuote = useSetAtom(chatQuoteAtom)
  const upcomingQuery = useQuery({
    queryKey: ['scheduled-tasks', 'upcoming'],
    queryFn: getUpcomingTasks,
    refetchInterval: 30_000,
    refetchOnWindowFocus: true
  })
  const recurringQuery = useQuery({
    queryKey: ['scheduled-tasks', 'recurring'],
    queryFn: getRecurringTasks,
    refetchInterval: 30_000,
    refetchOnWindowFocus: true
  })
  const upcoming = upcomingQuery.data ?? []
  const recurring = recurringQuery.data ?? []
  const [cancellingId, setCancellingId] = useState<string | null>(null)
  const [restoringId, setRestoringId] = useState<string | null>(null)
  const [taskToArchive, setTaskToArchive] = useState<TaskData | null>(null)

  const conversationsById = useMemo(
    () =>
      Object.fromEntries([...conversations, ...chats].map((c) => [c.id, c])),
    [conversations, chats]
  )

  const startChat = (task: TaskData) => {
    const chatId =
      typeof task?.input?.chatId === 'string' ? task.input.chatId : null
    const originExists = chatId && chats.some((chat) => chat.id === chatId)
    setTools([])
    setAttachments(undefined)
    setQuote(null)
    setInput(
      t('schedule.manage.editPrompt', {
        task: JSON.stringify({
          id: task.id,
          title: task.title,
          description: task.description,
          endsAt: task.input?.endsAt,
          cronExpression: task.cronExpression,
          runAt: task.runAt
        })
      })
    )
    void navigate(originExists ? `/chat/${chatId}` : '/')
  }

  const handleCancel = useCallback(
    async (id: string): Promise<boolean> => {
      setCancellingId(id)
      try {
        await cancelScheduledTask(id)
        await queryClient.cancelQueries({ queryKey: ['scheduled-tasks'] })
        for (const kind of ['upcoming', 'recurring'])
          queryClient.setQueryData<TaskData[]>(
            ['scheduled-tasks', kind],
            (rows) => rows?.filter((task) => task.id !== id)
          )
        void queryClient.invalidateQueries({ queryKey: ['scheduled-tasks'] })
        toast.add({ type: 'success', title: t('schedule.toast.taskCancelled') })
        return true
      } catch (err) {
        toast.add({
          type: 'error',
          title: t('schedule.toast.cancelTaskFailed'),
          description: err instanceof Error ? err.message : String(err)
        })
        return false
      } finally {
        setCancellingId(null)
      }
    },
    [t, queryClient]
  )

  const requestCancel = useCallback(
    (id: string) => {
      const task = [...upcoming, ...recurring].find((item) => item.id === id)
      if (task) setTaskToArchive(task)
    },
    [upcoming, recurring]
  )

  const handleRestore = useCallback(
    async (id: string) => {
      setRestoringId(id)
      try {
        await restoreScheduledTask(id)
        void queryClient.invalidateQueries({ queryKey: ['scheduled-tasks'] })
        toast.add({ type: 'success', title: t('schedule.toast.taskRestored') })
      } catch (err) {
        toast.add({
          type: 'error',
          title: t('schedule.toast.restoreTaskFailed'),
          description: err instanceof Error ? err.message : String(err)
        })
      } finally {
        setRestoringId(null)
      }
    },
    [t, queryClient]
  )

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="mx-auto flex w-full max-w-3xl items-start justify-between gap-4 px-6 pt-[max(1.5rem,var(--window-drag-inset,0rem))] pb-3">
        <div>
          <h1 className="text-2xl font-medium tracking-tight">
            {t('schedule.page.title')}
          </h1>
          <p className="text-muted-foreground mt-1 text-sm">
            {t('schedule.page.description')}
          </p>
          <p className="text-muted-foreground mt-3 text-xs">
            {t('schedule.page.localOnly')}
          </p>
        </div>
      </div>
      {upcomingQuery.isPending || recurringQuery.isPending ? (
        <div className="flex flex-1 items-center justify-center">
          <Spinner />
        </div>
      ) : upcomingQuery.isError || recurringQuery.isError ? (
        <div className="m-auto flex flex-col items-center gap-3 px-6 text-center">
          <p>{t('schedule.toast.loadUpcomingFailed')}</p>
          <Button
            onClick={() => {
              void upcomingQuery.refetch()
              void recurringQuery.refetch()
            }}
          >
            {t('common:action.retry')}
          </Button>
        </div>
      ) : (
        <Tabs
          defaultValue={
            upcoming.length === 0 && recurring.length > 0
              ? 'recurring'
              : 'upcoming'
          }
          className="flex min-h-0 flex-1 flex-col"
        >
          <TabsList
            data-testid={TEST_IDS.schedule.tab}
            className="mx-auto mt-3 w-fit shrink-0"
          >
            <TabsTrigger value="upcoming">
              {t('schedule.tab.upcomingTrigger')}
            </TabsTrigger>
            <TabsTrigger value="recurring">
              {t('schedule.tab.recurringTrigger')}
            </TabsTrigger>
            <TabsTrigger value="archived">
              {t('schedule.tab.archivedTrigger')}
            </TabsTrigger>
          </TabsList>
          <TabsContent value="upcoming" className="min-h-0 flex-1">
            <UpcomingList
              tasks={upcoming}
              conversationsById={conversationsById}
              cancellingId={cancellingId}
              onCancel={requestCancel}
              onEdit={startChat}
              emptyState={<ScheduleEmptyState />}
            />
          </TabsContent>
          <TabsContent value="recurring" className="min-h-0 flex-1">
            <RecurringList
              tasks={recurring}
              conversationsById={conversationsById}
              cancellingId={cancellingId}
              onCancel={requestCancel}
              onEdit={startChat}
              emptyState={<ScheduleEmptyState />}
            />
          </TabsContent>
          <TabsContent value="archived" className="min-h-0 flex-1">
            <ArchivedList
              conversationsById={conversationsById}
              onRestore={handleRestore}
              restoringId={restoringId}
            />
          </TabsContent>
        </Tabs>
      )}
      <div
        data-testid={TEST_IDS.schedule.composer}
        className="shrink-0 pt-3 pb-8"
      >
        <MultimodalInput
          chatId="scheduled-draft"
          mode="draft"
          placeholder={t('schedule.composer.placeholder')}
          sendMessage={async (message: SendMessageOptions) => {
            setTools([])
            setQuote(null)
            setPendingSend({
              ...message,
              text: t('schedule.composer.requestPrompt', {
                request: message.text?.trim() ?? ''
              })
            })
            await navigate('/')
          }}
        />
      </div>
      <ArchiveConfirmationDialog
        open={taskToArchive !== null}
        title={taskToArchive?.title}
        archiving={cancellingId !== null}
        onOpenChange={(open) => {
          if (!open && !cancellingId) setTaskToArchive(null)
        }}
        onConfirm={async () => {
          if (taskToArchive && (await handleCancel(taskToArchive.id)))
            setTaskToArchive(null)
        }}
      />
    </div>
  )
}
