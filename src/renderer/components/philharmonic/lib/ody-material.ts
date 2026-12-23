import {
  BOT_AVATAR_OVERSCAN,
  BOT_AVATAR_RISE,
  type BotAvatarDrawConfig,
  type BotAvatarPose,
  drawBotAvatarFrame
} from 'bot-avatars'

import type { HueName } from './hue'

type OdyDesign = Pick<BotAvatarDrawConfig, 'color'> &
  Partial<
    Pick<BotAvatarDrawConfig, 'faceX' | 'faceY' | 'faceScale' | 'wear'>
  > & {
    outline: string
    scale?: number
  }

// Eight familiar hues, with individually sculpted silhouettes and a few
// small accessories that also read at roster size.
const designs: Record<HueName, OdyDesign> = {
  lilac: {
    color: '#b3a0ea',
    outline:
      'M12 63C8 47 13 32 28 25C38 20 43 8 54 9C65 10 68 22 76 28C88 37 95 51 90 68C85 86 68 92 50 91C29 92 15 82 12 63Z'
  },
  mint: {
    color: '#72c4ae',
    outline:
      'M11 62C10 42 16 24 31 19C40 16 47 22 51 25C56 21 62 15 72 19C86 24 92 42 92 61C92 81 76 91 51 91C26 91 12 81 11 62Z',
    faceY: 48,
    wear: {
      hat: 'none',
      glasses: 'round',
      headphones: false,
      bowTie: false,
      color: '#274f46'
    }
  },
  peach: {
    color: '#f2ab7f',
    outline:
      'M10 56C10 35 27 21 48 21C70 18 88 29 91 50C96 71 85 85 66 90C45 94 24 89 15 75C11 69 10 63 10 56Z',
    faceY: 44,
    wear: {
      hat: 'none',
      glasses: 'none',
      headphones: false,
      bowTie: true,
      color: '#713d32',
      fabric: true
    }
  },
  sky: {
    color: '#78b4ed',
    outline:
      'M16 58C15 35 29 15 50 15C72 15 85 34 85 58C85 79 70 90 51 90C30 90 16 79 16 58Z',
    scale: 1,
    wear: {
      hat: 'none',
      glasses: 'none',
      headphones: true,
      bowTie: false,
      color: '#304c69'
    }
  },
  rose: {
    color: '#eb8cb2',
    outline:
      'M10 45C8 28 20 16 35 16C43 16 48 20 52 24C58 16 69 14 78 19C91 25 96 40 90 56C84 72 68 86 55 91C50 93 43 90 36 86C21 78 12 63 10 45Z',
    faceY: 43
  },
  honey: {
    color: '#eec45c',
    outline:
      'M15 64C12 43 24 20 44 12C53 8 62 14 71 21C85 33 91 50 89 67C86 84 72 91 51 91C32 91 18 82 15 64Z',
    faceY: 50
  },
  periwinkle: {
    color: '#9ba8e8',
    outline:
      'M17 57C16 37 25 24 48 23C71 22 85 35 85 57C87 78 72 89 50 89C28 89 17 77 17 57Z',
    scale: 1.02,
    faceY: 52,
    wear: {
      hat: 'beret',
      glasses: 'none',
      headphones: false,
      bowTie: false,
      color: '#55466f'
    }
  },
  sage: {
    color: '#9bb78e',
    outline:
      'M10 67C7 49 17 30 33 24C43 20 48 10 60 11C73 12 84 25 89 44C96 65 87 80 74 86C60 93 39 92 26 86C17 82 12 75 10 67Z',
    faceX: 51
  }
}

const material = {
  face: 'mouth',
  faceX: 50,
  faceY: 49,
  faceScale: 0.91,
  ink: '#282432',
  shading: 'fabric',
  depth: 0.78,
  roundness: 1,
  light: 305,
  shadow: 0.87,
  highlight: 1.18,
  rim: 0.72,
  spread: 1.6,
  lightFront: 48,
  shine: 0.16,
  sheen: 0.24,
  backSoftness: 0.85,
  vivid: 0.32,
  fur: {
    length: 0.85,
    density: 1.35,
    fuzz: 0.55,
    clumps: 0.48,
    curl: 0.42,
    gravity: 0.65
  }
} satisfies Omit<BotAvatarDrawConfig, 'path' | 'color'>

/** One material and framing for both animated and generated still avatars. */
export function createOdyRenderer(hue: HueName) {
  const { outline, scale: boxScale = 1, ...design } = designs[hue]
  const config: BotAvatarDrawConfig = {
    ...material,
    ...design,
    path: new Path2D(outline),
    typeKey: `actovia-ody-${hue}`
  }

  return (
    context: CanvasRenderingContext2D,
    size: number,
    dpr: number,
    pose: BotAvatarPose,
    still = false
  ) => {
    const box = size * boxScale
    const offset = (size - box * BOT_AVATAR_OVERSCAN) / 2
    context.setTransform(
      dpr,
      0,
      0,
      dpr,
      offset * dpr,
      (offset - box * BOT_AVATAR_RISE) * dpr
    )
    drawBotAvatarFrame(context, box, pose, { ...config, still })
  }
}
