<script setup lang="ts">
import { useAtlas } from '../atlas/useAtlas'
import Icon from '../components/Icon.vue'
import changes from './changes.json'

const { state, dialogs } = useAtlas()
const emit = defineEmits<{ back: [] }>()

function back() {
  dialogs.closeModal()
  emit('back')
}
</script>

<template>
  <section id="changelogModal" class="view-page" :hidden="!state.changelogOpen" :inert="!state.changelogOpen"
    :aria-hidden="!state.changelogOpen" role="dialog" aria-modal="true" aria-labelledby="clTitle">
    <header class="view-page-head">
      <button id="clBack" type="button" class="icon-btn" aria-label="返回版本信息" @click="back"><Icon name="prev" /></button>
      <h2 id="clTitle">更新日志</h2>
      <button id="clClose" type="button" class="icon-btn" aria-label="关闭更新日志" @click="dialogs.closeModal"><Icon name="close" /></button>
    </header>
    <div class="view-page-body">
      <ol class="cl-list">
        <li v-for="(entry, index) in changes" :key="entry.version" class="cl-item">
          <div class="cl-head">
            <b class="cl-ver">{{ entry.version }}</b><span v-if="index === 0" class="cl-now">当前</span>
            <span class="cl-date">{{ entry.date }}</span>
          </div>
          <ul><li v-for="note in entry.notes" :key="note">{{ note }}</li></ul>
        </li>
      </ol>
    </div>
  </section>
</template>
