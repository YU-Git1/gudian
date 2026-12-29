import { Color } from 'three'

export const renderModes = { bone: '原色模式', atlas: '彩色模式', pro: '专业模式' } as const
export type RenderMode = keyof typeof renderModes

export interface Direction {
  az: number
  el: number
}

export const lightKinds = { studio: '常规', scope: '内窥镜' } as const
export type LightKind = keyof typeof lightKinds

export interface Light extends Direction {
  bright: number
  temp: number
  ambient: number
  kind: LightKind
}

export const defaultLight: Readonly<Light> = { az: 26, el: 35, bright: 182, temp: 0, ambient: 30, kind: 'studio' }

/** 亮度滑杆 0~10 档（底层 20~200，步进 18）的等倍率映射：每档 ×10^0.1≈1.259，首尾保持 0.2×~2.0×。 */
export function brightnessScale(bright: number) {
  const t = Math.min(1, Math.max(0, (bright - 20) / 180))
  return 0.2 * Math.pow(10, t)
}

export const presets = [
  { id: 'soft', label: '柔光', hint: '恢复默认布光', az: 26, el: 35 },
  { id: 'side', label: '斜侧光', hint: '强调骨点与体积', az: 62, el: 40 },
  { id: 'top', label: '顶光', hint: '观察颅顶起伏', az: 6, el: 82 },
  { id: 'below', label: '底光', hint: '由下向上照明', az: 0, el: -76 },
  { id: 'rim', label: '逆光', hint: '强调轮廓剪影', az: 155, el: 26 },
] as const

export function presetLight(mode: RenderMode, preset: typeof presets[number] = presets[0]): Light {
  const { id, az, el } = preset
  if (mode === 'pro' && id === 'soft') return { ...defaultLight, az: -13, el: 43 }
  return {
    ...defaultLight, az, el,
    bright: id === 'rim' ? 200 : defaultLight.bright,
    ambient: id === 'soft' && mode === 'atlas' ? 50 : defaultLight.ambient,
    kind: 'studio',
  }
}

export function lightMatches(light: Light, preset: Light) {
  return light.kind === preset.kind && Math.round(light.az) === preset.az && Math.round(light.el) === preset.el &&
    light.bright === preset.bright && light.temp === preset.temp && light.ambient === preset.ambient
}

const neutral = new Color(16773599)
const warm = new Color(16754007)
const cool = new Color(12572415)

export function lightColor(temperature: number) {
  const t = Math.min(1, Math.max(-1, temperature / 100))
  return neutral.clone().lerp(t >= 0 ? warm : cool, t >= 0 ? t * 0.92 : -t * 0.9)
}

// 表盘和相机共用同一坐标系。向右为 +X，向上为 +Y，朝向观察者为 +Z。
export const rad = Math.PI / 180

export function lightVector({ az, el }: Direction) {
  const yaw = az * rad, pitch = el * rad
  return { x: Math.sin(yaw) * Math.cos(pitch), y: Math.sin(pitch), z: Math.cos(yaw) * Math.cos(pitch) }
}
