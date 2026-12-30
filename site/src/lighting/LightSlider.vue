<script setup lang="ts">
import { computed } from 'vue'

const props = defineProps<{
  id: string
  label: string
  value: number
  min: number
  max: number
  step: number
  reset: number
  disabled?: boolean
}>()
const emit = defineEmits<{ change: [value: number] }>()

// 常驻档位读数：滑杆统一显示 0–10 档（底层数值按比例换算），拖动时实时更新。
const level = computed(() => {
  const ratio = (props.value - props.min) / (props.max - props.min)
  return String(Math.round(Math.min(1, Math.max(0, ratio)) * 10))
})

function change(event: Event, reset = false) {
  const input = event.currentTarget as HTMLInputElement
  emit('change', reset ? props.reset : input.valueAsNumber)
}
</script>

<template>
  <label class="lp-row" title="双击滑杆恢复默认档位">
    <span>{{ label }}</span>
    <input :id="id" type="range" :min="min" :max="max" :step="step" :value="value" :disabled="disabled"
      :class="{ temp: id === 'lightTemp' }" :aria-label="label === '环境' ? '环境光' : label" :aria-valuetext="level + ' 档'"
      @input="change($event)" @dblclick="change($event, true)">
    <span class="lp-val" aria-hidden="true">{{ level }}</span>
  </label>
</template>
