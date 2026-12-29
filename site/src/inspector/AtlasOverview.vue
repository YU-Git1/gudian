<script setup lang="ts">
import { useAtlas } from '../atlas/useAtlas'
import { categories } from '../model/catalog'
import { parts, viewLayers } from '../model/parts'
import Icon from '../components/Icon.vue'
import GroupActions from '../components/GroupActions.vue'
import ToothChart from './ToothChart.vue'

const { panels, preset } = useAtlas()
</script>

<template>
  <div class="ov-head">
    <h2 class="ov-title">图谱总览</h2>
    <button class="reset-view only-desktop" data-act="resetview" @click="preset('front')"><Icon name="reset" />复位视角</button>
    <button class="icon-btn only-desktop" data-act="foldinsp" aria-label="收起详情" title="收起详情" @click="panels.closeInspector">
      <Icon name="next" />
    </button>
    <button class="icon-btn only-mobile" data-act="closesheet" aria-label="收起总览" @click="panels.closeInspector">
      <Icon name="close" />
    </button>
  </div>
  <p class="ov-meta">头部模型 v2.4 · {{ parts.length }} 个分件 · {{ viewLayers.length }} 个视图层</p>
  <div class="ov-stats">
    <div v-for="category in categories" :key="category.id" class="stat">
      <b>{{ category.parts.length }}</b><span>{{ category.name }}</span>
    </div>
  </div>
  <div class="inspector-dental"><div class="sec-title">牙列</div><GroupActions group="teeth" /></div>
  <div class="inspector-muscle">
    <div class="sec-title">肌肉</div>
    <GroupActions group="muscle" />
  </div>
  <div class="inspector-organ">
    <div class="sec-title">器官</div>
    <GroupActions group="organ" />
  </div>
  <div class="inspector-soft">
    <div class="sec-title">软组织</div>
    <GroupActions group="soft" />
  </div>
  <ToothChart />
</template>
