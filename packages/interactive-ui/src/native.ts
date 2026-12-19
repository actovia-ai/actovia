import { z } from 'zod'

import { resolveMarkupUI } from './data'
import { compileMarkupUI, type MarkupUI } from './markup'

// The native client loads this bundled compiler from its app resources. The
// model's markup is a function argument and never JavaScript source.
z.config({ jitless: true })
Object.assign(globalThis, {
  compileActoviaUI(source: string, closed: boolean): string | null {
    const document = compileMarkupUI(source, closed)
    return document
      ? JSON.stringify({
          version: document.version,
          nodes: document.nodes,
          defaults: Object.fromEntries(document.defaults)
        })
      : null
  },
  resolveActoviaUI(documentJSON: string, valuesJSON: string): string | null {
    // Both arguments are serialized by the native host from its compiled document and input state.
    try {
      const { version, nodes, defaults } = JSON.parse(documentJSON) as Omit<
        MarkupUI,
        'defaults'
      > & { defaults: Record<string, number> }
      const document = {
        version,
        nodes,
        defaults: new Map(Object.entries(defaults))
      }
      const values = new Map([
        ...document.defaults,
        ...Object.entries(JSON.parse(valuesJSON) as Record<string, number>)
      ])
      return JSON.stringify(resolveMarkupUI(document, values))
    } catch {
      return null
    }
  }
})
