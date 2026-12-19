import { TEST_IDS } from '@actovia/shared/constants/test-ids'
import {
  Add01Icon,
  Cancel01Icon,
  Copy01Icon,
  FullScreenIcon,
  Gps01Icon,
  LinkSquare02Icon,
  MinusSignIcon,
  PauseIcon,
  PlayIcon,
  Tick02Icon
} from '@hugeicons/core-free-icons'
import { HugeiconsIcon } from '@hugeicons/react'
import { useMap } from '@vis.gl/react-google-maps'
import { useContext } from 'react'
import { useTranslation } from 'react-i18next'

import { useClipboard } from '@/hooks/use-clipboard'
import { useReducedMotion } from '@/lib/reduced-motion'
import { cn } from '@/lib/utils'

import { fitDayBounds, FocusedPlaceContext } from './day-layer'
import { frame3D } from './map-3d-scene'
import type { MapViewMode } from './map-surface'
import type { ItineraryDay } from './types'

const MODE_TO_GMAPS_PARAM: Record<
  NonNullable<ItineraryDay['routeMode']>,
  string
> = {
  walking: 'walking',
  driving: 'driving',
  transit: 'transit'
}

/** Build a Google Maps deep-link that opens the day's route with all
 *  waypoints in order. */
function buildGoogleMapsUrl(day: ItineraryDay): string | null {
  const places = day.places
  if (places.length === 0) return null
  if (places.length === 1) {
    const p = places[0]
    return `https://www.google.com/maps/search/?api=1&query=${p.lat},${p.lng}`
  }
  const origin = places[0]
  // Two places or more here, so there is a last one; `at()` cannot know.
  const destination = places.at(-1) ?? origin
  const waypoints = places.slice(1, -1)
  const url = new URL('https://www.google.com/maps/dir/')
  url.searchParams.set('api', '1')
  url.searchParams.set('origin', `${origin.lat},${origin.lng}`)
  url.searchParams.set('destination', `${destination.lat},${destination.lng}`)
  if (waypoints.length > 0) {
    url.searchParams.set(
      'waypoints',
      waypoints.map((p) => `${p.lat},${p.lng}`).join('|')
    )
  }
  url.searchParams.set(
    'travelmode',
    MODE_TO_GMAPS_PARAM[day.routeMode ?? 'walking']
  )
  return url.toString()
}

/** Markdown summary of a day for the Copy button — pastes into another
 *  chat / notes app preserving structure. */
function buildDayMarkdown(day: ItineraryDay): string {
  const header = `## ${day.label}${day.title ? ` — ${day.title}` : ''}`
  const summary = day.summary ? `\n${day.summary}\n` : ''
  const places = day.places
    .map((p, i) => {
      const lines: string[] = []
      lines.push(`${i + 1}. **${p.name}**`)
      const meta: string[] = []
      if (p.type) meta.push(p.type)
      if (p.rating !== undefined && p.rating > 0)
        meta.push(`★ ${p.rating.toFixed(1)}`)
      if (p.timeLabel) meta.push(p.timeLabel)
      if (meta.length > 0) lines.push(`   ${meta.join(' · ')}`)
      if (p.note) lines.push(`   ${p.note}`)
      if (p.address) lines.push(`   ${p.address}`)
      if (p.phone) lines.push(`   ${p.phone}`)
      if (p.websiteUri) lines.push(`   ${p.websiteUri}`)
      lines.push(
        `   ${p.googleMapsUri ?? `https://www.google.com/maps/search/?api=1&query=${p.lat},${p.lng}`}`
      )
      return lines.join('\n')
    })
    .join('\n\n')
  return `${header}${summary}\n${places}`
}

const MAP_CONTROL =
  'text-foreground flex size-9 shrink-0 items-center justify-center outline-none transition-colors disabled:opacity-50 focus-visible:bg-muted active:scale-95'
const MAP_ACTION = cn(
  MAP_CONTROL,
  'bg-background/95 hover:bg-background ring-foreground/10 rounded-full shadow-md ring-1 backdrop-blur'
)

function MapAction({
  onClick,
  label,
  testId,
  disabled,
  pressed,
  grouped = false,
  children
}: {
  onClick: () => void
  label: string
  testId?: string
  disabled?: boolean
  pressed?: boolean
  grouped?: boolean
  children: React.ReactNode
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={label}
      aria-label={label}
      data-testid={testId}
      disabled={disabled}
      aria-pressed={pressed}
      className={grouped ? cn(MAP_CONTROL, 'hover:bg-muted/70') : MAP_ACTION}
    >
      {children}
    </button>
  )
}

/** The same map navigation and day actions in the transcript and full screen. */
export function MapControls({
  day,
  fullscreen,
  onOpenFullscreen,
  onCloseFullscreen,
  is3D,
  map3D,
  playing,
  onToggle3D,
  onToggleTour,
  onStopTour
}: {
  day: ItineraryDay
  fullscreen: boolean
  onOpenFullscreen?: (mode?: MapViewMode) => void
  onCloseFullscreen?: () => void
  is3D: boolean
  map3D: google.maps.maps3d.Map3DElement | null
  playing: boolean
  onToggle3D?: () => void
  onToggleTour?: () => void
  onStopTour?: () => void
}) {
  const { t } = useTranslation('chat')
  const map = useMap()
  const reduced = useReducedMotion()
  const focusedIdx = useContext(FocusedPlaceContext)
  const { copied, handleCopy } = useClipboard()
  const overlaysPanel =
    !fullscreen && focusedIdx != null && !!day.places[focusedIdx]
  const gmapsUrl = buildGoogleMapsUrl(day)
  const copyMarkdown = buildDayMarkdown(day)

  function zoomBy(delta: number) {
    onStopTour?.()
    if (is3D && map3D) {
      map3D.stopCameraAnimation()
      map3D.range = Math.min(
        25_000_000,
        Math.max(80, (map3D.range ?? 1200) / 1.5 ** delta)
      )
      return
    }
    const zoom = map?.getZoom()
    if (zoom !== undefined) map?.setZoom(zoom + delta)
  }

  function recenter() {
    onStopTour?.()
    if (is3D && map3D) frame3D(map3D, day.places, reduced)
    else if (map) fitDayBounds(map, day.places, overlaysPanel)
  }

  function toggle3D() {
    if (onToggle3D) onToggle3D()
    else onOpenFullscreen?.('3d')
  }

  const ready = is3D ? !!map3D : !!map

  return (
    <>
      <div className="absolute bottom-10 left-3 z-10 flex gap-2">
        {gmapsUrl && (
          <a
            href={gmapsUrl}
            target="_blank"
            rel="noopener noreferrer"
            title={t('mapItineraryCard.openRouteTitle')}
            aria-label={t('mapItineraryCard.openRouteTitle')}
            className={MAP_ACTION}
          >
            <HugeiconsIcon icon={LinkSquare02Icon} size={17} />
          </a>
        )}
        <MapAction
          onClick={() => void handleCopy(copyMarkdown)}
          label={t('mapItineraryCard.copyMarkdownTitle')}
        >
          <HugeiconsIcon
            icon={copied === copyMarkdown ? Tick02Icon : Copy01Icon}
            size={17}
          />
        </MapAction>
      </div>
      <div
        className={cn(
          'absolute right-3 z-10 flex max-h-[calc(100%_-_3rem)] flex-col gap-2 overflow-y-auto p-px [scrollbar-width:none]',
          fullscreen ? 'top-3' : 'bottom-10',
          overlaysPanel && '@min-[640px]:right-[calc(20rem+1.5rem)]'
        )}
      >
        {onOpenFullscreen && (
          <MapAction
            onClick={() => onOpenFullscreen()}
            label={t('mapItineraryCard.openFullscreen')}
            testId={TEST_IDS.mapItinerary.fullscreenButton}
          >
            <HugeiconsIcon icon={FullScreenIcon} size={16} />
          </MapAction>
        )}
        {onCloseFullscreen && (
          <MapAction
            onClick={onCloseFullscreen}
            label={t('mapItineraryCard.closeFullscreen')}
          >
            <HugeiconsIcon icon={Cancel01Icon} size={19} />
          </MapAction>
        )}
        <MapAction
          onClick={recenter}
          disabled={!ready || day.places.length === 0}
          label={t('mapItineraryCard.recenter')}
        >
          <HugeiconsIcon icon={Gps01Icon} size={16} />
        </MapAction>
        <div className="bg-background/95 ring-foreground/10 divide-border/70 flex shrink-0 flex-col divide-y overflow-hidden rounded-full shadow-md ring-1 backdrop-blur">
          <MapAction
            onClick={() => zoomBy(1)}
            disabled={!ready}
            label={t('mapItineraryCard.zoomIn')}
            grouped
          >
            <HugeiconsIcon icon={Add01Icon} size={16} />
          </MapAction>
          <MapAction
            onClick={() => zoomBy(-1)}
            disabled={!ready}
            label={t('mapItineraryCard.zoomOut')}
            grouped
          >
            <HugeiconsIcon icon={MinusSignIcon} size={16} />
          </MapAction>
        </div>
        <MapAction
          onClick={toggle3D}
          disabled={day.places.length === 0}
          label={t(
            is3D ? 'mapItineraryCard.view2D' : 'mapItineraryCard.view3D'
          )}
          pressed={is3D}
        >
          <span className="text-sm font-medium">{is3D ? '2D' : '3D'}</span>
        </MapAction>
        <MapAction
          onClick={() =>
            onToggleTour ? onToggleTour() : onOpenFullscreen?.('tour')
          }
          disabled={day.places.length === 0}
          label={t(
            playing ? 'mapItineraryCard.stopTour' : 'mapItineraryCard.playTour'
          )}
          pressed={playing}
        >
          <HugeiconsIcon icon={playing ? PauseIcon : PlayIcon} size={18} />
        </MapAction>
      </div>
    </>
  )
}
