import { HugeiconsIcon, type IconSvgElement } from '@hugeicons/react'
import type React from 'react'

import { Alert, AlertDescription } from '@/components/ui/alert'
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle
} from '@/components/ui/empty'
import { cn } from '@/lib/utils'

/**
 * The pieces every Settings page is put together from, on top of
 * `SettingsSection` / `SettingsRow` (settings-row.tsx). A page reads top to
 * bottom: an intro or a notice, the primary action, the content sections, and
 * anything destructive last, in a section of its own.
 */

// ─── Motion ───────────────────────────────────────────────────────────────────

// The entrances are app-wide (`@/lib/motion`); re-exported here so the
// Settings pages keep importing them from the kit.
export { ENTER, ENTER_UP, PAGE_ENTER, staggerDelay } from '@/lib/motion'

// ─── Building blocks ──────────────────────────────────────────────────────────

export function IconTile({
  className,
  children
}: {
  className?: string
  children: React.ReactNode
}) {
  return (
    <div
      className={cn(
        'bg-muted text-foreground flex size-8 shrink-0 items-center justify-center rounded-md [&_svg]:size-5',
        className
      )}
    >
      {children}
    </div>
  )
}

/** The number of a step in a short procedure — pairing, a quick start. */
export function StepBadge({ children }: { children: React.ReactNode }) {
  return (
    <span
      aria-hidden
      className="bg-primary text-primary-foreground flex size-6 shrink-0 items-center justify-center rounded-full text-xs font-semibold tabular-nums"
    >
      {children}
    </span>
  )
}

/**
 * What the page is for, in muted prose under its title — possibly several
 * sentences, bold phrases, `code`, a link, a list. Explanation is not a
 * warning, so it gets no box; `SettingsNotice` is for the caveat that is.
 */
export function SettingsIntro({
  className,
  children
}: {
  className?: string
  children: React.ReactNode
}) {
  return (
    <div
      className={cn(
        'text-muted-foreground [&_strong]:text-foreground -mt-4 flex flex-col gap-2 text-sm leading-relaxed text-pretty select-none [&_a]:text-primary-ink [&_a]:no-underline [&_code]:font-mono [&_code]:text-ui [&_strong]:font-medium [&_ul]:flex [&_ul]:list-disc [&_ul]:flex-col [&_ul]:gap-1 [&_ul]:pl-4',
        className
      )}
    >
      {children}
    </div>
  )
}

/**
 * A caveat the user has to heed for the thing in front of them to work (a
 * step's precondition, a missing key) — an `Alert`. Not for describing a page.
 */
export function SettingsNotice({
  icon: Icon,
  className,
  style,
  children
}: {
  icon: IconSvgElement
  className?: string
  style?: React.CSSProperties
  children: React.ReactNode
}) {
  return (
    <Alert className={className} style={style}>
      <HugeiconsIcon icon={Icon} />
      <AlertDescription>{children}</AlertDescription>
    </Alert>
  )
}

/**
 * An empty list, as the one child of a `SettingsSection` card (the wrapper
 * takes the card's row padding, so `Empty` keeps its own).
 */
export function SettingsEmpty({
  icon: Icon,
  title,
  description,
  children
}: {
  icon: IconSvgElement
  title: string
  description?: React.ReactNode
  children?: React.ReactNode
}) {
  return (
    <div>
      <Empty className="p-4">
        <EmptyHeader>
          <EmptyMedia variant="icon">
            <HugeiconsIcon icon={Icon} />
          </EmptyMedia>
          <EmptyTitle className="text-base">{title}</EmptyTitle>
          {description && <EmptyDescription>{description}</EmptyDescription>}
        </EmptyHeader>
        {children}
      </Empty>
    </div>
  )
}

/**
 * A thing in a list — a device, a server, a backup: icon tile, a name, one
 * line of what is worth knowing about it, and its actions on the right. Also
 * the shape of a page's primary action ("Connect an iPhone or iPad").
 */
export function SettingsItem({
  icon,
  title,
  description,
  actions,
  wrapActions,
  className,
  style,
  children,
  ...props
}: {
  /** Only when it means something (a device, a server) — never a decoration. */
  icon?: React.ReactNode
  title: React.ReactNode
  description?: React.ReactNode
  actions?: React.ReactNode
  wrapActions?: boolean
  children?: React.ReactNode
} & Omit<React.ComponentProps<'div'>, 'title'>) {
  return (
    <div
      className={cn(
        'flex flex-col gap-3',
        wrapActions && '@container',
        className
      )}
      style={style}
      {...props}
    >
      <div
        className={cn(
          'flex items-center gap-3.5',
          wrapActions && 'flex-wrap @sm:flex-nowrap'
        )}
      >
        {icon && <IconTile>{icon}</IconTile>}
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <div className="flex min-w-0 items-center gap-2 text-sm font-medium">
            {title}
          </div>
          {description && (
            <div className="text-muted-foreground min-w-0 text-sm">
              {description}
            </div>
          )}
        </div>
        {actions && (
          <div
            className={cn(
              'flex shrink-0 items-center gap-2',
              wrapActions && 'basis-full @sm:basis-auto'
            )}
          >
            {actions}
          </div>
        )}
      </div>
      {children}
    </div>
  )
}

/**
 * A button label that changes with state ("Copy link" → "Copied"). Every label
 * shares one grid cell, so the button keeps the widest one's width (nothing
 * beside it jumps) and the swap is a crossfade — the blur hides the moment two
 * are on screen.
 */
export function SwapLabel({
  active,
  labels
}: {
  active: string
  labels: Record<string, React.ReactNode>
}) {
  return (
    <span className="grid *:col-start-1 *:row-start-1 *:flex *:items-center *:justify-center *:gap-1.5 *:transition-[opacity,filter] *:duration-200">
      {Object.entries(labels).map(([key, label]) => (
        <span
          key={key}
          aria-hidden={key !== active}
          className={cn(key !== active && 'opacity-0 blur-[2px]')}
        >
          {label}
        </span>
      ))}
    </span>
  )
}
