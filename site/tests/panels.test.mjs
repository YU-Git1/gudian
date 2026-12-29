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
