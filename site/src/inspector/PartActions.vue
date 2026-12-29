<script setup lang="ts">
import { computed } from 'vue'
import { useAtlas } from '../atlas/useAtlas'
import Icon from '../components/Icon.vue'

defineProps<{ compact?: boolean; more?: boolean }>()
const { selection, modes, state } = useAtlas()
const { isolated } = selection
const focused = computed(() => state.selected === state.focusId)
const hidden = computed(() => !!state.selected && state.hidden.has(state.selected))
const actions = computed(() => [
  {
    id: 'xray-self', label: '透明', icon: 'ghost', active: state.xray === 'self',
    click: () => selection.toggleXray('self'),
  },
  {
    id: 'xray-others', label: '透明其他', icon: 'ghostOthers', active: state.xray === 'others',
    click: () => selection.toggleXray('others'),
  },
  {
    id: 'solo', label: isolated.value ? '恢复' : '独立显示', icon: isolated.value ? 'reset' : 'solo',
    active: isolated.value,
    click: () => isolated.value ? (selection.restoreIsolated() || modes.showAll()) : selection.isolate(),
  },
] as const)
const toggle = () => state.selected && selection.togglePart(state.selected)
</script>

<template>
  <template v-if="compact">
    <button v-if="!more" class="peek-act" :class="{ on: focused }" data-act="focus"
      :aria-pressed="focused" @click="selection.toggleFocus">{{ focused ? '全局' : '聚焦' }}</button>
    <template v-for="action in actions" :key="action.id">
      <button v-if="action.id === 'solo'" class="peek-act" :class="{ coral: hidden }" data-act="hide"
        @click="toggle">{{ hidden ? '显示' : '隐藏' }}</button>
      <button class="peek-act" :class="{ on: action.active }" :data-act="action.id"
        :aria-pressed="action.active" @click="action.click">{{ action.label }}</button>
    </template>
  </template>
  <template v-else>
    <div class="actions">
      <button class="act-btn" :class="focused ? 'on' : 'primary'" data-act="focus"
        :aria-pressed="focused" @click="selection.toggleFocus">
        <Icon :name="focused ? 'reset' : 'target'" />{{ focused ? '全局' : '聚焦' }}
      </button>
      <button class="act-btn" :class="{ coral: hidden }" data-act="hide" @click="toggle">
        <Icon :name="hidden ? 'eye' : 'eyeOff'" />{{ hidden ? '显示' : '隐藏' }}
      </button>
    </div>
    <div class="xray-row">
      <button v-for="action in actions" :key="action.id" class="xray-btn" :class="{ on: action.active }"
        :data-act="action.id" :aria-pressed="action.active" @click="action.click">
        <Icon :name="action.icon" />{{ action.label }}
      </button>
    </div>
  </template>
</template>
