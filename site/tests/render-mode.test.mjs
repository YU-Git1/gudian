import assert from 'node:assert/strict'
import test from 'node:test'
import { PerspectiveCamera, Scene, Vector3 } from 'three'
import { brightnessScale, defaultLight, lightMatches, presetLight, presets, renderModes } from '../src/lighting/light.ts'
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

test('亮度 0~10 档按等倍率递增，默认观感与原线性 8 档接近', () => {
  const scales = Array.from({ length: 11 }, (_, k) => brightnessScale(20 + 18 * k))
  assert.ok(Math.abs(scales[0] - 0.2) < 1e-9 && Math.abs(scales[10] - 2) < 1e-9)
  for (let k = 1; k < scales.length; k++) {
    assert.ok(Math.abs(scales[k] / scales[k - 1] - Math.pow(10, 0.1)) < 1e-9, String(k))
  }
  // 旧版默认 164 为线性 8 档，专业主光 1.68×1.64；新版默认顺移到 9 档（182），差约 3.3%。
  assert.equal(defaultLight.bright, 182)
  assert.ok(Math.abs((1.68 * brightnessScale(defaultLight.bright)) / (1.68 * 1.64) - 1) < 0.04)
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

test('专业模式内窥镜光源跟随镜头，关闭补光轮廓光与投影', () => {
  const scene = new Scene(), camera = new PerspectiveCamera(), center = new Vector3(2, -3, 4)
  camera.position.set(120, 80, 600)
  camera.lookAt(center)
  const lights = createLights(scene, camera, center)
  const { keyLight, fillLight, rimLight, hemiLight } = lights
  const studio = presetLight('pro')
  lights.apply(studio, 'pro')
  const original = [keyLight.position.toArray(), keyLight.intensity, keyLight.shadow.intensity]
  const scopeLight = { ...studio, kind: 'scope' }
  lights.apply(scopeLight, 'pro')
  const towardCamera = new Vector3(0, 0, 1).applyQuaternion(camera.quaternion)
  const position = keyLight.position.clone().sub(center).normalize()
  assert.ok(position.distanceTo(towardCamera) < 1e-6, '主光位于镜头一侧')
  assert.ok(keyLight.intensity > 0)
  assert.deepEqual([fillLight.intensity, rimLight.intensity, keyLight.shadow.intensity], [0, 0, 0])
  // 内窥镜在封闭腔体内没有环境光：即使环境滑杆非零，半球光与环境贴图也归零。
  assert.deepEqual([hemiLight.intensity, scene.environmentIntensity], [0, 0])
  // 切回常规光源完整恢复棚拍布光。
  lights.apply(studio, 'pro')
  assert.deepEqual([keyLight.position.toArray(), keyLight.intensity, keyLight.shadow.intensity], original)
  assert.ok(fillLight.intensity > 0 && rimLight.intensity > 0)
  // 镜头转动后内窥镜主光继续跟随。
  lights.apply(scopeLight, 'pro')
  camera.position.set(-260, 40, 520)
  camera.lookAt(center)
  camera.updateMatrixWorld()
  lights.orient(scopeLight)
  const next = keyLight.position.clone().sub(center).normalize()
  assert.ok(next.distanceTo(new Vector3(0, 0, 1).applyQuaternion(camera.quaternion)) < 1e-6)
  assert.ok(next.distanceTo(position) > 0.1)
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
