import { MeshPhysicalMaterial, Vector3, type MeshStandardMaterial } from 'three'
import type { Part } from '../../model/parts'
import * as glsl from '../shaders/tissue'
import type { Eyes } from './iris'

const colors: Record<string, string> = {
  eye: glsl.eye, gum: glsl.gum, muscle: glsl.muscle, eyelid: glsl.eyelid,
  skin: glsl.skin, lip: glsl.lip, tarsus: glsl.tarsus,
}
const coat: Record<string, number> = { eye: 0.03, gum: 0.092, lip: 0.17, tarsus: 0.085, eyelid: 0.115, muscle: 0.062 }

function muscleUniforms(group = 'face') {
  const base = group === 'chew' ? [0.32, 0.058, 0.042]
    : group === 'extra' ? [0.36, 0.075, 0.056] : [0.382, 0.079, 0.058]
  const scale = group === 'chew' ? [0.498, 2.365] : group === 'extra' ? [0.75, 3.562] : [0.6, 2.85]
  return {
    uMusBase: { value: new Vector3().fromArray(base) },
    uMusScale: { value: new Vector3(scale[0], scale[1], 0) },
  }
}

function applyShader(material: MeshStandardMaterial, part: Part, eyes: Eyes) {
  const kind = part.kind ?? 'cartilage'
  const muscle = kind === 'muscle'
  const eye = kind === 'eye'
  const color = part.mat ? glsl.tissue(kind) : colors[kind] ?? glsl.cartilage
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
    ? '\nattribute vec3 aBundle;\nattribute float aTendon;\nvarying vec3 vBundle;\nvarying float vTendon;' : ''

  material.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, uniforms)
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vSoftPos;\nvarying vec3 vSoftNrm;' + attributes)
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvSoftPos = position;\nvSoftNrm = normal;' +
        (muscle ? '\nvBundle = aBundle;\nvTendon = aTendon;' : ''))
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\n' + declarations + glsl.common)
      .replace('#include <map_fragment>', color)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = clamp(gSoftRough, 0.06, 1.0);')
    if (muscle) {
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n' + glsl.muscleBump)
    }
  }
  material.customProgramCacheKey = () => 'soft-' + kind + '-v2'
}

export function softMaterial(part: Part, eyes: Eyes) {
  const { kind = 'cartilage', mat } = part
  const material = new MeshPhysicalMaterial({
    roughness: mat?.rough ?? 0.5,
    envMapIntensity: kind === 'eye' ? 0.3 : kind === 'muscle' ? 0.42 : 0.5,
    emissiveIntensity: 0,
    clearcoat: mat?.coat ?? coat[kind] ?? 0.08,
    clearcoatRoughness: mat?.coatRough ?? (kind === 'eye' ? 0.22 : 0.215),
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
  return new MeshPhysicalMaterial({
    roughness: 0.05, transparent: true, opacity: 0.14, clearcoat: 1, clearcoatRoughness: 0.04,
    ior: 1.376, envMapIntensity: 0.9, depthWrite: false, specularIntensity: 1,
  })
}
