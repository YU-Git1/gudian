<script setup lang="ts">
import { onMounted, onUnmounted, ref } from 'vue'
import { useAtlas } from '../atlas/useAtlas'
import Icon from '../components/Icon.vue'

const { dialogs, state, preset, toast } = useAtlas()
const full = ref(false)
const instructions = [
  { icon: 'rotate', title: '视角', info: '拖动旋转，双指或滚轮缩放，右键拖动平移' },
  { icon: 'target', title: '聚焦', info: '双击骨块或牙齿放大，点「全局」返回' },
  { icon: 'panel', title: '目录', info: '点左上角按钮展开；左右滑动分类条或列表切换分类' },
  { icon: 'eyeOff', title: '显隐', info: '点眼睛切换显示，点分件查看详情与独立显示' },
  { icon: 'ghost', title: '透明', info: '点「透明其他」透过颌骨观察选中牙齿的牙根' },
  { icon: 'layers', title: '牙齿', info: '切到「牙齿」可展开牙列、只看牙齿或查看空牙槽' },
  { icon: 'rotate', title: '下颌', info: '点选下颌骨，拖动滑杆或点播放模拟张合' },
  { icon: 'sun', title: '光影', info: '切换原色、彩色、专业模式；专业模式可调光位与内窥镜' },
] as const

function fullscreenChanged() {
  full.value = !!document.fullscreenElement
}
async function toggleFullscreen() {
  dialogs.closeModal()
  try {
    if (document.fullscreenElement) await document.exitFullscreen()
    else await document.documentElement.requestFullscreen()
  } catch {
    toast('当前环境不支持全屏')
  }
}
onMounted(() => document.addEventListener('fullscreenchange', fullscreenChanged))
onUnmounted(() => document.removeEventListener('fullscreenchange', fullscreenChanged))
</script>

<template>
  <div id="helpModal" class="modal" :hidden="!state.helpOpen" :inert="!state.helpOpen"
    :aria-hidden="!state.helpOpen" @click.self="dialogs.closeModal">
    <div class="modal-card" role="dialog" aria-modal="true" aria-labelledby="helpTitle">
      <header class="modal-head">
        <h3 id="helpTitle">操作说明</h3>
        <button id="helpClose" class="icon-btn" data-ico="close" aria-label="关闭" @click="dialogs.closeModal"><Icon name="close" /></button>
      </header>
      <div class="help-actions">
        <button id="resetCamera" class="data-btn" @click="dialogs.closeModal(); preset('front')"><i data-ico="reset"><Icon name="reset" /></i>复位视角</button>
        <button id="btnFull" class="data-btn" @click="toggleFullscreen"><i data-ico="expand"><Icon name="expand" /></i>{{ full ? '退出全屏' : '全屏' }}</button>
      </div>
      <ul class="help-list">
        <li v-for="item in instructions" :key="item.title">
          <i :data-ico="item.icon"><Icon :name="item.icon" /></i><div><b>{{ item.title }}</b><span>{{ item.info }}</span></div>
        </li>
      </ul>
    </div>
  </div>
</template>
