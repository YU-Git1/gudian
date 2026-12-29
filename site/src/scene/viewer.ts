import { Matrix4, NeutralToneMapping, PMREMGenerator, Scene, SRGBColorSpace, VSMShadowMap, WebGLRenderer, type Mesh } from 'three'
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
import { createQuality } from './quality'
import { createViewport } from './viewport'
import { createWarmup } from './warmup'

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
  // 动态分辨率：交互时按实时帧率降低内部渲染分辨率，停止后分级恢复高清。
  let interactionContinues = false
  const quality = createQuality(renderer, {
    requestSettle() {
      lights.invalidateShadows()
      contact.invalidate()
      invalidate()
    },
    hasPendingFrame: () => interactionContinues && frame !== 0,
  })
  const labels = createLabels(stage.querySelector('#labels')!, state, model.entries, rig, viewport)
  let visibleMeshes: Mesh[] = []
  const unbind = bindPicking(canvas, rig.camera, {
    ...actions,
    interrupt() {
      actions.interact()
      rig.interrupt()
      state.hintGone = true
    },
  }, () => visibleMeshes)

  let lastLightTouch = -Infinity
  const warmup = createWarmup(renderer, scene, rig.camera, model, lights, contact, () => quality.isInteracting())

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
    // 不同模式、图层或透明状态的渲染开销不同，分别记住各自的自适应档位。
    quality.setContext(`${state.renderMode}|${state.hidden.size}|${spread ? 1 : 0}|${state.xray ?? ''}`)
    // 拾取与标签共用同一份可见网格，避免每次指针移动都重新过滤。
    visibleMeshes = model.entries.filter(entry => !entry.hidden).map(entry => entry.mesh)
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
    quality.setBase(Math.min(window.devicePixelRatio || 1, 2))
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
    // 上下文丢失/恢复时停止后台着色器预热，避免已释放的程序对象被 compileAsync 继续引用。
    warmup.stop()
    quality.onContextLost()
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
    // 丢弃可能残留的旧帧句柄，确保恢复后重新申请一帧完成全量重绘。
    cancelAnimationFrame(frame)
    frame = 0
    renderer.resetState()
    environment = createEnvironment()
    quality.onContextRestored()
    invalidateGeometry()
    invalidate()
  }
  canvas.addEventListener('webglcontextlost', releaseTargets)
  canvas.addEventListener('webglcontextrestored', contextRestored)

  // OrbitControls 的阻尼由相机帧状态逐帧推进，停止后不再申请下一帧；只有取景或模型变化时才重绘高面数网格。
  const projection = new Matrix4()
  let previousAngle = NaN, refreshAnchorAt = Infinity, anchorTimer: ReturnType<typeof setTimeout> | undefined
  let labelPending = false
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
    const draw = dirty || cameraFrame.arrived || angleChanged || !projection.equals(rig.camera.projectionMatrix)
    const active = draw && (cameraFrame.active || angleChanged || state.jawPlaying || now - lastLightTouch < 160)
    interactionContinues = cameraFrame.active || angleChanged || state.jawPlaying
    if (draw) {
      const interacting = quality.begin(now, active)
      lights.orient(state.light, interacting)
      contact.render(rig.camera)
      // 交互中允许标注搜索使用低成本排除与分帧预算；停稳后（非交互帧或无绘制帧）再做精确校准。
      const settled = !active && !state.jawPlaying
      const busy = labels(cameraFrame.arrived && !!state.focusId, settled)
      labelPending = busy
      previousAngle = state.jawAngle
      projection.copy(rig.camera.projectionMatrix)
      dirty = false
      // 静止后再校准一次有节流的表面锚点和面板位置；无标签需求时不再额外唤醒一帧。
      if (state.focusId || state.selected || state.hover || state.labelsAll) {
        if (busy) {
          refreshAnchorAt = Infinity
          clearTimeout(anchorTimer)
          anchorTimer = undefined
        } else {
          refreshAnchorAt = now + 340
          armAnchorRefresh(340)
        }
      } else {
        refreshAnchorAt = Infinity
        clearTimeout(anchorTimer)
        anchorTimer = undefined
      }
      quality.end(now, active)
    } else {
      // 相机已经停稳但这一帧无需绘制：立刻退出交互状态并让预热/恢复继续。
      quality.idle()
      if (labelPending || now >= refreshAnchorAt) {
        const busy = labels(false, true)
        labelPending = busy
        if (busy) {
          refreshAnchorAt = now
        } else {
          refreshAnchorAt = Infinity
          clearTimeout(anchorTimer)
          anchorTimer = undefined
        }
      } else if (refreshAnchorAt !== Infinity && !anchorTimer) {
        armAnchorRefresh(refreshAnchorAt - now)
      }
    }
    if (dirty || cameraFrame.active || angleChanged || state.jawPlaying || labelPending) schedule()
  }

  function capture(format: ImageFormat) {
    if (!scene.environment) return Promise.resolve(null)
    if (previousAngle !== state.jawAngle) invalidateGeometry()
    // 截图始终按完整阴影、接触遮蔽与 1200×1600 画布输出。
    lights.invalidateShadows()
    contact.invalidate()
    return capturePortrait(renderer, contact.render, rig, viewport, model.entries, !!state.focusId, format,
      getComputedStyle(stage).backgroundColor, state.renderMode === 'pro' && state.light.kind === 'scope')
  }

  function touch() {
    lastLightTouch = performance.now()
  }

  const perf = {
    current: () => ({
      ...quality.current(),
      calls: renderer.info.render.calls,
      triangles: renderer.info.render.triangles,
      programs: renderer.info.programs?.length ?? 0,
      warm: { ...warmup.status },
    }),
    warm: () => warmup.done,
    warmStatus: warmup.status,
  }

  function dispose() {
    disposed = true
    warmup.stop()
    quality.dispose()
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
  warmup.start()
  return { scene, model, rig, lights, viewport, jaw: jawControls, sync, invalidate, touch, capture, dispose, perf }
}

export type Viewer = ReturnType<typeof createViewer>
