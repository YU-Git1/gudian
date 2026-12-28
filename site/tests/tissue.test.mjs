import assert from 'node:assert/strict'
import test from 'node:test'
import { createState } from '../src/atlas/state.ts'
import { createSelection } from '../src/atlas/selection.ts'
import { createModes } from '../src/atlas/modes.ts'
import { categories, sections } from '../src/model/catalog.ts'
import { defaultHidden, partById, parts } from '../src/model/parts.ts'
import {
  anyMuscleShown, anyOrgansShown, lastShownMuscleGroup, lastShownOrgan, muscleCount, muscleLevel, muscleSections,
  nextMuscleGroup, nextOrgan, organParts, organsShown, organsShownCount, setMuscleGroup, setOrgan,
} from '../src/model/tissue.ts'

const muscleIds = parts.filter(part => part.group === 'muscle').map(part => part.id).sort()
const groupNames = [
  '直肌', '斜肌与提上睑肌', '翼内肌与翼外肌', '颞肌与咬肌', '下唇与颏部', '口轮匝肌',
  '颊肌与笑肌', '提唇与颧肌群', '鼻部', '眼轮匝肌与眉部', '额腹与枕腹', '耳周肌',
]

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

test('器官包含眼球、鼻软骨、牙龈等 28 件五官软组织，按由深到浅排序', () => {
  assert.equal(organParts.length, 28)
  assert.deepEqual(organParts.slice(0, 4).map(part => part.zh), ['左眼球', '右眼球', '上牙龈', '下牙龈'])
  assert.deepEqual(organParts.slice(-2).map(part => part.zh), ['上唇', '下唇'])
  const ids = new Set(organParts.map(part => part.id))
  for (const id of ['E01', 'E02', 'N01', 'N04', 'G01', 'G02', 'A01.L', 'D03.R', 'S01', 'L01']) {
    assert.ok(ids.has(id), id + ' 属于器官')
  }
  for (const id of ['H01', 'H02.L', 'J01.L', 'B01.L', 'B04.R']) {
    assert.ok(!ids.has(id), id + ' 不属于器官')
  }
})

test('从默认状态逐组叠加再逐组收回肌肉，只改肌肉显隐', () => {
  const hidden = defaultHidden()
  assert.equal(muscleLevel(hidden), 0)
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

test('器官按顺序逐件添加、逆序逐件移除，每次只改一件且不影响肌肉', () => {
  const base = new Set(parts.map(part => part.id))
  assert.equal(nextOrgan(base), organParts[0])
  assert.equal(lastShownOrgan(base), null)
  assert.equal(organsShownCount(base), 0)
  let current = base
  for (let index = 0; index < organParts.length; index++) {
    const part = nextOrgan(current)
    assert.equal(part, organParts[index])
    current = setOrgan(current, part.id, true)
    assert.equal(organsShownCount(current), index + 1)
    assert.equal(organsShown(current), index === organParts.length - 1)
    assert.equal(anyOrgansShown(current), true)
    assert.equal(lastShownOrgan(current), part)
    assert.equal(current.size, base.size - index - 1)
    assert.equal(muscleLevel(current), 0)
  }
  assert.equal(nextOrgan(current), null)
  for (let index = organParts.length - 1; index >= 0; index--) {
    assert.equal(lastShownOrgan(current), organParts[index])
    current = setOrgan(current, organParts[index].id, false)
    assert.equal(organsShownCount(current), index)
  }
  assert.equal(anyOrgansShown(current), false)
  assert.equal(organsShown(current), false)
  assert.deepEqual([...current].sort(), [...base].sort())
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

test('右侧肌肉按组加减与器官逐个加减的提示和状态联动', () => {
  const { state, modes, messages } = setup()
  const initial = state.hidden.size
  assert.equal(organsShownCount(state.hidden), 0)
  modes.removeMuscle()
  assert.match(messages.at(-1), /骨骼底层/)
  assert.equal(state.hidden.size, initial)
  modes.removeOrgans()
  assert.match(messages.at(-1), /器官目前未显示/)
  assert.equal(state.hidden.size, initial)

  modes.addMuscle()
  assert.equal(muscleLevel(state.hidden), 1)
  assert.equal(state.hidden.size, initial - muscleSections[0].ids.length)
  assert.equal(messages.at(-1), '已添加「直肌」：上直肌、下直肌、内直肌、外直肌（1/12 组）')

  modes.addOrgans()
  assert.equal(nextOrgan(state.hidden).zh, '右眼球')
  assert.equal(organsShownCount(state.hidden), 1)
  assert.equal(state.hidden.size, initial - muscleSections[0].ids.length - 1)
  assert.equal(messages.at(-1), '已添加「左眼球」（1/28 件）')
  modes.addOrgans()
  assert.equal(organsShownCount(state.hidden), 2)
  assert.equal(messages.at(-1), '已添加「右眼球」（2/28 件）')
  modes.removeOrgans()
  assert.equal(organsShownCount(state.hidden), 1)
  assert.equal(messages.at(-1), '已移除「右眼球」（1/28 件）')

  for (let index = 1; index < muscleSections.length; index++) modes.addMuscle()
  assert.equal(muscleLevel(state.hidden), 12)
  assert.equal(messages.at(-1), '已添加「耳周肌」：耳前肌、耳上肌、耳后肌（12/12 组）')
  modes.addMuscle()
  assert.match(messages.at(-1), /全部 12 组（70 件）肌肉已显示/)

  modes.removeMuscle()
  assert.equal(muscleLevel(state.hidden), 11)
  assert.equal(messages.at(-1), '已移除「耳周肌」：耳前肌、耳上肌、耳后肌（11/12 组）')

  // 补齐肌肉后，再逐件补齐器官
  modes.showAll()
  assert.equal(muscleLevel(state.hidden), 12)
  assert.equal(organsShown(state.hidden), true)
  assert.equal(messages.at(-1), '已恢复全部 175 件（骨骼 · 肌肉 · 牙齿 · 软组织）')
  modes.addMuscle()
  assert.match(messages.at(-1), /全部 12 组（70 件）肌肉已显示/)
  modes.addOrgans()
  assert.match(messages.at(-1), /器官已全部显示（28 件）/)

  modes.onlyGroup('muscle')
  assert.equal(muscleLevel(state.hidden), 12)
  assert.equal(organsShown(state.hidden), false)
  assert.equal(organsShownCount(state.hidden), 0)
  modes.removeOrgans()
  assert.match(messages.at(-1), /器官目前未显示/)
  modes.onlyGroup('muscle')
  assert.equal(muscleLevel(state.hidden), 12)
  assert.equal(organsShown(state.hidden), true)

  // 从默认状态逐件添加全部器官并逐件移除
  const fresh = setup()
  for (let index = 0; index < organParts.length; index++) fresh.modes.addOrgans()
  assert.equal(organsShown(fresh.state.hidden), true)
  assert.equal(fresh.messages.at(-1), '已添加「下唇」（28/28 件）')
  fresh.modes.addOrgans()
  assert.match(fresh.messages.at(-1), /器官已全部显示（28 件）/)
  fresh.modes.removeOrgans()
  assert.equal(organsShownCount(fresh.state.hidden), 27)
  assert.equal(fresh.messages.at(-1), '已移除「下唇」（27/28 件）')
})
