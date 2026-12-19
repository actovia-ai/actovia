import { Cancel01Icon, File01Icon } from '@hugeicons/core-free-icons'
import { HugeiconsIcon } from '@hugeicons/react'
import { useAtom, useAtomValue } from 'jotai'
import { useTranslation } from 'react-i18next'

import { Spinner } from '@/components/ui/spinner'
import { attachmentAtom, attachmentUploadsAtom } from '@/stores/chat'

export function FilePreview() {
  const { t } = useTranslation('common')
  const [attachments, setAttachments] = useAtom(attachmentAtom)
  const preparing = useAtomValue(attachmentUploadsAtom) > 0
  if (!attachments?.length && !preparing) return null

  return (
    <section className="m-2 mt-4 flex flex-wrap items-center gap-3 select-none">
      {attachments?.map((attachment, idx) => (
        <div className="group relative max-w-full min-w-0" key={idx}>
          <button
            type="button"
            aria-label={`${t('action.delete')} · ${attachment.name}`}
            className="border-background bg-foreground text-background absolute -top-2 -right-2 z-10 rounded-full border-3 p-0.75"
            onClick={() =>
              setAttachments((items) => items?.filter((_, i) => i !== idx))
            }
          >
            <HugeiconsIcon
              icon={Cancel01Icon}
              className="size-2.5"
              strokeWidth={2.5}
            />
          </button>
          {attachment.contentType.startsWith('image/') ? (
            <img
              src={attachment.url}
              alt={attachment.name}
              className="size-14 rounded-xl object-cover"
            />
          ) : (
            <span
              className="bg-muted flex h-14 max-w-56 min-w-0 items-center gap-2 rounded-xl px-3 text-xs"
              title={attachment.name}
            >
              <HugeiconsIcon
                icon={File01Icon}
                className="text-muted-foreground size-4 shrink-0"
              />
              <span className="truncate">{attachment.name}</span>
            </span>
          )}
        </div>
      ))}
      {preparing && <Spinner className="m-2" />}
    </section>
  )
}
