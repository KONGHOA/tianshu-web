<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { useRouter } from 'vue-router';
import dayjs from 'dayjs';
import { useAppStore } from '@/store/modules/app';
import { useAuthStore } from '@/store/modules/auth';
import { useAuth } from '@/hooks/business/auth';
import { fetchGetHomeDashboard } from '@/service/api/governance';
import GlobalMetrics from './modules/components/GlobalMetrics.vue';
import DataPipeline from './modules/components/DataPipeline.vue';
import AssetDonut from './modules/components/AssetDonut.vue';
import QualityTrend from './modules/components/QualityTrend.vue';
import HotModelTags from './modules/components/HotModelTags.vue';
import LineageExplore from './modules/components/LineageExplore.vue';

defineOptions({
  name: 'Home'
});

const router = useRouter();
const appStore = useAppStore();
const authStore = useAuthStore();
const { hasAuth } = useAuth();

const gap = computed(() => (appStore.isMobile ? 0 : 16));
const displayName = computed(() => authStore.userInfo.user?.nickName || authStore.userInfo.user?.userName || '管理员');
const loading = ref(false);
const loadError = ref('');
const homeData = ref<Api.HomeDashboard.HomeResp | null>(null);
const lastUpdated = ref(dayjs().format('HH:mm:ss'));
const onlineRatioText = computed(() => {
  const m = homeData.value?.globalMetrics;
  return `${m?.onlineDatasources ?? 0}/${m?.activeDatasources ?? 0}`;
});

const canOverview = computed(() => hasAuth('governance:overview:list'));
const canIncident = computed(() => hasAuth('governance:incident:list'));

interface QuickActionItem {
  key: string;
  label: string;
  badge?: string;
  route: string;
  type?: 'primary' | 'warning' | 'info' | 'default';
}

const roleQuickActions = computed<QuickActionItem[]>(() => {
  const list: QuickActionItem[] = [];
  const brief = (homeData.value as any)?.roleBrief as { myOpenIncidents?: number } | undefined;
  const myInc = Number(brief?.myOpenIncidents || 0);
  const openInc = Number(homeData.value?.globalMetrics?.openIncidentCount || 0);

  if (canIncident.value) {
    list.push({
      key: 'my-incidents',
      label: myInc > 0 ? '指派给我的工单' : '问题整改工单',
      badge: myInc > 0 ? `${myInc}` : openInc > 0 ? `${openInc}` : undefined,
      route: myInc > 0 ? '/governance/incident?myTodoOnly=1' : '/governance/incident',
      type: myInc > 0 ? 'warning' : 'default'
    });
  }
  if (hasAuth('governance:classification:list')) {
    list.push({ key: 'cls', label: '数据分类分级', route: '/governance/classification', type: 'info' });
  }
  if (hasAuth('governance:overview:audit')) {
    list.push({ key: 'ops-audit', label: '八维运维审计', route: '/governance/overview?tab=audit', type: 'info' });
  }
  if (hasAuth('governance:lifecycle:list')) {
    list.push({ key: 'lifecycle', label: '生命周期与合规', route: '/governance/lifecycle', type: 'default' });
  }
  if (hasAuth('integration:job:list')) {
    list.push({ key: 'integration', label: '数据接入作业', route: '/integration/jobs', type: 'default' });
  }
  if (hasAuth('service:api:list')) {
    list.push({ key: 'service', label: '数据服务开发', route: '/service/studio', type: 'default' });
  }
  if (hasAuth('governance:catalog:list')) {
    list.push({ key: 'catalog', label: '资源目录超市', route: '/catalog/marketplace', type: 'default' });
  }
  return list.slice(0, 6);
});

async function loadHomeData() {
  loading.value = true;
  loadError.value = '';
  try {
    const { data, error } = await fetchGetHomeDashboard();
    if (!error && data) {
      homeData.value = data;
      lastUpdated.value = data.generatedAt || dayjs().format('HH:mm:ss');
    } else {
      loadError.value = '首页实时态势数据加载失败，请稍后重试';
    }
  } catch {
    loadError.value = '首页实时态势数据加载异常，请检查网络或服务状态';
  } finally {
    loading.value = false;
  }
}

onMounted(() => {
  loadHomeData();
});
</script>

<template>
  <NSpin :show="loading">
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
              <NTag size="small" type="info" :bordered="false">
                {{ homeData?.globalMetrics?.dcmmLabel || '实时真数' }}
              </NTag>
              <NTag
                v-if="canIncident && (homeData?.globalMetrics?.openIncidentCount || 0) > 0"
                size="small"
                type="warning"
                :bordered="false"
                class="cursor-pointer"
                @click="router.push('/governance/incident')"
              >
                待整改工单 {{ homeData?.globalMetrics?.openIncidentCount }}
              </NTag>
            </div>
            <div class="mt-2px text-13px text-slate-500 dark:text-slate-400">
              欢迎回来，{{ displayName }} · 全景呈现数据接入、处理、数据组织分类到开放服务的全链路真实运行态势
            </div>
          </div>
        </div>

        <div class="flex items-center gap-10px text-12px">
          <span class="inline-flex items-center gap-6px text-emerald-600 font-500 dark:text-emerald-400">
            <span class="h-7px w-7px rd-full bg-emerald-500"></span>
            {{ onlineRatioText }} 源在线
          </span>
          <span class="text-slate-400 tabular-nums">更新于 {{ lastUpdated }}</span>
          <NButton
            v-if="canOverview"
            size="small"
            type="primary"
            quaternary
            @click="router.push('/governance/overview')"
          >
            治理全景体检
          </NButton>
          <NButton size="small" quaternary :loading="loading" @click="loadHomeData">
            <template #icon>
              <SvgIcon icon="ph:arrows-clockwise" />
            </template>
            刷新
          </NButton>
        </div>
      </div>

      <!-- 角色感知待办与快捷入口条（仅展示当前账号已授权的直达模块，零 403/404 死链） -->
      <div
        v-if="roleQuickActions.length > 0"
        class="flex flex-wrap items-center gap-8px rd-10px border border-slate-200/75 bg-white px-16px py-10px dark:border-white/8 dark:bg-[#1c1c1e]"
      >
        <span class="mr-4px text-12px text-slate-500 font-600 dark:text-slate-400">快捷工作台</span>
        <NButton
          v-for="act in roleQuickActions"
          :key="act.key"
          size="tiny"
          secondary
          :type="act.type || 'default'"
          @click="router.push(act.route)"
        >
          {{ act.label }}
          <NTag v-if="act.badge" size="tiny" :bordered="false" type="warning" class="ml-4px">
            {{ act.badge }}
          </NTag>
        </NButton>
      </div>

      <NAlert v-if="loadError" type="error" :bordered="false" class="rd-10px">
        <div class="flex items-center justify-between gap-12px">
          <span>{{ loadError }}</span>
          <NButton size="tiny" type="error" secondary @click="loadHomeData">重试加载</NButton>
        </div>
      </NAlert>

      <!-- 1. 顶部 4 维核心资产指标（真数驱动 + 权限门控下钻） -->
      <GlobalMetrics :metrics="homeData?.globalMetrics || null" :loading="loading" />

      <!-- 2 & 3. 全流程链路图（16栏）与 资产分级占比（8栏） -->
      <NGrid :x-gap="gap" :y-gap="16" responsive="screen" item-responsive>
        <NGi span="24 s:24 m:16">
          <NCard :bordered="false" class="home-card h-full border border-slate-200/75 dark:border-white/8">
            <DataPipeline :node-metrics="homeData?.pipelineNodes || {}" />
          </NCard>
        </NGi>
        <NGi span="24 s:24 m:8">
          <NCard :bordered="false" class="home-card h-full border border-slate-200/75 dark:border-white/8">
            <AssetDonut :items="homeData?.assetDistribution || []" />
          </NCard>
        </NGi>
      </NGrid>

      <!-- 4. 下方数据治理深度看板三联（8 : 8 : 8） -->
      <NGrid :x-gap="gap" :y-gap="16" responsive="screen" item-responsive>
        <NGi span="24 s:24 m:8">
          <NCard :bordered="false" class="home-card h-full border border-slate-200/75 dark:border-white/8">
            <QualityTrend :trend-data="homeData?.qualityTrend || null" />
          </NCard>
        </NGi>
        <NGi span="24 s:24 m:8">
          <NCard :bordered="false" class="home-card h-full border border-slate-200/75 dark:border-white/8">
            <HotModelTags :items="homeData?.hotServices || []" />
          </NCard>
        </NGi>
        <NGi span="24 s:24 m:8">
          <NCard :bordered="false" class="home-card h-full border border-slate-200/75 dark:border-white/8">
            <LineageExplore :spotlight="homeData?.lineageSpotlight || null" />
          </NCard>
        </NGi>
      </NGrid>
    </NSpace>
  </NSpin>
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
