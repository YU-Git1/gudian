<script setup lang="ts">
import { nextTick, onMounted, onUnmounted, ref, useTemplateRef } from 'vue'
import { useAtlas } from '../atlas/useAtlas'
import { viewIds, viewNames, type View } from '../scene/views'
import Icon from './Icon.vue'

const { state, preset } = useAtlas()
const picker = useTemplateRef<HTMLElement>('picker')
const toggle = useTemplateRef<HTMLButtonElement>('toggle')
const list = useTemplateRef<HTMLElement>('list')
const open = ref(false)
const aria: Partial<Record<View, string>> = { third: '三分之一侧面', oblique: '四分之三侧面' }
const buttons = () => Array.from(list.value!.querySelectorAll('button'))

async function setOpen(value: boolean, keyboard = false) {
  open.value = value
  if (!keyboard) return
  await nextTick()
  const index = state.view ? viewIds.indexOf(state.view) : 0
  const target = value ? buttons()[index] : toggle.value
  target?.focus({ preventScroll: true })
}

function select(view: View) {
  preset(view)
  setOpen(false, true)
}

function onKey(event: KeyboardEvent) {
  if (event.key === 'Escape' && open.value) {
    event.stopPropagation()
    setOpen(false, true)
    return
  }
  if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return
  event.preventDefault()
  if (!open.value) return setOpen(true, true)
  const options = buttons()
  const step = event.key === 'ArrowDown' ? 1 : -1
  const current = options.indexOf(document.activeElement as HTMLButtonElement)
  const next = event.key === 'Home' ? 0 : event.key === 'End' ? options.length - 1 :
    (current + step + options.length) % options.length
  options[next].focus()
}

function outside(event: Event) {
  if (open.value && !picker.value?.contains(event.target as Node)) open.value = false
}
onMounted(() => {
  document.addEventListener('pointerdown', outside, true)
  document.addEventListener('focusin', outside)
})
onUnmounted(() => {
  document.removeEventListener('pointerdown', outside, true)
  document.removeEventListener('focusin', outside)
})
</script>

<template>
  <div id="viewPicker" ref="picker" class="view-picker" @keydown="onKey">
    <button id="viewToggle" ref="toggle" type="button" :aria-expanded="open" aria-controls="views"
      @click="setOpen(!open, !$event.detail)">
      <span id="viewName">{{ state.view ? viewNames[state.view] : '自由视角' }}</span><i data-ico="angle"><Icon name="angle" /></i>
    </button>
    <div id="views" ref="list" class="views" role="group" aria-label="预设视角" :hidden="!open">
      <button v-for="view in viewIds" :key="view" :data-view="view" :aria-label="aria[view]"
        :class="{ active: state.view === view }" :aria-pressed="state.view === view" @click="select(view)">{{ viewNames[view] }}</button>
    </div>
  </div>
</template>
