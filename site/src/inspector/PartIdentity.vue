<script setup lang="ts">
import { useAtlas } from '../atlas/useAtlas'
import { groupLabel, sideLabels } from '../model/catalog'
import type { Part } from '../model/parts'

defineProps<{ part: Part; compact?: boolean }>()
const { state } = useAtlas()
</script>

<template>
  <span v-if="compact" class="peek-name">{{ part.zh }}</span>
  <span class="meta-text">{{ groupLabel(part) }} · {{ sideLabels[part.side] }}</span>
  <span v-if="state.hidden.has(part.id)" class="hide-tag">已隐藏</span>
</template>
