import type { AtlasState } from '../atlas/state'
import type { Entry } from './model'
import { createJawTissues } from './jawTissue.ts'

const maxAngle = 30
const cycleMs = 4600
const closeMs = 340
const hingeY = -29.5, hingeZ = 9.5

export function jawVisible(state: AtlasState) {
  return state.selected === 'P22' && !state.hidden.has('P22')
}

export function createJaw(entries: Entry[], state: AtlasState) {
  const lower = entries.filter(({ part }) => part.id === 'P22' || part.id === 'G02' || part.jaw === '下颌')
  const updateTissues = createJawTissues(entries)
  let start = 0, phase = 0, closeFrom = 0
  let lastAngle = NaN, lastSpread = false

  function apply(visibilityChanged = false) {
    if (!visibilityChanged && lastAngle === state.jawAngle && lastSpread === state.spread) return
    lastAngle = state.jawAngle
    lastSpread = state.spread
    // 颞下颌关节绕 X 轴转动；接近最大张口时，髁突向前滑动 9 mm、向下 3.2 mm。
    const radians = state.jawAngle * Math.PI / 180
    const cos = Math.cos(radians), sin = Math.sin(radians)
    const fraction = state.jawAngle / maxAngle
    const glide = fraction * fraction * (3 - 2 * fraction)
    const y = hingeY - (hingeY * cos - hingeZ * sin) - 3.2 * glide
    const z = hingeZ - (hingeY * sin + hingeZ * cos) + 9 * glide
    updateTissues(state.spread ? 0 : sin, cos, y, z)
    for (const { mesh, part } of lower) {
      if (state.spread) {
        mesh.rotation.x = 0
        if (!part.fdi) mesh.position.set(0, 0, 0)
      } else {
        mesh.rotation.x = radians
        mesh.position.set(0, y, z)
      }
    }
  }

  function setAngle(angle: number) {
    state.jawPlaying = false
    closeFrom = 0
    state.jawAngle = Math.min(maxAngle, Math.max(0, angle))
    state.hintGone = true
    apply()
  }

  function toggle(now = performance.now()) {
    if (!jawVisible(state)) return
    state.jawPlaying = !state.jawPlaying
    if (!state.jawPlaying) return
    state.hintGone = true
    closeFrom = 0
    phase = Math.acos(1 - 2 * state.jawAngle / maxAngle) / (Math.PI * 2)
    start = now
  }

  function visibilityChanged(visible: boolean, now = performance.now()) {
    if (visible) {
      closeFrom = 0
      if (state.spread) setAngle(0)
    } else {
      state.jawPlaying = false
      closeFrom = state.jawAngle
      start = now
    }
  }

  function update(now: number) {
    if (state.jawPlaying) {
      const t = Math.max(0, now - start) / cycleMs + phase
      state.jawAngle = maxAngle * (0.5 - 0.5 * Math.cos(t * Math.PI * 2))
    } else if (closeFrom > 0) {
      const t = Math.min(1, Math.max(0, now - start) / closeMs)
      state.jawAngle = closeFrom * (1 - t) ** 3
      if (t === 1) closeFrom = 0
    }
    apply()
  }

  return { setAngle, toggle, visibilityChanged, update, sync: () => apply(true) }
}

/** 拆开牙列时，狭长竖屏按左右四个象限排成四行，横屏按上下颌排成两行。 */
export function arrangeTeeth(entries: Entry[], spread: boolean, portrait: boolean) {
  for (const { part, mesh, center } of entries) {
    if (!part.fdi) continue
    mesh.rotation.x = 0
    if (spread) {
      const quadrant = Math.floor(part.fdi / 10)
      const right = quadrant === 1 || quadrant === 4
      const slot = part.fdi % 10 - 0.5
      const x = (right ? -1 : 1) * (portrait ? slot - 4 : slot + 0.18) * 15.5
      const y = portrait ? [0, 65, 20, -65, -20][quadrant] : quadrant < 3 ? 21 : -21
      mesh.position.set(x, y - 70, 65).sub(center)
    } else {
      mesh.position.set(0, 0, 0)
    }
    mesh.updateMatrixWorld()
  }
}
