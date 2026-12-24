import { categoryOf, partById, parts, toothPosition, type Category, type Part } from './parts.ts'

const tabs = [
  ['bone', '骨骼'], ['muscle', '肌肉'], ['teeth', '牙齿'], ['soft', '软组织'],
] as const

export const categories = tabs.map(([id, name]) => ({
  id, name, parts: parts.filter(part => categoryOf(part) === id),
}))

const boneOrder = [1, 2, 5, 6, 3, 4, 7, 8, 9, 10, 11, 12, 22, 13, 14, 15, 16, 17, 18, 19, 20, 21]
const bones = boneOrder.map(n => partById.get('P' + String(n).padStart(2, '0'))!)

const muscleSections: [string, RegExp][] = [
  ['颞肌与咬肌', /^M0[123]/],
  ['翼内肌与翼外肌', /^M0[456]/],
  ['额腹与枕腹', /^F0[12]/],
  ['眼轮匝肌与眉部', /^F0[345]/],
  ['鼻部', /^F0[6789]/],
  ['提唇与颧肌群', /^F1[01234]/],
  ['颊肌与笑肌', /^F1[56]/],
  ['口轮匝肌', /^F17/],
  ['下唇与颏部', /^F1[89]|^F20/],
  ['直肌', /^O0[1234]/],
  ['斜肌与提上睑肌', /^O0[567]/],
  ['耳周肌', /^A0[456]/],
]

const muscles: Record<string, string> = {
  chew: '咀嚼肌', face: '面部表情肌', extra: '眼外肌与提上睑肌', aur: '耳周肌',
}
const tissues: Record<string, string> = {
  aponeurosis: '帽状腱膜', fascia: '筋膜', parotid: '腮腺', deepFat: '深层脂肪', superficialFat: '浅层脂肪',
  eye: '眼球', gum: '牙龈', nose: '鼻软骨', ear: '外耳', eyelid: '眼睑', tarsus: '睑板', nosesoft: '外鼻软组织', lip: '口唇',
}
export const sideLabels = { M: '中线', L: '左侧', R: '右侧' }
const tissueGroup = (part: Part) => part.sgroup ?? (part.kind === 'cartilage' ? 'nose' : part.kind ?? '')

export function groupLabel(part: Part) {
  if (part.group === 'muscle') return muscles[part.mg!]
  if (part.group === 'soft') return tissues[tissueGroup(part)]
  return { cranium: '脑颅', facial: '面颅', teeth: '恒牙' }[part.group]
}

export interface Section {
  name: string
  parts: Part[]
}

export const sections: Record<Category, Section[]> = {
  bone: [
    { name: '脑颅', parts: bones.filter(p => p.group === 'cranium') },
    { name: '面颅', parts: bones.filter(p => p.group === 'facial') },
  ],
  muscle: muscleSections.map(([name, pattern]) => ({
    name, parts: parts.filter(p => p.group === 'muscle' && pattern.test(p.id)),
  })),
  teeth: ['上颌', '下颌'].map(jaw => ({ name: jaw + '牙列', parts: parts.filter(p => p.jaw === jaw) })),
  soft: Object.entries(tissues).map(([key, name]) => ({
    name, parts: parts.filter(p => p.group === 'soft' && tissueGroup(p) === key),
  })),
}

const searchIndex = parts.map(part => {
  const exact = [part.zh, part.en, part.la, part.id, part.fdi, part.fdi && toothPosition(part.fdi)]
    .filter(Boolean).map(field => String(field).toLowerCase())
  const fields = [...exact, groupLabel(part), part.alias?.toLowerCase() ?? '']
  return { part, exact, fields }
})

/** 搜索跨越当前页签，完全命中的分件及其分类优先，其余保留图谱顺序。 */
export function searchCatalog(text: string): Section[] {
  const query = text.toLowerCase().trim()
  if (!query) return []
  const hits = searchIndex.filter(item => item.fields.some(field => field.includes(query)))
  const exact = (item: typeof hits[number]) => item.exact.includes(query)
  hits.sort((a, b) => Number(exact(b)) - Number(exact(a)))
  const first = hits.length && exact(hits[0]) ? categoryOf(hits[0].part) : null
  return [...categories]
    .sort((a, b) => Number(b.id === first) - Number(a.id === first))
    .map(({ id, name }) => ({
      name, parts: hits.filter(item => categoryOf(item.part) === id).map(item => item.part),
    }))
    .filter(section => section.parts.length > 0)
}

export function adjacentParts(part: Part) {
  const group = parts.filter(p => p.group === part.group)
  const index = group.findIndex(p => p.id === part.id)
  return { prev: group[(index + group.length - 1) % group.length], next: group[(index + 1) % group.length] }
}
