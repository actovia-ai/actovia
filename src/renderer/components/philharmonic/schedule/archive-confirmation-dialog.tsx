import { TEST_IDS } from '@actovia/shared/constants/test-ids'
import { useTranslation } from 'react-i18next'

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

export function ArchiveConfirmationDialog({
  open,
  title,
  archiving,
  onOpenChange,
  onConfirm
}: {
  open: boolean
  title?: string
  archiving: boolean
  onOpenChange: (open: boolean) => void
  onConfirm: () => void
}) {
  const { t } = useTranslation(['philharmonic', 'common'])

  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      <AlertDialogContent data-testid={TEST_IDS.schedule.archiveDialog}>
        <AlertDialogHeader>
          <AlertDialogTitle>
            {t('schedule.manage.archiveConfirmTitle')}
          </AlertDialogTitle>
          <AlertDialogDescription>
            {t('schedule.manage.archiveConfirmDescription', { title })}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={archiving}>
            {t('common:action.cancel')}
          </AlertDialogCancel>
          <AlertDialogAction
            data-testid={TEST_IDS.schedule.archiveConfirmButton}
            className="bg-destructive hover:bg-destructive/90"
            disabled={archiving}
            onClick={onConfirm}
          >
            {t('schedule.manage.archiveConfirm')}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}
