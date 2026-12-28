<script setup lang="ts">
export type IconName =
  'gear' | 'infoCircle' | 'undo' | 'panel' | 'angle' | 'orbit' | 'clip' | 'label' | 'eye' | 'eyeOff' | 'search' | 'close' | 'play' | 'pause' | 'prev' | 'next' | 'target' | 'rotate' | 'tag' | 'camera' | 'expand' | 'help' | 'menu' | 'layers' | 'solo' | 'ghost' | 'ghostOthers' | 'hideOthers' | 'reset' | 'keyboard' | 'zoom' | 'info' | 'sun' | 'plus' | 'minus'

defineProps<{ name: IconName }>()
</script>

<template>
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <template v-if="name === 'gear'"><path d="m12 2 8.66 5v10L12 22l-8.66-5V7Z"/><circle cx="12" cy="12" r="4.1"/></template>
    <template v-else-if="name === 'infoCircle'"><circle cx="12" cy="12" r="9.5"/><path d="M12 11v5m0-9v.3"/></template>
    <template v-else-if="name === 'undo'"><path d="M3.5 4.5v6h6M4 10a8.5 8.5 0 1 1 .8 6"/></template>
    <template v-else-if="name === 'panel'"><path d="M3 3h18v18H3zM9 3v18" stroke-linejoin="miter"/></template>
    <template v-else-if="name === 'angle'"><path d="m5 9 7 7 7-7"/></template>
    <template v-else-if="name === 'orbit'"><circle cx="12" cy="12" r="1.4"/><path d="M21.5 11.6a9.5 9.5 0 1 0-.6 3.7M18.4 9.9l3.1 2.2"/></template>
    <template v-else-if="name === 'clip'"><path d="M3 15V3h18v12M8.2 17.5 17 9M15.8 17.5 7 9"/><circle cx="6.5" cy="19" r="2.4"/><circle cx="17.5" cy="19" r="2.4"/></template>
    <template v-else-if="name === 'label'"><path stroke-linejoin="miter" d="M2 13 12.5 2.5H21V11L10.5 21.5Z"/><circle cx="16.8" cy="6.9" r=".85" stroke="none" fill="currentColor"/></template>
    <template v-else-if="name === 'eye'"><path d="M2.3 12S5.9 5.6 12 5.6 21.7 12 21.7 12 18.1 18.4 12 18.4 2.3 12 2.3 12Z"/><circle cx="12" cy="12" r="3"/></template>
    <template v-else-if="name === 'eyeOff'"><path d="M3.2 3.2l17.6 17.6"/><path d="M8.8 6.1c1-.3 2.1-.5 3.2-.5 6.1 0 9.7 6.4 9.7 6.4 0 0-1 2.1-3.2 3.9M5.1 7.5C3.5 9 2.3 12 2.3 12s3.6 6.4 9.7 6.4c1.5 0 2.9-.4 4.2-1"/><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2"/></template>
    <template v-else-if="name === 'search'"><circle cx="11" cy="11" r="7"/><path d="M20 20l-3.6-3.6"/></template>
    <template v-else-if="name === 'close'"><path d="M6 6l12 12M18 6L6 18"/></template>
    <template v-else-if="name === 'play'"><path d="M8 5.6v12.8l10.6-6.4z" fill="currentColor" stroke="none"/></template>
    <template v-else-if="name === 'pause'"><rect x="7" y="5.6" width="3.4" height="12.8" rx="1" fill="currentColor" stroke="none"/><rect x="13.6" y="5.6" width="3.4" height="12.8" rx="1" fill="currentColor" stroke="none"/></template>
    <template v-else-if="name === 'prev'"><path d="M14.5 6l-6 6 6 6"/></template>
    <template v-else-if="name === 'next'"><path d="M9.5 6l6 6-6 6"/></template>
    <template v-else-if="name === 'target'"><circle cx="12" cy="12" r="6.4"/><circle cx="12" cy="12" r="1.5" fill="currentColor" stroke="none"/><path d="M12 2.6v3.9M12 17.5v3.9M2.6 12h3.9M17.5 12h3.9"/></template>
    <template v-else-if="name === 'rotate'"><path d="M20 12a8 8 0 1 1-2.7-6"/><path d="M20 4.6V10h-5.4"/></template>
    <template v-else-if="name === 'tag'"><path d="M3.6 11.4V4.6a1 1 0 0 1 1-1h6.8l9 9a1.4 1.4 0 0 1 0 2l-6.4 6.4a1.4 1.4 0 0 1-2 0z"/><circle cx="8.1" cy="8.1" r="1.4" fill="currentColor" stroke="none"/></template>
    <template v-else-if="name === 'camera'"><path d="M3.5 8.6a2 2 0 0 1 2-2h1.9l1.4-2.1h6.4l1.4 2.1h1.9a2 2 0 0 1 2 2v8.9a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2z"/><circle cx="12" cy="13" r="3.5"/></template>
    <template v-else-if="name === 'expand'"><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/></template>
    <template v-else-if="name === 'help'"><circle cx="12" cy="12" r="9"/><path d="M9.5 9.4a2.5 2.5 0 1 1 3.7 2.2c-.8.5-1.2 1-1.2 1.9"/><circle cx="12" cy="16.8" r="1" fill="currentColor" stroke="none"/></template>
    <template v-else-if="name === 'menu'"><path d="M4 7h16M4 12h16M4 17h16"/></template>
    <template v-else-if="name === 'layers'"><path d="M12 3.4l9 4.8-9 4.8-9-4.8z"/><path d="M3.4 12.2L12 16.6l8.6-4.4M3.4 16l8.6 4.4 8.6-4.4"/></template>
    <template v-else-if="name === 'solo'"><rect x="4" y="4" width="16" height="16" rx="4.5"/><circle cx="12" cy="12" r="3" fill="currentColor" stroke="none"/></template>
    <template v-else-if="name === 'ghost'"><rect x="4" y="4" width="16" height="16" rx="4.5"/><path d="M7.6 16.2l4.2-8.4M12.2 16.2l4.2-8.4"/></template>
    <template v-else-if="name === 'ghostOthers'"><rect x="4" y="4" width="11" height="11" rx="3"/><path d="M9 20h8.5a2.5 2.5 0 0 0 2.5-2.5V9" stroke-dasharray="3 2.4"/></template>
    <template v-else-if="name === 'hideOthers'"><rect x="4" y="4" width="11" height="11" rx="3"/><path d="M9 20h8.5a2.5 2.5 0 0 0 2.5-2.5V9" stroke-dasharray="3 2.4"/><path d="M4.6 19.4L19.4 4.6"/></template>
    <template v-else-if="name === 'reset'"><circle cx="12" cy="12" r="9"/><path d="M15.6 8.4l-2.1 5.1-5.1 2.1 2.1-5.1z"/></template>
    <template v-else-if="name === 'keyboard'"><rect x="3" y="6" width="18" height="12" rx="2.5"/><path d="M7 10h.01M10.5 10h.01M14 10h.01M17.5 10h.01M8 14.2h8"/></template>
    <template v-else-if="name === 'zoom'"><circle cx="11" cy="11" r="7"/><path d="M20 20l-3.6-3.6M8 11h6M11 8v6"/></template>
    <template v-else-if="name === 'info'"><circle cx="12" cy="12" r="9"/><path d="M12 11v5.5"/><circle cx="12" cy="7.9" r="1" fill="currentColor" stroke="none"/></template>
    <template v-else-if="name === 'sun'"><circle cx="12" cy="12" r="4"/><path d="M12 2.6v2.5M12 18.9v2.5M2.6 12h2.5M18.9 12h2.5M5.3 5.3l1.8 1.8M16.9 16.9l1.8 1.8M18.7 5.3l-1.8 1.8M7.1 16.9l-1.8 1.8"/></template>
    <template v-else-if="name === 'plus'"><path d="M12 4v16M4 12h16"/></template>
    <template v-else-if="name === 'minus'"><path d="M6 12h12"/></template>
  </svg>
</template>
