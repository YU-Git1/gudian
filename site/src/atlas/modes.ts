import { computed } from 'vue'
import { categories, categoryNames } from '../model/catalog.ts'
import { categoryOf, defaultHidden, partById, parts, viewLayers, type Category } from '../model/parts.ts'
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
/** 原「其他」分类拆出的三个组织分类，用于视图层切换时定位目录页签。 */
const softExtras = new Set<Category>(['fat', 'fascia', 'parotid'])
interface Snapshot {
  hidden: Set<string>
  spread: boolean
  camera?: CameraSnapshot
  autoRotate: boolean
  selected: string | null
  xray: AtlasState['xray']
  teethActive: DentalMode | null
}

export function createModes(
  state: AtlasState, panels: Panels, selection: Selection, afterLayout: AfterLayout,
  snapshot: () => CameraSnapshot | undefined, toast: (message: string) => void,
) {
  const saved = new Map<Group, Snapshot>()
  let teethActive: DentalMode | null = null
  const dental = computed(() => dentalMode(state.hidden, state.spread))

  function remember(group: Group) {
    saved.set(group, {
      hidden: new Set(state.hidden), spread: state.spread, camera: snapshot(),
      autoRotate: state.autoRotate, selected: state.selected, xray: state.xray,
      teethActive,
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
    teethActive = null
  }

  /** 退出牙列摆位（展开或仅看牙列）；牙齿回到解剖位置并丢弃原牙列模式快照。 */
  function leaveDental() {
    if (!state.spread && teethActive === null) return false
    state.spread = false
    teethActive = null
    saved.delete('teeth')
    return true
  }

  function restore(group: Group) {
    const previous = saved.get(group)
    saved.delete(group)
    clear()
    state.hidden = previous?.hidden ?? defaultHidden()
    state.spread = previous?.spread ?? false
    state.autoRotate = previous?.autoRotate ?? false
    state.xray = previous?.xray ?? null
    // 恢复分类时同步牙列模式标记，避免下次切换牙列覆盖最初保存的状态。
    const dentalActive = group === 'teeth' ? null : previous?.teethActive ?? null
    teethActive = dentalActive && dentalActive === dental.value ? dentalActive : null
    if (previous?.selected && !state.hidden.has(previous.selected)) selection.select(previous.selected, false)
    panels.cancelSettle()
    afterLayout(rig => previous?.camera ? rig.restore(previous.camera) : rig.preset('third', 520))
    toast(previous ? '已恢复之前的显示' : '已恢复默认显示')
  }

  function canRestore(group: Group) {
    return saved.has(group)
  }

  function showAll(notify = true) {
    saved.delete('teeth')
    clear()
    state.hidden = new Set()
    afterLayout(rig => rig.fit(520, true))
    if (notify) toast(`已恢复全部 ${parts.length} 件（${categories.map(category => category.name).join(' · ')}）`)
  }

  function onlyGroup(group: SoloGroup) {
    if (isOnlyGroup(state.hidden, group)) return restore(group)
    remember(group)
    clear()
    const shown = parts.filter(p => categoryOf(p) === group)
    state.hidden = hideExcept(shown.map(p => p.id))
    afterLayout(rig => rig.fit(520, true))
    toast(`仅看${categoryNames[group]}（${shown.length} 件）`)
  }

  /**
   * 分类批量显隐：
   * - 当前只剩该分类时，隐藏全部会清空画布，改为恢复进入前的显示；无快照时禁用并提示。
   * - 在展开牙列等牙列模式下显示非牙齿分类，会先退出牙列摆位并重新取景。
   */
  function allGroup(group: SoloGroup) {
    const shown = parts.filter(p => categoryOf(p) === group)
    if (isOnlyGroup(state.hidden, group)) {
      if (saved.has(group)) return restore(group)
      toast(`当前仅显示${categoryNames[group]}，至少保留一个可见分件`)
      return
    }
    const next = new Set(state.hidden)
    const hide = isAllGroup(next, group)
    for (const part of shown) {
      if (hide) next.add(part.id)
      else next.delete(part.id)
    }
    if (next.size === parts.length) {
      toast('至少保留一个可见分件')
      return
    }
    const leftDental = !hide && leaveDental()
    state.hidden = next
    if (leftDental) afterLayout(rig => rig.fit(520, true))
    toast(`${hide ? '已隐藏全部' : '已显示全部'}${categoryNames[group]}（${shown.length} 件）`)
  }

  function teeth(mode: DentalMode) {
    if (mode === dental.value) {
      teethActive = null
      return restore('teeth')
    }
    // 两种牙列摆位共用进入前的快照，彼此切换时不能覆盖它。
    const keep = teethActive !== null && saved.has('teeth')
    if (!keep) remember('teeth')
    clear()
    teethActive = mode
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
      const extra = layer.parts.map(partId => partById.get(partId)!).find(part => softExtras.has(categoryOf(part)))
      state.searchOpen = false
      state.query = ''
      state.filter = categoryOf(extra ?? partById.get(layer.parts[0])!)
    }
    afterLayout(rig => compareSides ? rig.preset('front', 450) : rig.fit(420, true))
    toast(`${id} · ${layer.name} · ${layer.parts.length} 件`)
  }

  /**
   * 目录、搜索、牙位图选中分件：
   * - 独立显示只剩一件时换件沿用同一次独立显示快照。
   * - 其他隐藏分件只补显自身，不再连带显示全部 175 件；展开牙列时补显非牙齿分件会先归位牙齿。
   */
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
      selection.togglePart(id, false)
    }
    selection.pick(id, focus || Boolean(part.fdi && !state.spread))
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
    const leftDental = leaveDental()
    state.hidden = next
    if (leftDental) afterLayout(rig => rig.fit(520, true))
    toast(`已添加「${group.name}」：${names.join('、')}（${muscleLevel(next)}/${muscleSections.length} 组 · ${musclesShownCount(next)}/${muscleCount} 件）`)
  }

  /** 肌肉 −：从最浅的一组开始整组收回（左右成对同步），提示具体移除了哪些肌肉。 */
  function removeMuscle() {
    const group = lastShownMuscleGroup(state.hidden)
    if (!group) {
      toast('已是骨骼底层，点 + 从深层肌开始叠加')
      return
    }
    const next = setMuscleGroup(state.hidden, muscleSections.indexOf(group), false)
    if (next.size === parts.length) {
      toast('当前仅剩最后一组肌肉可见，至少保留一个可见分件')
      return
    }
    const names = group.steps.filter(step => step.ids.some(id => !state.hidden.has(id))).map(muscleStepLabel)
    state.hidden = next
    toast(`已移除「${group.name}」：${names.join('、')}（${muscleLevel(next)}/${muscleSections.length} 组 · ${musclesShownCount(next)}/${muscleCount} 件）`)
  }

  /** 五官 +：按由深到浅的顺序一次添加一组五官（对称结构左右一起添加）。 */
  function addOrgans() {
    const group = nextOrganGroup(state.hidden)
    if (!group) {
      toast(`全部 ${organSections.length} 组（${organCount} 件）五官已显示`)
      return
    }
    const names = group.ids.filter(id => state.hidden.has(id)).map(id => partById.get(id)!.zh)
    const next = setOrganGroup(state.hidden, organSections.indexOf(group), true)
    const leftDental = leaveDental()
    state.hidden = next
    if (leftDental) afterLayout(rig => rig.fit(520, true))
    toast(`已添加「${group.name}」：${names.join('、')}（${organLevel(next)}/${organSections.length} 组 · ${organsShownCount(next)}/${organCount} 件）`)
  }

  /** 五官 −：按添加的逆序整组收回五官（对称结构左右一起收回）。 */
  function removeOrgans() {
    const group = lastShownOrganGroup(state.hidden)
    if (!group) {
      toast('五官目前未显示，点 + 添加')
      return
    }
    const next = setOrganGroup(state.hidden, organSections.indexOf(group), false)
    if (next.size === parts.length) {
      toast('当前仅剩最后一组五官可见，至少保留一个可见分件')
      return
    }
    const names = group.ids.filter(id => !state.hidden.has(id)).map(id => partById.get(id)!.zh)
    state.hidden = next
    toast(`已移除「${group.name}」：${names.join('、')}（${organLevel(next)}/${organSections.length} 组 · ${organsShownCount(next)}/${organCount} 件）`)
  }

  return {
    dental, teeth, onlyGroup, allGroup, showAll, layer, choose,
    addMuscle, removeMuscle, addOrgans, removeOrgans, canRestore, leaveDental,
  }
}
