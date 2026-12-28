import { Box3, Color, Group, Mesh, MeshStandardMaterial, Vector3 } from 'three'
import type { ModelBuffers } from '../model/buffers'
import { decodeGeometry, meshes } from '../model/geometry'
import { partById } from '../model/parts'
import { createBoneTexture } from './materials/boneTexture'
import { enamelMaterial, boneMaterial } from './materials/hardTissue'
import { createEyes } from './materials/iris'
import { colorEye, corneaMaterial, softMaterial } from './materials/softTissue'

function createEntry(
  id: string,
  geo: ReturnType<typeof decodeGeometry>,
  index: number,
  texture: ReturnType<typeof createBoneTexture>,
  eyes: ReturnType<typeof createEyes>,
) {
  const part = partById.get(id)
  if (!part) throw new Error('缺少网格对应的分件 ' + id)
  const baseColor = new Color(part.color)
  // 彩色（教学分色）模式：略提高粗糙度并降低环境反射，保留分色辨识但减弱塑料高光。
  // 肌肉分色向暖棕灰轻收，避免大面积高饱和鲜红。
  const tint = part.kind === 'muscle' ? baseColor.clone().lerp(new Color(0x8a6a5a), 0.24) : baseColor
  const mat = new MeshStandardMaterial({
    color: tint, roughness: part.kind === 'muscle' ? 0.66 : 0.62, metalness: 0.02,
    envMapIntensity: part.kind === 'muscle' ? 0.28 : 0.36, emissive: tint, emissiveIntensity: 0,
  })
  if (part.kind === 'eye') colorEye(mat, part, eyes)
  const isSoft = part.group === 'soft' || part.group === 'muscle'
  // 两套物理材质共用网格、骨纹和虹膜，只有实际显示的着色器才会在 GPU 编译。
  const physical = (pro: boolean) => part.fdi ? enamelMaterial(index, part.fdi, geo.boundingBox!, pro)
    : isSoft ? softMaterial(part, eyes, geo, pro) : boneMaterial(index, texture, pro)
  const boneMat = physical(false)
  const proMat = physical(true)
  proMat.defines.ATLAS_PRO = 1
  const mesh = new Mesh(geo, mat)
  // 第 1 层仅供接触阴影采样，透明角膜不参与。
  mesh.layers.enable(1)
  mesh.name = id
  const { center, radius } = geo.boundingSphere!
  return {
    part, mesh, mat, baseColor, geo, center: center.clone(), radius, isSoft, boneMat, proMat,
    subMats: [] as MeshStandardMaterial[],
    get hidden() { return !mesh.visible },
  }
}

export type Entry = ReturnType<typeof createEntry>

export function createModel(
  { vertices, fibers }: ModelBuffers, bonePixels: Uint8Array, maxAnisotropy: number, invalidate: () => void,
) {
  const root = new Group()
  const bounds = new Box3()
  const eyes = createEyes(invalidate)
  const texture = createBoneTexture(maxAnisotropy, bonePixels)
  const byId = new Map<string, Entry>()

  for (const item of meshes) {
    const geo = decodeGeometry(item, vertices, fibers)
    if (item.parent) {
      // 两块角膜跟随眼球，不能在目录或拾取列表里额外计数。
      const eye = byId.get(item.parent)
      if (!eye) throw new Error('缺少角膜所属眼球 ' + item.parent)
      const cornea = new Mesh(geo, corneaMaterial())
      cornea.name = item.id
      cornea.renderOrder = 3
      eye.mesh.add(cornea)
      eye.subMats.push(cornea.material)
    } else {
      const entry = createEntry(item.id, geo, byId.size, texture, eyes)
      byId.set(item.id, entry)
      root.add(entry.mesh)
      bounds.union(geo.boundingBox!)
    }
  }

  const entries = [...byId.values()]
  function dispose() {
    root.traverse(object => {
      if (object instanceof Mesh) object.geometry.dispose()
    })
    for (const entry of entries) {
      entry.mat.dispose()
      entry.boneMat.dispose()
      entry.proMat.dispose()
      for (const material of entry.subMats) material.dispose()
    }
    texture.dispose()
    eyes.L.dispose()
    eyes.R.dispose()
    root.clear()
  }
  return { root, entries, byId, center: bounds.getCenter(new Vector3()), dispose }
}

export type Model = ReturnType<typeof createModel>
