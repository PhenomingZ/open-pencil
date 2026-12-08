import type { Tool } from '@open-pencil/core'
import { readEmbedderOrigin } from '@open-pencil/embed'

import { IS_BROWSER } from '@/constants'

export const LOOMARY_WORKSPACE =
  import.meta.env.VITE_LOOMARY_WORKSPACE === '1' &&
  IS_BROWSER &&
  window.parent !== window &&
  readEmbedderOrigin(window.location.search) !== null

export const LOOMARY_TOOLS: ReadonlySet<Tool> = new Set([
  'SELECT',
  'FRAME',
  'RECTANGLE',
  'TEXT',
  'HAND'
])

/** Asks the project host to reopen its saved design using its existing storage connection. */
export function requestLoomaryDesignRefresh() {
  const origin = readEmbedderOrigin(window.location.search)
  if (origin) window.parent.postMessage({ type: 'loomary:design-refresh' }, origin)
}
