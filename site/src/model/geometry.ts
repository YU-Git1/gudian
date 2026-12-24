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

export function decodeGeometry(mesh: typeof meshes[number], vertices: ArrayBuffer, fibers: ArrayBuffer) {
  const positions = new Uint16Array(vertices, mesh.posOffset, mesh.vcount * 3)
  const indices = new Uint16Array(vertices, mesh.idxOffset, mesh.icount)
  const result = new BufferGeometry()
  result.setAttribute('position', decode(positions, mesh, 3))
  result.setIndex(new BufferAttribute(indices.slice(), 1))
  result.computeVertexNormals()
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
