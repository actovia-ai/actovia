import type { ToolNotice } from '@actovia/shared/types/chat'
import { InformationCircleIcon, Alert02Icon } from '@hugeicons/core-free-icons'
import { HugeiconsIcon } from '@hugeicons/react'
import { useHotkey } from '@tanstack/react-hotkeys'
import { useTheme } from 'next-themes'
import { memo, useCallback, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { useMapsJsKey } from '@/hooks/use-maps-key'
import { cn } from '@/lib/utils'

import { FocusedPlaceContext } from './day-layer'
import { ItineraryFullscreen } from './itinerary-fullscreen'
import { MapSurface, type MapViewMode } from './map-surface'
import { PlaceDetail } from './place-detail'
import type { MapItineraryDetails } from './types'

/** Non-fatal degradation banner — e.g. Places enrichment couldn't run, so the
 *  map renders from the LLM's coordinates but ratings/photos/hours are missing. */
function ItineraryNotice({ notice }: { notice: ToolNotice }) {
  const isInfo = notice.level === 'info'
  const Icon = isInfo ? InformationCircleIcon : Alert02Icon
  return (
    <div
      className={cn(
        'flex items-start gap-2 border-b px-3 py-2 text-xs',
        isInfo
          ? 'border-border/60 bg-muted/40 text-muted-foreground'
          : 'border-warning/20 bg-warning/10 text-warning'
      )}
    >
      <HugeiconsIcon
        icon={Icon}

        className="mt-px size-3.5 shrink-0"
      />
      <span>{notice.message}</span>
    </div>
  )
}

function MapItineraryCardImpl({
  toolResult
}: {
  toolResult: MapItineraryDetails
}) {
  const { t } = useTranslation('chat')
  const apiKey = useMapsJsKey()
  const { resolvedTheme } = useTheme()

  const [activeDayIdx, setActiveDayIdx] = useState(0)
  // Default to the first place of the first day so the detail card is
  // visible from initial render — matches the reference design.
  const [focusedPlaceIdx, setFocusedPlaceIdx] = useState<number | null>(0)
  const [fullscreen, setFullscreen] = useState(false)
  const [fullscreenMode, setFullscreenMode] = useState<MapViewMode>('2d')

  const activeDay = toolResult.days[activeDayIdx] ?? toolResult.days[0]

  const onSelectDay = useCallback((idx: number) => {
    setActiveDayIdx(idx)
    // Reset to the first place of the new day (not null) so the detail
    // card stays open as the user tabs through days.
    setFocusedPlaceIdx(0)
  }, [])

  const onPrev = useCallback(() => {
    if (!activeDay) return
    setFocusedPlaceIdx((prev) => {
      const total = activeDay.places.length
      if (total === 0) return null
      const current = prev ?? 0
      return (current - 1 + total) % total
    })
  }, [activeDay])

  const onNext = useCallback(() => {
    if (!activeDay) return
    setFocusedPlaceIdx((prev) => {
      const total = activeDay.places.length
      if (total === 0) return null
      const current = prev ?? -1
      return (current + 1) % total
    })
  }, [activeDay])

  // Esc dismisses the detail card — not while full screen has the key.
  useHotkey('Escape', () => setFocusedPlaceIdx(null), {
    enabled: focusedPlaceIdx != null && !fullscreen,
    conflictBehavior: 'allow',
    preventDefault: false,
    stopPropagation: false
  })

  const onMarkerClick = useCallback((i: number) => setFocusedPlaceIdx(i), [])
  const onOpenFullscreen = useCallback((mode: MapViewMode = '2d') => {
    setFullscreenMode(mode)
    setFullscreen(true)
  }, [])

  const colorScheme = resolvedTheme === 'dark' ? 'DARK' : 'LIGHT'

  // Still asking the main process for the key: nothing yet, not "missing".
  if (apiKey === undefined) return null
  if (!apiKey) {
    return (
      <div className="border-border bg-muted/30 text-muted-foreground rounded-lg border p-4 text-sm">
        {t('mapItineraryCard.missingApiKey')}
      </div>
    )
  }

  if (!activeDay) return null

  const focusedPlace =
    focusedPlaceIdx == null ? null : activeDay.places[focusedPlaceIdx]

  return (
    <div className="border-border bg-card @container relative overflow-hidden rounded-2xl border shadow-sm">
      {toolResult.notice && <ItineraryNotice notice={toolResult.notice} />}
      <div className="relative">
        <div className="relative h-120 w-full">
          <FocusedPlaceContext.Provider value={focusedPlaceIdx}>
            <MapSurface
              apiKey={apiKey}
              colorScheme={colorScheme}
              day={activeDay}
              onOpenFullscreen={onOpenFullscreen}
              onMarkerClick={onMarkerClick}
            />
          </FocusedPlaceContext.Provider>

          {/* Floating tab strip — only rendered for >1 day. */}
          {toolResult.days.length > 1 && (
            <div
              className={cn(
                'absolute top-3 right-3 left-3 z-10',
                focusedPlace && '@min-[640px]:right-[calc(20rem+1.5rem)]'
              )}
            >
              <div
                role="tablist"
                aria-label={t('mapItineraryCard.tabsAriaLabel')}
                className="bg-background/90 flex w-fit max-w-full gap-1 overflow-x-auto rounded-2xl p-1 shadow-md backdrop-blur"
              >
                {toolResult.days.map((day, i) => {
                  const active = i === activeDayIdx
                  return (
                    <button
                      key={day.label}
                      role="tab"
                      aria-selected={active}
                      type="button"
                      onClick={() => onSelectDay(i)}
                      className={cn(
                        'shrink-0 rounded-full px-3 py-1 text-xs font-medium transition-colors',
                        active
                          ? 'bg-foreground text-background'
                          : 'text-muted-foreground hover:text-foreground'
                      )}
                    >
                      {day.label}
                    </button>
                  )
                })}
              </div>
            </div>
          )}
        </div>

        {focusedPlace && focusedPlaceIdx != null && (
          <PlaceDetail
            place={focusedPlace}
            dayLabel={activeDay.label}
            index={focusedPlaceIdx}
            total={activeDay.places.length}
            onPrev={onPrev}
            onNext={onNext}
            onClose={() => setFocusedPlaceIdx(null)}
          />
        )}
      </div>
      <ItineraryFullscreen
        open={fullscreen}
        onOpenChange={setFullscreen}
        toolResult={toolResult}
        apiKey={apiKey}
        colorScheme={colorScheme}
        dayIdx={activeDayIdx}
        initialMode={fullscreenMode}
      />
    </div>
  )
}

// Memoize the whole card so parent re-renders during streaming (the chat
// surface re-renders on every token) don't reach this subtree. Identity is
// NOT enough: the `done` frame and every history reload hand back a fresh,
// value-equal copy of the tool message (SSE is JSON), which would otherwise
// re-initialise the map once per turn end. Fall back to a value check — it
// only runs on the rare identity miss, and an itinerary payload is small.
export const MapItineraryCard = memo(MapItineraryCardImpl, (a, b) => {
  if (a.toolResult === b.toolResult) return true
  return JSON.stringify(a.toolResult) === JSON.stringify(b.toolResult)
})
