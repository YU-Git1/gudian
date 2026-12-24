<script setup lang="ts">
import { useAtlas } from '../atlas/useAtlas'
import { partById } from '../model/parts'

const { state, modes } = useAtlas()
const labels = ['中切', '侧切', '尖牙', '一前磨', '二前磨', '一磨', '二磨', '智齿']
const jaws = [1, 2, 4, 3].map(code => ({
  label: ['', '右上', '左上', '左下', '右下'][code],
  teeth: labels.map((_, index) => partById.get('T' + (code * 10 + index + 1))!),
}))
</script>

<template>
  <div class="sec-title">牙位图 <small>本人左右 · 格内为本区第几颗</small></div>
  <div class="tooth-chart">
    <div class="tooth-row legend"><span></span><span v-for="label in labels" :key="label">{{ label }}</span></div>
    <div v-for="jaw in jaws" :key="jaw.label" class="tooth-row">
      <span>{{ jaw.label }}</span>
      <button v-for="(tooth, i) in jaw.teeth" :key="tooth.id" type="button" class="tooth-key"
        :class="{ muted: state.hidden.has(tooth.id) }" :data-tooth="tooth.id" :aria-pressed="state.selected === tooth.id"
        :aria-label="`${tooth.zh} 本区第${i + 1}颗 FDI ${tooth.fdi}${tooth.added ? ' 补建' : ''}`"
        :title="`${tooth.zh} · 本区第${i + 1}颗 · FDI ${tooth.fdi}${tooth.added ? ' · 补建' : ''}`"
        @click="modes.choose(tooth.id)">
        <svg viewBox="0 0 300 450" aria-hidden="true"><path :d="tooth.outline" /></svg>
        <span>{{ i + 1 }}</span>
      </button>
    </div>
  </div>
  <p class="teeth-note">行＝位置，列＝牙型：「右上 1」即右上中切牙。FDI 编号＝区号＋颗号，如右上1＝11、左下6＝36；末列 4 颗智齿为补建。</p>
</template>
