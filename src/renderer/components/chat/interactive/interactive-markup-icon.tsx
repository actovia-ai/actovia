import {
  AirplaneIcon,
  Alert02Icon,
  ArrowLeft01Icon,
  ArrowRight01Icon,
  ArrowUpRight01Icon,
  BookOpen01Icon,
  Calendar03Icon,
  ChartBarLineIcon,
  CheckmarkCircle02Icon,
  CircleIcon,
  Clock01Icon,
  CodeIcon,
  Database01Icon,
  Download01Icon,
  Globe02Icon,
  HotelIcon,
  InformationCircleIcon,
  Link01Icon,
  Location01Icon,
  Mail01Icon,
  Train01Icon,
  UserIcon,
  Wallet01Icon
} from '@hugeicons/core-free-icons'
import { HugeiconsIcon, type IconSvgElement } from '@hugeicons/react'
import { useEffect, useState } from 'react'

import { cn } from '@/lib/utils'

const aliases: Readonly<Record<string, IconSvgElement>> = {
  plane: AirplaneIcon,
  train: Train01Icon,
  hotel: HotelIcon,
  'map-pin': Location01Icon,
  calendar: Calendar03Icon,
  clock: Clock01Icon,
  globe: Globe02Icon,
  check: CheckmarkCircle02Icon,
  alert: Alert02Icon,
  info: InformationCircleIcon,
  'arrow-left': ArrowLeft01Icon,
  'arrow-right': ArrowRight01Icon,
  'external-link': ArrowUpRight01Icon,
  download: Download01Icon,
  link: Link01Icon,
  mail: Mail01Icon,
  database: Database01Icon,
  chart: ChartBarLineIcon,
  code: CodeIcon,
  book: BookOpen01Icon,
  wallet: Wallet01Icon,
  user: UserIcon
}

type Entry = [offset: number, length: number]
type Catalog = (name: string) => IconSvgElement

function normalized(name: string) {
  return name.toLowerCase().replace(/[-_]/gu, '')
}

let catalogPromise: Promise<Catalog> | undefined
const loaded = new Map<string, IconSvgElement>()

function loadCatalog() {
  // The full catalog is a separate lazy asset, so ordinary transcript/UI icons
  // keep the existing tiny static imports and never load the complete library.
  return (catalogPromise ??=
    import('@/assets/icons/interactive-hugeicons.catalog?raw').then(
      ({ default: source }) => {
        const boundary = source.indexOf('\n')
        const { names } = JSON.parse(source.slice(0, boundary)) as {
          names: Record<string, Entry>
        }
        const byNormalized = new Map(
          Object.keys(names)
            .sort()
            .map((name) => [normalized(name), names[name]])
        )
        return (name: string) => {
          const key = normalized(name)
          const entry = Object.hasOwn(names, name)
            ? names[name]
            : (byNormalized.get(key) ?? byNormalized.get(key + 'icon'))
          if (!entry) return CircleIcon
          const [offset, length] = entry
          const start = boundary + 1 + offset
          return JSON.parse(
            source.slice(start, start + length)
          ) as IconSvgElement
        }
      }
    ))
}

function iconAlias(name: string) {
  return Object.hasOwn(aliases, name) ? aliases[name] : undefined
}

export function InteractiveMarkupIcon({
  name,
  label,
  size,
  className
}: {
  name: string
  label?: string
  size: number
  className?: string
}) {
  const [result, setResult] = useState<{
    name: string
    glyph: IconSvgElement
  }>()
  useEffect(() => {
    if (iconAlias(name) || loaded.has(name)) return
    let active = true
    void loadCatalog()
      .then((catalog) => {
        const glyph = catalog(name)
        if (glyph !== CircleIcon) loaded.set(name, glyph)
        if (active) setResult({ name, glyph })
      })
      .catch(() => {
        if (active) setResult({ name, glyph: CircleIcon })
      })
    return () => {
      active = false
    }
  }, [name])

  const glyph =
    iconAlias(name) ??
    loaded.get(name) ??
    (result?.name === name ? result.glyph : CircleIcon)
  return (
    <HugeiconsIcon
      icon={glyph}
      size={size}
      className={cn('shrink-0', className)}
      role={label ? 'img' : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
    />
  )
}
