import { Box3, BufferAttribute, BufferGeometry, Sphere } from 'three'
import bundles from '../assets/models/bundles.json' with { type: 'json' }
import geometry from '../assets/models/geometry.json' with { type: 'json' }

export const meshes = geometry
type Quantization = { vcount: number; min: number[]; max: number[] }
const muscleBundles = new Map(bundles.map(bundle => [bundle.id, bundle]))

/** 肌束纵向坐标按每块肌肉单独量化，轮匝肌在闭环上还会出现负值。 */
export function bundleSpan(id: string) {
  const bundle = muscleBundles.get(id)
  if (!bundle) throw new Error('缺少肌束数据 ' + id)
  return { start: bundle.min[2], length: bundle.max[2] - bundle.min[2] }
}

/** 顶点位置为三个 16 位通道，肌束多一个肌腱权重通道。 */
function decode(data: Uint16Array, bounds: Quantization, stride: 3 | 4) {
  const { min, max, vcount } = bounds
  const minX = min[0], minY = min[1], minZ = min[2]
  const rangeX = max[0] - minX, rangeY = max[1] - minY, rangeZ = max[2] - minZ
  const result = new Float32Array(vcount * 3)
  if (stride === 3) {
    for (let i = 0; i < result.length; i += 3) {
      result[i] = minX + data[i] / 65535 * rangeX
      result[i + 1] = minY + data[i + 1] / 65535 * rangeY
      result[i + 2] = minZ + data[i + 2] / 65535 * rangeZ
    }
  } else {
    for (let i = 0, j = 0; i < result.length; i += 3, j += 4) {
      result[i] = minX + data[j] / 65535 * rangeX
      result[i + 1] = minY + data[j + 1] / 65535 * rangeY
      result[i + 2] = minZ + data[j + 2] / 65535 * rangeZ
    }
  }
  return new BufferAttribute(result, 3)
}

/** 与 BufferGeometry.computeVertexNormals 的索引分支保持相同运算顺序，直接读写 Float32Array。 */
function computeNormals(positions: Float32Array, indices: Uint16Array, output?: Float32Array) {
  const normals = output ? output.fill(0) : new Float32Array(positions.length)
  for (let i = 0; i < indices.length; i += 3) {
    const a = indices[i] * 3, b = indices[i + 1] * 3, c = indices[i + 2] * 3
    const ax = positions[a], ay = positions[a + 1], az = positions[a + 2]
    const bx = positions[b], by = positions[b + 1], bz = positions[b + 2]
    const cx = positions[c], cy = positions[c + 1], cz = positions[c + 2]
    const cbx = cx - bx, cby = cy - by, cbz = cz - bz
    const abx = ax - bx, aby = ay - by, abz = az - bz
    const nx = cby * abz - cbz * aby
    const ny = cbz * abx - cbx * abz
    const nz = cbx * aby - cby * abx
    normals[a] += nx; normals[a + 1] += ny; normals[a + 2] += nz
    normals[b] += nx; normals[b + 1] += ny; normals[b + 2] += nz
    normals[c] += nx; normals[c + 1] += ny; normals[c + 2] += nz
  }
  for (let i = 0; i < normals.length; i += 3) {
    const x = normals[i], y = normals[i + 1], z = normals[i + 2]
    const inverse = 1 / (Math.sqrt(x * x + y * y + z * z) || 1)
    normals[i] = x * inverse
    normals[i + 1] = y * inverse
    normals[i + 2] = z * inverse
  }
  return normals
}

/** 与 Box3.setFromBufferAttribute 及 BufferGeometry.computeBoundingSphere 保持相同顺序与精度。 */
function computeBounds(positions: Float32Array, box = new Box3(), sphere = new Sphere()) {
  let minX = Infinity, minY = Infinity, minZ = Infinity
  let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity
  for (let i = 0; i < positions.length; i += 3) {
    const x = positions[i], y = positions[i + 1], z = positions[i + 2]
    if (x < minX) minX = x
    if (x > maxX) maxX = x
    if (y < minY) minY = y
    if (y > maxY) maxY = y
    if (z < minZ) minZ = z
    if (z > maxZ) maxZ = z
  }
  const cx = (minX + maxX) * 0.5, cy = (minY + maxY) * 0.5, cz = (minZ + maxZ) * 0.5
  let maxRadiusSq = 0
  for (let i = 0; i < positions.length; i += 3) {
    const dx = positions[i] - cx, dy = positions[i + 1] - cy, dz = positions[i + 2] - cz
    maxRadiusSq = Math.max(maxRadiusSq, dx * dx + dy * dy + dz * dz)
  }
  box.min.set(minX, minY, minZ)
  box.max.set(maxX, maxY, maxZ)
  sphere.center.set(cx, cy, cz)
  sphere.radius = Math.sqrt(maxRadiusSq)
  return { box, sphere }
}

/** 仅用于下方解码的索引网格。变形后原位更新法线和边界，闭口时沿用已还原的法线。 */
export function updateDeformedGeometry(geo: BufferGeometry, recomputeNormals: boolean) {
  const { position, normal } = geo.attributes
  const points = position.array as Float32Array
  if (recomputeNormals) computeNormals(points, geo.index!.array as Uint16Array, normal.array as Float32Array)
  position.needsUpdate = true
  normal.needsUpdate = true
  computeBounds(points, geo.boundingBox!, geo.boundingSphere!)
}

export function decodeGeometry(mesh: typeof meshes[number], vertices: ArrayBuffer, fibers: ArrayBuffer) {
  const positions = new Uint16Array(vertices, mesh.posOffset, mesh.vcount * 3)
  const indices = new Uint16Array(vertices, mesh.idxOffset, mesh.icount)
  const result = new BufferGeometry()
  const position = decode(positions, mesh, 3)
  const index = indices.slice()
  result.setAttribute('position', position)
  result.setIndex(new BufferAttribute(index, 1))
  result.setAttribute('normal', new BufferAttribute(computeNormals(position.array as Float32Array, index), 3))
  const bounds = computeBounds(position.array as Float32Array)
  result.boundingBox = bounds.box
  result.boundingSphere = bounds.sphere

  const bundle = muscleBundles.get(mesh.id)
  if (bundle) {
    const values = new Uint16Array(fibers, bundle.off, bundle.vcount * 4)
    const tendon = new Float32Array(bundle.vcount)
    for (let i = 0; i < bundle.vcount; i++) tendon[i] = values[i * 4 + 3] / 65535
    result.setAttribute('aBundle', decode(values, bundle, 4))
    result.setAttribute('aTendon', new BufferAttribute(tendon, 1))
  }
  return result
}
