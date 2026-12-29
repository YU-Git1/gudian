import assert from 'node:assert/strict'
import test from 'node:test'
import { createState } from '../src/atlas/state.ts'
import { createSelection } from '../src/atlas/selection.ts'
import { createModes } from '../src/atlas/modes.ts'
import { matchingLayer, parts, viewLayers } from '../src/model/parts.ts'
import { dentalMode, hideExcept, isOnlyGroup } from '../src/model/visibility.ts'
import { muscleSections, organSections } from '../src/model/tissue.ts'

function setup() {
  const state = createState(false)
  const actions = []
  const messages = []
  const panels = {
    closeDrawer() {}, toggleLight() {}, selectionChanged() {}, desktopInspector() {}, cancelSettle() {},
  }
  const camera = {
    snapshot: () => ({ position: actions.length }),
    restore: saved => actions.push(['restore', saved.position]),
    preset: view => actions.push(['preset', view]),
    fit: () => { state.focusId = null; actions.push(['fit']) },
    focus: id => { state.focusId = id; actions.push(['focus', id]) },
    offset: () => actions.push(['offset']),
  }
  const afterLayout = callback => callback(camera)
  const notify = text => messages.push(text)
  let leaveDental = () => false
  const selection = createSelection(state, panels, afterLayout, notify, camera.snapshot, () => leaveDental())
  const modes = createModes(state, panels, selection, afterLayout, camera.snapshot, notify)
  leaveDental = modes.leaveDental
  return { state, selection, modes, panels, actions, messages }
}

test('牙列原位切换至拆开再退出，恢复最初显隐、选中、透明、旋转和镜头', () => {
  const { state, selection, modes, actions } = setup()
  selection.select('P22')
  selection.togglePart('P01')
  selection.toggleXray('others')
  state.autoRotate = true
  const before = [...state.hidden]
  modes.teeth('arch')
  assert.equal(state.hidden.size, 143)
  assert.equal(state.selected, null)
  assert.equal(state.autoRotate, false)
  assert.equal(modes.dental.value, 'arch')
  modes.teeth('spread')
  assert.equal(modes.dental.value, 'spread')
  modes.teeth('spread')
  assert.deepEqual([...state.hidden], before)
  assert.equal(state.selected, 'P22')
  assert.equal(state.autoRotate, true)
  assert.equal(state.xray, 'others')
  assert.equal(state.spread, false)
  assert.deepEqual(actions, [['fit'], ['preset', 'oblique'], ['preset', 'front'], ['restore', 1]])
})

test('肌肉、眼部与脂肪独立恢复，互不覆盖上次摆位', () => {
  const { state, modes } = setup()
  modes.onlyGroup('muscle')
  assert.equal(state.hidden.size, 105)
  modes.onlyGroup('eye')
  assert.equal(state.hidden.size, 165)
  modes.onlyGroup('fat')
  assert.equal(state.hidden.size, 159)
  modes.onlyGroup('fat')
  assert.equal(state.hidden.size, 165)
  modes.onlyGroup('eye')
  assert.equal(state.hidden.size, 105)
  modes.onlyGroup('muscle')
  assert.equal(state.hidden.size, 121)
})

test('全部肌肉显示后切换为隐藏全部，保留其它分件且不改变镜头', () => {
  const { state, modes, actions } = setup()
  state.hidden.delete('P01')
  const before = new Set(state.hidden)
  modes.allGroup('muscle')
  assert.equal(state.hidden.size, before.size - 70)
  assert.deepEqual(actions, [])
  modes.allGroup('muscle')
  // 再点隐藏全部：70 件肌肉全部隐藏，其余分件与进入“全部”前一致
  assert.equal(state.hidden.size, before.size)
  assert.deepEqual([...state.hidden].sort(), [...before].sort())
  assert.deepEqual(actions, [])
  // 仅看肌肉时再点「隐藏全部」会回到进入仅看前的显示，不再清空画布或误隐藏其它分件
  modes.onlyGroup('muscle')
  assert.equal(state.hidden.size, 105)
  assert.equal(modes.canRestore('muscle'), true)
  modes.allGroup('muscle')
  assert.equal(state.hidden.size, before.size)
  assert.equal(parts.filter(p => p.group === 'muscle' && state.hidden.has(p.id)).length, 70)
  assert.equal(modes.canRestore('muscle'), false)
})

test('脂肪显示全部后切换为隐藏全部，仅看脂肪再次点击仍恢复进入前状态', () => {
  const { state, modes, selection } = setup()
  selection.select('P22')
  const initial = [...state.hidden].sort()
  modes.allGroup('fat')
  assert.equal(state.hidden.size, initial.length - 16)
  assert.equal(parts.filter(p => p.group === 'soft' && !state.hidden.has(p.id)).length, 16)
  modes.allGroup('fat')
  assert.deepEqual([...state.hidden].sort(), initial)
  modes.onlyGroup('fat')
  assert.equal(state.hidden.size, 159)
  modes.onlyGroup('fat')
  assert.deepEqual([...state.hidden].sort(), initial)
})

test('眼部单独显示全部与仅看眼部不牵动鼻部、口部、外耳、筋膜、腮腺和脂肪', () => {
  const { state, modes, selection } = setup()
  selection.select('P22')
  const initial = [...state.hidden].sort()
  modes.allGroup('eye')
  assert.equal(state.hidden.size, initial.length - 10)
  assert.equal(parts.filter(p => p.group === 'soft' && !state.hidden.has(p.id)).length, 10)
  assert.ok(state.hidden.has('H01') && state.hidden.has('J01.L') && state.hidden.has('B01.L') &&
    state.hidden.has('N01') && state.hidden.has('L01') && state.hidden.has('A01.L'))
  modes.allGroup('eye')
  assert.deepEqual([...state.hidden].sort(), initial)
  modes.onlyGroup('eye')
  assert.equal(state.hidden.size, 165)
  modes.onlyGroup('eye')
  assert.deepEqual([...state.hidden].sort(), initial)
})

test('切换显示模式会取消旧详情栏的延迟取景，连续操作保留最后指定的视角', () => {
  const { modes, panels, selection, actions } = setup()
  let pending
  panels.selectionChanged = open => {
    if (!open) pending = () => actions.push(['fit'])
  }
  panels.cancelSettle = () => { pending = undefined }
  selection.select('P01')
  modes.showAll()
  actions.push(['preset', 'front'])
  pending?.()
  assert.deepEqual(actions.at(-1), ['preset', 'front'])
  selection.select('P01')
  modes.teeth('spread')
  pending?.()
  assert.deepEqual(actions.at(-1), ['preset', 'front'])
})

test('视图层可连续切换，左右对照回到正面并关闭搜索', () => {
  const { state, modes, actions } = setup()
  for (const layer of viewLayers) {
    if (layer.id === '16' || layer.id === '17') {
      state.searchOpen = true
      state.query = '额骨'
    }
    modes.layer(layer.id)
    if (layer.id === '16' || layer.id === '17') {
      assert.equal(state.searchOpen, false)
      assert.equal(state.query, '')
      // 原「其他」已拆分：第 16 层落到帽状腱膜所属的「筋膜与腱膜」，第 17 层落到深层脂肪所属的「脂肪」。
      assert.equal(state.filter, layer.id === '16' ? 'fascia' : 'fat')
      assert.deepEqual(actions.at(-1), ['preset', 'front'])
    }
    assert.equal(matchingLayer(state.hidden, state.spread)?.id, layer.id)
  }
})

test('独立显示后恢复回到进入前的显隐、透明、旋转与镜头', () => {
  const { state, selection, modes, actions } = setup()
  selection.select('P22')
  selection.togglePart('P01')
  selection.toggleXray('others')
  state.autoRotate = true
  const before = [...state.hidden]
  selection.isolate()
  assert.equal(state.hidden.size, 174)
  assert.equal(state.hidden.has('P22'), false)
  // 独立显示期间改动显隐和透明，恢复时都应还原。
  selection.toggleXray('self')
  modes.allGroup('muscle')
  assert.equal(selection.restoreIsolated(), true)
  assert.deepEqual([...state.hidden], before)
  assert.equal(state.selected, 'P22')
  assert.equal(state.autoRotate, true)
  assert.equal(state.xray, 'others')
  assert.equal(state.spread, false)
  assert.equal(selection.isolated.value, false)
  assert.deepEqual(actions.at(-1), ['restore', 1])
  // 没有独立显示记录时不恢复。
  assert.equal(selection.restoreIsolated(), false)
  assert.equal(selection.isolated.value, false)
})

test('独立显示时换件不带出其余分件，显示全部后可回到刷新默认值', () => {
  const { state, modes, selection } = setup()
  modes.choose('P22')
  selection.isolate()
  modes.choose('M01.L')
  assert.equal(state.hidden.size, 174)
  assert.equal(state.selected, 'M01.L')
  assert.equal(state.hidden.has('M01.L'), false)
  modes.showAll()
  assert.equal(state.hidden.size, 0)
  state.light.az = -56
  state.renderMode = 'atlas'
  const fresh = createState(false)
  assert.equal(fresh.light.az, 26)
  assert.equal(fresh.renderMode, 'bone')
  assert.equal(fresh.hidden.size, 121)
})

test('第 18 层和分件操作保留专业模式与手调光照，点选肌肉可以聚焦', () => {
  const { state, modes, selection, actions } = setup()
  state.renderMode = 'pro'
  state.light.az = -55
  const before = { ...state.light }
  modes.layer('18')
  selection.pick('M01.R')
  assert.deepEqual(actions.at(-1), ['focus', 'M01.R'])
  selection.toggleXray('others')
  selection.isolate()
  modes.teeth('spread')
  modes.teeth('spread')
  modes.showAll()
  assert.equal(state.renderMode, 'pro')
  assert.deepEqual({ ...state.light }, before)
  assert.equal(createState(false).renderMode, 'bone')
})

test('独立显示期间切换分件保留首次快照，恢复还原显隐、摆位、透明、旋转、镜头与选中', () => {
  const { state, selection, modes, panels, actions } = setup()
  selection.select('P01')
  selection.togglePart('P02')
  selection.toggleXray('others')
  state.autoRotate = true
  state.spread = true
  const before = new Set(state.hidden)
  const panel = []
  panels.selectionChanged = (open, sheet) => panel.push([open, sheet, state.selected])
  const cameraIndex = actions.length
  // 先读取一次独立显示状态，确认开始独立显示后仍会重新计算。
  assert.equal(selection.isolated.value, false)
  selection.isolate()
  assert.equal(state.hidden.size, 174)
  assert.equal(state.hidden.has('P01'), false)
  assert.equal(selection.isolated.value, true)
  for (const id of ['P02', 'P05', 'P06']) {
    modes.choose(id, true)
    assert.equal(state.selected, id)
    assert.equal(state.hidden.size, 174)
    assert.equal(state.hidden.has(id), false)
  }
  assert.equal(selection.isolated.value, true)
  assert.equal(selection.restoreIsolated(), true)
  assert.deepEqual([...state.hidden], [...before])
  assert.equal(state.selected, 'P01')
  assert.equal(state.spread, true)
  assert.equal(state.xray, 'others')
  assert.equal(state.autoRotate, true)
  assert.equal(selection.isolated.value, false)
  assert.deepEqual(panel.at(-1), [true, false, 'P01'])
  assert.deepEqual(actions.at(-1), ['restore', cameraIndex])

  // 退出独立显示后再次进入，会按当前显示重新保存快照
  modes.showAll()
  selection.select('P22', false)
  selection.isolate()
  assert.equal(state.hidden.size, 174)
  assert.equal(state.hidden.has('P22'), false)
  assert.equal(selection.restoreIsolated(), true)
  assert.equal(state.hidden.size, 0)
  assert.equal(state.selected, 'P22')
})

test('仅看各分类后点隐藏全部恢复进入前状态，无快照时拒绝清空并提示', () => {
  for (const group of ['muscle', 'eye', 'nose', 'mouth', 'ear', 'fat', 'fascia', 'parotid']) {
    const { state, selection, modes, messages } = setup()
    selection.select('P22')
    const before = new Set(state.hidden)
    modes.onlyGroup(group)
    assert.equal(isOnlyGroup(state.hidden, group), true)
    assert.equal(modes.canRestore(group), true)
    modes.allGroup(group)
    assert.deepEqual([...state.hidden], [...before])
    assert.equal(state.selected, 'P22')
    assert.equal(modes.canRestore(group), false)
    assert.match(messages.at(-1), /已恢复之前的显示/)
  }
  const blocked = setup()
  blocked.state.hidden = hideExcept(parts.filter(p => p.group === 'muscle').map(p => p.id))
  const frozen = [...blocked.state.hidden]
  blocked.modes.allGroup('muscle')
  assert.deepEqual([...blocked.state.hidden], frozen)
  assert.equal(parts.length - blocked.state.hidden.size, 70)
  assert.match(blocked.messages.at(-1), /至少保留一个可见分件/)
})

test('仅看分类时逐组收回减号不会清空画布，最后一组保留并提示', () => {
  const muscle = setup()
  muscle.modes.onlyGroup('muscle')
  for (let index = 0; index < muscleSections.length; index++) muscle.modes.removeMuscle()
  assert.equal(parts.length - muscle.state.hidden.size, muscleSections[0].ids.length)
  assert.match(muscle.messages.at(-1), /至少保留一个可见分件/)

  const organ = setup()
  organ.modes.onlyGroup('eye')
  for (let index = 0; index < organSections.length; index++) organ.modes.removeOrgans()
  assert.equal(parts.length - organ.state.hidden.size, organSections[0].ids.length)
  assert.match(organ.messages.at(-1), /至少保留一个可见分件/)
})

test('展开牙列时显示任意非牙齿分件自动归位牙齿并重新取景', () => {
  const count = state => parts.length - state.hidden.size
  const { state, selection, modes, actions } = setup()
  modes.teeth('spread')
  assert.equal(modes.dental.value, 'spread')
  selection.togglePart('E01')
  assert.equal(state.spread, false)
  assert.equal(count(state), 33)
  assert.equal(modes.dental.value, '')
  assert.deepEqual(actions.at(-1), ['fit'])

  modes.teeth('spread')
  assert.equal(count(state), 32)
  modes.addMuscle()
  assert.equal(state.spread, false)
  assert.equal(count(state), 40)
  assert.equal(modes.dental.value, '')
  assert.deepEqual(actions.at(-1), ['fit'])

  modes.teeth('spread')
  modes.allGroup('muscle')
  assert.equal(state.spread, false)
  assert.equal(count(state), 102)
  assert.equal(modes.dental.value, '')
  assert.deepEqual(actions.at(-1), ['fit'])

  modes.teeth('spread')
  modes.addOrgans()
  assert.equal(state.spread, false)
  assert.equal(count(state), 34)
  assert.deepEqual(actions.at(-1), ['fit'])

  modes.teeth('spread')
  modes.choose('E02', true)
  assert.equal(state.spread, false)
  assert.equal(state.selected, 'E02')
  assert.equal(count(state), 33)
  assert.ok(parts.filter(p => p.fdi && !state.hidden.has(p.id)).length === 32)
})

test('自动退出牙列后重新进入再退出，恢复到混合显示状态', () => {
  const { state, selection, modes } = setup()
  modes.teeth('spread')
  selection.togglePart('E01')
  const mixed = new Set(state.hidden)
  modes.teeth('spread')
  assert.equal(state.spread, true)
  assert.equal(parts.length - state.hidden.size, 32)
  modes.teeth('spread')
  assert.equal(state.spread, false)
  assert.deepEqual([...state.hidden], [...mixed])
  assert.equal(parts.length - state.hidden.size, 33)
})

test('仅看某一分类时选择其它分类分件只补显目标，不显示全部 175 件', () => {
  const { state, modes } = setup()
  modes.onlyGroup('muscle')
  assert.equal(parts.length - state.hidden.size, 70)
  modes.choose('P22', true)
  assert.equal(parts.length - state.hidden.size, 71)
  assert.equal(state.selected, 'P22')
  assert.equal(state.hidden.has('P22'), false)
  assert.equal(state.hidden.has('P01'), true)
  assert.equal(parts.filter(p => p.group === 'muscle' && !state.hidden.has(p.id)).length, 70)

  const eye = setup()
  eye.modes.onlyGroup('eye')
  assert.equal(parts.length - eye.state.hidden.size, 10)
  eye.modes.choose('P01', true)
  assert.equal(parts.length - eye.state.hidden.size, 11)
  assert.equal(eye.state.selected, 'P01')
  assert.equal(eye.state.hidden.has('P01'), false)
  assert.equal(eye.state.hidden.has('P02'), true)
})

test('牙列与各分类嵌套切换保留最初进入牙列前的状态（仅看返回与分类恢复两种路径）', () => {
  for (const entry of ['spread', 'arch']) {
    for (const group of ['muscle', 'eye', 'nose', 'mouth', 'ear', 'fat', 'fascia', 'parotid']) {
      for (const via of ['onlyGroup', 'allGroup']) {
        const { state, selection, modes, actions } = setup()
        selection.select('P22')
        selection.togglePart('P01')
        selection.toggleXray('others')
        state.autoRotate = true
        const before = [...state.hidden].sort()
        const other = entry === 'spread' ? 'arch' : 'spread'

        modes.teeth(entry)
        modes.onlyGroup(group)
        assert.equal(modes.canRestore(group), true)
        if (via === 'onlyGroup') modes.onlyGroup(group)
        else modes.allGroup(group)
        // 分类返回后回到进入分类前的牙列摆位，且牙列原始快照仍在。
        assert.equal(dentalMode(state.hidden, state.spread), entry)
        assert.equal(state.spread, entry === 'spread')
        assert.equal(modes.canRestore(group), false)
        assert.equal(state.xray, null)
        assert.equal(state.autoRotate, false)

        // 在恢复后的牙列模式间切换再退出，仍回到最初进入牙列前的自定义状态。
        modes.teeth(other)
        modes.teeth(other)
        assert.deepEqual([...state.hidden].sort(), before, `${entry}/${group}/${via} 退出牙列`)
        assert.equal(state.spread, false)
        assert.equal(state.selected, 'P22')
        assert.equal(state.xray, 'others')
        assert.equal(state.autoRotate, true)
        assert.deepEqual(actions.at(-1), ['restore', 1])
      }
    }
  }
})

test('牙列中添加非牙组织后退出牙列，下次恢复目标更新为混合显示', () => {
  const count = state => parts.length - state.hidden.size
  const { state, modes } = setup()
  modes.teeth('spread')
  modes.addOrgans()
  assert.equal(state.spread, false)
  const mixed = [...state.hidden].sort()
  modes.teeth('spread')
  modes.teeth('spread')
  assert.deepEqual([...state.hidden].sort(), mixed)
  assert.equal(count(state), 34)

  modes.teeth('arch')
  modes.addMuscle()
  const mixedMuscle = [...state.hidden].sort()
  modes.teeth('arch')
  modes.teeth('arch')
  assert.deepEqual([...state.hidden].sort(), mixedMuscle)
})

test('独立显示恢复同步进入前的聚焦状态，聚焦起点一次点击回全局且镜头不被覆盖', () => {
  for (const focusedBefore of [true, false]) {
    const { state, selection, modes, actions } = setup()
    selection.select('P01')
    if (focusedBefore) state.focusId = 'P01'
    else {
      selection.focus('P01')
      state.focusId = null
    }
    const cameraIndex = actions.length
    selection.isolate()
    modes.choose('P02', true)
    assert.equal(selection.restoreIsolated(), true)
    assert.equal(state.selected, 'P01')
    assert.equal(state.hidden.size, 121)
    assert.equal(state.focusId, focusedBefore ? 'P01' : null)
    assert.deepEqual(actions.at(-1), ['restore', cameraIndex])
    const beforeToggle = actions.length
    selection.toggleFocus()
    if (focusedBefore) {
      assert.equal(state.focusId, null)
      assert.deepEqual(actions.slice(beforeToggle), [['fit']])
    } else {
      assert.equal(state.focusId, 'P01')
      assert.deepEqual(actions.slice(beforeToggle), [['focus', 'P01']])
    }
  }
})

test('未选中分件时独立显示不记录快照，恢复返回 false', () => {
  const { state, selection } = setup()
  state.focusId = 'P01'
  selection.isolate()
  assert.equal(selection.restoreIsolated(), false)
  assert.equal(state.focusId, 'P01')
})
