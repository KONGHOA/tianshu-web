<script setup lang="ts">
import { computed, ref } from 'vue';
import dayjs from 'dayjs';
import { useAppStore } from '@/store/modules/app';
import { useAuthStore } from '@/store/modules/auth';
import GlobalMetrics from './modules/components/GlobalMetrics.vue';
import DataPipeline from './modules/components/DataPipeline.vue';
import AssetDonut from './modules/components/AssetDonut.vue';
import QualityTrend from './modules/components/QualityTrend.vue';
import HotModelTags from './modules/components/HotModelTags.vue';
import LineageExplore from './modules/components/LineageExplore.vue';

const appStore = useAppStore();
const authStore = useAuthStore();

const gap = computed(() => (appStore.isMobile ? 0 : 16));
const displayName = computed(() => authStore.userInfo.user?.nickName || authStore.userInfo.user?.userName || '管理员');
const refreshKey = ref(0);
const lastUpdated = ref(dayjs().format('HH:mm:ss'));

function handleRefresh() {
  refreshKey.value += 1;
  lastUpdated.value = dayjs().format('HH:mm:ss');
}
</script>

<template>
  <NSpace vertical :size="16" class="min-h-full">
    <!-- 顶部天枢态势感知欢迎顶栏 -->
    <div
      class="flex flex-wrap items-center justify-between gap-12px rd-12px border border-slate-200/75 bg-white px-20px py-14px shadow-xs dark:border-white/8 dark:bg-[#1c1c1e]"
    >
      <div class="flex items-center gap-12px">
        <SystemLogo class="text-30px" />
        <div>
          <div class="flex flex-wrap items-center gap-8px">
            <span class="text-16px text-slate-800 font-700 dark:text-slate-100">天枢全生命周期数据治理态势感知</span>
            <NTag size="small" type="info" :bordered="false">实时运行</NTag>
          </div>
          <div class="mt-2px text-13px text-slate-500 dark:text-slate-400">
            欢迎回来，{{ displayName }} · 全景呈现数据接入、处理、四库组织到开放服务的全链路管控成效
          </div>
        </div>
      </div>

      <div class="flex items-center gap-12px text-12px">
        <span class="inline-flex items-center gap-6px text-emerald-600 font-500 dark:text-emerald-400">
          <span class="h-7px w-7px rd-full bg-emerald-500"></span>
          全引擎在线
        </span>
        <span class="text-slate-400 tabular-nums">更新于 {{ lastUpdated }}</span>
        <NButton size="small" quaternary @click="handleRefresh">
          <template #icon>
            <SvgIcon icon="ph:arrows-clockwise" />
          </template>
          刷新
        </NButton>
      </div>
    </div>

    <!-- 1. 顶部 4 维核心资产指标 -->
    <GlobalMetrics :key="refreshKey" />

    <!-- 2 & 3. 全流程链路图（16栏）与 资产分级占比（8栏） -->
    <NGrid :x-gap="gap" :y-gap="16" responsive="screen" item-responsive>
      <NGi span="24 s:24 m:16">
        <NCard :bordered="false" class="home-card h-full border border-slate-200/75 dark:border-white/8">
          <DataPipeline />
        </NCard>
      </NGi>
      <NGi span="24 s:24 m:8">
        <NCard :bordered="false" class="home-card h-full border border-slate-200/75 dark:border-white/8">
          <AssetDonut />
        </NCard>
      </NGi>
    </NGrid>

    <!-- 4. 下方数据治理深度看板三联（8 : 8 : 8） -->
    <NGrid :x-gap="gap" :y-gap="16" responsive="screen" item-responsive>
      <NGi span="24 s:24 m:8">
        <NCard :bordered="false" class="home-card h-full border border-slate-200/75 dark:border-white/8">
          <QualityTrend />
        </NCard>
      </NGi>
      <NGi span="24 s:24 m:8">
        <NCard :bordered="false" class="home-card h-full border border-slate-200/75 dark:border-white/8">
          <HotModelTags />
        </NCard>
      </NGi>
      <NGi span="24 s:24 m:8">
        <NCard :bordered="false" class="home-card h-full border border-slate-200/75 dark:border-white/8">
          <LineageExplore />
        </NCard>
      </NGi>
    </NGrid>
  </NSpace>
</template>

<style scoped>
.home-card {
  border-radius: 12px;
  box-shadow: 0 1px 2px rgb(15 23 42 / 4%);
  transition: box-shadow 0.25s ease;
}

.home-card:hover {
  box-shadow: 0 6px 18px rgb(15 23 42 / 7%);
}

:deep(.n-card__content) {
  height: 100%;
}
</style>
