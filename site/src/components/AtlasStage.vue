<script setup lang="ts">
import { useAtlas } from '../atlas/useAtlas'
import { toothPosition } from '../model/parts'
import StageToolbar from './StageToolbar.vue'
import PartLabels from './PartLabels.vue'
import JawDock from './JawDock.vue'

defineEmits<{ share: [keyboard: boolean] }>()
const atlas = useAtlas()
const { state, selection, message, pointer, tooltip } = atlas
</script>

<template>
  <main id="stage" class="stage" :class="state.renderMode">
    <canvas id="gl" aria-label="颅骨三维模型" style="background-color: transparent" :class="{ pick: tooltip }"></canvas>
    <div v-if="state.renderMode === 'pro' && state.light.kind === 'scope'" class="scope-vignette" aria-hidden="true"></div>
    <StageToolbar @share="$emit('share', $event)" />
    <PartLabels @select="selection.pick" />
    <div id="tip" class="tip" :hidden="!tooltip" :style="{ transform: `translate(${pointer.x}px, ${pointer.y}px)` }">
      <template v-if="tooltip">{{ tooltip.zh }}<span>{{ tooltip.fdi ? toothPosition(tooltip.fdi) + ' · FDI ' + tooltip.fdi : tooltip.en }}</span></template>
    </div>
    <div id="hint" class="hint" :class="{ gone: state.hintGone }">
      {{ state.mobile ? '单指旋转 · 双指缩放 · 点按分件' : '拖动旋转 · 滚轮缩放 · 右键平移' }}
    </div>
    <JawDock :state="state" @toggle="atlas.viewer?.jaw.toggle()" @change="atlas.viewer?.jaw.setAngle($event)" />
    <div id="toast" class="toast" :class="{ show: message }" role="status" aria-live="polite">{{ message }}</div>
  </main>
</template>
