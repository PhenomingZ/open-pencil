<script setup lang="ts">
import { useEditorCommands } from '@open-pencil/vue/editor/commands'
import { useViewportKind } from '@open-pencil/vue/editor/viewport-kind'
import { useMessages } from '@open-pencil/vue/i18n'

import { createPlaceMenuActions } from '@/app/document/io/place'
import { useEditorStore } from '@/app/editor/active-store'
import { requestLoomaryDesignRefresh } from '@/app/runtime/loomary-workspace'
import { createSaveMenuActions } from '@/app/shell/menu/save-actions'
import AppButton from '@/components/ui/button/AppButton.vue'
import IconButton from '@/components/ui/button/IconButton.vue'

import ZoomDropdown from './ZoomDropdown.vue'

const menu = useMessages('menu')
const panels = useMessages('panels')
const common = useMessages('common')
const store = useEditorStore()
const { isMobile } = useViewportKind()
const { getCommand } = useEditorCommands()
const undo = getCommand('edit.undo')
const redo = getCommand('edit.redo')
const { save } = createSaveMenuActions()
const { place } = createPlaceMenuActions()
</script>

<template>
  <div
    data-test-id="loomary-design-toolbar"
    class="flex h-10 shrink-0 items-center gap-1 border-b border-border bg-panel px-2"
  >
    <IconButton
      v-if="!isMobile"
      :label="menu.toggleUI"
      :active="store.state.showUI"
      data-test-id="loomary-design-toggle-panels"
      toggle
      @click="store.state.showUI = !store.state.showUI"
    >
      <icon-lucide-panels-top-left class="size-4" />
    </IconButton>
    <IconButton :label="undo.label" :disabled="!undo.enabled.value" @click="undo.run()">
      <icon-lucide-undo-2 class="size-4" />
    </IconButton>
    <IconButton :label="redo.label" :disabled="!redo.enabled.value" @click="redo.run()">
      <icon-lucide-redo-2 class="size-4" />
    </IconButton>
    <IconButton :label="panels.image" data-test-id="loomary-design-place-image" @click="place">
      <icon-lucide-image-plus class="size-4" />
    </IconButton>
    <div class="flex-1" />
    <IconButton
      :label="common.refresh"
      data-test-id="loomary-design-reload"
      @click="requestLoomaryDesignRefresh"
    >
      <icon-lucide-refresh-cw class="size-4" />
    </IconButton>
    <ZoomDropdown />
    <AppButton size="xs" variant="soft" data-test-id="loomary-design-save" @click="save">
      {{ menu.save }}
    </AppButton>
  </div>
</template>
