<script setup lang="ts">
import { nextTick, onMounted, onUnmounted, ref, shallowRef, useTemplateRef } from 'vue'
import { useAtlas } from '../atlas/useAtlas'
import Icon from '../components/Icon.vue'
import type { ImageFormat } from '../scene/capture'
import { closeOnBackdrop } from './dialog'

const atlas = useAtlas()
const dialog = useTemplateRef<HTMLDialogElement>('dialog')
const preview = useTemplateRef<HTMLImageElement>('preview')
const image = shallowRef<{ url: string; name: string; blob: Blob }>()
const format = ref<ImageFormat>('png')
const formats: { value: ImageFormat; label: string }[] = [
  { value: 'png', label: 'PNG' },
  { value: 'jpg', label: 'JPG' },
]
const formatMenu = ref(false)
const formatBox = useTemplateRef<HTMLDivElement>('formatBox')
const formatButton = useTemplateRef<HTMLButtonElement>('formatButton')
const placeholder = ref('')
const status = ref('')
const ready = ref(false)
const sharing = ref(false)
// 触屏（手机 / 平板）用「分享至微信 / 保存至相册」；桌面鼠标用「复制图片 / 保存图片」。
const coarse = ref(true)
let job = 0

function release() {
  job++
  if (image.value) URL.revokeObjectURL(image.value.url)
  image.value = undefined
  ready.value = sharing.value = false
  status.value = ''
}

function filename(ext: ImageFormat) {
  const stamp = new Date()
  const pad = (value: number) => String(value).padStart(2, '0')
  const date = [stamp.getFullYear(), stamp.getMonth() + 1, stamp.getDate()].map(pad).join('')
  const time = [stamp.getHours(), stamp.getMinutes(), stamp.getSeconds()].map(pad).join('')
  return `骨点-${date}-${time}.${ext}`
}

function formatLabel(value: ImageFormat) {
  return formats.find(item => item.value === value)?.label ?? 'PNG'
}

function closeFormatMenu(restoreFocus = false) {
  if (!formatMenu.value) return
  formatMenu.value = false
  if (restoreFocus) formatButton.value?.focus({ preventScroll: true })
}

function formatOptions() {
  return [...(formatBox.value?.querySelectorAll<HTMLButtonElement>('.share-format-menu [role="option"]') ?? [])]
}

async function openFormatMenu(focus: 'selected' | 'first' | 'last' | 'none' = 'selected') {
  formatMenu.value = true
  if (focus === 'none') return
  await nextTick()
  const options = formatOptions()
  if (!options.length) return
  const target = focus === 'first' ? options[0]
    : focus === 'last' ? options[options.length - 1]
    : options.find(item => item.dataset.value === format.value) ?? options[0]
  target.focus({ preventScroll: true })
}

function toggleFormatMenu() {
  if (formatMenu.value) closeFormatMenu()
  else openFormatMenu('none')
}

function selectFormat(value: ImageFormat) {
  const changed = format.value !== value
  format.value = value
  formatMenu.value = false
  formatButton.value?.focus({ preventScroll: true })
  if (changed) generate()
}

function formatButtonKeydown(event: KeyboardEvent) {
  if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
    event.preventDefault()
    if (!formatMenu.value) openFormatMenu(event.key === 'ArrowUp' ? 'last' : 'selected')
    else {
      const options = formatOptions()
      const current = options.indexOf(document.activeElement as HTMLButtonElement)
      const next = options[(current + (event.key === 'ArrowUp' ? -1 : 1) + options.length) % options.length]
      next?.focus({ preventScroll: true })
    }
  } else if (event.key === 'Escape' && formatMenu.value) {
    event.preventDefault()
    event.stopPropagation()
    closeFormatMenu(true)
  }
}

function formatMenuKeydown(event: KeyboardEvent) {
  const options = formatOptions()
  const current = options.indexOf(document.activeElement as HTMLButtonElement)
  const step = (offset: number) => {
    event.preventDefault()
    options[(current + offset + options.length) % options.length]?.focus({ preventScroll: true })
  }
  if (event.key === 'ArrowDown') step(1)
  else if (event.key === 'ArrowUp') step(-1)
  else if (event.key === 'Home') { event.preventDefault(); options[0]?.focus({ preventScroll: true }) }
  else if (event.key === 'End') { event.preventDefault(); options[options.length - 1]?.focus({ preventScroll: true }) }
  else if (event.key === 'Escape') {
    event.preventDefault()
    event.stopPropagation()
    closeFormatMenu(true)
  } else if (event.key === 'Tab') closeFormatMenu()
}

function formatFocusOut(event: FocusEvent) {
  const next = event.relatedTarget as Node | null
  if (next && formatBox.value?.contains(next)) return
  closeFormatMenu()
}

function onPointerDown(event: PointerEvent) {
  const target = event.target as Node | null
  if (formatMenu.value && target && !formatBox.value?.contains(target)) closeFormatMenu()
}

function cancel(event: Event) {
  if (!formatMenu.value) return
  event.preventDefault()
  closeFormatMenu(true)
}

async function generate() {
  release()
  const id = job
  const ext = format.value
  placeholder.value = '正在生成截图…'
  await nextTick()
  if (id !== job || !dialog.value?.open) return
  try {
    const blob = await atlas.viewer?.capture(ext)
    if (id !== job || !dialog.value?.open) return
    if (!blob || blob.type !== (ext === 'jpg' ? 'image/jpeg' : 'image/png')) throw new Error('图片编码失败')
    image.value = { name: filename(ext), url: URL.createObjectURL(blob), blob }
    await nextTick()
    await preview.value?.decode()
    if (id === job && dialog.value?.open) ready.value = true
  } catch {
    if (id === job && dialog.value?.open) placeholder.value = '截图生成失败，请关闭后重试。'
  }
}

function open(keyboard: boolean) {
  if (!dialog.value || dialog.value.open) return
  atlas.hover(null)
  coarse.value = window.matchMedia('(pointer: coarse)').matches
  format.value = 'png'
  formatMenu.value = false
  dialog.value.showModal()
  dialog.value.scrollTop = 0
  if (keyboard) document.getElementById('shareClose')?.focus({ preventScroll: true })
  else dialog.value.focus({ preventScroll: true })
  generate()
}

function close() {
  if (dialog.value?.open) return
  formatMenu.value = false
  release()
  document.getElementById('btnShot')?.focus({ preventScroll: true })
}

async function share() {
  const current = image.value
  if (!current || !ready.value) return
  const show = (message: string) => {
    if (current === image.value) status.value = message
  }
  const fallback = coarse.value ? '请先保存图片，再从微信发送。' : '请先保存图片，再发送给对方。'
  sharing.value = true
  try {
    const { name, blob } = current
    // 桌面端直接复制到剪贴板；触屏端优先调起系统分享面板发送到微信。
    if (coarse.value && typeof navigator.share === 'function' && typeof navigator.canShare === 'function' && window.File) {
      const data = { files: [new File([blob], name, { type: blob.type })] }
      if (navigator.canShare(data)) {
        show('请在系统分享菜单中选择微信。')
        await navigator.share(data)
        show('')
        return
      }
    }
    if (navigator.clipboard?.write && window.ClipboardItem) {
      await navigator.clipboard.write([new ClipboardItem({ [blob.type]: blob })])
      show(coarse.value ? '图片已复制，请到微信聊天中粘贴。' : '图片已复制，可粘贴到聊天或文档中。')
      return
    }
    show(fallback)
  } catch (error) {
    show(error instanceof Error && error.name === 'AbortError' ? '' : fallback)
  } finally {
    if (image.value === current) sharing.value = false
  }
}

function saveImage() {
  if (!image.value || !ready.value) return
  const link = document.createElement('a')
  link.href = image.value.url
  link.download = image.value.name
  dialog.value?.appendChild(link)
  link.click()
  link.remove()
  status.value = matchMedia('(pointer:coarse)').matches
    ? '若未存入相册，请长按预览图保存。' : '请在浏览器的下载列表中查看图片。'
}

onMounted(() => document.addEventListener('pointerdown', onPointerDown, true))
onUnmounted(() => {
  document.removeEventListener('pointerdown', onPointerDown, true)
  release()
})
defineExpose({ open })
</script>

<template>
  <dialog id="shareDialog" ref="dialog" @click="closeOnBackdrop" @close="close" @cancel="cancel" tabindex="-1" aria-labelledby="shareTitle">
    <header class="pref-head">
      <h2 id="shareTitle">截图分享</h2>
      <button type="button" class="icon-btn" id="shareClose" data-ico="close" aria-label="关闭截图分享" @click="dialog?.close()"><Icon name="close" /></button>
    </header>
    <div class="share-frame" :class="{ pro: atlas.state.renderMode === 'pro' }">
      <img id="shareImage" ref="preview" :src="image?.url" alt="当前模型的截图预览" :hidden="!ready">
      <span id="sharePlaceholder" role="status" :hidden="ready">{{ placeholder }}</span>
      <div class="share-format" ref="formatBox" @focusout="formatFocusOut">
        <button type="button" id="shareFormat" ref="formatButton" class="share-format-btn"
          aria-haspopup="listbox" :aria-expanded="formatMenu" aria-controls="shareFormatMenu"
          aria-label="图片格式" title="图片格式" @click="toggleFormatMenu" @keydown="formatButtonKeydown">
          <span>{{ formatLabel(format) }}</span>
          <svg viewBox="0 0 16 16" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="m4 6 4 4 4-4"/></svg>
        </button>
        <div v-if="formatMenu" id="shareFormatMenu" class="share-format-menu" role="listbox"
          aria-label="图片格式" @keydown="formatMenuKeydown">
          <button v-for="item in formats" :key="item.value" type="button" role="option"
            :data-value="item.value" :aria-selected="format === item.value" tabindex="-1"
            @click="selectFormat(item.value)">{{ item.label }}</button>
        </div>
      </div>
      <div class="share-actions">
        <button type="button" id="shareWechat" :disabled="!ready || sharing" @click="share">
          <svg v-if="coarse" class="wechat-mark" viewBox="0 0 24 24" aria-hidden="true" fill="currentColor" fill-rule="evenodd">
            <path d="M10 2C5 2 1 5.2 1 9.2c0 2.2 1.2 4.2 3.3 5.6l-.9 2.8 3.2-1.7q1.2.4 2.8.5a7 7 0 0 1-.2-1.6c0-3.8 3.6-6.9 8.1-6.9q.9 0 1.6.2C18.2 4.7 14.4 2 10 2ZM5.8 7a1.15 1.15 0 1 0 2.3 0 1.15 1.15 0 1 0-2.3 0Zm6.2 0a1.15 1.15 0 1 0 2.3 0A1.15 1.15 0 1 0 12 7Z"/>
            <path d="M16.7 8.7c-3.9 0-7 2.7-7 6 0 3.4 3.1 6.1 7 6.1q1.3 0 2.5-.4l2.8 1.5-.8-2.5a5.6 5.6 0 0 0 2.6-4.7c0-3.3-3.2-6-7.1-6ZM13.1 13a.96.96 0 1 0 1.92 0 .96.96 0 1 0-1.92 0Zm5.1 0a.96.96 0 1 0 1.92 0 .96.96 0 1 0-1.92 0Z"/>
          </svg>
          <svg v-else viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><rect x="8" y="8" width="12" height="12" rx="2.5"/><path d="M16 8V6.5A2.5 2.5 0 0 0 13.5 4h-7A2.5 2.5 0 0 0 4 6.5v7A2.5 2.5 0 0 0 6.5 16H8"/></svg>
          {{ coarse ? '分享至微信' : '复制图片' }}
        </button>
        <button type="button" id="shareSave" :disabled="!ready" @click="saveImage">
          <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><path d="m7 10 5 5 5-5"/><path d="M12 15V3"/></svg>
          {{ coarse ? '保存至相册' : '保存图片' }}
        </button>
      </div>
    </div>
    <output id="shareStatus" role="status" aria-live="polite">{{ status }}</output>
  </dialog>
</template>
