import assert from 'node:assert/strict'
import test from 'node:test'
import { createQuality } from '../src/scene/quality.ts'

const delay = ms => new Promise(resolve => setTimeout(resolve, ms))

function setup(extra = {}) {
  let pixelRatio = 1
  const ratios = []
  const renderer = {
    getPixelRatio: () => pixelRatio,
    setPixelRatio(value) { pixelRatio = value; ratios.push(value) },
  }
  let settles = 0
  const callbacks = { requestSettle: () => { settles++ }, ...extra }
  const quality = createQuality(renderer, callbacks)
  quality.setBase(1)
  return { quality, ratios, callbacks, settles: () => settles }
}

function slowInteraction(quality, start = 1000, frames = 10) {
  let now = start
  for (let index = 0; index < frames; index++) {
    now += index === 0 ? 0 : 25
    quality.begin(now, true)
    quality.end(now, true)
  }
  return now
}

test('scale=1 时交互帧结束且没有后续绘制帧，闲置计时器会自行退出 interacting', async () => {
  const { quality } = setup()
  const now = performance.now()
  quality.begin(now, true)
  quality.end(now, true)
  assert.equal(quality.current().interacting, true)
  await delay(240)
  assert.equal(quality.current().interacting, false)
  assert.equal(quality.current().scale, 1)
  quality.dispose()
})

test('无需绘制的停稳帧、长帧排队和显式收尾不会误恢复或遗漏恢复', async () => {
  let pending = false
  const { quality, settles } = setup({ hasPendingFrame: () => pending })
  slowInteraction(quality)
  assert.equal(quality.current().scale, 0.82)
  assert.equal(quality.current().interacting, true)
  assert.ok(quality.current().changes >= 1)

  // 相机帧仍在排队（模拟长帧），不能因为 160ms 后没有新 rAF 就恢复高清。
  pending = true
  await delay(240)
  assert.equal(quality.current().interacting, true)
  assert.equal(quality.current().scale, 0.82)
  assert.equal(settles(), 0)

  // 下一帧到达后仍在连续交互，继续维持降档；随后停稳由 idle() 立即收尾。
  pending = false
  const next = slowInteraction(quality, 5000, 1)
  assert.equal(quality.current().interacting, true)
  assert.equal(quality.current().scale, 0.82)
  quality.idle()
  assert.equal(quality.current().interacting, false)
  await delay(260)
  assert.equal(quality.current().scale, 1)
  assert.ok(settles() >= 1)
  assert.equal(quality.current().interacting, false)
  void next
  quality.dispose()
})

test('停手后恢复高清不改写已学习档位；切换场景保留并恢复各自档位', async () => {
  const { quality, ratios } = setup()
  quality.setContext('A')
  slowInteraction(quality)
  assert.equal(quality.current().scale, 0.82)
  quality.idle()
  await delay(260)
  assert.equal(quality.current().scale, 1)
  assert.ok(ratios.includes(0.82))

  // 新一次交互首帧不降档，第二帧直接切回上次验证过的 0.82（end 不再覆盖 preferred）。
  const base = performance.now()
  quality.begin(base, true)
  quality.end(base, true)
  assert.equal(quality.current().scale, 1)
  quality.begin(base + 10, true)
  quality.end(base + 10, true)
  assert.equal(quality.current().scale, 0.82)
  quality.idle()
  await delay(260)
  assert.equal(quality.current().scale, 1)

  // 切到未学习场景走高清，切回 A 仍记得 0.82。
  quality.setContext('B')
  const b = performance.now()
  quality.begin(b, true)
  quality.end(b, true)
  quality.begin(b + 10, true)
  quality.end(b + 10, true)
  assert.equal(quality.current().scale, 1)
  quality.idle()
  quality.setContext('A')
  const again = performance.now()
  quality.begin(again, true)
  quality.end(again, true)
  quality.begin(again + 10, true)
  quality.end(again + 10, true)
  assert.equal(quality.current().scale, 0.82)
  quality.idle()
  quality.dispose()
})

test('avgFrameMs 使用实测帧间隔', () => {
  const { quality } = setup()
  let now = 1000
  quality.begin(now, true)
  for (const dt of [10, 20, 30]) {
    now += dt
    quality.begin(now, true)
  }
  assert.equal(quality.current().avgFrameMs, 20)
  assert.notEqual(quality.current().avgFrameMs, 16.7)
  quality.dispose()
})

test('销毁、WebGL 丢失与恢复都会清理待执行的恢复计时器', async () => {
  const first = setup()
  slowInteraction(first.quality)
  first.quality.idle()
  first.quality.dispose()
  await delay(180)
  assert.equal(first.quality.current().scale, 0.82)
  assert.equal(first.settles(), 0)

  const second = setup()
  slowInteraction(second.quality)
  second.quality.end(1000, true)
  second.quality.onContextLost()
  assert.equal(second.quality.current().interacting, false)
  await delay(240)
  assert.equal(second.quality.current().scale, 0.82)
  assert.equal(second.settles(), 0)
  second.quality.onContextRestored()
  assert.equal(second.quality.current().pixelRatio, 0.82)
  second.quality.dispose()
})
