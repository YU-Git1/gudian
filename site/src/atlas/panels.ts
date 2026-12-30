import { nextTick, onUnmounted } from 'vue'
import type { CameraRig } from '../scene/camera'
import type { AtlasState } from './state'

export type AfterLayout = (task: (rig: CameraRig) => void) => void

export function createPanels(state: AtlasState, afterLayout: AfterLayout) {
  let settleTimer: ReturnType<typeof setTimeout>
  // 手机端打开光影面板前详情底栏是否处于打开状态；关闭光影时据此恢复底栏。
  let sheetBeforeLight = false
  // 手机端展开目录前详情底栏是否处于打开状态；关闭目录时据此恢复轻量底栏。
  let sheetBeforeSidebar = false
  const focus = (selector: string) => nextTick(() => {
    document.querySelector<HTMLElement>(selector)?.focus({ preventScroll: true })
  })
  const adjust = () => afterLayout(rig => rig.reframe(280, state.mobile))
  // 桌面 1024–1279：侧栏占宽较明显，开关时让模型平滑让出安全区；≥1280 保持原位不动。
  const narrowDesktop = () => typeof window !== 'undefined' && window.innerWidth < 1280

  function openSidebar() {
    if (state.mobile) {
      const closedSheet = state.sheetOpen || state.sheetExpanded
      sheetBeforeSidebar = closedSheet
      state.sidebarOpen = true
      if (closedSheet) {
        // 手机端目录抽屉与底部详情互斥：展开目录时收起已打开的右栏面板，关闭目录后恢复轻量底栏。
        state.sheetOpen = state.sheetExpanded = false
        afterLayout(rig => rig.fit(360, true))
      } else {
        // 手机抽屉覆盖在画布上，打开时只平移投影，保留原有取景比例。
        afterLayout(rig => rig.offset())
      }
    } else {
      state.sideCollapsed = false
      if (narrowDesktop()) adjust()
    }
    focus(state.searchOpen ? '#searchInput' : '.tab.active')
  }

  function closeSidebar() {
    if (state.mobile) {
      state.sidebarOpen = false
      if (sheetBeforeSidebar && state.selected) {
        // 关闭目录后恢复进入前的轻量详情底栏（与关闭光影的恢复规则一致，不恢复展开态）。
        state.sheetOpen = true
        state.sheetExpanded = false
        sheetBeforeSidebar = false
        afterLayout(rig => rig.fit(340))
      } else {
        sheetBeforeSidebar = false
        adjust()
      }
    } else {
      state.sideCollapsed = true
      if (narrowDesktop()) adjust()
    }
    focus('#menuBtn')
  }

  function closeDrawer() {
    if (state.mobile && state.sidebarOpen) closeSidebar()
  }

  function toggleLight(open = !state.lightOpen, reframe = true) {
    if (open === state.lightOpen) return
    if (!open && document.activeElement?.closest('#lightPanel')) focus('#btnLight')
    if (state.mobile) {
      if (open) {
        // 光影浮卡与详情底栏互斥：先收起详情，并记下关闭光影后是否需要恢复轻量底栏。
        sheetBeforeLight = state.sheetOpen && Boolean(state.selected)
        state.sheetOpen = state.sheetExpanded = false
      } else {
        // 仅当调用方需要重新取景（用户主动关闭光影）且选中项仍在、目录未展开时恢复为收起态底栏；
        // 选件、切展示模式等 reframe=false 的路径由调用方自行处理面板与镜头。
        const restore = sheetBeforeLight && Boolean(state.selected) && !state.sidebarOpen && reframe
        sheetBeforeLight = false
        if (restore) {
          state.sheetOpen = true
          state.sheetExpanded = false
        }
      }
    }
    state.lightOpen = open
    if (open) state.hintGone = true
    if (reframe) adjust()
  }

  function closeInspector() {
    if (state.mobile) {
      const wasOpen = state.sheetOpen
      state.sheetOpen = state.sheetExpanded = false
      // 关闭详情或取消选择时回到完整全局视图，不保留聚焦时的局部缩放比例。
      // 取消选择时即使底栏已提前收起，也要回到完整全局视图。
      if (wasOpen || !state.selected) afterLayout(rig => rig.fit(360, true))
    } else {
      if (document.activeElement?.closest('#inspector')) focus('#viewToggle')
      state.inspectorCollapsed = true
      adjust()
    }
  }

  function expandSheet(expand: boolean) {
    if (!state.mobile || !state.sheetOpen || expand === state.sheetExpanded) return
    state.sheetExpanded = expand
    afterLayout(rig => {
      if (state.focusId && state.focusId === state.selected) rig.focus(state.focusId, expand ? 360 : 320)
      else rig.fit(expand ? 340 : 300)
    })
  }

  function cancelSettle() {
    clearTimeout(settleTimer)
  }

  function desktopInspector(open: boolean) {
    if (state.mobile) return
    if (open === !state.inspectorCollapsed) {
      // 详情栏已收起时取消选择，仍要退回完整全局视图。
      if (!open) afterLayout(rig => rig.fit(360, true))
      return
    }
    state.inspectorCollapsed = !open
    afterLayout(rig => rig.offset())
    cancelSettle()
    // 详情面板结束滑入后按其实际宽度校准取景。
    settleTimer = setTimeout(() => {
      if (state.mobile) return
      afterLayout(rig => {
        if (open && state.selected && state.focusId === state.selected) rig.focus(state.selected, 360)
        if (!open) rig.fit(360, true)
      })
    }, 380)
  }

  function selectionChanged(selected: boolean, openSheet = true) {
    if (!state.mobile) return desktopInspector(selected)
    if (!selected) return closeInspector()
    // 手机端选中分件时收起左侧目录抽屉，只保留底部分件详情，避免两个面板同时显示。
    // 从目录里新选分件会直接打开新的详情，不再恢复展开目录前的旧底栏。
    sheetBeforeSidebar = false
    if (state.sidebarOpen) state.sidebarOpen = false
    if (openSheet && !state.sheetOpen) {
      state.sheetOpen = true
      state.sheetExpanded = false
      afterLayout(rig => rig.fit(340))
    }
  }

  onUnmounted(cancelSettle)
  return {
    openSidebar, closeSidebar, closeDrawer, closeInspector, desktopInspector, expandSheet,
    toggleLight, selectionChanged, cancelSettle,
  }
}

export type Panels = ReturnType<typeof createPanels>
