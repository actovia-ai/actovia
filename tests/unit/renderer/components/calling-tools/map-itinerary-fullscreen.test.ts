// @vitest-environment happy-dom
// src/renderer/components/calling-tools/map-itinerary/ — the card's full
// screen (ISSUE-295, after ChatGPT's map view): the map beside a column that
// lists the day's places and opens on one; and the place card drawn in the
// theme's colours.
import { TEST_IDS } from '@actovia/shared/constants/test-ids'
import { act, createElement, useEffect } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'

const t = (key: string, opts?: Record<string, unknown>) =>
  opts ? `${key}(${Object.values(opts).join(',')})` : key
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t }) }))
vi.mock('@/hooks/use-maps-key', () => ({ useMapsJsKey: () => 'k' }))
vi.mock('next-themes', () => ({ useTheme: () => ({ resolvedTheme: 'light' }) }))
// No Maps JS here: each map is a marker of its own, so the test counts them.
const map = vi.hoisted(() => ({
  getDiv: () => ({ clientWidth: 700 }),
  getZoom: () => 12,
  setZoom: vi.fn(),
  fitBounds: vi.fn()
}))
vi.mock('@vis.gl/react-google-maps', () => ({
  APIProvider: ({ children }: { children: unknown }) => children,
  Map: () => createElement('div', { 'data-map': '' }),
  AdvancedMarker: () => null,
  useMap: () => map
}))

const map3D = vi.hoisted(() => ({
  range: 1200,
  heading: 0,
  flyCameraTo: vi.fn(),
  stopCameraAnimation: vi.fn()
}))
vi.mock('@vis.gl/react-google-maps/3d', () => ({
  Map3D: ({
    children,
    ref,
    onSteadyChange,
    onAnimationEnd,
    onError
  }: {
    children: React.ReactNode
    ref: (value: unknown) => void
    onSteadyChange: (event: { detail: { isSteady: boolean } }) => void
    onAnimationEnd: () => void
    onError: () => void
  }) => {
    useEffect(() => {
      ref({ map3d: map3D })
      onSteadyChange({ detail: { isSteady: true } })
      return () => ref(null)
    }, [ref])
    return createElement(
      'div',
      { 'data-map-3d': '' },
      children,
      createElement('button', { 'data-map-error': '', onClick: onError }),
      createElement('button', {
        'data-map-animation-end': '',
        onClick: onAnimationEnd
      })
    )
  },
  Marker3D: () => null,
  Polyline3D: () => null
}))

const { MapItineraryCard } =
  await import('@/components/calling-tools/map-itinerary/itinerary-card')

;(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true

let root: Root | null = null
let host: HTMLElement
afterEach(() => {
  act(() => root?.unmount())
  root = null
  host?.remove()
  document.body.innerHTML = ''
  vi.clearAllMocks()
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

const place = (name: string, extra = {}) => ({
  name,
  lat: 48.2,
  lng: 16.37,
  type: 'Museum',
  rating: 4.6,
  ...extra
})

const result = {
  type: 'mapItinerary' as const,
  title: 'Vienna',
  days: [
    {
      label: 'Day 1',
      places: [
        place('Hofburg', {
          openNow: true,
          reviews: [{ author: 'A', text: 'x' }]
        }),
        place('Café Central', { lat: 48.21, lng: 16.36 })
      ]
    }
  ]
}

function render() {
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
  act(() =>
    root!.render(createElement(MapItineraryCard, { toolResult: result }))
  )
}

const byTestId = (id: string) =>
  document.querySelectorAll<HTMLElement>(`[data-testid="${id}"]`)

describe('MapItineraryCard full screen', () => {
  it("opens a second map beside the list of the day's places", async () => {
    render()
    expect(document.querySelectorAll('[data-map]')).toHaveLength(1)
    await act(async () =>
      byTestId(TEST_IDS.mapItinerary.fullscreenButton)[0].click()
    )
    expect(document.querySelectorAll('[data-map]')).toHaveLength(2)
    const rows = byTestId(TEST_IDS.mapItinerary.placeRow)
    expect([...rows].map((r) => r.textContent)).toEqual([
      expect.stringContaining('Hofburg'),
      expect.stringContaining('Café Central')
    ])
    expect(document.body.textContent).toContain(
      'mapItineraryCard.placeCount(2)'
    )
  })

  it('recenters and zooms with the same controls in both map views', async () => {
    vi.stubGlobal('google', {
      maps: {
        LatLngBounds: class {
          extend = vi.fn()
        }
      }
    })
    render()
    const click = async (scope: ParentNode, label: string) => {
      const control = scope.querySelector<HTMLButtonElement>(
        `[aria-label="mapItineraryCard.${label}"]`
      )!
      await act(async () => control.click())
    }
    await click(host, 'recenter')
    expect(map.fitBounds).toHaveBeenLastCalledWith(
      expect.anything(),
      expect.objectContaining({ right: 400 })
    )
    await click(host, 'zoomIn')
    expect(map.setZoom).toHaveBeenLastCalledWith(13)
    await click(host, 'zoomOut')
    expect(map.setZoom).toHaveBeenLastCalledWith(11)
    await act(async () =>
      byTestId(TEST_IDS.mapItinerary.fullscreenButton)[0].click()
    )
    const dialog = document.querySelector('[role="dialog"]')!
    await click(dialog, 'recenter')
    expect(map.fitBounds).toHaveBeenLastCalledWith(
      expect.anything(),
      expect.objectContaining({ right: 56 })
    )
    await click(dialog, 'zoomIn')
    expect(map.setZoom).toHaveBeenLastCalledWith(13)
  })

  it('a row opens the place in the column, and back returns to the list', async () => {
    render()
    await act(async () =>
      byTestId(TEST_IDS.mapItinerary.fullscreenButton)[0].click()
    )
    await act(async () => byTestId(TEST_IDS.mapItinerary.placeRow)[1].click())
    expect(byTestId(TEST_IDS.mapItinerary.placeRow)).toHaveLength(0)
    const back = document.querySelector<HTMLElement>(
      '[aria-label="placeDetail.backToList"]'
    )!
    expect(back).not.toBeNull()
    await act(async () => back.click())
    expect(byTestId(TEST_IDS.mapItinerary.placeRow)).toHaveLength(2)
  })

  it('opens 3D on demand, flies through the day and stops on manual input', async () => {
    render()
    const click = async (scope: ParentNode, label: string) => {
      const control = scope.querySelector<HTMLButtonElement>(
        `[aria-label="mapItineraryCard.${label}"]`
      )!
      await act(async () => control.click())
    }
    expect(document.querySelector('[data-map-3d]')).toBeNull()
    await click(host, 'view3D')
    const dialog = document.querySelector('[role="dialog"]')!
    expect(dialog.querySelector('[data-map-3d]')).not.toBeNull()
    expect(document.querySelectorAll('[data-map]')).toHaveLength(1)
    await click(dialog, 'zoomIn')
    expect(map3D.range).toBe(800)
    expect(
      dialog.querySelector('[aria-label="mapItineraryCard.tilt"]')
    ).toBeNull()
    vi.useFakeTimers()
    await click(dialog, 'playTour')
    expect(map3D.flyCameraTo).toHaveBeenLastCalledWith(
      expect.objectContaining({
        endCamera: expect.objectContaining({
          center: { lat: 48.2, lng: 16.37, altitude: 0 }
        })
      })
    )
    // A slow camera must not jump to the next stop before arriving.
    await act(async () => vi.advanceTimersByTimeAsync(4500))
    expect(map3D.flyCameraTo).toHaveBeenCalledTimes(1)
    await act(async () =>
      dialog
        .querySelector<HTMLButtonElement>('[data-map-animation-end]')!
        .click()
    )
    await act(async () => vi.advanceTimersByTimeAsync(2300))
    expect(map3D.flyCameraTo).toHaveBeenLastCalledWith(
      expect.objectContaining({
        endCamera: expect.objectContaining({
          center: { lat: 48.21, lng: 16.36, altitude: 0 }
        })
      })
    )
    await click(dialog, 'recenter')
    expect(
      dialog.querySelector('[aria-label="mapItineraryCard.playTour"]')
    ).not.toBeNull()
    const flights = map3D.flyCameraTo.mock.calls.length
    await act(async () => vi.advanceTimersByTimeAsync(9000))
    expect(map3D.flyCameraTo).toHaveBeenCalledTimes(flights)
    await click(dialog, 'view2D')
    expect(dialog.querySelector('[data-map-3d]')).toBeNull()
    expect(document.querySelectorAll('[data-map]')).toHaveLength(2)
  })

  it('falls back to 2D if the 3D map fails and allows another attempt', async () => {
    render()
    await act(async () =>
      host
        .querySelector<HTMLButtonElement>(
          '[aria-label="mapItineraryCard.view3D"]'
        )!
        .click()
    )
    const dialog = document.querySelector('[role="dialog"]')!
    await act(async () =>
      dialog.querySelector<HTMLButtonElement>('[data-map-error]')!.click()
    )
    expect(dialog.querySelector('[data-map-3d]')).toBeNull()
    expect(dialog.textContent).toContain('mapItineraryCard.unavailable3D')
    await act(async () =>
      dialog
        .querySelector<HTMLButtonElement>(
          '[aria-label="mapItineraryCard.view3D"]'
        )!
        .click()
    )
    expect(dialog.querySelector('[data-map-3d]')).not.toBeNull()
  })
})

describe('PlaceDetail on the card', () => {
  it("is drawn in the theme's colours, clear of the map's attribution", () => {
    render()
    const card = document.querySelector('.bg-popover')!
    expect(card.className).toContain('bottom-8')
    expect(document.body.innerHTML).not.toMatch(/amber|emerald/u)
    expect(card.querySelector('[data-slot="tabs-list"]')).not.toBeNull()
  })
})
