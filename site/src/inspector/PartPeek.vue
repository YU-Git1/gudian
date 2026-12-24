<script setup lang="ts">
import { onMounted, onUnmounted, ref, useTemplateRef } from 'vue'
import { useAtlas } from '../atlas/useAtlas'
import Icon from '../components/Icon.vue'
import type { Part } from '../model/parts'
import PartActions from './PartActions.vue'
import PartIdentity from './PartIdentity.vue'

defineProps<{ part: Part }>()
const { panels, selection } = useAtlas()
const menuOpen = ref(false)
const more = useTemplateRef<HTMLButtonElement>('more')
function dismiss(event: MouseEvent) {
  if (menuOpen.value && !(event.target as Element).closest('[data-act="more"]')) menuOpen.value = false
}
function escape(event: KeyboardEvent) {
  if (!menuOpen.value) return
  event.preventDefault()
  menuOpen.value = false
  more.value?.focus({ preventScroll: true })
}
onMounted(() => document.addEventListener('click', dismiss))
onUnmounted(() => document.removeEventListener('click', dismiss))
</script>

<template>
  <div class="peek" :class="{ dental: part.fdi }" @keydown.esc="escape">
    <div class="peek-head">
      <button class="peek-main" data-act="expand" :aria-label="'展开「' + part.zh + '」的造型要点'" @click="panels.expandSheet(true)">
        <PartIdentity :part="part" compact />
        <span class="peek-more" aria-hidden="true"><Icon name="next" /></span>
      </button>
      <button class="peek-close" data-act="close" aria-label="取消选择" @click="selection.select(null)"><Icon name="close" /></button>
    </div>
    <div class="peek-acts">
      <PartActions compact />
      <button ref="more" class="peek-act peek-more-btn" data-act="more" aria-haspopup="true" :aria-expanded="menuOpen"
        aria-controls="peekMenu" @click="menuOpen = !menuOpen">更多</button>
    </div>
    <div id="peekMenu" class="peek-menu" role="group" aria-label="更多操作" :hidden="!menuOpen">
      <PartActions compact more />
    </div>
  </div>
</template>
