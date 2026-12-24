<script setup lang="ts">
import { computed } from 'vue'
import { useAtlas } from '../atlas/useAtlas'
import Icon from '../components/Icon.vue'
import type { Part } from '../model/parts'

const props = defineProps<{ part: Part }>()
const { state, selection, modes, hover } = useAtlas()
const hidden = computed(() => state.hidden.has(props.part.id))
const action = computed(() => hidden.value ? '显示' : '隐藏')
</script>

<template>
  <div class="row" :class="{ active: state.selected === part.id, hidden }" :data-id="part.id"
    role="listitem" tabindex="0" :style="{ '--c': part.color }" :aria-label="part.zh + ' ' + part.en"
    @click="modes.choose(part.id)" @dblclick="selection.focus(part.id)"
    @keydown.enter.self.prevent="modes.choose(part.id)" @keydown.space.self.prevent="modes.choose(part.id)"
    @pointerenter="$event.pointerType === 'mouse' && hover(hidden ? null : part.id)"
    @pointerleave="hover(null)">
    <span class="dot"></span>
    <span class="zh">{{ part.zh }}</span>
    <button class="eye" type="button" :data-eye="part.id" :aria-label="action + ' ' + part.zh" :title="action"
      @click.stop="selection.togglePart(part.id)" @dblclick.stop>
      <span class="on"><Icon name="eye" /></span><span class="off"><Icon name="eyeOff" /></span>
    </button>
  </div>
</template>
