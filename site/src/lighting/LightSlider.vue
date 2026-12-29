<script setup lang="ts">
import { onUnmounted, ref } from 'vue'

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
const bubble = ref({ left: '', text: '', show: false })
let timer: ReturnType<typeof setTimeout>

function show(input: HTMLInputElement, value = input.valueAsNumber) {
  const ratio = (value - props.min) / (props.max - props.min)
  const left = input.offsetLeft + 10 + ratio * Math.max(0, input.clientWidth - 20)
  bubble.value = { left: left.toFixed(1) + 'px', text: String(Math.round(ratio * 10)), show: true }
  clearTimeout(timer)
  timer = setTimeout(() => { bubble.value.show = false }, 900)
}

function change(event: Event, reset = false) {
  const input = event.currentTarget as HTMLInputElement
  const value = reset ? props.reset : input.valueAsNumber
  emit('change', value)
  show(input, value)
}

onUnmounted(() => clearTimeout(timer))
</script>

<template>
  <label class="lp-row">
    <span>{{ label }}</span>
    <input :id="id" type="range" :min="min" :max="max" :step="step" :value="value" :disabled="disabled"
      :class="{ temp: id === 'lightTemp' }" :aria-label="label === '环境' ? '环境光' : label"
      @input="change($event)" @pointerdown="show($event.currentTarget as HTMLInputElement)" @dblclick="change($event, true)">
    <span class="lp-bub" :class="{ show: bubble.show }" :style="{ left: bubble.left }" aria-hidden="true">{{ bubble.text }}</span>
  </label>
</template>
