<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, reactive, useTemplateRef, watch } from 'vue'
import { useAtlas } from '../atlas/useAtlas'
import GroupActions from '../components/GroupActions.vue'
import Icon from '../components/Icon.vue'
import { categories, searchCatalog, sections } from '../model/catalog'
import { categoryOf, partById, type Category } from '../model/parts'
import { appVersion } from '../version'
import CatalogSection from './CatalogSection.vue'
import PartRow from './PartRow.vue'

const emit = defineEmits<{ settings: [version: boolean] }>()
const { state, panels, hover } = useAtlas()
const list = useTemplateRef<HTMLElement>('list')
const input = useTemplateRef<HTMLInputElement>('input')
const searchToggle = useTemplateRef<HTMLButtonElement>('searchToggle')
const tabs = useTemplateRef<HTMLElement>('tabs')
const expanded = reactive(new Set<string>())
const fade = reactive({ left: false, right: false })
const visible = computed(() => state.mobile ? state.sidebarOpen : !state.sideCollapsed)
const searching = computed(() => Boolean(state.query.trim()))
const results = computed(() => searchCatalog(state.query))
let tabObserver: ResizeObserver | undefined

function toggle(id: string) {
  if (expanded.has(id)) expanded.delete(id)
  else expanded.add(id)
}
function openSettings(version: boolean) {
  // 手机端保留目录抽屉，关闭设置弹窗后仍停在目录；桌面端收起侧栏，弹窗背景不露出目录。
  if (!state.mobile) panels.closeSidebar()
  emit('settings', version)
}

function resetScroll() {
  if (list.value) list.value.scrollTop = 0
}
function filter(category: Category) {
  state.filter = category
  resetScroll()
  nextTick(() => revealActive())
}

/** 在整个列表区域内左右滑动切换上一个/下一个分类；从分件行、按钮或标题上起滑同样生效。 */
const swipe = { id: -1, x: 0, y: 0, axis: '' as '' | 'x' | 'y', blockClick: false }
function swipeStart(event: PointerEvent) {
  if (event.pointerType === 'mouse' || !event.isPrimary) return
  swipe.id = event.pointerId
  swipe.x = event.clientX
  swipe.y = event.clientY
  swipe.axis = ''
  swipe.blockClick = false
}
function swipeMove(event: PointerEvent) {
  if (event.pointerId !== swipe.id || swipe.axis) return
  const dx = event.clientX - swipe.x, dy = event.clientY - swipe.y
  if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return
  // 横向位移明确大于纵向时才认定为切换分类，否则交给列表原生纵向滚动。
  swipe.axis = Math.abs(dx) > Math.abs(dy) * 1.2 ? 'x' : 'y'
  if (swipe.axis === 'x' && event.cancelable) event.preventDefault()
}
function swipeEnd(event: PointerEvent) {
  if (event.pointerId !== swipe.id) return
  const dx = event.clientX - swipe.x
  const horizontal = swipe.axis === 'x'
  swipe.id = -1
  swipe.axis = ''
  if (!horizontal || Math.abs(dx) < 8) return
  // 滑动后浏览器仍可能在原位补发一次 click，拦掉它以免误选/误切换部位。
  swipe.blockClick = true
  if (Math.abs(dx) < 44) return
  const index = categories.findIndex(category => category.id === state.filter)
  const next = categories[index + (dx < 0 ? 1 : -1)]
  if (next) filter(next.id)
}
function swipeCancel(event: PointerEvent) {
  if (event.pointerId !== swipe.id) return
  swipe.id = -1
  swipe.axis = ''
}
function swipeClick(event: MouseEvent) {
  if (!swipe.blockClick) return
  swipe.blockClick = false
  event.preventDefault()
  event.stopPropagation()
}

/** 分类条超出宽度时在可滚动一侧显示渐隐提示。 */
function updateFade() {
  const el = tabs.value
  if (!el) return
  fade.left = el.scrollLeft > 1
  fade.right = el.scrollLeft < el.scrollWidth - el.clientWidth - 1
}

/**
 * 把选中的分类完整滚入分类条可视范围；若它靠边，再顺带把相邻的前/后一个分类露出来，
 * 点最右的可见项时整条自动向前推一格，点最左的可见项时自动向后推一格。
 */
function revealActive(instant = false) {
  const el = tabs.value
  const active = el?.querySelector<HTMLElement>('.tab.active')
  if (!el || !active) return
  const buttons = Array.from(el.querySelectorAll<HTMLElement>('.tab'))
  const index = buttons.indexOf(active)
  const box = el.getBoundingClientRect()
  const rect = active.getBoundingClientRect()
  const prev = index > 0 ? buttons[index - 1].getBoundingClientRect() : null
  const next = index < buttons.length - 1 ? buttons[index + 1].getBoundingClientRect() : null
  const pad = 12
  const minLeft = box.left + pad, maxRight = box.right - pad
  let left = el.scrollLeft
  // 选中项贴边或相邻项被裁切时，多推一格把相邻项完整露出来，避免点到边缘项时分类条完全静止。
  if (next && (rect.right > maxRight - 16 || next.right > maxRight)) left += next.right - maxRight
  else if (prev && (rect.left < minLeft + 16 || prev.left < minLeft)) left += prev.left - minLeft
  // 相邻项已完整可见时，只把选中项自身滚入视野。
  else if (rect.left < minLeft) left -= minLeft - rect.left
  else if (rect.right > maxRight) left += rect.right - maxRight
  const target = Math.max(0, Math.min(left, el.scrollWidth - el.clientWidth))
  if (Math.abs(target - el.scrollLeft) < 1) return
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  el.scrollTo({ left: target, behavior: instant || reduce ? 'auto' : 'smooth' })
  if (instant) updateFade()
}

/** 鼠标滚轮在分类条上纵向滚动时转为横向滚动；触控板的横向滚动由浏览器原生处理。 */
function onWheel(event: WheelEvent) {
  const el = tabs.value
  if (!el || el.scrollWidth <= el.clientWidth) return
  if (Math.abs(event.deltaY) <= Math.abs(event.deltaX)) return
  event.preventDefault()
  const step = event.deltaMode === 1 ? 32 : event.deltaMode === 2 ? el.clientWidth : 1
  el.scrollLeft += event.deltaY * step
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
  next.focus({ preventScroll: true })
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
watch(() => state.filter, () => nextTick(() => revealActive()))
watch(visible, open => {
  if (open) nextTick(() => { updateFade(); revealActive(true) })
})
watch(() => state.searchOpen, open => {
  if (!open) nextTick(() => { updateFade(); revealActive(true) })
})
onMounted(() => {
  updateFade()
  tabObserver = new ResizeObserver(updateFade)
  if (tabs.value) tabObserver.observe(tabs.value)
  document.fonts?.ready.then(updateFade)
})
onBeforeUnmount(() => tabObserver?.disconnect())
</script>

<template>
  <aside id="sidebar" class="sidebar" :class="{ open: state.sidebarOpen }" aria-label="解剖目录" :inert="!visible"
    :aria-hidden="!visible" @keydown.esc="escape">
    <header class="side-head">
      <span class="brand-mark" aria-hidden="true">
        <svg viewBox="0 0 24 24" aria-hidden="true"><use href="#skullLogo" /></svg>
      </span>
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
    <div class="tabs" :hidden="state.searchOpen">
      <div ref="tabs" class="tabs-track" :class="{ 'fade-left': fade.left, 'fade-right': fade.right }" role="tablist"
        aria-label="分组筛选" @keydown="navigate" @wheel="onWheel" @scroll.passive="updateFade">
        <button v-for="category in categories" :key="category.id" class="tab" :class="{ active: state.filter === category.id }"
          :data-filter="category.id" role="tab" :aria-selected="state.filter === category.id" @click="filter(category.id)">
          {{ category.name }}<span class="tab-n" :data-count="category.id">({{ category.parts.length }})</span>
        </button>
      </div>
    </div>
    <div id="dentalActions" class="dental-actions" :hidden="searching || state.filter === 'bone'">
      <GroupActions v-if="state.filter !== 'bone'" :group="state.filter" />
    </div>
    <div id="partList" ref="list" class="list" role="group" @pointerleave="hover(null)"
      @pointerdown="swipeStart" @pointermove="swipeMove" @pointerup="swipeEnd" @pointercancel="swipeCancel"
      @click.capture="swipeClick">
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
      <button id="openSettings" type="button" aria-haspopup="dialog" @click="openSettings(false)">
        <i data-ico="gear"><Icon name="gear" /></i>设置
      </button>
      <button id="openVersion" type="button" :aria-label="'版本信息 v' + appVersion" aria-haspopup="dialog"
        @click="openSettings(true)">v {{ appVersion }}</button>
    </footer>
  </aside>
</template>
