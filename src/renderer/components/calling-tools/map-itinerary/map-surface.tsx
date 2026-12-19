import { APIProvider, Map } from '@vis.gl/react-google-maps'
import { memo, useState } from 'react'

import { DayLayer } from './day-layer'
import { Map3DScene } from './map-3d-scene'
import { MapControls } from './map-controls'
import type { ItineraryDay } from './types'

// Map static props hoisted to module scope so they don't allocate fresh
// objects on every render — saves React from comparing identity-different
// but value-equal objects, and makes it obvious these are inert.
const MAP_DEFAULT_CENTER = { lat: 0, lng: 0 }
const MAP_DEFAULT_ZOOM = 2
const MAP_LIBRARIES: ['geometry'] = ['geometry']
const MAP_ID = 'actovia-itinerary'

export type MapViewMode = '2d' | '3d' | 'tour'

/** Inner Map subtree, isolated and memoized so interactive parent state
 *  (focused pin, copy-button confirm flash, settings query revalidation) never
 *  reaches the map. Its whole prop set is stable for the life of the card:
 *  `apiKey`/`colorScheme` are primitives, `day` is a slice of the frozen
 *  tool result, `onMarkerClick` is a `useCallback([])`. Focus flows to
 *  `DayLayer` through `FocusedPlaceContext` (see day-layer.tsx), so a pin
 *  click re-renders only that layer, not `<APIProvider>` / `<Map>`. */
export const MapSurface = memo(function MapSurface({
  apiKey,
  colorScheme,
  day,
  onMarkerClick,
  onOpenFullscreen,
  onCloseFullscreen,
  fullscreen = false,
  is3D = false,
  playing = false,
  onToggle3D,
  onToggleTour,
  onTourStep,
  onStopTour,
  on3DError
}: {
  apiKey: string
  colorScheme: 'LIGHT' | 'DARK'
  day: ItineraryDay
  onOpenFullscreen?: (mode?: MapViewMode) => void
  onCloseFullscreen?: () => void
  onMarkerClick: (idx: number) => void
  /** Full screen keeps the place card in a separate column. */
  fullscreen?: boolean
  is3D?: boolean
  playing?: boolean
  onToggle3D?: () => void
  onToggleTour?: () => void
  onTourStep?: (index: number) => void
  onStopTour?: () => void
  on3DError?: () => void
}) {
  const [map3D, setMap3D] = useState<google.maps.maps3d.Map3DElement | null>(
    null
  )
  return (
    <APIProvider apiKey={apiKey} libraries={MAP_LIBRARIES}>
      {is3D && onTourStep && onStopTour && on3DError ? (
        <Map3DScene
          places={day.places}
          playing={playing}
          onReady={setMap3D}
          onError={on3DError}
          onMarkerClick={onMarkerClick}
          onTourStep={onTourStep}
          onStopTour={onStopTour}
        />
      ) : (
        <Map
          defaultCenter={MAP_DEFAULT_CENTER}
          defaultZoom={MAP_DEFAULT_ZOOM}
          gestureHandling="greedy"
          disableDefaultUI={true}
          zoomControl={false}
          // `disableDefaultUI` doesn't cover the keyboard-shortcuts pill — that's
          // a separate option. (The "Terms" / "Report a map error" / Google
          // attribution is required by the Maps Platform ToS and has no hide flag.)
          keyboardShortcuts={false}
          mapId={MAP_ID}
          colorScheme={colorScheme}
          className="h-full w-full"
        >
          {/* No `key` — a day switch changes `places`, and DayLayer's effects
            already refit bounds and rebuild the polyline on that dep; keying
            forced a full teardown/rebuild of every marker instead. */}
          <DayLayer
            places={day.places}
            onMarkerClick={onMarkerClick}
            overlaysPanel={!fullscreen}
          />
        </Map>
      )}
      <MapControls
        day={day}
        fullscreen={fullscreen}
        onOpenFullscreen={onOpenFullscreen}
        onCloseFullscreen={onCloseFullscreen}
        is3D={is3D}
        map3D={map3D}
        playing={playing}
        onToggle3D={onToggle3D}
        onToggleTour={onToggleTour}
        onStopTour={onStopTour}
      />
    </APIProvider>
  )
})
