<script setup lang="ts">
import { computed } from 'vue'
import { useAtlas } from '../atlas/useAtlas'
import Icon from '../components/Icon.vue'
import type { Section } from '../model/catalog'
import PartRow from './PartRow.vue'

const props = defineProps<{ section: Section; id: string; open: boolean }>()
defineEmits<{ fold: [] }>()
const { state, selection } = useAtlas()
const visible = computed(() => props.section.parts.filter(p => !state.hidden.has(p.id)).length)
const full = computed(() => visible.value === props.section.parts.length)
const action = computed(() => full.value ? '隐藏' : '显示')
</script>

<template>
  <section class="catalog-section" :data-section="id" :aria-label="section.name" role="group">
    <div class="section-head">
      <button type="button" class="section-fold" :aria-expanded="open" :aria-controls="'rows-' + id" @click="$emit('fold')">
        {{ section.name }}<small>({{ section.parts.length }})</small>
      </button>
      <button type="button" class="section-eye" :title="action + '整组'" :aria-label="action + section.name + '全部分件'"
        :aria-pressed="full || (visible ? 'mixed' : false)" @click="selection.toggleGroup(section.parts, section.name)">
        <Icon :name="full ? 'eye' : 'eyeOff'" />
      </button>
    </div>
    <div :id="'rows-' + id" class="section-rows" role="list" :hidden="!open">
      <PartRow v-for="part in section.parts" :key="part.id" :part="part" />
    </div>
  </section>
</template>
