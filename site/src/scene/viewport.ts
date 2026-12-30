import { MathUtils } from 'three'
import type { AtlasState } from '../atlas/state'

const { clamp } = MathUtils

/** 从布局位置读取面板最终边界，避免把 CSS 进出场动画的中间位置算进镜头。 */
function panelBox(element: HTMLElement, width: number, height: number) {
  if (element.hidden || element.inert || element.getAttribute('aria-hidden') === 'true') return null
  const css = getComputedStyle(element)
  // 面板刚移入时 visibility 仍可能为 hidden。此时根据已更新的 aria-hidden
  // 预留最终空间，避免首帧读取的过渡样式把镜头留在旧位置。
  const opening = element.getAttribute('aria-hidden') === 'false'
  if (css.display === 'none' || (!opening && css.visibility === 'hidden')) return null
  const w = element.offsetWidth, h = element.offsetHeight
  if (!w || !h) return null
  const px = (value: string) => value.endsWith('px') ? parseFloat(value) : null
  const left = px(css.left), right = px(css.right), top = px(css.top), bottom = px(css.bottom)
  const x = left ?? (right !== null ? width - right - w : css.left.endsWith('%') ? width * parseFloat(css.left) / 100 - w / 2 : 0)
  const y = top ?? (bottom !== null ? height - bottom - h : 0)
  return { x, y, w, h, left: x, top: y, right: x + w, bottom: y + h }
}

type Panel = ReturnType<typeof panelBox>
interface Panels {
  topBar: Panel
  sidebar: Panel
  inspector: Panel
  light: Panel
  dock: Panel
  hint: Panel
}

// 标签使用 6px 边距，镜头使用 8px。手机目录打开时隐藏标签。
function availableArea(panels: Panels, w: number, h: number, mobile: boolean, gap: number) {
  const { topBar, sidebar, inspector, light, dock, hint } = panels
  const area = { x0: 8, y0: Math.max(8, (topBar?.bottom ?? 0) + 6), x1: w - 8, y1: h - 8 }
  for (const box of [sidebar, inspector, light, dock, hint]) {
    if (!box) continue
    // 桌面目录是画布上的浮层，但始终计入取景安全区：≥1280 只在进入时把模型居中到目录右侧的剩余区域，
    // 开关目录不重新取景（模型保持原位）；1024–1279 由面板逻辑在开关时平滑让位，避免目录压住模型。
    const desktopPanel = !mobile && (box === sidebar || box === inspector || box === light)
    const landscapeLight = box === light && mobile && h <= 520
    if (desktopPanel || landscapeLight || (box.h > h * 0.45 && box.w < w * 0.62)) {
      if (box.x + box.w / 2 < w / 2) {
        if (!(gap === 6 && mobile && box === sidebar)) area.x0 = Math.max(area.x0, box.right + gap)
      } else area.x1 = Math.min(area.x1, box.x - gap)
    } else if (box.bottom > h * 0.5) area.y1 = Math.min(area.y1, box.top - gap)
    else if (box.y + box.h / 2 < h * 0.18) area.y0 = Math.max(area.y0, box.bottom + 6)
  }
  return area
}

export function createViewport(stage: HTMLElement, state: AtlasState) {
  const top = stage.querySelector<HTMLElement>('.stage-top')!
  const sidebar = document.getElementById('sidebar')!
  const inspector = document.getElementById('inspector')!
  const light = document.getElementById('lightPanel')!
  const dock = document.getElementById('jawDock')!
  const hint = document.getElementById('hint')!

  function measure() {
    const w = stage.clientWidth, h = stage.clientHeight
    const panels: Panels = {
      topBar: panelBox(top, w, h),
      sidebar: panelBox(sidebar, w, h),
      inspector: panelBox(inspector, w, h),
      light: panelBox(light, w, h),
      dock: panelBox(dock, w, h),
      hint: state.hintGone ? null : panelBox(hint, w, h),
    }
    const safe = availableArea(panels, w, h, state.mobile, 6)
    return { w, h, ...panels, safe, drawer: state.mobile && state.sidebarOpen }
  }

  let cached: ReturnType<typeof measure> | undefined
  let lastRead = 0
  function layout() {
    const now = performance.now()
    if (!cached || now - lastRead >= 300) {
      cached = measure()
      lastRead = now
    }
    return cached
  }

  function region() {
    cached = undefined
    const boxes = layout()
    const { w, h } = boxes
    let { x0, x1, y0, y1 } = availableArea(boxes, w, h, state.mobile, 8)
    if (x1 - x0 < w * 0.22) {
      x0 = Math.max(8, w * 0.05)
      x1 = Math.min(w - 8, w * 0.95)
    }
    if (y1 - y0 < h * 0.18) {
      y0 = Math.min(y0, h * 0.1)
      y1 = Math.max(y1, h * 0.86)
    }
    if (!state.mobile) {
      stage.style.setProperty('--stage-center', (x0 + x1) / 2 + 'px')
      stage.style.setProperty('--stage-room', Math.max(270, x1 - x0 - 16) + 'px')
    }
    y0 = clamp(y0, 36, h * 0.36)
    y1 = h - clamp(h - y1, 36, h * 0.74)
    if (y1 < y0 + 40) y1 = Math.min(h - 12, y0 + 40)
    x0 = clamp(x0, 0, w)
    x1 = clamp(x1, 0, w)
    if (x1 < x0 + 40) {
      x0 = w * 0.12
      x1 = w * 0.88
    }
    return { w, h, x0, x1, y0, y1 }
  }
  return { layout, region }
}

export type Viewport = ReturnType<typeof createViewport>
