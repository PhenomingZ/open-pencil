import { expect, test } from 'bun:test'

import { nextTick, reactive } from 'vue'

import { SceneGraph } from '@open-pencil/scene-graph'

import { watchLoomaryDesignContext } from '@/app/runtime/loomary-design-context'

test('reports the open page, selected image and highlighted text to the host', async () => {
  const graph = new SceneGraph()
  const home = graph.addPage('Homepage')
  const about = graph.addPage('About')
  const headline = graph.createNode('TEXT', home.id, {
    name: 'Headline',
    text: 'Welcome to Loomary'
  })
  const photo = graph.createNode('RECTANGLE', home.id, {
    name: 'Photo',
    fills: [{ type: 'IMAGE', visible: true, opacity: 1, color: { r: 0, g: 0, b: 0, a: 1 } }]
  })
  const state = reactive({
    currentPageId: home.id,
    selectedIds: new Set<string>(),
    editingTextId: null as string | null,
    sceneVersion: 0,
    textSelectionVersion: 0
  })
  let highlightedText = 'Loomary'
  const store = {
    state,
    graph,
    textEditor: { getSelectedText: () => highlightedText }
  }
  const updates: Array<{ type: string; context: string }> = []
  const stop = watchLoomaryDesignContext(
    store,
    {
      postMessage(update, origin) {
        expect(origin).toBe('https://loomary.example')
        updates.push(update)
      }
    },
    'https://loomary.example'
  )

  expect(updates).toHaveLength(1)
  state.selectedIds = new Set([headline.id, photo.id])
  state.editingTextId = headline.id
  state.textSelectionVersion++
  await nextTick()
  expect(updates.at(-1)?.type).toBe('loomary:design-context')
  expect(JSON.parse(updates.at(-1)?.context ?? 'null')).toMatchObject({
    pageId: home.id,
    selectedCount: 2,
    layers: [
      { id: headline.id, kind: 'TEXT', selectedText: 'Loomary' },
      { id: photo.id, kind: 'RECTANGLE', hasImage: true }
    ]
  })

  highlightedText = 'Welcome'
  state.textSelectionVersion++
  await nextTick()
  expect(JSON.parse(updates.at(-1)?.context ?? 'null')).toMatchObject({
    layers: [{ selectedText: 'Welcome' }, { id: photo.id }]
  })

  state.currentPageId = about.id
  state.editingTextId = null
  state.selectedIds.clear()
  await nextTick()
  expect(JSON.parse(updates.at(-1)?.context ?? 'null')).toMatchObject({
    pageId: about.id,
    selectedCount: 0,
    layers: []
  })
  stop()
  state.currentPageId = home.id
  await nextTick()
  expect(updates).toHaveLength(4)
})
