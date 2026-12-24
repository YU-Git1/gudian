import { BufferAttribute, BufferGeometry } from 'three'
import bundles from '../assets/models/bundles.json' with { type: 'json' }
import geometry from '../assets/models/geometry.json' with { type: 'json' }

export const meshes = geometry
type Quantization = { vcount: number; min: number[]; max: number[] }
const muscleBundles = new Map(bundles.map(bundle => [bundle.id, bundle]))

/** 顶点位置为三个 16 位通道，肌束多一个肌腱权重通道。 */
function decode(data: Uint16Array, bounds: Quantization, stride: 3 | 4) {
  const { min, max, vcount } = bounds
  const result = new Float32Array(vcount * 3)
  for (let vertex = 0; vertex < vcount; vertex++) {
    for (let axis = 0; axis < 3; axis++) {
      const t = data[vertex * stride + axis] / 65535
      result[vertex * 3 + axis] = min[axis] + t * (max[axis] - min[axis])
    }
  }
  return new BufferAttribute(result, 3)
}

/** 与 BufferGeometry.computeVertexNormals 的索引分支保持相同运算顺序，直接读写 Float32Array。 */
function computeNormals(positions: Float32Array, indices: Uint16Array) {
  const normals = new Float32Array(positions.length)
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

export function decodeGeometry(mesh: typeof meshes[number], vertices: ArrayBuffer, fibers: ArrayBuffer) {
  const positions = new Uint16Array(vertices, mesh.posOffset, mesh.vcount * 3)
  const indices = new Uint16Array(vertices, mesh.idxOffset, mesh.icount)
  const result = new BufferGeometry()
  const position = decode(positions, mesh, 3)
  const index = indices.slice()
  result.setAttribute('position', position)
  result.setIndex(new BufferAttribute(index, 1))
  result.setAttribute('normal', new BufferAttribute(computeNormals(position.array as Float32Array, index), 3))
  result.computeBoundingSphere()
  result.computeBoundingBox()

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
