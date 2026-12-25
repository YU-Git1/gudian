import { computed } from 'vue'
import { partById, parts, type Part } from '../model/parts.ts'
import { changeVisibility, hideExcept } from '../model/visibility.ts'
import type { AtlasState } from './state'
import type { AfterLayout, Panels } from './panels'

export function createSelection(
  state: AtlasState, panels: Panels, afterLayout: AfterLayout, toast: (message: string) => void,
) {
  const selected = computed(() => state.selected && partById.get(state.selected) || null)
  const isolated = computed(() => Boolean(state.selected && !state.hidden.has(state.selected) &&
    state.hidden.size === parts.length - 1))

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
    if (!next) return toast(`当前仅剩这一${group ? '组' : '件'}，可点「显示全部」`)
    if (!hide && items.some(p => !p.fdi)) state.spread = false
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
    state.spread = false
    state.hintGone = true
    state.hidden = hideExcept([part.id])
    if (state.hover !== part.id) state.hover = null
    afterLayout(rig => rig.fit(560, true))
    toast(`已独立显示「${part.zh}」`)
  }

  return { selected, isolated, select, pick, focus, toggleFocus, toggleXray, togglePart, toggleGroup, isolate }
}

export type Selection = ReturnType<typeof createSelection>
