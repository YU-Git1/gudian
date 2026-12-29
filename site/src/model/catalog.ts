import { organSections } from './organs.ts'
import { categoryOf, partById, parts, tissueGroup, toothPosition, type Category, type Part } from './parts.ts'
import { muscleSectionParts, muscleSections } from './tissue.ts'

const tabs = [
  ['bone', '骨骼'], ['teeth', '牙齿'], ['muscle', '肌肉'], ['eye', '眼部'], ['nose', '鼻部'],
  ['mouth', '口部'], ['ear', '外耳'], ['fat', '脂肪'], ['fascia', '筋膜与腱膜'], ['parotid', '腮腺'],
] as const

export const categoryNames = Object.fromEntries(tabs) as Record<Category, string>

export const categories = tabs.map(([id, name]) => ({
  id, name, parts: parts.filter(part => categoryOf(part) === id),
}))

const boneOrder = [1, 2, 5, 6, 3, 4, 7, 8, 9, 10, 11, 12, 22, 13, 14, 15, 16, 17, 18, 19, 20, 21]
const bones = boneOrder.map(n => partById.get('P' + String(n).padStart(2, '0'))!)

const muscles: Record<string, string> = {
  chew: '咀嚼肌', face: '面部表情肌', extra: '眼外肌与提上睑肌', aur: '耳周肌',
}
const tissues: Record<string, string> = {
  aponeurosis: '帽状腱膜', fascia: '筋膜', parotid: '腮腺', deepFat: '深层脂肪', superficialFat: '浅层脂肪',
  eye: '眼球', gum: '牙龈', nose: '鼻软骨', ear: '外耳', eyelid: '眼睑', tarsus: '睑板', nosesoft: '外鼻软组织', lip: '口唇',
}
export const sideLabels = { M: '中线', L: '左侧', R: '右侧' }

export function groupLabel(part: Part) {
  if (part.group === 'muscle') return muscles[part.mg!]
  if (part.group === 'soft') return tissues[tissueGroup(part)]
  return { cranium: '脑颅', facial: '面颅', teeth: '恒牙' }[part.group]
}

export interface Section {
  name: string
  parts: Part[]
}

function organSection(name: string): Section {
  const section = organSections.find(item => item.name === name)!
  return { name, parts: section.ids.map(id => partById.get(id)!) }
}

function softSection(key: string): Section {
  return { name: tissues[key], parts: parts.filter(p => p.group === 'soft' && tissueGroup(p) === key) }
}

/** 10 个分类下的分组：骨骼、牙齿、肌肉沿用原有分组，软组织按眼部、鼻部、口部、外耳、脂肪、筋膜与腱膜、腮腺拆分。 */
export const sections: Record<Category, Section[]> = {
  bone: [
    { name: '脑颅', parts: bones.filter(p => p.group === 'cranium') },
    { name: '面颅', parts: bones.filter(p => p.group === 'facial') },
  ],
  teeth: ['上颌', '下颌'].map(jaw => ({ name: jaw + '牙列', parts: parts.filter(p => p.jaw === jaw) })),
  muscle: muscleSections.map(section => ({ name: section.name, parts: muscleSectionParts(section) })),
  eye: ['眼球', '睑板', '眼睑'].map(organSection),
  nose: ['鼻软骨', '外鼻软组织'].map(organSection),
  mouth: ['口唇', '牙龈'].map(organSection),
  ear: ['外耳'].map(organSection),
  fat: ['deepFat', 'superficialFat'].map(softSection),
  fascia: ['fascia', 'aponeurosis'].map(softSection),
  parotid: ['parotid'].map(softSection),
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

/** 详情页翻页范围：脑颅、面颅各自成组，其余按目录分类分别成组。 */
function adjacentKey(part: Part) {
  const category = categoryOf(part)
  return category === 'bone' ? part.group : category
}

export function adjacentParts(part: Part) {
  const key = adjacentKey(part)
  const group = parts.filter(p => adjacentKey(p) === key)
  const index = group.findIndex(p => p.id === part.id)
  return { prev: group[(index + group.length - 1) % group.length], next: group[(index + 1) % group.length] }
}
