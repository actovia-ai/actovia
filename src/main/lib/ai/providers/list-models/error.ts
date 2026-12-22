/**
 * Model-list failures carry safe diagnostics. Provider response bodies may
 * contain credentials or arbitrary proxy HTML, so don't expose them.
 */
export class ModelListError extends Error {
  readonly status: number
  readonly requestId: string | undefined
  readonly providerCode: string | undefined

  constructor(response: Response, body?: unknown) {
    super(`Model list request failed (HTTP ${response.status})`)
    this.name = 'ModelListError'
    this.status = response.status
    const data =
      body && typeof body === 'object'
        ? (body as {
            request_id?: unknown
            error?: { code?: unknown; type?: unknown; status?: unknown }
          })
        : undefined
    const id =
      response.headers.get('request-id') ??
      response.headers.get('x-request-id') ??
      data?.request_id
    this.requestId =
      typeof id === 'string' && /^[\w.-]{1,128}$/u.test(id) ? id : undefined
    const code = data?.error?.code ?? data?.error?.type ?? data?.error?.status
    this.providerCode =
      typeof code === 'string' && /^[A-Za-z_]{1,64}$/u.test(code)
        ? code
        : undefined
  }

  static async from(response: Response): Promise<ModelListError> {
    // Only retain machine-readable diagnostics, never arbitrary provider text.
    const body: unknown = await response.json().catch(() => undefined)
    return new ModelListError(response, body)
  }
}

export function modelListErrorMessage(error: unknown): string {
  if (error instanceof ModelListError) {
    if (error.providerCode === 'API_KEY_INVALID')
      return 'Invalid API key. Check the saved key and try again.'
    switch (error.status) {
      case 401:
        return 'Invalid API key. Check the saved key and try again.'
      case 403:
        return 'Access denied. Check your API key permissions.'
      case 404:
        return 'Model endpoint not found. Check the base URL.'
      case 429:
        return 'Rate limit reached. Try again in a moment.'
      default:
        return `Could not fetch models (HTTP ${error.status}). Check the provider and try again.`
    }
  }
  if (error instanceof SyntaxError)
    return 'The provider returned an invalid model list.'
  return 'Could not reach the model endpoint. Check the base URL and connection.'
}
