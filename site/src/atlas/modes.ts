import { computed } from 'vue'
import { defaultHidden, partById, parts, viewLayers } from '../model/parts.ts'
import { anyOrgansShown, muscleLevel, muscleSteps, organParts, organsShown, setMuscleStep, setOrgans } from '../model/tissue.ts'
import { dentalMode, hideExcept, isAllGroup, isOnlyGroup, type DentalMode, type SoloGroup } from '../model/visibility.ts'
import type { CameraSnapshot } from '../scene/camera'
import type { AtlasState } from './state'
import type { AfterLayout, Panels } from './panels'
import type { Selection } from './selection'

type Group = SoloGroup | 'teeth'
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
    if (notify) toast(`已恢复全部 ${parts.length} 件（骨骼 · 肌肉 · 牙齿 · 软组织）`)
  }

  function onlyGroup(group: SoloGroup) {
    if (isOnlyGroup(state.hidden, group)) return restore(group)
    remember(group)
    clear()
    const shown = parts.filter(p => p.group === group)
    state.hidden = hideExcept(shown.map(p => p.id))
    afterLayout(rig => rig.fit(520, true))
    toast(`仅看${group === 'muscle' ? '肌肉' : '软组织'}（${shown.length} 件）`)
  }

  function allGroup(group: SoloGroup) {
    const next = new Set(state.hidden)
    const shown = parts.filter(p => p.group === group)
    const hide = isAllGroup(next, group)
    for (const part of shown) {
      if (hide) next.add(part.id)
      else next.delete(part.id)
    }
    state.hidden = next
    toast(`${hide ? '已隐藏全部' : '已显示全部'}${group === 'muscle' ? '肌肉' : '软组织'}（${shown.length} 件）`)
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

  /** 肌肉 +：从深层到浅层补上一层肌肉，保留骨骼、牙齿与其他已显示分件。 */
  function addMuscle() {
    const level = muscleLevel(state.hidden)
    if (level >= muscleSteps.length) {
      toast(`全部 ${muscleSteps.length} 层肌肉已显示`)
      return
    }
    const step = muscleSteps[level]
    state.hidden = setMuscleStep(state.hidden, level, true)
    toast(`肌肉 ${level + 1}/${muscleSteps.length} · ${step.name}（${step.note}）`)
  }

  /** 肌肉 −：由浅入深收回最上面一层肌肉。 */
  function removeMuscle() {
    const level = muscleLevel(state.hidden)
    if (!level) {
      toast('已是骨骼底层，点 + 从深层肌开始叠加')
      return
    }
    const step = muscleSteps[level - 1]
    state.hidden = setMuscleStep(state.hidden, level - 1, false)
    toast(`肌肉 ${level - 1}/${muscleSteps.length} · 已隐藏${step.name}`)
  }

  /** 器官 +：显示眼球、鼻软骨、牙龈、外耳等五官软组织。 */
  function addOrgans() {
    if (organsShown(state.hidden)) {
      toast(`器官已全部显示（${organParts.length} 件）`)
      return
    }
    state.hidden = setOrgans(state.hidden, true)
    toast(`已显示器官（眼球、鼻软骨、牙龈等 ${organParts.length} 件）`)
  }

  /** 器官 −：隐藏全部五官软组织。 */
  function removeOrgans() {
    if (!anyOrgansShown(state.hidden)) {
      toast('器官目前未显示，点 + 显示')
      return
    }
    state.hidden = setOrgans(state.hidden, false)
    toast(`已隐藏器官（${organParts.length} 件）`)
  }

  return { dental, teeth, onlyGroup, allGroup, showAll, layer, choose, overview, addMuscle, removeMuscle, addOrgans, removeOrgans }
}
