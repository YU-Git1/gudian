import assert from 'node:assert/strict'
import test from 'node:test'
import { PerspectiveCamera, Scene, Vector3 } from 'three'
import { lightMatches, presetLight, presets, renderModes } from '../src/lighting/light.ts'
import { bundleSpan } from '../src/model/geometry.ts'
import { parts } from '../src/model/parts.ts'
import { createLights } from '../src/scene/lights.ts'

test('三种模式共用五个光位，专业柔光可独立复位', () => {
  assert.deepEqual(Object.values(renderModes), ['原色模式', '彩色模式', '专业模式'])
  const pro = presetLight('pro')
  assert.ok(!lightMatches(pro, presetLight('bone')) && !lightMatches(pro, presetLight('atlas')))
  pro.az += 15
  assert.ok(!lightMatches(pro, presetLight('pro')))
  for (const preset of presets) {
    const light = presetLight('pro', preset)
    assert.equal(presets.filter(option => lightMatches(light, presetLight('pro', option))).length, 1)
  }
})

test('主光方位不变时也更新专业轮廓光，切回原色完整恢复旧布光', () => {
  const scene = new Scene(), camera = new PerspectiveCamera(), center = new Vector3(1, 2, 3)
  camera.rotation.y = 0.6
  const lights = createLights(scene, camera, center)
  const { keyLight, fillLight, rimLight, hemiLight } = lights
  const snapshot = () => [scene.environmentIntensity, keyLight.shadow.intensity, keyLight.shadow.radius,
    ...[keyLight, fillLight, rimLight, hemiLight].map(l => [l.position.toArray(), l.intensity, l.color.getHex(), l.castShadow])]
  const light = presetLight('bone')
  lights.apply(light, 'bone')
  const original = snapshot()
  const rim = rimLight.position.clone()
  lights.apply(light, 'pro')
  assert.equal(rimLight.castShadow, true)
  assert.ok(rim.distanceTo(rimLight.position) > 100)
  const intensity = keyLight.intensity, environment = scene.environmentIntensity
  lights.apply({ ...light, bright: 20, ambient: 80, temp: -80 }, 'pro')
  assert.ok(keyLight.intensity < intensity && scene.environmentIntensity > environment)
  lights.apply(light, 'bone')
  assert.deepEqual(snapshot(), original)
})

test('环境光调到 0 时关闭全部环境光，只保留主光', () => {
  for (const mode of Object.keys(renderModes)) {
    const scene = new Scene(), camera = new PerspectiveCamera()
    const lights = createLights(scene, camera, new Vector3())
    const light = presetLight(mode)
    lights.apply(light, mode)
    assert.ok(lights.hemiLight.intensity > 0 && lights.fillLight.intensity > 0 &&
      lights.rimLight.intensity > 0 && scene.environmentIntensity > 0, mode)
    lights.apply({ ...light, ambient: 0 }, mode)
    assert.deepEqual([lights.hemiLight.intensity, lights.fillLight.intensity,
      lights.rimLight.intensity, scene.environmentIntensity], [0, 0, 0, 0], mode)
    assert.ok(lights.keyLight.intensity > 0, mode)
  }
})

test('全部肌束都能归一化纵向坐标，轮匝肌保留负值起点', () => {
  const muscles = parts.filter(p => p.kind === 'muscle')
  assert.equal(muscles.length, 70)
  for (const part of muscles) {
    const { start, length } = bundleSpan(part.id)
    assert.ok(Number.isFinite(start) && Number.isFinite(length) && length > 0, part.id)
    if (/^F03|^F17/.test(part.id)) assert.ok(start < 0, part.id)
  }
})

test('调色不重绘投影，移动主光只更新主光，转头和几何变化才更新两盏灯', () => {
  const camera = new PerspectiveCamera()
  const lights = createLights(new Scene(), camera, new Vector3())
  const light = presetLight('pro')
  const pair = [lights.keyLight, lights.rimLight]
  const pending = () => pair.map(l => l.shadow.needsUpdate)
  const rendered = () => pair.forEach(l => { l.shadow.needsUpdate = false })
  lights.apply(light, 'pro')
  assert.ok(pair.every(l => l.layers.isEnabled(1) && !l.shadow.autoUpdate))
  assert.deepEqual(pending(), [true, true])
  rendered()
  lights.apply({ ...light, bright: 92, temp: -40, ambient: 59 }, 'pro')
  assert.deepEqual(pending(), [false, false])
  light.az += 15
  lights.orient(light)
  assert.deepEqual(pending(), [true, false])
  rendered()
  camera.rotation.y += 0.15
  lights.orient(light)
  assert.deepEqual(pending(), [true, true])
  rendered()
  lights.invalidateShadows()
  assert.deepEqual(pending(), [true, true])
})
