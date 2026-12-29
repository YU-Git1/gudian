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

test('十个分类按顺序列出全部分件，合计 175 件且不重不漏', () => {
  const expected = [
    ['bone', '骨骼', 22], ['teeth', '牙齿', 32], ['muscle', '肌肉', 70], ['eye', '眼部', 10],
    ['nose', '鼻部', 8], ['mouth', '口部', 4], ['ear', '外耳', 6], ['fat', '脂肪', 16],
    ['fascia', '筋膜与腱膜', 5], ['parotid', '腮腺', 2],
  ]
  assert.deepEqual(categories.map(category => [category.id, category.name, category.parts.length]), expected)
  const listedIds = categories.flatMap(category => category.parts.map(part => part.id))
  assert.equal(listedIds.length, 175)
  assert.equal(new Set(listedIds).size, 175)
  assert.deepEqual([...listedIds].sort(), parts.map(part => part.id).sort())
})

test('软组织按部位与层次拆分为眼部、鼻部、口部、外耳、脂肪、筋膜与腱膜、腮腺', () => {
  assert.deepEqual(sections.eye.map(section => [section.name, section.parts.length]),
    [['眼球', 2], ['睑板', 4], ['眼睑', 4]])
  assert.deepEqual(sections.eye[0].parts.map(p => p.id), ['E01', 'E02'])
  assert.deepEqual(sections.nose.map(section => [section.name, section.parts.length]),
    [['鼻软骨', 5], ['外鼻软组织', 3]])
  assert.deepEqual(sections.nose[0].parts.map(p => p.id), ['N02', 'N01', 'N03', 'N05', 'N04'])
  assert.deepEqual(sections.mouth.map(section => [section.name, section.parts.length]),
    [['口唇', 2], ['牙龈', 2]])
  assert.deepEqual(sections.mouth[0].parts.map(p => p.id), ['L01', 'L02'])
  assert.deepEqual(sections.ear.map(section => [section.name, section.parts.length]), [['外耳', 6]])
  assert.deepEqual(sections.ear[0].parts.map(p => p.id),
    ['A01.L', 'A01.R', 'A02.L', 'A02.R', 'A03.L', 'A03.R'])
  assert.deepEqual(sections.fat.map(section => [section.name, section.parts.length]),
    [['深层脂肪', 6], ['浅层脂肪', 10]])
  assert.deepEqual(sections.fascia.map(section => [section.name, section.parts.length]),
    [['筋膜', 4], ['帽状腱膜', 1]])
  assert.deepEqual(sections.parotid.map(section => [section.name, section.parts.length]), [['腮腺', 2]])
  // 详情翻页按新分类成组：口唇之后是牙龈，浅层脂肪末件回到深层脂肪首件，帽状腱膜之前是右侧腮腺咬肌筋膜。
  assert.equal(adjacentParts(partById.get('L02')).next.id, 'G01')
  assert.equal(adjacentParts(partById.get('B08.R')).next.id, 'B01.L')
  assert.equal(adjacentParts(partById.get('H01')).prev.id, 'H03.R')
  assert.equal(adjacentParts(partById.get('E01')).prev.id, 'D04.R')
})

test('搜索中英拉丁名称、分件编号、牙位、别名和组别，完整命中优先', () => {
  for (const input of ['下颌骨', '  mAnDibLE ', 'Mandibula', 'p22']) {
    assert.equal(searchCatalog(input)[0].parts[0].id, 'P22')
  }
  for (const input of ['21', '左上1', 'T21']) assert.equal(searchCatalog(input)[0].parts[0].id, 'T21')
  assert.equal(searchCatalog('智齿')[0].parts.length, 4)
  assert.equal(searchCatalog('咀嚼肌')[0].parts.length, 12)
  assert.deepEqual(searchCatalog('牙龈')[0].name, '口部')
  assert.deepEqual(searchCatalog('帽状腱膜')[0].name, '筋膜与腱膜')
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
  assert.equal(isOnlyGroup(muscles, 'fat'), false)
})
