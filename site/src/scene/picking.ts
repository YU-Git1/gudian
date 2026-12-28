import { Raycaster, Vector2, Vector3, type BufferAttribute, type Intersection, type Mesh, type PerspectiveCamera } from 'three'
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
  visibleKey: string
  key: string
  cursor: number
  accurate: boolean
}

export function createAnchor(camera: PerspectiveCamera): AnchorFunction {
  const ray = new Raycaster()
  const ownHits: Intersection[] = []
  const otherHits: Intersection[] = []
  const occluders: { entry: Entry; near: number; before: boolean }[] = []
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
    let before = true
    for (const other of visible) {
      if (other === entry) { before = false; continue }
      worldCenter(other, offsetV)
      const near = sphereNear(origin, direction, offsetV, other.radius, ownDist)
      if (near >= 0) occluders.push({ entry: other, near, before })
    }
    if (occluders.length > 1) occluders.sort((a, b) => a.near - b.near)
    ray.far = ownDist
    let blocked = false
    for (const candidate of occluders) {
      if (candidate.near > ownDist) break
      otherHits.length = 0
      candidate.entry.mesh.raycast(ray, otherHits)
      for (let i = 0; i < otherHits.length; i++) {
        // 同距时按可见列表原顺序判定，与 Raycaster 的稳定排序一致。
        const distance = otherHits[i].distance
        if (distance < ownDist || (distance === ownDist && candidate.before)) {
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

  function buildKey(visible: Entry[], visibleKey: string) {
    // 下颌、软组织或拆开牙列可单独改变遮挡。静止分件无需重复拼接单位变换。
    let key = [camera.matrixWorld.elements, camera.projectionMatrix.elements, visibleKey].join('|')
    for (const { mesh, geo } of visible) {
      const version = (geo.attributes.position as BufferAttribute).version
      if (version || mesh.position.lengthSq() || mesh.quaternion.w !== 1) {
        key += '|' + mesh.id + ':' + version + ':' + mesh.matrixWorld.elements
      }
    }
    return key
  }

  function advanceSearch(entry: Entry, visible: Entry[], key: string, deadline: number, casts = 0) {
    const task = search
    if (!task) return
    const origin = camera.position
    worldCenter(entry, center)
    right.setFromMatrixColumn(camera.matrixWorld, 0)
    up.setFromMatrixColumn(camera.matrixWorld, 1)
    const radius = Math.max(entry.radius, 3)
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
    if (entry !== owner || refocus) {
      owner = entry
      local = null
      resultKey = ''
      resultAccurate = false
      checkedAt = -Infinity
      search = null
    }
    // 节流期间不为每个变形帧构造场景键。停稳时始终校准当前画面。
    if (!settled && !search && frameStart - checkedAt < VALIDATE_MS) return local
    const visibleKey = visible.map(e => e.part.id).join(',')
    const key = buildKey(visible, visibleKey)
    if (search) {
      // 只有交互中的近似搜索可以跨机位推进，精确搜索必须从当前机位的首个候选开始。
      if (search.visibleKey !== visibleKey || settled !== search.accurate || (settled && search.key !== key)) {
        search = null
      } else {
        advanceSearch(entry, visible, key, frameStart + FRAME_BUDGET_MS)
        return local
      }
    }
    if (key === resultKey && (!settled || resultAccurate)) return local
    checkedAt = frameStart
    const casts = local ? 1 : 0
    if (local && checkLocal(local, entry, visible)) {
      resultKey = key
      resultAccurate = true
      return local
    }
    local = null
    resultKey = ''
    search = { visibleKey, key, cursor: 0, accurate: settled }
    advanceSearch(entry, visible, key, frameStart + FRAME_BUDGET_MS, casts)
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
