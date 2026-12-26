<script setup lang="ts">
import { computed, h, onMounted, ref, watch } from 'vue';
import { useRouter } from 'vue-router';
import { NTag, useMessage } from 'naive-ui';
import { useAuth } from '@/hooks/business/auth';
import { useThemeStore } from '@/store/modules/theme';
import { useEcharts } from '@/hooks/common/echarts';
import type { ECOption } from '@/hooks/common/echarts';
import {
  fetchGetGovernancePanorama,
  fetchGetHealthDimensions,
  fetchGetHealthTableDrilldown,
  fetchRecalculateHealth,
  fetchSaveHealthDimensions
} from '@/service/api/governance';

defineOptions({
  name: 'HealthScorecardTab'
});

const router = useRouter();
const message = useMessage();
const themeStore = useThemeStore();
const { hasAuth } = useAuth();
const canEditWeight = computed(() => hasAuth('governance:overview:weight'));
const canRecalcHealth = computed(() => hasAuth('governance:overview:recalc'));
const canExploreMetadata = computed(() => hasAuth('metadata:catalog:list'));

const GRADING_STATUS_MAP: Record<string, { label: string; type: 'success' | 'warning' | 'info' | 'default' }> = {
  LOCKED: { label: '已锁定', type: 'success' },
  CONFIRMED: { label: '已定级', type: 'success' },
  AUTO_GRADED: { label: '待复核', type: 'info' },
  PENDING_REVIEW: { label: '待复核', type: 'warning' },
  UNGRADED: { label: '未定级', type: 'default' }
};

function renderGradingTag(status?: string) {
  const key = String(status || 'UNGRADED').toUpperCase();
  const meta = GRADING_STATUS_MAP[key] || { label: '未定级', type: 'default' as const };
  return h(NTag, { size: 'tiny', bordered: false, type: meta.type }, () => meta.label);
}

const loading = ref(false);
const recalcing = ref(false);
const trendDays = ref(14);
const panorama = ref<Api.GovernanceOverview.PanoramaResp | null>(null);

// 下钻视图切换
const rankTab = ref<'org' | 'ds' | 'table'>('org');
const selectedDsId = ref<CommonType.IdType | null>(null);
const selectedDsName = ref('');
const tableDrillLoading = ref(false);
const tableDrillRows = ref<Api.GovernanceOverview.TableDrilldownItem[]>([]);

// 五维权重配置弹窗
const weightModalVisible = ref(false);
const savingWeights = ref(false);
const weightForm = ref<Api.GovernanceOverview.DimensionCfg[]>([]);

const weightSum = computed(() =>
  weightForm.value.reduce((acc, item) => acc + (item.enabled === '1' ? Number(item.weightPct || 0) : 0), 0)
);

const globalSnap = computed(() => panorama.value?.globalSnapshot || null);

const scoreToneClass = computed(() => {
  const s = globalSnap.value?.totalScore ?? 0;
  if (s >= 85) return 'text-blue-600 dark:text-sky-400';
  if (s >= 70) return 'text-amber-600 dark:text-amber-400';
  return 'text-rose-600 dark:text-rose-400';
});

function statusBadgeType(status: string): 'default' | 'warning' | 'error' | 'success' {
  if (status === 'ALERT') return 'error';
  if (status === 'WARN') return 'warning';
  return 'default';
}

function barColor(status: string) {
  if (status === 'ALERT') return '#DC2626';
  if (status === 'WARN') return '#D97706';
  return '#2563EB';
}

function buildTrendOption(): ECOption {
  const isDark = themeStore.darkMode;
  const rows = panorama.value?.trend || [];
  const axisColor = isDark ? '#94a3b8' : '#64748b';
  const splitColor = isDark ? 'rgba(148,163,184,0.12)' : 'rgba(226,232,240,0.85)';

  return {
    tooltip: {
      trigger: 'axis'
    },
    grid: { left: 10, right: 16, top: 18, bottom: 8, containLabel: true },
    xAxis: {
      type: 'category',
      data: rows.map(r => r.statDate.slice(5)),
      axisLine: { lineStyle: { color: splitColor } },
      axisLabel: { color: axisColor, fontSize: 11 }
    },
    yAxis: {
      type: 'value',
      min: 0,
      max: 100,
      axisLabel: { color: axisColor, fontSize: 11 },
      splitLine: { lineStyle: { color: splitColor, type: 'dashed' as const } }
    },
    series: [
      {
        name: '综合健康分',
        type: 'line' as const,
        smooth: true,
        symbol: 'circle',
        symbolSize: 6,
        itemStyle: { color: '#2563EB' },
        lineStyle: { width: 2.5, color: '#2563EB' },
        areaStyle: {
          color: {
            type: 'linear' as const,
            x: 0,
            y: 0,
            x2: 0,
            y2: 1,
            colorStops: [
              { offset: 0, color: 'rgba(37,99,235,0.22)' },
              { offset: 1, color: 'rgba(37,99,235,0.0)' }
            ]
          }
        },
        data: rows.map(r => r.totalScore)
      },
      {
        name: '目标基线(85分)',
        type: 'line' as const,
        symbol: 'none',
        lineStyle: { width: 1.2, type: 'dashed' as const, color: '#94A3B8' },
        data: rows.map(() => 85)
      }
    ]
  };
}

const { domRef: trendRef, updateOptions: updateTrend } = useEcharts(() => buildTrendOption());

watch([() => themeStore.darkMode, panorama], () => {
  updateTrend(() => buildTrendOption());
});

async function loadPanorama() {
  loading.value = true;
  try {
    const { data, error } = await fetchGetGovernancePanorama(trendDays.value);
    if (!error && data) {
      panorama.value = data;
    }
  } finally {
    loading.value = false;
  }
}

async function handleRecalculate() {
  recalcing.value = true;
  try {
    const { error } = await fetchRecalculateHealth();
    if (!error) {
      message.success('五维治理健康度评估快照已重算');
      await loadPanorama();
      if (rankTab.value === 'table') {
        await loadTableDrilldown(selectedDsId.value);
      }
    }
  } finally {
    recalcing.value = false;
  }
}

async function openWeightModal() {
  const { data, error } = await fetchGetHealthDimensions();
  if (!error && data) {
    weightForm.value = data.map(d => ({ ...d }));
    weightModalVisible.value = true;
  }
}

async function saveWeights() {
  if (Math.abs(weightSum.value - 100) > 0.01) {
    message.warning(`已启用维度权重合计必须为 100%，当前 ${weightSum.value.toFixed(1)}%`);
    return;
  }
  savingWeights.value = true;
  try {
    const { error } = await fetchSaveHealthDimensions(weightForm.value);
    if (!error) {
      message.success('权重配置已保存，正在重算健康分');
      weightModalVisible.value = false;
      await handleRecalculate();
    }
  } finally {
    savingWeights.value = false;
  }
}

async function loadTableDrilldown(dsId?: CommonType.IdType | null, dsName = '') {
  selectedDsId.value = dsId ?? null;
  selectedDsName.value = dsName;
  rankTab.value = 'table';
  tableDrillLoading.value = true;
  try {
    const { data, error } = await fetchGetHealthTableDrilldown(dsId);
    if (!error && data) {
      tableDrillRows.value = data;
    }
  } finally {
    tableDrillLoading.value = false;
  }
}

function getRankRowProps(row: Api.GovernanceOverview.HealthSnapshot) {
  if (rankTab.value !== 'ds') return {};
  return {
    style: 'cursor: pointer',
    onClick: () => loadTableDrilldown(row.scopeKey, row.scopeName)
  };
}

function getTableDrillRowProps(row: Api.GovernanceOverview.TableDrilldownItem) {
  if (!canExploreMetadata.value || !row.tableId) return {};
  return {
    style: 'cursor: pointer',
    onClick: () => router.push({ path: '/metadata/explorer', query: { tableId: String(row.tableId) } })
  };
}

function goRoute(path: string) {
  router.push(path);
}

onMounted(() => {
  loadPanorama();
});
</script>

<template>
  <div class="flex flex-col gap-14px">
    <!-- 首屏核心态势行：总分 + DCMM + 5 维目标刻度条 -->
    <NSpin :show="loading">
      <NGrid :x-gap="14" :y-gap="14" responsive="screen" item-responsive>
        <!-- 左：全平台治理总分与 DCMM 评级卡 -->
        <NGi span="24 m:7">
          <div
            class="h-full flex flex-col justify-between rd-12px border border-slate-200/75 bg-white p-18px dark:border-white/8 dark:bg-[#1c1c1e]"
          >
            <div class="flex items-start justify-between gap-8px">
              <div>
                <div class="text-12px text-slate-500 dark:text-slate-400">全平台治理健康总分</div>
                <div class="mt-8px flex items-baseline gap-8px">
                  <span class="text-38px font-700 leading-none tabular-nums" :class="scoreToneClass">
                    {{ globalSnap ? Number(globalSnap.totalScore).toFixed(1) : '—' }}
                  </span>
                  <span class="text-13px text-slate-400">/ 100</span>
                </div>
              </div>
              <NTag
                size="small"
                :bordered="false"
                :type="globalSnap && Number(globalSnap.totalScore) >= 80 ? 'info' : 'warning'"
              >
                {{ panorama?.dcmmLabel || '—' }}
              </NTag>
            </div>

            <div
              class="mt-14px flex flex-wrap items-center gap-12px text-12px text-slate-500 tabular-nums dark:text-slate-400"
            >
              <span>
                较昨日
                <strong
                  :class="
                    panorama?.scoreDelta == null
                      ? 'text-slate-400'
                      : Number(panorama.scoreDelta) >= 0
                        ? 'text-emerald-600'
                        : 'text-rose-600'
                  "
                >
                  {{
                    panorama?.scoreDelta == null
                      ? '—'
                      : `${Number(panorama.scoreDelta) >= 0 ? '+' : ''}${Number(panorama.scoreDelta).toFixed(1)}`
                  }}
                </strong>
              </span>
              <span>纳管表 {{ globalSnap?.assetCount ?? '—' }}</span>
              <span :class="Number(globalSnap?.openIncidentCount || 0) > 0 ? 'text-amber-600 font-600' : ''">
                未结工单 {{ globalSnap?.openIncidentCount ?? 0 }}
              </span>
              <span v-if="Number(globalSnap?.redlineDeduction || 0) > 0" class="text-rose-600 font-600">
                安全红线扣 {{ globalSnap?.redlineDeduction }}分
              </span>
            </div>

            <div
              class="mt-14px flex items-center justify-between gap-8px border-t border-slate-100 pt-10px dark:border-white/6"
            >
              <span class="text-11px text-slate-500 tabular-nums dark:text-slate-400">
                快照 {{ globalSnap?.statDate || '—' }}
              </span>
              <div class="flex items-center gap-6px">
                <NButton v-if="canEditWeight" size="tiny" quaternary @click="openWeightModal">权重配置</NButton>
                <NButton
                  v-if="canRecalcHealth"
                  size="tiny"
                  type="primary"
                  secondary
                  :loading="recalcing"
                  @click="handleRecalculate"
                >
                  立即重算
                </NButton>
              </div>
            </div>
          </div>
        </NGi>

        <!-- 右：五维治理分（Goal beside the number：数值 + 目标刻度条并列） -->
        <NGi span="24 m:17">
          <div class="h-full rd-12px border border-slate-200/75 bg-white p-16px dark:border-white/8 dark:bg-[#1c1c1e]">
            <div class="mb-10px flex items-center justify-between">
              <span class="text-14px text-slate-800 font-600 dark:text-slate-100">五维治理分项与目标达成</span>
              <span class="text-12px text-slate-500 dark:text-slate-400">常态灰蓝 · 低于预警阈值自动高亮</span>
            </div>
            <div class="grid grid-cols-1 gap-10px sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-5">
              <NTooltip v-for="dim in panorama?.dimensions || []" :key="dim.dimensionCode" trigger="hover">
                <template #trigger>
                  <div
                    class="flex flex-col justify-between rd-10px border p-12px transition-colors"
                    :class="
                      dim.status === 'ALERT'
                        ? 'border-rose-300/80 bg-rose-50/40 dark:border-rose-500/35 dark:bg-rose-500/8'
                        : dim.status === 'WARN'
                          ? 'border-amber-300/80 bg-amber-50/40 dark:border-amber-500/35 dark:bg-amber-500/8'
                          : 'border-slate-200/70 bg-slate-50/50 dark:border-white/6 dark:bg-white/2'
                    "
                  >
                    <div class="flex items-center justify-between gap-4px">
                      <span class="truncate text-12px text-slate-700 font-500 dark:text-slate-200">
                        {{ dim.dimensionName }}
                      </span>
                      <span class="text-11px text-slate-500 tabular-nums dark:text-slate-400">
                        {{ Number(dim.weightPct).toFixed(0) }}%
                      </span>
                    </div>

                    <div class="my-8px flex flex-wrap items-baseline justify-between gap-4px tabular-nums">
                      <span class="text-22px text-slate-900 font-700 leading-none dark:text-slate-100">
                        {{ Number(dim.score).toFixed(1) }}
                      </span>
                      <NTag size="tiny" :bordered="false" :type="statusBadgeType(dim.status)">
                        {{ dim.gapToTarget >= 0 ? `超目标 +${dim.gapToTarget}` : `距目标 ${dim.gapToTarget}` }}
                      </NTag>
                    </div>

                    <!-- 3px 纤细刻度轨 + 目标竖标 -->
                    <div class="relative h-4px w-full overflow-visible rd-full bg-slate-200/80 dark:bg-white/10">
                      <div
                        class="h-full rd-full transition-all duration-300"
                        :style="{
                          width: `${Math.min(100, Math.max(0, dim.score))}%`,
                          backgroundColor: barColor(dim.status)
                        }"
                      ></div>
                      <div
                        class="absolute top--2px h-8px w-2px bg-slate-500/80 dark:bg-slate-300"
                        :style="{ left: `${Math.min(99, dim.targetScore)}%` }"
                      ></div>
                    </div>
                    <div class="mt-4px flex justify-between text-11px text-slate-500 tabular-nums dark:text-slate-400">
                      <span>预警 {{ Number(dim.warnThreshold).toFixed(0) }}</span>
                      <span>目标 {{ Number(dim.targetScore).toFixed(0) }}</span>
                    </div>
                  </div>
                </template>
                {{ dim.formulaDesc }}
              </NTooltip>
            </div>
          </div>
        </NGi>
      </NGrid>
    </NSpin>

    <!-- 中段：左待整改扣分项（一键直达） + 右每日健康趋势 -->
    <NGrid :x-gap="14" :y-gap="14" responsive="screen" item-responsive>
      <NGi span="24 m:11">
        <NCard :bordered="false" class="h-full rd-12px border border-slate-200/75 dark:border-white/8">
          <div class="mb-10px flex items-center justify-between">
            <span class="text-14px text-slate-800 font-600 dark:text-slate-100">核心扣分项与整改入口</span>
            <span class="text-12px text-slate-400 tabular-nums">
              {{ (panorama?.deductions || []).length }} 项待优化
            </span>
          </div>

          <div v-if="(panorama?.deductions || []).length === 0" class="py-28px text-center text-13px text-slate-400">
            当前无显著治理扣分项
          </div>

          <div v-else class="flex flex-col gap-8px">
            <div
              v-for="item in panorama?.deductions || []"
              :key="`${item.dimensionCode}-${item.title}`"
              class="flex items-center justify-between gap-10px rd-8px border px-12px py-9px"
              :class="
                item.level === 'ERROR'
                  ? 'border-rose-200/80 bg-rose-50/40 dark:border-rose-500/30 dark:bg-rose-500/8'
                  : item.level === 'WARN'
                    ? 'border-amber-200/80 bg-amber-50/35 dark:border-amber-500/25 dark:bg-amber-500/6'
                    : 'border-slate-200/70 bg-slate-50/50 dark:border-white/6 dark:bg-white/2'
              "
            >
              <div class="min-w-0 flex-1">
                <div class="flex items-center gap-6px">
                  <NTag
                    size="tiny"
                    :bordered="false"
                    :type="item.level === 'ERROR' ? 'error' : item.level === 'WARN' ? 'warning' : 'info'"
                  >
                    {{ item.impactText }}
                  </NTag>
                  <span class="truncate text-13px text-slate-800 font-500 dark:text-slate-100">{{ item.title }}</span>
                </div>
              </div>
              <div class="flex shrink-0 items-center gap-10px">
                <span class="text-13px text-slate-700 font-600 tabular-nums dark:text-slate-200">
                  {{ item.count }} 项
                </span>
                <NButton size="tiny" type="primary" quaternary @click="goRoute(item.routePath)">
                  {{ item.actionLabel }}
                </NButton>
              </div>
            </div>
          </div>
        </NCard>
      </NGi>

      <NGi span="24 m:13">
        <NCard :bordered="false" class="h-full rd-12px border border-slate-200/75 dark:border-white/8">
          <div class="mb-8px flex items-center justify-between">
            <span class="text-14px text-slate-800 font-600 dark:text-slate-100">治理健康分演进趋势</span>
            <NRadioGroup v-model:value="trendDays" size="small" @update:value="loadPanorama">
              <NRadioButton :value="7">近7天</NRadioButton>
              <NRadioButton :value="14">近14天</NRadioButton>
              <NRadioButton :value="30">近30天</NRadioButton>
            </NRadioGroup>
          </div>
          <div ref="trendRef" class="h-230px w-full"></div>
        </NCard>
      </NGi>
    </NGrid>

    <!-- 底部：事权单位红黑榜 / 数据源评分榜 / 表级诊断下钻 -->
    <NCard :bordered="false" class="rd-12px border border-slate-200/75 dark:border-white/8">
      <div class="mb-12px flex flex-wrap items-center justify-between gap-10px">
        <div class="flex items-center gap-10px">
          <NRadioGroup
            v-model:value="rankTab"
            size="small"
            @update:value="
              val => {
                if (val === 'table' && tableDrillRows.length === 0) loadTableDrilldown(null);
              }
            "
          >
            <NRadioButton value="org">事权单位红黑榜 ({{ panorama?.orgLeaderboard?.length || 0 }})</NRadioButton>
            <NRadioButton value="ds">数据源健康榜 ({{ panorama?.datasourceLeaderboard?.length || 0 }})</NRadioButton>
            <NRadioButton value="table">表级诊断下钻{{ selectedDsName ? ` · ${selectedDsName}` : '' }}</NRadioButton>
          </NRadioGroup>
          <NButton
            v-if="rankTab === 'table' && selectedDsId"
            size="tiny"
            quaternary
            @click="loadTableDrilldown(null, '')"
          >
            查看全平台表
          </NButton>
        </div>
        <span class="text-12px text-slate-500 dark:text-slate-400">
          {{ rankTab === 'table' ? '点击物理表行可直达资产详情' : '点击数据源行可下钻定位拉分表' }}
        </span>
      </div>

      <!-- 单位/数据源排名表 -->
      <NDataTable
        v-if="rankTab !== 'table'"
        size="small"
        :bordered="false"
        :scroll-x="880"
        :data="rankTab === 'org' ? panorama?.orgLeaderboard || [] : panorama?.datasourceLeaderboard || []"
        :columns="[
          { title: rankTab === 'org' ? '事权单位 / 警种' : '数据源名称', key: 'scopeName', minWidth: 180 },
          {
            title: '综合分',
            key: 'totalScore',
            width: 90,
            align: 'right',
            render: row => Number(row.totalScore).toFixed(1)
          },
          { title: '成熟度', key: 'dcmmLevel', width: 76, align: 'center' },
          {
            title: '质量',
            key: 'qualityScore',
            width: 76,
            align: 'right',
            render: row => Number(row.qualityScore).toFixed(1)
          },
          {
            title: '标准',
            key: 'standardScore',
            width: 76,
            align: 'right',
            render: row => Number(row.standardScore).toFixed(1)
          },
          {
            title: '安全',
            key: 'securityScore',
            width: 76,
            align: 'right',
            render: row => Number(row.securityScore).toFixed(1)
          },
          {
            title: '生命周期',
            key: 'lifecycleScore',
            width: 84,
            align: 'right',
            render: row => Number(row.lifecycleScore).toFixed(1)
          },
          { title: '运维', key: 'opsScore', width: 76, align: 'right', render: row => Number(row.opsScore).toFixed(1) },
          { title: '表数', key: 'assetCount', width: 72, align: 'right' },
          { title: '未结工单', key: 'openIncidentCount', width: 84, align: 'right' }
        ]"
        :row-props="getRankRowProps"
      />

      <!-- 表级诊断下钻表 -->
      <NDataTable
        v-else
        size="small"
        :loading="tableDrillLoading"
        :bordered="false"
        :scroll-x="920"
        :data="tableDrillRows"
        :pagination="{ pageSize: 10 }"
        :row-props="getTableDrillRowProps"
        :columns="[
          { title: '物理表名', key: 'tableName', minWidth: 170 },
          { title: '业务中文名', key: 'displayName', minWidth: 150, render: r => r.displayName || '—' },
          {
            title: '健康评估',
            key: 'healthScore',
            width: 90,
            align: 'right',
            render: r => Number(r.healthScore).toFixed(1)
          },
          {
            title: '质量分',
            key: 'dqcScore',
            width: 80,
            align: 'right',
            render: r => (r.dqcScore != null ? Number(r.dqcScore).toFixed(1) : '—')
          },
          { title: '敏感定级', key: 'gradingStatus', width: 92, render: r => renderGradingTag(r.gradingStatus) },
          { title: '注释', key: 'hasComment', width: 70, render: r => (r.hasComment ? '完整' : '缺失') },
          { title: '责任人', key: 'hasOwner', width: 74, render: r => (r.hasOwner ? '已认领' : '无主') },
          { title: '未结工单', key: 'openIncidents', width: 84, align: 'right' },
          { title: '生命周期项', key: 'lifecycleFindings', width: 92, align: 'right' }
        ]"
      />
    </NCard>

    <!-- 权重与红线扣分配置弹窗 -->
    <NModal v-model:show="weightModalVisible" preset="card" title="五维治理健康度权重与阈值配置" class="w-680px">
      <div class="mb-10px flex items-center justify-between text-12px">
        <span class="text-slate-500">已启用维度权重之和必须严格等于 100%</span>
        <span
          class="font-600 tabular-nums"
          :class="Math.abs(weightSum - 100) < 0.01 ? 'text-emerald-600' : 'text-rose-600'"
        >
          当前合计：{{ weightSum.toFixed(1) }}%
        </span>
      </div>
      <div class="flex flex-col gap-10px">
        <div
          v-for="item in weightForm"
          :key="item.dimensionCode"
          class="grid grid-cols-12 items-center gap-8px rd-8px border border-slate-200/70 p-10px dark:border-white/8"
        >
          <div class="col-span-4 text-13px font-500">{{ item.dimensionName }}</div>
          <div class="col-span-3 flex items-center gap-4px">
            <span class="text-11px text-slate-400">权重</span>
            <NInputNumber v-model:value="item.weightPct" size="small" :min="0" :max="100" :step="5" />
          </div>
          <div class="col-span-2 flex items-center gap-4px">
            <span class="text-11px text-slate-400">目标</span>
            <NInputNumber v-model:value="item.targetScore" size="small" :min="50" :max="100" :show-button="false" />
          </div>
          <div class="col-span-3 flex items-center gap-4px">
            <span class="text-11px text-slate-400">预警</span>
            <NInputNumber v-model:value="item.warnThreshold" size="small" :min="30" :max="95" :show-button="false" />
          </div>
        </div>
      </div>
      <template #footer>
        <div class="flex justify-end gap-8px">
          <NButton size="small" @click="weightModalVisible = false">取消</NButton>
          <NButton size="small" type="primary" :loading="savingWeights" @click="saveWeights">保存并重算</NButton>
        </div>
      </template>
    </NModal>
  </div>
</template>
