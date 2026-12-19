import { CHAT_FILE_MAX_COUNT } from '@actovia/shared/types/chat'
import { useStore } from 'jotai'
import { useTranslation } from 'react-i18next'

import { toast } from '@/components/ui/toast'
import {
  chatAttachmentMime,
  prepareChatAttachment
} from '@/lib/prepare-chat-attachment'
import { attachmentAtom, attachmentUploadsAtom } from '@/stores/chat'

export function useUpload() {
  const { t } = useTranslation('chat')
  const store = useStore()

  const uploadFile = async (files: File[], cleanup?: () => void) => {
    const currentFiles =
      store
        .get(attachmentAtom)
        ?.filter((file) => !file.contentType.startsWith('image/')).length ?? 0
    let available = Math.max(
      0,
      CHAT_FILE_MAX_COUNT - currentFiles - store.get(attachmentUploadsAtom)
    )
    const failed: string[] = []
    const batch = files.filter((file) => {
      if (chatAttachmentMime(file).startsWith('image/')) return true
      if (available === 0) {
        failed.push(file.name)
        return false
      }
      available--
      return true
    })
    store.set(attachmentUploadsAtom, (current) => current + batch.length)
    try {
      const results = await Promise.allSettled(batch.map(prepareChatAttachment))
      const ready = results.flatMap((result) =>
        result.status === 'fulfilled' ? [result.value] : []
      )
      if (ready.length)
        store.set(attachmentAtom, (prev) => [...(prev ?? []), ...ready])
      failed.push(
        ...results.flatMap((result, i) =>
          result.status === 'rejected' ? [batch[i].name] : []
        )
      )
      if (failed.length)
        toast.add({
          type: 'error',
          title: t('upload.failedTitle'),
          description: failed.join(', ')
        })
    } finally {
      store.set(attachmentUploadsAtom, (current) => current - batch.length)
      if (typeof cleanup === 'function') {
        cleanup()
      }
    }
  }

  return { uploadFile }
}
