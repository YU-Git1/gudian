<script setup lang="ts">
import { useTemplateRef } from 'vue'
import { provideAtlas } from './atlas/useAtlas'
import CatalogSidebar from './catalog/CatalogSidebar.vue'
import AtlasStage from './components/AtlasStage.vue'
import AtlasStartup from './components/AtlasStartup.vue'
import BrandSymbol from './components/BrandSymbol.vue'
import ChangelogDialog from './dialogs/ChangelogDialog.vue'
import HelpDialog from './dialogs/HelpDialog.vue'
import PreferencesDialog from './dialogs/PreferencesDialog.vue'
import ShareDialog from './dialogs/ShareDialog.vue'
import SourceDialog from './dialogs/SourceDialog.vue'
import PartInspector from './inspector/PartInspector.vue'
import LightPanel from './lighting/LightPanel.vue'

const atlas = provideAtlas()
const { state, panels, startup } = atlas
const preferences = useTemplateRef('preferences')
const share = useTemplateRef('share')
</script>

<template>
  <BrandSymbol />
  <AtlasStartup />
  <div id="app" :inert="startup !== 'ready' || state.helpOpen || state.sourceOpen || state.changelogOpen" :class="{
    'insp-collapsed': state.inspectorCollapsed,
    'side-collapsed': state.sideCollapsed,
    'color-atlas': state.renderMode === 'atlas',
    'light-open': state.lightOpen,
  }">
    <CatalogSidebar @settings="preferences?.open($event)" />
    <AtlasStage @share="share?.open($event)" />
    <PartInspector />
    <LightPanel :open="state.lightOpen" :light="state.light" :mode="state.renderMode"
      @close="panels.toggleLight(false)" @mode="atlas.setRenderMode" @update="atlas.setLight" @commit="atlas.save" />
    <div id="scrim" class="scrim" @click="panels.closeDrawer"></div>
  </div>
  <ShareDialog ref="share" />
  <PreferencesDialog ref="preferences" />
  <HelpDialog />
  <SourceDialog />
  <ChangelogDialog @back="preferences?.open(true)" />
</template>
