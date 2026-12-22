import { lazy, type ReactNode, Suspense } from 'react'

import honey from '@/assets/images/pm-avatars/honey.png'
import lilac from '@/assets/images/pm-avatars/lilac.png'
import mint from '@/assets/images/pm-avatars/mint.png'
import peach from '@/assets/images/pm-avatars/peach.png'
import periwinkle from '@/assets/images/pm-avatars/periwinkle.png'
import rose from '@/assets/images/pm-avatars/rose.png'
import sage from '@/assets/images/pm-avatars/sage.png'
import sky from '@/assets/images/pm-avatars/sky.png'
import { useReducedMotion } from '@/lib/reduced-motion'

import { HUE_NAMES, type HueName, pickHue } from '../lib/hue'
import type { PmAvatarMotion } from './animated-pm-avatar'

const AnimatedPmAvatar = lazy(() => import('./animated-pm-avatar'))

const avatars = {
  lilac,
  mint,
  peach,
  sky,
  rose,
  honey,
  periwinkle,
  sage
} satisfies Record<HueName, string>

function LivePmAvatar({
  hue,
  size,
  motion,
  still
}: {
  hue: HueName
  size: number
  motion: PmAvatarMotion
  still: ReactNode
}) {
  const reducedMotion = useReducedMotion()
  if (reducedMotion) return still
  return (
    <Suspense fallback={still}>
      <AnimatedPmAvatar
        key={`${hue}:${size}`}
        hue={hue}
        size={size}
        motion={motion}
        still={still}
      />
    </Suspense>
  )
}

/** Ody's stored icon selects the same PM identity for both still and live avatars. */
export function PmAvatar({
  seed,
  icon,
  size = 32,
  motion
}: {
  seed: string
  icon?: string | null
  size?: number
  motion?: PmAvatarMotion
}) {
  if (icon && !icon.startsWith('ody:'))
    return (
      <span
        aria-hidden
        style={{ width: size, height: size, fontSize: size * 0.7 }}
        className="inline-flex shrink-0 items-center justify-center"
      >
        {icon}
      </span>
    )
  const chosen = icon?.slice(4)
  const hue = HUE_NAMES.find((name) => name === chosen) ?? pickHue(seed)
  const still = (
    <img
      src={avatars[hue]}
      alt=""
      width={size}
      height={size}
      style={{ width: size, height: size }}
      aria-hidden="true"
      draggable={false}
      className="shrink-0 select-none"
    />
  )
  return motion ? (
    <LivePmAvatar hue={hue} size={size} motion={motion} still={still} />
  ) : (
    still
  )
}
