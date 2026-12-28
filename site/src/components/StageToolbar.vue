<script setup lang="ts">
import { computed } from 'vue'
import { useAtlas } from '../atlas/useAtlas'
import { anyOrgansShown, muscleLevel, muscleSteps, organsShown } from '../model/tissue'
import Icon from './Icon.vue'
import ViewPicker from './ViewPicker.vue'

defineEmits<{ share: [keyboard: boolean] }>()
const { state, panels, modes, rotate, labels } = useAtlas()
const level = computed(() => muscleLevel(state.hidden))
const organs = computed(() => organsShown(state.hidden))
const canRemoveOrgans = computed(() => anyOrgansShown(state.hidden))
const muscleHint = computed(() => level.value
  ? `已叠加 ${level.value}/${muscleSteps.length} 层：${muscleSteps[level.value - 1].name}`
  : '从深层肌肉开始，逐层叠加到浅层')
const organHint = computed(() => organs.value ? '全部器官已显示，点 − 隐藏' : '点 + 显示眼球、鼻软骨、牙龈等器官')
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
    <div class="stage-tools">
      <div class="tool-stack" role="group" aria-label="工具">
        <button id="btnLight" class="tool-btn" aria-label="光影" :aria-pressed="state.lightOpen" aria-controls="lightPanel"
          @click="panels.toggleLight()"><i data-ico="sun"><Icon name="sun" /></i></button>
        <button id="btnLabels" class="tool-btn" aria-label="注释信息" :aria-pressed="state.labelsAll" @click="labels">
          <i data-ico="label"><Icon name="label" /></i>
        </button>
        <button id="btnRotate" class="tool-btn" aria-label="自动旋转" :aria-pressed="state.autoRotate" @click="rotate">
          <i data-ico="orbit"><Icon name="orbit" /></i>
        </button>
        <button id="btnShot" class="tool-btn" aria-label="截图分享" aria-haspopup="dialog" aria-controls="shareDialog"
          @click="$emit('share', !$event.detail)"><i data-ico="clip"><Icon name="clip" /></i></button>
      </div>
      <div class="tissue-tools" role="group" aria-label="组织叠加">
        <div class="tissue-step muscle-step" :title="muscleHint" :data-level="level">
          <button id="btnMuscleUp" class="step-btn plus" type="button" aria-label="添加一层肌肉（由深到浅）"
            @click="modes.addMuscle()"><i data-ico="plus"><Icon name="plus" /></i></button>
          <span class="step-label" aria-hidden="true">肌肉</span>
          <button id="btnMuscleDown" class="step-btn minus" type="button" aria-label="减少一层肌肉"
            :disabled="level === 0" @click="modes.removeMuscle()"><i data-ico="minus"><Icon name="minus" /></i></button>
        </div>
        <div class="tissue-step organ-step" :title="organHint" :data-shown="organs">
          <button id="btnOrgansUp" class="step-btn plus" type="button" aria-label="显示器官（眼球、鼻软骨等）"
            @click="modes.addOrgans()"><i data-ico="plus"><Icon name="plus" /></i></button>
          <span class="step-label" aria-hidden="true">器官</span>
          <button id="btnOrgansDown" class="step-btn minus" type="button" aria-label="隐藏器官（眼球、鼻软骨等）"
            :disabled="!canRemoveOrgans" @click="modes.removeOrgans()"><i data-ico="minus"><Icon name="minus" /></i></button>
        </div>
      </div>
    </div>
  </div>
</template>
