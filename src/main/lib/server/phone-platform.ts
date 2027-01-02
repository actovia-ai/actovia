/** Only for mobile feature selection, never for authentication or Web access.
 * Pre-header Android builds used OkHttp's default user agent. iOS uses URLSession.
 * Device names are user-editable and carry no platform information. */
export function phonePlatform(headers: Headers): 'android' | 'ios' {
  const platform = headers.get('X-Actovia-Platform')
  if (platform === 'android' || platform === 'ios') return platform
  return /^okhttp\/\d/iu.test(headers.get('User-Agent') ?? '')
    ? 'android'
    : 'ios'
}
