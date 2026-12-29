export interface OrganSection {
  name: string
  /** 该组器官的全部分件；左右成对的结构（如左/右眼球）作为一个整体一起添加或收回。 */
  ids: string[]
}

/**
 * 五官分组：按由深到浅、先中线结构后体表结构排列，每组即一类五官结构。
 * 目录「五官」页、组内顺序与右侧「五官 +/−」的添加顺序共用这一份定义。
 * 五官与其余组织（帽状腱膜、筋膜、腮腺、脂肪）在目录、总览、统计与提示语中分列。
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

export const organIdSet: ReadonlySet<string> = new Set(organSections.flatMap(section => section.ids))
