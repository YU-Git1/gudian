<script setup lang="ts">
import { computed } from 'vue'
import { useAtlas } from '../atlas/useAtlas'
import { isAllGroup, isOnlyGroup, type SoloGroup } from '../model/visibility'
import Icon from './Icon.vue'

const props = defineProps<{ group: 'teeth' | SoloGroup }>()
const { state, modes } = useAtlas()
const choices = [
  { id: 'arch', icon: 'eye', label: '仅看牙列' },
  { id: 'spread', icon: 'layers', label: '展开牙列' },
] as const
const dental = modes.dental
const label = computed(() => props.group === 'muscle' ? '仅看肌肉' : '仅看软组织')
const allShown = computed(() => props.group !== 'teeth' && isAllGroup(state.hidden, props.group))
const allLabel = computed(() => allShown.value ? '隐藏全部' : '显示全部')
const allTitle = computed(() => {
  const name = props.group === 'muscle' ? '肌肉' : '软组织'
  const count = props.group === 'muscle' ? 70 : 51
  return allShown.value ? `隐藏全部 ${count} 件${name}（保留其他分件）` : `在当前显示的基础上显示全部 ${count} 件${name}`
})
const active = computed(() => props.group !== 'teeth' && isOnlyGroup(state.hidden, props.group))
const restore = '再次点击恢复之前的显示'
</script>

<template>
  <div v-if="group === 'teeth'" class="dental-grid dental-modes">
    <button v-for="choice in choices" :key="choice.id" type="button" class="data-btn"
      :class="{ emphasis: choice.id === 'spread' && dental === 'all' }"
      :data-dental="choice.id" :aria-pressed="choice.id === dental"
      :title="choice.id === dental ? restore : choice.label" @click="modes.teeth(choice.id)">
      <Icon :name="choice.icon" />{{ choice.label }}
    </button>
  </div>
  <div v-else class="dental-grid soft-acts paired">
    <button type="button" class="data-btn" :data-muscle="group === 'muscle' ? 'solo' : undefined"
      :data-soft="group === 'soft' ? 'solo' : undefined" :aria-pressed="active"
      :title="active ? restore : label" @click="modes.onlyGroup(group)">
      <Icon name="eye" />{{ label }}
    </button>
    <button type="button" class="data-btn" :data-muscle="group === 'muscle' ? 'all' : undefined"
      :data-soft="group === 'soft' ? 'all' : undefined"
      :aria-pressed="allShown" :title="allTitle" @click="modes.allGroup(group)">
      <Icon :name="allShown ? 'eyeOff' : 'layers'" />{{ allLabel }}
    </button>
  </div>
</template>
