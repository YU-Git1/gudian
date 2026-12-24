<script setup lang="ts">
import { computed } from 'vue'
import { useAtlas } from '../atlas/useAtlas'
import { adjacentParts, sideLabels } from '../model/catalog'
import { toothPosition, type Part } from '../model/parts'
import Icon from '../components/Icon.vue'
import GroupActions from '../components/GroupActions.vue'
import PartActions from './PartActions.vue'
import PartIdentity from './PartIdentity.vue'

const props = defineProps<{ part: Part }>()
const { panels, modes, selection } = useAtlas()
const { isolated } = selection
const neighbors = computed(() => adjacentParts(props.part))
const name = (part: Part) => part.fdi ? toothPosition(part.fdi) : part.zh
const unit = computed(() => props.part.fdi ? '颗' : '块')
</script>

<template>
  <div class="detail-top">
    <PartIdentity :part="part" />
    <span class="top-acts">
      <button class="icon-btn only-mobile" data-act="collapse" aria-label="收起详情" @click="panels.expandSheet(false)">
        <span class="ico-up"><Icon name="prev" /></span>
      </button>
      <button class="icon-btn" data-act="close" aria-label="取消选择" @click="selection.select(null)"><Icon name="close" /></button>
      <button class="icon-btn only-desktop" data-act="foldinsp" aria-label="收起详情" title="收起详情"
        @click="panels.closeInspector"><Icon name="next" /></button>
    </span>
  </div>
  <h2 class="part-name">{{ part.zh }}</h2>
  <p class="part-sub">{{ part.en }}<template v-if="part.added"> · 智齿（补建）</template><template v-else-if="part.la"> · <span class="la">{{ part.la }}</span></template></p>
  <PartActions />
  <p v-if="part.mat && !isolated" class="tissue-tip">若被其他组织遮挡，可点「透明其他」查看位置。</p>
  <div class="facts">
    <template v-if="part.fdi">
      <div class="fact"><span>位置</span><b>{{ part.jaw }}{{ sideLabels[part.side] }} · 第 {{ part.fdi % 10 }} 颗</b></div>
      <div class="fact"><span>俗称</span><b>{{ part.alias?.split(' ')[0] || '—' }}</b></div>
      <div class="fact"><span>FDI 编号</span><b>{{ part.fdi }}</b></div>
      <div class="fact"><span>模型来源</span><b>{{ part.added ? '智齿补建' : 'BodyParts3D' }}</b></div>
    </template>
    <div v-else class="fact"><span>体表位置</span><b>{{ part.surface || '—' }}</b></div>
    <div v-if="part.teeth" class="fact"><span>牙数</span><b>{{ part.teeth }} 颗</b></div>
  </div>
  <div v-if="part.teeth || part.fdi" class="inspector-dental">
    <div class="sec-title">牙列</div>
    <GroupActions group="teeth" />
  </div>
  <div class="sec-title">造型要点</div>
  <p class="desc">{{ part.desc }}</p>
  <div class="pager">
    <button data-act="prev" :data-id="neighbors.prev.id" :aria-label="'上一' + unit + ' · ' + neighbors.prev.zh"
      @click="modes.choose(neighbors.prev.id, true)"><Icon name="prev" /><span>{{ name(neighbors.prev) }}</span></button>
    <button data-act="next" :data-id="neighbors.next.id" :aria-label="'下一' + unit + ' · ' + neighbors.next.zh"
      @click="modes.choose(neighbors.next.id, true)"><span>{{ name(neighbors.next) }}</span><Icon name="next" /></button>
  </div>
</template>
