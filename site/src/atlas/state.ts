import { reactive } from 'vue'
import { defaultLight, type Light, type RenderMode } from '../lighting/light.ts'
import { defaultHidden, type Category } from '../model/parts.ts'
import type { View } from '../scene/views'

export interface AtlasState {
  hidden: Set<string>
  selected: string | null
  hover: string | null
  focusId: string | null
  spread: boolean
  filter: Category
  labelsAll: boolean
  autoRotate: boolean
  xray: 'self' | 'others' | null
  light: Light
  renderMode: RenderMode
  view: View | null
  mobile: boolean
  sheetOpen: boolean
  sheetExpanded: boolean
  sidebarOpen: boolean
  sideCollapsed: boolean
  inspectorCollapsed: boolean
  helpOpen: boolean
  sourceOpen: boolean
  changelogOpen: boolean
  lightOpen: boolean
  hintGone: boolean
  searchOpen: boolean
  query: string
  jawAngle: number
  jawPlaying: boolean
}

export const isMobile = () => window.matchMedia('(max-width: 1023px)').matches

export function createState(mobile: boolean): AtlasState {
  return reactive<AtlasState>({
    hidden: defaultHidden(),
    selected: null,
    hover: null,
    focusId: null,
    spread: false,
    filter: 'bone',
    labelsAll: false,
    autoRotate: false,
    xray: null,
    light: { ...defaultLight },
    renderMode: 'bone',
    view: 'third',
    mobile,
    sheetOpen: false,
    sheetExpanded: false,
    sidebarOpen: false,
    sideCollapsed: false,
    inspectorCollapsed: true,
    helpOpen: false,
    sourceOpen: false,
    changelogOpen: false,
    lightOpen: false,
    hintGone: false,
    searchOpen: false,
    query: '',
    jawAngle: 0,
    jawPlaying: false,
  })
}
