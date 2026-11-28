<script lang="ts" setup>
import { useId } from 'vue';

defineOptions({ name: 'SystemLogo' });

const uid = useId();
const ringGradId = `tianshu-ring-${uid}`;
const starGradId = `tianshu-star-${uid}`;
</script>

<template>
  <svg
    xmlns="http://www.w3.org/2000/svg"
    viewBox="0 0 64 64"
    width="1em"
    height="1em"
    class="inline-block shrink-0"
    aria-label="天枢大数据治理平台 Logo"
  >
    <defs>
      <linearGradient :id="ringGradId" x1="10" y1="8" x2="54" y2="56" gradientUnits="userSpaceOnUse">
        <stop offset="0%" stop-color="#0E38B8" />
        <stop offset="55%" stop-color="#2563EB" />
        <stop offset="100%" stop-color="#06B6D4" />
      </linearGradient>
      <linearGradient :id="starGradId" x1="16" y1="16" x2="48" y2="48" gradientUnits="userSpaceOnUse">
        <stop offset="0%" stop-color="#2563EB" />
        <stop offset="100%" stop-color="#38BDF8" />
      </linearGradient>
    </defs>
    <path
      d="M 46.8 15.5 L 35.6 9.1 Q 32 7 28.4 9.1 L 14.0 17.4 Q 10.35 19.5 10.35 23.7 L 10.35 38.2"
      fill="none"
      :stroke="`url(#${ringGradId})`"
      stroke-width="4.8"
      stroke-linecap="round"
      stroke-linejoin="round"
    />
    <path
      d="M 17.2 48.5 L 28.4 54.9 Q 32 57 35.6 54.9 L 50.0 46.6 Q 53.65 44.5 53.65 40.3 L 53.65 25.8"
      fill="none"
      :stroke="`url(#${ringGradId})`"
      stroke-width="4.8"
      stroke-linecap="round"
      stroke-linejoin="round"
    />
    <circle cx="53.65" cy="19.5" r="3.6" fill="#38BDF8" />
    <circle cx="10.35" cy="44.5" r="3.2" fill="#0E38B8" fill-opacity="0.88" />
    <path
      d="M 32 15.2 C 33.5 25.9 38.1 30.5 48.8 32 C 38.1 33.5 33.5 38.1 32 48.8 C 30.5 38.1 25.9 33.5 15.2 32 C 25.9 30.5 30.5 25.9 32 15.2 Z"
      :fill="`url(#${starGradId})`"
    />
    <circle cx="32" cy="32" r="3.2" fill="#FFFFFF" />
  </svg>
</template>

<style scoped></style>
