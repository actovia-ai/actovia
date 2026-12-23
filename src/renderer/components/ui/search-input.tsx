import { Cancel01Icon, SearchIcon } from '@hugeicons/core-free-icons'
import { HugeiconsIcon } from '@hugeicons/react'
import { cn } from 'cn'
import type { ComponentProps, ReactNode } from 'react'
import { useTranslation } from 'react-i18next'

import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput
} from '@/components/ui/input-group'

type SearchInputProps = Omit<
  ComponentProps<'input'>,
  'type' | 'value' | 'defaultValue' | 'onChange'
> & {
  value: string
  onValueChange: (value: string) => void
  focusRing?: boolean
  emptyAddon?: ReactNode
}

export function SearchClearButton({ onClear }: { onClear: () => void }) {
  const { t } = useTranslation('common')

  return (
    <InputGroupAddon align="inline-end">
      <InputGroupButton
        size="icon-xs"
        className="text-muted-foreground"
        aria-label={t('action.clearSearch')}
        onKeyDown={(event) => {
          if (event.key === 'Enter' || event.key === ' ')
            event.stopPropagation()
        }}
        onClick={(event) => {
          event.currentTarget
            .closest('[data-slot="input-group"]')
            ?.querySelector('input')
            ?.focus()
          onClear()
        }}
      >
        <HugeiconsIcon icon={Cancel01Icon} strokeWidth={2} />
      </InputGroupButton>
    </InputGroupAddon>
  )
}

export function SearchInput({
  value,
  onValueChange,
  className,
  focusRing,
  emptyAddon,
  onKeyDown,
  disabled,
  readOnly,
  ...props
}: SearchInputProps) {
  const canClear = !!value && !disabled && !readOnly

  return (
    <InputGroup
      className={cn(
        'h-7 rounded-full border-transparent bg-control',
        className
      )}
      focusRing={focusRing}
    >
      <InputGroupAddon aria-hidden="true">
        <HugeiconsIcon icon={SearchIcon} />
      </InputGroupAddon>
      <InputGroupInput
        {...props}
        type="search"
        className="appearance-none [&::-webkit-search-cancel-button]:hidden"
        value={value}
        disabled={disabled}
        readOnly={readOnly}
        onChange={(event) => onValueChange(event.currentTarget.value)}
        onKeyDown={(event) => {
          onKeyDown?.(event)
          if (
            !event.defaultPrevented &&
            !event.nativeEvent.isComposing &&
            event.key === 'Escape' &&
            canClear
          ) {
            event.preventDefault()
            onValueChange('')
          }
        }}
      />
      {canClear ? (
        <SearchClearButton onClear={() => onValueChange('')} />
      ) : (
        emptyAddon && (
          <InputGroupAddon align="inline-end">{emptyAddon}</InputGroupAddon>
        )
      )}
    </InputGroup>
  )
}
