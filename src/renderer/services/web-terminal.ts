import {
  WEB_CLIENT_HEADER,
  WEB_SESSION_EVENT,
  type WebTerminalStatus
} from '@actovia/shared/types/web-terminal'

export async function webTerminalRequest<T>(
  path = '',
  body?: unknown
): Promise<T> {
  const response = await fetch(`/api/web-terminal${path}`, {
    method: body === undefined ? 'GET' : 'POST',
    credentials: 'same-origin',
    cache: 'no-store',
    signal: AbortSignal.timeout(15_000),
    headers: { 'Content-Type': 'application/json', [WEB_CLIENT_HEADER]: '1' },
    ...(body === undefined ? {} : { body: JSON.stringify(body) })
  })
  if (!response.ok) throw new Error('Web terminal request failed.')
  return response.json() as Promise<T>
}

export async function getWebTerminalStatus(): Promise<WebTerminalStatus> {
  const status = await webTerminalRequest<WebTerminalStatus>()
  if (
    typeof status?.paired !== 'boolean' ||
    typeof status.unlocked !== 'boolean'
  )
    throw new Error('Invalid web terminal status.')
  return status
}
export const renameWebTerminal = (name: string) =>
  webTerminalRequest<{ name: string }>('/name', { name })
export async function lockWebTerminal() {
  await webTerminalRequest('/lock', {})
  window.dispatchEvent(new CustomEvent(WEB_SESSION_EVENT, { detail: 'lock' }))
}
export async function forgetWebTerminal() {
  await webTerminalRequest('/forget', {})
  window.dispatchEvent(new CustomEvent(WEB_SESSION_EVENT, { detail: 'forget' }))
}
