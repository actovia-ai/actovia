import type { MarkupUINode } from '@actovia-ai/interactive-ui'
import type { WebSearchMediaResult } from '@actovia/shared/types/web-search'

import { LazyLoadImage } from '@/components/markdown/lazy-load-image'
import { VideoCard } from '@/components/web-search/video-cards'
import { cn } from '@/lib/utils'

const ratios = {
  square: 'aspect-square',
  landscape: 'aspect-[4/3]',
  portrait: 'aspect-[3/4]'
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
  const width = props.size === 'compact' ? 'w-24 shrink-0 @sm:w-32' : 'w-full'
  if (media.kind === 'video') {
    const url = httpsUrl(media.url)
    return url ? (
      <VideoCard
        className={width}
        thumbnailOnly={thumbnailOnly}
        video={{ ...media, url, thumbnailUrl: thumbnail }}
      />
    ) : null
  }

  const href = httpsUrl(media.sourceUrl)
  const frame = cn(
    'bg-muted block min-w-0 overflow-hidden rounded-xl',
    width,
    ratios[props.ratio ?? 'landscape']
  )
  const image = thumbnail && (
    <LazyLoadImage
      key={thumbnail}
      src={thumbnail}
      alt={props.alt ?? media.title}
      referrerPolicy="no-referrer"
      imgClassName={props.fit === 'contain' ? 'object-contain' : undefined}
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
