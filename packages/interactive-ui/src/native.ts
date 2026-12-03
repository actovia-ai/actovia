import { z } from 'zod'

import { compileMarkupUI } from './markup'

// The native client loads this bundled compiler from its app resources. The
// model's markup is a function argument and never JavaScript source.
z.config({ jitless: true })
Object.assign(globalThis, {
  compileActoviaUI(source: string, closed: boolean): string | null {
    const document = compileMarkupUI(source, closed)
    return document
      ? JSON.stringify({
          nodes: document.nodes,
          defaults: Object.fromEntries(document.defaults)
        })
      : null
  }
})
