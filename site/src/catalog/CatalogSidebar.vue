<script setup lang="ts">
import { computed, nextTick, reactive, useTemplateRef, watch } from 'vue'
import { useAtlas } from '../atlas/useAtlas'
import GroupActions from '../components/GroupActions.vue'
import Icon from '../components/Icon.vue'
import { categories, searchCatalog, sections } from '../model/catalog'
import { categoryOf, partById, type Category } from '../model/parts'
import { appVersion } from '../version'
import CatalogSection from './CatalogSection.vue'
import PartRow from './PartRow.vue'

defineEmits<{ settings: [version: boolean] }>()
const { state, panels, modes, hover } = useAtlas()
const list = useTemplateRef<HTMLElement>('list')
const input = useTemplateRef<HTMLInputElement>('input')
const searchToggle = useTemplateRef<HTMLButtonElement>('searchToggle')
const tabs = useTemplateRef<HTMLElement>('tabs')
const expanded = reactive(new Set<string>())
const visible = computed(() => state.mobile ? state.sidebarOpen : !state.sideCollapsed)
const searching = computed(() => Boolean(state.query.trim()))
const results = computed(() => searchCatalog(state.query))

function toggle(id: string) {
  if (expanded.has(id)) expanded.delete(id)
  else expanded.add(id)
}

function resetScroll() {
  if (list.value) list.value.scrollTop = 0
}
function filter(category: Category) {
  state.filter = category
  resetScroll()
}

function syncSelected() {
  if (!state.selected || state.searchOpen) return
  const part = partById.get(state.selected)!
  const category = categoryOf(part)
  if (state.filter !== category) filter(category)
  const index = sections[category].findIndex(section => section.parts.includes(part))
  expanded.add(category + '-' + index)
  nextTick(() => list.value?.querySelector(`[data-id="${part.id}"]`)?.scrollIntoView({ block: 'nearest' }))
}

function search(open: boolean) {
  state.searchOpen = open
  if (!open) {
    state.query = ''
    resetScroll()
    syncSelected()
  }
  nextTick(() => (open ? input.value : searchToggle.value)?.focus({ preventScroll: true }))
}

function inputKey(event: KeyboardEvent) {
  if (event.isComposing || !['Enter', 'ArrowDown'].includes(event.key)) return
  event.preventDefault()
  const row = list.value?.querySelector<HTMLElement>('.row')
  if (event.key === 'Enter') row?.click()
  else row?.focus()
}

function navigate(event: KeyboardEvent) {
  if (!['ArrowLeft', 'ArrowRight'].includes(event.key)) return
  const choices = Array.from(tabs.value!.querySelectorAll('button'))
  const index = choices.indexOf(event.target as HTMLButtonElement)
  const next = choices[(index + choices.length + (event.key === 'ArrowLeft' ? -1 : 1)) % choices.length]
  next.focus()
  next.click()
}

function escape(event: KeyboardEvent) {
  if (!state.searchOpen) return
  event.stopPropagation()
  event.preventDefault()
  search(false)
}

watch(() => state.selected, syncSelected)
watch(() => [state.query, state.filter], resetScroll)
</script>

<template>
  <aside id="sidebar" class="sidebar" :class="{ open: state.sidebarOpen }" aria-label="解剖目录" :inert="!visible"
    :aria-hidden="!visible" @keydown.esc="escape">
    <header class="side-head">
      <button id="atlasOverview" class="brand-mark" type="button" aria-label="打开图谱总览" title="图谱总览" @click="modes.overview">
        <svg viewBox="0 0 24 24" aria-hidden="true"><use href="#skullLogo" /></svg>
      </button>
      <h1 class="side-title">骨点<span>3D艺用解剖</span></h1>
      <button id="searchToggle" ref="searchToggle" class="icon-btn" data-ico="search" aria-label="搜索全部部位"
        aria-controls="partSearch" :aria-expanded="state.searchOpen" title="搜索全部部位" @click="search(!state.searchOpen)">
        <Icon name="search" />
      </button>
      <button id="sidebarClose" class="icon-btn only-mobile" data-ico="panel" aria-label="收起目录" @click="panels.closeSidebar">
        <Icon name="panel" />
      </button>
      <button id="sidebarFold" type="button" class="icon-btn only-desktop" data-ico="panel" aria-label="收起目录"
        :aria-expanded="!state.sideCollapsed" title="收起目录" @click="panels.closeSidebar"><Icon name="panel" /></button>
    </header>
    <div id="partSearch" class="part-search" :hidden="!state.searchOpen">
      <i data-ico="search"><Icon name="search" /></i>
      <input id="searchInput" ref="input" v-model="state.query" type="search" placeholder="搜索名称、英文或牙位"
        aria-label="搜索全部部位" autocomplete="off" @keydown="inputKey">
      <button id="searchClose" type="button" class="icon-btn" data-ico="close" aria-label="退出搜索" @click="search(false)">
        <Icon name="close" />
      </button>
    </div>
    <div ref="tabs" class="tabs" role="tablist" aria-label="分组筛选" :hidden="state.searchOpen" @keydown="navigate">
      <button v-for="category in categories" :key="category.id" class="tab" :class="{ active: state.filter === category.id }"
        :data-filter="category.id" role="tab" :aria-selected="state.filter === category.id" @click="filter(category.id)">
        {{ category.name }}<span class="tab-n" :data-count="category.id">({{ category.parts.length }})</span>
      </button>
    </div>
    <div id="dentalActions" class="dental-actions" :hidden="searching || state.filter === 'bone'">
      <GroupActions v-if="state.filter !== 'bone'" :group="state.filter" />
    </div>
    <div id="partList" ref="list" class="list" role="group" @pointerleave="hover(null)">
      <template v-if="searching">
        <template v-for="section in results" :key="section.name">
          <div class="list-sec" role="presentation">{{ section.name }}<span>{{ section.parts.length }}</span></div>
          <PartRow v-for="part in section.parts" :key="part.id" :part="part" />
        </template>
        <div v-if="!results.length" class="list-empty" role="status">没有找到部位<br>试试英文名称或牙位编号</div>
      </template>
      <template v-else>
        <CatalogSection v-for="(section, index) in sections[state.filter]" :id="state.filter + '-' + index"
          :key="state.filter + '-' + index" :section="section" :open="expanded.has(state.filter + '-' + index)"
          @fold="toggle(state.filter + '-' + index)" />
      </template>
    </div>
    <footer class="side-footer">
      <button id="openSettings" type="button" aria-haspopup="dialog" @click="$emit('settings', false)">
        <i data-ico="gear"><Icon name="gear" /></i>设置
      </button>
      <button id="openVersion" type="button" :aria-label="'版本信息 v' + appVersion" aria-haspopup="dialog"
        @click="$emit('settings', true)">v {{ appVersion }}</button>
    </footer>
  </aside>
</template>
