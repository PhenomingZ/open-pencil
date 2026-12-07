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
