<script setup lang="ts">
import { computed } from 'vue'
import { useAtlas } from '../atlas/useAtlas'
import { groupLabel, sideLabels } from '../model/catalog'
import { toothPosition, type Part } from '../model/parts'

const props = defineProps<{ part: Part; compact?: boolean }>()
const { state } = useAtlas()
const tint = computed(() => {
  const color = parseInt(props.part.color.slice(1), 16)
  return `rgba(${color >> 16},${(color >> 8) & 255},${color & 255},0.34)`
})
</script>

<template>
  <span class="code-chip" :style="{ '--c-soft': tint }">{{ part.fdi ? toothPosition(part.fdi) : part.id }}</span>
  <span v-if="compact" class="peek-name">{{ part.zh }}</span>
  <span class="meta-text">{{ groupLabel(part) }} · {{ sideLabels[part.side] }}</span>
  <span v-if="state.hidden.has(part.id)" class="hide-tag">已隐藏</span>
</template>
