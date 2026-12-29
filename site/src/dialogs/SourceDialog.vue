<script setup lang="ts">
import { useAtlas } from '../atlas/useAtlas'
import Icon from '../components/Icon.vue'
import { appVersion } from '../version'

const { state, dialogs } = useAtlas()
</script>

<template>
  <div id="sourceModal" class="modal" :hidden="!state.sourceOpen" :inert="!state.sourceOpen"
    :aria-hidden="!state.sourceOpen" @click.self="dialogs.closeModal">
    <div class="modal-card" role="dialog" aria-modal="true" aria-labelledby="sourceTitle">
      <header class="modal-head">
        <h3 id="sourceTitle">数据来源</h3>
        <button id="sourceClose" class="icon-btn" data-ico="close" aria-label="关闭数据来源" @click="dialogs.closeModal">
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
    </div>
  </div>
</template>
