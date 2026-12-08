<script setup lang="ts">
import { invoke } from '@tauri-apps/api/core'
import { listen } from '@tauri-apps/api/event'
import { useHead } from '@unhead/vue'
import { useEventListener, whenever } from '@vueuse/core'
import { computed, onMounted, onUnmounted, provide, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'

import { readEmbedderOrigin } from '@open-pencil/embed'
import { errorMessage } from '@open-pencil/std/errors'
import { useMessages } from '@open-pencil/vue/i18n'

import {
  aiSetupDialogOpen,
  offerAISetupOnFirstRun
} from '@/app/ai/models/settings/onboarding/dialog'
import { exposeAutomationTestRequests } from '@/app/automation/bridge/test-hooks'
import { startMCPRuntime, stopMCPRuntime } from '@/app/automation/mcp/runtime'
import { startWebMCP } from '@/app/automation/webmcp/runtime'
import { exposeCollaborationActions } from '@/app/browser-bridge'
import { offerCampaignPrompt, startCampaignClock } from '@/app/campaigns'
import { openingCloudLink, shownEditorStore, versionPreviewKey } from '@/app/cloud/integration'
import { useJoinRoom } from '@/app/collab/join'
import { bindDesktopRoomLinks } from '@/app/collab/room/links'
import { COLLAB_KEY, useCollab } from '@/app/collab/use'
import { openDemoDocument } from '@/app/demo/document'
import { startEmbedderBridge } from '@/app/document/io/embedder'
import { readFigDocument } from '@/app/document/io/fig'
import { newestLoomaryPreviewPage } from '@/app/document/io/loomary-preview-page'
import { openPendingFiles } from '@/app/document/io/pending-open'
import type { PendingOpenFile } from '@/app/document/io/pending-open'
import { openWebLinkFromLocation, withoutWebLinkParams } from '@/app/document/io/web-link'
import { setActiveEditorStore } from '@/app/editor/active-store'
import { focusNodesByName } from '@/app/editor/selection/focus'
import { notificationMessages } from '@/app/i18n/notifications'
import { appRuntimeConfig } from '@/app/runtime/config'
import { watchLoomaryDesignContext } from '@/app/runtime/loomary-design-context'
import { LOOMARY_TOOLS, LOOMARY_WORKSPACE } from '@/app/runtime/loomary-workspace'
import { useDocumentDrop } from '@/app/shell/document-drop'
import { useKeyboard } from '@/app/shell/keyboard/use'
import { useEditorMenu } from '@/app/shell/menu/use'
import { toast } from '@/app/shell/ui'
import { useEditorWheelGuard } from '@/app/shell/wheel/use'
import {
  activeTab,
  createHomeTab,
  ensureHomeTab,
  createDocumentTab,
  createTab,
  getActiveStore,
  getTabForStore,
  getTabsSnapshot,
  openFileInNewTab,
  tabCount,
  type Tab
} from '@/app/tabs'
import { syncTabAddress } from '@/app/tabs/address'
import { showImportedGraph } from '@/app/tabs/open/show'
import { isTauri } from '@/app/tauri/env'
import { offerUsageStatsPrompt, startSharing, usageStatsPrompt } from '@/app/telemetry'
import ColorSpaceBanner from '@/components/canvas/ColorSpaceBanner.vue'
import {
  CloudCreditsBanner,
  CloudCommunityBanner,
  CloudEditorUpdateBanner,
  CloudMovingBanner,
  CloudVersionDialog
} from '@/components/cloud/integration'
import CommandPalette from '@/components/commands/CommandPalette.vue'
import { useWarmWorkspaces } from '@/components/editor/useWarmWorkspaces'
import FileApiBanner from '@/components/FileApiBanner.vue'
import HomeWorkspace from '@/components/home/HomeWorkspace.vue'
import RenameSelectionDialog from '@/components/selection/RenameSelectionDialog.vue'
import LoadingScreen from '@/components/shell/LoadingScreen.vue'
import TabBar from '@/components/TabBar.vue'
import { IS_BROWSER } from '@/constants'

const route = useRoute()
/**
 * The active tab as it shows: a version of its document being previewed takes the document's
 * place, in a workspace of its own, until the history goes back to the document.
 */
const shown = computed(() => {
  const tab = activeTab.value
  if (!tab) return null
  return {
    tab: { ...tab, store: shownEditorStore(tab.store) },
    key: tab.id + versionPreviewKey(tab.store)
  }
})
const { workspaceFor, include: warmWorkspaces } = useWarmWorkspaces(() =>
  shown.value?.tab.kind === 'document' ? shown.value : null
)
// Shortcuts, menus, and the clipboard act on what the tab shows.
watch(
  () => shown.value?.tab.store,
  (store) => {
    if (store) setActiveEditorStore(store)
  }
)
const router = useRouter()
const createdInitialTab = tabCount() === 0
// Home is pinned first everywhere but tests and the demo, and opens in front, as Figma's does:
// it is where a design or a board is started, with or without recent files to list.
const pinHome = !LOOMARY_WORKSPACE && !appRuntimeConfig.test && !route.meta.demo
const showHomeFirst = route.path === '/' && pinHome
// The view stays mounted from /demo to /, so Home is pinned once a route that has it is reached.
watch(
  () => !LOOMARY_WORKSPACE && !appRuntimeConfig.test && !route.meta.demo,
  (pins) => {
    if (pins) ensureHomeTab()
  }
)
/**
 * A Cloud link's first tab is Home, beside which the document it opens gets its own tab; Home is
 * also where a link that fails or waits for a sign-in leaves the person, never an empty document.
 */
const opensCloudLink = ['documentId', 'shareId', 'invitationId'].some(
  (param) => typeof route.params[param] === 'string'
)
const collaboration = useMessages('collaboration')
const joinRoomFromInput = useJoinRoom()

/**
 * A share link opens its room in a tab of its own, so nothing editable shows before it. Home, where
 * the app has one, is pinned first behind it.
 */
function openFirstTab(): Tab {
  const roomId = typeof route.params.roomId === 'string' ? route.params.roomId : null
  if (pinHome) createHomeTab()
  if (roomId) {
    if (joinRoomFromInput(roomId) && activeTab.value) return activeTab.value
    toast.error(collaboration.value.invalidRoomLink)
    // A link that fails leaves the person on Home, not in an empty design.
    if (pinHome) return createHomeTab()
  }
  return showHomeFirst || opensCloudLink ? createHomeTab() : createTab()
}

// Block-scoped so the view does not keep the first tab's store after that tab closes.
{
  const firstTab = activeTab.value ?? openFirstTab()
  if (!LOOMARY_WORKSPACE && createdInitialTab && route.meta.demo && !appRuntimeConfig.test) {
    openDemoDocument(firstTab.store).catch((error: unknown) => {
      console.error('[Demo] Could not open the demo document:', error)
      toast.error(
        notificationMessages.get().openFileFailed({
          name: 'Demo',
          error: errorMessage(error)
        })
      )
    })
  }
}

// A first visit to the demo link is a first run too; the welcome there skips the tour offer.
const welcomeShown =
  !LOOMARY_WORKSPACE &&
  createdInitialTab &&
  (route.path === '/' || route.meta.demo) &&
  !appRuntimeConfig.test
    ? offerAISetupOnFirstRun({ inTour: route.meta.demo === true })
    : false
const sharingStarted = LOOMARY_WORKSPACE ? Promise.resolve() : startSharing()
// Release builds show campaigns, such as the donation ask; development and test runs would only
// be interrupted.
const showsCampaigns = import.meta.env.PROD && !appRuntimeConfig.test
// One question per launch: a first run is asked about usage stats once the welcome closes, and
// a later launch about usage stats if still unanswered, otherwise shows a campaign that is due.
if (welcomeShown) {
  startCampaignClock()
  whenever(
    () => !aiSetupDialogOpen.value,
    async () => {
      await sharingStarted
      offerUsageStatsPrompt('welcome')
    },
    { once: true }
  )
} else if (!LOOMARY_WORKSPACE) {
  // Asked once the window shows what it opened, not over the loading screen.
  whenever(
    () => !openingCloudLink.value,
    async () => {
      await sharingStarted
      offerUsageStatsPrompt('prompt')
      if (showsCampaigns && !usageStatsPrompt.value) void offerCampaignPrompt()
    },
    { once: true, immediate: true }
  )
}

useHead({ title: route.meta.demo ? 'Demo' : undefined })
useKeyboard()
useEditorMenu()
useDocumentDrop()

const collab = useCollab()
provide(COLLAB_KEY, collab)
if (!LOOMARY_WORKSPACE) {
  exposeCollaborationActions(collab, joinRoomFromInput)
  exposeAutomationTestRequests()
  syncTabAddress(router, route)
}

useEditorWheelGuard()

const fileAssociationCleanup = ref<(() => void) | null>(null)
const roomLinksCleanup = ref<(() => void) | null>(null)

/**
 * A drain that fails wholesale — the `take_pending_open` invoke, the event binding —
 * leaves the user staring at an app that ignored their double-click or their link.
 * Per-entry failures are already toasted inside `openPendingFiles`; this is the outer
 * net, and it must be visible, not console-only.
 */
function reportOpenFailure(error: unknown): void {
  console.error('[Open With]', error)
  toast.error(
    notificationMessages.get().openQueuedFilesFailed({
      error: errorMessage(error)
    })
  )
}

function openDocumentPaths(): string[] {
  return getTabsSnapshot()
    .map((tab) => tab.store.getSourceIdentity().path)
    .filter((path): path is string => path !== null)
}

/**
 * Drops the link params through the router, not through `history` directly: the router
 * keeps its own copy of the current URL in `history.state` and re-applies it on the next
 * navigation, which would put `file` and `node` back into the entry. Route and hash are
 * preserved, so the link works on `/`, `/rooms/:id` and `/demo` alike.
 */
function stripWebLinkParams(): void {
  void router.replace({
    path: route.path,
    query: withoutWebLinkParams(route.query),
    hash: route.hash
  })
}

/** The action both link handlers take; see `focusNodesByName`. */
async function selectNodeByName(name: string): Promise<boolean> {
  // A search the user overtook by switching pages is not a missing layer.
  return (await focusNodesByName(getActiveStore(), name)) !== 'missing'
}

async function openPendingAssociatedFiles(): Promise<void> {
  const files = await invoke<PendingOpenFile[]>('take_pending_open')
  await openPendingFiles(files, {
    openPaths: openDocumentPaths,
    selectByName: selectNodeByName,
    notify: toast.info
  })
}

// A deep link can block this drain on a modal file picker, so a second event must
// queue behind the first: overlapping drains would prompt twice for the same file.
let pendingOpenDrain: Promise<void> = Promise.resolve()

function drainPendingOpens(): Promise<void> {
  pendingOpenDrain = pendingOpenDrain.then(openPendingAssociatedFiles).catch(reportOpenFailure)
  return pendingOpenDrain
}

async function bindAssociatedFileOpen(): Promise<void> {
  if (!isTauri()) return
  fileAssociationCleanup.value = await listen('open-associated-files', () => {
    void drainPendingOpens()
  })
  await drainPendingOpens()
}

let stopWebMCP: (() => void) | undefined
let stopEmbedderBridge: (() => void) | undefined
let unmounted = false

async function showLoomaryDesignPage(
  store: Awaited<ReturnType<typeof openFileInNewTab>>,
  pageId: string
) {
  if (!store.graph.getPages().some((page) => page.id === pageId)) return false
  await store.switchPage(pageId, {
    beforePresentation: () => store.fitCurrentPageToViewport()
  })
  return store.state.currentPageId === pageId
}

function attachEmbedderBridge(): void {
  const embedder = readEmbedderOrigin(window.location.search)
  if (!embedder || window.parent === window || unmounted) return
  let embeddedDocument: Awaited<ReturnType<typeof openFileInNewTab>> | undefined
  let stopDesignContext: (() => void) | undefined
  let nextPageId: string | undefined
  function trackDesignContext(store: NonNullable<typeof embeddedDocument>, origin: string) {
    stopDesignContext?.()
    stopDesignContext = watchLoomaryDesignContext(store, window.parent, origin)
  }
  async function onPageMessage(event: MessageEvent) {
    if (event.origin !== embedder || event.source !== window.parent) return
    const message = event.data as { type?: unknown; pageId?: unknown } | null
    const pageId =
      typeof message?.pageId === 'string' && message.pageId.length <= 150
        ? message.pageId
        : undefined
    if (message?.type === 'loomary:design-open-page') {
      nextPageId = pageId
    } else if (message?.type === 'loomary:design-show-page' && event.ports[0]) {
      const port = event.ports[0]
      const ok =
        embeddedDocument && pageId && getTabForStore(embeddedDocument)
          ? await showLoomaryDesignPage(embeddedDocument, pageId).catch(() => false)
          : false
      port.postMessage({ ok })
      port.close()
    }
  }
  const stopPageMessages = LOOMARY_WORKSPACE
    ? useEventListener(window, 'message', onPageMessage)
    : undefined
  const stop = startEmbedderBridge(embedder, window, {
    async open(file) {
      const pageId = nextPageId
      nextPageId = undefined
      const current = LOOMARY_WORKSPACE ? embeddedDocument : undefined
      if (current && getTabForStore(current)) {
        if (current.hasUnsavedChanges()) throw new Error('The open design has unsaved changes')
        const imported = await readFigDocument(file)
        if (unmounted || !getTabForStore(current) || current.hasUnsavedChanges()) {
          throw new Error('The open design changed before the update was ready')
        }
        const preferred = imported.getPages().some((page) => page.id === pageId)
          ? pageId
          : (newestLoomaryPreviewPage(imported, current.graph) ?? current.state.currentPageId)
        await showImportedGraph(
          current,
          imported,
          () => current.setDocumentSource(file.name, 'fig'),
          undefined,
          preferred
        )
        if (!unmounted) trackDesignContext(current, embedder)
        return current
      }

      const store = await openFileInNewTab(
        file,
        LOOMARY_WORKSPACE
          ? {
              preferredPage: (graph) =>
                graph.getPages().some((page) => page.id === pageId)
                  ? pageId
                  : newestLoomaryPreviewPage(graph)
            }
          : undefined
      )
      if (LOOMARY_WORKSPACE) {
        embeddedDocument = store
        store.setHostRestrictions({ tools: LOOMARY_TOOLS })
        if (!unmounted) trackDesignContext(store, embedder)
      }
      return store
    },
    isOpen: (store) => getTabForStore(store) !== undefined
  })
  stopEmbedderBridge = () => {
    stopDesignContext?.()
    stopPageMessages?.()
    stop()
  }
}

onMounted(async () => {
  if (LOOMARY_WORKSPACE) {
    attachEmbedderBridge()
    return
  }
  stopWebMCP = startWebMCP(getActiveStore)
  await startMCPRuntime(getActiveStore)

  try {
    await bindAssociatedFileOpen()
  } catch (error) {
    reportOpenFailure(error)
  }

  try {
    roomLinksCleanup.value = await bindDesktopRoomLinks((roomId) => {
      if (!joinRoomFromInput(roomId)) toast.error(collaboration.value.invalidRoomLink)
    })
  } catch (error) {
    console.error('[Room link]', error)
  }

  // The browser twin of the deep link: the desktop build takes its links through the
  // deep-link plugin above, so only a real browser reads them off the address bar.
  if (IS_BROWSER && !isTauri()) {
    try {
      await openWebLinkFromLocation(window.location.search, stripWebLinkParams, {
        selectByName: selectNodeByName,
        notify: (message, level) => (level === 'error' ? toast.error : toast.info)(message)
      })
    } catch (error) {
      console.error('[Web link]', error)
    }
    attachEmbedderBridge()
  }
})

onUnmounted(() => {
  unmounted = true
  stopEmbedderBridge?.()
  stopWebMCP?.()
  void stopMCPRuntime()
  fileAssociationCleanup.value?.()
  roomLinksCleanup.value?.()
})
</script>

<template>
  <div data-test-id="editor-root" class="flex h-screen w-screen flex-col">
    <!-- First, because on the desktop it can be the window's title bar (`src/app/shell/title-bar`). -->
    <TabBar v-if="!LOOMARY_WORKSPACE" />
    <CloudMovingBanner />
    <FileApiBanner />
    <ColorSpaceBanner />
    <CloudCreditsBanner />
    <CloudEditorUpdateBanner />
    <CloudCommunityBanner />
    <RenameSelectionDialog />
    <CommandPalette v-if="!LOOMARY_WORKSPACE" />
    <HomeWorkspace
      v-if="!LOOMARY_WORKSPACE"
      v-show="activeTab && activeTab.kind !== 'document'"
      @new-document="createDocumentTab"
    />
    <CloudVersionDialog />
    <!-- Tabs shown lately keep their editor, so coming back finds it as it was left. -->
    <KeepAlive :include="warmWorkspaces">
      <component
        :is="workspaceFor(shown.key)"
        v-if="shown && shown.tab.kind === 'document'"
        :key="shown.key"
        :tab="shown.tab"
      />
    </KeepAlive>
    <LoadingScreen v-if="openingCloudLink" />
  </div>
</template>
