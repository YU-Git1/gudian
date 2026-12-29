import { computed } from 'vue'
import { categoryOf, defaultHidden, partById, parts, viewLayers } from '../model/parts.ts'
import {
  lastShownMuscleGroup, lastShownOrganGroup, muscleCount, muscleLevel, muscleSections, muscleStepLabel,
  musclesShownCount, nextMuscleGroup, nextOrganGroup, organCount, organLevel, organSections, organsShownCount,
  setMuscleGroup, setOrganGroup,
} from '../model/tissue.ts'
import { dentalMode, hideExcept, isAllGroup, isOnlyGroup, type DentalMode, type SoloGroup } from '../model/visibility.ts'
import type { CameraSnapshot } from '../scene/camera'
import type { AtlasState } from './state'
import type { AfterLayout, Panels } from './panels'
import type { Selection } from './selection'

type Group = SoloGroup | 'teeth'
const soloNames: Record<SoloGroup, string> = { muscle: '肌肉', organ: '器官', soft: '软组织' }
interface Snapshot {
  hidden: Set<string>
  spread: boolean
  camera?: CameraSnapshot
  autoRotate: boolean
  selected: string | null
  xray: AtlasState['xray']
}

export function createModes(
  state: AtlasState, panels: Panels, selection: Selection, afterLayout: AfterLayout,
  snapshot: () => CameraSnapshot | undefined, toast: (message: string) => void,
) {
  const saved = new Map<Group, Snapshot>()
  const dental = computed(() => dentalMode(state.hidden, state.spread))

  function remember(group: Group) {
    saved.set(group, {
      hidden: new Set(state.hidden), spread: state.spread, camera: snapshot(),
      autoRotate: state.autoRotate, selected: state.selected, xray: state.xray,
    })
  }

  function clear() {
    state.hintGone = true
    state.hover = null
    panels.closeDrawer()
    panels.toggleLight(false, false)
    selection.select(null)
    // 每种展示模式都会设置自己的镜头，收起上一个详情栏的计时器不能覆盖它。
    panels.cancelSettle()
    state.xray = null
    state.focusId = null
    state.spread = false
  }

  function restore(group: Group) {
    const previous = saved.get(group)
    saved.delete(group)
    clear()
    state.hidden = previous?.hidden ?? defaultHidden()
    state.spread = previous?.spread ?? false
    state.autoRotate = previous?.autoRotate ?? false
    state.xray = previous?.xray ?? null
    if (previous?.selected && !state.hidden.has(previous.selected)) selection.select(previous.selected, false)
    panels.cancelSettle()
    afterLayout(rig => previous?.camera ? rig.restore(previous.camera) : rig.preset('third', 520))
    toast(previous ? '已恢复之前的显示' : '已恢复默认显示')
  }

  function showAll(notify = true) {
    saved.delete('teeth')
    clear()
    state.hidden = new Set()
    afterLayout(rig => rig.fit(520, true))
    if (notify) toast(`已恢复全部 ${parts.length} 件（骨骼 · 肌肉 · 牙齿 · 器官 · 软组织）`)
  }

  function onlyGroup(group: SoloGroup) {
    if (isOnlyGroup(state.hidden, group)) return restore(group)
    remember(group)
    clear()
    const shown = parts.filter(p => categoryOf(p) === group)
    state.hidden = hideExcept(shown.map(p => p.id))
    afterLayout(rig => rig.fit(520, true))
    toast(`仅看${soloNames[group]}（${shown.length} 件）`)
  }

  function allGroup(group: SoloGroup) {
    const next = new Set(state.hidden)
    const shown = parts.filter(p => categoryOf(p) === group)
    const hide = isAllGroup(next, group)
    for (const part of shown) {
      if (hide) next.add(part.id)
      else next.delete(part.id)
    }
    state.hidden = next
    toast(`${hide ? '已隐藏全部' : '已显示全部'}${soloNames[group]}（${shown.length} 件）`)
  }

  function teeth(mode: DentalMode) {
    if (mode === dental.value) return restore('teeth')
    // 两种牙列摆位共用进入前的快照，彼此切换时不能覆盖它。
    if (dental.value !== 'arch' && dental.value !== 'spread') remember('teeth')
    clear()
    state.hidden = hideExcept(parts.filter(p => p.fdi).map(p => p.id))
    state.spread = mode === 'spread'
    state.autoRotate = false
    afterLayout(rig => rig.preset(state.spread ? 'front' : 'oblique', 540))
    toast(state.spread ? '牙列已展开 · 点选任意一颗牙' : '32 颗恒牙 · 原位')
  }

  function layer(id: string) {
    const layer = viewLayers.find(item => item.id === id)
    if (!layer) return
    clear()
    panels.desktopInspector(false)
    if (state.sheetOpen) panels.closeInspector()
    panels.cancelSettle()
    state.hidden = hideExcept(layer.parts)
    const compareSides = id === '16' || id === '17'
    if (id === '15' || compareSides) {
      state.searchOpen = false
      state.query = ''
      state.filter = 'soft'
    }
    afterLayout(rig => compareSides ? rig.preset('front', 450) : rig.fit(420, true))
    toast(`${id} · ${layer.name} · ${layer.parts.length} 件`)
  }

  function choose(id: string, focus = false) {
    const part = partById.get(id)
    if (!part) return
    panels.closeDrawer()
    state.hintGone = true
    if (state.hidden.has(id)) {
      if (state.hidden.size === parts.length - 1) {
        selection.select(id)
        selection.isolate()
        selection.focus(id)
        return
      }
      const bone = part.group === 'cranium' || part.group === 'facial'
      if (bone && parts.every(p => !['cranium', 'facial'].includes(p.group) || state.hidden.has(p.id))) {
        showAll(false)
      } else selection.togglePart(id, false)
    }
    selection.pick(id, focus || Boolean(part.fdi && !state.spread))
  }

  function overview() {
    panels.closeDrawer()
    panels.toggleLight(false, false)
    selection.select(null)
    if (state.mobile) state.sheetOpen = state.sheetExpanded = true
    else state.inspectorCollapsed = false
    panels.cancelSettle()
    afterLayout(rig => rig.reframe(280))
  }

  /** 肌肉 +：由深到浅一次添加一整组肌肉（左右成对同步），提示具体添加了哪些肌肉。 */
  function addMuscle() {
    const group = nextMuscleGroup(state.hidden)
    if (!group) {
      toast(`全部 ${muscleSections.length} 组（${muscleCount} 件）肌肉已显示`)
      return
    }
    const names = group.steps.filter(step => step.ids.some(id => state.hidden.has(id))).map(muscleStepLabel)
    const next = setMuscleGroup(state.hidden, muscleSections.indexOf(group), true)
    state.hidden = next
    toast(`已添加「${group.name}」：${names.join('、')}（${muscleLevel(next)}/${muscleSections.length} 组 · ${musclesShownCount(next)}/${muscleCount} 件）`)
  }

  /** 肌肉 −：从最浅的一组开始整组收回（左右成对同步），提示具体移除了哪些肌肉。 */
  function removeMuscle() {
    const group = lastShownMuscleGroup(state.hidden)
    if (!group) {
      toast('已是骨骼底层，点 + 从深层肌开始叠加')
      return
    }
    const names = group.steps.filter(step => step.ids.some(id => !state.hidden.has(id))).map(muscleStepLabel)
    const next = setMuscleGroup(state.hidden, muscleSections.indexOf(group), false)
    state.hidden = next
    toast(`已移除「${group.name}」：${names.join('、')}（${muscleLevel(next)}/${muscleSections.length} 组 · ${musclesShownCount(next)}/${muscleCount} 件）`)
  }

  /** 器官 +：按由深到浅的顺序一次添加一组器官（对称结构左右一起添加）。 */
  function addOrgans() {
    const group = nextOrganGroup(state.hidden)
    if (!group) {
      toast(`全部 ${organSections.length} 组（${organCount} 件）器官已显示`)
      return
    }
    const names = group.ids.filter(id => state.hidden.has(id)).map(id => partById.get(id)!.zh)
    const next = setOrganGroup(state.hidden, organSections.indexOf(group), true)
    state.hidden = next
    toast(`已添加「${group.name}」：${names.join('、')}（${organLevel(next)}/${organSections.length} 组 · ${organsShownCount(next)}/${organCount} 件）`)
  }

  /** 器官 −：按添加的逆序整组收回器官（对称结构左右一起收回）。 */
  function removeOrgans() {
    const group = lastShownOrganGroup(state.hidden)
    if (!group) {
      toast('器官目前未显示，点 + 添加')
      return
    }
    const names = group.ids.filter(id => !state.hidden.has(id)).map(id => partById.get(id)!.zh)
    const next = setOrganGroup(state.hidden, organSections.indexOf(group), false)
    state.hidden = next
    toast(`已移除「${group.name}」：${names.join('、')}（${organLevel(next)}/${organSections.length} 组 · ${organsShownCount(next)}/${organCount} 件）`)
  }

  return { dental, teeth, onlyGroup, allGroup, showAll, layer, choose, overview, addMuscle, removeMuscle, addOrgans, removeOrgans }
}
