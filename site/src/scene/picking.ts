import { Raycaster, Vector2, Vector3, type Mesh, type PerspectiveCamera } from 'three'
import { worldCenter } from './framing.ts'
import type { Entry } from './model'

export interface PickActions {
  select: (id: string, focus: boolean) => void
  background: (touch: boolean) => void
  hover: (id: string | null, x?: number, y?: number) => void
  interrupt: () => void
}

export function bindPicking(
  canvas: HTMLCanvasElement, camera: PerspectiveCamera, actions: PickActions, visibleMeshes: () => Mesh[],
) {
  const ray = new Raycaster(), cursor = new Vector2()
  const rectScratch = { left: 0, top: 0, width: 1, height: 1 }
  function pick(x: number, y: number) {
    const rect = canvas.getBoundingClientRect()
    rectScratch.left = rect.left; rectScratch.top = rect.top
    rectScratch.width = rect.width || 1; rectScratch.height = rect.height || 1
    cursor.set((x - rectScratch.left) / rectScratch.width * 2 - 1, 1 - (y - rectScratch.top) / rectScratch.height * 2)
    ray.setFromCamera(cursor, camera)
    return ray.intersectObjects(visibleMeshes(), false)[0]?.object.name ?? null
  }

  function point(event: PointerEvent) {
    return { x: event.clientX, y: event.clientY, id: event.pointerId, time: event.timeStamp }
  }
  type Point = ReturnType<typeof point>
  const pointers = new Set<number>()
  let pressed: Point | null = null
  let lastTap: Point | null = null
  let frame = 0
  let hovered: string | null = null
  let lastHoverPick = -Infinity
  const controller = new AbortController()
  const options = { signal: controller.signal }

  function leave() {
    cancelAnimationFrame(frame)
    if (hovered !== null) { hovered = null }
    actions.hover(null)
  }

  canvas.addEventListener('pointerdown', event => {
    pointers.add(event.pointerId)
    pressed = pointers.size === 1 ? point(event) : null
    actions.interrupt()
  }, options)

  canvas.addEventListener('pointermove', event => {
    const { clientX: x, clientY: y } = event
    if (pressed && pressed.id === event.pointerId && Math.hypot(x - pressed.x, y - pressed.y) > 6) pressed = null
    if (event.pointerType !== 'mouse') return
    cancelAnimationFrame(frame)
    frame = requestAnimationFrame(() => {
      const rect = canvas.getBoundingClientRect()
      if (event.buttons) {
        if (hovered !== null) { hovered = null; actions.hover(null) }
        return
      }
      // 悬停高亮最多每 30ms 拾取一次，拖动或快速划过时不再逐帧遍历全部网格。
      const now = performance.now()
      if (now - lastHoverPick < 30) return
      lastHoverPick = now
      const id = pick(x, y)
      hovered = id
      actions.hover(id, Math.round(x - rect.left + 16), Math.round(y - rect.top + 16))
    })
  }, options)

  function release(event: PointerEvent) {
    pointers.delete(event.pointerId)
    if (!pressed || event.pointerId !== pressed.id) return
    const elapsed = event.timeStamp - pressed.time
    pressed = null
    if (event.type === 'pointercancel' || elapsed > 600) return
    const { x, y, time } = point(event)
    const id = pick(x, y)
    const touch = event.pointerType !== 'mouse'
    if (touch && lastTap && time - lastTap.time < 330 && Math.hypot(x - lastTap.x, y - lastTap.y) < 26) {
      lastTap = null
      if (id) actions.select(id, true)
      return
    }
    if (touch) lastTap = point(event)
    if (id) actions.select(id, false)
    else actions.background(touch)
  }

  canvas.addEventListener('pointerup', release, options)
  canvas.addEventListener('pointercancel', release, options)
  canvas.addEventListener('pointerleave', leave, options)
  canvas.addEventListener('dblclick', event => {
    const id = pick(event.clientX, event.clientY)
    if (id) actions.select(id, true)
  }, options)
  canvas.addEventListener('wheel', actions.interrupt, { passive: true, ...options })

  return () => {
    controller.abort()
    cancelAnimationFrame(frame)
  }
}

// 依次从零件中心和周围的候选点发射射线，为选中标签寻找真实可见的表面。
const offsets = [
  [0, 0], [0, -0.42], [-0.32, -0.38], [0.32, -0.38], [0, -0.82], [-0.6, -0.7], [0.6, -0.7],
  [0, 0.42], [-0.3, 0.6], [0.3, 0.6], [-0.62, -0.05], [0.62, -0.05], [0, -1.15], [-0.5, 0.2],
  [0.5, 0.2], [0, 0.95],
]

export function createAnchor(camera: PerspectiveCamera) {
  const ray = new Raycaster()
  let owner: Entry | undefined
  let local: Vector3 | null = null
  let checkedAt = -Infinity, previous = ''
  const projected = new Vector3()
  const direction = new Vector3()
  const world = new Vector3()
  const center = new Vector3()
  const right = new Vector3()
  const up = new Vector3()
  const target = new Vector3()

  function inView(point: Vector3, limit: number) {
    projected.copy(point).project(camera)
    return Math.abs(projected.z) <= 1 && Math.abs(projected.x) <= limit && Math.abs(projected.y) <= limit
  }

  return function anchor(entry: Entry, visible: Entry[], visibleMeshes: Mesh[], refocus = false) {
    const { mesh } = entry
    const now = performance.now()
    // 聚焦动画的第一帧可能来自任意角度。抵达目标后重投一次，手动旋转时仍跟随选中表面。
    if (entry !== owner || refocus) {
      owner = entry
      local = null
      previous = ''
      checkedAt = -Infinity
    }
    if (now - checkedAt < 140) return local
    const key = [
      ...camera.position.toArray().map(x => x.toFixed(1)),
      ...camera.quaternion.toArray().map(x => x.toFixed(3)),
      ...mesh.quaternion.toArray().map(x => x.toFixed(3)),
      ...mesh.position.toArray().map(x => x.toFixed(2)),
      ...visible.map(e => e.part.id),
    ].join(',')
    if (previous === key) return local
    previous = key
    checkedAt = now
    const radius = Math.max(entry.radius, 3)
    function cast(point: Vector3) {
      direction.copy(point).sub(camera.position)
      if (direction.lengthSq() < 1e-8) return
      ray.set(camera.position, direction.normalize())
      const hit = ray.intersectObjects(visibleMeshes, false)[0]
      if (hit?.object === mesh) return hit.point
    }
    if (local) {
      world.copy(local).applyMatrix4(mesh.matrixWorld)
      const hit = inView(world, 1.08) && cast(world)
      if (hit && hit.distanceTo(world) < Math.max(4, radius * 0.25)) return local
      local = null
    }
    worldCenter(entry, center)
    right.setFromMatrixColumn(camera.matrixWorld, 0)
    up.setFromMatrixColumn(camera.matrixWorld, 1)
    for (const [x, y] of offsets) {
      target.copy(center).addScaledVector(right, x * radius).addScaledVector(up, y * radius)
      const hit = cast(target)
      if (hit && inView(hit, 1.2)) {
        local = mesh.worldToLocal(hit)
        break
      }
    }
    return local
  }
}

const offset = new Vector3(), delta = new Vector3()

/** 非选中标签使用包围球近似遮挡，避免每一帧对全部网格做射线检测。 */
export function occluded(entry: Entry, visible: Entry[], camera: Vector3) {
  worldCenter(entry, delta).sub(camera)
  const lengthSq = delta.lengthSq()
  if (lengthSq < 1e-6) return false
  for (const other of visible) {
    if (other === entry) continue
    worldCenter(other, offset).sub(camera)
    const t = offset.dot(delta) / lengthSq
    if (t <= 0.03 || t >= 0.94) continue
    if (offset.addScaledVector(delta, -t).lengthSq() < (other.radius * 0.74) ** 2) return true
  }
  return false
}
