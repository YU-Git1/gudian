import assert from 'node:assert/strict'
import test from 'node:test'
import { adjacentParts, categories, groupLabel, searchCatalog, sections } from '../src/model/catalog.ts'
import { defaultHidden, partById, parts } from '../src/model/parts.ts'
import { changeVisibility, dentalMode, hideExcept, isOnlyGroup } from '../src/model/visibility.ts'

test('目录每个分件恰好出现一次，保留骨骼及牙列的阅读顺序', () => {
  for (const { id, parts } of categories) {
    const listed = sections[id].flatMap(section => section.parts)
    assert.deepEqual(listed.map(p => p.id).sort(), parts.map(p => p.id).sort())
    assert.ok(listed.every(p => !!groupLabel(p)))
  }
  assert.deepEqual(sections.bone[0].parts.map(p => p.id), ['P01', 'P02', 'P05', 'P06', 'P03', 'P04', 'P07', 'P08'])
  assert.equal(adjacentParts(partById.get('P01')).prev.id, 'P08')
  assert.equal(adjacentParts(partById.get('T11')).next.id, 'T21')
})

test('搜索中英拉丁名称、分件编号、牙位、别名和组别，完整命中优先', () => {
  for (const input of ['下颌骨', '  mAnDibLE ', 'Mandibula', 'p22']) {
    assert.equal(searchCatalog(input)[0].parts[0].id, 'P22')
  }
  for (const input of ['21', '左上1', 'T21']) assert.equal(searchCatalog(input)[0].parts[0].id, 'T21')
  assert.equal(searchCatalog('智齿')[0].parts.length, 4)
  assert.equal(searchCatalog('咀嚼肌')[0].parts.length, 12)
  assert.deepEqual(searchCatalog('未收录的部位'), [])
})

test('整组切换不能隐藏最后一件，独立模式与拆开牙列状态可区分', () => {
  const hidden = defaultHidden()
  assert.equal(changeVisibility(hidden, parts.filter(p => !hidden.has(p.id)).map(p => p.id), true), null)
  assert.equal(changeVisibility(hideExcept(['P22']), ['P22'], true), null)
  const teeth = hideExcept(parts.filter(p => p.fdi).map(p => p.id))
  assert.equal(dentalMode(hidden, false), '')
  assert.equal(dentalMode(teeth, false), 'arch')
  assert.equal(dentalMode(teeth, true), 'spread')
  const muscles = hideExcept(parts.filter(p => p.group === 'muscle').map(p => p.id))
  assert.equal(isOnlyGroup(muscles, 'muscle'), true)
  assert.equal(isOnlyGroup(muscles, 'soft'), false)
})
