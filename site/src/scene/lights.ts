import { DirectionalLight, Euler, HemisphereLight, Quaternion, SpotLight, Vector3, type PerspectiveCamera, type Scene } from 'three'
import { brightnessScale, lightColor, lightVector, type Light, type RenderMode } from '../lighting/light.ts'

/**
 * 内窥镜聚光：半角约 31.5°、65% 半影、平方反比衰减。
 * 灯头悬在模型前方 240mm，front 为面部表面距中心的近似半径，用于按前表面照度标定发光强度。
 */
export const scopeBeam = { standoff: 240, front: 82, angle: 0.55, penumbra: 0.65, decay: 2 }
/** 前表面照度系数：默认亮度（倍率 1.589）下约 2.6，中心略亮于旧版以补偿四周变暗。 */
export const scopeExposure = 1.65

export function createLights(scene: Scene, camera: PerspectiveCamera, center: Vector3) {
  const hemiLight = new HemisphereLight(0xfff7ed, 0xead0ba, 0.50)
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
  // 内窥镜专用聚光：只有切到内窥镜时点亮，灯头贴在视线前方，近亮远暗并收束在视野中心。
  const scopeLight = new SpotLight(0xfff1df, 0, 0, scopeBeam.angle, scopeBeam.penumbra, scopeBeam.decay)
  scopeLight.castShadow = false
  // 左后方的轮廓光也要被骨面挡住，避免穿过颅骨照亮眶内和鼻腔。
  const rimShadow = rimLight.shadow
  rimShadow.camera.copy(shadow.camera)
  rimShadow.mapSize.set(512, 512)
  rimShadow.radius = 6
  rimShadow.normalBias = 0.52
  rimShadow.bias = -0.0007
  rimShadow.intensity = 0.98
  // 将投影放在接触深度绘制之前。r170 每个绘制帧只上传一次网格，若把投影留到
  // 颜色阶段，下一次深度采样可能仍用到张口前的顶点。颜色阶段复用已更新的投影。
  for (const light of [keyLight, rimLight]) {
    light.layers.enable(1)
    light.shadow.autoUpdate = false
  }
  scene.add(hemiLight, scopeLight, scopeLight.target)
  for (const light of [keyLight, fillLight, rimLight]) {
    scene.add(light, light.target)
    light.target.position.copy(center)
    light.target.updateMatrixWorld()
  }
  scopeLight.target.position.copy(center)
  scopeLight.target.updateMatrixWorld()

  const fill = new Vector3(-340, 90, 250), rim = new Vector3(-150, 260, -400)
  const key = new Vector3(), forward = new Vector3(), rotation = new Euler(), lastRotation = new Quaternion()
  let lastAz = NaN, lastEl = NaN, lastKind: boolean | null = null, professional: boolean | null = null, cachedTemp = NaN
  // 内窥镜聚光前表面的目标照度（由亮度滑杆缩放）。
  let scopeBase = 0

  // 只改变色温、亮度或悬停高亮时，专业模式可沿用两盏定向光的投影。
  function invalidateShadows() {
    shadow.needsUpdate = rimShadow.needsUpdate = true
  }

  // 灯光随相机旋转，保证屏幕上的光源方位与表盘对应。
  let frameTick = 0
  // deferRim：交互旋转时轮廓光投影每两帧更新一次；静止后由 invalidateShadows 补齐。
  function orient(light: Light, deferRim = false) {
    const { quaternion, position } = camera
    const rotated = !lastRotation.equals(quaternion)
    const scope = professional === true && light.kind === 'scope'
    // 内窥镜光源悬在视线前方、距模型中心 240mm 处（相机更近时贴在镜头上）：
    // 贴近组织的灯头才能形成近亮远暗的平方反比衰减；强度按灯到前表面的距离标定，缩放时曝光稳定。
    if (scope) {
      const d = position.distanceTo(center)
      camera.getWorldDirection(forward)
      scopeLight.position.copy(position)
      if (d > scopeBeam.standoff) scopeLight.position.addScaledVector(forward, d - scopeBeam.standoff)
      scopeLight.target.position.copy(position).addScaledVector(forward, d)
      scopeLight.target.updateMatrixWorld()
      const r = Math.max(50, scopeLight.position.distanceTo(center) - scopeBeam.front)
      scopeLight.intensity = scopeBase * r * r
    }
    if (lastKind === scope && lastAz === light.az && lastEl === light.el && !rotated) return
    shadow.needsUpdate = true
    if (rotated && (!deferRim || (frameTick++ & 1) === 0)) rimShadow.needsUpdate = true
    lastRotation.copy(quaternion)
    lastAz = light.az
    lastEl = light.el
    lastKind = scope
    // 内窥镜：主光固定在镜头一侧，沿视线方向照进模型，随镜头转动。
    if (scope) key.set(0, 0, 1)
    else {
      const { x, y, z } = lightVector(light)
      key.set(x, y, z)
    }
    key.applyQuaternion(quaternion)
    keyLight.position.copy(center).addScaledVector(key, 620)
    fillLight.position.copy(fill).applyQuaternion(quaternion).add(center)
    rimLight.position.copy(rim).applyQuaternion(quaternion).add(center)
    hemiLight.position.set(0, 1, 0).applyQuaternion(quaternion)
    rotation.setFromQuaternion(quaternion, 'YXZ')
    scene.environmentRotation.set(rotation.x, rotation.y, 0, 'XYZ')
  }

  function apply(light: Light, mode: RenderMode) {
    const pro = mode === 'pro'
    if (professional !== pro) {
      professional = pro
      // 专业模式从左后方勾亮轮廓。即使主光角度没变，也要更新相机坐标中的辅光。
      rimLight.castShadow = pro
      invalidateShadows()
      if (pro) {
        rim.set(-470, 90, -394)
        fill.set(-286, -126, 316)
      } else {
        rim.set(-150, 260, -400)
        fill.set(-340, 90, 250)
      }
      fillLight.color.setHex(pro ? 0xffe9e0 : 0xd9eaff)
      rimLight.color.setHex(pro ? 0xdbe6ff : 0xffffff)
      shadow.intensity = pro ? 0.80 : 0.62
      shadow.radius = pro ? 10 : 6
      lastAz = NaN
    }
    const scope = pro && light.kind === 'scope'
    // 内窥镜光源在封闭腔体内只有镜头自带光源，不存在外界环境光，环境系数强制归零。
    const ambient = scope ? 0 : light.ambient / 100
    if (light.temp !== cachedTemp) {
      cachedTemp = light.temp
      keyLight.color.copy(lightColor(light.temp))
      scopeLight.color.copy(keyLight.color)
    }
    // 柔和摄影棚布光：略降主光、抬高补光与环境光，避免硬质高光与眼眶/鼻底/口角死黑。
    // 内窥镜改用镜头处聚光：关掉平行主光、补光、轮廓光、投影与环境底光，避免从背侧垫亮。
    // 亮度按等倍率感受递增（每档约 ×1.259），避免低档变化过猛、高档几乎无感。
    const base = (pro ? 1.68 : 1.74) * brightnessScale(light.bright)
    keyLight.intensity = scope ? 0 : base
    scopeBase = scope ? scopeExposure * brightnessScale(light.bright) : 0
    scopeLight.intensity = 0
    // 内窥镜不需要投影，关掉两盏定向光的投影通道，交互旋转时省掉阴影绘制。
    keyLight.castShadow = !scope
    rimLight.castShadow = pro && !scope
    shadow.intensity = scope ? 0 : (pro ? 0.80 : 0.62)
    hemiLight.intensity = (pro ? 0.50 : 0.66) * ambient
    fillLight.intensity = scope ? 0 : (pro ? 1.30 : 0.84) * ambient
    rimLight.intensity = scope ? 0 : (pro ? 1.62 : 0.68) * ambient
    scene.environmentIntensity = (pro ? 0.26 : 0.52) * ambient
    orient(light)
  }
  return { keyLight, scopeLight, hemiLight, fillLight, rimLight, orient, apply, invalidateShadows }
}

export type Lights = ReturnType<typeof createLights>
