import assert from 'node:assert/strict'
import test from 'node:test'
import { createState } from '../src/atlas/state.ts'
import { createSelection } from '../src/atlas/selection.ts'
import { createModes } from '../src/atlas/modes.ts'
import { categories, sections } from '../src/model/catalog.ts'
import { defaultHidden, partById, parts } from '../src/model/parts.ts'
import {
  anyOrgansShown, muscleLevel, muscleSections, muscleSteps, organParts, organsShown, setMuscleStep, setOrgans,
} from '../src/model/tissue.ts'

const muscleIds = parts.filter(part => part.group === 'muscle').map(part => part.id).sort()

test('肌肉由深到浅逐块覆盖全部 70 件，每件只出现一次，左右成对', () => {
  const listed = muscleSteps.flatMap(step => step.ids)
  assert.equal(muscleSteps.length, 36)
  assert.deepEqual([...listed].sort(), muscleIds)
  assert.equal(new Set(listed).size, listed.length)
  assert.ok(muscleSteps.every(step => step.ids.length && step.name && step.note))
  for (const step of muscleSteps) {
    const left = step.ids.filter(id => id.endsWith('.L'))
    const right = step.ids.filter(id => id.endsWith('.R'))
    assert.equal(left.length, right.length, step.name + ' 左右数量一致')
    assert.ok(right.every(id => left.includes(id.replace(/\.R$/, '.L'))), step.name + ' 左右同名成对')
  }
  assert.deepEqual(muscleSteps.slice(0, 3).map(step => step.name), ['上直肌', '下直肌', '内直肌'])
  assert.ok(muscleSteps.findIndex(step => step.name === '咬肌深部') < muscleSteps.findIndex(step => step.name === '咬肌浅部'))
  assert.ok(muscleSteps.findIndex(step => step.name === '颊肌') < muscleSteps.findIndex(step => step.name === '颧大肌'))
})

test('目录肌肉分组与组内顺序同肌肉加减完全一致', () => {
  assert.deepEqual(sections.muscle.map(section => section.name), muscleSections.map(section => section.name))
  assert.deepEqual(
    sections.muscle.flatMap(section => section.parts.map(part => part.id)),
    muscleSteps.flatMap(step => step.ids),
  )
  const muscleTab = categories.find(category => category.id === 'muscle')
  assert.equal(muscleTab.parts.length, 70)
  assert.equal(sections.muscle.length, 12)
  assert.equal(sections.muscle.reduce((sum, section) => sum + section.parts.length, 0), 70)
})

test('器官包含眼球、鼻软骨、牙龈等 28 件五官软组织，不含筋膜、腮腺与脂肪', () => {
  assert.equal(organParts.length, 28)
  const ids = new Set(organParts.map(part => part.id))
  for (const id of ['E01', 'E02', 'N01', 'N04', 'G01', 'G02', 'A01.L', 'D03.R', 'S01', 'L01']) {
    assert.ok(ids.has(id), id + ' 属于器官')
  }
  for (const id of ['H01', 'H02.L', 'J01.L', 'B01.L', 'B04.R']) {
    assert.ok(!ids.has(id), id + ' 不属于器官')
  }
})

test('从默认状态逐层叠加再逐层收回，只改肌肉显隐', () => {
  const hidden = defaultHidden()
  assert.equal(muscleLevel(hidden), 0)
  assert.equal(organsShown(hidden), false)
  assert.equal(anyOrgansShown(hidden), false)
  let current = hidden
  let shown = 0
  for (let index = 0; index < muscleSteps.length; index++) {
    current = setMuscleStep(current, index, true)
    shown += muscleSteps[index].ids.length
    assert.equal(muscleLevel(current), index + 1)
    assert.equal(current.size, hidden.size - shown)
    // 骨骼、牙齿、软组织的显隐不受加减影响
    for (const id of hidden) if (partById.get(id).group !== 'muscle') assert.ok(current.has(id))
  }
  assert.equal(shown, 70)
  assert.equal(muscleLevel(current), 36)
  for (let index = muscleSteps.length - 1; index >= 0; index--) {
    current = setMuscleStep(current, index, false)
    assert.equal(muscleLevel(current), index)
  }
  assert.deepEqual([...current].sort(), [...hidden].sort())
})

test('器官开关只改 28 件器官，不改变肌肉叠加进度', () => {
  const base = new Set(parts.map(part => part.id))
  for (const id of organParts) base.delete(id)
  const shown = setOrgans(base, true)
  assert.equal(organsShown(shown), true)
  assert.equal(anyOrgansShown(shown), true)
  assert.equal(shown.size, base.size - organParts.length)
  assert.equal(shown.has('H01'), true)
  assert.equal(shown.has('J01.L'), true)
  assert.equal(muscleLevel(shown), 0)
  let withMuscle = shown
  for (let index = 0; index <= 6; index++) withMuscle = setMuscleStep(withMuscle, index, true)
  assert.equal(muscleLevel(withMuscle), 7)
  assert.equal(organsShown(withMuscle), true)
  const hiddenOrgans = setOrgans(withMuscle, false)
  assert.equal(organsShown(hiddenOrgans), false)
  assert.equal(anyOrgansShown(hiddenOrgans), false)
  assert.equal(muscleLevel(hiddenOrgans), 7)
  assert.deepEqual([...hiddenOrgans].sort(), [...withMuscle, ...organParts.map(part => part.id)].sort())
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

test('右侧肌肉加减与器官按钮的提示和状态联动', () => {
  const { state, modes, messages } = setup()
  const initial = state.hidden.size
  modes.removeMuscle()
  assert.match(messages.at(-1), /骨骼底层/)
  assert.equal(state.hidden.size, initial)
  modes.addMuscle()
  assert.equal(muscleLevel(state.hidden), 1)
  assert.equal(state.hidden.size, initial - muscleSteps[0].ids.length)
  assert.equal(messages.at(-1), '肌肉 1/36 · 上直肌（贴附眼球上部）')
  modes.addOrgans()
  assert.equal(organsShown(state.hidden), true)
  assert.equal(state.hidden.size, initial - muscleSteps[0].ids.length - 28)
  assert.match(messages.at(-1), /已显示器官/)
  modes.addOrgans()
  assert.equal(organsShown(state.hidden), true)
  assert.match(messages.at(-1), /器官已全部显示/)
  modes.removeOrgans()
  assert.equal(organsShown(state.hidden), false)
  assert.match(messages.at(-1), /已隐藏器官/)
  modes.removeOrgans()
  assert.equal(organsShown(state.hidden), false)
  assert.match(messages.at(-1), /器官目前未显示/)
  modes.showAll()
  assert.equal(muscleLevel(state.hidden), 36)
  assert.equal(organsShown(state.hidden), true)
  modes.addMuscle()
  assert.match(messages.at(-1), /全部 36 层肌肉已显示/)
  modes.onlyGroup('muscle')
  assert.equal(muscleLevel(state.hidden), 36)
  assert.equal(organsShown(state.hidden), false)
  modes.onlyGroup('muscle')
  assert.equal(muscleLevel(state.hidden), 36)
})
