import { Raycaster, Vector2, Vector3, type Intersection, type Mesh, type PerspectiveCamera } from 'three'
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

// 单帧校准预算：候选数、实际射线求交次数和墙钟耗时同时限制。剩余候选跨帧继续，避免阻塞旋转帧。
const FRAME_BUDGET_MS = 3
const MAX_CASTS_PER_FRAME = 2
const MAX_CANDIDATES_PER_FRAME = 8
const VALIDATE_MS = 140
const OCCLUDE_RADIUS = 0.74

export interface AnchorFunction {
  (entry: Entry, visible: Entry[], visibleMeshes: Mesh[], refocus?: boolean, settled?: boolean): Vector3 | null
  pending: () => boolean
}

interface SearchTask {
  owner: Entry
  visibleKey: string
  cursor: number
  accurate: boolean
}

export function createAnchor(camera: PerspectiveCamera): AnchorFunction {
  const ray = new Raycaster()
  const ownHits: Intersection[] = []
  const otherHits: Intersection[] = []
  const occluders: { entry: Entry; near: number }[] = []
  let owner: Entry | undefined
  let local: Vector3 | null = null
  let resultKey = ''
  let resultAccurate = false
  let checkedAt = -Infinity
  let search: SearchTask | null = null
  const projected = new Vector3()
  const direction = new Vector3()
  const world = new Vector3()
  const center = new Vector3()
  const right = new Vector3()
  const up = new Vector3()
  const target = new Vector3()
  const hitPoint = new Vector3()
  const deltaV = new Vector3()
  const offsetV = new Vector3()

  function inView(point: Vector3, limit: number) {
    projected.copy(point).project(camera)
    return Math.abs(projected.z) <= 1 && Math.abs(projected.x) <= limit && Math.abs(projected.y) <= limit
  }

  // 射线与包围球的最近交点；不相交或在 maxDist 之外返回 -1。只做标量运算，供低成本预筛。
  function sphereNear(origin: Vector3, dir: Vector3, sphereCenter: Vector3, radius: number, maxDist: number) {
    const ox = sphereCenter.x - origin.x, oy = sphereCenter.y - origin.y, oz = sphereCenter.z - origin.z
    const tca = ox * dir.x + oy * dir.y + oz * dir.z
    if (tca < -radius) return -1
    const d2 = ox * ox + oy * oy + oz * oz - tca * tca
    const r2 = radius * radius
    if (d2 > r2) return -1
    const thc = Math.sqrt(Math.max(0, r2 - d2))
    const near = tca - thc
    const far = tca + thc
    if (far < 0 || near > maxDist) return -1
    return near > 0 ? near : 0
  }

  // 先用包围球排除不可能参与遮挡的网格，只对候选分件与其附近的遮挡球做精确三角形求交。
  // 结果语义与 intersectObjects(visibleMeshes)[0] 相同：最近命中必须是目标分件自身。
  function cast(point: Vector3, entry: Entry, visible: Entry[], out: Vector3) {
    const origin = camera.position
    direction.copy(point).sub(origin)
    const lengthSq = direction.lengthSq()
    if (lengthSq < 1e-8) return false
    direction.multiplyScalar(1 / Math.sqrt(lengthSq))
    ray.set(origin, direction)
    ray.near = 0
    ray.far = Infinity
    worldCenter(entry, center)
    if (sphereNear(origin, direction, center, entry.radius, Infinity) < 0) return false
    ownHits.length = 0
    entry.mesh.raycast(ray, ownHits)
    let ownDist = Infinity
    let ownPoint: Vector3 | null = null
    for (let i = 0; i < ownHits.length; i++) {
      const hit = ownHits[i]
      if (hit.distance < ownDist) {
        ownDist = hit.distance
        ownPoint = hit.point
      }
    }
    ownHits.length = 0
    if (!ownPoint || !Number.isFinite(ownDist)) return false
    occluders.length = 0
    for (const other of visible) {
      if (other === entry) continue
      worldCenter(other, offsetV)
      const near = sphereNear(origin, direction, offsetV, other.radius, ownDist)
      if (near >= 0) occluders.push({ entry: other, near })
    }
    if (occluders.length > 1) occluders.sort((a, b) => a.near - b.near)
    ray.far = ownDist
    let blocked = false
    for (const candidate of occluders) {
      if (candidate.near > ownDist) break
      otherHits.length = 0
      candidate.entry.mesh.raycast(ray, otherHits)
      for (let i = 0; i < otherHits.length; i++) {
        if (otherHits[i].distance < ownDist - 1e-4) {
          blocked = true
          break
        }
      }
      otherHits.length = 0
      if (blocked) break
    }
    ray.far = Infinity
    if (blocked) return false
    out.copy(ownPoint)
    return true
  }

  // 用其他分件的包围球快速判断候选点是否明显被挡住；仅用于交互中的快路径，停稳后仍会精确校准。
  function blockedBySphere(point: Vector3, entry: Entry, visible: Entry[], origin: Vector3) {
    deltaV.copy(point).sub(origin)
    const lengthSq = deltaV.lengthSq()
    if (lengthSq < 1e-6) return false
    for (const other of visible) {
      if (other === entry) continue
      worldCenter(other, offsetV).sub(origin)
      const dot = offsetV.dot(deltaV)
      const t = dot / lengthSq
      if (t <= 0.03 || t >= 0.94) continue
      const perpendicular = offsetV.lengthSq() - dot * dot / lengthSq
      const radius = other.radius * OCCLUDE_RADIUS
      if (perpendicular < radius * radius) return true
    }
    return false
  }

  function checkLocal(point: Vector3, entry: Entry, visible: Entry[]) {
    world.copy(point).applyMatrix4(entry.mesh.matrixWorld)
    if (!inView(world, 1.08)) return false
    if (!cast(world, entry, visible, hitPoint)) return false
    const limit = Math.max(4, Math.max(entry.radius, 3) * 0.25)
    return hitPoint.distanceToSquared(world) < limit * limit
  }

  function buildKey(entry: Entry, visibleKey: string) {
    return [
      camera.position.x.toFixed(1), camera.position.y.toFixed(1), camera.position.z.toFixed(1),
      camera.quaternion.x.toFixed(3), camera.quaternion.y.toFixed(3), camera.quaternion.z.toFixed(3), camera.quaternion.w.toFixed(3),
      entry.mesh.quaternion.x.toFixed(3), entry.mesh.quaternion.y.toFixed(3), entry.mesh.quaternion.z.toFixed(3), entry.mesh.quaternion.w.toFixed(3),
      entry.mesh.position.x.toFixed(2), entry.mesh.position.y.toFixed(2), entry.mesh.position.z.toFixed(2),
      visibleKey,
    ].join(',')
  }

  function advanceSearch(entry: Entry, visible: Entry[], key: string, deadline: number) {
    const task = search
    if (!task) return
    const origin = camera.position
    worldCenter(entry, center)
    right.setFromMatrixColumn(camera.matrixWorld, 0)
    up.setFromMatrixColumn(camera.matrixWorld, 1)
    const radius = Math.max(entry.radius, 3)
    let casts = 0
    let checked = 0
    while (task.cursor < offsets.length && checked < MAX_CANDIDATES_PER_FRAME) {
      if (performance.now() >= deadline || casts >= MAX_CASTS_PER_FRAME) break
      const [x, y] = offsets[task.cursor]
      target.copy(center).addScaledVector(right, x * radius).addScaledVector(up, y * radius)
      if (!task.accurate && blockedBySphere(target, entry, visible, origin)) {
        task.cursor++
        checked++
        continue
      }
      if (performance.now() >= deadline || casts >= MAX_CASTS_PER_FRAME) break
      task.cursor++
      checked++
      const hit = cast(target, entry, visible, hitPoint)
      casts++
      if (hit && inView(hitPoint, 1.2)) {
        local = entry.mesh.worldToLocal(hitPoint.clone())
        search = null
        resultKey = key
        resultAccurate = task.accurate
        return
      }
    }
    if (task.cursor >= offsets.length) {
      local = null
      search = null
      resultKey = key
      resultAccurate = task.accurate
    }
  }

  const anchor = function anchor(
    entry: Entry, visible: Entry[], _visibleMeshes: Mesh[], refocus = false, settled = false,
  ): Vector3 | null {
    const frameStart = performance.now()
    if (entry !== owner) {
      owner = entry
      local = null
      resultKey = ''
      resultAccurate = false
      checkedAt = -Infinity
      search = null
    }
    if (refocus) {
      local = null
      resultKey = ''
      resultAccurate = false
      checkedAt = -Infinity
      search = null
    }
    const visibleKey = visible.map(e => e.part.id).join(',')
    // 选择或显隐变化后旧任务已经过期，直接丢弃，避免用旧结果定位新场景。
    if (search && (search.owner !== entry || search.visibleKey !== visibleKey)) search = null
    const key = buildKey(entry, visibleKey)
    if (search) {
      if (settled && !search.accurate) {
        // 停止操作后丢弃交互中按包围球快速排除的未完成任务，进入精确校准。
        search = null
        resultAccurate = false
      } else {
        advanceSearch(entry, visible, key, frameStart + FRAME_BUDGET_MS)
        return local
      }
    }
    if (local) {
      if (key === resultKey) {
        if (!(settled && !resultAccurate)) return local
        // 停稳后对快路径找到的表面点做一次精确复核，防止遮挡球误判一直沿用旧点。
        checkedAt = frameStart
        if (checkLocal(local, entry, visible)) {
          resultKey = key
          resultAccurate = true
          return local
        }
        local = null
      } else {
        if (frameStart - checkedAt < VALIDATE_MS) return local
        checkedAt = frameStart
        if (checkLocal(local, entry, visible)) {
          resultKey = key
          resultAccurate = true
          return local
        }
        local = null
      }
    } else {
      if (key === resultKey && !(settled && !resultAccurate)) return null
      // 没有活动任务时快路径按 140ms 节流；精确校准不受节流影响，但同样按帧切片执行。
      if (!(settled && !resultAccurate) && frameStart - checkedAt < VALIDATE_MS) return null
    }
    checkedAt = frameStart
    search = { owner: entry, visibleKey, cursor: 0, accurate: settled }
    advanceSearch(entry, visible, key, frameStart + FRAME_BUDGET_MS)
    return local
  } as AnchorFunction
  anchor.pending = () => search !== null
  return anchor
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
