<script setup lang="ts">
import { nextTick, useTemplateRef, watch } from 'vue'
import { useAtlas } from '../atlas/useAtlas'
import Icon from '../components/Icon.vue'
import { appVersion } from '../version'
import { closeOnBackdrop } from './dialog'

const { state, dialogs } = useAtlas()
const dialog = useTemplateRef<HTMLDialogElement>('dialog')
const closeButton = useTemplateRef<HTMLButtonElement>('close')

watch(() => state.sourceOpen, async open => {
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
  if (state.sourceOpen) dialogs.closeModal()
}
</script>

<template>
  <dialog id="sourceModal" ref="dialog" aria-labelledby="sourceTitle" @click="closeOnBackdrop" @close="onClose">
    <header class="pref-head">
      <h2 id="sourceTitle">数据来源</h2>
      <button id="sourceClose" ref="close" type="button" class="icon-btn" data-ico="close" aria-label="关闭数据来源" @click="dialogs.closeModal()">
        <Icon name="close" />
      </button>
    </header>
    <div class="source-body">
      <p class="source-lead">原始人体参考为 <b>22 岁日本男性</b>，取自 TARO 人体 MRI 与
        <a href="https://pmc.ncbi.nlm.nih.gov/articles/PMC2686534/" target="_blank" rel="noopener">BodyParts3D</a>
        解剖数据库。</p>
      <dl class="source-grid">
        <div><dt>年龄</dt><dd>22 岁</dd></div>
        <div><dt>性别</dt><dd>男性</dd></div>
        <div><dt>身高</dt><dd>172.8 cm</dd></div>
        <div><dt>体重</dt><dd>65 kg</dd></div>
      </dl>
      <p class="source-note">BodyParts3D 后续经教材与图谱修正，本模型为艺用重建，并非志愿者头骨复刻，仅供绘画与造型参考。</p>
      <p class="source-credit">骨点 v{{ appVersion }} · 模型 v2.4 · 改编自
        <a href="https://dbarchive.biosciencedbc.jp/en/bodyparts3d/download.html" target="_blank" rel="noopener">BodyParts3D</a>
        © The Database Center for Life Science ·
        <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noopener">CC BY 4.0</a></p>
    </div>
  </dialog>
</template>
