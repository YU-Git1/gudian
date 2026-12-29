import { computed } from 'vue'
import { partById, parts, type Part } from '../model/parts.ts'
import { changeVisibility, hideExcept } from '../model/visibility.ts'
import type { CameraSnapshot } from '../scene/camera'
import type { AtlasState } from './state'
import type { AfterLayout, Panels } from './panels'

interface IsolateSnapshot {
  hidden: Set<string>
  spread: boolean
  camera?: CameraSnapshot
  autoRotate: boolean
  xray: AtlasState['xray']
  selected: string | null
  focusId: string | null
}

export function createSelection(
  state: AtlasState, panels: Panels, afterLayout: AfterLayout, toast: (message: string) => void,
  snapshot?: () => CameraSnapshot | undefined, leaveDental?: () => boolean,
) {
  const selected = computed(() => state.selected && partById.get(state.selected) || null)
  let isolatedSaved: IsolateSnapshot | null = null
  let isolatedId: string | null = null
  // 先读取响应式状态，确保独立显示开始或恢复时都会重新计算（快照本身不是响应式对象）。
  const isolated = computed(() => Boolean(state.selected && !state.hidden.has(state.selected) &&
    state.hidden.size === parts.length - 1 && isolatedSaved))

  function select(id: string | null, openSheet = true) {
    if (id && !partById.has(id)) return
    if (id === state.selected && !id) return
    panels.toggleLight(false, false)
    if (state.selected !== id) {
      state.selected = id
      state.focusId = null
      if (!id) state.xray = null
    }
    panels.selectionChanged(!!id, openSheet)
  }

  function focus(id: string) {
    if (state.hidden.has(id)) toast('请先显示选中的分件')
    else afterLayout(rig => rig.focus(id))
  }

  function pick(id: string, forceFocus = false) {
    select(id)
    if (forceFocus || (state.renderMode !== 'atlas' && !state.spread)) focus(id)
  }

  function toggleFocus() {
    if (!state.selected) return
    if (state.focusId === state.selected) {
      panels.desktopInspector(false)
      afterLayout(rig => rig.fit(640, true))
    } else focus(state.selected)
  }

  function toggleXray(mode: 'self' | 'others') {
    if (!selected.value) return
    state.xray = state.xray === mode ? null : mode
    if (state.xray === 'self') toast(`已透明「${selected.value.zh}」`)
    else toast(state.xray ? '其他分件已透明' : '已恢复不透明')
  }

  function toggle(items: Part[], label: string, group: boolean, notify = true) {
    const ids = items.map(p => p.id)
    const hide = ids.every(id => !state.hidden.has(id))
    const next = changeVisibility(state.hidden, ids, hide)
    if (!next) return toast(`当前仅剩这一${group ? '组' : '件'}，至少保留一个可见分件`)
    // 展开牙列期间显示任意非牙齿分件时先退出牙列展开，牙齿回到原位。
    if (!hide && items.some(p => !p.fdi)) {
      if (leaveDental) leaveDental()
      else state.spread = false
    }
    state.hidden = next
    if (state.hover && next.has(state.hover)) state.hover = null
    const keepZoom = !group && items[0].fdi && !state.spread &&
      parts.some(p => (p.group === 'cranium' || p.group === 'facial') && !next.has(p.id)) &&
      parts.some(p => p.fdi && !next.has(p.id))
    afterLayout(rig => keepZoom ? rig.offset() : rig.fit(group ? 480 : 500, true))
    if (notify) toast(`已${hide ? '隐藏' : '显示'}「${label}」`)
  }

  function togglePart(id: string, notify = true) {
    const part = partById.get(id)
    if (part) toggle([part], part.zh, false, notify)
  }

  function toggleGroup(parts: Part[], label: string) {
    toggle(parts, label, true)
  }

  function isolate() {
    const part = selected.value
    if (!part) return
    // 独立显示期间切换分件时沿用首次保存的快照；只有在其它显隐状态下重新进入时才重新记录。
    const continuing = Boolean(isolatedSaved && isolatedId && state.hidden.size === parts.length - 1 &&
      !state.hidden.has(isolatedId))
    if (!continuing) {
      isolatedSaved = {
        hidden: new Set(state.hidden), spread: state.spread, camera: snapshot?.(),
        autoRotate: state.autoRotate, xray: state.xray, selected: state.selected,
        focusId: state.focusId,
      }
    }
    isolatedId = part.id
    state.spread = false
    state.hintGone = true
    state.hidden = hideExcept([part.id])
    if (state.hover !== part.id) state.hover = null
    afterLayout(rig => rig.fit(560, true))
    toast(`已独立显示「${part.zh}」`)
  }

  /** 退出独立显示并回到进入前的显示状态、选中与镜头；没有进入记录时返回 false。 */
  function restoreIsolated() {
    const previous = isolatedSaved
    if (!previous) return false
    isolatedSaved = null
    isolatedId = null
    state.hintGone = true
    state.hover = null
    state.hidden = new Set(previous.hidden)
    state.spread = previous.spread
    state.autoRotate = previous.autoRotate
    // 选中对象与详情面板回到进入前且与还原后的可见状态一致。
    const target = previous.selected && !state.hidden.has(previous.selected) ? previous.selected : null
    if (target !== state.selected) select(target, false)
    // 按进入前的选中项与还原后的显隐同步聚焦标记，不额外触发取景动画。
    state.focusId = previous.focusId && previous.focusId === target && !state.hidden.has(previous.focusId)
      ? previous.focusId : null
    state.xray = previous.xray
    panels.cancelSettle()
    afterLayout(rig => previous.camera ? rig.restore(previous.camera) : rig.preset('third', 520))
    toast('已恢复独立显示前的显示')
    return true
  }

  return {
    selected, isolated, select, pick, focus, toggleFocus, toggleXray, togglePart, toggleGroup, isolate, restoreIsolated,
  }
}

export type Selection = ReturnType<typeof createSelection>
