import { MeshPhysicalMaterial, Vector3, type BufferGeometry, type MeshStandardMaterial } from 'three'
import { bundleSpan } from '../../model/geometry'
import type { Part } from '../../model/parts'
import * as glsl from '../shaders/tissue'
import * as proTissue from '../shaders/proTissue'
import type { Eyes } from './iris'

const colors: Record<string, string> = {
  eye: glsl.eye, gum: glsl.gum, muscle: glsl.muscle, eyelid: glsl.eyelid,
  skin: glsl.skin, lip: glsl.lip, tarsus: glsl.tarsus,
}
const coat: Record<string, number> = { eye: 0.04, gum: 0.018, lip: 0.02, tarsus: 0.035, eyelid: 0.014, muscle: 0.012 }
// 每块肌肉稳定的轻微色差与粗糙度差（相同 id 每次启动一致），避免同色塑料感。
function muscleTint(id: string) {
  let hash = 2166136261
  for (const ch of id) hash = Math.imul(hash ^ ch.charCodeAt(0), 16777619) >>> 0
  const a = (hash & 255) / 255, b = ((hash >> 8) & 255) / 255, c = ((hash >> 16) & 255) / 255
  return {
    var: new Vector3(0.935 + 0.11 * a, 0.94 + 0.10 * b, 0.95 + 0.10 * c),
    rough: (b - 0.5) * 0.06 + (c < 0.25 ? 0.015 : 0),
  }
}

function muscleUniforms(id: string, group = 'face') {
  const base = group === 'chew' ? [0.200, 0.105, 0.085]
    : group === 'extra' ? [0.222, 0.118, 0.098] : [0.268, 0.146, 0.122]
  const scale = group === 'chew' ? [0.498, 2.365] : group === 'extra' ? [0.75, 3.562] : [0.6, 2.85]
  return {
    uMusBase: { value: new Vector3().fromArray(base) },
    uMusScale: { value: new Vector3(scale[0], scale[1], 0) },
    uMusTint: { value: muscleTint(id).var },
  }
}

// v2.4 各肌群的原始肌腱权重峰值不同。阈值高于该组峰值的一端保留肌腹颜色。
const insertions: Record<string, [number, number]> = {
  M01: [0.14, 0.33], M03: [0.129, 0.91],
  F14: [0.166, 0.54], F18: [0.166, 0.54], F19: [0.166, 0.54],
  chew: [0.53, 0.56], aur: [0.31, 0.71], extra: [0.755, 0.64], face: [0.31, 0.53],
}

function proMuscleUniforms(part: Part) {
  const id = part.id.split('.')[0]
  const { start, length } = bundleSpan(part.id)
  const [origin, insertion] = insertions[id] ?? insertions[part.mg ?? ''] ?? insertions.face
  // 低饱和暖红棕/陶土色：咀嚼肌更深、眼外肌略偏暗红，表情肌居中；每块肌肉另有轻微色差。
  const base = part.mg === 'chew' ? new Vector3(0.318, 0.142, 0.102)
    : part.mg === 'extra' ? new Vector3(0.338, 0.150, 0.106)
      : part.mg === 'aur' ? new Vector3(0.322, 0.146, 0.106)
        : new Vector3(0.372, 0.170, 0.120)
  const tint = muscleTint(part.id)
  return {
    uMusBase: { value: base.multiply(tint.var) },
    uMusScale: { value: new Vector3(part.mg === 'chew' ? 0.565 : 0.71, start, 1 / length) },
    uInsertion: { value: new Vector3(origin, insertion, id === 'M01' ? 1 : 0) },
    uMusRough: { value: tint.rough },
  }
}

function usesRestPosition(kind: string, pro: boolean) {
  return glsl.isFat(kind) || (pro && (kind === 'lip' || kind === 'parotid' || kind === 'fascia'))
}

function surfaceColor(part: Part, kind: string, pro: boolean) {
  if (pro && part.sgroup === 'ear') return proTissue.ear
  if (pro && part.sgroup === 'nose') return proTissue.cartilage
  if (pro && kind === 'muscle') return proTissue.muscle
  if (part.sgroup === 'nosesoft') return glsl.nose
  return part.mat ? glsl.tissue(kind, pro) : colors[kind] ?? glsl.cartilage
}

function applyShader(material: MeshStandardMaterial, part: Part, eyes: Eyes, pro = false) {
  const kind = part.kind ?? 'cartilage'
  const muscle = kind === 'muscle'
  const eye = kind === 'eye'
  const nose = part.sgroup === 'nosesoft'
  const ear = pro && part.sgroup === 'ear'
  const color = surfaceColor(part, kind, pro)
  const uniforms = {
    ...(eye && { uEyeC: { value: new Vector3().fromArray(part.eyeC!) }, ...eyes[part.side === 'L' ? 'L' : 'R'].uniforms }),
    ...(muscle && (pro ? proMuscleUniforms(part) : muscleUniforms(part.id, part.mg))),
    ...(part.mat && { uTissue: { value: new Vector3().fromArray(part.mat.base) } }),
  }
  const declarations = [
    eye ? 'uniform vec3 uEyeC;uniform float uIrisOn;uniform sampler2D uIrisTex;' : '',
    muscle ? 'varying vec3 vBundle;varying float vTendon;uniform vec3 uMusBase;uniform vec3 uMusScale;uniform vec3 uMusTint;' : '',
    pro && muscle ? 'uniform vec3 uInsertion;uniform float uMusRough;' : '',
    pro && eye ? 'uniform mat3 normalMatrix;' : '',
    part.mat ? 'uniform vec3 uTissue;' : '',
  ].join('')
  const rest = usesRestPosition(kind, pro)
  const attributes = muscle
    ? '\nattribute vec3 aBundle;\nattribute float aTendon;\nvarying vec3 vBundle;\nvarying float vTendon;'
    : rest ? '\nattribute vec3 aRestPos;' : ''

  material.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, uniforms)
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vSoftPos;\nvarying vec3 vSoftNrm;' + attributes)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\nvSoftPos = ${rest ? 'aRestPos' : 'position'};\nvSoftNrm = normal;` +
        (muscle ? '\nvBundle = aBundle;\nvTendon = aTendon;' : ''))
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\n' + declarations + glsl.common)
      .replace('#include <map_fragment>', color)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = clamp(gSoftRough, 0.06, 1.0);')
    if (pro && muscle) {
      // 肌束横向的梯度给出各向异性反光方向。用叉积补齐纵向，轮匝肌首尾没有接缝。
      shader.vertexShader = shader.vertexShader.replace('#include <uv_vertex>', 'vUv = vec2(aBundle.x, 0.0);')
      shader.fragmentShader = shader.fragmentShader.replace('#include <normal_fragment_begin>', `
        #include <normal_fragment_begin>
        // 附着点处横向梯度可能为零。选择不平行于法线的参考轴，不在条件分支内求导。
        if (dot(tbn[0], tbn[0]) < 1e-6) {
          vec3 axis = abs(normal.z) < 0.95 ? vec3(0, 0, 1) : vec3(0, 1, 0);
          tbn[0] = normalize(cross(axis, normal));
        }
        tbn[1] = normalize(cross(normal, tbn[0]));`)
      shader.fragmentShader = shader.fragmentShader.replace('#include <clearcoat_normal_fragment_begin>', `
        #include <clearcoat_normal_fragment_begin>
        #ifdef USE_CLEARCOAT
          clearcoatNormal = normalize(mix(nonPerturbedNormal, normal, 0.83));
        #endif`)
    }
    // 软组织边缘的柔和前向散射（近似次表面散射），避免蜡像式的硬边高光与死黑轮廓。
    if (!eye) {
      shader.fragmentShader = shader.fragmentShader.replace('#include <opaque_fragment>',
        glsl.scatter + '\n#include <opaque_fragment>')
    }
    if (pro && eye) {
      shader.fragmentShader = shader.fragmentShader.replace('#include <opaque_fragment>', proTissue.eyeReflection)
    }
    if (muscle || rest || ear) {
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n' + glsl.tissueBump)
    }
  }
  material.customProgramCacheKey = () => 'soft-' + (ear ? 'ear' : nose ? 'nose' : kind) + '-v5'
}

export function softMaterial(part: Part, eyes: Eyes, geo: BufferGeometry, pro: boolean) {
  const { kind = 'cartilage', mat } = part
  // 固定采样坐标，张口牵动面颊时分叶纹理随网格一起移动。
  if (usesRestPosition(kind, pro) && !geo.hasAttribute('aRestPos')) {
    geo.setAttribute('aRestPos', geo.getAttribute('position').clone())
  }
  const material = new MeshPhysicalMaterial({
    roughness: mat?.rough ?? 0.5,
    envMapIntensity: kind === 'eye' ? 0.28 : kind === 'muscle' ? 0.30 : 0.42,
    emissiveIntensity: 0,
    clearcoat: glsl.isFat(kind) || part.sgroup === 'nosesoft' ? 0.008 : mat?.coat ?? coat[kind] ?? 0.05,
    clearcoatRoughness: mat?.coatRough ?? (kind === 'eye' ? 0.2 : 0.5),
  })
  if (kind === 'eye') material.ior = 1.4
  if (pro) {
    if (kind === 'muscle') {
      material.anisotropy = 0.30
      material.ior = 1.40
    }
    material.envMapIntensity = kind === 'eye' ? 0.5 : kind === 'muscle' ? 0.38 : 0.46
    material.clearcoat = kind === 'eye' ? 0.26 : kind === 'muscle' ? 0.06 : 0.035
    material.clearcoatRoughness = kind === 'eye' ? 0.16 : kind === 'muscle' ? 0.42 : 0.44
  }
  applyShader(material, part, eyes, pro)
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
