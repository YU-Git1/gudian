import { partById, parts, type Part } from './parts.ts'

export interface MuscleStep {
  name: string
  /** 该层在覆盖关系中的位置，用于提示条补充说明 */
  note: string
  ids: string[]
}

export interface MuscleSection {
  name: string
  steps: MuscleStep[]
  /** 该组全部肌肉分件，一次添加或移除整组 */
  ids: string[]
}

interface LayerPlan {
  name: string
  steps: { name: string; prefixes: string[]; note: string }[]
}

/**
 * 肌肉的分组与层次：由深到浅、逐块从骨面向皮下叠加。
 * 目录分组、组内顺序与右侧「肌肉 +/−」的添加顺序共用这一份定义。
 */
const musclePlan: LayerPlan[] = [
  { name: '直肌', steps: [
    { name: '上直肌', prefixes: ['O01'], note: '贴附眼球上部' },
    { name: '下直肌', prefixes: ['O02'], note: '贴附眼球下部' },
    { name: '内直肌', prefixes: ['O03'], note: '贴附眼球内侧面' },
    { name: '外直肌', prefixes: ['O04'], note: '贴附眼球外侧面' },
  ] },
  { name: '斜肌与提上睑肌', steps: [
    { name: '上斜肌', prefixes: ['O05'], note: '沿眶内上壁经滑车折返' },
    { name: '下斜肌', prefixes: ['O06'], note: '起于眶下壁前内侧' },
    { name: '提上睑肌', prefixes: ['O07'], note: '向前止于上睑板' },
  ] },
  { name: '翼内肌与翼外肌', steps: [
    { name: '翼外肌上头', prefixes: ['M05'], note: '止于关节盘与下颌颈' },
    { name: '翼外肌下头', prefixes: ['M06'], note: '位于颞下窝深部' },
    { name: '翼内肌', prefixes: ['M04'], note: '位于下颌支内侧' },
  ] },
  { name: '颞肌与咬肌', steps: [
    { name: '颞肌', prefixes: ['M01'], note: '填充颞窝，穿过颧弓深面' },
    { name: '咬肌深部', prefixes: ['M02'], note: '紧贴下颌支外侧面' },
    { name: '咬肌浅部', prefixes: ['M03'], note: '覆盖咬肌深部' },
  ] },
  { name: '下唇与颏部', steps: [
    { name: '颏肌', prefixes: ['F20'], note: '起于下颌切牙窝，位于颏部深层' },
    { name: '降下唇肌', prefixes: ['F19'], note: '位于下唇深层' },
    { name: '降口角肌', prefixes: ['F18'], note: '向上收拢止于口角' },
  ] },
  { name: '口轮匝肌', steps: [
    { name: '口轮匝肌', prefixes: ['F17'], note: '环抱口裂' },
  ] },
  { name: '颊肌与笑肌', steps: [
    { name: '颊肌', prefixes: ['F15'], note: '构成面颊深层' },
    { name: '笑肌', prefixes: ['F16'], note: '位于咬肌筋膜浅面' },
  ] },
  { name: '提唇与颧肌群', steps: [
    { name: '提口角肌', prefixes: ['F12'], note: '位于尖牙窝深面' },
    { name: '提上唇肌', prefixes: ['F11'], note: '覆盖提口角肌' },
    { name: '提上唇鼻翼肌', prefixes: ['F10'], note: '沿鼻侧下行' },
    { name: '颧小肌', prefixes: ['F13'], note: '越过提上唇肌止于上唇' },
    { name: '颧大肌', prefixes: ['F14'], note: '覆盖颊肌与咬肌前缘' },
  ] },
  { name: '鼻部', steps: [
    { name: '降鼻中隔肌', prefixes: ['F09'], note: '位于鼻小柱深面' },
    { name: '鼻肌翼部', prefixes: ['F08'], note: '贴附鼻翼软骨后缘' },
    { name: '鼻肌横部', prefixes: ['F07'], note: '横跨鼻背' },
    { name: '鼻根肌', prefixes: ['F06'], note: '位于两眉之间' },
  ] },
  { name: '眼轮匝肌与眉部', steps: [
    { name: '皱眉肌', prefixes: ['F04'], note: '位于眉部深层' },
    { name: '降眉肌', prefixes: ['F05'], note: '位于眉内侧深层' },
    { name: '眼轮匝肌', prefixes: ['F03'], note: '环绕眶缘与睑裂' },
  ] },
  { name: '额腹与枕腹', steps: [
    { name: '枕腹', prefixes: ['F02'], note: '贴覆枕骨，连帽状腱膜' },
    { name: '额腹', prefixes: ['F01'], note: '贴覆额骨，连帽状腱膜' },
  ] },
  { name: '耳周肌', steps: [
    { name: '耳前肌', prefixes: ['A04'], note: '位于耳廓前方' },
    { name: '耳上肌', prefixes: ['A05'], note: '位于颞部上方' },
    { name: '耳后肌', prefixes: ['A06'], note: '位于耳廓后方' },
  ] },
]

const muscles = parts.filter(part => part.group === 'muscle')

function idsFor(prefixes: string[]) {
  return muscles
    .filter(part => prefixes.some(prefix => part.id === prefix || part.id.startsWith(prefix + '.')))
    .map(part => part.id)
}

export const muscleSections: readonly MuscleSection[] = musclePlan.map(section => {
  const steps = section.steps.map(({ name, prefixes, note }) => ({ name, note, ids: idsFor(prefixes) }))
  return { name: section.name, steps, ids: steps.flatMap(step => step.ids) }
})

export const muscleCount = muscles.length

export function musclesShownCount(hidden: ReadonlySet<string>) {
  let count = 0
  for (const part of muscles) if (!hidden.has(part.id)) count++
  return count
}

/** 肌肉提示条中的步骤名：左右成对的步骤标注「左右」，表示两侧一起添加或收回。 */
export function muscleStepLabel(step: MuscleStep) {
  const left = step.ids.some(id => id.endsWith('.L'))
  const right = step.ids.some(id => id.endsWith('.R'))
  return left && right ? `${step.name}（左右）` : step.name
}

export interface OrganSection {
  name: string
  /** 该组器官的全部分件；左右成对的结构（如左/右眼球）作为一个整体一起添加或收回。 */
  ids: string[]
}

/**
 * 器官分组：按由深到浅、先中线结构后体表结构排列，每组即一类器官。
 * 目录顺序、组内顺序与右侧「器官 +/−」的添加顺序共用这一份定义。
 */
const organPlan: OrganSection[] = [
  { name: '眼球', ids: ['E01', 'E02'] },
  { name: '牙龈', ids: ['G01', 'G02'] },
  { name: '鼻软骨', ids: ['N02', 'N01', 'N03', 'N05', 'N04'] },
  { name: '外耳', ids: ['A01.L', 'A01.R', 'A02.L', 'A02.R', 'A03.L', 'A03.R'] },
  { name: '睑板', ids: ['D01.L', 'D01.R', 'D02.L', 'D02.R'] },
  { name: '眼睑', ids: ['D03.L', 'D03.R', 'D04.L', 'D04.R'] },
  { name: '外鼻软组织', ids: ['S01', 'S02.L', 'S02.R'] },
  { name: '口唇', ids: ['L01', 'L02'] },
]

export const organSections: readonly OrganSection[] = organPlan

/** 器官：五官与黏膜类软组织（眼球、牙龈、鼻软骨、外耳、睑板、眼睑、外鼻、口唇），不含筋膜、腮腺与脂肪。 */
export const organParts: readonly Part[] = organSections.flatMap(section =>
  section.ids.map(id => partById.get(id)!))

export const organCount = organParts.length

/** 目录「肌肉」页的分组：分组与组内顺序均与肌肉加减一致。 */
export function muscleSectionParts(section: MuscleSection): Part[] {
  return section.steps.flatMap(step => step.ids).map(id => partById.get(id)!)
}

/** 已从深层连续完整显示到第几组（0 表示只有骨骼底层）。 */
export function muscleLevel(hidden: ReadonlySet<string>) {
  let level = 0
  for (const group of muscleSections) {
    if (group.ids.some(id => hidden.has(id))) break
    level++
  }
  return level
}

export function anyMuscleShown(hidden: ReadonlySet<string>) {
  return muscles.some(part => !hidden.has(part.id))
}

/** 下一组待添加的肌肉：由深到浅第一组尚未完整显示的肌肉。 */
export function nextMuscleGroup(hidden: ReadonlySet<string>): MuscleSection | null {
  return muscleSections.find(group => group.ids.some(id => hidden.has(id))) ?? null
}

/** 最浅的一组已显示肌肉，用于「肌肉 −」整组收回。 */
export function lastShownMuscleGroup(hidden: ReadonlySet<string>): MuscleSection | null {
  for (let index = muscleSections.length - 1; index >= 0; index--) {
    const group = muscleSections[index]
    if (group.ids.some(id => !hidden.has(id))) return group
  }
  return null
}

export function setMuscleGroup(hidden: ReadonlySet<string>, index: number, show: boolean) {
  const next = new Set(hidden)
  for (const id of muscleSections[index].ids) {
    if (show) next.delete(id)
    else next.add(id)
  }
  return next
}

export function organsShownCount(hidden: ReadonlySet<string>) {
  let count = 0
  for (const part of organParts) if (!hidden.has(part.id)) count++
  return count
}

export function organsShown(hidden: ReadonlySet<string>) {
  return organsShownCount(hidden) === organParts.length
}

export function anyOrgansShown(hidden: ReadonlySet<string>) {
  return organParts.some(part => !hidden.has(part.id))
}

/** 已完整显示到第几组器官（0 表示尚未添加器官）。 */
export function organLevel(hidden: ReadonlySet<string>) {
  let level = 0
  for (const group of organSections) {
    if (group.ids.some(id => hidden.has(id))) break
    level++
  }
  return level
}

/** 下一组待添加的器官：由深到浅第一组尚未完整显示的器官（左右成对一起添加）。 */
export function nextOrganGroup(hidden: ReadonlySet<string>): OrganSection | null {
  return organSections.find(group => group.ids.some(id => hidden.has(id))) ?? null
}

/** 最浅的一组已显示器官，用于「器官 −」整组收回。 */
export function lastShownOrganGroup(hidden: ReadonlySet<string>): OrganSection | null {
  for (let index = organSections.length - 1; index >= 0; index--) {
    const group = organSections[index]
    if (group.ids.some(id => !hidden.has(id))) return group
  }
  return null
}

export function setOrganGroup(hidden: ReadonlySet<string>, index: number, show: boolean) {
  const next = new Set(hidden)
  for (const id of organSections[index].ids) {
    if (show) next.delete(id)
    else next.add(id)
  }
  return next
}
