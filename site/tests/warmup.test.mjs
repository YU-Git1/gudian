import assert from 'node:assert/strict'
import test from 'node:test'
import { BufferGeometry, MeshBasicMaterial, PerspectiveCamera, Scene } from 'three'
import { createWarmup } from '../src/scene/warmup.ts'

function setup(t, compile, pause = () => false) {
  const material = new MeshBasicMaterial()
  const model = { entries: [{
    geo: new BufferGeometry(), mat: material, proMat: material, boneMat: material, subMats: [],
  }] }
  const renderer = { shadowMap: { enabled: false }, compile }
  const lights = { keyLight: { castShadow: false }, rimLight: { castShadow: false } }
  const contact = { count: 0, warm() { this.count++ } }
  const warmup = createWarmup(renderer, new Scene(), new PerspectiveCamera(), model, lights, contact, pause)
  const previous = globalThis.requestAnimationFrame
  globalThis.requestAnimationFrame = callback => setTimeout(callback, 0)
  t.after(() => {
    warmup.stop()
    if (previous) globalThis.requestAnimationFrame = previous
    else delete globalThis.requestAnimationFrame
  })
  return { warmup, renderer, lights, contact }
}

test('预热总数与三种模式及一次接触阴影的实际批次相符', async t => {
  const { warmup, contact } = setup(t, () => {})
  await warmup.start()
  assert.equal(warmup.status.done, true)
  assert.equal(warmup.status.failed, false)
  assert.equal(warmup.status.batches, 4)
  assert.equal(warmup.status.totalBatches, warmup.status.batches)
  assert.equal(contact.count, 1)
})

test('预热编译异常时恢复灯光、记录失败并正常结束等待', async t => {
  const error = new Error('编译失败')
  const warn = t.mock.method(console, 'warn', () => {})
  const { warmup, renderer, lights, contact } = setup(t, () => { throw error })
  await warmup.start()
  await warmup.done
  assert.equal(warn.mock.calls[0].arguments[1], error)
  assert.equal(warmup.status.failed, true)
  assert.equal(warmup.status.batches, 0)
  assert.equal(contact.count, 0)
  assert.equal(renderer.shadowMap.enabled, false)
  assert.equal(lights.keyLight.castShadow, false)
  assert.equal(lights.rimLight.castShadow, false)
})

test('交互中停止预热可结束等待且不再触发编译或深度绘制', async t => {
  const paused = Promise.withResolvers()
  const { warmup, contact } = setup(t, () => assert.fail('预热已停止'), () => {
    paused.resolve()
    return true
  })
  void warmup.start()
  await paused.promise
  warmup.stop()
  await warmup.done
  assert.equal(warmup.status.stopped, true)
  assert.equal(warmup.status.failed, false)
  assert.equal(warmup.status.batches, 0)
  assert.equal(contact.count, 0)
})
