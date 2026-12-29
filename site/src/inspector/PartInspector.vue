<script setup lang="ts">
import { computed, useTemplateRef, watch } from 'vue'
import { useAtlas } from '../atlas/useAtlas'
import PartDetail from './PartDetail.vue'
import PartPeek from './PartPeek.vue'

const { state, selection } = useAtlas()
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
    <div id="inspBody" ref="body">
      <template v-if="selected">
        <PartPeek v-if="state.mobile && !state.sheetExpanded" :key="selected.id" :part="selected" />
        <PartDetail v-else :part="selected" />
      </template>
    </div>
  </aside>
</template>
