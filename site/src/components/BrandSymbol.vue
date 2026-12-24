<script setup lang="ts">
import logoUrl from '../assets/icons/logo.svg'
</script>

<template>
  <svg width="0" height="0" style="position:absolute" aria-hidden="true">
    <defs>
      <clipPath id="logo-clip"><rect width="24" height="24" rx="6" /></clipPath>
      <g id="skullLogo" clip-path="url(#logo-clip)">
        <image :href="logoUrl" width="24" height="24" preserveAspectRatio="xMidYMid slice" />
      </g>
    </defs>
  </svg>
</template>
