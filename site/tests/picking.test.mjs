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
  const dispose = bindPicking(canvas, camera, [entry], {
    select: (...args) => calls.push(args), background: () => calls.push('背景'), hover() {}, interrupt() {},
  })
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
  const before = anchor(entry, [entry])
  assert.deepEqual(before.toArray(), [0, 0, 50])
  camera.position.x = 100
  camera.lookAt(new Vector3())
  camera.updateMatrixWorld()
  assert.deepEqual(anchor(entry, [entry]).toArray(), before.toArray())
  const after = anchor(entry, [entry], true)
  assert.ok(Math.abs(after.x - 10) < 1e-6)
  assert.equal(after.z, 50)
})

test('停止自动旋转或拖动后立即复位，镜头不再受之前的旋转和平移影响', () => {
  const { canvas, entry, pointer } = fixture()
  const state = { mobile: false, autoRotate: false }
  const viewport = { region: () => ({ w: 600, h: 600, x0: 20, y0: 40, x1: 580, y1: 560 }) }
  const rig = createCamera(canvas, state, { entries: [entry] }, viewport)
  rig.preset('third', 0)
  const start = rig.snapshot()
  state.autoRotate = true
  for (let i = 0; i < 10; i++) rig.update(performance.now())
  assert.ok(rig.camera.position.distanceTo(start.position) > 1)
  state.autoRotate = false
  rig.update(performance.now())
  const stopped = rig.snapshot()
  for (let i = 0; i < 10; i++) rig.update(performance.now())
  assert.ok(rig.camera.position.distanceTo(stopped.position) < 1e-6)
  pointer('pointerdown', 0)
  pointer('pointermove', 50, 340, 370)
  pointer('pointerup', 62, 340, 370)
  rig.preset('third', 150)
  assert.equal(rig.update(performance.now() + 300), true)
  for (let i = 0; i < 20; i++) rig.update(performance.now() + 400 + i)
  assert.ok(rig.camera.position.distanceTo(start.position) < 1e-6)
  assert.ok(rig.controls.target.distanceTo(start.target) < 1e-6)
  rig.dispose()
})
