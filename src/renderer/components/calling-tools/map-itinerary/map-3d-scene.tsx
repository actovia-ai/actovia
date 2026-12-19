import {
  Map3D,
  Marker3D,
  Polyline3D,
  type Map3DRef
} from '@vis.gl/react-google-maps/3d'
import {
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState
} from 'react'
import { useTranslation } from 'react-i18next'

import { useReducedMotion } from '@/lib/reduced-motion'

import { FocusedPlaceContext } from './day-layer'
import type { ItineraryPlace } from './types'

type Map3DInstance = google.maps.maps3d.Map3DElement

const FLIGHT_MS = 2200
const STOP_MS = 4500
const DWELL_MS = STOP_MS - FLIGHT_MS
const ANIMATION_TIMEOUT_MS = 9000

function coordinate(place: ItineraryPlace) {
  return { lat: place.lat, lng: place.lng, altitude: 0 }
}

/** Frame the day, including itineraries crossing the date line. */
export function overviewCamera(places: ItineraryPlace[]) {
  const origin = places[0]
  if (!origin)
    return {
      center: { lat: 0, lng: 0, altitude: 0 },
      range: 20_000_000,
      tilt: 0,
      heading: 0
    }
  const latitudes = places.map((place) => place.lat)
  const longitudes = places.map(
    (place) => ((place.lng - origin.lng + 540) % 360) - 180
  )
  const south = Math.min(...latitudes)
  const north = Math.max(...latitudes)
  const west = Math.min(...longitudes)
  const east = Math.max(...longitudes)
  const lat = (south + north) / 2
  const lng = ((origin.lng + (west + east) / 2 + 540) % 360) - 180
  const span = Math.max(
    north - south,
    (east - west) * Math.cos((lat * Math.PI) / 180)
  )
  return {
    center: { lat, lng, altitude: 0 },
    range: Math.min(20_000_000, Math.max(1200, span * 200_000)),
    tilt: 55,
    heading: 0
  }
}

export function frame3D(
  map: Map3DInstance,
  places: ItineraryPlace[],
  reduced: boolean
) {
  map.stopCameraAnimation()
  map.flyCameraTo({
    endCamera: {
      ...overviewCamera(places),
      altitudeMode: 'RELATIVE_TO_GROUND'
    },
    durationMillis: reduced ? 0 : FLIGHT_MS
  })
}

type Props = {
  places: ItineraryPlace[]
  playing: boolean
  onReady: (map: Map3DInstance | null) => void
  onError: () => void
  onMarkerClick: (index: number) => void
  onTourStep: (index: number) => void
  onStopTour: () => void
}

/** Lazily mounted in the full-screen view. All camera moves reuse this map. */
export function Map3DScene({
  places,
  playing,
  onReady,
  onError,
  onMarkerClick,
  onTourStep,
  onStopTour
}: Props) {
  const { t } = useTranslation('chat')
  const focused = useContext(FocusedPlaceContext)
  const reduced = useReducedMotion()
  const [map, setMap] = useState<Map3DInstance | null>(null)
  const [ready, setReady] = useState(false)
  const lastFocused = useRef<number | null>(null)
  const lastPlaces = useRef(places)
  const tourAnimationEnd = useRef<(() => void) | null>(null)
  const overview = useMemo(() => overviewCamera(places), [places])
  const coordinates = useMemo(() => places.map(coordinate), [places])
  const receiveMap = useCallback((handle: Map3DRef | null) => {
    setMap(handle?.map3d ?? null)
  }, [])

  useEffect(() => {
    // A slow network may take longer to render all the terrain. Only time
    // out library/element initialization, not a scene that is still loading.
    if (map) return
    const timeout = window.setTimeout(onError, 30_000)
    return () => window.clearTimeout(timeout)
  }, [map, onError])

  useEffect(() => {
    onReady(map)
    return () => onReady(null)
  }, [map, onReady])

  useEffect(() => {
    if (!map || !ready || playing) return
    const changedDay = lastPlaces.current !== places
    if (changedDay) {
      lastPlaces.current = places
      lastFocused.current = null
    }
    if (focused != null && places[focused] && lastFocused.current !== focused) {
      lastFocused.current = focused
      map.stopCameraAnimation()
      map.flyCameraTo({
        endCamera: {
          center: coordinate(places[focused]),
          altitudeMode: 'RELATIVE_TO_GROUND',
          range: 650,
          tilt: 65,
          heading: map.heading ?? 0
        },
        durationMillis: reduced ? 0 : FLIGHT_MS
      })
    } else if (
      changedDay ||
      (focused === null && lastFocused.current !== null)
    ) {
      lastFocused.current = null
      frame3D(map, places, reduced)
    }
  }, [map, ready, focused, places, playing, reduced])

  useEffect(() => {
    if (!map || !ready || !playing || !places.length) return
    const activeMap = map
    let index = 0
    let timer: number | undefined
    lastPlaces.current = places
    map.stopCameraAnimation()

    function visit() {
      const place = places[index]
      if (!place) {
        onStopTour()
        return
      }
      lastFocused.current = index
      onTourStep(index)
      // The animation can finish later than its requested duration when tiles
      // are loading. Begin the stop's dwell only after the camera arrives.
      tourAnimationEnd.current = () => {
        tourAnimationEnd.current = null
        window.clearTimeout(timer)
        timer = window.setTimeout(visit, DWELL_MS)
      }
      timer = window.setTimeout(
        () => {
          tourAnimationEnd.current = null
          visit()
        },
        reduced ? DWELL_MS : ANIMATION_TIMEOUT_MS
      )
      activeMap.flyCameraTo({
        endCamera: {
          center: coordinate(place),
          altitudeMode: 'RELATIVE_TO_GROUND',
          range: 650,
          tilt: 65,
          heading: activeMap.heading ?? 0
        },
        durationMillis: reduced ? 0 : FLIGHT_MS
      })
      index += 1
    }

    visit()
    return () => {
      tourAnimationEnd.current = null
      window.clearTimeout(timer)
      map.stopCameraAnimation()
    }
  }, [map, ready, playing, places, reduced, onTourStep, onStopTour])

  return (
    <div
      className="relative h-full w-full"
      onPointerDownCapture={onStopTour}
      onWheelCapture={onStopTour}
      onKeyDownCapture={onStopTour}
    >
      <Map3D
        ref={receiveMap}
        mode="HYBRID"
        defaultCenter={overview.center}
        defaultRange={overview.range}
        defaultTilt={overview.tilt}
        defaultHeading={overview.heading}
        defaultUIHidden
        gestureHandling="GREEDY"
        className="h-full w-full"
        onSteadyChange={(event) => {
          if (event.detail.isSteady) setReady(true)
        }}
        onAnimationEnd={() => tourAnimationEnd.current?.()}
        onError={onError}
      >
        {coordinates.length > 1 && (
          <Polyline3D
            coordinates={coordinates}
            altitudeMode="CLAMP_TO_GROUND"
            strokeColor="#4285F4"
            strokeWidth={5}
            outerColor="#FFFFFF"
            outerWidth={0.25}
            drawsOccludedSegments
          />
        )}
        {places.map((place, index) => (
          <Marker3D
            key={`${place.lat}-${place.lng}-${index}`}
            position={coordinates[index]}
            altitudeMode="CLAMP_TO_GROUND"
            drawsWhenOccluded
            sizePreserved
            label={`${index + 1} · ${place.name}`}
            title={place.name}
            zIndex={focused === index ? 100 : 10}
            onClick={() => onMarkerClick(index)}
          />
        ))}
      </Map3D>
      {!ready && (
        <div
          role="status"
          className="bg-background/90 text-foreground absolute top-4 left-1/2 -translate-x-1/2 rounded-full px-4 py-2 text-xs shadow-md backdrop-blur"
        >
          {t('mapItineraryCard.loading3D')}
        </div>
      )}
    </div>
  )
}
