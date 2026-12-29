import catalog from '../assets/models/parts.json' with { type: 'json' }
import layers from '../assets/models/layers.json' with { type: 'json' }
import { organIdSet } from './organs.ts'

export type Category = 'bone' | 'muscle' | 'teeth' | 'organ' | 'soft'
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

/** 目录与统计使用的分类：五官从软组织中单列（显示为「五官」），其余软组织显示为「其他」（腱膜、筋膜、腮腺与脂肪）。 */
export function categoryOf(part: Part): Category {
  if (part.group === 'cranium' || part.group === 'facial') return 'bone'
  if (part.group === 'soft' && organIdSet.has(part.id)) return 'organ'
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
