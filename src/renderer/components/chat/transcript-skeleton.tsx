import { useTranslation } from 'react-i18next'

import { Skeleton } from '@/components/ui/skeleton'
import { cn } from '@/lib/utils'

/** Line widths of an answer's paragraph, so the shapes read as text. */
const ANSWER = ['w-full', 'w-11/12', 'w-4/5', 'w-2/3']

/**
 * What a chat shows while its first page loads (spec 2026-10-01 §D): the
 * shape of a conversation — a question, an answer — in the reading column,
 * so even a cold first page has a visible frame while history is read.
 * Older pages leave the transcript mounted and never use this skeleton.
 */
export function TranscriptSkeleton() {
  const { t } = useTranslation('chat')
  return (
    <div
      role="status"
      aria-label={t('history.loading')}
      className="flex min-h-0 flex-1 flex-col items-center overflow-hidden px-6 pt-[calc(1rem+var(--chat-header-inset,0rem))]"
    >
      <div className="flex w-full max-w-(--chat-measure) flex-col gap-10">
        {[0, 1].map((turn) => (
          <div key={turn} className="flex flex-col gap-6">
            <Skeleton className="h-10 w-2/5 self-end rounded-br-sm" />
            <div className="flex flex-col gap-2.5">
              {ANSWER.map((width) => (
                <Skeleton
                  key={width}
                  className={cn('h-3.5 rounded-md', width)}
                />
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}
