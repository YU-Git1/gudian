import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import { Mesh, PerspectiveCamera, Vector3 } from 'three'
import { meshes, decodeGeometry } from '../src/model/geometry.ts'
import { defaultHidden } from '../src/model/parts.ts'
import { fitDistance, focusBounds, offsetCamera, sceneBounds } from '../src/scene/framing.ts'
import { matchView, views } from '../src/scene/views.ts'
import { createViewport } from '../src/scene/viewport.ts'

test('七个预设方向可回读，任意拖动方向归为自由视角', () => {
  for (const [name, direction] of Object.entries(views)) {
    assert.equal(matchView(new Vector3(...direction).normalize()), name)
  }
  assert.equal(matchView(new Vector3(1, 2, 3).normalize()), null)
})

test('手机抽屉滑入首帧即为目录让位，关闭后不再占用投影区域', t => {
  const panel = (w, h, y) => ({
    offsetWidth: w, offsetHeight: h, hidden: false, inert: false,
    getAttribute: () => 'false',
    style: { display: 'block', visibility: 'hidden', top: y + 'px', left: '12px', right: 'auto', bottom: 'auto' },
  })
  const { document, getComputedStyle } = globalThis
  t.after(() => Object.assign(globalThis, { document, getComputedStyle }))
  globalThis.getComputedStyle = el => el.style
  for (const [w, h, top, dx, dy] of [
    [390, 844, 0, 0, 41.08], [320, 568, 0, 0, 21.76],
    [844, 390, 6, -178, -8], [768, 1024, 12, -178, -11],
  ]) {
    const sidebar = panel(Math.min(344, w - 24), h - 24, 12)
    const bar = top ? panel(w - 24, 40, top) : { hidden: true }
    globalThis.document = { getElementById: id => id === 'sidebar' ? sidebar : { hidden: true } }
    const viewport = createViewport({ clientWidth: w, clientHeight: h, querySelector: () => bar },
      { mobile: true, sidebarOpen: true })
    const camera = new PerspectiveCamera(30, w / h, 5, 4000)
    offsetCamera(camera, viewport)
    assert.equal(camera.view.offsetX, dx)
    assert.ok(Math.abs(camera.view.offsetY - dy) < 1e-6)
    sidebar.inert = true
    assert.equal(viewport.region().x0, 8)
    assert.equal(viewport.layout().sidebar, null)
  }
})

test('桌面目录计入取景安全区：展开时模型居中到目录右侧剩余区域，收起时回到全宽', t => {
  const panel = (w, h, y) => ({
    offsetWidth: w, offsetHeight: h, hidden: false, inert: false,
    getAttribute: () => 'false',
    style: { display: 'block', visibility: 'hidden', top: y + 'px', left: '12px', right: 'auto', bottom: 'auto' },
  })
  const { document, getComputedStyle } = globalThis
  t.after(() => Object.assign(globalThis, { document, getComputedStyle }))
  globalThis.getComputedStyle = el => el.style
  for (const [w, h, sideOpen, dx, x0, sideWidth] of [
    [1366, 850, true, -178, 364, 344], [1366, 850, false, 0, 8, 344],
    [1024, 768, true, -178, 364, 344], [1024, 768, false, 0, 8, 344],
    [1180, 820, true, -150, 308, 288], [1180, 820, false, 0, 8, 288],
  ]) {
    const sidebar = panel(sideWidth, h - 24, 12)
    sidebar.inert = !sideOpen
    sidebar.getAttribute = () => sideOpen ? 'false' : 'true'
    const bar = panel(w - 24, 40, 12)
    globalThis.document = { getElementById: id => id === 'sidebar' ? sidebar : id === 'lightPanel' || id === 'inspector' || id === 'jawDock' || id === 'hint' ? { hidden: true } : bar }
    const viewport = createViewport({ clientWidth: w, clientHeight: h, querySelector: () => bar, style: { setProperty() {} } },
      { mobile: false, sidebarOpen: false, sideCollapsed: !sideOpen, hintGone: true })
    const camera = new PerspectiveCamera(30, w / h, 5, 4000)
    const region = offsetCamera(camera, viewport)
    assert.equal(region.x0, x0)
    assert.equal(region.x1, w - 8)
    assert.equal(camera.view?.offsetX ?? 0, dx)
    // 目录展开时标签安全区用 6px 间距，比取景的 8px 少 2px；收起时保持页面 8px 边距。
    assert.equal(viewport.layout().safe.x0, sideOpen ? x0 - 2 : x0)
  }
})

test('桌面和手机横竖屏的初始取景与选中额骨后取景保持原版距离', () => {
  const binary = new Uint8Array(readFileSync(new URL('../src/assets/models/geometry.bin', import.meta.url)))
  const hidden = defaultHidden()
  const entries = meshes.filter(m => !m.parent && !hidden.has(m.id)).map(m => {
    const geo = decodeGeometry(m, binary.buffer, new ArrayBuffer(0))
    return { geo, mesh: new Mesh(geo), ...geo.boundingSphere }
  })
  const skull = sceneBounds(entries), frontal = focusBounds(entries[0])
  const direction = new Vector3(...views.third).normalize()
  // 取景距离沿用原版实测，覆盖桌面全宽、手机竖屏与低高度横屏；目录参与安全区只改变投影中心，不改变取景距离。
  const cases = [
    [1366, 850, 8, 1358, 58, 814, 0.88, skull, 604.294927],
    [1366, 850, 8, 1358, 58, 814, 0.88, frontal, 321.397035],
    [390, 844, 8, 382, 54, 808, 0.95, skull, 952.827750],
    [390, 844, 8, 382, 54, 722, 0.9, frontal, 670.934791],
    [844, 390, 8, 836, 52, 354, 0.94, skull, 641.582379],
    [844, 390, 8, 836, 52, 328, 0.94, frontal, 367.066836],
  ]
  for (const [w, h, x0, x1, y0, y1, fill, bounds, expected] of cases) {
    const camera = new PerspectiveCamera(30, w / h, 5, 4000)
    const region = offsetCamera(camera, { region: () => ({ w, h, x0, x1, y0, y1 }) })
    const distance = fitDistance(camera, bounds, direction, region, fill)
    assert.ok(Math.abs(distance - expected) < 0.00001, `${w}×${h} 取景距离 ${distance} ≠ ${expected}`)
  }
})
