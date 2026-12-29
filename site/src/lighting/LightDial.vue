<script setup lang="ts">
import { computed } from 'vue'
import { createDialControls, projectDial } from './dial'
import { lightColor, type Direction, type Light } from './light'

const props = defineProps<{ light: Light; locked?: boolean }>()
const emit = defineEmits<{ update: [direction: Direction]; commit: [] }>()
const controls = createDialControls(() => props.light, next => emit('update', next), () => emit('commit'))
const globe = computed(() => projectDial(props.light))
const tint = computed(() => {
  const color = lightColor(props.light.temp).convertLinearToSRGB()
  const rgb = color.toArray().map(channel => Math.round(Math.max(0, Math.min(1, channel)) * 255)).join(',')
  return { '--lc': `rgb(${rgb})`, '--halo': `rgba(${rgb},.72)` }
})
</script>

<template>
  <div
    id="lightDial" class="lp-dial" :class="{ 'is-locked': locked }" role="slider" :tabindex="locked ? -1 : 0" :style="tint"
    :aria-disabled="locked || undefined"
    :aria-label="locked ? '内窥镜光源跟随镜头，无需调整光位' : '光源位置球，左右键调方位，上下键调仰角，按住 Shift 加快'"
    aria-valuemin="-180" aria-valuemax="180" :aria-valuenow="Math.round(light.az)"
    :aria-valuetext="locked ? '跟随镜头' : globe.description"
    @pointerdown="!locked && controls.start($event)" @pointermove="!locked && controls.move($event)"
    @pointerup="!locked && controls.end($event)" @pointercancel="!locked && controls.end($event)"
    @lostpointercapture="!locked && controls.end($event)" @keydown="!locked && controls.keydown($event)"
  >
    <svg class="dial-globe" viewBox="0 0 100 100" aria-hidden="true">
      <defs>
        <radialGradient id="lpGlobeFill" :cx="globe.centerX" cy="50" gradientUnits="userSpaceOnUse" r="76">
          <stop stop-color="#ffd6e2" stop-opacity=".62"/>
          <stop offset=".55" stop-color="#e0487b" stop-opacity=".39"/>
          <stop offset="1" stop-color="#651832" stop-opacity=".17"/>
        </radialGradient>
        <radialGradient id="lpRim">
          <stop offset=".6" stop-color="#190a10" stop-opacity="0"/>
          <stop offset=".96" stop-color="#190a10" stop-opacity=".36"/>
          <stop offset="1" stop-color="#ff96b9" stop-opacity=".24"/>
        </radialGradient>
      </defs>
      <circle cx="50" cy="50" r="43" fill="#2d1620"/>
      <path id="lightFace" :d="globe.face" :transform="globe.transform" fill="url(#lpGlobeFill)"/>
      <circle cx="50" cy="50" r="43" fill="url(#lpRim)"/>
      <g class="lp-grid">
        <path d="M28.5 12.76h43 M12.76 28.5h74.48 M7 50h86 M12.76 71.5h74.48 M28.5 87.24h43"/>
        <path id="lightMeridians" :d="globe.meridians"/>
      </g>
      <line class="lp-ray" id="lightRay" :x2="globe.left" :y2="globe.top" x1="50" y1="50"/>
      <circle cx="50" cy="50" r="8.4" fill="#2a1019" stroke="#ff9fbe" stroke-opacity=".55" stroke-width=".8"/>
      <g transform="translate(41.68,41.9) scale(.52)" fill="#fff" fill-opacity=".92" fill-rule="evenodd">
        <path d="M16 4a9.7 9.7 0 0 1 7.2 16.3l.4 5.3-3.5.5-.3-4.6-1.6.1v5.2h-4.4v-5.2l-1.6-.1-.3 4.6-3.5-.5.4-5.3A9.7 9.7 0 0 1 16 4Zm-3.6 7.7a2.25 2.65 0 1 0 .01 5.3 2.25 2.65 0 1 0-.01-5.3Zm7.2 0a2.25 2.65 0 1 0 .01 5.3 2.25 2.65 0 1 0-.01-5.3Z"/>
      </g>
      <circle cx="50" cy="50" r="43" fill="none" stroke="#ef5185" stroke-width="1.2"/>
    </svg>
    <span id="lightDot" class="lp-dot" :class="{ 'is-back': globe.back }" aria-hidden="true"
      :style="{ left: globe.left.toFixed(3) + '%', top: globe.top.toFixed(3) + '%' }"></span>
    <span v-if="locked" class="lp-lock" aria-hidden="true">跟随镜头</span>
  </div>
</template>
