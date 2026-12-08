import { watch } from 'vue'

import type { EditorStore } from '@/app/editor/session'

const MAX_LAYERS = 12

type DesignContextStore = {
  readonly state: Pick<
    EditorStore['state'],
    'currentPageId' | 'editingTextId' | 'selectedIds' | 'sceneVersion' | 'textSelectionVersion'
  >
  readonly graph: Pick<EditorStore['graph'], 'getNode'>
  readonly textEditor?: Pick<NonNullable<EditorStore['textEditor']>, 'getSelectedText'> | null
}

/** Send only the page and selected layers to the Loomary host when they change. */
export function watchLoomaryDesignContext(
  store: DesignContextStore,
  host: Pick<Window, 'postMessage'>,
  origin: string
) {
  return watch(
    () => {
      const { currentPageId, editingTextId, selectedIds, sceneVersion, textSelectionVersion } =
        store.state
      // Graph properties and text ranges change independently of the selected IDs.
      void sceneVersion
      void textSelectionVersion
      const page = store.graph.getNode(currentPageId)
      if (!page) return null

      const ids = new Set(selectedIds)
      if (editingTextId) ids.add(editingTextId)
      const layers = []
      for (const id of ids) {
        const node = store.graph.getNode(id)
        if (!node) continue
        layers.push({
          id,
          name: node.name.slice(0, 140),
          kind: node.type,
          hasImage: node.fills.some((fill) => fill.type === 'IMAGE' && fill.visible),
          text: node.type === 'TEXT' ? node.text.slice(0, 240) : undefined,
          selectedText:
            id === editingTextId ? store.textEditor?.getSelectedText().slice(0, 240) : undefined
        })
        if (layers.length === MAX_LAYERS) break
      }

      return JSON.stringify({
        pageId: page.id,
        pageName: page.name.slice(0, 140),
        selectedCount: ids.size,
        layers
      })
    },
    (context) => host.postMessage({ type: 'loomary:design-context', context }, origin),
    { immediate: true, flush: 'post' }
  )
}
