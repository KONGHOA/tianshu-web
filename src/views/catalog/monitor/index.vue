<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue';
import { useRouter } from 'vue-router';
import { fetchGetCatalogMonitorOverview, fetchRefreshCatalogHealth } from '@/service/api/governance';
import { useAuth } from '@/hooks/business/auth';
import { type ECOption, useEcharts } from '@/hooks/common/echarts';
import { useThemeStore } from '@/store/modules/theme';
import CatalogResourceDetailDrawer from '../components/resource-detail-drawer.vue';

defineOptions({ name: 'CatalogMonitor' });

const router = useRouter();
const themeStore = useThemeStore();
const { hasAuth } = useAuth();

const loading = ref(false);
const scanning = ref(false);
const trendDays = ref<7 | 30 | 90>(30);
const queueTab = ref<'drift' | 'applies'>('drift');
const overview = ref<Api.GovernanceCatalog.CatalogMonitorOverview | null>(null);

const detailVisible = ref(false);
const activeResourceId = ref<CommonType.IdType | null>(null);

const canScanDrift = computed(() => hasAuth(['governance:catalog:edit', 'governance:catalog:monitor']));

const { domRef: trendChartRef, updateOptions: updateTrendChart } = useEcharts(() => ({}) as ECOption);
const { domRef: orgLayerChartRef, updateOptions: updateOrgLayerChart } = useEcharts(() => ({}) as ECOption);

function renderCharts() {
  const data = overview.value;
  if (!data) return;
  const dark = themeStore.darkMode;
  const textColor = dark ? '#94a3b8' : '#64748b';
  const splitColor = dark ? 'rgba(255,255,255,0.08)' : 'rgba(15,23,42,0.06)';
  const tooltipBg = dark ? '#1f2430' : '#0f172a';

  const trend = data.publishTrend || [];
  updateTrendChart(() => ({
    tooltip: {
      trigger: 'axis',
      backgroundColor: tooltipBg,
      borderWidth: 0,
      textStyle: { color: '#f8fafc', fontSize: 12 }
    },
    legend: {
      top: 0,
      right: 0,
      itemWidth: 10,
      itemHeight: 10,
      textStyle: { color: textColor, fontSize: 12 }
    },
    grid: { left: 36, right: 16, top: 34, bottom: 26 },
    xAxis: {
      type: 'category',
      data: trend.map(p => p.date.slice(5)),
      axisLine: { lineStyle: { color: splitColor } },
      axisLabel: { color: textColor, fontSize: 11 }
    },
    yAxis: {
      type: 'value',
      minInterval: 1,
      splitLine: { lineStyle: { color: splitColor } },
      axisLabel: { color: textColor, fontSize: 11 }
    },
    series: [
      {
        name: '首次注册上架',
        type: 'bar',
        stack: 'pub',
        barMaxWidth: 16,
        itemStyle: { color: '#0E42D2', borderRadius: [3, 3, 0, 0] },
        data: trend.map(p => p.registerCount)
      },
      {
        name: '变更更新/启用',
        type: 'bar',
        stack: 'pub',
        barMaxWidth: 16,
        itemStyle: { color: '#10b981', borderRadius: [3, 3, 0, 0] },
        data: trend.map(p => p.updateCount)
      },
      {
        name: '停用/注销',
        type: 'line',
        smooth: true,
        symbolSize: 5,
        itemStyle: { color: '#f59e0b' },
        lineStyle: { width: 2, color: '#f59e0b' },
        data: trend.map(p => p.disableCount)
      }
    ]
  }));

  const layers = data.orgLayerDistribution || [];
  updateOrgLayerChart(() => ({
    tooltip: {
      trigger: 'axis',
      axisPointer: { type: 'shadow' },
      backgroundColor: tooltipBg,
      borderWidth: 0,
      textStyle: { color: '#f8fafc', fontSize: 12 }
    },
    grid: { left: 76, right: 28, top: 10, bottom: 18 },
    xAxis: {
      type: 'value',
      minInterval: 1,
      splitLine: { lineStyle: { color: splitColor } },
      axisLabel: { color: textColor, fontSize: 11 }
    },
    yAxis: {
      type: 'category',
      inverse: true,
      data: layers.map(l => l.label),
      axisLine: { show: false },
      axisTick: { show: false },
      axisLabel: { color: dark ? '#e2e8f0' : '#334155', fontSize: 12 }
    },
    series: [
      {
        type: 'bar',
        barMaxWidth: 14,
        itemStyle: {
          color: '#0E42D2',
          borderRadius: [0, 4, 4, 0]
        },
        label: {
          show: true,
          position: 'right',
          color: textColor,
          fontSize: 12
        },
        data: layers.map(l => l.count)
      }
    ]
  }));
}

async function loadOverview() {
  loading.value = true;
  try {
    const { data, error } = await fetchGetCatalogMonitorOverview(trendDays.value);
    if (!error && data) {
      overview.value = data;
      if (data.driftCount === 0 && data.pendingApplies > 0) {
        queueTab.value = 'applies';
      }
      renderCharts();
    }
  } finally {
    loading.value = false;
  }
}

async function handleScanDrift() {
  scanning.value = true;
  try {
    const { data, error } = await fetchRefreshCatalogHealth();
    if (!error && data) {
      window.$message?.success(
        `全量巡检完成：核查 ${data.checkedCount} 项目录，更新 ${data.updatedCount} 项，漂移 ${data.driftCount} 项`
      );
      await loadOverview();
    }
  } finally {
    scanning.value = false;
  }
}

function openResourceDetail(resourceId: CommonType.IdType) {
  activeResourceId.value = resourceId;
  detailVisible.value = true;
}

function healthBarColor(rate: number, target: number) {
  if (rate >= target) return 'bg-emerald-500';
  if (rate >= target * 0.7) return 'bg-primary';
  return 'bg-amber-500';
}

function healthAction(key: string) {
  if (key === 'coverage' || key === 'description') {
    router.push('/catalog/workbench');
  } else if (key === 'standardMapping') {
    router.push('/metadata/search');
  } else {
    router.push('/governance/classification');
  }
}

function healthActionLabel(key: string) {
  if (key === 'coverage' || key === 'description') return '去编目';
  if (key === 'standardMapping') return '去落标';
  return '去定级';
}

function channelShort(ch?: string) {
  if (ch === 'API') return 'API';
  if (ch === 'PREVIEW') return '在线预览';
  if (ch === 'DB_QUERY') return '库表';
  if (ch === 'MASK_EXPORT') return '脱敏导出';
  return ch || '-';
}

watch(trendDays, () => loadOverview());
watch(
  () => themeStore.darkMode,
  () => renderCharts()
);

onMounted(() => {
  loadOverview();
});
</script>

<template>
  <div class="min-h-full flex flex-col gap-16px p-16px">
    <!-- Calm Dashboard Header -->
    <div class="flex flex-wrap items-center justify-between gap-12px">
      <div class="flex flex-wrap items-center gap-12px">
        <h1 class="text-22px font-700 tracking-tight text-slate-900 dark:text-slate-100">目录运营监控</h1>
        <span
          v-if="overview?.generatedAt"
          class="inline-flex items-center gap-6px rounded-full border border-slate-200/80 bg-white px-10px py-3px text-12px text-slate-500 tabular-nums dark:border-white/10 dark:bg-[#171a21] dark:text-slate-400"
        >
          <span class="h-6px w-6px rounded-full bg-emerald-500" />
          {{ overview.generatedAt }}
        </span>
      </div>

      <div class="flex flex-wrap items-center gap-10px">
        <div class="inline-flex rounded-9px bg-[#f2f3f5] p-3px dark:bg-white/[0.06]">
          <button
            v-for="d in [7, 30, 90] as const"
            :key="d"
            type="button"
            class="cursor-pointer rounded-7px px-10px py-4px text-12px font-500 tabular-nums transition-all"
            :class="
              trendDays === d
                ? 'bg-white text-slate-900 shadow-xs dark:bg-[#232734] dark:text-white'
                : 'text-slate-600 hover:text-slate-900 dark:text-slate-400'
            "
            @click="trendDays = d"
          >
            近{{ d }}天
          </button>
        </div>

        <NButton v-if="canScanDrift" secondary round :loading="scanning" @click="handleScanDrift">一键漂移巡检</NButton>
        <NButton type="primary" round :loading="loading" @click="loadOverview">刷新</NButton>
      </div>
    </div>

    <NSpin :show="loading">
      <div v-if="overview" class="flex flex-col gap-16px">
        <!-- Row 1: 5 Honest, Quiet KPI Tiles -->
        <div class="grid grid-cols-1 gap-12px sm:grid-cols-2 lg:grid-cols-5">
          <div class="rounded-14px border border-slate-200/80 bg-white p-16px dark:border-white/10 dark:bg-[#171a21]">
            <div class="text-12px font-500 text-slate-500 dark:text-slate-400">对外可用目录</div>
            <div class="mt-6px flex items-baseline gap-8px">
              <span class="text-28px font-700 text-slate-900 tabular-nums dark:text-slate-100">
                {{ overview.enabledCount }}
              </span>
              <span class="text-12px text-slate-500 tabular-nums">/ {{ overview.totalResources }} 总台账</span>
            </div>
            <div class="mt-6px text-12px text-slate-400 tabular-nums">
              草稿/在审 {{ overview.draftOrPendingCount }} · 停用 {{ overview.disabledCount }} · 注销
              {{ overview.revokedCount }}
            </div>
          </div>

          <div class="rounded-14px border border-slate-200/80 bg-white p-16px dark:border-white/10 dark:bg-[#171a21]">
            <div class="text-12px font-500 text-slate-500 dark:text-slate-400">物理表编目覆盖率</div>
            <div class="mt-6px flex items-baseline gap-8px">
              <span class="text-28px font-700 text-primary tabular-nums">
                {{ overview.totalActiveTables > 0 ? `${overview.coverageRate}%` : '—' }}
              </span>
              <span class="text-12px text-slate-500 tabular-nums">目标 85%</span>
            </div>
            <div class="mt-6px text-12px text-slate-400 tabular-nums">
              已编目 {{ overview.catalogedTables }} / 活跃表 {{ overview.totalActiveTables }}
            </div>
          </div>

          <div class="rounded-14px border border-slate-200/80 bg-white p-16px dark:border-white/10 dark:bg-[#171a21]">
            <div class="text-12px font-500 text-slate-500 dark:text-slate-400">标准数据元落标率</div>
            <div class="mt-6px flex items-baseline gap-8px">
              <span class="text-28px font-700 text-slate-900 tabular-nums dark:text-slate-100">
                {{ overview.totalValidItems > 0 ? `${overview.deMappingRate}%` : '—' }}
              </span>
              <span class="text-12px text-slate-500 tabular-nums">{{ overview.mappedDeUniqueCount }} 个标准元</span>
            </div>
            <div class="mt-6px text-12px text-slate-400 tabular-nums">
              已落标 {{ overview.mappedItemsCount }} / {{ overview.totalValidItems }} 数据项
            </div>
          </div>

          <button
            type="button"
            class="cursor-pointer rounded-14px border bg-white p-16px text-left transition-colors dark:bg-[#171a21]"
            :class="
              overview.pendingApplies > 0
                ? 'border-amber-300/80 hover:border-amber-400 dark:border-amber-500/40'
                : 'border-slate-200/80 hover:border-slate-300 dark:border-white/10'
            "
            @click="router.push({ path: '/catalog/governance', query: { tab: 'applies' } })"
          >
            <div class="text-12px font-500 text-slate-500 dark:text-slate-400">共享授权与待审申请</div>
            <div class="mt-6px flex items-baseline gap-8px">
              <span class="text-28px font-700 text-emerald-600 tabular-nums dark:text-emerald-400">
                {{ overview.approvedApplies }}
              </span>
              <span
                class="text-12px font-600 tabular-nums"
                :class="overview.pendingApplies > 0 ? 'text-amber-600 dark:text-amber-400' : 'text-slate-400'"
              >
                待审 {{ overview.pendingApplies }}
              </span>
            </div>
            <div class="mt-6px text-12px text-slate-400 tabular-nums">
              累计申请 {{ overview.totalApplies }} · 编目待审 {{ overview.pendingOrderCount }}
            </div>
          </button>

          <div
            class="rounded-14px border bg-white p-16px dark:bg-[#171a21]"
            :class="
              overview.driftCount > 0
                ? 'border-amber-300/90 dark:border-amber-500/45'
                : 'border-slate-200/80 dark:border-white/10'
            "
          >
            <div class="text-12px font-500 text-slate-500 dark:text-slate-400">上游结构漂移告警</div>
            <div class="mt-6px flex items-baseline gap-8px">
              <span
                class="text-28px font-700 tabular-nums"
                :class="
                  overview.driftCount > 0
                    ? 'text-amber-600 dark:text-amber-400'
                    : 'text-emerald-600 dark:text-emerald-400'
                "
              >
                {{ overview.driftCount }}
              </span>
              <span class="text-12px text-slate-500 tabular-nums">平均可信 {{ overview.avgTrustScore }} 分</span>
            </div>
            <div class="mt-6px text-12px text-slate-400 tabular-nums">
              黄金 {{ overview.goldenCount }} · 核验 {{ overview.verifiedCount }} · 基础 {{ overview.basicCount }}
            </div>
          </div>
        </div>

        <!-- Row 2: Above-the-fold 4-Dim Health & Problem Action Queue -->
        <div class="grid grid-cols-1 gap-16px lg:grid-cols-12">
          <!-- Left 7 cols: 4-Dim Catalog Health with Goal Baselines -->
          <section
            class="flex flex-col justify-between gap-14px rounded-14px border border-slate-200/80 bg-white p-16px lg:col-span-7 dark:border-white/10 dark:bg-[#171a21]"
          >
            <div class="flex items-center justify-between">
              <h2 class="text-15px font-600 text-slate-900 dark:text-slate-100">四维编目健康度</h2>
              <span class="text-12px text-slate-400">实测值对比治理目标基线</span>
            </div>

            <div class="flex flex-col gap-14px">
              <div v-for="dim in overview.healthDimensions" :key="dim.key" class="flex flex-col gap-6px">
                <div class="flex items-center justify-between gap-8px text-13px">
                  <span class="font-500 text-slate-800 dark:text-slate-200">{{ dim.label }}</span>
                  <div class="flex items-center gap-10px tabular-nums">
                    <span class="text-12px text-slate-400">{{ dim.currentCount }} / {{ dim.totalCount }}</span>
                    <span class="w-48px text-right font-700 text-slate-900 dark:text-slate-100">
                      {{ dim.totalCount > 0 ? `${dim.rate}%` : '—' }}
                    </span>
                    <span class="text-11px text-slate-400">目标 {{ dim.targetRate }}%</span>
                    <button
                      v-if="dim.totalCount === 0 || dim.rate < dim.targetRate"
                      type="button"
                      class="cursor-pointer rounded-6px bg-primary/8 px-8px py-2px text-11px font-600 text-primary hover:bg-primary/15"
                      @click="healthAction(dim.key)"
                    >
                      {{ healthActionLabel(dim.key) }}
                    </button>
                  </div>
                </div>
                <div class="relative h-7px overflow-hidden rounded-full bg-slate-100 dark:bg-white/8">
                  <div
                    class="h-full rounded-full transition-all duration-300"
                    :class="healthBarColor(dim.rate, dim.targetRate)"
                    :style="{ width: `${Math.min(100, Math.max(0, dim.rate))}%` }"
                  />
                  <div
                    class="absolute top-0 h-full w-2px bg-slate-500/70 dark:bg-white/60"
                    :style="{ left: `${dim.targetRate}%` }"
                    :title="`目标基线 ${dim.targetRate}%`"
                  />
                </div>
              </div>
            </div>

            <div
              class="flex flex-wrap items-center justify-between gap-10px border-t border-slate-200/70 pt-10px text-12px dark:border-white/8"
            >
              <div class="flex items-center gap-14px tabular-nums">
                <span class="inline-flex items-center gap-5px text-amber-700 dark:text-amber-300">
                  <span class="h-6px w-6px rounded-full bg-amber-500" />
                  黄金认证 {{ overview.goldenCount }}
                </span>
                <span class="inline-flex items-center gap-5px text-emerald-700 dark:text-emerald-300">
                  <span class="h-6px w-6px rounded-full bg-emerald-500" />
                  已核验 {{ overview.verifiedCount }}
                </span>
                <span class="inline-flex items-center gap-5px text-slate-500 dark:text-slate-400">
                  <span class="h-6px w-6px rounded-full bg-slate-400" />
                  基础编目 {{ overview.basicCount }}
                </span>
              </div>
              <button
                type="button"
                class="cursor-pointer text-12px font-600 text-primary hover:underline"
                @click="router.push('/catalog/workbench')"
              >
                前往编目工作台 →
              </button>
            </div>
          </section>

          <!-- Right 5 cols: Actionable Problem Queue -->
          <section
            class="flex flex-col gap-12px rounded-14px border border-slate-200/80 bg-white p-16px lg:col-span-5 dark:border-white/10 dark:bg-[#171a21]"
          >
            <div class="flex items-center justify-between gap-8px">
              <h2 class="text-15px font-600 text-slate-900 dark:text-slate-100">待处置队列</h2>
              <div class="inline-flex rounded-8px bg-[#f2f3f5] p-3px dark:bg-white/[0.06]">
                <button
                  type="button"
                  class="cursor-pointer rounded-6px px-9px py-3px text-12px font-500 tabular-nums transition-all"
                  :class="
                    queueTab === 'drift'
                      ? 'bg-white text-slate-900 shadow-xs dark:bg-[#232734] dark:text-white'
                      : 'text-slate-600 dark:text-slate-400'
                  "
                  @click="queueTab = 'drift'"
                >
                  漂移 ({{ overview.driftCount }})
                </button>
                <button
                  type="button"
                  class="cursor-pointer rounded-6px px-9px py-3px text-12px font-500 tabular-nums transition-all"
                  :class="
                    queueTab === 'applies'
                      ? 'bg-white text-slate-900 shadow-xs dark:bg-[#232734] dark:text-white'
                      : 'text-slate-600 dark:text-slate-400'
                  "
                  @click="queueTab = 'applies'"
                >
                  待审申请 ({{ overview.pendingApplies }})
                </button>
              </div>
            </div>

            <!-- Drift Alerts -->
            <div v-if="queueTab === 'drift'" class="max-h-230px flex flex-col gap-8px overflow-y-auto pr-2px">
              <div
                v-if="!overview.driftItems.length"
                class="flex flex-col items-center justify-center py-40px text-center text-13px text-slate-400"
              >
                <span class="i-carbon-checkmark-outline mb-6px text-24px text-emerald-500" />
                所有已编目目录均与物理表结构保持一致
              </div>
              <div
                v-for="item in overview.driftItems"
                :key="String(item.resourceId)"
                class="flex items-start justify-between gap-10px rounded-10px border border-amber-200/80 bg-amber-50/50 px-12px py-9px dark:border-amber-500/25 dark:bg-amber-500/8"
              >
                <div class="min-w-0 flex-1">
                  <div class="truncate text-13px font-600 text-slate-900 dark:text-slate-100">
                    {{ item.resourceName }}
                  </div>
                  <div class="mt-2px truncate text-11px font-mono text-slate-500 dark:text-slate-400">
                    {{ item.tableName || item.resourceBsf }}
                  </div>
                  <div class="mt-3px text-12px text-amber-800 dark:text-amber-200">{{ item.upstreamDriftSummary }}</div>
                </div>
                <div class="flex shrink-0 flex-col gap-4px">
                  <NButton size="tiny" quaternary type="primary" @click="openResourceDetail(item.resourceId)">
                    详情
                  </NButton>
                  <NButton size="tiny" quaternary type="warning" @click="router.push('/catalog/workbench')">
                    处置
                  </NButton>
                </div>
              </div>
            </div>

            <!-- Pending Applies -->
            <div v-else class="max-h-230px flex flex-col gap-8px overflow-y-auto pr-2px">
              <div
                v-if="!overview.pendingApplyList.length"
                class="flex flex-col items-center justify-center py-40px text-center text-13px text-slate-400"
              >
                <span class="i-carbon-checkmark-outline mb-6px text-24px text-emerald-500" />
                当前无待审批的共享使用申请
              </div>
              <div
                v-for="ap in overview.pendingApplyList"
                :key="String(ap.applyId)"
                class="flex items-center justify-between gap-10px rounded-10px bg-[#f5f6f8] px-12px py-9px dark:bg-white/[0.04]"
              >
                <div class="min-w-0 flex-1">
                  <div class="truncate text-13px font-600 text-slate-900 dark:text-slate-100">
                    {{ ap.resourceName }}
                  </div>
                  <div class="mt-2px truncate text-12px text-slate-500 dark:text-slate-400">
                    {{ ap.applicantName }} · {{ ap.applicantDeptName }} · {{ channelShort(ap.accessChannel) }}
                  </div>
                </div>
                <NButton
                  size="tiny"
                  type="primary"
                  quaternary
                  @click="router.push({ path: '/catalog/governance', query: { tab: 'applies' } })"
                >
                  审批
                </NButton>
              </div>
            </div>
          </section>
        </div>

        <!-- Row 3: ECharts Trend & Org Layer Distribution -->
        <div class="grid grid-cols-1 gap-16px lg:grid-cols-12">
          <section
            class="rounded-14px border border-slate-200/80 bg-white p-16px lg:col-span-7 dark:border-white/10 dark:bg-[#171a21]"
          >
            <div class="mb-8px flex items-center justify-between">
              <h2 class="text-15px font-600 text-slate-900 dark:text-slate-100">目录发布与变更趋势</h2>
              <span class="text-12px text-slate-400 tabular-nums">近 {{ trendDays }} 天版本活动</span>
            </div>
            <div ref="trendChartRef" class="h-240px w-full" />
          </section>

          <section
            class="rounded-14px border border-slate-200/80 bg-white p-16px lg:col-span-5 dark:border-white/10 dark:bg-[#171a21]"
          >
            <div class="mb-8px flex items-center justify-between">
              <h2 class="text-15px font-600 text-slate-900 dark:text-slate-100">资源组织大类分布</h2>
              <span class="text-12px text-slate-400 tabular-nums">非注销目录合计</span>
            </div>
            <div ref="orgLayerChartRef" class="h-240px w-full" />
          </section>
        </div>

        <!-- Row 4: 3 Ranked TOP10 Leaderboards with Slim 3px Share Tracks -->
        <div class="grid grid-cols-1 gap-16px xl:grid-cols-3">
          <!-- 1. Org Contribution TOP10 -->
          <section
            class="rounded-14px border border-slate-200/80 bg-white p-16px dark:border-white/10 dark:bg-[#171a21]"
          >
            <div class="mb-12px flex items-center justify-between">
              <h2 class="text-15px font-600 text-slate-900 dark:text-slate-100">事权单位目录贡献 TOP10</h2>
              <span class="text-12px text-slate-400">总量 / 已上架</span>
            </div>
            <div v-if="!overview.orgContributionTop10.length" class="py-36px text-center text-12px text-slate-400">
              暂无单位贡献数据
            </div>
            <div v-else class="flex flex-col gap-10px">
              <div
                v-for="(org, idx) in overview.orgContributionTop10"
                :key="org.orgName + idx"
                class="flex flex-col gap-5px"
              >
                <div class="flex items-center justify-between gap-8px text-13px">
                  <div class="flex min-w-0 items-center gap-8px">
                    <span class="w-18px shrink-0 text-12px font-600 text-slate-400 tabular-nums">{{ idx + 1 }}</span>
                    <span class="truncate font-500 text-slate-800 dark:text-slate-200">{{ org.orgName }}</span>
                  </div>
                  <div class="shrink-0 text-12px tabular-nums">
                    <span class="font-700 text-slate-900 dark:text-slate-100">{{ org.totalCount }}</span>
                    <span class="ml-4px text-emerald-600 dark:text-emerald-400">({{ org.enabledCount }}上架)</span>
                  </div>
                </div>
                <div class="h-3px overflow-hidden rounded-full bg-slate-100 dark:bg-white/8">
                  <div
                    class="h-full rounded-full bg-primary/80"
                    :style="{ width: `${Math.min(100, org.sharePct)}%` }"
                  />
                </div>
              </div>
            </div>
          </section>

          <!-- 2. Hot Resources TOP10 -->
          <section
            class="rounded-14px border border-slate-200/80 bg-white p-16px dark:border-white/10 dark:bg-[#171a21]"
          >
            <div class="mb-12px flex items-center justify-between">
              <h2 class="text-15px font-600 text-slate-900 dark:text-slate-100">热门数据资源 TOP10</h2>
              <span class="text-12px text-slate-400">浏览 · 收藏 · 申请</span>
            </div>
            <div v-if="!overview.hotResourcesTop10.length" class="py-36px text-center text-12px text-slate-400">
              暂无已上架热门资源
            </div>
            <div v-else class="flex flex-col gap-8px">
              <button
                v-for="(item, idx) in overview.hotResourcesTop10"
                :key="String(item.resourceId)"
                type="button"
                class="flex w-full cursor-pointer items-center justify-between gap-8px rounded-9px px-8px py-6px text-left transition-colors hover:bg-[#f5f6f8] dark:hover:bg-white/[0.04]"
                @click="openResourceDetail(item.resourceId)"
              >
                <div class="flex min-w-0 items-center gap-8px">
                  <span class="w-18px shrink-0 text-12px font-600 text-slate-400 tabular-nums">{{ idx + 1 }}</span>
                  <div class="min-w-0">
                    <div class="truncate text-13px font-600 text-slate-900 dark:text-slate-100">
                      {{ item.resourceName }}
                    </div>
                    <div class="truncate text-11px text-slate-500 dark:text-slate-400">{{ item.ownerOrgName }}</div>
                  </div>
                </div>
                <div class="shrink-0 text-right text-12px text-slate-500 tabular-nums dark:text-slate-400">
                  {{ item.viewCount }} · {{ item.favCount }} ·
                  <span class="font-600 text-primary">{{ item.applyCount }}</span>
                </div>
              </button>
            </div>
          </section>

          <!-- 3. Top Standard Data Elements TOP10 -->
          <section
            class="rounded-14px border border-slate-200/80 bg-white p-16px dark:border-white/10 dark:bg-[#171a21]"
          >
            <div class="mb-12px flex items-center justify-between">
              <h2 class="text-15px font-600 text-slate-900 dark:text-slate-100">标准数据元使用 TOP10</h2>
              <span class="text-12px text-slate-400">引用频次 / 目录数</span>
            </div>
            <div v-if="!overview.topDataElementsTop10.length" class="py-36px text-center text-12px text-slate-400">
              暂无已落标标准数据元统计
            </div>
            <div v-else class="flex flex-col gap-10px">
              <div
                v-for="(de, idx) in overview.topDataElementsTop10"
                :key="de.deInternalId"
                class="flex flex-col gap-5px"
              >
                <div class="flex items-center justify-between gap-8px text-13px">
                  <div class="flex min-w-0 items-center gap-8px">
                    <span class="w-18px shrink-0 text-12px font-600 text-slate-400 tabular-nums">{{ idx + 1 }}</span>
                    <div class="min-w-0 truncate">
                      <span class="font-500 text-slate-800 dark:text-slate-200">{{ de.sampleCnName }}</span>
                      <span class="ml-6px text-11px font-mono text-slate-400">{{ de.deInternalId }}</span>
                    </div>
                  </div>
                  <div class="shrink-0 text-12px tabular-nums">
                    <span class="font-700 text-slate-900 dark:text-slate-100">{{ de.usageCount }}次</span>
                    <span class="ml-4px text-slate-400">/ {{ de.resourceCount }}目录</span>
                  </div>
                </div>
                <div class="h-3px overflow-hidden rounded-full bg-slate-100 dark:bg-white/8">
                  <div
                    class="h-full rounded-full bg-emerald-500/80"
                    :style="{ width: `${Math.min(100, de.sharePct)}%` }"
                  />
                </div>
              </div>
            </div>
          </section>
        </div>
      </div>
    </NSpin>

    <!-- Panoramic Asset Detail Drawer -->
    <CatalogResourceDetailDrawer
      v-model:visible="detailVisible"
      :resource-id="activeResourceId"
      @updated="loadOverview"
    />
  </div>
</template>
