<script setup lang="ts">
import { useAtlas } from '../atlas/useAtlas'

const { startup } = useAtlas()
function reload() { location.reload() }
</script>

<template>
  <div v-if="startup === 'model-error' || startup === 'webgl-error'" class="startup-error">
    <p role="alert" v-if="startup === 'model-error'">模型文件加载失败，请检查网络连接或文件是否完整。</p>
    <p role="alert" v-else>无法启动三维视图，请确认浏览器已启用 WebGL 2。</p>
    <button type="button" @click="reload">重新加载</button>
  </div>
  <div v-else class="loading" role="status" aria-live="polite" aria-label="正在载入三维图谱">
    <div class="loading-badge" aria-hidden="true"><svg viewBox="0 0 24 24"><use href="#skullLogo" /></svg></div>
    <div class="loading-title">正在载入三维图谱<span class="loading-dots" aria-hidden="true"><i></i><i></i><i></i></span></div>
    <div class="loading-bar" aria-hidden="true"></div>
  </div>
</template>
