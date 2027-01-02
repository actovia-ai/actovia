import { TEST_IDS } from '@actovia/shared/constants/test-ids'
import { QuillWrite02Icon } from '@hugeicons/core-free-icons'
import { useTranslation } from 'react-i18next'

import { HeaderButton } from '@/components/chat/header/header-button'
import { TooltipProvider } from '@/components/ui/tooltip'

/** Keep creation available in the title bar when the sidebar footer is hidden. */
export function NewGroupButton({ onCreate }: { onCreate: () => void }) {
  const { t } = useTranslation('philharmonic')
  return (
    <TooltipProvider>
      <HeaderButton
        label={t('chat.conversationList.newGroupMenuItem')}
        icon={QuillWrite02Icon}
        onClick={onCreate}
        testId={TEST_IDS.philharmonic.newGroup}
      />
    </TooltipProvider>
  )
}
