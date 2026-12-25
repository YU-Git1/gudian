import { DirectionalLight, Euler, HemisphereLight, Quaternion, Vector3, type PerspectiveCamera, type Scene } from 'three'
import { lightColor, lightVector, type Light } from '../lighting/light'

export function createLights(scene: Scene, camera: PerspectiveCamera, center: Vector3) {
  const hemiLight = new HemisphereLight(0xfff7ed, 0xead0ba, 0.44)
  const keyLight = new DirectionalLight(0xfff1df, 2)
  // 主光距模型中心 620 mm。为张口和旋转留出空间，集中阴影精度在头部。
  keyLight.castShadow = true
  const shadow = keyLight.shadow
  Object.assign(shadow.camera, { left: -152, right: 152, top: 152, bottom: -152, near: 460, far: 780 })
  shadow.camera.updateProjectionMatrix()
  shadow.mapSize.set(1024, 1024)
  shadow.radius = 6
  shadow.blurSamples = 8
  shadow.normalBias = 0.38
  shadow.bias = -0.0005
  shadow.intensity = 0.72
  const fillLight = new DirectionalLight(0xd9eaff, 0.58)
  const rimLight = new DirectionalLight(0xffffff, 0.95)
  scene.add(hemiLight)
  for (const light of [keyLight, fillLight, rimLight]) {
    scene.add(light, light.target)
    light.target.position.copy(center)
    light.target.updateMatrixWorld()
  }

  const fill = new Vector3(-340, 90, 250), rim = new Vector3(-150, 260, -400)
  const key = new Vector3(), rotation = new Euler(), lastRotation = new Quaternion()
  let lastAz = NaN, lastEl = NaN

  // 灯光随相机旋转，保证屏幕上的光源方位与表盘对应。
  function orient(light: Light) {
    const { quaternion } = camera
    if (lastAz === light.az && lastEl === light.el && lastRotation.equals(quaternion)) return
    lastRotation.copy(quaternion)
    lastAz = light.az
    lastEl = light.el
    const { x, y, z } = lightVector(light)
    key.set(x, y, z).applyQuaternion(quaternion)
    keyLight.position.copy(center).addScaledVector(key, 620)
    fillLight.position.copy(fill).applyQuaternion(quaternion).add(center)
    rimLight.position.copy(rim).applyQuaternion(quaternion).add(center)
    hemiLight.position.set(0, 1, 0).applyQuaternion(quaternion)
    rotation.setFromQuaternion(quaternion, 'YXZ')
    scene.environmentRotation.set(rotation.x, rotation.y, 0, 'XYZ')
  }

  function apply(light: Light) {
    const ambient = light.ambient / 100
    keyLight.color.copy(lightColor(light.temp))
    keyLight.intensity = 1.82 * (light.bright / 100)
    hemiLight.intensity = 0.64 * ambient
    fillLight.intensity = 0.76 * ambient
    rimLight.intensity = 0.73 * (0.28 + 0.72 * ambient)
    scene.environmentIntensity = 0.55 * ambient
    orient(light)
  }
  return { keyLight, hemiLight, fillLight, rimLight, orient, apply }
}
