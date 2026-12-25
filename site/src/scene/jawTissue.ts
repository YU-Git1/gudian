import { MathUtils } from 'three'
import type { Entry } from './model'

const { clamp, smoothstep, lerp } = MathUtils
const corner = 0.38
const upperLip = (x: number) => corner * Math.min(1, (x / 25) ** 2)
const lowerLip = (x: number) => 0.92 - (0.92 - corner) * Math.min(1, (x / 25) ** 2)
const fascia = (y: number, z: number) => smoothstep(-y, 30, 82) * smoothstep(z, -10, 22)

// 依据模型 v2.4 的附着区绑定。u 是肌束纵向坐标，0 和 1 对应两端，颞肌的走向与咬肌相反。
// r 是口轮匝肌沿口裂环行的上下分量，上唇为正、下唇为负，口角附近为零。
type Weight = (x: number, y: number, z: number, u: number, r: number) => number
const masseter: Weight = (_x, _y, _z, u) => smoothstep(u, 0.09, 0.86)
const pterygoid: Weight = (_x, _y, _z, u) => clamp((u - 0.06) / 0.88, 0, 1)
const toCorner: Weight = (_x, _y, _z, u) => corner * smoothstep(u, 0.06, 0.96)
const toUpperLip: Weight = (x, _y, _z, u) => upperLip(x) * smoothstep(u, 0.05, 0.96)
const weights: Partial<Record<string, Weight>> = {
  // 颞肌由颞窝扇形汇入冠突。按颧弓深面的肌腱高度过渡，保留上方扇面。
  M01: (_x, y) => smoothstep(-y, -9, 37),
  M02: masseter, M03: masseter, M04: masseter,
  M05: pterygoid, M06: pterygoid,
  // 由上颌及颧骨起始的提肌逐渐过渡至口角。颊肌跨越上下牙槽，按高度分配牵拉。
  F10: toUpperLip, F11: toUpperLip, F12: toCorner, F13: toUpperLip, F14: toCorner,
  F15: (_x, y, _z, u) => lerp(smoothstep(-y, 57, 81), corner + (-y - 72) * 0.022, smoothstep(u, 0.55, 1)),
  F16: (_x, y, z, u) => lerp(fascia(y, z), corner, smoothstep(u, 0, 0.96)),
  F17: (_x, _y, _z, _u, r) => corner - r * (r > 0 ? corner : 0.92 - corner),
  F18: (_x, _y, _z, u) => lerp(1, corner, smoothstep(u, 0.12, 0.96)),
  F19: (x, _y, _z, u) => lerp(1, lowerLip(x), smoothstep(u, 0.12, 0.96)),
  F20: () => 1,
  L01: upperLip, L02: lowerLip,
  // 与咬肌、口角相邻的筋膜、腮腺和颊脂肪被动跟随，耳旁与眶下保留原位。
  H03: (_x, y, z) => fascia(y, z),
  J01: (_x, y, z) => 0.72 * fascia(y, z),
  B03: (_x, y) => 0.34 * smoothstep(-y, 38, 70),
  B05: (_x, y) => 0.23 * smoothstep(-y, 42, 68),
  B06: (_x, y) => 0.32 * smoothstep(-y, 42, 71),
  B07: (_x, y) => 0.65 * smoothstep(-y, 35, 86),
  B08: (_x, y, z) => fascia(y, z),
}

function bind(entry: Entry, weight: Weight) {
  const { geo } = entry
  const { position, normal, aBundle } = geo.attributes
  const rest = position.array.slice()
  const normals = normal.array.slice()
  const influence = new Float32Array(position.count)
  let min = Infinity, max = -Infinity
  if (aBundle) {
    for (let i = 0; i < position.count; i++) {
      min = Math.min(min, aBundle.getZ(i))
      max = Math.max(max, aBundle.getZ(i))
    }
  }
  for (let i = 0; i < position.count; i++) {
    const u = aBundle ? (aBundle.getZ(i) - min) / (max - min) : 0
    const r = aBundle ? clamp(aBundle.getY(i) / 1.65, -1, 1) : 0
    influence[i] = weight(position.getX(i), position.getY(i), position.getZ(i), u, r)
  }
  return function pose(sin: number, cos: number, dy: number, dz: number) {
    if (sin === 0) {
      position.array.set(rest)
      normal.array.set(normals)
      normal.needsUpdate = true
    } else {
      const p = position.array
      for (let i = 0; i < influence.length; i++) {
        const j = i * 3
        const y = rest[j + 1], z = rest[j + 2], w = influence[i]
        p[j + 1] = y + w * ((cos - 1) * y - sin * z + dy)
        p[j + 2] = z + w * (sin * y + (cos - 1) * z + dz)
      }
      geo.computeVertexNormals()
    }
    position.needsUpdate = true
    geo.computeBoundingBox()
    geo.computeBoundingSphere()
    entry.center.copy(geo.boundingSphere!.center)
    entry.radius = geo.boundingSphere!.radius
  }
}

/** 直接更新网格以同步各模式材质、射线拾取、表面标注和截图。第一次张口时只绑定可见的相关分件。 */
export function createJawTissues(entries: Entry[]) {
  const tissues = entries.flatMap(entry => {
    const weight = weights[entry.part.id.split('.')[0]]
    return weight && entry.geo ? [{ entry, weight, last: 0, pose: undefined as ReturnType<typeof bind> | undefined }] : []
  })
  return (sin: number, cos: number, dy: number, dz: number) => {
    for (const item of tissues) {
      const amount = item.entry.hidden ? 0 : sin
      if (item.last === amount) continue
      item.last = amount
      item.pose ??= bind(item.entry, item.weight)
      item.pose(amount, cos, dy, dz)
    }
  }
}
