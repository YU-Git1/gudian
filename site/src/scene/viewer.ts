import { Matrix4, NeutralToneMapping, PMREMGenerator, Scene, SRGBColorSpace, VSMShadowMap, WebGLRenderer } from 'three'
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js'
import { isMobile, type AtlasState } from '../atlas/state'
import type { ModelBuffers } from '../model/buffers'
import { createCamera } from './camera'
import { capturePortrait, type ImageFormat } from './capture'
import { createContact } from './contact'
import { arrangeTeeth, createJaw } from './jaw'
import { createLabels } from './labels'
import { createLights } from './lights'
import { syncAppearance } from './materials/appearance'
import { createModel } from './model'
import { bindPicking, type PickActions } from './picking'
import { createViewport } from './viewport'

/** 统一管理 WebGL 上下文、渲染循环和资源释放。Vue 只同步必要的业务状态。 */
export function createViewer(
  stage: HTMLElement, state: AtlasState, buffers: ModelBuffers, bonePixels: Uint8Array,
  actions: Omit<PickActions, 'interrupt'> & { interact: () => void },
) {
  const canvas = stage.querySelector<HTMLCanvasElement>('#gl')!
  const renderer = new WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' })
  renderer.toneMapping = NeutralToneMapping
  renderer.toneMappingExposure = 1
  renderer.outputColorSpace = SRGBColorSpace
  renderer.shadowMap.type = VSMShadowMap
  const scene = new Scene()
  function createEnvironment() {
    const generator = new PMREMGenerator(renderer)
    const room = new RoomEnvironment()
    try {
      const result = generator.fromScene(room, 0.04)
      scene.environment = result.texture
      return result
    } finally {
      room.dispose()
      generator.dispose()
    }
  }
  let environment = createEnvironment()

  // 空闲时不申请 rAF；交互、镜头过渡、下颌动画、自动旋转或延迟标签校准会重新唤醒渲染循环。
  let frame = 0, dirty = true, disposed = false
  function schedule() {
    if (!disposed && scene.environment && !frame) frame = requestAnimationFrame(render)
  }
  function invalidate() {
    dirty = true
    schedule()
  }
  const model = createModel(buffers, bonePixels, renderer.capabilities.getMaxAnisotropy(), invalidate)
  const contact = createContact(renderer, scene, model.entries)
  const viewport = createViewport(stage, state)
  const rig = createCamera(canvas, state, model, viewport, invalidate)
  const lights = createLights(scene, rig.camera, model.center)
  scene.add(model.root)
  const jaw = createJaw(model.entries, state)
  // 外部调用下颌操作时唤醒渲染；逐帧推进仍由内部 jaw.update 完成。
  const jawControls = {
    setAngle(angle: number) { jaw.setAngle(angle); invalidate() },
    toggle(now?: number) { jaw.toggle(now); invalidate() },
    visibilityChanged(visible: boolean, now?: number) { jaw.visibilityChanged(visible, now); invalidate() },
    update(now: number) { jaw.update(now); invalidate() },
    sync() { jaw.sync(); invalidate() },
  }
  const labels = createLabels(stage.querySelector('#labels')!, state, model.entries, rig, viewport)
  const unbind = bindPicking(canvas, rig.camera, model.entries, {
    ...actions,
    interrupt() {
      actions.interact()
      rig.interrupt()
      state.hintGone = true
    },
  })

  let width = 0, height = 0, resizeFrame = 0
  let spread = false
  const portrait = () => width < height * 0.88
  function invalidateGeometry() {
    lights.invalidateShadows()
    contact.invalidate()
  }

  function sync() {
    const rearranged = spread !== state.spread
    if (rearranged) {
      spread = state.spread
      arrangeTeeth(model.entries, spread, portrait())
    }
    const occludersChanged = syncAppearance(model.entries, state)
    if (occludersChanged || rearranged) invalidateGeometry()
    renderer.shadowMap.enabled = state.renderMode !== 'atlas' && !spread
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
    if (rearrange) {
      arrangeTeeth(model.entries, true, portrait())
      invalidateGeometry()
    }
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
  // 投影、屏幕深度和环境光是 GPU 绘制的纹理，无法像模型数据那样从内存重新上传。
  // 丢失图形上下文时先清理旧目标，避免恢复后把上一套缓冲区交给新上下文。
  function releaseTargets() {
    if (!scene.environment) return
    scene.environment = null
    environment.dispose()
    contact.dispose()
    for (const { shadow } of [lights.keyLight, lights.rimLight]) {
      shadow.dispose()
      shadow.map = shadow.mapPass = null
    }
  }
  function contextRestored() {
    releaseTargets()
    renderer.resetState()
    environment = createEnvironment()
    invalidateGeometry()
    invalidate()
  }
  canvas.addEventListener('webglcontextlost', releaseTargets)
  canvas.addEventListener('webglcontextrestored', contextRestored)

  // OrbitControls 的阻尼由相机帧状态逐帧推进，停止后不再申请下一帧；只有取景或模型变化时才重绘高面数网格。
  const projection = new Matrix4()
  let previousAngle = NaN, refreshAnchorAt = Infinity, anchorTimer: ReturnType<typeof setTimeout> | undefined
  rig.controls.addEventListener('change', invalidate)
  function armAnchorRefresh(delay: number) {
    clearTimeout(anchorTimer)
    anchorTimer = setTimeout(() => {
      anchorTimer = undefined
      schedule()
    }, Math.max(0, delay))
  }
  function render(now: number) {
    frame = 0
    if (disposed || !scene.environment) return
    const cameraFrame = rig.update(now)
    jaw.update(now)
    const angleChanged = previousAngle !== state.jawAngle
    if (angleChanged) invalidateGeometry()
    if (dirty || cameraFrame.arrived || angleChanged || !projection.equals(rig.camera.projectionMatrix)) {
      lights.orient(state.light)
      contact.render(rig.camera)
      labels(cameraFrame.arrived && !!state.focusId)
      previousAngle = state.jawAngle
      projection.copy(rig.camera.projectionMatrix)
      dirty = false
      // 静止后再校准一次有节流的表面锚点和面板位置；用定时器在空闲时也能按时唤醒一帧。
      refreshAnchorAt = now + 340
      armAnchorRefresh(340)
    } else if (now >= refreshAnchorAt) {
      labels()
      refreshAnchorAt = Infinity
      clearTimeout(anchorTimer)
      anchorTimer = undefined
    } else if (refreshAnchorAt !== Infinity && !anchorTimer) {
      armAnchorRefresh(refreshAnchorAt - now)
    }
    if (dirty || cameraFrame.active || angleChanged || state.jawPlaying) schedule()
  }

  function capture(format: ImageFormat) {
    if (!scene.environment) return Promise.resolve(null)
    if (previousAngle !== state.jawAngle) invalidateGeometry()
    return capturePortrait(renderer, contact.render, rig, viewport, model.entries, !!state.focusId, format)
  }

  function dispose() {
    disposed = true
    cancelAnimationFrame(frame)
    frame = 0
    clearTimeout(anchorTimer)
    anchorTimer = undefined
    cancelAnimationFrame(resizeFrame)
    window.removeEventListener('resize', queueResize)
    canvas.removeEventListener('webglcontextlost', releaseTargets)
    canvas.removeEventListener('webglcontextrestored', contextRestored)
    rig.controls.removeEventListener('change', invalidate)
    observer.disconnect()
    unbind()
    rig.dispose()
    model.dispose()
    releaseTargets()
    scene.clear()
    renderer.dispose()
  }

  sync()
  resize()
  lights.apply(state.light, state.renderMode)
  return { scene, model, rig, lights, viewport, jaw: jawControls, sync, invalidate, capture, dispose }
}

export type Viewer = ReturnType<typeof createViewer>
