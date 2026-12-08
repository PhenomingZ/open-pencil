import { populateFigPage } from '@open-pencil/core/io/formats/fig'
import type { SceneGraph } from '@open-pencil/scene-graph'

/** Finds older Preview captures saved before Loomary recorded the changed page with its revision. */
export function newestLoomaryPreviewPage(
  graph: SceneGraph,
  previous?: SceneGraph
): string | undefined {
  const candidates = graph.getPages().flatMap((page) => {
    const revision = /^Preview \/.* · Design ([1-9]\d*)$/.exec(page.name)?.[1]
    return revision && !previous?.getNode(page.id) ? [{ page, revision: Number(revision) }] : []
  })
  candidates.sort((a, b) => b.revision - a.revision)
  for (const { page } of candidates) {
    populateFigPage(graph, page.id)
    const captured = graph
      .getChildren(page.id)
      .some(
        (frame) =>
          frame.type === 'FRAME' &&
          frame.visible &&
          frame.pluginData.some(
            (entry) =>
              entry.pluginId === 'loomary' &&
              entry.key === 'preview-design-source-v1' &&
              entry.value
          )
      )
    if (captured) return page.id
  }
}
