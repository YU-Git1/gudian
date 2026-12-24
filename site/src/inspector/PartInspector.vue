<script setup lang="ts">
import { computed, useTemplateRef, watch } from 'vue'
import { useAtlas } from '../atlas/useAtlas'
import AtlasOverview from './AtlasOverview.vue'
import PartDetail from './PartDetail.vue'
import PartPeek from './PartPeek.vue'

const { state, panels, selection } = useAtlas()
const { selected } = selection
const body = useTemplateRef<HTMLElement>('body')
const visible = computed(() => !state.lightOpen && (state.mobile ? state.sheetOpen : !state.inspectorCollapsed))

watch(() => [state.selected, state.sheetExpanded, state.hidden], () => {
  if (body.value) body.value.scrollTop = 0
}, { flush: 'post' })
</script>

<template>
  <aside id="inspector" class="inspector" :class="{ open: state.sheetOpen, expanded: state.sheetExpanded }"
    aria-label="分件详情" :inert="!visible" :aria-hidden="!visible">
    <button id="sheetGrip" class="sheet-grip only-mobile" aria-label="收起"
      @click="state.sheetExpanded ? panels.expandSheet(false) : panels.closeInspector()"><span></span></button>
    <div id="inspBody" ref="body">
      <AtlasOverview v-if="!selected" />
      <PartPeek v-else-if="state.mobile && !state.sheetExpanded" :key="selected.id" :part="selected" />
      <PartDetail v-else :part="selected" />
    </div>
  </aside>
</template>
