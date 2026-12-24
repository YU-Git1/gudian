<script setup lang="ts">
import { parts } from '../model/parts'

defineEmits<{ select: [id: string, focus: boolean] }>()
</script>

<template>
  <div id="labels" class="labels" aria-hidden="true">
    <button v-for="part in parts" :key="part.id" class="tag" :class="{ tooth: part.fdi }" type="button"
      :data-id="part.id" tabindex="-1" style="display: none"
      @click.stop="$emit('select', part.id, false)" @dblclick.stop="$emit('select', part.id, true)">
      <i :style="{ background: part.color }"></i>{{ part.zh }}
    </button>
    <svg class="leaders" aria-hidden="true">
      <line class="leader sel" style="display: none" />
      <circle class="leader-dot sel" r="3.2" style="display: none" />
    </svg>
  </div>
</template>
