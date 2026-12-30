import assert from 'node:assert/strict'
import test from 'node:test'
import { nextTick } from 'vue'
import { createPanels } from '../src/atlas/panels.ts'

function setup(t, state) {
  const { document } = globalThis
  const warns = console.warn
  globalThis.document = { querySelector: () => ({ focus() {} }) }
  console.warn = () => {}
  t.after(() => {
    globalThis.document = document
    console.warn = warns
  })
  const tasks = []
  const panels = createPanels(state, task => tasks.push(task))
  const calls = []
  const rig = {
    fit: (...args) => calls.push(['fit', ...args]),
    offset: () => calls.push(['offset']),
    reframe: (...args) => calls.push(['reframe', ...args]),
  }
  async function settle() {
    await nextTick()
    for (const task of tasks.splice(0)) task(rig)
  }
  return { panels, calls, settle }
}

test('手机端展开目录时收起已打开的详情面板，不与其同时出现', async t => {
  const state = {
    mobile: true, sidebarOpen: false, sideCollapsed: false, searchOpen: false,
    sheetOpen: true, sheetExpanded: true,
  }
  const { panels, calls, settle } = setup(t, state)
  panels.openSidebar()
  await settle()
  assert.equal(state.sidebarOpen, true)
  assert.equal(state.sheetOpen, false)
  assert.equal(state.sheetExpanded, false)
  assert.deepEqual(calls, [['fit', 360, true]])
})

test('取消选择收起面板时回到完整全局视图，不保留聚焦时的局部缩放', async t => {
  const mobile = {
    mobile: true, sidebarOpen: false, sideCollapsed: false, searchOpen: false,
    sheetOpen: true, sheetExpanded: false,
  }
  const first = setup(t, mobile)
  first.panels.selectionChanged(false)
  await first.settle()
  assert.equal(mobile.sheetOpen, false)
  assert.equal(mobile.sheetExpanded, false)
  assert.deepEqual(first.calls, [['fit', 360, true]])

  const desktop = {
    mobile: false, sidebarOpen: false, sideCollapsed: false, searchOpen: false,
    sheetOpen: false, sheetExpanded: false, inspectorCollapsed: false,
  }
  const second = setup(t, desktop)
  second.panels.selectionChanged(false)
  await second.settle()
  assert.equal(desktop.inspectorCollapsed, true)
  assert.deepEqual(second.calls, [['offset']])
  await new Promise(resolve => setTimeout(resolve, 420))
  await second.settle()
  assert.deepEqual(second.calls, [['offset'], ['fit', 360, true]])
})

test('面板已提前收起时取消选择仍回到完整全局视图', async t => {
  const mobile = {
    mobile: true, sidebarOpen: false, sideCollapsed: false, searchOpen: false,
    sheetOpen: false, sheetExpanded: false, selected: null,
  }
  const first = setup(t, mobile)
  first.panels.selectionChanged(false)
  await first.settle()
  assert.deepEqual(first.calls, [['fit', 360, true]])

  const desktop = {
    mobile: false, sidebarOpen: false, sideCollapsed: false, searchOpen: false,
    sheetOpen: false, sheetExpanded: false, inspectorCollapsed: true, selected: null,
  }
  const second = setup(t, desktop)
  second.panels.selectionChanged(false)
  await second.settle()
  assert.deepEqual(second.calls, [['fit', 360, true]])

  // 只收起面板、不清空选中时保持原有取景，不误复位。
  const selectedMobile = {
    mobile: true, sidebarOpen: false, sideCollapsed: false, searchOpen: false,
    sheetOpen: false, sheetExpanded: false, selected: 'P01',
  }
  const third = setup(t, selectedMobile)
  third.panels.closeInspector()
  await third.settle()
  assert.deepEqual(third.calls, [])
})

test('手机端未打开详情时展开目录保持原投影平移；桌面端目录为浮层，展开与收起都不移动镜头', async t => {
  const mobile = {
    mobile: true, sidebarOpen: false, sideCollapsed: false, searchOpen: false,
    sheetOpen: false, sheetExpanded: false,
  }
  const first = setup(t, mobile)
  first.panels.openSidebar()
  await first.settle()
  assert.equal(mobile.sidebarOpen, true)
  assert.deepEqual(first.calls, [['offset']])

  const desktop = {
    mobile: false, sidebarOpen: false, sideCollapsed: true, searchOpen: false,
    sheetOpen: false, sheetExpanded: false,
  }
  const second = setup(t, desktop)
  second.panels.openSidebar()
  await second.settle()
  assert.equal(desktop.sideCollapsed, false)
  assert.equal(desktop.sidebarOpen, false)
  assert.deepEqual(second.calls, [])

  second.panels.closeSidebar()
  await second.settle()
  assert.equal(desktop.sideCollapsed, true)
  assert.deepEqual(second.calls, [])
})

test('手机端关闭光影后恢复之前的详情底栏，展开态收回到轻量底栏', async t => {
  const state = {
    mobile: true, sidebarOpen: false, sideCollapsed: false, searchOpen: false, selected: 'P01',
    sheetOpen: true, sheetExpanded: true, lightOpen: false, hintGone: false,
  }
  const { panels, calls, settle } = setup(t, state)
  panels.toggleLight()
  await settle()
  assert.equal(state.lightOpen, true)
  assert.equal(state.sheetOpen, false)
  assert.equal(state.sheetExpanded, false)
  assert.equal(state.hintGone, true)
  assert.deepEqual(calls, [['reframe', 280, true]])

  panels.toggleLight(false)
  await settle()
  assert.equal(state.lightOpen, false)
  assert.equal(state.sheetOpen, true)
  assert.equal(state.sheetExpanded, false)
  assert.deepEqual(calls, [['reframe', 280, true], ['reframe', 280, true]])
})

test('手机端关闭目录后恢复进入前的轻量详情底栏，展开态收回到底栏', async t => {
  const state = {
    mobile: true, sidebarOpen: false, sideCollapsed: false, searchOpen: false, selected: 'P01',
    sheetOpen: true, sheetExpanded: true,
  }
  const { panels, calls, settle } = setup(t, state)
  panels.openSidebar()
  await settle()
  assert.equal(state.sidebarOpen, true)
  assert.equal(state.sheetOpen, false)
  assert.deepEqual(calls, [['fit', 360, true]])

  panels.closeSidebar()
  await settle()
  assert.equal(state.sidebarOpen, false)
  assert.equal(state.sheetOpen, true)
  assert.equal(state.sheetExpanded, false)
  assert.deepEqual(calls, [['fit', 360, true], ['fit', 340]])

  // 详情原本收起时打开目录，关闭后不再凭空恢复底栏。
  state.sheetOpen = false
  panels.openSidebar()
  await settle()
  panels.closeSidebar()
  await settle()
  assert.equal(state.sheetOpen, false)
  assert.deepEqual(calls.slice(2), [['offset'], ['reframe', 280, true]])
})

test('手机端目录里新选分件或原先未选中时，关闭目录不恢复旧底栏', async t => {
  const picked = {
    mobile: true, sidebarOpen: false, sideCollapsed: false, searchOpen: false, selected: 'P01',
    sheetOpen: true, sheetExpanded: false,
  }
  const first = setup(t, picked)
  first.panels.openSidebar()
  await first.settle()
  first.panels.selectionChanged(true)
  await first.settle()
  assert.equal(picked.sidebarOpen, false)
  assert.equal(picked.sheetOpen, true)
  assert.deepEqual(first.calls, [['fit', 360, true], ['fit', 340]])

  const empty = {
    mobile: true, sidebarOpen: false, sideCollapsed: false, searchOpen: false, selected: null,
    sheetOpen: false, sheetExpanded: false,
  }
  const second = setup(t, empty)
  second.panels.openSidebar()
  await second.settle()
  second.panels.closeSidebar()
  await second.settle()
  assert.equal(empty.sheetOpen, false)
  assert.deepEqual(second.calls, [['offset'], ['reframe', 280, true]])

  // 打开目录后取消选中，关闭目录不恢复底栏。
  const cleared = {
    mobile: true, sidebarOpen: false, sideCollapsed: false, searchOpen: false, selected: 'P01',
    sheetOpen: true, sheetExpanded: false,
  }
  const third = setup(t, cleared)
  third.panels.openSidebar()
  await third.settle()
  cleared.selected = null
  third.panels.closeSidebar()
  await third.settle()
  assert.equal(cleared.sheetOpen, false)
})

test('桌面 1024–1279：开关目录让模型平滑让位；≥1280 保持原位', async t => {
  const original = globalThis.window
  t.after(() => { if (original === undefined) delete globalThis.window; else globalThis.window = original })
  globalThis.window = { innerWidth: 1180 }
  const narrow = {
    mobile: false, sidebarOpen: false, sideCollapsed: true, searchOpen: false,
    sheetOpen: false, sheetExpanded: false, selected: null,
  }
  const first = setup(t, narrow)
  first.panels.openSidebar()
  await first.settle()
  assert.equal(narrow.sideCollapsed, false)
  assert.deepEqual(first.calls, [['reframe', 280, false]])
  first.panels.closeSidebar()
  await first.settle()
  assert.equal(narrow.sideCollapsed, true)
  assert.deepEqual(first.calls, [['reframe', 280, false], ['reframe', 280, false]])

  globalThis.window = { innerWidth: 1440 }
  const wide = {
    mobile: false, sidebarOpen: false, sideCollapsed: true, searchOpen: false,
    sheetOpen: false, sheetExpanded: false, selected: null,
  }
  const second = setup(t, wide)
  second.panels.openSidebar()
  await second.settle()
  second.panels.closeSidebar()
  await second.settle()
  assert.deepEqual(second.calls, [])
})

test('手机端详情底栏原本收起时，关闭光影不凭空弹出底栏', async t => {
  const state = {
    mobile: true, sidebarOpen: false, sideCollapsed: false, searchOpen: false, selected: 'P01',
    sheetOpen: false, sheetExpanded: false, lightOpen: false, hintGone: false,
  }
  const { panels, settle } = setup(t, state)
  panels.toggleLight()
  panels.toggleLight(false)
  await settle()
  assert.equal(state.lightOpen, false)
  assert.equal(state.sheetOpen, false)
})

test('手机端关闭光影时若已取消选中、目录已展开或面板由选择流程关闭，则不恢复底栏', async t => {
  const cancelled = {
    mobile: true, sidebarOpen: false, sideCollapsed: false, searchOpen: false, selected: 'P01',
    sheetOpen: true, sheetExpanded: false, lightOpen: false, hintGone: false,
  }
  const first = setup(t, cancelled)
  first.panels.toggleLight()
  cancelled.selected = null
  first.panels.toggleLight(false)
  await first.settle()
  assert.equal(cancelled.sheetOpen, false)

  const drawered = {
    mobile: true, sidebarOpen: false, sideCollapsed: false, searchOpen: false, selected: 'P01',
    sheetOpen: true, sheetExpanded: false, lightOpen: false, hintGone: false,
  }
  const second = setup(t, drawered)
  second.panels.toggleLight()
  drawered.sidebarOpen = true
  second.panels.toggleLight(false)
  await second.settle()
  assert.equal(drawered.sheetOpen, false)

  // 光影打开时点选别的分件：由选择流程负责打开详情并取景，此处不提前恢复。
  const picking = {
    mobile: true, sidebarOpen: false, sideCollapsed: false, searchOpen: false, selected: 'P01',
    sheetOpen: true, sheetExpanded: false, lightOpen: false, hintGone: false,
  }
  const third = setup(t, picking)
  third.panels.toggleLight()
  await third.settle()
  third.calls.length = 0
  third.panels.toggleLight(false, false)
  await third.settle()
  assert.equal(picking.lightOpen, false)
  assert.equal(picking.sheetOpen, false)
  assert.deepEqual(third.calls, [])
})

test('桌面端光影面板开关不触碰详情状态', async t => {
  const state = {
    mobile: false, sidebarOpen: false, sideCollapsed: true, searchOpen: false, selected: 'P01',
    sheetOpen: true, sheetExpanded: false, inspectorCollapsed: false, lightOpen: false, hintGone: false,
  }
  const { panels, settle } = setup(t, state)
  panels.toggleLight()
  panels.toggleLight(false)
  await settle()
  assert.equal(state.lightOpen, false)
  assert.equal(state.sheetOpen, true)
  assert.equal(state.sheetExpanded, false)
  assert.equal(state.inspectorCollapsed, false)
})

test('手机端目录抽屉打开时选中分件，收起目录只保留底部详情', async t => {
  const state = {
    mobile: true, sidebarOpen: true, sideCollapsed: false, searchOpen: false,
    sheetOpen: false, sheetExpanded: false,
  }
  const { panels, calls, settle } = setup(t, state)
  panels.selectionChanged(true)
  await settle()
  assert.equal(state.sidebarOpen, false)
  assert.equal(state.sheetOpen, true)
  assert.equal(state.sheetExpanded, false)
  assert.deepEqual(calls, [['fit', 340]])
})
