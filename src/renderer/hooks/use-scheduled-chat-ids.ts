import { useQuery } from '@tanstack/react-query'
import { useMemo } from 'react'

import {
  getRecurringTasks,
  getUpcomingTasks
} from '@/services/philharmonic-tasks'

export function useScheduledChatIds(enabled: boolean) {
  const upcoming = useQuery({
    queryKey: ['scheduled-tasks', 'upcoming'],
    queryFn: getUpcomingTasks,
    enabled,
    refetchInterval: 30_000
  })
  const recurring = useQuery({
    queryKey: ['scheduled-tasks', 'recurring'],
    queryFn: getRecurringTasks,
    enabled,
    refetchInterval: 30_000
  })

  return useMemo(
    () =>
      new Set(
        [...(upcoming.data ?? []), ...(recurring.data ?? [])]
          .filter((task) => task.input?.kind === 'chat-schedule')
          .map((task) => task.input?.chatId)
          .filter((chatId): chatId is string => typeof chatId === 'string')
      ),
    [upcoming.data, recurring.data]
  )
}
