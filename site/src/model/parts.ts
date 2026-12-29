import catalog from '../assets/models/parts.json' with { type: 'json' }
import layers from '../assets/models/layers.json' with { type: 'json' }

export type Category =
  | 'bone' | 'teeth' | 'muscle' | 'eye' | 'nose' | 'mouth' | 'ear' | 'fat' | 'fascia' | 'parotid'
export type Group = 'cranium' | 'facial' | 'teeth' | 'muscle' | 'soft'
export type Side = 'M' | 'L' | 'R'

export interface Part {
  id: string
  zh: string
  en: string
  group: Group
  side: Side
  color: string
  desc: string
  la?: string
  alias?: string
  surface?: string
  bp?: string
  fma?: string
  slots?: number
  teeth?: number
  hint?: string
  dir?: number[]
  step?: number
  explode?: number[]
  fdi?: number
  jaw?: '上颌' | '下颌'
  outline?: string
  added?: boolean
  kind?: string
  mg?: string
  sgroup?: string
  eyeC?: number[]
  mat?: { base: number[]; rough: number; coat: number; coatRough: number }
}

export const parts: readonly Part[] = catalog as Part[]
export const viewLayers = layers
export const partById = new Map(parts.map(part => [part.id, part]))

/** 软组织按 sgroup（缺省取 kind，鼻软骨为 cartilage）归入细分组。 */
export function tissueGroup(part: Part) {
  return part.sgroup ?? (part.kind === 'cartilage' ? 'nose' : part.kind ?? '')
}

const softCategory: Record<string, Category> = {
  eye: 'eye', tarsus: 'eye', eyelid: 'eye',
  nose: 'nose', nosesoft: 'nose',
  gum: 'mouth', lip: 'mouth',
  ear: 'ear',
  deepFat: 'fat', superficialFat: 'fat',
  fascia: 'fascia', aponeurosis: 'fascia',
  parotid: 'parotid',
}

/** 目录与统计使用的 10 个分类：脑颅与面颅合为骨骼，牙齿、肌肉单列，软组织按部位与层次细分。 */
export function categoryOf(part: Part): Category {
  if (part.group === 'cranium' || part.group === 'facial') return 'bone'
  if (part.group === 'soft') return softCategory[tissueGroup(part)]
  return part.group
}

export function defaultHidden(): Set<string> {
  return new Set(parts.filter(p => p.group === 'soft' || p.group === 'muscle').map(p => p.id))
}

export function matchingLayer(hidden: ReadonlySet<string>, spread: boolean) {
  if (spread) return
  const count = parts.length - hidden.size
  return viewLayers.find(layer => layer.parts.length === count && layer.parts.every(id => !hidden.has(id)))
}

export function toothPosition(fdi: number) {
  return ['', '右上', '左上', '左下', '右下'][Math.floor(fdi / 10)] + (fdi % 10)
}
