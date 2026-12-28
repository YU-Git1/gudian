import { Color, type MeshStandardMaterial } from 'three'
import type { RenderMode } from '../../lighting/light'
import type { Entry } from '../model'

export interface DisplayState {
  renderMode: RenderMode
  selected: string | null
  hover: string | null
  xray: 'self' | 'others' | null
  hidden: ReadonlySet<string>
}

const blue = new Color(0x2e6bff)
const selectedColor = new Color(0xa6c2ff)
const hoveredColor = new Color(0xcfe0ff)
const selectedTooth = new Color(0x169b90)
const hoveredTooth = new Color(0x94daca)
const white = new Color(0xffffff)
// 原色模式用很轻的冷灰白区分鼻软骨与暖色骨面/鼻翼，不再使用突兀的蓝色。
const nasalCartilage = new Color().setRGB(0.90, 0.985, 1.09)

function setTransparency(material: MeshStandardMaterial, ghost: boolean, cornea = false) {
  if (material.userData.ghost === ghost) return
  material.userData.ghost = ghost
  material.transparent = ghost || cornea
  material.opacity = cornea ? (ghost ? 0.06 : 0.14) : (ghost ? 0.26 : 1)
  material.depthWrite = !material.transparent
  material.needsUpdate = true
}

function tint(entry: Entry, ghost: boolean, selected: boolean, hovered: boolean) {
  const { part, baseColor, mesh } = entry
  const mat = mesh.material
  setTransparency(mat, ghost)
  for (const material of entry.subMats) setTransparency(material, ghost, true)

  if (mat === entry.mat) {
    if (part.fdi) {
      mat.color.copy(selected ? selectedTooth : hovered ? hoveredTooth : baseColor)
      mat.emissive.copy(mat.color)
      mat.roughness = 0.42
    }
    mat.emissiveIntensity = ghost ? (selected ? 0.55 : 0.06) : selected ? 0.3 : hovered ? 0.15 : 0
  } else if (entry.isSoft) {
    mat.color.copy(mat === entry.boneMat && part.sgroup === 'nose' ? nasalCartilage : white)
    mat.emissive.setHex(0xffe2c4)
    mat.emissiveIntensity = ghost ? (selected ? 0.022 : 0.008) : selected ? 0.04 : hovered ? 0.02 : 0
  } else {
    mat.color.copy(selected ? selectedColor : hovered && !ghost ? hoveredColor : white)
    mat.emissive.copy(blue)
    mat.emissiveIntensity = selected ? 0.15 : ghost ? 0.04 : hovered ? 0.08 : 0
    if (mat === entry.boneMat) {
      mat.roughness = selected ? 0.5 : hovered && !ghost ? 0.54 : part.fdi ? (ghost ? 0.34 : 0.24) : 0.56
    }
  }
}

export function syncAppearance(entries: Entry[], state: DisplayState) {
  const { hidden, selected, xray, hover, renderMode } = state
  const singleTooth = hidden.size === entries.length - 1 &&
    entries.some(e => !!e.part.fdi && e.part.id === selected && !hidden.has(e.part.id))
  let occludersChanged = false
  for (const entry of entries) {
    const id = entry.part.id
    const visible = !hidden.has(id)
    entry.mesh.material = renderMode === 'atlas' ? entry.mat : renderMode === 'pro' ? entry.proMat : entry.boneMat
    const ghost = xray === 'self' ? id === selected : xray === 'others' && id !== selected
    // VSM 也会把接收阴影的物体写入深度图。透视和分色观察时两者一起关闭。
    const shadow = renderMode !== 'atlas' && !ghost && visible
    if (entry.mesh.visible !== visible || entry.mesh.castShadow !== shadow) occludersChanged = true
    entry.mesh.visible = visible
    entry.mesh.castShadow = shadow
    entry.mesh.receiveShadow = shadow
    tint(entry, ghost, !singleTooth && selected === id, !singleTooth && hover === id)
  }
  return occludersChanged
}
