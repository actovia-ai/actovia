import type { MarkupUINode } from '@actovia-ai/interactive-ui'
import type { WebSearchMediaResult } from '@actovia/shared/types/web-search'
import { useState } from 'react'

import { LazyLoadImage } from '@/components/markdown/lazy-load-image'
import { VideoCard } from '@/components/web-search/video-cards'
import { cn } from '@/lib/utils'

type Orientation = NonNullable<
  Extract<MarkupUINode, { type: 'Media' }>['props']['ratio']
>

const ratios = {
  square: 'aspect-square',
  landscape: 'aspect-[4/3]',
  portrait: 'aspect-[3/4]'
} satisfies Record<Orientation, string>

// Horizontal and vertical tiles have approximately the same visual area.
const compactWidths = {
  landscape: 'w-24 @sm:w-32',
  portrait: 'w-[4.5rem] @sm:w-24',
  square: 'w-[5.25rem] @sm:w-28'
}

function orientation(width?: number, height?: number): Orientation | undefined {
  if (
    !width ||
    !height ||
    width <= 0 ||
    height <= 0 ||
    !Number.isFinite(width) ||
    !Number.isFinite(height)
  )
    return
  const ratio = width / height
  if (ratio >= 1.15) return 'landscape'
  if (ratio <= 1 / 1.15) return 'portrait'
  return 'square'
}

function httpsUrl(value: string | undefined): string | undefined {
  if (!value) return undefined
  try {
    const url = new URL(value)
    if (url.protocol === 'https:' && !url.username && !url.password)
      return url.href
  } catch {
    return undefined
  }
}

export function InteractiveMarkupMedia({
  media,
  props,
  thumbnailOnly
}: {
  media: WebSearchMediaResult
  props: Extract<MarkupUINode, { type: 'Media' }>['props']
  thumbnailOnly: boolean
}) {
  const thumbnail = httpsUrl(media.thumbnailUrl)
  const [loaded, setLoaded] = useState<{
    src: string | undefined
    orientation: Orientation
  }>()
  const metadata = orientation(media.width, media.height)
  const ratio =
    props.ratio ??
    metadata ??
    (loaded?.src === thumbnail ? loaded?.orientation : undefined) ??
    'landscape'
  const compact = props.size === 'compact' || thumbnailOnly
  const width = compact ? cn('shrink-0', compactWidths[ratio]) : 'w-full'
  const onDimensions =
    props.ratio || metadata
      ? undefined
      : (w: number, h: number) => {
          const measured = orientation(w, h)
          if (measured) setLoaded({ src: thumbnail, orientation: measured })
        }
  if (media.kind === 'video') {
    const url = httpsUrl(media.url)
    return url ? (
      <VideoCard
        className={width}
        thumbnailClassName={
          compact || props.ratio || ratio !== 'landscape'
            ? ratios[ratio]
            : undefined
        }
        onThumbnailDimensions={onDimensions}
        thumbnailOnly={thumbnailOnly}
        video={{ ...media, url, thumbnailUrl: thumbnail }}
      />
    ) : null
  }

  const href = httpsUrl(media.sourceUrl)
  const frame = cn(
    'bg-muted block min-w-0 overflow-hidden rounded-xl',
    width,
    ratios[ratio]
  )
  const image = thumbnail && (
    <LazyLoadImage
      key={thumbnail}
      src={thumbnail}
      alt={props.alt ?? media.title}
      referrerPolicy="no-referrer"
      onDimensions={onDimensions}
    />
  )
  if (!image) return null
  return href ? (
    <a
      className={cn(
        frame,
        'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring'
      )}
      href={href}
      target="_blank"
      rel="noopener noreferrer"
    >
      {image}
    </a>
  ) : (
    <div className={frame}>{image}</div>
  )
}
