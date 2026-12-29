import assert from 'node:assert/strict'
import test from 'node:test'
import { createState } from '../src/atlas/state.ts'
import { createSelection } from '../src/atlas/selection.ts'
import { createModes } from '../src/atlas/modes.ts'
import { categories, sections } from '../src/model/catalog.ts'
import { defaultHidden, partById, parts } from '../src/model/parts.ts'
import {
  anyMuscleShown, anyOrgansShown, lastShownMuscleGroup, lastShownOrganGroup, muscleCount, muscleLevel,
  muscleSections, musclesShownCount, nextMuscleGroup, nextOrganGroup, organCount, organLevel, organParts,
  organSections, organsShown, organsShownCount, setMuscleGroup, setOrganGroup,
} from '../src/model/tissue.ts'

const muscleIds = parts.filter(part => part.group === 'muscle').map(part => part.id).sort()
const groupNames = [
  '直肌', '斜肌与提上睑肌', '翼内肌与翼外肌', '颞肌与咬肌', '下唇与颏部', '口轮匝肌',
  '颊肌与笑肌', '提唇与颧肌群', '鼻部', '眼轮匝肌与眉部', '额腹与枕腹', '耳周肌',
]
const organNames = ['眼球', '牙龈', '鼻软骨', '外耳', '睑板', '眼睑', '外鼻软组织', '口唇']

test('肌肉按 12 组由深到浅覆盖全部 70 件，每组左右成对', () => {
  const listed = muscleSections.flatMap(group => group.ids)
  assert.deepEqual(muscleSections.map(group => group.name), groupNames)
  assert.equal(muscleCount, 70)
  assert.equal(listed.length, muscleCount)
  assert.deepEqual([...listed].sort(), muscleIds)
  assert.equal(new Set(listed).size, listed.length)
  assert.ok(muscleSections.every(group => group.ids.length && group.name && group.steps.every(step => step.name && step.note)))
  for (const group of muscleSections) {
    const left = group.ids.filter(id => id.endsWith('.L'))
    const right = group.ids.filter(id => id.endsWith('.R'))
    assert.equal(left.length, right.length, group.name + ' 左右数量一致')
    assert.ok(right.every(id => left.includes(id.replace(/\.R$/, '.L'))), group.name + ' 左右同名成对')
  }
  const groupOf = name => muscleSections.find(group => group.name === name)
  assert.deepEqual(groupOf('直肌').steps.map(step => step.name), ['上直肌', '下直肌', '内直肌', '外直肌'])
  assert.ok(groupOf('颞肌与咬肌').steps.findIndex(step => step.name === '咬肌深部') <
    groupOf('颞肌与咬肌').steps.findIndex(step => step.name === '咬肌浅部'))
  assert.deepEqual(groupOf('口轮匝肌').ids, ['F17'])
})

test('目录肌肉分组与组内顺序同肌肉加减完全一致', () => {
  assert.deepEqual(sections.muscle.map(section => section.name), muscleSections.map(group => group.name))
  assert.deepEqual(
    sections.muscle.flatMap(section => section.parts.map(part => part.id)),
    muscleSections.flatMap(group => group.ids),
  )
  const muscleTab = categories.find(category => category.id === 'muscle')
  assert.equal(muscleTab.parts.length, 70)
  assert.equal(sections.muscle.length, 12)
  assert.equal(sections.muscle.reduce((sum, section) => sum + section.parts.length, 0), 70)
})

test('五官分为 8 组共 28 件，每组覆盖眼球、牙龈等五官软组织且左右对称', () => {
  assert.deepEqual(organSections.map(group => group.name), organNames)
  assert.equal(organSections.length, 8)
  assert.equal(organCount, 28)
  assert.equal(organParts.length, 28)
  const ids = new Set(organParts.map(part => part.id))
  assert.equal(ids.size, 28)
  const expectedIds = [
    'E01', 'E02', 'G01', 'G02',
    'N01', 'N02', 'N03', 'N04', 'N05',
    'A01.L', 'A01.R', 'A02.L', 'A02.R', 'A03.L', 'A03.R',
    'D01.L', 'D01.R', 'D02.L', 'D02.R', 'D03.L', 'D03.R', 'D04.L', 'D04.R',
    'S01', 'S02.L', 'S02.R', 'L01', 'L02',
  ]
  assert.deepEqual([...ids].sort(), expectedIds.sort())
  // 每一组里带 .L / .R 的分件左右同时出现
  for (const group of organSections) {
    for (const id of group.ids) {
      if (id.endsWith('.L')) assert.ok(group.ids.includes(id.replace(/\.L$/, '.R')), group.name + ' ' + id + ' 成对')
      if (id.endsWith('.R')) assert.ok(group.ids.includes(id.replace(/\.R$/, '.L')), group.name + ' ' + id + ' 成对')
    }
  }
  // 眼球整组即左右一对，口唇整组即上唇与下唇
  assert.deepEqual(organSections[0].ids, ['E01', 'E02'])
  assert.deepEqual(organSections[0].ids.map(id => partById.get(id).zh), ['左眼球', '右眼球'])
  assert.deepEqual(organSections.find(group => group.name === '鼻软骨').ids, ['N02', 'N01', 'N03', 'N05', 'N04'])
  assert.deepEqual(organSections.at(-1).ids, ['L01', 'L02'])
  for (const id of ['H01', 'H02.L', 'J01.L', 'B01.L', 'B04.R']) {
    assert.ok(!ids.has(id), id + ' 不属于五官')
  }
})

test('从默认状态逐组叠加再逐组收回肌肉，只改肌肉显隐', () => {
  const hidden = defaultHidden()
  assert.equal(muscleLevel(hidden), 0)
  assert.equal(musclesShownCount(hidden), 0)
  assert.equal(anyMuscleShown(hidden), false)
  assert.equal(nextMuscleGroup(hidden), muscleSections[0])
  assert.equal(lastShownMuscleGroup(hidden), null)
  let current = hidden
  let shown = 0
  for (let index = 0; index < muscleSections.length; index++) {
    const group = muscleSections[index]
    assert.equal(nextMuscleGroup(current), group)
    current = setMuscleGroup(current, index, true)
    shown += group.ids.length
    assert.equal(muscleLevel(current), index + 1)
    assert.equal(musclesShownCount(current), shown)
    assert.equal(anyMuscleShown(current), true)
    assert.equal(lastShownMuscleGroup(current), group)
    assert.equal(current.size, hidden.size - shown)
    // 骨骼、牙齿、软组织的显隐不受加减影响
    for (const id of hidden) if (partById.get(id).group !== 'muscle') assert.ok(current.has(id))
  }
  assert.equal(shown, 70)
  assert.equal(muscleLevel(current), 12)
  assert.equal(nextMuscleGroup(current), null)
  for (let index = muscleSections.length - 1; index >= 0; index--) {
    assert.equal(lastShownMuscleGroup(current), muscleSections[index])
    current = setMuscleGroup(current, index, false)
    assert.equal(muscleLevel(current), index)
  }
  assert.equal(anyMuscleShown(current), false)
  assert.equal(nextMuscleGroup(current), muscleSections[0])
  assert.deepEqual([...current].sort(), [...hidden].sort())
})

test('手动显示个别肌肉后，加减仍按组找到下一组与最浅已显示组', () => {
  const hidden = defaultHidden()
  const shallow = muscleSections[8]
  const lone = shallow.ids[0]
  const partial = new Set(hidden)
  partial.delete(lone)
  assert.equal(muscleLevel(partial), 0)
  assert.equal(nextMuscleGroup(partial), muscleSections[0])
  assert.equal(lastShownMuscleGroup(partial), shallow)
  const filled = setMuscleGroup(partial, 0, true)
  assert.equal(muscleLevel(filled), 1)
  assert.equal(nextMuscleGroup(filled), muscleSections[1])
  const removed = setMuscleGroup(filled, muscleSections.indexOf(shallow), false)
  assert.ok(removed.has(lone))
  assert.equal(lastShownMuscleGroup(removed), muscleSections[0])
})

test('五官按组整组添加、逆序整组收回，每次左右成对一起变动且不影响肌肉', () => {
  const base = new Set(parts.map(part => part.id))
  assert.equal(nextOrganGroup(base), organSections[0])
  assert.equal(lastShownOrganGroup(base), null)
  assert.equal(organLevel(base), 0)
  assert.equal(organsShownCount(base), 0)
  let current = base
  let shown = 0
  for (let index = 0; index < organSections.length; index++) {
    const group = organSections[index]
    assert.equal(nextOrganGroup(current), group)
    current = setOrganGroup(current, index, true)
    shown += group.ids.length
    assert.equal(organLevel(current), index + 1)
    assert.equal(organsShownCount(current), shown)
    assert.equal(organsShown(current), index === organSections.length - 1)
    assert.equal(anyOrgansShown(current), true)
    assert.equal(lastShownOrganGroup(current), group)
    assert.equal(current.size, base.size - shown)
    assert.equal(muscleLevel(current), 0)
  }
  assert.equal(shown, 28)
  assert.equal(organLevel(current), 8)
  assert.equal(nextOrganGroup(current), null)
  for (let index = organSections.length - 1; index >= 0; index--) {
    assert.equal(lastShownOrganGroup(current), organSections[index])
    current = setOrganGroup(current, index, false)
    assert.equal(organLevel(current), index)
  }
  assert.equal(anyOrgansShown(current), false)
  assert.equal(organsShown(current), false)
  assert.deepEqual([...current].sort(), [...base].sort())
})

test('手动显示个别五官后，加减仍按组找到下一组与最浅已显示组', () => {
  const base = new Set(parts.map(part => part.id))
  const shallow = organSections[6]
  const lone = shallow.ids[1]
  const partial = new Set(base)
  partial.delete(lone)
  assert.equal(organLevel(partial), 0)
  assert.equal(nextOrganGroup(partial), organSections[0])
  assert.equal(lastShownOrganGroup(partial), shallow)
  const filled = setOrganGroup(partial, 0, true)
  assert.equal(organLevel(filled), 1)
  assert.equal(nextOrganGroup(filled), organSections[1])
  const removed = setOrganGroup(filled, organSections.indexOf(shallow), false)
  assert.ok(removed.has(lone))
  assert.equal(lastShownOrganGroup(removed), organSections[0])
})

function setup() {
  const state = createState(false)
  const messages = []
  const panels = {
    closeDrawer() {}, toggleLight() {}, selectionChanged() {}, desktopInspector() {}, cancelSettle() {},
  }
  const camera = { snapshot: () => ({}), restore() {}, preset() {}, fit() {}, focus() {}, offset() {} }
  const afterLayout = callback => callback(camera)
  const toast = text => messages.push(text)
  const selection = createSelection(state, panels, afterLayout, toast)
  const modes = createModes(state, panels, selection, afterLayout, camera.snapshot, toast)
  return { state, modes, messages }
}

test('右侧肌肉按组加减与五官按组加减的提示和状态联动', () => {
  const { state, modes, messages } = setup()
  const initial = state.hidden.size
  assert.equal(organsShownCount(state.hidden), 0)
  modes.removeMuscle()
  assert.match(messages.at(-1), /骨骼底层/)
  assert.equal(state.hidden.size, initial)
  modes.removeOrgans()
  assert.match(messages.at(-1), /五官目前未显示/)
  assert.equal(state.hidden.size, initial)

  modes.addMuscle()
  assert.equal(muscleLevel(state.hidden), 1)
  assert.equal(musclesShownCount(state.hidden), 8)
  assert.equal(state.hidden.size, initial - muscleSections[0].ids.length)
  assert.equal(messages.at(-1), '已添加「直肌」：上直肌（左右）、下直肌（左右）、内直肌（左右）、外直肌（左右）（1/12 组 · 8/70 件）')

  modes.addOrgans()
  assert.equal(nextOrganGroup(state.hidden).name, '牙龈')
  assert.equal(organLevel(state.hidden), 1)
  assert.equal(organsShownCount(state.hidden), 2)
  assert.equal(state.hidden.size, initial - muscleSections[0].ids.length - 2)
  assert.equal(messages.at(-1), '已添加「眼球」：左眼球、右眼球（1/8 组 · 2/28 件）')
  modes.addOrgans()
  assert.equal(organLevel(state.hidden), 2)
  assert.equal(organsShownCount(state.hidden), 4)
  assert.equal(messages.at(-1), '已添加「牙龈」：上牙龈、下牙龈（2/8 组 · 4/28 件）')
  modes.removeOrgans()
  assert.equal(organLevel(state.hidden), 1)
  assert.equal(organsShownCount(state.hidden), 2)
  assert.equal(messages.at(-1), '已移除「牙龈」：上牙龈、下牙龈（1/8 组 · 2/28 件）')

  for (let index = 1; index < muscleSections.length; index++) modes.addMuscle()
  assert.equal(muscleLevel(state.hidden), 12)
  assert.equal(musclesShownCount(state.hidden), 70)
  assert.equal(messages.at(-1), '已添加「耳周肌」：耳前肌（左右）、耳上肌（左右）、耳后肌（左右）（12/12 组 · 70/70 件）')
  modes.addMuscle()
  assert.match(messages.at(-1), /全部 12 组（70 件）肌肉已显示/)

  modes.removeMuscle()
  assert.equal(muscleLevel(state.hidden), 11)
  assert.equal(messages.at(-1), '已移除「耳周肌」：耳前肌（左右）、耳上肌（左右）、耳后肌（左右）（11/12 组 · 64/70 件）')

  // 补齐肌肉后，再按组补齐五官
  modes.showAll()
  assert.equal(muscleLevel(state.hidden), 12)
  assert.equal(organsShown(state.hidden), true)
  assert.equal(messages.at(-1), '已恢复全部 175 件（骨骼 · 牙齿 · 肌肉 · 眼部 · 鼻部 · 口部 · 外耳 · 脂肪 · 筋膜与腱膜 · 腮腺）')
  modes.addMuscle()
  assert.match(messages.at(-1), /全部 12 组（70 件）肌肉已显示/)
  modes.addOrgans()
  assert.match(messages.at(-1), /全部 8 组（28 件）五官已显示/)

  modes.onlyGroup('muscle')
  assert.equal(muscleLevel(state.hidden), 12)
  assert.equal(organsShown(state.hidden), false)
  assert.equal(organsShownCount(state.hidden), 0)
  modes.removeOrgans()
  assert.match(messages.at(-1), /五官目前未显示/)
  modes.onlyGroup('muscle')
  assert.equal(muscleLevel(state.hidden), 12)
  assert.equal(organsShown(state.hidden), true)

  // 从默认状态按组添加全部五官并按组移除
  const fresh = setup()
  for (let index = 0; index < organSections.length; index++) fresh.modes.addOrgans()
  assert.equal(organsShown(fresh.state.hidden), true)
  assert.equal(fresh.messages.at(-1), '已添加「口唇」：上唇、下唇（8/8 组 · 28/28 件）')
  fresh.modes.addOrgans()
  assert.match(fresh.messages.at(-1), /全部 8 组（28 件）五官已显示/)
  fresh.modes.removeOrgans()
  assert.equal(organLevel(fresh.state.hidden), 7)
  assert.equal(organsShownCount(fresh.state.hidden), 26)
  assert.equal(fresh.messages.at(-1), '已移除「口唇」：上唇、下唇（7/8 组 · 26/28 件）')
})
