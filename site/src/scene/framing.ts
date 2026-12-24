import { Box3, MathUtils, Vector3, type PerspectiveCamera } from 'three'
import type { Entry } from './model'
import type { Viewport } from './viewport'

export interface Bounds {
  center: Vector3
  radius: number
  points: Vector3[]
}

export function worldCenter(entry: Entry, target = new Vector3()) {
  return target.copy(entry.center).applyQuaternion(entry.mesh.quaternion).add(entry.mesh.position)
}

function corners(entry: Entry) {
  const box = entry.geo.boundingBox!.clone().translate(worldCenter(entry).sub(entry.center))
  return Array.from({ length: 8 }, (_, i) => new Vector3(
    i & 1 ? box.max.x : box.min.x,
    i & 2 ? box.max.y : box.min.y,
    i & 4 ? box.max.z : box.min.z,
  ))
}

export function focusBounds(entry: Entry): Bounds {
  return { center: worldCenter(entry), radius: Math.max(entry.radius * 1.5, 1), points: corners(entry) }
}

export function sceneBounds(entries: Entry[]): Bounds {
  const points = entries.filter(entry => !entry.hidden).flatMap(corners)
  const box = new Box3().setFromPoints(points)
  const center = box.getCenter(new Vector3())
  const span = Math.max(
    center.x - box.min.x, box.max.x - center.x,
    center.y - box.min.y, box.max.y - center.y,
    center.z - box.min.z, box.max.z - center.z,
  )
  return { center, radius: Math.sqrt(span * span * 3), points }
}

export function offsetCamera(camera: PerspectiveCamera, viewport: Viewport) {
  const region = viewport.region()
  const { w, h, x0, x1, y0, y1 } = region
  const dx = (w - x0 - x1) / 2, dy = (h - y0 - y1) / 2
  if (Math.abs(dx) < 0.5 && Math.abs(dy) < 0.5) camera.clearViewOffset()
  else camera.setViewOffset(w, h, dx, dy, w, h)
  camera.updateProjectionMatrix()
  return region
}

/** 先按外接球估算，再投影各分件的包围盒迭代收边，避免狭长牙列或侧视图被裁切。 */
export function fitDistance(
  camera: PerspectiveCamera,
  bounds: Bounds,
  direction: Vector3,
  region: ReturnType<Viewport['region']>,
  fill: number,
) {
  const { center, radius, points } = bounds
  const width = (region.x1 - region.x0) * fill, height = (region.y1 - region.y0) * fill
  const focal = region.h / 2 / Math.tan(MathUtils.degToRad(camera.fov) / 2)
  const halfAngle = Math.atan(Math.min(width, height) / 2 / focal)
  const minDistance = radius < 48 ? 37 : 100
  let distance = MathUtils.clamp(radius / Math.max(0.03, Math.sin(halfAngle)), minDistance, 3000)
  const position = camera.position.clone(), rotation = camera.quaternion.clone()
  const projected = new Vector3()

  for (let i = 0; i < 6; i++) {
    camera.position.copy(center).addScaledVector(direction, distance)
    camera.lookAt(center)
    camera.updateMatrixWorld()
    let left = Infinity, top = Infinity, right = -Infinity, bottom = -Infinity
    for (const point of points) {
      projected.copy(point).project(camera)
      const x = (projected.x * 0.5 + 0.5) * region.w
      const y = (-projected.y * 0.5 + 0.5) * region.h
      left = Math.min(x, left)
      right = Math.max(x, right)
      top = Math.min(y, top)
      bottom = Math.max(y, bottom)
    }
    const scale = Math.max((right - left) / width, (bottom - top) / height)
    distance = MathUtils.clamp(distance * scale, minDistance, 3200)
    if (Math.abs(scale - 1) < 0.006) break
  }
  camera.position.copy(position)
  camera.quaternion.copy(rotation)
  camera.updateMatrixWorld()
  return distance
}

export function focusDirection(entry: Entry, direction: Vector3, isolated: boolean, spread: boolean) {
  const { part } = entry
  const side = part.side === 'L' ? 1 : -1
  if (part.mat) {
    if (part.kind === 'aponeurosis') direction.set(0.3, 1, 0.45)
    else if (part.kind === 'parotid') direction.set(side, -0.08, -0.42)
    else if (part.kind === 'fascia') direction.set(side, 0.1, 0.28)
    else direction.set(side * (/^B0[378]/.test(part.id) ? 1.25 : 0.55), 0.06, 1)
  } else if (part.fdi && !spread && !isolated) {
    const angle = MathUtils.degToRad([0, 7, 23, 40, 56, 64, 71, 76, 80][part.fdi % 10])
    direction.set(side * Math.sin(angle), part.fdi < 30 ? -0.12 : 0.12, Math.cos(angle))
  }
  return direction.normalize()
}
