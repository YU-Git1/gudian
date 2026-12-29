import { MathUtils, PerspectiveCamera, Vector3, MOUSE, TOUCH } from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import type { AtlasState } from '../atlas/state'
import type { Model } from './model'
import { fitDistance, focusBounds, focusDirection, offsetCamera, sceneBounds, type Bounds } from './framing.ts'
import type { Viewport } from './viewport'
import { matchView, views, type View } from './views.ts'

export interface CameraSnapshot {
  position: Vector3
  target: Vector3
  distance: number
}

export interface CameraFrame {
  /** 视角过渡动画在当前帧抵达目标。 */
  arrived: boolean
  /** 下一帧仍需推进相机：过渡动画、OrbitControls 阻尼惯性或自动旋转。 */
  active: boolean
}

interface Transition {
  start: number
  duration: number
  from: CameraSnapshot
  position: Vector3
  target: Vector3
  fitting: boolean
}

const { clamp } = MathUtils
const ease = (t: number) => t < 0.5 ? 4 * t * t * t : 1 - (2 - 2 * t) ** 3 / 2

export function createCamera(
  canvas: HTMLCanvasElement, state: AtlasState, model: Model, viewport: Viewport, invalidate: () => void = () => {},
) {
  const camera = new PerspectiveCamera(30, 1, 5, 4000)
  camera.position.set(0, 0, 700)
  const controls = new OrbitControls(camera, canvas)
  controls.enableDamping = true
  controls.dampingFactor = 0.085
  controls.rotateSpeed = 0.82
  controls.zoomSpeed = 0.9
  controls.panSpeed = 0.85
  controls.screenSpacePanning = true
  controls.minDistance = 29
  controls.maxDistance = 3200
  controls.touches = { ONE: TOUCH.ROTATE, TWO: TOUCH.DOLLY_PAN }
  controls.mouseButtons = { LEFT: MOUSE.ROTATE, MIDDLE: MOUSE.DOLLY, RIGHT: MOUSE.PAN }
  controls.autoRotateSpeed = 1.15

  let distance = 700
  let transition: Transition | null = null
  let dragging = false
  let coasting = false
  const lastPosition = camera.position.clone()
  const lastTarget = controls.target.clone()
  const lastQuaternion = camera.quaternion.clone()
  // OrbitControls 的 changed 会在单帧位移低于 EPS 时暂时为 false，阻尼残余仍可能继续累积。
  // 用更小的姿态变化阈值续帧，让松手后的惯性真正衰减到不可见后再停止。
  function poseMoved() {
    return camera.position.distanceToSquared(lastPosition) > 1e-8 ||
      controls.target.distanceToSquared(lastTarget) > 1e-8 ||
      1 - Math.abs(lastQuaternion.dot(camera.quaternion)) > 1e-10
  }
  function offset() {
    const region = offsetCamera(camera, viewport)
    invalidate()
    return region
  }
  const bounds = () => sceneBounds(model.entries)
  const snapshot = (): CameraSnapshot => ({
    position: camera.position.clone(), target: controls.target.clone(), distance,
  })

  function heading() {
    if (!transition) state.view = matchView(camera.position.clone().sub(controls.target).normalize())
  }
  function interrupt() {
    transition = null
  }
  function startDrag() {
    dragging = true
    interrupt()
    state.hintGone = true
    canvas.classList.add('dragging')
  }
  function endDrag() {
    dragging = false
    coasting = true
    canvas.classList.remove('dragging')
  }

  controls.addEventListener('change', heading)
  controls.addEventListener('start', startDrag)
  controls.addEventListener('end', endDrag)

  function measure(box: Bounds, direction: Vector3) {
    const fill = state.mobile ? (window.innerHeight <= 520 ? 0.94 : state.sheetOpen ? 0.9 : 0.95) : 0.88
    return fitDistance(camera, box, direction, offset(), fill)
  }

  // 关闭阻尼执行一次更新可消耗残余转动与平移，再还原当前位置。
  // 这样即使上一段拖动尚未停稳，新指定的视角也不会在抵达后继续漂移。
  function stopMomentum() {
    const pose = snapshot()
    controls.autoRotate = false
    controls.enableDamping = false
    controls.update()
    controls.enableDamping = true
    camera.position.copy(pose.position)
    controls.target.copy(pose.target)
    controls.update()
    coasting = false
  }

  function move(position: Vector3, target: Vector3, duration: number, fitting = false) {
    if (coasting || controls.autoRotate) stopMomentum()
    if (duration <= 0) {
      interrupt()
      camera.position.copy(position)
      controls.target.copy(target)
      controls.update()
      heading()
      invalidate()
      return
    }
    transition = { start: performance.now(), duration, from: snapshot(), position, target, fitting }
    invalidate()
  }

  function update(now: number): CameraFrame {
    if (dragging) interrupt()
    if (controls.autoRotate && !state.autoRotate) stopMomentum()
    const moving = transition !== null
    if (transition) {
      const { start, duration, from, position, target } = transition
      const t = clamp((now - start) / duration, 0, 1)
      camera.position.lerpVectors(from.position, position, ease(t))
      controls.target.lerpVectors(from.target, target, ease(t))
      if (t >= 1) {
        transition = null
        heading()
      }
    }
    controls.autoRotate = state.autoRotate
    const changed = controls.update()
    const moved = poseMoved()
    lastPosition.copy(camera.position)
    lastTarget.copy(controls.target)
    lastQuaternion.copy(camera.quaternion)
    return {
      arrived: moving && transition === null,
      active: transition !== null || controls.autoRotate || changed || moved,
    }
  }

  function fit(duration = 480, resetZoom = false) {
    const box = bounds()
    state.focusId = null
    // 没有可见分件时保持镜头不动，避免空包围盒把相机拉到模型中心。
    if (!box.points.length) return
    const current = transition?.fitting ? transition.position.distanceTo(transition.target) : controls.getDistance()
    const ratio = resetZoom ? 1 : clamp(current / distance, 0.38, 2.6)
    const direction = camera.position.clone().sub(controls.target)
    if (direction.lengthSq() < 1e-6) direction.set(0, 0, 1)
    direction.normalize()
    distance = measure(box, direction)
    const radius = clamp(distance * ratio, controls.minDistance, controls.maxDistance)
    move(box.center.clone().addScaledVector(direction, radius), box.center, duration, true)
  }

  function preset(view: View, duration = 620) {
    state.autoRotate = false
    const box = bounds()
    const direction = new Vector3(...views[view]).normalize()
    distance = measure(box, direction)
    move(box.center.clone().addScaledVector(direction, distance), box.center, duration)
    state.focusId = null
  }

  function focus(id: string, duration = 640) {
    const entry = model.byId.get(id)
    if (!entry || entry.hidden) return
    const { part } = entry
    const box = focusBounds(entry)
    const isolated = !!state.selected && !state.hidden.has(state.selected) && state.hidden.size === model.entries.length - 1
    const direction = camera.position.clone().sub(controls.target)
    if (direction.lengthSq() < 1e-6) direction.set(0.4, 0.2, 1)
    focusDirection(entry, direction, isolated, state.spread)
    const margin = part.fdi ? (isolated ? 10 : 24) : 55
    const halfAngle = Math.atan(Math.tan(MathUtils.degToRad(camera.fov) / 2) * camera.aspect)
    const minFit = margin / Math.max(0.05, Math.tan(halfAngle))
    const minimum = part.fdi ? (isolated ? 43 : 85) : entry.isSoft ? 90 : 140
    const radius = clamp(Math.max(measure(box, direction), minFit), minimum, 1400)
    move(box.center.clone().addScaledVector(direction, radius), box.center, duration)
    state.focusId = id
  }

  function reframe(duration = 0, resetZoom = true) {
    if (state.focusId && !state.hidden.has(state.focusId)) focus(state.focusId, duration)
    else fit(duration, resetZoom)
  }

  function restore(saved: CameraSnapshot) {
    distance = saved.distance
    move(saved.position, saved.target, 520)
  }

  function dispose() {
    controls.removeEventListener('change', heading)
    controls.removeEventListener('start', startDrag)
    controls.removeEventListener('end', endDrag)
    controls.dispose()
  }

  return { camera, controls, bounds, offset, snapshot, update, interrupt, fit, preset, focus, reframe, restore, dispose }
}

export type CameraRig = ReturnType<typeof createCamera>
