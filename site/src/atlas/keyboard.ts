import { nextTick, onMounted, onUnmounted } from 'vue'
import type { AtlasState } from './state'
import type { Panels } from './panels'
import type { Selection } from './selection'

interface Actions {
  ready: () => boolean
  showAll: () => void
  front: () => void
}

function trapFocus(event: KeyboardEvent, modal: HTMLElement) {
  const selector = 'button:not([disabled]),[href],input:not([disabled]),select,textarea,[tabindex]:not([tabindex="-1"])'
  const buttons = Array.from(modal.querySelectorAll<HTMLElement>(selector)).filter(el => el.getClientRects().length)
  const first = buttons[0], last = buttons.at(-1)
  if (!first || !last) return event.preventDefault()
  if (event.shiftKey && (document.activeElement === first || !modal.contains(document.activeElement))) {
    event.preventDefault()
    last.focus()
  } else if (!event.shiftKey && document.activeElement === last) {
    event.preventDefault()
    first.focus()
  }
}

export function useKeyboard(state: AtlasState, panels: Panels, selection: Selection, actions: Actions) {
  let previousFocus: HTMLElement | null = null

  function showModal(name: 'help' | 'source' | 'changes') {
    if (!state.helpOpen && !state.changelogOpen) previousFocus = document.activeElement as HTMLElement | null
    state.changelogOpen = name === 'changes'
    state.helpOpen = !state.changelogOpen
    nextTick(() => {
      const modal = document.getElementById(state.changelogOpen ? 'changelogModal' : 'helpModal')!
      modal.querySelector('button')?.focus({ preventScroll: true })
      if (name === 'source') modal.querySelector('.help-src')?.scrollIntoView({ block: 'start' })
      else modal.querySelector('.modal-card')!.scrollTop = 0
    })
  }

  function closeModal() {
    state.helpOpen = state.changelogOpen = false
    const target = previousFocus
    previousFocus = null
    nextTick(() => {
      const canRestore = target?.isConnected && !target.closest('[inert],[hidden],dialog:not([open])')
      const fallback = document.getElementById('viewToggle')
      const element = canRestore ? target : fallback
      element?.focus({ preventScroll: true })
    })
  }

  function onKey(event: KeyboardEvent) {
    if (!actions.ready() || event.defaultPrevented || document.querySelector('dialog[open]')) return
    const { key } = event
    if (state.changelogOpen || state.helpOpen) {
      if (key === 'Escape') {
        event.preventDefault()
        closeModal()
      }
      if (key === 'Tab') trapFocus(event, document.getElementById(state.changelogOpen ? 'changelogModal' : 'helpModal')!)
      return
    }
    const target = event.target as HTMLElement | null
    const editing = target?.matches?.('input,textarea,select') || target?.isContentEditable
    if (key === 'Escape') {
      if (state.lightOpen) panels.toggleLight(false)
      else if (state.sidebarOpen) panels.closeDrawer()
      else if (editing) target?.blur()
      else if (state.sheetOpen && !state.selected) panels.closeInspector()
      else if (state.selected) selection.select(null)
      else return
      event.preventDefault()
      return
    }
    if (editing || event.ctrlKey || event.metaKey || event.altKey || event.isComposing) return
    switch (key.toLowerCase()) {
      case 'f': selection.toggleFocus(); break
      case 'h': if (state.selected) selection.togglePart(state.selected); break
      case 'i': selection.isolate(); break
      case 'a': actions.showAll(); break
      case 'r': actions.front(); break
    }
  }

  onMounted(() => window.addEventListener('keydown', onKey))
  onUnmounted(() => window.removeEventListener('keydown', onKey))
  return { showModal, closeModal }
}
