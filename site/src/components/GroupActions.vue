<script setup lang="ts">
import { computed } from 'vue'
import { useAtlas } from '../atlas/useAtlas'
import { categoryOf, parts } from '../model/parts'
import { isAllGroup, isOnlyGroup, type SoloGroup } from '../model/visibility'
import Icon from './Icon.vue'

const props = defineProps<{ group: 'teeth' | SoloGroup }>()
const { state, modes } = useAtlas()
const choices = [
  { id: 'arch', icon: 'eye', label: '仅看牙列' },
  { id: 'spread', icon: 'layers', label: '展开牙列' },
] as const
const dental = modes.dental
const names: Record<SoloGroup, string> = { muscle: '肌肉', organ: '器官', soft: '软组织' }
const name = computed(() => props.group === 'teeth' ? '' : names[props.group])
const count = computed(() => props.group === 'teeth' ? 0 : parts.filter(part => categoryOf(part) === props.group).length)
const label = computed(() => `仅看${name.value}`)
const allShown = computed(() => props.group !== 'teeth' && isAllGroup(state.hidden, props.group))
const allLabel = computed(() => allShown.value ? '隐藏全部' : '显示全部')
const allTitle = computed(() => {
  if (props.group === 'teeth') return ''
  return allShown.value
    ? `隐藏全部 ${count.value} 件${name.value}（保留其他分件）`
    : `在当前显示的基础上显示全部 ${count.value} 件${name.value}`
})
const active = computed(() => props.group !== 'teeth' && isOnlyGroup(state.hidden, props.group))
const attr = (action: 'solo' | 'all') => props.group === 'teeth' ? {} : { [`data-${props.group}`]: action }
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
    <button type="button" class="data-btn" v-bind="attr('solo')" :aria-pressed="active"
      :title="active ? restore : label" @click="modes.onlyGroup(group)">
      <Icon name="eye" />{{ label }}
    </button>
    <button type="button" class="data-btn" v-bind="attr('all')"
      :aria-pressed="allShown" :title="allTitle" @click="modes.allGroup(group)">
      <Icon :name="allShown ? 'eyeOff' : 'layers'" />{{ allLabel }}
    </button>
  </div>
</template>
