<script setup lang="ts">
import { computed } from 'vue'
import Icon from '../components/Icon.vue'
import LightDial from './LightDial.vue'
import LightSlider from './LightSlider.vue'
import { lightMatches, presetLight, presets, type Light, type RenderMode } from './light'

const props = defineProps<{ open: boolean; light: Light; mode: RenderMode }>()
const emit = defineEmits<{
  close: []
  mode: [mode: RenderMode]
  update: [value: Partial<Light>]
  commit: []
}>()
const sliders = [
  { id: 'lightIntensity', key: 'bright', label: '亮度', min: 20, max: 200, step: 18 },
  { id: 'lightTemp', key: 'temp', label: '色温', min: -100, max: 100, step: 20 },
  { id: 'lightAmbient', key: 'ambient', label: '环境', min: 10, max: 80, step: 7 },
] as const
const modes = { bone: '原色模式', atlas: '彩色模式' } as const
const defaults = computed(() => presetLight(props.mode))
const options = computed(() => presets.map(preset => {
  const value = presetLight(props.mode, preset)
  return { ...preset, value, active: lightMatches(props.light, value) }
}))

function apply(values: Partial<Light>) {
  emit('update', values)
  emit('commit')
}
</script>

<template>
  <aside id="lightPanel" class="light-panel" :class="{ open }" aria-label="光源设置" :aria-hidden="!open" :inert="!open">
    <header class="lp-head">
      <h2 class="lp-title">光影</h2>
      <button id="lightClose" class="icon-btn lp-close" aria-label="关闭光源面板" @click="emit('close')">
        <i data-ico="close"><Icon name="close" /></i>
      </button>
    </header>
    <div class="lp-mode" role="group" aria-label="渲染模式">
      <button v-for="(label, id) in modes" :key="id" type="button" :data-mode="id"
        :class="{ on: mode === id }" :aria-pressed="mode === id" @click="emit('mode', id)">{{ label }}</button>
    </div>
    <div class="lp-main">
      <div class="lp-dial-wrap">
        <LightDial :light="light" @update="emit('update', $event)" @commit="emit('commit')" />
      </div>
      <div class="lp-sliders">
        <LightSlider v-for="slider in sliders" :key="slider.id"
          :id="slider.id" :min="slider.min" :max="slider.max" :step="slider.step" :label="slider.label"
          :value="light[slider.key]" :reset="defaults[slider.key]" @change="apply({ [slider.key]: $event })" />
      </div>
    </div>
    <div class="lp-presets" role="group" aria-label="光照预设">
      <button v-for="option in options" :id="option.id === 'soft' ? 'softLight' : undefined" :key="option.id"
        type="button" :data-preset="option.id" :title="option.label + ' · ' + option.hint"
        :class="{ on: option.active }" :aria-pressed="option.active" @click="apply(option.value)">{{ option.label }}</button>
    </div>
  </aside>
</template>
