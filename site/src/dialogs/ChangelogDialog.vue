<script setup lang="ts">
import { useAtlas } from '../atlas/useAtlas'
import Icon from '../components/Icon.vue'
import changes from './changes.json'

const { state, dialogs } = useAtlas()
</script>

<template>
  <div id="changelogModal" class="modal" :hidden="!state.changelogOpen" :inert="!state.changelogOpen"
    :aria-hidden="!state.changelogOpen" @click.self="dialogs.closeModal">
    <div class="modal-card" role="dialog" aria-modal="true" aria-labelledby="clTitle">
      <header class="modal-head">
        <h3 id="clTitle">更新日志</h3>
        <button id="clClose" class="icon-btn" data-ico="close" aria-label="关闭更新日志" @click="dialogs.closeModal"><Icon name="close" /></button>
      </header>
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
  </div>
</template>
