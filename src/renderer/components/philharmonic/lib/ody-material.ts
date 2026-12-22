import type { BotAvatarDrawConfig } from 'bot-avatars'

import type { HueName } from './hue'

export const ODY_COLORS = {
  lilac: '#beaafa',
  mint: '#79d5bc',
  peach: '#f4b08d',
  sky: '#8cbdf5',
  rose: '#f5a8c8',
  honey: '#f3d18e',
  periwinkle: '#a1b2ed',
  sage: '#a7cb96'
} satisfies Record<HueName, string>

// Each color has a slightly different silhouette, with the same gentle
// facial proportions. The paths share the same 100 × 100 drawing box.
export const ODY_SHAPES = {
  lilac:
    'M11 64C8 41 20 21 39 16C52 12 58 8 66 13C76 19 88 36 91 57C94 79 80 89 55 90C29 91 14 83 11 64Z',
  mint: 'M11 66C8 49 19 34 35 25C47 18 49 9 60 13C75 18 88 42 91 63C94 82 76 90 50 90C27 90 15 83 11 66Z',
  peach:
    'M10 61C9 41 21 23 43 20C65 16 83 23 90 43C97 63 91 81 75 87C59 93 34 92 21 83C13 77 10 70 10 61Z',
  sky: 'M11 58C11 33 27 14 51 14C76 14 90 33 90 57C91 81 74 90 51 90C28 90 11 80 11 58Z',
  rose: 'M11 67C9 39 24 16 47 13C69 10 84 23 89 46C94 67 90 82 76 87C63 92 40 91 27 86C17 82 12 76 11 67Z',
  honey:
    'M10 58C10 38 22 24 39 21C51 17 65 18 77 25C87 31 93 44 92 61C91 81 74 89 51 90C27 91 11 82 10 58Z',
  periwinkle:
    'M10 63C9 44 26 27 39 17C47 11 55 11 64 18C77 29 92 48 91 65C90 83 74 90 51 90C27 90 11 83 10 63Z',
  sage: 'M12 69C7 50 17 27 37 17C52 10 69 10 79 25C89 41 95 61 88 76C81 89 63 92 43 90C26 88 16 82 12 69Z'
} satisfies Record<HueName, string>

/** Shared by the live Canvas and the generated still avatars. */
export const ODY_MATERIAL = {
  face: 'mouth',
  faceX: 54,
  faceY: 49,
  faceScale: 0.79,
  ink: '#282432',
  shading: 'plastic',
  depth: 0.72,
  roundness: 1,
  light: 305,
  typeKey: 'actovia-ody',
  shadow: 0.32,
  highlight: 0.9,
  rim: 0.7,
  spread: 1.85
} satisfies Omit<BotAvatarDrawConfig, 'path' | 'color'>
