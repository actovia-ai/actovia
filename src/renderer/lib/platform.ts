import { IS_WEB_CLIENT } from '@actovia/shared/constants/systems'

export const IS_MAC_DESKTOP =
  !IS_WEB_CLIENT &&
  typeof window !== 'undefined' &&
  window.electron?.process?.platform === 'darwin'

/** Only macOS places native window buttons inside the app's top-left row. */
export const HAS_MAC_TRAFFIC_LIGHTS = IS_MAC_DESKTOP
