import { MeshPhysicalMaterial, Vector3, type BufferGeometry, type MeshStandardMaterial } from 'three'
import type { Part } from '../../model/parts'
import * as glsl from '../shaders/tissue'
import type { Eyes } from './iris'

const colors: Record<string, string> = {
  eye: glsl.eye, gum: glsl.gum, muscle: glsl.muscle, eyelid: glsl.eyelid,
  skin: glsl.skin, lip: glsl.lip, tarsus: glsl.tarsus,
}
const coat: Record<string, number> = { eye: 0.05, gum: 0.05, lip: 0.045, tarsus: 0.06, eyelid: 0.035, muscle: 0.04 }

function muscleUniforms(group = 'face') {
  const base = group === 'chew' ? [0.224, 0.092, 0.059]
    : group === 'extra' ? [0.254, 0.111, 0.071] : [0.304, 0.132, 0.081]
  const scale = group === 'chew' ? [0.498, 2.365] : group === 'extra' ? [0.75, 3.562] : [0.6, 2.85]
  return {
    uMusBase: { value: new Vector3().fromArray(base) },
    uMusScale: { value: new Vector3(scale[0], scale[1], 0) },
  }
}

function applyShader(material: MeshStandardMaterial, part: Part, eyes: Eyes) {
  const kind = part.kind ?? 'cartilage'
  const muscle = kind === 'muscle'
  const fat = glsl.isFat(kind)
  const eye = kind === 'eye'
  const nose = part.sgroup === 'nosesoft'
  const color = nose ? glsl.nose : part.mat ? glsl.tissue(kind) : colors[kind] ?? glsl.cartilage
  const uniforms = {
    ...(eye && { uEyeC: { value: new Vector3().fromArray(part.eyeC!) }, ...eyes[part.side === 'L' ? 'L' : 'R'].uniforms }),
    ...(muscle && muscleUniforms(part.mg)),
    ...(part.mat && { uTissue: { value: new Vector3().fromArray(part.mat.base) } }),
  }
  const declarations = [
    eye ? 'uniform vec3 uEyeC;uniform float uIrisOn;uniform sampler2D uIrisTex;' : '',
    muscle ? 'varying vec3 vBundle;varying float vTendon;uniform vec3 uMusBase;uniform vec3 uMusScale;' : '',
    part.mat ? 'uniform vec3 uTissue;' : '',
  ].join('')
  const attributes = muscle
    ? '\nattribute vec3 aBundle;\nattribute float aTendon;\nvarying vec3 vBundle;\nvarying float vTendon;'
    : fat ? '\nattribute vec3 aRestPos;' : ''

  material.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, uniforms)
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vSoftPos;\nvarying vec3 vSoftNrm;' + attributes)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\nvSoftPos = ${fat ? 'aRestPos' : 'position'};\nvSoftNrm = normal;` +
        (muscle ? '\nvBundle = aBundle;\nvTendon = aTendon;' : ''))
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\n' + declarations + glsl.common)
      .replace('#include <map_fragment>', color)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = clamp(gSoftRough, 0.06, 1.0);')
    if (muscle || fat) {
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n' + glsl.tissueBump)
    }
  }
  material.customProgramCacheKey = () => 'soft-' + (nose ? 'nose' : kind) + '-v4'
}

export function softMaterial(part: Part, eyes: Eyes, geo: BufferGeometry) {
  const { kind = 'cartilage', mat } = part
  // 固定采样坐标，张口牵动面颊时分叶纹理随网格一起移动。
  if (glsl.isFat(kind)) geo.setAttribute('aRestPos', geo.getAttribute('position').clone())
  const material = new MeshPhysicalMaterial({
    roughness: mat?.rough ?? 0.5,
    envMapIntensity: kind === 'eye' ? 0.3 : kind === 'muscle' ? 0.42 : 0.5,
    emissiveIntensity: 0,
    clearcoat: glsl.isFat(kind) || part.sgroup === 'nosesoft' ? 0.012 : mat?.coat ?? coat[kind] ?? 0.08,
    clearcoatRoughness: mat?.coatRough ?? (kind === 'eye' ? 0.18 : 0.36),
  })
  if (kind === 'eye') material.ior = 1.4
  applyShader(material, part, eyes)
  return material
}

export function colorEye(material: MeshStandardMaterial, part: Part, eyes: Eyes) {
  material.color.setRGB(1, 1, 1)
  material.metalness = 0
  material.envMapIntensity = 0.3
  material.emissive.setHex(0x2a1f19)
  applyShader(material, part, eyes)
}

export function corneaMaterial() {
  const material = new MeshPhysicalMaterial({
    color: 0x352b22, roughness: 0.18, transparent: true, opacity: 0.14, clearcoat: 1, clearcoatRoughness: 0.17,
    ior: 1.376, envMapIntensity: 0.9, depthWrite: false, specularIntensity: 1,
  })
  // 角膜透过虹膜底色，镜面反射随主光移动，避免透明混合把眼神光一并抹掉。
  material.onBeforeCompile = shader => {
    shader.fragmentShader = shader.fragmentShader.replace('#include <opaque_fragment>', glsl.cornea)
  }
  material.customProgramCacheKey = () => 'cornea-v2'
  return material
}
