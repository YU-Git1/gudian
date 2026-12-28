import { MathUtils, Vector3 } from 'three'
import type { AtlasState } from '../atlas/state'
import { toothPosition } from '../model/parts'
import type { CameraRig } from './camera'
import { worldCenter } from './framing'
import type { Entry } from './model'
import { createAnchor, occluded } from './picking'
import type { Viewport } from './viewport'

type SafeArea = ReturnType<Viewport['layout']>['safe']
interface Rect { x: number; y: number; hw: number; hh: number }
interface Pixel { x: number; y: number }

function placeSelected(point: Pixel, center: Pixel, half: { w: number; h: number }, safe: SafeArea, w: number, h: number) {
  const { w: hw, h: hh } = half
  const dx = point.x - center.x, dy = point.y - center.y
  const length = Math.hypot(dx, dy)
  const ux = length > 2 ? dx / length : 0, uy = length > 2 ? dy / length : -1
  const distance = 18 + Math.abs(ux) * hw + Math.abs(uy) * hh
  function constrain(value: number, size: number, min: number, max: number, limit: number) {
    if (max - min < 2 * size) return Math.max(8 + size, Math.min(limit - 8 - size, (min + max) / 2))
    return MathUtils.clamp(value, min + size, max - size)
  }
  const x = constrain(point.x + ux * distance, hw, safe.x0, safe.x1, w)
  const y = constrain(point.y + uy * distance, hh, safe.y0, safe.y1, h)
  const vx = point.x - x, vy = point.y - y
  const t = Math.min(hw / Math.max(0.001, Math.abs(vx)), hh / Math.max(0.001, Math.abs(vy)), 1)
  return { x, y, endX: x + vx * t, endY: y + vy * t, show: Math.hypot(vx, vy) > 12 }
}

function overlaps(tag: Rect, other: Rect) {
  return Math.abs(tag.x - other.x) < tag.hw + other.hw && Math.abs(tag.y - other.y) < tag.hh + other.hh
}

function fits(tag: Rect, safe: SafeArea) {
  return tag.x - tag.hw >= safe.x0 && tag.x + tag.hw <= safe.x1 &&
    tag.y - tag.hh >= safe.y0 && tag.y + tag.hh <= safe.y1
}

// Vue 管理标签的结构和点击，投影位置由渲染循环直接同步，避免给每个顶点或每帧坐标建立响应式代理。
export function createLabels(root: HTMLElement, state: AtlasState, entries: Entry[], rig: CameraRig, viewport: Viewport) {
  const tags = new Map(Array.from(root.querySelectorAll<HTMLElement>('.tag'), tag => [tag.dataset.id!, tag]))
  const line = root.querySelector<SVGLineElement>('.leader')!
  const dot = root.querySelector<SVGCircleElement>('.leader-dot')!
  const { camera, controls } = rig
  const anchor = createAnchor(camera)
  const sizes = new WeakMap<HTMLElement, { key: string; w: number; h: number }>()
  const shown = new Set<HTMLElement>()
  const ordered = [...entries].sort((a, b) => b.radius - a.radius)

  function measure(tag: HTMLElement, entry: Entry, selected: boolean, hovered: boolean, index: boolean) {
    const { fdi, zh } = entry.part
    const indexLabel = Boolean(fdi && index && !selected && !hovered)
    const text = fdi && indexLabel ? toothPosition(fdi) : zh
    const blue = selected || (Boolean(fdi) && hovered)
    const key = `${text}:${blue}:${indexLabel}`
    const size = sizes.get(tag)
    if (size?.key === key) return size
    if (fdi && tag.textContent !== text) tag.textContent = text
    tag.classList.toggle('sel', blue)
    tag.classList.toggle('index-tag', indexLabel)
    tag.style.display = 'inline-flex'
    const result = { key, w: (tag.offsetWidth || 34 + zh.length * 12) / 2, h: (tag.offsetHeight || (fdi ? 20 : 28)) / 2 }
    sizes.set(tag, result)
    return result
  }

  function hide(tag: HTMLElement) {
    tag.style.display = 'none'
    shown.delete(tag)
  }

  function update(refocus = false, settled = false) {
    const { w, h, drawer, safe } = viewport.layout()
    const { position } = camera, { target } = controls
    // 拆开牙列时始终保留短编号；选中或悬停的牙齿改用蓝色专属名称标签。
    const index = state.spread && position.z > target.z
    const all = state.labelsAll || (index && !state.focusId)
    const { selected, hover } = state
    const visible = ordered.filter(entry => !entry.hidden)
    const visibleMeshes = visible.map(entry => entry.mesh)
    const occupied: Rect[] = []
    const next = new Set<HTMLElement>()
    let showLine = false
    let busy = false
    const priority = (entry: Entry) => entry.part.id === selected ? 0 : entry.part.id === hover ? 1 : 2
    // 悬停时鼠标旁的提示框已显示名称与英文名，模型上的固定标签不再重复出现，减少遮挡。
    const candidates = drawer ? [] : visible.filter(entry =>
      (all || entry.part.id === selected) && !(entry.part.id === hover && entry.part.id !== selected))
    candidates.sort((a, b) => priority(a) - priority(b))
    const pixel = (world: Vector3) => {
      const p = world.project(camera)
      return { x: (p.x * 0.5 + 0.5) * w, y: (-p.y * 0.5 + 0.5) * h, z: p.z }
    }

    for (const entry of candidates) {
      const { id, fdi } = entry.part
      const tag = tags.get(id)!
      const active = id === selected
      const center = worldCenter(entry)
      let point: Pixel
      if (active) {
        const local = anchor(entry, visible, visibleMeshes, refocus, settled)
        if (anchor.pending()) busy = true
        if (!local) continue
        const p = pixel(local.clone().applyMatrix4(entry.mesh.matrixWorld))
        if (Math.abs(p.z) > 1 || p.x < -30 || p.x > w + 30 || p.y < -30 || p.y > h + 30) continue
        const half = measure(tag, entry, true, false, index)
        const placed = placeSelected(p, pixel(center), half, safe, w, h)
        point = placed
        occupied.push({ x: point.x, y: point.y, hw: half.w + 5, hh: half.h + 5 })
        showLine = placed.show
        if (showLine) {
          line.setAttribute('x1', p.x.toFixed(1))
          line.setAttribute('y1', p.y.toFixed(1))
          line.setAttribute('x2', placed.endX.toFixed(1))
          line.setAttribute('y2', placed.endY.toFixed(1))
          dot.setAttribute('cx', p.x.toFixed(1))
          dot.setAttribute('cy', p.y.toFixed(1))
        }
      } else {
        center.y += fdi ? (fdi < 30 ? 1 : -1) * (index ? 17.4 : entry.radius * 1.15) : entry.radius * 0.5
        const p = pixel(center)
        if (Math.abs(p.z) > 1 || p.x < -40 || p.x > w + 40 || p.y < -20 || p.y > h + 20) continue
        const half = measure(tag, entry, false, false, index)
        const rect = { x: p.x, y: p.y, hw: half.w, hh: half.h }
        if (!fits(rect, safe) || occupied.some(other => overlaps(rect, other)) ||
          ((state.labelsAll || index) && id !== hover && occluded(entry, visible, position))) {
          hide(tag)
          continue
        }
        point = p
        occupied.push({ x: p.x, y: p.y, hw: half.w + 4, hh: half.h + 4 })
      }
      tag.style.display = 'inline-flex'
      tag.style.transform = `translate(${point.x.toFixed(1)}px, ${point.y.toFixed(1)}px) translate(-50%, -50%)`
      next.add(tag)
    }
    for (const tag of shown) if (!next.has(tag)) hide(tag)
    for (const tag of next) shown.add(tag)
    line.style.display = dot.style.display = showLine ? '' : 'none'
    return busy
  }
  return update
}
