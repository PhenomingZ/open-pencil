import { expect, test } from 'bun:test'

import { exportFigFile, isFigPagePending, parseFigFile } from '@open-pencil/core/io/formats/fig'
import { initCodec } from '@open-pencil/kiwi/fig/codec'
import { SceneGraph } from '@open-pencil/scene-graph'

import { newestLoomaryPreviewPage } from '@/app/document/io/loomary-preview-page'

test('opens the newest saved Preview capture after an empty first page', async () => {
  await initCodec()
  const source = new SceneGraph()
  const older = source.addPage('Preview / · Design 9')
  const newest = source.addPage('Preview / · Design 14')
  source.addPage('Preview / · Design 15')
  for (const page of [older, newest]) {
    source.createNode('FRAME', page.id, {
      width: 1440,
      height: 900,
      pluginData: [
        { pluginId: 'loomary', key: 'preview-design-source-v1', value: '{"viewport":"desktop"}' }
      ]
    })
  }
  const bytes = await exportFigFile(source)
  const document = await parseFigFile(bytes.slice().buffer, { populate: 'none' })
  const [blank, oldCapture, newCapture] = document.getPages()
  expect(blank.name).toBe('Page 1')
  expect(newestLoomaryPreviewPage(document)).toBe(newCapture.id)
  expect(isFigPagePending(document, oldCapture.id)).toBe(true)
  expect(isFigPagePending(document, blank.id)).toBe(true)
  expect(newestLoomaryPreviewPage(document, document)).toBeUndefined()
})
