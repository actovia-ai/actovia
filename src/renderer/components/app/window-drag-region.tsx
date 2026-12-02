import type { ComponentProps } from 'react'

import { useIsFullscreen } from '@/hooks/use-is-full-screen'
import { HAS_MAC_TRAFFIC_LIGHTS } from '@/lib/platform'
import { cn } from '@/lib/utils'

/** The main macOS window uses a hidden native title bar. */
export function WindowDragRegion({
  as: Tag = 'div',
  ...props
}: ComponentProps<'div'> & { as?: 'div' | 'header' }) {
  return (
    <Tag {...props} data-window-drag={HAS_MAC_TRAFFIC_LIGHTS || undefined} />
  )
}

/** A title bar without controls, over the top of a page or the lock screen. */
export function WindowDragStrip({ className }: { className?: string }) {
  if (!HAS_MAC_TRAFFIC_LIGHTS) return null
  return (
    <WindowDragRegion
      aria-hidden
      className={cn('absolute inset-x-0 top-0 h-11', className)}
    />
  )
}

/** Toolbar for both the sidebar and the content pane. Reserve room for the
 * native buttons wherever the leading controls currently live. */
export function WindowToolbar({
  reserveTrafficLights = false,
  className,
  ...props
}: ComponentProps<'div'> & { reserveTrafficLights?: boolean }) {
  const fullscreen = useIsFullscreen()
  return (
    <WindowDragRegion
      as="header"
      {...props}
      className={cn(
        'flex h-11 shrink-0 items-center gap-1 pt-0.5 pr-3 transition-[padding] duration-200 ease-out motion-reduce:transition-none',
        reserveTrafficLights
          ? HAS_MAC_TRAFFIC_LIGHTS && !fullscreen
            ? 'pl-23'
            : 'pl-4'
          : 'pl-1',
        className
      )}
    />
  )
}
