<script setup lang="ts">
import { computed } from 'vue'
import { useAtlas } from '../atlas/useAtlas'
import { parts } from '../model/parts'
import {
  lastShownMuscleGroup, lastShownOrganGroup, muscleCount, muscleLevel, muscleSections, musclesShownCount,
  nextMuscleGroup, nextOrganGroup, organCount, organLevel, organSections, organsShownCount, setMuscleGroup,
  setOrganGroup,
} from '../model/tissue'
import Icon from './Icon.vue'
import ViewPicker from './ViewPicker.vue'

defineEmits<{ share: [keyboard: boolean] }>()
const { state, panels, modes, rotate, labels } = useAtlas()
const level = computed(() => muscleLevel(state.hidden))
const shownMuscles = computed(() => musclesShownCount(state.hidden))
const nextMuscle = computed(() => nextMuscleGroup(state.hidden))
const organShownLevel = computed(() => organLevel(state.hidden))
const organShownCount = computed(() => organsShownCount(state.hidden))
const nextOrgan = computed(() => nextOrganGroup(state.hidden))
const canAddMuscle = computed(() => nextMuscle.value !== null)
const muscleRemoval = computed(() => {
  const group = lastShownMuscleGroup(state.hidden)
  if (!group) return 'empty'
  return setMuscleGroup(state.hidden, muscleSections.indexOf(group), false).size === parts.length ? 'last' : 'ok'
})
const canRemoveMuscle = computed(() => muscleRemoval.value === 'ok')
const canAddOrgans = computed(() => nextOrgan.value !== null)
const organRemoval = computed(() => {
  const group = lastShownOrganGroup(state.hidden)
  if (!group) return 'empty'
  return setOrganGroup(state.hidden, organSections.indexOf(group), false).size === parts.length ? 'last' : 'ok'
})
const canRemoveOrgans = computed(() => organRemoval.value === 'ok')
const muscleHint = computed(() => {
  if (muscleRemoval.value === 'last') return '当前仅剩最后一组肌肉可见，至少保留一个可见分件'
  if (!nextMuscle.value) return `全部 ${muscleSections.length} 组（${muscleCount} 件）肌肉已显示`
  return `${level.value ? `已叠加 ${level.value}/${muscleSections.length} 组（${shownMuscles.value}/${muscleCount} 件）` : '从深层肌肉开始逐组添加，左右成对同步'}；点 + 添加「${nextMuscle.value.name}」`
})
const organHint = computed(() => {
  if (organRemoval.value === 'last') return '当前仅剩最后一组五官可见，至少保留一个可见分件'
  if (!nextOrgan.value) return `全部 ${organSections.length} 组（${organCount} 件）五官已显示`
  return `${organShownLevel.value ? `已显示 ${organShownLevel.value}/${organSections.length} 组（${organShownCount.value}/${organCount} 件）` : '从深层五官开始逐组添加，左右成对同步'}；点 + 添加「${nextOrgan.value.name}」`
})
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
        <div class="tissue-step organ-step" :title="organHint" :data-count="organShownLevel">
          <button id="btnOrgansUp" class="step-btn plus" type="button" aria-label="添加一组五官（左右成对）"
            :disabled="!canAddOrgans" @click="modes.addOrgans()"><i data-ico="plus"><Icon name="plus" /></i></button>
          <span class="step-label" aria-hidden="true">五官</span>
          <button id="btnOrgansDown" class="step-btn minus" type="button" aria-label="移除一组五官（左右成对）"
            :disabled="!canRemoveOrgans" @click="modes.removeOrgans()"><i data-ico="minus"><Icon name="minus" /></i></button>
        </div>
        <div class="tissue-step muscle-step" :title="muscleHint" :data-level="level">
          <button id="btnMuscleUp" class="step-btn plus" type="button" aria-label="添加一组肌肉（由深到浅，左右成对）"
            :disabled="!canAddMuscle" @click="modes.addMuscle()"><i data-ico="plus"><Icon name="plus" /></i></button>
          <span class="step-label" aria-hidden="true">肌肉</span>
          <button id="btnMuscleDown" class="step-btn minus" type="button" aria-label="减少一组肌肉（左右成对）"
            :disabled="!canRemoveMuscle" @click="modes.removeMuscle()"><i data-ico="minus"><Icon name="minus" /></i></button>
        </div>
      </div>
    </div>
  </div>
</template>
