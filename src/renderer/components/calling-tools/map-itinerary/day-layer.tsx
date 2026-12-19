import { AdvancedMarker, useMap } from '@vis.gl/react-google-maps'
import {
  createContext,
  memo,
  useContext,
  useEffect,
  useMemo,
  useRef
} from 'react'

import { LazyLoadImage } from '@/components/markdown/lazy-load-image'
import { cn } from '@/lib/utils'

import { buildPlacePhotoUrl, type ItineraryPlace } from './types'

/**
 * Focused-place index, threaded past the memoized `<MapSurface>` / `<Map>` via
 * context rather than props. A pin click / prev-next then re-renders only this
 * layer — the map instance and `<APIProvider>` never see the change.
 */
export const FocusedPlaceContext = createContext<number | null>(null)

type DayLayerProps = {
  places: ItineraryPlace[]
  onMarkerClick: (idx: number) => void
  /** The place card floats over the map's right side (the card in the
   *  transcript); full screen keeps it in a column beside the map. */
  overlaysPanel?: boolean
}

/** Frame the active day within the unobstructed part of the map. On narrow
 * cards the detail is below the map. */
export function fitDayBounds(
  map: google.maps.Map,
  places: ItineraryPlace[],
  overlaysPanel: boolean
) {
  if (places.length === 0) return
  const panelWidth = overlaysPanel && map.getDiv().clientWidth >= 640 ? 344 : 0
  if (places.length === 1) {
    map.setCenter({ lat: places[0].lat, lng: places[0].lng })
    map.setZoom(15)
    if (panelWidth) map.panBy(panelWidth / 2, 0)
    return
  }
  const bounds = new google.maps.LatLngBounds()
  for (const place of places) bounds.extend({ lat: place.lat, lng: place.lng })
  map.fitBounds(bounds, {
    top: 64,
    right: panelWidth + 56,
    bottom: 40,
    left: 32
  })
}

/**
 * Renders the active day's markers + polyline and fits the map to the day's
 * bounds when the place set changes. Each marker is a small square photo
 * thumbnail (Places API photo if available, else a numbered tile) with a
 * numeric badge — click opens the detail overlay. Lives inside <Map>
 * because it needs the map instance from useMap().
 */
export function DayLayer({
  places,
  onMarkerClick,
  overlaysPanel = true
}: DayLayerProps) {
  const map = useMap()
  const focusedIdx = useContext(FocusedPlaceContext)

  // Stable per-marker position objects + click handlers — otherwise every
  // re-render of this layer (a pin focus change) hands `AdvancedMarker` fresh
  // object/closure identities and churns its listeners and placement.
  const positions = useMemo(
    () => places.map((p) => ({ lat: p.lat, lng: p.lng })),
    [places]
  )
  const clickHandlers = useMemo(
    () => places.map((_, i) => () => onMarkerClick(i)),
    [places, onMarkerClick]
  )

  // Refit when the day or map changes. The initial inline selection owns a
  // floating detail card, so keep its full-day overview on first render.
  // A full-screen map starts with no selection; its first actual selection
  // must pan immediately, rather than consuming a stale skip flag.
  const lastView = useRef<{
    map: google.maps.Map
    places: ItineraryPlace[]
    focused: number | null
  } | null>(null)

  useEffect(() => {
    if (!map || places.length === 0) return
    const previous = lastView.current
    const changed = previous?.map !== map || previous?.places !== places
    const panelVisible = overlaysPanel && focusedIdx != null
    const place = focusedIdx == null ? undefined : places[focusedIdx]
    lastView.current = { map, places, focused: focusedIdx }

    if (changed) {
      if (!overlaysPanel && place) {
        map.setCenter({ lat: place.lat, lng: place.lng })
        map.setZoom(15)
      } else {
        fitDayBounds(map, places, panelVisible)
      }
      return
    }
    if (focusedIdx == null) {
      if (previous?.focused != null) fitDayBounds(map, places, false)
      return
    }
    if (!place) return

    const position = { lat: place.lat, lng: place.lng }
    const panelWidth = panelVisible && map.getDiv().clientWidth >= 640 ? 344 : 0
    const projection = map.getProjection()
    const zoom = map.getZoom()
    // Offset in world coordinates, so the selected point is centered in the
    // visible map rather than beneath the right-hand floating detail card.
    if (panelWidth && projection && zoom !== undefined) {
      const point = projection.fromLatLngToPoint(
        new google.maps.LatLng(position)
      )
      if (point) {
        const target = projection.fromPointToLatLng(
          new google.maps.Point(point.x + panelWidth / (2 * 2 ** zoom), point.y)
        )
        if (target) {
          map.panTo(target)
          return
        }
      }
    }
    map.panTo(position)
  }, [map, places, focusedIdx, overlaysPanel])

  // Imperative polyline so we can clean it up cleanly on remount (tab swap).
  const polylineRef = useRef<google.maps.Polyline | null>(null)
  useEffect(() => {
    if (!map) return
    const path = places.map((p) => ({ lat: p.lat, lng: p.lng }))
    const line = new google.maps.Polyline({
      path,
      strokeColor: '#4285F4',
      strokeOpacity: 0.85,
      strokeWeight: 3,
      zIndex: 2
    })
    line.setMap(map)
    polylineRef.current = line
    return () => {
      line.setMap(null)
      polylineRef.current = null
    }
  }, [map, places])

  return (
    <>
      {places.map((p, i) => (
        <AdvancedMarker
          key={`${p.lat}-${p.lng}-${i}`}
          position={positions[i]}
          onClick={clickHandlers[i]}
          zIndex={focusedIdx === i ? 100 : 10}
        >
          <ThumbnailPin place={p} index={i} focused={focusedIdx === i} />
        </AdvancedMarker>
      ))}
    </>
  )
}

/** Square photo thumbnail with a number badge and a name label below.
 *  Memoized — only re-renders when its own props change, so changing
 *  `focusedIdx` on the parent doesn't re-evaluate every pin. */
const ThumbnailPin = memo(function ThumbnailPin({
  place,
  index,
  focused
}: {
  place: ItineraryPlace
  index: number
  focused: boolean
}) {
  // Use a small thumbnail size (240px) instead of the detail-card size — the
  // pin is only ~32px on screen so we don't need a high-res photo.
  const photoUrl = useMemo(
    () => buildPlacePhotoUrl(place.photoNames?.[0], 240) ?? undefined,
    [place.photoNames]
  )

  return (
    <div
      className={cn(
        'flex flex-col items-center transition-transform',
        focused && 'scale-110'
      )}
      style={{ transform: 'translateY(-50%)' }}
    >
      <div className="relative">
        {photoUrl ? (
          <div
            className={cn(
              'border-background size-8 overflow-hidden rounded-md border-2 shadow-md',
              focused && 'ring-primary ring-2'
            )}
          >
            <LazyLoadImage src={photoUrl} alt="" />
          </div>
        ) : (
          <div
            className={cn(
              'border-background bg-primary text-primary-foreground flex size-8 items-center justify-center rounded-md border-2 text-xs font-semibold shadow-md',
              focused && 'ring-primary ring-2'
            )}
          >
            {index + 1}
          </div>
        )}
        <span
          className={cn(
            'border-background absolute -right-1.5 -bottom-1.5 flex size-4 items-center justify-center rounded-full border text-[9px] font-semibold shadow-sm z-1',
            focused
              ? 'bg-primary text-primary-foreground'
              : 'bg-background text-foreground'
          )}
        >
          {index + 1}
        </span>
      </div>
      <span
        className="bg-background/85 text-foreground text-2xs mt-1 max-w-30 truncate rounded px-1.5 py-0.5 font-medium shadow-sm backdrop-blur-sm"
        title={place.name}
      >
        {place.name}
      </span>
    </div>
  )
})
