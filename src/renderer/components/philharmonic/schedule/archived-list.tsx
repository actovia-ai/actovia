import { useQuery } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'

import { Button } from '@/components/ui/button'
import { ScrollArea } from '@/components/ui/scroll-area'
import { Spinner } from '@/components/ui/spinner'
import { useFormat } from '@/lib/format'
import { getArchivedTasks } from '@/services/philharmonic-tasks'

import { TaskCard } from './task-card'
import { taskOriginId } from './task-origin'

export function ArchivedList({
  conversationsById,
  onRestore,
  restoringId
}: {
  conversationsById: Record<string, { title: string }>
  onRestore: (id: string) => void
  restoringId: string | null
}) {
  const { t } = useTranslation(['philharmonic', 'common'])
  const { dateTime } = useFormat()
  const archive = useQuery({
    queryKey: ['scheduled-tasks', 'archived'],
    queryFn: getArchivedTasks,
    refetchOnMount: 'always',
    refetchInterval: 30_000
  })
  if (!archive.data?.length) {
    return (
      <div className="text-muted-foreground flex h-full flex-col items-center justify-center gap-3 px-6 text-center text-sm">
        {archive.isPending ? (
          <Spinner />
        ) : archive.isError ? (
          <>
            <p>{t('schedule.archive.loadFailed')}</p>
            <Button onClick={() => void archive.refetch()}>
              {t('common:action.retry')}
            </Button>
          </>
        ) : (
          t('schedule.archive.empty')
        )}
      </div>
    )
  }
  return (
    <ScrollArea className="h-full">
      <div className="mx-auto max-w-2xl space-y-2 px-4 py-3">
        {archive.data.map((task) => {
          const origin = conversationsById[taskOriginId(task)]
          return (
            <TaskCard
              key={task.id}
              task={task}
              originExists={Boolean(origin)}
              groupTitle={origin?.title ?? t('schedule.unknownGroup')}
              subtitle={t('schedule.archive.at', {
                time: dateTime(new Date(task.updatedAt))
              })}
              onRestore={onRestore}
              restoring={restoringId === task.id}
            />
          )
        })}
      </div>
    </ScrollArea>
  )
}
