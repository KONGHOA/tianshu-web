<script setup lang="tsx">
import { computed, nextTick, onMounted, reactive, ref, watch } from 'vue';
import { useRouter } from 'vue-router';
import type { DataTableColumns, DropdownOption, SelectOption, TreeSelectOption } from 'naive-ui';
import {
  fetchBindEntityTags,
  fetchConfirmTableGrading,
  fetchGetAssetTagList,
  fetchGetCatalogSummaryByTable,
  fetchGetDataCategoryTree,
  fetchGetSecurityLevelList,
  fetchPreCatalogFromTables,
  fetchTriggerClassificationScan
} from '@/service/api/governance';
import {
  fetchAckTableSourceComment,
  fetchGetTableVolume,
  fetchResetTableComment,
  fetchUpdateTableBusinessMeaning,
  fetchUpdateTableComment,
  fetchUpdateTableGovernance
} from '@/service/api/metadata';
import { useAuth } from '@/hooks/business/auth';
import { useDict } from '@/hooks/business/dict';
import { type ECOption, useEcharts } from '@/hooks/common/echarts';
import { useThemeStore } from '@/store/modules/theme';
import DictTag from '@/components/custom/dict-tag.vue';
import { formatBytes, formatBytesDelta, formatCount, formatDelta } from '../utils';
import BusinessMeaningCell from './business-meaning-cell.vue';
import CommentInlineCell from './comment-inline-cell.vue';

defineOptions({ name: 'TableOverviewTab' });

interface Props {
  tableDetail: Api.Metadata.MetaTableDetail;
}

const props = defineProps<Props>();

const emit = defineEmits<{
  (e: 'updated'): void;
}>();

const router = useRouter();
const { hasAuth } = useAuth();
const themeStore = useThemeStore();
const { options: acquireModeOptions } = useDict('meta_ga_acquire_mode', true);
useDict('gov_national_tier', true);
useDict('gov_grading_status', true);
useDict('meta_share_type', true);
useDict('meta_retention_period', true);
useDict('meta_ga_update_cycle', true);
useDict('gov_catalog_lifecycle', true);

const savingComment = ref(false);
const savingMeaning = ref(false);
const volLoading = ref(false);
const days = ref(30);
const volumeViewMode = ref<'chart' | 'table'>('chart');
const tableVolume = ref<Api.Metadata.TableVolumeTrend | null>(null);

const levelList = ref<Api.GovernanceClassification.SecurityLevel[]>([]);
const categoryTree = ref<Api.GovernanceClassification.DataCategoryTreeNode[]>([]);
const tagList = ref<Api.GovernanceClassification.AssetTag[]>([]);
const scanningTable = ref(false);
const gradingModalVisible = ref(false);
const gradingSaving = ref(false);
const catalogSummary = ref<Api.GovernanceCatalog.CatalogTableSummary | null>(null);
const preCatalogLoading = ref(false);

const gradingForm = reactive<{
  categoryId: CommonType.IdType | null;
  securityLevelId: CommonType.IdType | null;
  acquireModeCode: string | null;
  gradingBasis: string;
  lock: boolean;
  tagIds: CommonType.IdType[];
}>({
  categoryId: null,
  securityLevelId: null,
  acquireModeCode: null,
  gradingBasis: '',
  lock: false,
  tagIds: []
});

const canConfirmTableGrading = computed(
  () => hasAuth('governance:classification:grade') || hasAuth('metadata:classification:review')
);
const canEditGovernance = computed(() => canConfirmTableGrading.value || hasAuth('metadata:catalog:edit'));
const canQueryVolume = computed(() => hasAuth('metadata:volume:query'));
const canQueryCatalog = computed(
  () =>
    hasAuth('governance:catalog:list') ||
    hasAuth('governance:catalog:query') ||
    hasAuth('governance:catalog:edit') ||
    hasAuth('governance:catalog:review')
);
const canScanClassification = computed(
  () => hasAuth('metadata:classification:scan') || hasAuth('governance:classification:list')
);
const canOpenClassificationPage = computed(() => hasAuth('governance:classification:list'));

const levelMap = computed(() => {
  const map: Record<string, Api.GovernanceClassification.SecurityLevel> = {};
  for (const item of levelList.value) {
    if (item.levelId !== null && item.levelId !== undefined) {
      map[String(item.levelId)] = item;
    }
  }
  return map;
});

const categoryNameMap = computed(() => {
  const map: Record<string, string> = {};
  const walk = (nodes: Api.GovernanceClassification.DataCategoryTreeNode[]) => {
    for (const node of nodes) {
      map[String(node.categoryId)] = node.categoryName;
      if (node.children?.length) walk(node.children);
    }
  };
  walk(categoryTree.value);
  return map;
});

// 与后端 SecurityLevelMappingHelper / GovTableGradingService.resolveTableEffectiveLevel 保持同源映射
function parseGaLevelInt(raw?: string | null): number | null {
  if (!raw) return null;
  const digits = raw.trim().replace(/[^0-9]/g, '');
  if (!digits) return null;
  const parsed = Number.parseInt(digits, 10);
  return Number.isNaN(parsed) ? null : parsed;
}

function mapGaLevelToLevelCode(gaLevel?: string | null): string {
  const lv = parseGaLevelInt(gaLevel);
  if (lv === null) return '';
  if (lv <= 1) return 'L5';
  if (lv === 2) return 'L4';
  if (lv === 3 || lv === 4) return 'L3';
  if (lv === 5) return 'L2';
  if (lv <= 9) return 'L1';
  if (lv <= 29) return 'L4';
  if (lv <= 59) return 'L3';
  if (lv <= 89) return 'L2';
  return 'L1';
}

const effectiveSecurityLevelState = computed<{
  level: Api.GovernanceClassification.SecurityLevel | null;
  derivedFromRecord: boolean;
}>(() => {
  const id = props.tableDetail.securityLevelId;
  if (id !== null && id !== undefined && levelMap.value[String(id)]) {
    return { level: levelMap.value[String(id)], derivedFromRecord: false };
  }
  const gaLevel = (props.tableDetail.recordSensitivityLevel || '').trim();
  if (!gaLevel || levelList.value.length === 0) {
    return { level: null, derivedFromRecord: false };
  }
  const mappedCode = mapGaLevelToLevelCode(gaLevel);
  if (mappedCode) {
    const byCode = levelList.value.find(item => item.levelCode?.toUpperCase() === mappedCode);
    if (byCode) {
      return { level: byCode, derivedFromRecord: true };
    }
  }
  const lvInt = parseGaLevelInt(gaLevel);
  if (lvInt !== null) {
    const byRange = levelList.value
      .filter(
        item =>
          item.gaLevelMin !== undefined &&
          item.gaLevelMax !== undefined &&
          lvInt >= item.gaLevelMin &&
          lvInt <= item.gaLevelMax
      )
      .sort((a, b) => (b.levelRank ?? 0) - (a.levelRank ?? 0))[0];
    if (byRange) {
      return { level: byRange, derivedFromRecord: true };
    }
  }
  return { level: null, derivedFromRecord: false };
});

const currentSecurityLevel = computed(() => effectiveSecurityLevelState.value.level);
const isDerivedSecurityLevel = computed(() => effectiveSecurityLevelState.value.derivedFromRecord);
const effectiveNationalTier = computed(
  () => props.tableDetail.nationalTier || currentSecurityLevel.value?.nationalTier || ''
);

const currentCategoryName = computed(() => {
  const id = props.tableDetail.categoryId;
  return id !== null && id !== undefined ? categoryNameMap.value[String(id)] || `#${id}` : '';
});

const levelSelectOptions = computed<SelectOption[]>(() =>
  levelList.value.map(item => ({
    label: `${item.levelCode} ${item.levelName}`,
    value: item.levelId as string | number
  }))
);

const tagSelectOptions = computed<SelectOption[]>(() =>
  tagList.value.map(item => ({
    label: item.tagName,
    value: item.tagId as string | number
  }))
);

function mapCategoryTreeOptions(nodes: Api.GovernanceClassification.DataCategoryTreeNode[]): TreeSelectOption[] {
  return nodes.map(node => ({
    key: node.categoryId as string | number,
    label: node.categoryName,
    children: node.children?.length ? mapCategoryTreeOptions(node.children) : undefined
  }));
}

const categoryTreeOptions = computed<TreeSelectOption[]>(() => mapCategoryTreeOptions(categoryTree.value));

async function loadGovernanceRefs() {
  const [lvRes, catRes, tagRes] = await Promise.allSettled([
    fetchGetSecurityLevelList('1'),
    fetchGetDataCategoryTree(),
    fetchGetAssetTagList()
  ]);
  if (lvRes.status === 'fulfilled' && !lvRes.value.error && lvRes.value.data) {
    levelList.value = lvRes.value.data;
  }
  if (catRes.status === 'fulfilled' && !catRes.value.error && catRes.value.data) {
    categoryTree.value = catRes.value.data;
  }
  if (tagRes.status === 'fulfilled' && !tagRes.value.error && tagRes.value.data) {
    tagList.value = tagRes.value.data;
  }
}

function openGradingModal() {
  gradingForm.categoryId = props.tableDetail.categoryId ?? null;
  gradingForm.securityLevelId = props.tableDetail.securityLevelId ?? currentSecurityLevel.value?.levelId ?? null;
  gradingForm.acquireModeCode = props.tableDetail.acquireModeCode || null;
  gradingForm.gradingBasis = props.tableDetail.gradingBasis || '';
  gradingForm.lock = props.tableDetail.gradingStatus === 'LOCKED';
  gradingForm.tagIds = (props.tableDetail.tags || []).map(t => t.tagId);
  gradingModalVisible.value = true;
}

async function handleSaveTableGrading() {
  gradingSaving.value = true;
  try {
    const selectedLevel =
      gradingForm.securityLevelId !== null && gradingForm.securityLevelId !== undefined
        ? levelMap.value[String(gradingForm.securityLevelId)]
        : null;

    if (canConfirmTableGrading.value) {
      const { error } = await fetchConfirmTableGrading({
        tableIds: [props.tableDetail.tableId],
        categoryId: gradingForm.categoryId,
        securityLevelId: gradingForm.securityLevelId,
        acquireModeCode: gradingForm.acquireModeCode || undefined,
        lock: gradingForm.lock,
        gradingBasis: gradingForm.gradingBasis.trim() || undefined,
        tagIds: gradingForm.tagIds
      });
      if (error) return;
    } else {
      const { error } = await fetchUpdateTableGovernance(props.tableDetail.tableId, {
        categoryId: gradingForm.categoryId,
        securityLevelId: gradingForm.securityLevelId,
        nationalTier: selectedLevel?.nationalTier,
        recordSensitivityLevel: selectedLevel?.gaLevelCode,
        acquireModeCode: gradingForm.acquireModeCode || undefined,
        gradingStatus: gradingForm.lock ? 'LOCKED' : 'CONFIRMED',
        gradingSource: 'MANUAL',
        gradingBasis: gradingForm.gradingBasis.trim() || undefined
      });
      if (error) return;
      await fetchBindEntityTags({
        entityType: 'TABLE',
        entityId: props.tableDetail.tableId,
        tagIds: gradingForm.tagIds
      }).catch(() => undefined);
    }

    window.$message?.success('表级分类分级与治理标签已更新');
    gradingModalVisible.value = false;
    emit('updated');
  } finally {
    gradingSaving.value = false;
  }
}

async function handleTriggerTableScan() {
  if (!props.tableDetail.tableId || !props.tableDetail.dsId) return;
  scanningTable.value = true;
  try {
    const { error } = await fetchTriggerClassificationScan({
      scopeType: 'TABLE',
      dsId: props.tableDetail.dsId,
      tableId: props.tableDetail.tableId,
      scanMode: 'SAMPLE',
      sampleRowsLimit: 2000,
      async: false
    });
    if (!error) {
      window.$message?.success('敏感字段识别已完成，可前往数据分类分级审核确认');
      emit('updated');
    }
  } finally {
    scanningTable.value = false;
  }
}

function goClassificationWorkbench() {
  router.push({
    path: '/governance/classification',
    query: { tab: 'ledger' }
  });
}

onMounted(loadGovernanceRefs);

const effectiveTableComment = computed(() => props.tableDetail.displayComment || props.tableDetail.displayName || '');

const locationPath = computed(() =>
  [props.tableDetail.dbName, props.tableDetail.schemaName].filter(Boolean).join(' / ')
);

const syncTimeDisplay = computed(() => {
  const raw = (props.tableDetail.lastSyncTime || '').trim();
  if (!raw) return { date: '-', time: '' };
  const parts = raw.split(/\s+/);
  return {
    date: parts[0] || raw,
    time: parts[1] || ''
  };
});

const structureSummary = computed(() => {
  const cols = props.tableDetail.columns || [];
  const totalCols = cols.length || props.tableDetail.columnCount || 0;
  const pkCols = cols.filter(c => c.isPk === '1').map(c => c.columnName);
  const notNullCount = cols.filter(c => c.isNullable === '0').length;
  const commentedCount = cols.filter(c => Boolean((c.displayComment || c.displayName || '').trim())).length;
  const meaningCount = cols.filter(c => Boolean((c.businessMeaning || '').trim())).length;
  const driftCount = cols.filter(c => c.sourceCommentChanged === '1').length;
  const commentCoveragePct = totalCols > 0 ? Math.round((commentedCount * 100) / totalCols) : 0;

  return {
    totalCols,
    pkCols,
    notNullCount,
    commentedCount,
    meaningCount,
    driftCount,
    commentCoveragePct
  };
});

const dailySeries = computed(() => tableVolume.value?.dailySeries || []);
const hasDailySeries = computed(() => dailySeries.value.length > 0);
const reversedDailySeries = computed(() => [...dailySeries.value].reverse());

const latestDailyPoint = computed(() => {
  const list = dailySeries.value;
  return list.length > 0 ? list[list.length - 1] : null;
});

const periodNetDelta = computed(() => dailySeries.value.reduce((sum, item) => sum + Number(item.rowDelta || 0), 0));

interface TooltipItem {
  axisValue?: string;
  marker?: string;
  seriesName?: string;
  value?: number | { value?: number };
}

function buildChartOption(): ECOption {
  const isDark = themeStore.darkMode;
  const series = dailySeries.value;
  const textColor = isDark ? '#cbd5e1' : '#475569';
  const splitColor = isDark ? 'rgba(148,163,184,0.14)' : 'rgba(148,163,184,0.22)';
  const totalColor = isDark ? '#60a5fa' : '#0E42D2';
  const deltaColor = '#f97316';

  return {
    tooltip: {
      trigger: 'axis',
      axisPointer: { type: 'line' },
      formatter: (params: unknown) => {
        const items = (Array.isArray(params) ? params : [params]) as TooltipItem[];
        const lines = items.map(item => {
          const rawVal = typeof item.value === 'object' && item.value !== null ? item.value.value : item.value;
          const num = Number(rawVal ?? 0);
          const prefix = item.seriesName?.includes('净增') && num > 0 ? '+' : '';
          return `${item.marker ?? ''}${item.seriesName ?? ''}：<b>${prefix}${num.toLocaleString('zh-CN')}</b> 行`;
        });
        return [items[0]?.axisValue ?? '', ...lines].join('<br/>');
      }
    },
    legend: { top: 0, textStyle: { color: textColor } },
    grid: { left: 56, right: 24, top: 36, bottom: 26 },
    xAxis: {
      type: 'category',
      boundaryGap: series.length <= 1,
      data: series.map(s => s.dataDate),
      axisLabel: { color: textColor, fontSize: 11 }
    },
    yAxis: {
      type: 'value',
      name: '行数',
      nameTextStyle: { color: textColor },
      axisLabel: {
        color: textColor,
        fontSize: 11,
        formatter: (v: number) =>
          Math.abs(v) >= 10000 ? `${(v / 10000).toFixed(v % 10000 === 0 ? 0 : 1)}万` : String(v)
      },
      splitLine: { lineStyle: { color: splitColor } }
    },
    series: [
      {
        name: '表总行数',
        type: 'line',
        smooth: true,
        symbol: 'circle',
        symbolSize: 6,
        data: series.map(s => s.rowCount),
        lineStyle: { width: 2.5, color: totalColor },
        itemStyle: { color: totalColor },
        areaStyle: {
          color: {
            type: 'linear',
            x: 0,
            y: 0,
            x2: 0,
            y2: 1,
            colorStops: [
              { offset: 0, color: isDark ? 'rgba(96,165,250,0.22)' : 'rgba(14,66,210,0.16)' },
              { offset: 1, color: isDark ? 'rgba(96,165,250,0.01)' : 'rgba(14,66,210,0.01)' }
            ]
          }
        }
      },
      {
        name: '每日净增',
        type: 'line',
        smooth: true,
        symbol: 'circle',
        symbolSize: 6,
        lineStyle: { width: 2, color: deltaColor, type: 'dashed' },
        itemStyle: { color: deltaColor },
        data: series.map(s => ({
          value: s.rowDelta,
          itemStyle: { color: s.rowDelta < 0 ? '#f43f5e' : deltaColor }
        }))
      }
    ]
  };
}

const { domRef: chartRef, updateOptions } = useEcharts(buildChartOption);

async function refreshVolumeChart() {
  if (!hasDailySeries.value || volumeViewMode.value !== 'chart') return;
  await nextTick();
  await updateOptions(() => buildChartOption());
}

async function loadTableVolume() {
  if (!props.tableDetail?.tableId || !canQueryVolume.value) {
    tableVolume.value = null;
    return;
  }
  volLoading.value = true;
  try {
    const { data, error } = await fetchGetTableVolume(props.tableDetail.tableId, days.value);
    if (!error && data) {
      tableVolume.value = data;
      await refreshVolumeChart();
    }
  } finally {
    volLoading.value = false;
  }
}

async function handleCopyFqn() {
  const fqn = (props.tableDetail.fqn || '').trim();
  if (!fqn) return;
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(fqn);
    } else {
      const textarea = document.createElement('textarea');
      textarea.value = fqn;
      textarea.style.position = 'fixed';
      textarea.style.opacity = '0';
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand('copy');
      document.body.removeChild(textarea);
    }
    window.$message?.success('已复制全限定名 FQN');
  } catch {
    window.$message?.warning('复制失败，请手动选中复制');
  }
}

async function handleSaveTableComment(comment: string) {
  savingComment.value = true;
  try {
    const { error } = await fetchUpdateTableComment(props.tableDetail.tableId, comment);
    if (!error) {
      window.$message?.success('表注释已更新');
      emit('updated');
    }
  } finally {
    savingComment.value = false;
  }
}

async function handleResetTableComment() {
  savingComment.value = true;
  try {
    const { error } = await fetchResetTableComment(props.tableDetail.tableId);
    if (!error) {
      window.$message?.success('已还原为数据库物理原注释');
      emit('updated');
    }
  } finally {
    savingComment.value = false;
  }
}

async function handleAckSourceComment() {
  savingComment.value = true;
  try {
    const { error } = await fetchAckTableSourceComment(props.tableDetail.tableId);
    if (!error) {
      window.$message?.success('已确认保留当前表注释');
      emit('updated');
    }
  } finally {
    savingComment.value = false;
  }
}

async function handleSaveTableMeaning(meaning: string) {
  savingMeaning.value = true;
  try {
    const { error } = await fetchUpdateTableBusinessMeaning(props.tableDetail.tableId, meaning);
    if (!error) {
      window.$message?.success('表业务含义已更新');
      emit('updated');
    }
  } finally {
    savingMeaning.value = false;
  }
}

const dailyColumns = computed<DataTableColumns<Api.Metadata.TableDailyVolumePoint>>(() => [
  {
    key: 'dataDate',
    title: '统计日期',
    width: 116,
    render: row => <span class="text-12px text-slate-600 tabular-nums dark:text-slate-300">{row.dataDate}</span>
  },
  {
    key: 'rowCount',
    title: '当日行数',
    minWidth: 110,
    align: 'right',
    render: row => <span class="text-12.5px font-500 font-mono tabular-nums">{formatCount(row.rowCount)}</span>
  },
  {
    key: 'rowDelta',
    title: '日净增行',
    minWidth: 110,
    align: 'right',
    render: row => (
      <span
        class={[
          'text-12.5px font-mono tabular-nums font-600',
          row.rowDelta > 0
            ? 'text-emerald-600 dark:text-emerald-400'
            : row.rowDelta < 0
              ? 'text-rose-500'
              : 'explorer-muted'
        ]}
      >
        {formatDelta(row.rowDelta)}
      </span>
    )
  },
  {
    key: 'rowDeltaRate',
    title: '日环比',
    minWidth: 96,
    align: 'right',
    render: row => <span class="text-12px font-mono tabular-nums">{row.rowDeltaRate ?? 0}%</span>
  },
  {
    key: 'storageBytes',
    title: '存储容量',
    minWidth: 110,
    align: 'right',
    render: row => <span class="text-12px font-mono tabular-nums">{formatBytes(row.storageBytes)}</span>
  },
  {
    key: 'storageDelta',
    title: '容量日变',
    minWidth: 110,
    align: 'right',
    render: row => <span class="text-12px text-slate-500 font-mono tabular-nums">{formatBytesDelta(row.storageDelta)}</span>
  },
  {
    key: 'anomalyFlag',
    title: '波动状态',
    width: 102,
    align: 'center',
    render: row => <DictTag size="small" value={row.anomalyFlag} dictCode="meta_volume_anomaly" />
  }
]);

async function loadCatalogSummary() {
  const tableId = props.tableDetail?.tableId;
  if (!tableId || !canQueryCatalog.value) {
    catalogSummary.value = null;
    return;
  }
  const { data, error } = await fetchGetCatalogSummaryByTable(tableId);
  if (!error && data) {
    catalogSummary.value = data;
  } else {
    catalogSummary.value = null;
  }
}

async function handleOneClickPreCatalog() {
  if (!props.tableDetail?.tableId) return;
  preCatalogLoading.value = true;
  try {
    const { data, error } = await fetchPreCatalogFromTables([props.tableDetail.tableId]);
    if (!error && data) {
      window.$message?.success(
        data.createdCount > 0 ? '已生成数据资源目录草稿，可在编目工作台完善并提交注册' : '该表已存在关联的数据资源目录'
      );
      await loadCatalogSummary();
    }
  } finally {
    preCatalogLoading.value = false;
  }
}

function goCatalogPortal() {
  if (catalogSummary.value?.cataloged && catalogSummary.value.lifecycleStatus === 'ENABLED') {
    router.push('/catalog/marketplace');
  } else {
    router.push('/catalog/workbench');
  }
}

const governanceMoreOptions = computed<DropdownOption[]>(() => {
  const opts: DropdownOption[] = [];
  if (canScanClassification.value) {
    opts.push({
      key: 'scan',
      label: scanningTable.value ? '敏感字段识别中...' : '立即识别敏感字段',
      disabled: scanningTable.value
    });
  }
  if (canQueryCatalog.value && !catalogSummary.value?.cataloged && hasAuth('governance:catalog:edit')) {
    opts.push({
      key: 'preCatalog',
      label: preCatalogLoading.value ? '预编目生成中...' : '一键预编目',
      disabled: preCatalogLoading.value
    });
  } else if (canQueryCatalog.value && catalogSummary.value?.cataloged) {
    opts.push({
      key: 'catalogPortal',
      label: catalogSummary.value.lifecycleStatus === 'ENABLED' ? '查看资源超市' : '前往编目工作台'
    });
  }
  if (canOpenClassificationPage.value) {
    if (opts.length > 0) {
      opts.push({ type: 'divider', key: 'div-gov' });
    }
    opts.push({ key: 'classification', label: '前往数据分类分级' });
  }
  return opts;
});

function handleGovernanceMoreSelect(key: string | number) {
  if (key === 'scan') {
    handleTriggerTableScan();
  } else if (key === 'preCatalog') {
    handleOneClickPreCatalog();
  } else if (key === 'catalogPortal') {
    goCatalogPortal();
  } else if (key === 'classification') {
    goClassificationWorkbench();
  }
}

const dayChoices = [
  { label: '近 7 天', value: 7 },
  { label: '近 30 天', value: 30 },
  { label: '近 90 天', value: 90 }
] as const;

watch(
  () => props.tableDetail?.tableId,
  val => {
    if (val) {
      loadTableVolume();
      loadCatalogSummary();
    }
  },
  { immediate: true }
);

watch(days, () => loadTableVolume());

watch(volumeViewMode, mode => {
  if (mode === 'chart') {
    refreshVolumeChart();
  }
});

watch(
  () => themeStore.darkMode,
  () => refreshVolumeChart()
);
</script>

<template>
  <div class="flex-col-stretch gap-12px">
    <!-- 第 1 层：统一细线分隔 4 列核心资产指标带 -->
    <section
      class="explorer-metric-strip grid-cols-1 divide-y divide-slate-200/70 sm:grid-cols-2 lg:grid-cols-4 dark:divide-white/8 lg:divide-x lg:divide-y-0"
    >
      <!-- 1. 当前行数 -->
      <div class="explorer-metric-cell">
        <div class="explorer-muted text-12px font-500">当前行数</div>
        <div class="mt-6px text-22px text-primary font-700 tabular-nums">
          {{ formatCount(tableDetail.rowCount) }}
        </div>
        <div class="mt-4px text-12px tabular-nums">
          <template v-if="latestDailyPoint">
            <span class="explorer-muted">最近日净增</span>
            <span
              :class="
                latestDailyPoint.rowDelta > 0
                  ? 'text-emerald-600 font-600 dark:text-emerald-400'
                  : latestDailyPoint.rowDelta < 0
                    ? 'text-rose-600 font-600 dark:text-rose-400'
                    : 'explorer-muted'
              "
            >
              {{ formatDelta(latestDailyPoint.rowDelta) }}
            </span>
          </template>
          <span v-else class="explorer-muted">暂无日环比快照</span>
        </div>
      </div>

      <!-- 2. 存储容量 -->
      <div class="explorer-metric-cell">
        <div class="explorer-muted text-12px font-500">存储容量</div>
        <div class="mt-6px text-22px text-slate-900 font-700 tabular-nums dark:text-slate-100">
          {{ formatBytes(tableDetail.storageBytes) }}
        </div>
        <div class="explorer-muted mt-4px text-12px tabular-nums">
          {{ latestDailyPoint ? `最近日变 ${formatBytesDelta(latestDailyPoint.storageDelta)}` : '元数据同步自动采集' }}
        </div>
      </div>

      <!-- 3. 字段规模 -->
      <div class="explorer-metric-cell">
        <div class="flex items-center justify-between gap-4px text-12px font-500">
          <span class="explorer-muted">字段规模</span>
          <NTag v-if="structureSummary.driftCount > 0" size="tiny" :bordered="false" type="warning">
            {{ structureSummary.driftCount }} 列源注释已变
          </NTag>
        </div>
        <div class="mt-6px text-22px text-slate-900 font-700 tabular-nums dark:text-slate-100">
          {{ structureSummary.totalCols }}
          <span class="explorer-muted text-12px font-normal">列</span>
        </div>
        <div class="explorer-muted mt-4px text-12px tabular-nums">
          主键 {{ structureSummary.pkCols.length }} 列 · 非空 {{ structureSummary.notNullCount }} 列
        </div>
      </div>

      <!-- 4. 最近同步 -->
      <div class="explorer-metric-cell">
        <div class="flex items-center justify-between gap-4px text-12px font-500">
          <span class="explorer-muted">最近同步</span>
          <DictTag
            v-if="tableVolume?.latestAnomalyFlag"
            size="tiny"
            :bordered="false"
            :value="tableVolume.latestAnomalyFlag"
            dict-code="meta_volume_anomaly"
          />
        </div>
        <div class="mt-6px text-20px text-slate-900 font-700 tabular-nums dark:text-slate-100">
          {{ syncTimeDisplay.date }}
        </div>
        <div class="explorer-muted mt-4px text-12px tabular-nums">
          {{ syncTimeDisplay.time ? `同步时刻 ${syncTimeDisplay.time}` : '尚未执行元数据同步' }}
        </div>
      </div>
    </section>

    <!-- 第 2 层：左 60% 资产语义说明 / 右 40% 物理定位与结构摘要 -->
    <div class="grid grid-cols-1 gap-12px lg:grid-cols-24">
      <!-- 左侧：资产语义说明 -->
      <section class="explorer-panel flex flex-col gap-14px p-16px lg:col-span-14">
        <div class="flex flex-wrap items-center justify-between gap-8px">
          <h3 class="m-0 text-14px text-slate-900 font-600 dark:text-slate-100">资产语义说明</h3>
          <span v-if="hasAuth('metadata:catalog:edit')" class="explorer-muted text-12px">
            双击内容或点击右侧按钮就地维护
          </span>
        </div>

        <div class="flex flex-col gap-6px">
          <div class="flex flex-wrap items-center justify-between gap-6px text-12.5px">
            <div class="flex items-center gap-6px">
              <span class="text-slate-800 font-600 dark:text-slate-200">表注释</span>
              <NTag v-if="tableDetail.sourceCommentChanged === '1'" size="tiny" :bordered="false" type="warning">
                源注释已变
              </NTag>
              <NTag v-else-if="tableDetail.commentModified" size="tiny" :bordered="false" type="warning">已修订</NTag>
            </div>
            <span class="explorer-muted text-12px">修订后悬停可溯源物理注释</span>
          </div>
          <CommentInlineCell
            :display-comment="effectiveTableComment"
            :source-comment="tableDetail.sourceComment || ''"
            :comment-modified="Boolean(tableDetail.commentModified)"
            :source-comment-changed="tableDetail.sourceCommentChanged"
            :updated-by-name="tableDetail.commentUpdatedByName || ''"
            :updated-time="tableDetail.commentUpdatedTime || ''"
            :editable="hasAuth('metadata:catalog:edit')"
            :saving="savingComment"
            multiline
            placeholder="暂无表注释，点击右侧「补充」或双击输入简洁表注释"
            @save="handleSaveTableComment"
            @reset="handleResetTableComment"
            @ack-source-change="handleAckSourceComment"
          />
        </div>

        <div class="flex flex-col gap-6px">
          <div class="flex flex-wrap items-center justify-between gap-6px text-12.5px">
            <span class="text-slate-800 font-600 dark:text-slate-200">业务含义</span>
            <span class="explorer-muted text-12px">独立存储 · 同步永不覆盖</span>
          </div>
          <BusinessMeaningCell
            :value="tableDetail.businessMeaning || ''"
            :editable="hasAuth('metadata:catalog:edit')"
            :saving="savingMeaning"
            multiline
            placeholder="暂无业务含义，点击右侧「补充」或双击写下业务用途、统计口径、上游来源与使用注意事项"
            input-placeholder="自由补充该表的业务用途、统计口径、上游来源、更新频次与注意事项"
            @save="handleSaveTableMeaning"
          />
        </div>
      </section>

      <!-- 右侧：物理定位与结构摘要 -->
      <section class="explorer-panel flex flex-col gap-10px p-16px lg:col-span-10">
        <h3 class="m-0 text-14px text-slate-900 font-600 dark:text-slate-100">物理定位与结构摘要</h3>

        <div class="flex flex-col divide-y divide-slate-100 text-12.5px dark:divide-white/8">
          <div class="flex items-center justify-between gap-12px pb-9px">
            <span class="explorer-muted shrink-0">所属数据源</span>
            <span class="truncate text-right text-slate-900 font-500 dark:text-slate-100">
              {{ tableDetail.dsName || '-' }}
            </span>
          </div>

          <div class="flex items-center justify-between gap-12px py-9px">
            <span class="explorer-muted shrink-0">库 / Schema</span>
            <span class="truncate text-right text-slate-800 font-mono dark:text-slate-200">
              {{ locationPath || '-' }}
            </span>
          </div>

          <div class="flex items-center justify-between gap-12px py-9px">
            <span class="explorer-muted shrink-0">物理主键</span>
            <div
              v-if="structureSummary.pkCols.length > 0"
              class="min-w-0 flex flex-wrap items-center justify-end gap-4px"
            >
              <NTag size="tiny" :bordered="false" type="warning">PK</NTag>
              <span
                v-for="pk in structureSummary.pkCols.slice(0, 3)"
                :key="pk"
                class="truncate text-12px text-slate-900 font-500 font-mono dark:text-slate-100"
              >
                {{ pk }}
              </span>
              <span v-if="structureSummary.pkCols.length > 3" class="explorer-muted text-12px">
                +{{ structureSummary.pkCols.length - 3 }}
              </span>
            </div>
            <span v-else class="explorer-muted">无物理主键</span>
          </div>

          <div class="flex items-center justify-between gap-12px py-9px">
            <span class="explorer-muted shrink-0">字段注释覆盖</span>
            <div class="flex items-center gap-6px tabular-nums">
              <span class="text-slate-800 font-500 dark:text-slate-200">
                {{ structureSummary.commentedCount }} / {{ structureSummary.totalCols }} 列
              </span>
              <span class="explorer-pill !text-11.5px">{{ structureSummary.commentCoveragePct }}%</span>
            </div>
          </div>

          <div class="flex items-center justify-between gap-12px py-9px">
            <span class="explorer-muted shrink-0">字段业务含义</span>
            <span class="text-slate-800 font-500 tabular-nums dark:text-slate-200">
              {{ structureSummary.meaningCount }} / {{ structureSummary.totalCols }} 列
            </span>
          </div>

          <div class="flex flex-col gap-6px pt-9px">
            <div class="flex items-center justify-between gap-8px">
              <span class="explorer-muted">全限定名 FQN</span>
              <NButton text size="tiny" type="primary" @click="handleCopyFqn">
                <template #icon>
                  <icon-carbon-copy class="text-12px" />
                </template>
                复制
              </NButton>
            </div>
            <div
              class="break-all rd-6px bg-slate-50 px-9px py-7px text-12px text-slate-700 leading-relaxed font-mono dark:bg-white/5 dark:text-slate-300"
            >
              {{ tableDetail.fqn || '-' }}
            </div>
          </div>
        </div>
      </section>
    </div>

    <!-- 第 2.5 层：安全分类分级与治理属性（清爽 2 列细线键值清单 + 克制 2 控件操作栏） -->
    <section class="explorer-panel flex flex-col gap-10px p-16px">
      <div class="flex flex-wrap items-center justify-between gap-8px">
        <div class="flex flex-wrap items-center gap-8px">
          <h3 class="m-0 text-14px text-slate-900 font-600 dark:text-slate-100">安全分类分级与治理属性</h3>
          <DictTag
            v-if="tableDetail.gradingStatus"
            size="tiny"
            :bordered="false"
            :value="tableDetail.gradingStatus"
            dict-code="gov_grading_status"
          />
        </div>
        <div class="flex items-center gap-8px">
          <NButton v-if="canEditGovernance" size="small" secondary @click="openGradingModal">
            <template #icon>
              <icon-carbon-edit class="text-14px" />
            </template>
            编辑分类分级
          </NButton>
          <NDropdown
            v-if="governanceMoreOptions.length > 0"
            trigger="click"
            placement="bottom-end"
            :options="governanceMoreOptions"
            @select="handleGovernanceMoreSelect"
          >
            <NButton size="small" secondary :loading="scanningTable || preCatalogLoading">
              更多治理
              <icon-carbon-chevron-down class="ml-4px text-13px" />
            </NButton>
          </NDropdown>
        </div>
      </div>

      <div class="grid grid-cols-1 gap-x-28px text-12.5px lg:grid-cols-2">
        <div class="flex items-center justify-between gap-12px border-b border-slate-100 py-10px dark:border-white/8">
          <span class="explorer-muted shrink-0">安全级别</span>
          <div class="flex flex-wrap items-center justify-end gap-6px">
            <span
              v-if="currentSecurityLevel"
              class="inline-flex items-center gap-5px text-13px font-600"
              :style="{ color: currentSecurityLevel.colorHex || undefined }"
            >
              <span
                class="h-7px w-7px rd-full"
                :style="{ backgroundColor: currentSecurityLevel.colorHex || '#3b82f6' }"
              />
              {{ currentSecurityLevel.levelCode }} {{ currentSecurityLevel.levelName }}
            </span>
            <NTag v-if="isDerivedSecurityLevel" size="tiny" :bordered="false" type="warning">记录级派生</NTag>
            <NTag
              v-if="!currentSecurityLevel && tableDetail.recordSensitivityLevel"
              size="tiny"
              :bordered="false"
              type="warning"
            >
              记录敏感级 {{ tableDetail.recordSensitivityLevel }}
            </NTag>
            <span v-else-if="!currentSecurityLevel" class="explorer-muted">未定级</span>
            <DictTag
              v-if="effectiveNationalTier"
              size="tiny"
              :bordered="false"
              :value="effectiveNationalTier"
              dict-code="gov_national_tier"
            />
          </div>
        </div>

        <div class="flex items-center justify-between gap-12px border-b border-slate-100 py-10px dark:border-white/8">
          <span class="explorer-muted shrink-0">业务分类目录</span>
          <span
            class="truncate text-right font-500"
            :class="currentCategoryName ? 'text-slate-900 dark:text-slate-100' : 'explorer-muted'"
          >
            {{ currentCategoryName || '未归类' }}
          </span>
        </div>

        <div class="flex items-center justify-between gap-12px border-b border-slate-100 py-10px dark:border-white/8">
          <span class="explorer-muted shrink-0">采集手段</span>
          <div class="flex items-center justify-end">
            <DictTag
              v-if="tableDetail.acquireModeCode"
              size="tiny"
              :bordered="false"
              :value="tableDetail.acquireModeCode"
              dict-code="meta_ga_acquire_mode"
            />
            <span v-else class="explorer-muted">未标注</span>
          </div>
        </div>

        <div class="flex items-center justify-between gap-12px border-b border-slate-100 py-10px dark:border-white/8">
          <span class="explorer-muted shrink-0">资产治理标签</span>
          <div v-if="tableDetail.tags?.length" class="flex flex-wrap items-center justify-end gap-4px">
            <NTag
              v-for="tag in tableDetail.tags"
              :key="tag.tagId"
              size="tiny"
              :bordered="false"
              :color="tag.color ? { color: `${tag.color}1A`, textColor: tag.color } : undefined"
            >
              {{ tag.tagName }}
            </NTag>
          </div>
          <span v-else class="explorer-muted">暂无标签</span>
        </div>

        <div
          v-if="canQueryCatalog"
          class="flex items-center justify-between gap-12px border-b border-slate-100 py-10px dark:border-white/8"
        >
          <span class="explorer-muted shrink-0">数据资源目录</span>
          <div v-if="catalogSummary?.cataloged" class="flex flex-wrap items-center justify-end gap-6px">
            <DictTag
              v-if="catalogSummary.lifecycleStatus"
              size="tiny"
              :bordered="false"
              :value="catalogSummary.lifecycleStatus"
              dict-code="gov_catalog_lifecycle"
            />
            <span class="truncate text-12px text-slate-800 font-mono dark:text-slate-200">
              {{ catalogSummary.resourceBsf || '-' }}
            </span>
          </div>
          <span v-else class="explorer-muted">未编目</span>
        </div>

        <div class="flex items-center justify-between gap-12px border-b border-slate-100 py-10px dark:border-white/8">
          <span class="explorer-muted shrink-0">共享属性</span>
          <div class="flex items-center justify-end">
            <DictTag
              v-if="tableDetail.shareType"
              size="tiny"
              :bordered="false"
              :value="tableDetail.shareType"
              dict-code="meta_share_type"
            />
            <span v-else class="explorer-muted">未标注</span>
          </div>
        </div>

        <div
          class="flex items-center justify-between gap-12px border-b border-slate-100 py-10px lg:border-b-0 dark:border-white/8"
        >
          <span class="explorer-muted shrink-0">保存期限</span>
          <div class="flex items-center justify-end">
            <DictTag
              v-if="tableDetail.retentionPeriod"
              size="tiny"
              :bordered="false"
              :value="tableDetail.retentionPeriod"
              dict-code="meta_retention_period"
            />
            <span v-else class="explorer-muted">未标注</span>
          </div>
        </div>

        <div class="flex items-center justify-between gap-12px py-10px">
          <span class="explorer-muted shrink-0">更新周期</span>
          <div class="flex items-center justify-end">
            <DictTag
              v-if="tableDetail.updateCycleCode"
              size="tiny"
              :bordered="false"
              :value="tableDetail.updateCycleCode"
              dict-code="meta_ga_update_cycle"
            />
            <span v-else class="explorer-muted">未标注</span>
          </div>
        </div>
      </div>

      <div
        v-if="tableDetail.gradingBasis"
        class="rd-6px bg-slate-50 px-12px py-8px text-12.5px text-slate-700 dark:bg-white/5 dark:text-slate-300"
      >
        <span class="explorer-muted font-500">定级依据：</span>
        {{ tableDetail.gradingBasis }}
      </div>
    </section>

    <NModal v-model:show="gradingModalVisible" preset="card" title="编辑表级分类分级与标签" class="w-540px">
      <NForm label-placement="left" :label-width="96" size="small">
        <NFormItem label="业务分类">
          <NTreeSelect
            v-model:value="gradingForm.categoryId"
            clearable
            filterable
            default-expand-all
            :options="categoryTreeOptions"
            placeholder="请选择业务分类目录"
          />
        </NFormItem>
        <NFormItem label="安全级别">
          <NSelect
            v-model:value="gradingForm.securityLevelId"
            clearable
            filterable
            :options="levelSelectOptions"
            placeholder="请选择安全级别（L1~L5）"
          />
        </NFormItem>
        <NFormItem label="采集手段">
          <NSelect
            v-model:value="gradingForm.acquireModeCode"
            clearable
            filterable
            :options="acquireModeOptions"
            placeholder="请选择采集手段"
          />
        </NFormItem>
        <NFormItem label="资产标签">
          <NSelect
            v-model:value="gradingForm.tagIds"
            multiple
            clearable
            filterable
            :options="tagSelectOptions"
            placeholder="请选择资产治理标签"
          />
        </NFormItem>
        <NFormItem label="定级依据">
          <NInput
            v-model:value="gradingForm.gradingBasis"
            type="textarea"
            :rows="2"
            placeholder="可选填写人工定级理由或业务依据"
          />
        </NFormItem>
        <NFormItem label="锁定防覆盖">
          <NSwitch v-model:value="gradingForm.lock" />
          <span class="explorer-muted ml-8px text-12px">锁定后自动定级任务不会覆盖当前级别</span>
        </NFormItem>
      </NForm>
      <template #footer>
        <div class="flex justify-end gap-8px">
          <NButton size="small" @click="gradingModalVisible = false">取消</NButton>
          <NButton size="small" type="primary" :loading="gradingSaving" @click="handleSaveTableGrading">
            确认保存
          </NButton>
        </div>
      </template>
    </NModal>

    <!-- 第 3 层：每日数据量变化趋势（图 / 表同卡切换 + macOS 分段控制器） -->
    <section v-if="canQueryVolume" class="explorer-panel flex flex-col gap-12px p-16px">
      <div class="flex flex-wrap items-center justify-between gap-8px">
        <div class="flex flex-wrap items-center gap-8px">
          <h3 class="m-0 text-14px text-slate-900 font-600 dark:text-slate-100">每日数据量变化趋势</h3>
          <span
            v-if="hasDailySeries"
            class="explorer-pill tabular-nums"
            :class="
              periodNetDelta > 0
                ? '!text-emerald-700 dark:!text-emerald-300'
                : periodNetDelta < 0
                  ? '!text-rose-600 dark:!text-rose-400'
                  : ''
            "
          >
            近 {{ days }} 天累计净增 {{ formatDelta(periodNetDelta) }} 行
          </span>
        </div>

        <div class="flex flex-wrap items-center gap-8px">
          <div class="explorer-segmented" role="group" aria-label="趋势视图切换">
            <button
              type="button"
              class="explorer-seg-btn"
              :class="{ 'is-selected': volumeViewMode === 'chart' }"
              @click="volumeViewMode = 'chart'"
            >
              趋势图
            </button>
            <button
              type="button"
              class="explorer-seg-btn"
              :class="{ 'is-selected': volumeViewMode === 'table' }"
              @click="volumeViewMode = 'table'"
            >
              明细表
            </button>
          </div>
          <div class="explorer-segmented" role="group" aria-label="统计周期">
            <button
              v-for="opt in dayChoices"
              :key="opt.value"
              type="button"
              class="explorer-seg-btn"
              :class="{ 'is-selected': days === opt.value }"
              @click="days = opt.value"
            >
              {{ opt.label }}
            </button>
          </div>
        </div>
      </div>

      <NSpin :show="volLoading">
        <NEmpty
          v-if="!volLoading && !hasDailySeries"
          description="暂无该表每日数据量快照，请先启用日统计并同步"
          class="py-32px"
        />
        <div v-show="hasDailySeries && volumeViewMode === 'chart'" ref="chartRef" class="h-240px w-full" />
        <div v-show="hasDailySeries && volumeViewMode === 'table'" class="explorer-table-wrap">
          <NDataTable
            size="small"
            striped
            :bordered="false"
            :single-line="false"
            :columns="dailyColumns"
            :data="reversedDailySeries"
            :row-key="r => r.dataDate"
            :scroll-x="760"
            :max-height="260"
          />
        </div>
      </NSpin>
    </section>
  </div>
</template>
