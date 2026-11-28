<script lang="ts" setup>
import { useThemeStore } from '@/store/modules/theme';

defineOptions({ name: 'WaveBg' });

const themeStore = useThemeStore();

function toggleThemeScheme() {
  themeStore.setThemeScheme(themeStore.darkMode ? 'light' : 'dark');
}
</script>

<template>
  <div class="wave-bg" :class="{ 'is-dark': themeStore.darkMode }">
    <!-- 1. 深浅主题柔光星云极光层 -->
    <div class="aurora aurora-primary"></div>
    <div class="aurora aurora-cyan"></div>
    <div class="aurora aurora-accent"></div>

    <!-- 2. 径向渐隐精密坐标点阵 -->
    <div class="coord-grid"></div>

    <!-- 3. 全屏响应式矢量星河波纹与边缘星图 -->
    <svg
      class="horizon-svg"
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 1200 900"
      preserveAspectRatio="xMidYMid slice"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id="ts-wave-grad-1" x1="0%" y1="0%" x2="100%" y2="0%">
          <stop offset="0%" stop-color="#2563EB" stop-opacity="0" />
          <stop offset="30%" stop-color="#2563EB" stop-opacity="0.22" />
          <stop offset="70%" stop-color="#06B6D4" stop-opacity="0.26" />
          <stop offset="100%" stop-color="#38BDF8" stop-opacity="0" />
        </linearGradient>
        <linearGradient id="ts-wave-grad-2" x1="0%" y1="0%" x2="100%" y2="0%">
          <stop offset="0%" stop-color="#06B6D4" stop-opacity="0" />
          <stop offset="45%" stop-color="#38BDF8" stop-opacity="0.24" />
          <stop offset="80%" stop-color="#1D4ED8" stop-opacity="0.18" />
          <stop offset="100%" stop-color="#2563EB" stop-opacity="0" />
        </linearGradient>
        <linearGradient id="ts-wave-fill" x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stop-color="#2563EB" stop-opacity="0.07" />
          <stop offset="100%" stop-color="#06B6D4" stop-opacity="0" />
        </linearGradient>
      </defs>

      <!-- 底部柔和星河光带 -->
      <path
        d="M -40 770 C 220 695 440 835 720 755 C 940 692 1080 735 1240 690 L 1240 920 L -40 920 Z"
        fill="url(#ts-wave-fill)"
      />
      <path
        class="wave-line-1"
        d="M -40 770 C 220 695 440 835 720 755 C 940 692 1080 735 1240 690"
        fill="none"
        stroke="url(#ts-wave-grad-1)"
        stroke-width="1.8"
      />
      <path
        class="wave-line-2"
        d="M -40 806 C 260 750 510 855 800 776 C 980 728 1105 764 1240 732"
        fill="none"
        stroke="url(#ts-wave-grad-2)"
        stroke-width="1.3"
        stroke-dasharray="8 8"
      />

      <!-- 左侧外围抽象北斗连线（大屏留白点缀） -->
      <g class="constellation" stroke="#2563EB" stroke-opacity="0.16" stroke-width="1.2" fill="none">
        <path d="M 78 245 L 146 210 L 198 258 L 164 334" />
        <circle cx="78" cy="245" r="2.8" fill="#38BDF8" fill-opacity="0.55" stroke="none" />
        <circle cx="146" cy="210" r="3.4" fill="#2563EB" fill-opacity="0.45" stroke="none" />
        <circle cx="198" cy="258" r="2.6" fill="#38BDF8" fill-opacity="0.48" stroke="none" />
        <circle cx="164" cy="334" r="2.4" fill="#2563EB" fill-opacity="0.38" stroke="none" />
      </g>

      <!-- 右侧外围抽象星轨连线 -->
      <g class="constellation" stroke="#06B6D4" stroke-opacity="0.18" stroke-width="1.2" fill="none">
        <path d="M 1038 228 L 1112 268 L 1076 348 L 1134 402" />
        <circle cx="1038" cy="228" r="3.2" fill="#06B6D4" fill-opacity="0.48" stroke="none" />
        <circle cx="1112" cy="268" r="2.8" fill="#2563EB" fill-opacity="0.45" stroke="none" />
        <circle cx="1076" cy="348" r="2.5" fill="#38BDF8" fill-opacity="0.5" stroke="none" />
        <circle cx="1134" cy="402" r="2.2" fill="#2563EB" fill-opacity="0.36" stroke="none" />
      </g>
    </svg>

    <!-- 4. 外围微光漂浮星尘 -->
    <div class="stars-layer">
      <span class="star s1"></span>
      <span class="star s2"></span>
      <span class="star s3"></span>
      <span class="star s4"></span>
      <span class="star s5"></span>
      <span class="star s6"></span>
    </div>

    <!-- 5. 右缘无缝羽化过渡层 -->
    <div class="edge-blend"></div>

    <!-- 6. 右上角精致星曜明暗主题快速切换浮珠 -->
    <button
      type="button"
      class="celestial-toggle"
      :title="themeStore.darkMode ? '切换浅色主题' : '切换深色主题'"
      @click="toggleThemeScheme"
    >
      <span class="celestial-core"></span>
    </button>
  </div>
</template>

<style lang="scss" scoped>
.wave-bg {
  position: absolute;
  inset: 0;
  overflow: hidden;
  pointer-events: none;
  background: linear-gradient(152deg, #f5f9ff 0%, #eaf2ff 48%, #edf8ff 100%);
  transition: background 0.45s ease;
}

.aurora {
  position: absolute;
  border-radius: 50%;
  filter: blur(72px);
  will-change: transform, opacity;
}

.aurora-primary {
  top: -14%;
  left: -10%;
  width: 56%;
  height: 56%;
  background: radial-gradient(circle, rgb(37 99 235 / 17%) 0%, rgb(37 99 235 / 0%) 70%);
  animation: auroraDriftA 18s ease-in-out infinite;
}

.aurora-cyan {
  right: -12%;
  bottom: -16%;
  width: 58%;
  height: 58%;
  background: radial-gradient(circle, rgb(6 182 212 / 18%) 0%, rgb(56 189 248 / 0%) 70%);
  animation: auroraDriftB 22s ease-in-out infinite;
}

.aurora-accent {
  top: 26%;
  right: 12%;
  width: 36%;
  height: 36%;
  background: radial-gradient(circle, rgb(var(--primary-color) / 11%) 0%, transparent 72%);
  animation: auroraPulse 14s ease-in-out infinite;
}

.coord-grid {
  position: absolute;
  inset: 0;
  background-image: radial-gradient(circle, rgb(37 99 235 / 17%) 1.1px, transparent 1.1px);
  background-size: 28px 28px;
  mask-image: radial-gradient(ellipse 82% 76% at 50% 48%, #000 32%, transparent 100%);
  -webkit-mask-image: radial-gradient(ellipse 82% 76% at 50% 48%, #000 32%, transparent 100%);
}

.horizon-svg {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
}

.wave-line-2 {
  animation: dashFlow 18s linear infinite;
}

.stars-layer {
  position: absolute;
  inset: 0;
}

.star {
  position: absolute;
  border-radius: 50%;
  background: radial-gradient(circle, #38bdf8 0%, rgb(37 99 235 / 0%) 72%);
  opacity: 0.45;
  animation: starTwinkle 5.2s ease-in-out infinite;
}

.s1 {
  top: 15%;
  left: 14%;
  width: 8px;
  height: 8px;
  animation-delay: 0s;
}
.s2 {
  top: 22%;
  right: 16%;
  width: 10px;
  height: 10px;
  animation-delay: -1.4s;
}
.s3 {
  bottom: 26%;
  left: 11%;
  width: 9px;
  height: 9px;
  animation-delay: -2.8s;
}
.s4 {
  bottom: 22%;
  right: 14%;
  width: 7px;
  height: 7px;
  animation-delay: -0.9s;
}
.s5 {
  top: 56%;
  left: 8%;
  width: 6px;
  height: 6px;
  animation-delay: -3.5s;
}
.s6 {
  top: 48%;
  right: 9%;
  width: 8px;
  height: 8px;
  animation-delay: -2.1s;
}

.edge-blend {
  position: absolute;
  inset: 0;
  pointer-events: none;
  background: linear-gradient(90deg, transparent 84%, rgb(255 255 255 / 68%) 100%);
}

.celestial-toggle {
  position: absolute;
  top: 26px;
  right: 26px;
  z-index: 100;
  display: flex;
  align-items: center;
  justify-content: center;
  width: 38px;
  height: 38px;
  padding: 0;
  cursor: pointer;
  pointer-events: auto;
  background: rgb(255 255 255 / 55%);
  border: 1px solid rgb(37 99 235 / 16%);
  border-radius: 50%;
  backdrop-filter: blur(8px);
  transition:
    transform 0.25s ease,
    box-shadow 0.3s ease,
    background-color 0.3s ease;

  &:hover {
    transform: scale(1.08);
    box-shadow: 0 0 22px rgb(37 99 235 / 26%);
  }
}

.celestial-core {
  position: relative;
  display: block;
  width: 16px;
  height: 16px;
  border-radius: 50%;
  background: linear-gradient(135deg, #2563eb 0%, #38bdf8 100%);
  box-shadow: 0 0 10px rgb(56 189 248 / 55%);
  transition: all 0.35s ease;
}

.wave-bg.is-dark,
.dark .wave-bg {
  background: linear-gradient(152deg, #060d1c 0%, #09142b 52%, #081123 100%);

  .edge-blend {
    background: linear-gradient(90deg, transparent 68%, rgb(9 17 34 / 72%) 90%, #091122 100%);
  }

  .aurora-primary {
    background: radial-gradient(circle, rgb(37 99 235 / 28%) 0%, rgb(14 56 184 / 0%) 70%);
  }

  .aurora-cyan {
    background: radial-gradient(circle, rgb(6 182 212 / 24%) 0%, rgb(56 189 248 / 0%) 70%);
  }

  .aurora-accent {
    background: radial-gradient(circle, rgb(56 189 248 / 16%) 0%, transparent 72%);
  }

  .coord-grid {
    background-image: radial-gradient(circle, rgb(96 165 250 / 22%) 1.1px, transparent 1.1px);
  }

  .celestial-toggle {
    background: rgb(15 23 42 / 58%);
    border-color: rgb(96 165 250 / 26%);

    &:hover {
      box-shadow: 0 0 24px rgb(56 189 248 / 38%);
    }
  }

  .celestial-core {
    background: linear-gradient(135deg, #7dd3fc 0%, #e0f2fe 100%);
    box-shadow:
      inset -5px -3px 0 0 #0a1733,
      0 0 12px rgb(125 211 252 / 55%);
  }
}

@keyframes auroraDriftA {
  0%,
  100% {
    transform: translate3d(0, 0, 0) scale(1);
  }
  50% {
    transform: translate3d(6%, 5%, 0) scale(1.08);
  }
}

@keyframes auroraDriftB {
  0%,
  100% {
    transform: translate3d(0, 0, 0) scale(1);
  }
  50% {
    transform: translate3d(-6%, -5%, 0) scale(1.07);
  }
}

@keyframes auroraPulse {
  0%,
  100% {
    opacity: 0.7;
    transform: scale(0.95);
  }
  50% {
    opacity: 1;
    transform: scale(1.08);
  }
}

@keyframes dashFlow {
  from {
    stroke-dashoffset: 64;
  }
  to {
    stroke-dashoffset: 0;
  }
}

@keyframes starTwinkle {
  0%,
  100% {
    opacity: 0.25;
    transform: translateY(0) scale(0.82);
  }
  50% {
    opacity: 0.85;
    transform: translateY(-6px) scale(1.18);
  }
}

@media (prefers-reduced-motion: reduce) {
  .aurora,
  .wave-line-2,
  .star {
    animation: none !important;
  }
}
</style>
