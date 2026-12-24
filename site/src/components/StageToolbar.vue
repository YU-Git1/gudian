<script setup lang="ts">
import { useAtlas } from '../atlas/useAtlas'
import Icon from './Icon.vue'
import ViewPicker from './ViewPicker.vue'

defineEmits<{ share: [keyboard: boolean] }>()
const { state, panels, modes, rotate, labels, preset } = useAtlas()
</script>

<template>
  <div class="stage-top">
    <div class="lead">
      <button id="stageOverview" type="button" class="lead-brand" aria-label="骨点，打开图谱总览" title="图谱总览" @click="modes.overview">
        <svg viewBox="0 0 24 24" aria-hidden="true"><use href="#skullLogo" /></svg>
        <span>骨点</span>
      </button>
      <button id="menuBtn" type="button" class="menu-btn" :aria-label="state.mobile ? '打开解剖目录' : '展开解剖目录'"
        title="打开解剖目录" aria-controls="sidebar" :aria-expanded="state.mobile ? state.sidebarOpen : !state.sideCollapsed"
        @click="panels.openSidebar"><i data-ico="panel"><Icon name="panel" /></i></button>
    </div>
    <ViewPicker />
    <div class="stage-tools" role="group" aria-label="工具">
      <button id="btnRotate" class="tool-btn" aria-label="自动旋转" :aria-pressed="state.autoRotate" @click="rotate">
        <i data-ico="orbit"><Icon name="orbit" /></i>
      </button>
      <button id="btnLight" class="tool-btn" aria-label="光影" :aria-pressed="state.lightOpen" aria-controls="lightPanel"
        @click="panels.toggleLight()"><i data-ico="sun"><Icon name="sun" /></i></button>
      <button id="btnLabels" class="tool-btn" aria-label="注释信息" :aria-pressed="state.labelsAll" @click="labels">
        <i data-ico="label"><Icon name="label" /></i>
      </button>
      <button id="btnShot" class="tool-btn" aria-label="截图分享" aria-haspopup="dialog" aria-controls="shareDialog"
        @click="$emit('share', !$event.detail)"><i data-ico="clip"><Icon name="clip" /></i></button>
      <button id="btnResetView" class="tool-btn" aria-label="复位视角" @click="preset(state.spread ? 'front' : 'third')">
        <i data-ico="target"><Icon name="target" /></i>
      </button>
    </div>
  </div>
</template>
