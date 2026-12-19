import { useQuery } from '@tanstack/react-query'
import { useAtom, useSetAtom } from 'jotai'
import { useState } from 'react'
import { Trans, useTranslation } from 'react-i18next'
import { useParams } from 'react-router'

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle
} from '@/components/ui/alert-dialog'
import { Button } from '@/components/ui/button'
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group'
import { useDeleteChat } from '@/hooks/use-chat-history'
import { without } from '@/lib/route-history'
import { getLinkedMemories } from '@/services/chat'
import { toBeDeletedChatAtom } from '@/stores/chat'
import { historyAtom } from '@/stores/history'

export function ChatDeletionConfirmationDialog() {
  const { t } = useTranslation(['common', 'chat'])
  const { id } = useParams<{ id: string }>()
  const [toBeDeletedChat, setToBeDeletedChat] = useAtom(toBeDeletedChatAtom)
  const setHistory = useSetAtom(historyAtom)
  const { mutateAsync: deleteChat, isPending: deleting } = useDeleteChat()
  const chatId = toBeDeletedChat?.id ?? ''
  const [selection, setSelection] = useState<{
    chatId: string
    value: 'keep' | 'delete'
  }>()
  const choice = selection?.chatId === chatId ? selection.value : 'keep'
  const linked = useQuery({
    queryKey: ['memory', 'linked', chatId],
    queryFn: () => getLinkedMemories(chatId),
    enabled: Boolean(chatId),
    staleTime: 0,
    refetchOnMount: 'always'
  })
  const shared = linked.data?.filter((memory) => memory.shared).length ?? 0

  return (
    <AlertDialog
      open={toBeDeletedChat !== undefined}
      onOpenChange={() => {
        setSelection(undefined)
        setToBeDeletedChat(undefined)
      }}
    >
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>
            {t('chat:sidebar.deleteDialog.title')}
          </AlertDialogTitle>
          <AlertDialogDescription>
            <Trans
              ns="chat"
              i18nKey="sidebar.deleteDialog.description"
              values={{ title: toBeDeletedChat?.title }}
            />
          </AlertDialogDescription>
        </AlertDialogHeader>
        {linked.isFetching && (
          <p className="text-muted-foreground text-sm">{t('state.loading')}</p>
        )}
        {linked.isError && (
          <div className="text-muted-foreground space-y-2 text-sm">
            <p>{t('chat:sidebar.deleteDialog.linkedMemoryLoadFailed')}</p>
            <Button
              variant="outline"
              size="sm"
              onClick={() => void linked.refetch()}
            >
              {t('action.retry')}
            </Button>
          </div>
        )}
        {!!linked.data?.length && !linked.isError && !linked.isFetching && (
          <div className="space-y-3 rounded-lg border p-3 text-sm">
            <p className="font-medium">
              {t('chat:sidebar.deleteDialog.linkedMemories', {
                count: linked.data.length
              })}
            </p>
            <p className="text-muted-foreground line-clamp-2 text-xs">
              {linked.data
                .slice(0, 3)
                .map((memory) => memory.key)
                .join(' · ')}
              {linked.data.length > 3 ? '…' : ''}
            </p>
            <RadioGroup
              value={choice}
              onValueChange={(value) =>
                setSelection({
                  chatId,
                  value: value === 'delete' ? 'delete' : 'keep'
                })
              }
              aria-label={t('chat:sidebar.deleteDialog.linkedMemories', {
                count: linked.data.length
              })}
            >
              <label className="flex items-center gap-2">
                <RadioGroupItem value="keep" />
                {t('chat:sidebar.deleteDialog.keepMemories')}
              </label>
              <label className="flex items-center gap-2">
                <RadioGroupItem value="delete" />
                {t('chat:sidebar.deleteDialog.deleteMemories')}
              </label>
            </RadioGroup>
            {choice === 'delete' && shared > 0 && (
              <p className="text-muted-foreground text-xs">
                {t('chat:sidebar.deleteDialog.sharedMemories', {
                  count: shared
                })}
              </p>
            )}
          </div>
        )}
        <AlertDialogFooter>
          <AlertDialogCancel>{t('action.cancel')}</AlertDialogCancel>
          <AlertDialogAction
            className="bg-destructive hover:bg-destructive/90"
            disabled={deleting || linked.isFetching}
            onClick={async () => {
              if (!toBeDeletedChat) return
              try {
                await deleteChat({
                  chat: toBeDeletedChat,
                  currentId: id,
                  deleteMemories:
                    choice === 'delete' &&
                    !!linked.data?.length &&
                    !linked.isError
                })
              } catch {
                // Already reported and toasted by the mutation cache; the
                // dialog stays open.
                return
              }
              // The deleted chat's pages leave the header's history: `←` must
              // never lead back to it.
              setHistory((history) =>
                without(history, `/chat/${toBeDeletedChat.id}`)
              )
              setToBeDeletedChat(undefined)
              setSelection(undefined)
            }}
          >
            {t('action.delete')}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}
