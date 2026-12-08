import { expect, spyOn, test } from 'bun:test'

import { fontManager } from '@open-pencil/core/text'
import { repoPath } from '@open-pencil/test-support/paths'

import { loadLoomaryFont } from '@/app/editor/fonts/loomary'

test.each([
  ['Loomary Hero Manrope', 'ExtraBold', 'manrope.ttf'],
  ['Loomary Outfit', 'SemiBold', 'outfit.woff2'],
  ['Manrope', 'Medium', 'manrope.ttf']
])('loads the saved %s %s face without substitution', async (family, style, filename) => {
  const asset = `/loomary-fonts/v1/${filename}`
  const bytes = await Bun.file(repoPath(`public${asset}`)).arrayBuffer()
  const fetch = spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
    if (input !== asset) throw new Error(`Unexpected font request: ${input}`)
    return new Response(bytes)
  })

  try {
    expect(await loadLoomaryFont(family, style, 'Build something real')).not.toBeNull()
    expect(fontManager.loadedFontSource(family, style)).toBe('registered')
  } finally {
    fetch.mockRestore()
  }
})
