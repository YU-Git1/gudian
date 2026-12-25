<script setup lang="ts">
import { computed, nextTick, onUnmounted, ref, useTemplateRef } from 'vue'
import { useAtlas } from '../atlas/useAtlas'
import Icon from '../components/Icon.vue'
import { matchingLayer, parts, viewLayers } from '../model/parts'
import { appVersion } from '../version'
import { closeOnBackdrop, deployedVersion } from './dialog'

const { dialogs, modes, state } = useAtlas()
const dialog = useTemplateRef<HTMLDialogElement>('dialog')
const closeButton = useTemplateRef<HTMLButtonElement>('close')
const version = ref(false)
const checking = ref(false)
const status = ref('')
const current = computed(() => matchingLayer(state.hidden, state.spread)?.id ?? '')
const shortcuts = { '05': '基础头骨', '15': '新增组织', '16': '左右对照' }
let controller: AbortController | undefined

async function open(showVersion: boolean) {
  version.value = showVersion
  status.value = ''
  await nextTick()
  if (!dialog.value) return
  if (!dialog.value.open) dialog.value.showModal()
  closeButton.value?.focus({ preventScroll: true })
  dialog.value.scrollTop = 0
}
function choose(id: string) {
  dialog.value?.close()
  modes.layer(id)
}
function navigate(page: 'help' | 'changes' | 'source' | 'overview') {
  dialog.value?.close()
  if (page === 'overview') modes.overview()
  else dialogs.showModal(page)
}

async function checkUpdate() {
  if (location.protocol === 'file:') {
    status.value = '离线文件无法检查更新，请在站点中打开。'
    return
  }
  checking.value = true
  status.value = '正在检查当前站点…'
  const request = new AbortController()
  controller = request
  const timer = setTimeout(() => request.abort(), 8000)
  try {
    const found = await deployedVersion(request.signal)
    status.value = found === appVersion ? '与当前站点版本一致' : `当前站点为 v${found}，刷新页面可载入。`
  } catch {
    status.value = '暂时无法检查更新，请稍后重试。'
  } finally {
    clearTimeout(timer)
    checking.value = false
  }
}

onUnmounted(() => controller?.abort())
defineExpose({ open })
</script>

<template>
  <dialog id="preferences" ref="dialog" aria-labelledby="dialogTitle" @click="closeOnBackdrop">
    <header class="pref-head">
      <h2 id="dialogTitle">{{ version ? '版本信息' : '设置' }}</h2>
      <button id="prefClose" ref="close" type="button" class="icon-btn" data-ico="close" aria-label="关闭"
        @click="dialog?.close()"><Icon name="close" /></button>
    </header>
    <div id="settingsPane" :hidden="version">
      <div class="pref-section">
        <div class="layer-caption"><b>视图层</b><span id="visibleCount">显示 {{ parts.length - state.hidden.size }} / {{ parts.length }}</span></div>
        <select id="layerSelect" :value="current" aria-label="选择模型视图层" @change="choose(($event.target as HTMLSelectElement).value)">
          <option value="" disabled>自定义显示</option>
          <option v-for="layer in viewLayers" :key="layer.id" :value="layer.id">{{ layer.id + '  ' + layer.name + '（' + layer.parts.length + '）' }}</option>
        </select>
        <div class="layer-shortcuts">
          <button v-for="id in ['05', '15', '16'] as const" :key="id" type="button" :data-layer="id"
            :aria-pressed="current === id" @click="choose(id)">{{ shortcuts[id] }}</button>
        </div>
        <p>左右以模型本人为准。第 16 层对照两侧轮廓，第 17 层对照鼻翼、鼻肌与颊脂肪。第 18 层露出眼球、鼻软骨和面部骨点。</p>
      </div>
      <button id="prefOverview" class="pref-row" @click="navigate('overview')">
        <i data-ico="layers"><Icon name="layers" /></i>图谱总览<i data-ico="next"><Icon name="next" /></i>
      </button>
      <button id="btnHelp" type="button" class="pref-row" @click="navigate('help')">
        <i data-ico="help"><Icon name="help" /></i>操作说明<i data-ico="next"><Icon name="next" /></i>
      </button>
      <button id="dataSource" class="pref-row" @click="navigate('source')">
        <i data-ico="layers"><Icon name="layers" /></i>数据来源<i data-ico="next"><Icon name="next" /></i>
      </button>
      <button id="prefVersion" class="pref-row" @click="open(true)">
        <i data-ico="infoCircle"><Icon name="infoCircle" /></i>版本信息<small>v{{ appVersion }}</small><i data-ico="next"><Icon name="next" /></i>
      </button>
    </div>
    <div id="versionPane" :hidden="!version">
      <div class="brand-mark" aria-hidden="true"><svg viewBox="0 0 24 24" aria-hidden="true"><use href="#skullLogo" /></svg></div>
      <strong>骨点</strong>
      <span>3D艺用解剖</span>
      <p class="app-version">v{{ appVersion }}</p>
      <output id="updateStatus" role="status">{{ status }}</output>
      <button id="checkUpdate" :disabled="checking" @click="checkUpdate">检查更新</button>
      <button id="versionLog" @click="navigate('changes')">更新日志</button>
    </div>
  </dialog>
</template>
