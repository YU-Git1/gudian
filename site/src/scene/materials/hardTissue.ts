import { MeshPhysicalMaterial, Vector3, type Box3, type Texture } from 'three'
import * as bone from '../shaders/bone'
import * as enamel from '../shaders/enamel'

export function boneMaterial(index: number, texture: Texture, pro: boolean) {
  const material = new MeshPhysicalMaterial({
    roughness: pro ? 0.52 : 0.60, clearcoat: pro ? 0.025 : 0.06, clearcoatRoughness: 0.55,
    envMapIntensity: pro ? 0.76 : 0.62, emissiveIntensity: 0,
  })
  const seed = new Vector3((index * 37) % 23 + 0.37, (index * 53) % 19 + 0.71, (index * 29) % 17 + 0.13)
  material.onBeforeCompile = shader => {
    shader.uniforms.uBoneTex = { value: texture }
    shader.uniforms.uBoneSeed = { value: seed }
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vBonePos;\nvarying vec3 vBoneNrm;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvBonePos = position;\nvBoneNrm = normal;')
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\n' + bone.common)
      .replace('#include <map_fragment>', bone.diffuse)
      .replace('#include <roughnessmap_fragment>', bone.roughness)
      .replace('#include <normal_fragment_maps>', bone.normal)
  }
  material.customProgramCacheKey = () => 'bone-atlas-v4'
  return material
}

// 按 FDI 末位区分牙型。釉牙骨质界的位置相对于每颗牙的高度归一化。
const junction = [0, 0.56, 0.56, 0.575, 0.6, 0.61, 0.63, 0.64, 0.645]

export function enamelMaterial(index: number, fdi: number, box: Box3, pro: boolean) {
  const material = new MeshPhysicalMaterial({
    roughness: pro ? 0.32 : 0.30, clearcoat: pro ? 0.26 : 0.40, clearcoatRoughness: pro ? 0.28 : 0.22,
    ior: 1.62, envMapIntensity: 0.84, emissiveIntensity: 0,
  })
  const seed = new Vector3((index * 41) % 29 + 0.31, (index * 67) % 23 + 0.57, (index * 31) % 19 + 0.17)
  const span = new Vector3(box.min.y, 1 / Math.max(box.max.y - box.min.y, 0.001), fdi < 30 ? -1 : 1)
  material.onBeforeCompile = shader => {
    shader.uniforms.uEnamelSeed = { value: seed }
    shader.uniforms.uEnamelSpan = { value: span }
    shader.uniforms.uEnamelCej = { value: junction[fdi % 10] ?? 0.6 }
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vEnamelPos;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvEnamelPos = position;')
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\n' + enamel.common)
      .replace('#include <map_fragment>', enamel.diffuse)
      .replace('#include <roughnessmap_fragment>', enamel.roughness)
  }
  material.customProgramCacheKey = () => 'enamel-atlas-v1'
  return material
}
