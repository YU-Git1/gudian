<script setup lang="ts">
import { nextTick, useTemplateRef, watch } from 'vue'
import { useAtlas } from '../atlas/useAtlas'
import Icon from '../components/Icon.vue'
import { closeOnBackdrop } from './dialog'

const { dialogs, state } = useAtlas()
const dialog = useTemplateRef<HTMLDialogElement>('dialog')
const closeButton = useTemplateRef<HTMLButtonElement>('close')
const instructions = [
  { icon: 'rotate', title: '视角', info: '拖动旋转，双指或滚轮缩放，右键拖动平移' },
  { icon: 'target', title: '聚焦', info: '双击骨块或牙齿放大，点「全局」返回' },
  { icon: 'panel', title: '目录', info: '点左上角按钮展开；手机可点左右或滑动列表切换分类' },
  { icon: 'eyeOff', title: '显隐', info: '点眼睛切换显示，点分件查看详情与独立显示' },
  { icon: 'ghost', title: '透明', info: '点「透明其他」透过颌骨观察选中牙齿的牙根' },
  { icon: 'layers', title: '牙齿', info: '切到「牙齿」可展开牙列、只看牙齿或查看空牙槽' },
  { icon: 'rotate', title: '下颌', info: '点选下颌骨，拖动滑杆或点播放模拟张合' },
  { icon: 'sun', title: '光影', info: '切换原色、彩色、专业模式；专业模式可调光位与内窥镜' },
] as const

watch(() => state.helpOpen, async open => {
  await nextTick()
  const el = dialog.value
  if (!el) return
  if (open) {
    if (!el.open) el.showModal()
    el.scrollTop = 0
    closeButton.value?.focus({ preventScroll: true })
  } else if (el.open) el.close()
})

function onClose() {
  if (state.helpOpen) dialogs.closeModal()
}
</script>

<template>
  <dialog id="helpModal" ref="dialog" aria-labelledby="helpTitle" @click="closeOnBackdrop" @close="onClose">
    <header class="pref-head">
      <h2 id="helpTitle">操作说明</h2>
      <button id="helpClose" ref="close" type="button" class="icon-btn" data-ico="close" aria-label="关闭操作说明" @click="dialogs.closeModal()">
        <Icon name="close" />
      </button>
    </header>
    <div class="help-body">
      <ul class="help-list">
        <li v-for="item in instructions" :key="item.title">
          <i :data-ico="item.icon"><Icon :name="item.icon" /></i><div><b>{{ item.title }}</b><span>{{ item.info }}</span></div>
        </li>
      </ul>
    </div>
  </dialog>
</template>
