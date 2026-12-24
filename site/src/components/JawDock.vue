<script setup lang="ts">
import { computed } from 'vue'
import type { AtlasState } from '../atlas/state'
import { jawVisible } from '../scene/jaw'
import Icon from './Icon.vue'

const props = defineProps<{ state: AtlasState }>()
const emit = defineEmits<{ toggle: []; change: [angle: number] }>()
const degrees = computed(() => Math.round(props.state.jawAngle))
</script>

<template>
  <div id="jawDock" class="jaw-dock" role="group" aria-label="下颌开合" :hidden="!jawVisible(state)">
    <button id="jawPlay" type="button" class="jaw-play" aria-label="自动演示下颌开合" title="自动演示开合"
      :aria-pressed="state.jawPlaying" @click="emit('toggle')">
      <i data-ico="play"><Icon name="play" /></i><i data-ico="pause"><Icon name="pause" /></i>
    </button>
    <label class="jaw-slider">
      <span class="jaw-meta">
        <span class="jaw-title">下颌开合</span>
        <span id="jawState" class="jaw-state">{{ degrees < 1 ? '闭口' : degrees > 28 ? '大张口' : '张口' }}</span>
      </span>
      <input id="jawRange" type="range" min="0" max="30" step="1" :value="degrees" aria-label="下颌张开角度"
        :aria-valuetext="degrees + ' 度'" :style="{ '--jp': (state.jawAngle / 30 * 100).toFixed(1) + '%' }"
        @input="emit('change', ($event.currentTarget as HTMLInputElement).valueAsNumber)">
    </label>
    <output id="jawDeg" class="jaw-deg" for="jawRange">{{ degrees }}°</output>
  </div>
</template>
