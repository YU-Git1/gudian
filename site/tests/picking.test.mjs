import assert from 'node:assert/strict'
import test from 'node:test'
import { BoxGeometry, Mesh, PerspectiveCamera, Vector3 } from 'three'
import { createCamera } from '../src/scene/camera.ts'
import { bindPicking, createAnchor } from '../src/scene/picking.ts'

function fixture() {
  const geo = new BoxGeometry(100, 100, 100)
  geo.computeBoundingBox()
  geo.computeBoundingSphere()
  const mesh = new Mesh(geo)
  mesh.name = 'P01'
  mesh.updateMatrixWorld()
  const entry = { geo, mesh, part: { id: mesh.name }, ...geo.boundingSphere }
  const camera = new PerspectiveCamera(30, 1, 5, 4000)
  camera.position.set(0, 0, 500)
  camera.updateMatrixWorld()
  const canvas = Object.assign(new EventTarget(), {
    getRootNode: () => canvas, style: {}, classList: { add() {}, remove() {} },
    setPointerCapture() {}, releasePointerCapture() {}, clientWidth: 600, clientHeight: 600,
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 600, height: 600 }),
  })
  function pointer(type, timeStamp, x = 300, y = 300, pointerId = 1) {
    const event = Object.assign(new Event(type), {
      pointerType: 'touch', pointerId, clientX: x, clientY: y, pageX: x, pageY: y,
    })
    Object.defineProperty(event, 'timeStamp', { value: timeStamp })
    canvas.dispatchEvent(event)
  }
  return { camera, canvas, entry, pointer }
}

test('点按选中与双击聚焦，忽略长按、拖动、取消及多指缩放', t => {
  const { canvas, camera, entry, pointer } = fixture()
  const calls = []
  const old = globalThis.cancelAnimationFrame
  globalThis.cancelAnimationFrame = () => {}
  t.after(() => { globalThis.cancelAnimationFrame = old })
  const dispose = bindPicking(canvas, camera, {
    select: (...args) => calls.push(args), background: () => calls.push('背景'), hover() {}, interrupt() {},
  }, () => [entry.mesh])
  pointer('pointerdown', 0)
  pointer('pointerup', 41)
  pointer('pointerdown', 100)
  pointer('pointerup', 142)
  pointer('pointerdown', 201)
  pointer('pointerup', 912)
  pointer('pointerdown', 1020)
  pointer('pointermove', 1030, 350)
  pointer('pointerup', 1050)
  pointer('pointerdown', 1100)
  pointer('pointercancel', 1120)
  pointer('pointerdown', 1210)
  pointer('pointerdown', 1230, 350, 300, 2)
  pointer('pointerup', 1250, 350, 300, 2)
  pointer('pointerup', 1270)
  pointer('pointerdown', 1430, 0, 0)
  pointer('pointerup', 1470, 0, 0)
  dispose()
  pointer('pointerdown', 1500)
  pointer('pointerup', 1510)
  assert.deepEqual(calls, [['P01', false], ['P01', true], '背景'])
})

test('聚焦抵达时重新计算锚点，普通旋转期间保持表面附着', () => {
  const { camera, entry } = fixture()
  const anchor = createAnchor(camera)
  const before = anchor(entry, [entry], [entry.mesh])
  assert.deepEqual(before.toArray(), [0, 0, 50])
  camera.position.x = 100
  camera.lookAt(new Vector3())
  camera.updateMatrixWorld()
  assert.deepEqual(anchor(entry, [entry], [entry.mesh]).toArray(), before.toArray())
  const after = anchor(entry, [entry], [entry.mesh], true)
  assert.ok(Math.abs(after.x - 10) < 1e-6)
  assert.equal(after.z, 50)
})

test('停止自动旋转或拖动后立即复位，镜头不再受之前的旋转和平移影响', () => {
  const { canvas, entry, pointer } = fixture()
  const state = { mobile: false, autoRotate: false }
  const viewport = { region: () => ({ w: 600, h: 600, x0: 20, y0: 40, x1: 580, y1: 560 }) }
  let invalidations = 0
  const rig = createCamera(canvas, state, { entries: [entry] }, viewport, () => { invalidations++ })
  rig.preset('third', 0)
  assert.ok(invalidations > 0, '无时长取景立即唤醒渲染')
  const start = rig.snapshot()
  state.autoRotate = true
  for (let i = 0; i < 10; i++) assert.equal(rig.update(performance.now()).active, true)
  assert.ok(rig.camera.position.distanceTo(start.position) > 1)
  state.autoRotate = false
  assert.equal(rig.update(performance.now()).active, false)
  const stopped = rig.snapshot()
  for (let i = 0; i < 10; i++) assert.equal(rig.update(performance.now()).active, false)
  assert.ok(rig.camera.position.distanceTo(stopped.position) < 1e-6)
  pointer('pointerdown', 0)
  pointer('pointermove', 50, 340, 370)
  pointer('pointerup', 62, 340, 370)
  let frame = rig.update(performance.now())
  assert.equal(frame.active, true)
  let steps = 0
  while (frame.active && steps < 2000) frame = rig.update(performance.now() + ++steps)
  assert.ok(steps > 1 && steps < 2000, '松手后的阻尼惯性逐步停止')
  const settled = rig.snapshot()
  assert.equal(rig.update(performance.now() + 3000).active, false)
  assert.ok(rig.camera.position.distanceTo(settled.position) < 1e-3, '停止阈值以下的残余位移不可见')
  const beforeMove = invalidations
  rig.preset('third', 150)
  assert.ok(invalidations > beforeMove, '带时长过渡唤醒渲染')
  const arrived = rig.update(performance.now() + 300)
  assert.equal(arrived.arrived, true)
  assert.equal(arrived.active, true, '抵达帧后允许再确认一次惯性已停止')
  for (let i = 0; i < 20; i++) frame = rig.update(performance.now() + 400 + i)
  assert.equal(frame.active, false)
  assert.ok(rig.camera.position.distanceTo(start.position) < 1e-6)
  assert.ok(rig.controls.target.distanceTo(start.target) < 1e-6)
  const beforeOffset = invalidations
  rig.offset()
  assert.ok(invalidations > beforeOffset, '面板偏移变化唤醒渲染')
  rig.dispose()
})

function boxEntry(size, position, name, radius) {
  const geo = new BoxGeometry(size, size, size)
  geo.computeBoundingBox()
  geo.computeBoundingSphere()
  const mesh = new Mesh(geo)
  mesh.name = name
  mesh.position.set(...position)
  mesh.updateMatrixWorld()
  return {
    geo, mesh, part: { id: name }, center: geo.boundingSphere.center.clone(),
    radius: radius ?? geo.boundingSphere.radius,
  }
}

function settle(anchor, target, visible) {
  const meshes = visible.map(item => item.mesh)
  for (let i = 0; i < 40; i++) {
    const point = anchor(target, visible, meshes, false, true)
    if (!anchor.pending()) return point
  }
  assert.fail('标注校准未收尾')
}

test('标注严格按最近表面及同距网格顺序判定遮挡', () => {
  const { camera } = fixture()
  const target = boxEntry(20, [0, 0, 0], 'P07')
  const front = boxEntry(20, [0, 0, 0.00005], 'front')
  const same = boxEntry(20, [0, 0, 0], 'same')
  assert.equal(settle(createAnchor(camera), target, [target, front]), null)
  assert.equal(settle(createAnchor(camera), target, [same, target]), null)
  assert.deepEqual(settle(createAnchor(camera), target, [target, same]).toArray(), [0, 0, 10])
})

test('停稳后立即响应遮挡物和投影变化，连续切换不受交互节流影响', () => {
  const { camera } = fixture()
  const target = boxEntry(20, [0, 0, 0], 'P07')
  const front = boxEntry(100, [0, 0, 200], 'front')
  const anchor = createAnchor(camera)
  assert.ok(settle(anchor, target, [target]))
  assert.equal(settle(anchor, target, [target, front]), null)
  front.mesh.position.x = 200
  front.mesh.updateMatrixWorld()
  assert.ok(settle(anchor, target, [target, front]))
  camera.setViewOffset(1000, 1000, 0, 0, 150, 150)
  assert.equal(settle(anchor, target, [target, front]), null)
  camera.clearViewOffset()
  assert.ok(settle(anchor, target, [target, front]))
})

test('精确搜索途中换视角，新机位从中心候选重新定位', () => {
  const { camera } = fixture()
  const target = boxEntry(20, [0, 0, 0], 'P07')
  const front = boxEntry(100, [0, 0, 200], 'front')
  const anchor = createAnchor(camera)
  anchor(target, [target, front], [target.mesh, front.mesh], false, true)
  assert.equal(anchor.pending(), true)
  camera.position.set(500, 0, 0)
  camera.lookAt(0, 0, 0)
  camera.updateMatrixWorld()
  assert.deepEqual(settle(anchor, target, [target, front]).toArray(), [10, 0, 0])
})

test('受遮挡时快路径用包围球先排除，精确校准分帧完成且不会永久隐藏', t => {
  const camera = new PerspectiveCamera(30, 1, 5, 4000)
  camera.position.set(0, 0, 500)
  camera.updateMatrixWorld()
  const proto = Mesh.prototype.raycast
  let calls = 0
  let ownCalls = 0
  let blockerCalls = 0
  let ownerMesh = null
  let blockerMesh = null
  Mesh.prototype.raycast = function (...args) {
    calls++
    if (this === ownerMesh) ownCalls++
    if (this === blockerMesh) blockerCalls++
    return proto.apply(this, args)
  }
  t.after(() => { Mesh.prototype.raycast = proto })

  const target = boxEntry(20, [0, 0, 0], 'P07')
  const blocker = boxEntry(100, [0, 0, 200], 'front')
  ownerMesh = target.mesh
  blockerMesh = blocker.mesh
  const anchor = createAnchor(camera)
  assert.equal(anchor(target, [target, blocker], [target.mesh, blocker.mesh], false, false), null)
  assert.equal(anchor.pending(), true, '快路径单帧候选受限')
  assert.equal(calls, 0, '包围球明显遮挡时不做射线求交')
  let guard = 0
  while (anchor.pending() && guard++ < 1000) {
    assert.equal(anchor(target, [target, blocker], [target.mesh, blocker.mesh], false, false), null)
  }
  assert.equal(anchor.pending(), false)
  assert.equal(calls, 0)

  // 停稳后的精确校准忽略低成本排除，按 16 个候选分帧求交；每帧最多 2 次候选射线。
  assert.equal(anchor(target, [target, blocker], [target.mesh, blocker.mesh], false, true), null)
  assert.equal(anchor.pending(), true)
  assert.ok(calls <= 6, '首帧精确校准受候选与耗时预算限制')
  guard = 0
  while (anchor.pending() && guard++ < 1000) {
    assert.equal(anchor(target, [target, blocker], [target.mesh, blocker.mesh], false, true), null)
  }
  assert.equal(anchor.pending(), false)
  assert.ok(ownCalls >= 15 && ownCalls <= 16, '16 个候选各最多对目标分件求交一次')
  assert.ok(blockerCalls > 0, '命中目标后只复核附近的遮挡网格')

  // 包围球误判（真实网格不在视线内）时，交互中可暂时低成本排除，停稳后仍能准确找到可见表面。
  const visibleTarget = boxEntry(20, [0, 0, 0], 'P01')
  const offAxis = boxEntry(2, [60, 60, 200], 'balloon', 500)
  ownerMesh = visibleTarget.mesh
  blockerMesh = null
  const finder = createAnchor(camera)
  calls = 0
  assert.equal(finder(visibleTarget, [visibleTarget, offAxis], [visibleTarget.mesh, offAxis.mesh], false, false), null)
  assert.equal(finder.pending(), true)
  guard = 0
  while (finder.pending() && guard++ < 1000) {
    assert.equal(finder(visibleTarget, [visibleTarget, offAxis], [visibleTarget.mesh, offAxis.mesh], false, false), null)
  }
  assert.equal(finder.pending(), false)
  assert.equal(calls, 0)
  const exact = finder(visibleTarget, [visibleTarget, offAxis], [visibleTarget.mesh, offAxis.mesh], false, true)
  assert.ok(exact, '停稳后精确校准恢复可见锚点')
  assert.deepEqual(exact.toArray(), [0, 0, 10])
  assert.equal(finder.pending(), false)
  const cachedCalls = calls
  const cached = finder(visibleTarget, [visibleTarget, offAxis], [visibleTarget.mesh, offAxis.mesh], false, true)
  assert.deepEqual(cached.toArray(), [0, 0, 10])
  assert.equal(calls, cachedCalls, '已校准的同一机位锚点直接复用')
})
