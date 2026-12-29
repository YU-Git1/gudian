import { computed, inject, nextTick, onMounted, onUnmounted, provide, reactive, ref, watch, type InjectionKey } from 'vue'
import { presetLight, renderModes, type Light, type RenderMode } from '../lighting/light'
import { loadModelBuffers, type ModelBuffers } from '../model/buffers'
import { partById, viewLayers } from '../model/parts'
import { jawVisible } from '../scene/jaw'
import { loadBoneTexturePixels } from '../scene/materials/boneTexture'
import { createViewer, type Viewer } from '../scene/viewer'
import { views, type View } from '../scene/views'
import { useKeyboard } from './keyboard'
import { createModes } from './modes'
import { createPanels, type AfterLayout } from './panels'
import { createSelection } from './selection'
import { createState, isMobile } from './state'

const key: InjectionKey<ReturnType<typeof provideAtlas>> = Symbol('atlas')
const storageKey = 'skull-atlas-v1'

export function useAtlas() {
  const atlas = inject(key)
  if (!atlas) throw new Error('图谱组件需要在应用根节点内使用')
  return atlas
}

export function provideAtlas() {
  const state = createState(isMobile())
  const message = ref('')
  const startup = ref<'loading' | 'ready' | 'model-error' | 'webgl-error'>('loading')
  const request = new AbortController()
  const pointer = reactive({ x: 0, y: 0, overCanvas: false })
  const tooltip = computed(() => pointer.overCanvas && state.hover ? partById.get(state.hover) : null)
  let viewer: Viewer | undefined
  let toastTimer: ReturnType<typeof setTimeout>
  let hintTimer: ReturnType<typeof setTimeout>
  let jawFrame = 0
  let loadingFrame = 0

  function toast(text: string) {
    message.value = text
    clearTimeout(toastTimer)
    toastTimer = setTimeout(() => { message.value = '' }, 1900)
  }

  const afterLayout: AfterLayout = task => {
    nextTick(() => { if (viewer) task(viewer.rig) })
  }
  const panels = createPanels(state, afterLayout)
  let leaveDental: () => boolean = () => false
  const selection = createSelection(state, panels, afterLayout, toast,
    () => viewer?.rig.snapshot(), () => leaveDental())
  const modes = createModes(state, panels, selection, afterLayout, () => viewer?.rig.snapshot(), toast)
  leaveDental = modes.leaveDental
  const dialogs = useKeyboard(state, panels, selection, {
    ready: () => startup.value === 'ready', showAll: modes.showAll, front: () => preset('front'),
  })

  function preset(view: View) {
    panels.cancelSettle()
    state.hintGone = true
    afterLayout(rig => rig.preset(view))
  }
  function hover(id: string | null, x?: number, y?: number) {
    state.hover = id
    pointer.overCanvas = x !== undefined && y !== undefined
    if (pointer.overCanvas) {
      pointer.x = x!
      pointer.y = y!
    }
  }
  function rotate() {
    state.autoRotate = !state.autoRotate
    toast(state.autoRotate ? '已开启自动旋转' : '已关闭自动旋转')
  }
  function labels() {
    state.labelsAll = !state.labelsAll
    toast(state.labelsAll ? '已显示全部名称' : '已隐藏全部名称')
  }
  function setLight(values: Partial<Light>) {
    Object.assign(state.light, values)
    viewer?.touch()
    viewer?.lights.apply(state.light, state.renderMode)
    viewer?.invalidate()
  }
  function setRenderMode(mode: RenderMode) {
    if (state.renderMode === mode) return
    state.renderMode = mode
    setLight(presetLight(mode))
    toast(`已切换到${renderModes[mode]}`)
  }

  // 保留当前会话的兼容快照。启动时总是重新创建默认状态，不从存储恢复。
  function save() {
    const { spread, hidden, labelsAll, autoRotate, light, renderMode } = state
    try {
      localStorage.setItem(storageKey, JSON.stringify({
        spread, hidden: [...hidden], labelsAll, autoRotate, light, renderMode, v: 4,
      }))
    } catch { /* 浏览器禁用本地存储时仍可离线使用。 */ }
  }

  watch(() => [state.hidden, state.selected, state.hover, state.xray, state.spread, state.renderMode], () => viewer?.sync())
  watch(() => [state.labelsAll, state.focusId, state.autoRotate, state.sidebarOpen, state.sheetExpanded, state.lightOpen], () => viewer?.invalidate())
  watch(() => [state.hidden, state.spread, state.labelsAll, state.autoRotate, state.renderMode], save)
  watch(() => jawVisible(state), visible => {
    viewer?.jaw.visibilityChanged(visible)
    cancelAnimationFrame(jawFrame)
    jawFrame = requestAnimationFrame(() => viewer?.rig.reframe(240))
  }, { flush: 'post' })

  async function initViewer() {
    let buffers: ModelBuffers
    let bonePixels: Uint8Array
    try {
      [buffers, bonePixels] = await Promise.all([
        loadModelBuffers(request.signal),
        loadBoneTexturePixels(request.signal),
      ])
    } catch (error) {
      if (request.signal.aborted) return
      request.abort()
      startup.value = 'model-error'
      console.error('三维模型资源载入失败', error)
      return
    }
    if (request.signal.aborted) return
    try {
      viewer = createViewer(document.getElementById('stage')!, state, buffers, bonePixels, {
        select: selection.pick, hover, interact: panels.cancelSettle,
        background(touch) {
          if (!touch) selection.select(null)
          else if (state.selected && state.mobile) panels.closeInspector()
        },
      })
    } catch (error) {
      startup.value = 'webgl-error'
      console.error('三维图谱初始化失败', error)
      return
    }
    const { scene, rig, viewport, model, lights, jaw } = viewer
    // 保留本地验证脚本使用的兼容入口。应用内部由组件注入共享上下文。
    Object.assign(window, {
      __atlas: {
        scene, camera: rig.camera, controls: rig.controls, VIEWS: views, state,
        viewRegion: viewport.region, layout: viewport.layout, viewLayers, entries: model.entries,
        keyLight: lights.keyLight, scopeLight: lights.scopeLight, hemiLight: lights.hemiLight, rimLight: lights.rimLight, fillLight: lights.fillLight,
        applyLight: () => setLight({}), setRenderMode, setLight, reframe: rig.reframe, layer: modes.layer,
        syncA11y: () => nextTick(), __perf: viewer.perf,
      },
      __jawApply: (now = performance.now()) => jaw.update(now),
    })
    const part = new URLSearchParams(location.search).get('p')?.toUpperCase()
    if (part && partById.has(part) && !state.hidden.has(part)) {
      selection.select(part, false)
      afterLayout(camera => camera.focus(part, 0))
    }
    hintTimer = setTimeout(() => { state.hintGone = true }, 9000)
    // createViewer 已注册首帧渲染，待该帧提交后再让载入层淡出。
    loadingFrame = requestAnimationFrame(() => {
      startup.value = 'ready'
      document.documentElement.dataset.ready = '1'
    })
  }

  onMounted(() => {
    try { localStorage.removeItem(storageKey) } catch { /* 可选的本地存储 */ }
    // 首次绘制先展示载入界面，再解码模型并创建 WebGL 资源。
    loadingFrame = requestAnimationFrame(() => { loadingFrame = requestAnimationFrame(initViewer) })
  })

  onUnmounted(() => {
    request.abort()
    clearTimeout(toastTimer)
    clearTimeout(hintTimer)
    cancelAnimationFrame(jawFrame)
    cancelAnimationFrame(loadingFrame)
    viewer?.dispose()
    viewer = undefined
    Reflect.deleteProperty(window, '__atlas')
    Reflect.deleteProperty(window, '__jawApply')
    delete document.documentElement.dataset.ready
  })

  const atlas = {
    state, panels, selection, modes, dialogs, message, pointer, tooltip, startup, preset, hover, rotate, labels,
    setRenderMode, setLight, save, toast, get viewer() { return viewer },
  }
  provide(key, atlas)
  return atlas
}
