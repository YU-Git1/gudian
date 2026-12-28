import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import { Mesh, Object3D, Vector3 } from 'three'
import { decodeGeometry, meshes } from '../src/model/geometry.ts'
import { parts } from '../src/model/parts.ts'
import { createJaw, arrangeTeeth } from '../src/scene/jaw.ts'

function setup() {
  const entries = parts.map(part => ({ part, mesh: new Object3D(), center: new Vector3() }))
  const state = { selected: 'P22', hidden: new Set(), jawAngle: 0, jawPlaying: false, spread: false }
  const jaw = createJaw(entries, state)
  return { entries, state, jaw }
}

test('下颌骨、下牙龈和下排 16 颗恒牙作为刚体同步运动，取消后平滑闭合', () => {
  const { entries, state, jaw } = setup()
  jaw.setAngle(30)
  const moved = entries.filter(e => e.mesh.rotation.x !== 0)
  assert.equal(moved.length, 18)
  assert.ok(moved.every(e => ['P22', 'G02'].includes(e.part.id) || e.part.fdi >= 31))
  for (const entry of moved) assert.ok(entry.mesh.position.equals(moved[0].mesh.position))
  jaw.visibilityChanged(false, 1000)
  jaw.update(1170)
  assert.equal(state.jawAngle, 3.75)
  jaw.update(1340)
  assert.equal(state.jawAngle, 0)
  assert.ok(entries.every(e => e.mesh.position.length() === 0))
})

test('播放从当前角度起步，牙列拆开后保持各自的展示位置', () => {
  const { entries, state, jaw } = setup()
  jaw.setAngle(13)
  jaw.toggle(1000)
  jaw.update(1000)
  assert.ok(Math.abs(state.jawAngle - 13) < 1e-6)
  state.spread = true
  for (const portrait of [false, true]) {
    arrangeTeeth(entries, true, portrait)
    jaw.update(2400)
    const teeth = entries.filter(entry => entry.part.fdi)
    assert.equal(new Set(teeth.map(e => e.mesh.position.y)).size, portrait ? 4 : 2)
    assert.ok(teeth.every(e => e.mesh.rotation.x === 0 && e.mesh.position.z === 65))
    assert.equal(new Set(teeth.map(e => e.mesh.position.toArray().join())).size, 32)
  }
})

const binary = name => new Uint8Array(readFileSync(new URL('../src/assets/models/' + name, import.meta.url))).buffer
const vertices = binary('geometry.bin'), fibers = binary('bundles.bin')

function model(ids) {
  const entries = parts.filter(p => ids.includes(p.id)).map(part => {
    const geo = decodeGeometry(meshes.find(item => item.id === part.id), vertices, fibers)
    const mesh = new Mesh(geo)
    return {
      part, geo, mesh, center: geo.boundingSphere.center.clone(), radius: geo.boundingSphere.radius,
      rest: geo.attributes.position.clone(), normals: geo.attributes.normal.clone(),
      get hidden() { return !mesh.visible },
    }
  })
  assert.equal(entries.length, ids.length)
  const state = { selected: 'P22', hidden: new Set(), jawAngle: 0, jawPlaying: false, spread: false }
  const jaw = createJaw(entries, state)
  return { entries, state, jaw, get: id => entries.find(entry => entry.part.id === id) }
}

function point(attribute, i) {
  return new Vector3().fromBufferAttribute(attribute, i)
}

function checkRest(entries) {
  for (const { part, geo, rest, normals } of entries) {
    assert.deepEqual(geo.attributes.position.array, rest.array, part.id)
    assert.deepEqual(geo.attributes.normal.array, normals.array, part.id)
  }
}

test('真实咀嚼肌双侧固定端留在颅骨，远端跟随下颌，闭口肌拉长而翼外肌缩短', () => {
  const ids = parts.filter(p => p.mg === 'chew').map(p => p.id)
  assert.equal(ids.length, 12)
  const { jaw, entries, get } = model(['P22', ...ids])
  const bone = get('P22').mesh
  for (const angle of [5, 15, 30, 12]) {
    jaw.setAngle(angle)
    bone.updateMatrixWorld()
    for (const id of ids) {
      const { geo, rest } = get(id)
      const { position, aBundle } = geo.attributes
      // 肌束纵向坐标的两端来自真实数据，颞肌由冠突向上展开。
      let lo = 0, hi = 0
      for (let i = 1; i < position.count; i++) {
        if (aBundle.getZ(i) < aBundle.getZ(lo)) lo = i
        if (aBundle.getZ(i) > aBundle.getZ(hi)) hi = i
      }
      const [fixed, moving] = id.startsWith('M01') ? [hi, lo] : [lo, hi]
      const origin = point(rest, fixed), insertion = point(rest, moving)
      assert.ok(point(position, fixed).distanceTo(origin) < 0.001, id + ' 固定端偏移')
      const moved = point(position, moving)
      assert.ok(moved.distanceTo(insertion.clone().applyMatrix4(bone.matrixWorld)) < 0.001, id + ' 止点脱离')
      assert.ok(moved.distanceTo(insertion) > 0.1)
      if (angle === 30) {
        const delta = moved.distanceTo(origin) - insertion.distanceTo(origin)
        assert.ok(/^M0[56]/.test(id) ? delta < 0 : delta > 0, id + ' 长度变化 ' + delta)
      }
    }
  }
  jaw.setAngle(0)
  checkRest(entries)
})

test('连续变形复用原缓冲区，法线和拾取边界与 Three.js 逐帧一致', () => {
  const { entries, jaw } = model(['M01.L', 'M03.R', 'F17', 'L01', 'L02', 'B03.L'])
  const initial = entries.map(({ geo }) => ({
    normals: geo.attributes.normal.array, box: geo.boundingBox, sphere: geo.boundingSphere,
    reference: geo.clone(),
  }))
  for (const angle of [0.25, 18, 30, 11.75, 0]) {
    jaw.setAngle(angle)
    for (const [i, { geo, part, center, radius }] of entries.entries()) {
      const { normals, box, sphere, reference } = initial[i]
      reference.attributes.position.array.set(geo.attributes.position.array)
      reference.computeVertexNormals()
      reference.computeBoundingBox()
      reference.computeBoundingSphere()
      assert.equal(geo.attributes.normal.array, normals)
      assert.equal(geo.boundingBox, box)
      assert.equal(geo.boundingSphere, sphere)
      assert.deepEqual(normals, reference.attributes.normal.array, part.id)
      assert.deepEqual(box, reference.boundingBox)
      assert.deepEqual(sphere, reference.boundingSphere)
      assert.deepEqual(center, sphere.center)
      assert.equal(radius, sphere.radius)
    }
  }
  checkRest(entries)
})

test('实际口周闭合成环，张口时上下唇与肌肉分离，额头和眼周保持静止', () => {
  const { entries, jaw, get } = model(['F17', 'F18.L', 'F19.R', 'F20.L', 'F01.L', 'F03.R', 'L01', 'L02', 'G01'])
  jaw.setAngle(30)
  for (const id of ['F17', 'F18.L', 'F19.R', 'F20.L', 'L01', 'L02']) {
    const { geo, rest } = get(id)
    assert.notDeepEqual(geo.attributes.position.array, rest.array, id)
  }
  const { rest, geo } = get('F17')
  const delta = Array.from({ length: rest.count }, (_, i) => geo.attributes.position.getY(i) - rest.getY(i))
  assert.ok(Math.max(...delta) > -0.1 && Math.min(...delta) < -30)
  assert.ok(get('L01').geo.boundingBox.min.y - get('L02').geo.boundingBox.max.y > 0)
  checkRest(['F01.L', 'F03.R', 'G01'].map(get))
  jaw.setAngle(0)
  checkRest(entries)
})

test('中途显隐、暂停、牙列拆开和取消选择时肌肉保持同步且不积累误差', () => {
  const { entries, jaw, state, get } = model(['M03.L', 'M06.R', 'F17', 'L02'])
  const { mesh, geo, rest } = get('M03.L')
  mesh.visible = false
  jaw.setAngle(30)
  assert.deepEqual(geo.attributes.position.array, rest.array)
  mesh.visible = true
  jaw.sync()
  const open = geo.attributes.position.array.slice()
  assert.notDeepEqual(open, rest.array)
  const revision = geo.attributes.position.version
  jaw.update(0)
  jaw.sync()
  assert.equal(geo.attributes.position.version, revision)
  state.spread = true
  jaw.sync()
  checkRest(entries)
  state.spread = false
  jaw.sync()
  assert.deepEqual(geo.attributes.position.array, open)
  jaw.toggle(1000)
  jaw.update(2150)
  assert.ok(Math.abs(state.jawAngle - 15) < 0.001)
  jaw.toggle(2150)
  const paused = geo.attributes.position.array.slice()
  jaw.update(3000)
  assert.deepEqual(geo.attributes.position.array, paused)
  jaw.visibilityChanged(false, 3100)
  jaw.update(3270)
  assert.ok(state.jawAngle > 0 && state.jawAngle < 15)
  jaw.update(3440)
  checkRest(entries)
})
