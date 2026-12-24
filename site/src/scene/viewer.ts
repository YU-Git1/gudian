import { Matrix4, NeutralToneMapping, PMREMGenerator, Scene, SRGBColorSpace, WebGLRenderer } from 'three'
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js'
import { isMobile, type AtlasState } from '../atlas/state'
import type { ModelBuffers } from '../model/buffers'
import { createCamera } from './camera'
import { capturePortrait, type ImageFormat } from './capture'
import { arrangeTeeth, createJaw } from './jaw'
import { createLabels } from './labels'
import { createLights } from './lights'
import { syncAppearance } from './materials/appearance'
import { createModel } from './model'
import { bindPicking, type PickActions } from './picking'
import { createViewport } from './viewport'

/** 统一管理 WebGL 上下文、渲染循环和资源释放。Vue 只同步必要的业务状态。 */
export function createViewer(
  stage: HTMLElement, state: AtlasState, buffers: ModelBuffers,
  actions: Omit<PickActions, 'interrupt'> & { interact: () => void },
) {
  const canvas = stage.querySelector<HTMLCanvasElement>('#gl')!
  const renderer = new WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' })
  renderer.toneMapping = NeutralToneMapping
  renderer.toneMappingExposure = 1
  renderer.outputColorSpace = SRGBColorSpace
  const scene = new Scene()
  const generator = new PMREMGenerator(renderer)
  const room = new RoomEnvironment()
  const environment = generator.fromScene(room, 0.04)
  room.dispose()
  generator.dispose()
  scene.environment = environment.texture

  let dirty = true
  function invalidate() { dirty = true }
  const model = createModel(buffers, renderer.capabilities.getMaxAnisotropy(), invalidate)
  const viewport = createViewport(stage, state)
  const rig = createCamera(canvas, state, model, viewport)
  const lights = createLights(scene, rig.camera, model.center)
  scene.add(model.root)
  const jaw = createJaw(model.entries, state)
  const labels = createLabels(stage.querySelector('#labels')!, state, model.entries, rig, viewport)
  const unbind = bindPicking(canvas, rig.camera, model.entries, {
    ...actions,
    interrupt() {
      actions.interact()
      rig.interrupt()
      state.hintGone = true
    },
  })

  let width = 0, height = 0, frame = 0, resizeFrame = 0
  let spread = false
  const portrait = () => width < height * 0.88
  function sync() {
    if (spread !== state.spread) {
      spread = state.spread
      arrangeTeeth(model.entries, spread, portrait())
    }
    syncAppearance(model.entries, state)
    jaw.sync()
    invalidate()
  }

  function resize() {
    const w = stage.clientWidth, h = stage.clientHeight
    if (!w || !h) return
    const initial = !width
    const rotated = (width > height) !== (w > h)
    const rearrange = state.spread && (initial || portrait() !== (w < h * 0.88))
    width = w
    height = h
    if (rearrange) arrangeTeeth(model.entries, true, portrait())
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2))
    renderer.setSize(w, h, false)
    invalidate()
    rig.camera.aspect = w / h
    rig.camera.updateProjectionMatrix()
    if (initial) rig.preset(state.spread ? 'front' : 'third', 0)
    else if (rearrange) rig.preset('front', 0)
    else rig.reframe(0, rotated)
  }

  function queueResize() {
    const mobile = isMobile()
    if (mobile !== state.mobile) {
      state.mobile = mobile
      state.sheetOpen = state.sheetExpanded = state.sidebarOpen = false
    }
    cancelAnimationFrame(resizeFrame)
    resizeFrame = requestAnimationFrame(resize)
  }
  const observer = new ResizeObserver(() => {
    if (stage.clientWidth !== width || stage.clientHeight !== height) queueResize()
  })
  observer.observe(stage)
  window.addEventListener('resize', queueResize)
  canvas.addEventListener('webglcontextrestored', invalidate)

  // OrbitControls 需要逐帧推进阻尼；只有取景或模型发生变化时才重绘高面数网格。
  const projection = new Matrix4()
  let previousAngle = NaN, refreshAnchorAt = Infinity
  rig.controls.addEventListener('change', invalidate)
  function render(now: number) {
    const arrived = rig.update(now)
    jaw.update(now)
    if (dirty || arrived || previousAngle !== state.jawAngle || !projection.equals(rig.camera.projectionMatrix)) {
      lights.orient(state.light)
      renderer.render(scene, rig.camera)
      labels(arrived && !!state.focusId)
      previousAngle = state.jawAngle
      projection.copy(rig.camera.projectionMatrix)
      dirty = false
      // 静止后再校准一次有节流的表面锚点和面板位置。
      refreshAnchorAt = now + 340
    } else if (now >= refreshAnchorAt) {
      labels()
      refreshAnchorAt = Infinity
    }
    frame = requestAnimationFrame(render)
  }

  function capture(format: ImageFormat) {
    return capturePortrait(renderer, scene, rig, viewport, model.entries, !!state.focusId, format)
  }

  function dispose() {
    cancelAnimationFrame(frame)
    cancelAnimationFrame(resizeFrame)
    window.removeEventListener('resize', queueResize)
    canvas.removeEventListener('webglcontextrestored', invalidate)
    rig.controls.removeEventListener('change', invalidate)
    observer.disconnect()
    unbind()
    rig.dispose()
    model.dispose()
    environment.dispose()
    scene.clear()
    renderer.dispose()
  }

  sync()
  resize()
  lights.apply(state.light)
  frame = requestAnimationFrame(render)
  return { scene, model, rig, lights, viewport, jaw, sync, invalidate, capture, dispose }
}

export type Viewer = ReturnType<typeof createViewer>
