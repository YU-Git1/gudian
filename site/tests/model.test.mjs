import assert from 'node:assert/strict'
import { statSync } from 'node:fs'
import test from 'node:test'
import { categoryOf, defaultHidden, matchingLayer, partById, parts, viewLayers } from '../src/model/parts.ts'
import geometry from '../src/assets/models/geometry.json' with { type: 'json' }
import bundles from '../src/assets/models/bundles.json' with { type: 'json' }

test('每次打开仅显示 8 件脑颅、14 件面颅和 32 颗恒牙', () => {
  assert.equal(parts.length, 175)
  assert.equal(partById.size, 175)
  const hidden = defaultHidden()
  const shown = parts.filter(p => !hidden.has(p.id))
  assert.deepEqual(['cranium', 'facial', 'teeth', 'muscle', 'soft'].map(group =>
    shown.filter(p => p.group === group).length), [8, 14, 32, 0, 0])
  assert.deepEqual(['bone', 'teeth', 'muscle', 'eye', 'nose', 'mouth', 'ear', 'fat', 'fascia', 'parotid'].map(tab =>
    parts.filter(p => categoryOf(p) === tab).length), [22, 32, 70, 10, 8, 4, 6, 16, 5, 2])
  hidden.clear()
  assert.equal(defaultHidden().size, 121)
})

test('视图层编号、可见数量和分件引用与模型 v2.4 一致', () => {
  assert.deepEqual(viewLayers.map(layer => layer.parts.length),
    [175, 89, 7, 16, 63, 12, 24, 8, 127, 36, 152, 83, 161, 165, 23, 164, 158, 124])
  for (const [index, layer] of viewLayers.entries()) {
    assert.equal(layer.id, String(index + 1).padStart(2, '0'))
    const shown = new Set(layer.parts)
    assert.equal(shown.size, layer.parts.length)
    for (const id of shown) assert.ok(partById.has(id), id)
    const hidden = new Set(parts.map(p => p.id).filter(id => !shown.has(id)))
    assert.equal(matchingLayer(hidden, false), layer)
    assert.equal(matchingLayer(hidden, true), undefined)
  }
})

test('第 17 层露出鼻软骨和右鼻肌，保留左鼻翼及左面颊浅层脂肪之间的肌肉', () => {
  const shown = new Set(viewLayers.find(layer => layer.id === '17').parts)
  for (const id of ['N01', 'N02', 'N03', 'N04', 'N05', 'S02.L', 'F07.R', 'F08.R',
    'B02.L', 'B02.R', 'B04.L', 'B05.L', 'B07.L', 'B08.L', 'F11.L', 'F13.L', 'F14.L']) {
    assert.ok(shown.has(id), id)
  }
  for (const id of ['S01', 'S02.R', 'F07.L', 'F08.L', 'B06.L', 'B05.R', 'B06.R', 'B07.R']) {
    assert.ok(!shown.has(id), id)
  }
})

test('第 18 层露出颞肌、咬肌、眼球与鼻软骨，保留左右结构及原位牙列', () => {
  const shown = new Set(viewLayers.find(layer => layer.id === '18').parts)
  assert.equal(parts.filter(p => p.fdi && shown.has(p.id)).length, 32)
  for (const id of ['P01', 'P22', 'E01', 'E02', 'N01', 'N02', 'N03', 'N04', 'N05', 'L01', 'L02', 'F17']) {
    assert.ok(shown.has(id), id)
  }
  for (const side of ['.L', '.R']) {
    for (const id of ['M01', 'M03', 'F14', 'F15', 'A01', 'A02']) assert.ok(shown.has(id + side), id)
    for (const id of ['F01', 'F03', 'D03', 'D04', 'S02', 'J01']) assert.ok(!shown.has(id + side), id)
  }
  assert.ok(!shown.has('S01') && !shown.has('H01'))
})

test('量化网格与肌束的偏移、顶点数量、角膜挂接关系正确', () => {
  const bytes = file => statSync(new URL('../src/assets/models/' + file, import.meta.url)).size
  const meshes = new Map(geometry.map(mesh => [mesh.id, mesh]))
  assert.equal(meshes.size, 177)
  assert.deepEqual(geometry.filter(m => m.parent).map(m => m.parent), ['E01', 'E02'])
  let offset = 0
  for (const mesh of geometry) {
    assert.ok(partById.has(mesh.parent ?? mesh.id))
    assert.equal(mesh.posOffset, offset)
    assert.equal(mesh.idxOffset, offset + mesh.vcount * 6)
    offset = mesh.idxOffset + mesh.icount * 2
  }
  assert.equal(offset, bytes('geometry.bin'))
  offset = 0
  assert.equal(bundles.length, 70)
  for (const bundle of bundles) {
    assert.equal(partById.get(bundle.id)?.group, 'muscle')
    assert.equal(bundle.vcount, meshes.get(bundle.id).vcount)
    assert.equal(bundle.off, offset)
    offset += bundle.vcount * 8
  }
  assert.equal(offset, bytes('bundles.bin'))
})
