<script setup lang="tsx">
import { computed, h, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { useRouter } from 'vue-router';
import { NButton, NDropdown, NProgress, NSwitch, NTag, NTooltip } from 'naive-ui';
import type { DataTableColumns, DropdownOption } from 'naive-ui';
import IconCarbonEdit from '~icons/carbon/edit';
import IconCarbonOverflowMenuHorizontal from '~icons/carbon/overflow-menu-horizontal';
import IconCarbonPlug from '~icons/carbon/plug';
import IconCarbonTrashCan from '~icons/carbon/trash-can';
import IconCarbonView from '~icons/carbon/view';
import {
  fetchBatchDeleteDatasource,
  fetchChangeDatasourceStatus,
  fetchGetDatasourceCategoryTree,
  fetchGetDatasourceList,
  fetchGetDatasourceStats,
  fetchGetDatasourceTypes,
  fetchTestDatasourceConnection
} from '@/service/api/metadata';
import { useAuth } from '@/hooks/business/auth';
import { useDict } from '@/hooks/business/dict';
import DatasourceTypeIcon from '../components/datasource-type-icon.vue';
import SyncScheduleDrawer from '../explorer/modules/sync-schedule-drawer.vue';
import CategoryTreePanel from './modules/category-tree-panel.vue';
import DatasourceDetailDrawer from './modules/datasource-detail-drawer.vue';
import DatasourceWizardDrawer from './modules/datasource-wizard-drawer.vue';

defineOptions({
  name: 'MetadataDatasource'
});

useDict('meta_connect_status');
useDict('meta_source_category');
useDict('meta_ga_source_type');
useDict('meta_ga_acquire_mode');
useDict('meta_ga_update_cycle');
useDict('sys_normal_disable');

const router = useRouter();
const { hasAuth } = useAuth();
const { options: sourceCategoryOptions } = useDict('meta_source_category');

const loading = ref(false);
const catLoading = ref(false);
const catLoadError = ref('');
const viewMode = ref<'card' | 'table'>('card');
const testingIds = ref<Set<string>>(new Set());
const copiedDsId = ref<string | null>(null);
let searchTimer: number | null = null;

const typeMetas = ref<Api.Metadata.DatasourceTypeMeta[]>([]);
const categories = ref<Api.Metadata.DatasourceCategory[]>([]);
const stats = ref<Api.Metadata.DatasourceStats>({
  totalCount: 0,
  onlineCount: 0,
  offlineCount: 0,
  untestedCount: 0,
  avgGaCompleteness: 0,
  categoryDistribution: {},
  typeDistribution: {}
});
const rows = ref<Api.Metadata.Datasource[]>([]);
const total = ref(0);

const searchParams = ref<Api.Metadata.DatasourceSearchParams>({
  pageNum: 1,
  pageSize: 12,
  categoryId: null,
  sourceCategory: null,
  dsType: null,
  connectStatus: null,
  keyword: ''
});

const wizardVisible = ref(false);
const wizardType = ref<NaiveUI.TableOperateType>('add');
const editingDsId = ref<CommonType.IdType | null>(null);

const detailVisible = ref(false);
const detailDsId = ref<CommonType.IdType | null>(null);

const syncDrawerVisible = ref(false);
const syncDrawerDs = ref<Api.Metadata.Datasource | null>(null);

interface EngineBadgePreset {
  short: string;
  toneCls: string;
}

const ENGINE_BADGE_MAP: Record<string, EngineBadgePreset> = {
  postgresql: { short: 'PGSQL', toneCls: 'ds-tint-primary' },
  postgres: { short: 'PGSQL', toneCls: 'ds-tint-primary' },
  dm: { short: 'DM8', toneCls: 'ds-tint-primary' },
  dameng: { short: 'DM8', toneCls: 'ds-tint-primary' },
  kingbase: { short: 'KINGBASE', toneCls: 'ds-tint-error' },
  oracle: { short: 'ORACLE', toneCls: 'ds-tint-error' },
  mysql: { short: 'MYSQL', toneCls: 'ds-tint-warning' },
  doris: { short: 'DORIS', toneCls: 'ds-tint-primary' },
  clickhouse: { short: 'CK', toneCls: 'ds-tint-warning' },
  opensearch: { short: 'SEARCH', toneCls: 'ds-tint-warning' },
  elasticsearch: { short: 'ES', toneCls: 'ds-tint-warning' },
  kafka: { short: 'KAFKA', toneCls: 'ds-tint-warning' },
  s3: { short: 'S3/OBJ', toneCls: 'ds-tint-success' },
  minio: { short: 'S3/OBJ', toneCls: 'ds-tint-success' },
  mongodb: { short: 'MONGO', toneCls: 'ds-tint-success' }
};

function getEngineBadge(dsType?: string): EngineBadgePreset {
  const key = (dsType || '').toLowerCase();
  return ENGINE_BADGE_MAP[key] || { short: (dsType || 'DB').toUpperCase().slice(0, 8), toneCls: 'ds-tint-muted' };
}

/** 复刻 Tianshu Governance Prototype / tianshu-ui-master 统计数字平滑计数动效 */
function useAnimatedCount(source: () => number, duration = 560) {
  const display = ref(0);
  let rafId = 0;

  watch(
    source,
    newVal => {
      cancelAnimationFrame(rafId);
      const start = display.value;
      const diff = newVal - start;
      if (diff === 0) return;
      const startTime = performance.now();
      const step = (now: number) => {
        const progress = Math.min((now - startTime) / duration, 1);
        const ease = 1 - (1 - progress) ** 3;
        display.value = Math.round(start + diff * ease);
        if (progress < 1) {
          rafId = requestAnimationFrame(step);
        }
      };
      rafId = requestAnimationFrame(step);
    },
    { immediate: true }
  );

  onBeforeUnmount(() => cancelAnimationFrame(rafId));
  return display;
}

const activeTypeCount = computed(
  () => Object.values(stats.value.typeDistribution || {}).filter(count => count > 0).length
);

const animTotal = useAnimatedCount(() => stats.value.totalCount);
const animTypes = useAnimatedCount(() => activeTypeCount.value);
const animOnline = useAnimatedCount(() => stats.value.onlineCount);
const animOffline = useAnimatedCount(() => stats.value.offlineCount);

const statCards = computed(() => [
  {
    key: 'total',
    label: '数据源总数',
    value: animTotal.value,
    unit: '个',
    accent: '#0E42D2',
    tintCls: 'ds-tint-primary',
    iconBg: 'linear-gradient(135deg, #EFF6FF 0%, #DBEAFE 100%)',
    active: !searchParams.value.connectStatus,
    clickable: true,
    onClick: () => handleSelectConnectStatus(null)
  },
  {
    key: 'types',
    label: '数据源类型',
    value: animTypes.value,
    unit: '种',
    accent: '#D25F00',
    tintCls: 'ds-tint-warning',
    iconBg: 'linear-gradient(135deg, #FFF7ED 0%, #FFEDD5 100%)',
    active: false,
    clickable: false,
    onClick: () => {}
  },
  {
    key: 'online',
    label: '在线数量',
    value: animOnline.value,
    unit: '个',
    accent: '#009A29',
    tintCls: 'ds-tint-success',
    iconBg: 'linear-gradient(135deg, #ECFDF5 0%, #D1FAE5 100%)',
    active: searchParams.value.connectStatus === '1',
    clickable: true,
    onClick: () => toggleKpiFilter('1')
  },
  {
    key: 'offline',
    label: '离线数量',
    value: animOffline.value,
    unit: '个',
    accent: '#CB2634',
    tintCls: 'ds-tint-error',
    iconBg: 'linear-gradient(135deg, #FEF2F2 0%, #FEE2E2 100%)',
    active: searchParams.value.connectStatus === '2',
    clickable: true,
    onClick: () => toggleKpiFilter('2')
  }
]);

const dsTypeFilterOptions = computed(() =>
  typeMetas.value
    .filter(t => t.supported)
    .map(t => ({
      label: t.displayName,
      value: t.dsType
    }))
);

const previewEngineTypes = computed(() => {
  const supported = typeMetas.value.filter(t => t.supported).map(t => t.dsType);
  return supported.length > 0 ? supported.slice(0, 5) : ['postgresql', 'mysql', 'dm', 'kingbase', 'doris'];
});

const selectedCategoryName = computed(() => {
  if (!searchParams.value.categoryId) return '全部数据源';
  const target = String(searchParams.value.categoryId);
  const findName = (list: Api.Metadata.DatasourceCategory[]): string => {
    for (const item of list) {
      if (String(item.categoryId) === target) return item.categoryName;
      if (item.children?.length) {
        const hit = findName(item.children);
        if (hit) return hit;
      }
    }
    return '';
  };
  return findName(categories.value) || '全部数据源';
});

const hasActiveFilters = computed(() =>
  Boolean(
    searchParams.value.keyword?.trim() ||
      searchParams.value.dsType ||
      searchParams.value.sourceCategory ||
      searchParams.value.connectStatus ||
      searchParams.value.categoryId
  )
);

const showGhostAddCard = computed(
  () =>
    hasAuth('metadata:datasource:add') &&
    searchParams.value.pageNum === 1 &&
    !searchParams.value.keyword?.trim() &&
    !searchParams.value.dsType &&
    !searchParams.value.connectStatus &&
    rows.value.length > 0 &&
    rows.value.length <= 2
);

const statusPills = computed<Array<{ label: string; value: Api.Metadata.ConnectStatus | null; count: number }>>(() => [
  { label: '全部', value: null, count: stats.value.totalCount },
  { label: '在线', value: '1', count: stats.value.onlineCount },
  { label: '离线', value: '2', count: stats.value.offlineCount },
  { label: '待检测', value: '0', count: stats.value.untestedCount }
]);

function getStatusMeta(item: Api.Metadata.Datasource) {
  if (item.status === '1') {
    return {
      label: '已停用',
      dotClass: 'bg-slate-400',
      textClass: 'text-slate-400',
      live: false
    };
  }
  if (item.connectStatus === '1') {
    return {
      label: '在线正常',
      dotClass: 'bg-emerald-500',
      textClass: 'text-emerald-600 dark:text-emerald-400',
      live: true
    };
  }
  if (item.connectStatus === '2') {
    return {
      label: '离线告警',
      dotClass: 'bg-rose-500',
      textClass: 'text-rose-600 dark:text-rose-400',
      live: false
    };
  }
  return {
    label: '待检测',
    dotClass: 'bg-amber-400',
    textClass: 'text-amber-600 dark:text-amber-400',
    live: false
  };
}

function getCompletenessTone(score: number) {
  if (score >= 80) return 'text-emerald-600 dark:text-emerald-400';
  if (score >= 40) return 'text-primary';
  return 'text-slate-400';
}

function formatPrototypeTime(raw?: string) {
  if (!raw) return '-';
  if (raw.length >= 16) return raw.slice(5, 16);
  return raw;
}

async function loadMetaContext() {
  catLoading.value = true;
  catLoadError.value = '';
  try {
    const [typeRes, catRes, statsRes] = await Promise.all([
      fetchGetDatasourceTypes(),
      fetchGetDatasourceCategoryTree(),
      fetchGetDatasourceStats()
    ]);
    if (!typeRes.error && typeRes.data) typeMetas.value = typeRes.data;
    if (!catRes.error && catRes.data) {
      categories.value = catRes.data;
    } else if (catRes.error) {
      catLoadError.value = catRes.error.response?.data?.msg || '分类树加载失败，请点击重试';
    }
    if (!statsRes.error && statsRes.data) stats.value = statsRes.data;
  } finally {
    catLoading.value = false;
  }
}

async function loadList() {
  loading.value = true;
  try {
    const { data, error } = await fetchGetDatasourceList(searchParams.value);
    if (!error && data) {
      rows.value = data.rows || [];
      total.value = data.total || 0;
    }
  } finally {
    loading.value = false;
  }
}

async function refreshAll() {
  await Promise.all([loadMetaContext(), loadList()]);
}

function handleSearch() {
  searchParams.value.pageNum = 1;
  loadList();
}

function handleKeywordInput() {
  if (searchTimer !== null) {
    window.clearTimeout(searchTimer);
  }
  searchTimer = window.setTimeout(() => {
    handleSearch();
  }, 320);
}

function handleSelectConnectStatus(status: Api.Metadata.ConnectStatus | null) {
  searchParams.value.connectStatus = status;
  handleSearch();
}

function toggleKpiFilter(status: Api.Metadata.ConnectStatus) {
  searchParams.value.connectStatus = searchParams.value.connectStatus === status ? null : status;
  handleSearch();
}

function handleReset() {
  searchParams.value = {
    pageNum: 1,
    pageSize: searchParams.value.pageSize,
    categoryId: null,
    sourceCategory: null,
    dsType: null,
    connectStatus: null,
    keyword: ''
  };
  loadList();
}

function handleAdd() {
  wizardType.value = 'add';
  editingDsId.value = null;
  wizardVisible.value = true;
}

function handleEdit(row: Api.Metadata.Datasource) {
  wizardType.value = 'edit';
  editingDsId.value = row.dsId;
  wizardVisible.value = true;
}

function handleDetail(row: Api.Metadata.Datasource) {
  detailDsId.value = row.dsId;
  detailVisible.value = true;
}

function handleOpenSyncSchedule(row: Api.Metadata.Datasource) {
  syncDrawerDs.value = row;
  syncDrawerVisible.value = true;
}

function handleOpenExplorer(row: Api.Metadata.Datasource) {
  router.push({
    path: '/metadata/explorer',
    query: { dsId: String(row.dsId) }
  });
}

async function handleCopyConn(row: Api.Metadata.Datasource) {
  if (!row.connSummary) return;
  try {
    await navigator.clipboard.writeText(row.connSummary);
    copiedDsId.value = String(row.dsId);
    window.$message?.success('已复制连接地址');
    window.setTimeout(() => {
      if (copiedDsId.value === String(row.dsId)) {
        copiedDsId.value = null;
      }
    }, 1800);
  } catch {
    window.$message?.warning('剪贴板受限，请手动复制');
  }
}

async function handleQuickTest(row: Api.Metadata.Datasource) {
  const key = String(row.dsId);
  testingIds.value.add(key);
  try {
    const { data, error } = await fetchTestDatasourceConnection({
      dsId: row.dsId,
      dsType: row.dsType
    });
    if (!error && data) {
      window.$message?.[data.passed ? 'success' : 'error'](`[${row.dsName}] ${data.message}`);
      await refreshAll();
    }
  } finally {
    testingIds.value.delete(key);
  }
}

async function handleToggleStatus(row: Api.Metadata.Datasource, enabled: boolean) {
  const nextStatus: Api.Common.EnableStatus = enabled ? '0' : '1';
  const { error } = await fetchChangeDatasourceStatus(row.dsId, nextStatus);
  if (!error) {
    row.status = nextStatus;
    if (syncDrawerDs.value && String(syncDrawerDs.value.dsId) === String(row.dsId)) {
      syncDrawerDs.value = { ...syncDrawerDs.value, status: nextStatus };
    }
    window.$message?.success(enabled ? '数据源已启用并恢复调度' : '数据源已停用并清理连接池');
  }
}

function confirmDeleteDatasource(row: Api.Metadata.Datasource) {
  window.$dialog?.warning({
    title: '删除数据源',
    content: `确认删除数据源「${row.dsName}」？删除后将不再显示于资产目录。`,
    positiveText: '确认删除',
    negativeText: '取消',
    onPositiveClick: async () => {
      await handleDelete(row.dsId);
    }
  });
}

async function handleDelete(dsId: CommonType.IdType) {
  const { error } = await fetchBatchDeleteDatasource([dsId]);
  if (!error) {
    window.$message?.success('删除数据源成功');
    await refreshAll();
  }
}

function getMoreActionOptions(): DropdownOption[] {
  const opts: DropdownOption[] = [
    {
      label: '查看资产详情',
      key: 'detail',
      icon: () => h(IconCarbonView, { class: 'text-14px' })
    },
    {
      label: '同步调度配置',
      key: 'schedule',
      icon: () => h(IconCarbonPlug, { class: 'text-14px' })
    }
  ];
  if (hasAuth('metadata:datasource:edit')) {
    opts.push({
      label: '编辑连接配置',
      key: 'edit',
      icon: () => h(IconCarbonEdit, { class: 'text-14px' })
    });
  }
  if (hasAuth('metadata:datasource:remove')) {
    opts.push(
      { type: 'divider', key: 'd-del' },
      {
        label: '删除数据源',
        key: 'delete',
        icon: () => h(IconCarbonTrashCan, { class: 'text-14px text-rose-500' }),
        props: { class: '!text-rose-500' }
      }
    );
  }
  return opts;
}

function handleMoreAction(key: string, row: Api.Metadata.Datasource) {
  if (key === 'detail') {
    handleDetail(row);
  } else if (key === 'schedule') {
    handleOpenSyncSchedule(row);
  } else if (key === 'edit') {
    handleEdit(row);
  } else if (key === 'delete') {
    confirmDeleteDatasource(row);
  }
}

watch(
  () => [searchParams.value.categoryId, searchParams.value.sourceCategory],
  () => {
    searchParams.value.pageNum = 1;
    loadList();
  }
);

const tableColumns = computed<DataTableColumns<Api.Metadata.Datasource>>(() => [
  {
    key: 'dsName',
    title: '数据源名称 / 连接地址',
    minWidth: 250,
    render: row => (
      <div class="flex items-center gap-10px">
        <DatasourceTypeIcon type={row.dsType} size={32} />
        <div class="min-w-0 flex-1">
          <div class="flex items-center gap-6px">
            <button
              type="button"
              class="group inline-flex max-w-full cursor-pointer items-center gap-4px border-0 bg-transparent p-0 text-left text-13px text-slate-800 font-600 transition-colors hover:text-primary dark:text-slate-100"
              onClick={() => handleDetail(row)}
            >
              <span class="truncate">{row.dsName}</span>
            </button>
            {row.status === '1' && (
              <NTag size="tiny" bordered={false} type="warning" class="shrink-0">
                停用
              </NTag>
            )}
          </div>
          <div class="mt-2px truncate text-11.5px text-slate-400 font-mono">{row.connSummary}</div>
        </div>
      </div>
    )
  },
  {
    key: 'dsType',
    title: '引擎 / 分类',
    width: 148,
    render: row => (
      <div class="flex flex-col gap-1px text-12px">
        <span class="text-slate-700 font-500 dark:text-slate-200">{row.dsTypeLabel || row.dsType}</span>
        <span class="text-11px text-slate-400">{row.categoryName || '未分类'}</span>
      </div>
    )
  },
  {
    key: 'tableCount',
    title: '已纳管表',
    width: 96,
    align: 'right',
    render: row =>
      (row.tableCount || 0) > 0 ? (
        <span class="text-12.5px text-slate-800 font-600 tabular-nums dark:text-slate-100">
          {row.tableCount} 张
        </span>
      ) : (
        <span class="text-11.5px text-slate-400">待同步</span>
      )
  },
  {
    key: 'connectStatus',
    title: '连接状态',
    width: 100,
    align: 'center',
    render: row => {
      const meta = getStatusMeta(row);
      return (
        <span class={`inline-flex items-center gap-6px text-12px font-500 ${meta.textClass}`}>
          <span class={`h-7px w-7px rd-full ${meta.dotClass} ${meta.live ? 'dot-live' : ''}`} />
          <span>{meta.label}</span>
        </span>
      );
    }
  },
  {
    key: 'gaCompletenessScore',
    title: '治理完整度',
    width: 128,
    render: row => {
      const score = row.gaCompletenessScore || 0;
      return (
        <div class="flex items-center gap-8px">
          <NProgress
            type="line"
            percentage={score}
            showIndicator={false}
            height={5}
            status={score >= 80 ? 'success' : score >= 40 ? 'info' : 'default'}
          />
          <span class={`w-34px text-right text-11.5px font-500 tabular-nums ${getCompletenessTone(score)}`}>
            {score > 0 ? `${score}%` : '待补'}
          </span>
        </div>
      );
    }
  },
  {
    key: 'appName',
    title: '来源应用 / 单位',
    minWidth: 140,
    ellipsis: { tooltip: true },
    render: row => (
      <span class="text-12px text-slate-600 dark:text-slate-300">{row.appName || row.ownerOrgName || '-'}</span>
    )
  },
  {
    key: 'status',
    title: '启停',
    width: 72,
    align: 'center',
    render: row => (
      <NSwitch
        size="small"
        value={row.status === '0'}
        disabled={!hasAuth('metadata:datasource:edit')}
        onUpdateValue={val => handleToggleStatus(row, val)}
      />
    )
  },
  {
    key: 'operate',
    title: '操作',
    width: 164,
    align: 'right',
    fixed: 'right',
    render: row => (
      <div class="inline-flex items-center justify-end gap-4px">
        {hasAuth('metadata:catalog:list') && (
          <NButton
            size="tiny"
            secondary
            type={row.status === '1' ? 'default' : 'primary'}
            onClick={() => handleOpenExplorer(row)}
          >
            {row.status === '1' ? '浏览' : '工作台'}
          </NButton>
        )}
        {hasAuth('metadata:datasource:test') && (
          <NTooltip trigger="hover">
            {{
              trigger: () => (
                <NButton
                  size="tiny"
                  quaternary
                  circle
                  loading={testingIds.value.has(String(row.dsId))}
                  onClick={() => handleQuickTest(row)}
                >
                  {{ icon: () => <IconCarbonPlug class="text-14px text-slate-500" /> }}
                </NButton>
              ),
              default: () => '测试连通性'
            }}
          </NTooltip>
        )}
        <NDropdown
          trigger="click"
          placement="bottom-end"
          options={getMoreActionOptions()}
          onSelect={key => handleMoreAction(String(key), row)}
        >
          <NButton size="tiny" quaternary circle>
            {{ icon: () => <IconCarbonOverflowMenuHorizontal class="text-14px text-slate-500" /> }}
          </NButton>
        </NDropdown>
      </div>
    )
  }
]);

onMounted(() => {
  refreshAll();
});
</script>

<template>
  <div class="min-h-full flex flex-col gap-16px">
    <!-- 1. 顶部 4 张彩色顶边水印微动效统计卡（1:1 复刻 Tianshu Governance Prototype / tianshu-ui-master） -->
    <section class="grid shrink-0 grid-cols-2 gap-16px lg:grid-cols-4">
      <div
        v-for="stat in statCards"
        :key="stat.key"
        role="button"
        :tabindex="stat.clickable ? 0 : -1"
        :style="{ borderTopWidth: '2px', borderTopColor: stat.accent }"
        class="ds-stat-card relative flex items-center gap-16px overflow-hidden rd-12px border border-slate-200/90 bg-white px-18px py-18px shadow-sm dark:border-white/10 dark:bg-[#181b22]"
        :class="[stat.clickable ? 'cursor-pointer' : 'cursor-default', stat.active ? 'ring-2 ring-primary/20' : '']"
        @click="stat.clickable && stat.onClick()"
      >
        <!-- 右上角大号水印图标 -->
        <svg
          class="ds-stat-watermark absolute h-80px w-80px -right-8px -top-8px"
          :style="{ color: stat.accent }"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          stroke-width="1.5"
        >
          <path
            v-if="stat.key === 'total'"
            d="M4 7v10c0 2.2 3.6 4 8 4s8-1.8 8-4V7M4 7c0 2.2 3.6 4 8 4s8-1.8 8-4M4 7c0-2.2 3.6-4 8-4s8 1.8 8 4"
          />
          <g v-else-if="stat.key === 'types'">
            <rect x="3" y="3" width="7" height="7" rx="1.5" />
            <rect x="14" y="3" width="7" height="7" rx="1.5" />
            <rect x="3" y="14" width="7" height="7" rx="1.5" />
            <rect x="14" y="14" width="7" height="7" rx="1.5" />
          </g>
          <g v-else-if="stat.key === 'online'">
            <path d="M22 11.08V12a10 10 0 11-5.93-9.14" />
            <path d="M22 4L12 14.01l-3-3" />
          </g>
          <g v-else>
            <circle cx="12" cy="12" r="9" />
            <path d="M15 9l-6 6M9 9l6 6" />
          </g>
        </svg>

        <!-- 44x44 渐变圆角图标容器 -->
        <div
          class="ds-stat-icon relative z-10 h-44px w-44px flex shrink-0 items-center justify-center rd-12px border shadow-sm"
          :class="stat.tintCls"
          :style="{ background: stat.iconBg }"
        >
          <svg
            class="h-22px w-22px"
            :style="{ color: stat.accent }"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="1.9"
          >
            <path
              v-if="stat.key === 'total'"
              d="M4 7v10c0 2.2 3.6 4 8 4s8-1.8 8-4V7M4 7c0 2.2 3.6 4 8 4s8-1.8 8-4M4 7c0-2.2 3.6-4 8-4s8 1.8 8 4"
            />
            <g v-else-if="stat.key === 'types'">
              <rect x="3" y="3" width="7" height="7" rx="1.5" />
              <rect x="14" y="3" width="7" height="7" rx="1.5" />
              <rect x="3" y="14" width="7" height="7" rx="1.5" />
              <rect x="14" y="14" width="7" height="7" rx="1.5" />
            </g>
            <g v-else-if="stat.key === 'online'">
              <path d="M22 11.08V12a10 10 0 11-5.93-9.14" />
              <path d="M22 4L12 14.01l-3-3" />
            </g>
            <g v-else>
              <circle cx="12" cy="12" r="9" />
              <path d="M15 9l-6 6M9 9l6 6" />
            </g>
          </svg>
        </div>

        <!-- 数值区 -->
        <div class="relative z-10 flex flex-col gap-3px">
          <span class="text-12px text-slate-400 font-500 leading-tight dark:text-slate-400">{{ stat.label }}</span>
          <div class="flex items-baseline gap-4px">
            <span class="text-24px text-slate-800 font-700 leading-none tracking-tight tabular-nums dark:text-slate-50">
              {{ stat.value }}
            </span>
            <span class="text-12px text-slate-400">{{ stat.unit }}</span>
          </div>
        </div>
      </div>
    </section>

    <!-- 2. 左树右卡片 TableSiderLayout（双独立圆角白卡，满高齐平零断层） -->
    <section class="min-h-480px flex flex-1 flex-col items-stretch gap-16px lg:flex-row">
      <!-- 左侧独立白卡：数据源分类树 -->
      <aside class="w-full shrink-0 lg:w-248px">
        <CategoryTreePanel
          v-model:selected-id="searchParams.categoryId"
          v-model:source-category="searchParams.sourceCategory"
          :categories="categories"
          :total-count="stats.totalCount"
          :loading="catLoading"
          :load-error="catLoadError"
          :source-category-options="sourceCategoryOptions"
          :category-distribution="stats.categoryDistribution"
          @refresh="refreshAll"
        />
      </aside>

      <!-- 右侧独立白卡：搜索栏 + 分类面包屑条 + 原型风格卡片网格 + 快捷引擎坞 + 贴底分页 -->
      <div
        class="min-w-0 flex flex-1 flex-col gap-14px rd-12px border border-slate-200/90 bg-white p-16px shadow-sm sm:p-20px dark:border-white/10 dark:bg-[#181b22]"
      >
        <!-- 顶部搜索与操作栏（严格对齐原型胶囊搜索框 + 搜索/重置 + 圆形刷新 + 新建主按钮） -->
        <div class="flex shrink-0 flex-wrap items-center justify-between gap-12px">
          <div class="flex flex-wrap items-center gap-10px">
            <NInput
              v-model:value="searchParams.keyword"
              round
              size="small"
              clearable
              placeholder="搜索数据源名称 / IP / 单位..."
              class="shrink-0 !w-260px sm:!w-290px"
              @update:value="handleKeywordInput"
              @keyup.enter="handleSearch"
            >
              <template #prefix>
                <icon-carbon-search class="text-14px text-slate-400" />
              </template>
            </NInput>

            <NButton size="small" type="primary" ghost @click="handleSearch">
              <template #icon>
                <icon-carbon-search class="text-13px" />
              </template>
              搜索
            </NButton>

            <NButton size="small" ghost :disabled="!hasActiveFilters" @click="handleReset">重置</NButton>
          </div>

          <div class="flex flex-wrap items-center gap-10px">
            <!-- 紧凑卡片/表格切换 -->
            <div class="inline-flex items-center rd-8px bg-slate-100 p-2px dark:bg-white/6">
              <NTooltip trigger="hover">
                <template #trigger>
                  <button
                    type="button"
                    aria-label="卡片视图"
                    class="h-24px w-26px flex cursor-pointer items-center justify-center rd-6px border-0 transition-all"
                    :class="
                      viewMode === 'card'
                        ? 'bg-white text-primary shadow-sm dark:bg-[#2b2f38]'
                        : 'bg-transparent text-slate-400 hover:text-slate-700 dark:hover:text-slate-200'
                    "
                    @click="viewMode = 'card'"
                  >
                    <icon-carbon-grid class="text-14px" />
                  </button>
                </template>
                卡片视图
              </NTooltip>
              <NTooltip trigger="hover">
                <template #trigger>
                  <button
                    type="button"
                    aria-label="列表视图"
                    class="h-24px w-26px flex cursor-pointer items-center justify-center rd-6px border-0 transition-all"
                    :class="
                      viewMode === 'table'
                        ? 'bg-white text-primary shadow-sm dark:bg-[#2b2f38]'
                        : 'bg-transparent text-slate-400 hover:text-slate-700 dark:hover:text-slate-200'
                    "
                    @click="viewMode = 'table'"
                  >
                    <icon-carbon-list class="text-14px" />
                  </button>
                </template>
                列表视图
              </NTooltip>
            </div>

            <NTooltip trigger="hover">
              <template #trigger>
                <NButton size="small" circle secondary :loading="loading" aria-label="刷新" @click="refreshAll">
                  <template #icon>
                    <icon-carbon-renew class="text-14px" />
                  </template>
                </NButton>
              </template>
              全量刷新态势
            </NTooltip>

            <NButton
              v-if="hasAuth('metadata:datasource:add')"
              size="small"
              type="primary"
              class="px-14px shadow-sm"
              @click="handleAdd()"
            >
              <template #icon>
                <icon-carbon-add class="text-15px" />
              </template>
              新建数据源
            </NButton>
          </div>
        </div>

        <!-- 当前分类面包屑与状态筛选条（严格复刻原型浅灰信息带） -->
        <div
          class="flex shrink-0 flex-wrap items-center justify-between gap-10px rd-8px border border-slate-200/80 bg-slate-50/90 px-14px py-8px text-12px dark:border-white/8 dark:bg-white/[0.03]"
        >
          <div class="flex flex-wrap items-center gap-8px text-slate-500 dark:text-slate-400">
            <icon-carbon-folder class="shrink-0 text-15px text-amber-500" />
            <span>当前分类：</span>
            <span class="text-slate-800 font-600 dark:text-slate-100">{{ selectedCategoryName }}</span>
            <span class="mx-2px text-slate-300 dark:text-white/15">|</span>

            <!-- 连通状态胶囊筛选 -->
            <div class="inline-flex flex-wrap items-center gap-4px">
              <button
                v-for="pill in statusPills"
                :key="String(pill.value)"
                type="button"
                class="cursor-pointer rd-full border px-9px py-2px text-11.5px transition-colors"
                :class="
                  searchParams.connectStatus === pill.value
                    ? 'ds-tint-primary font-600'
                    : 'border-transparent bg-transparent text-slate-600 hover:bg-slate-200/60 dark:text-slate-300 dark:hover:bg-white/8'
                "
                @click="handleSelectConnectStatus(pill.value)"
              >
                {{ pill.label }}
                <span class="ml-2px font-mono opacity-75 tabular-nums">{{ pill.count }}</span>
              </button>
            </div>

            <span class="mx-2px hidden text-slate-300 sm:inline dark:text-white/15">|</span>
            <NSelect
              v-model:value="searchParams.dsType"
              size="tiny"
              :options="dsTypeFilterOptions"
              placeholder="全部引擎"
              clearable
              class="shrink-0 !w-118px"
              @update:value="handleSearch"
            />
          </div>

          <div class="flex items-center gap-12px text-slate-500 dark:text-slate-400">
            <span class="hidden items-center gap-4px text-11.5px sm:inline-flex">
              <span>治理完整度均值</span>
              <strong class="font-mono tabular-nums" :class="getCompletenessTone(stats.avgGaCompleteness)">
                {{ stats.avgGaCompleteness }}%
              </strong>
            </span>
            <span class="font-mono">
              共
              <strong class="text-slate-900 tabular-nums dark:text-slate-100">{{ total }}</strong>
              条
            </span>
          </div>
        </div>

        <!-- 主展示区 -->
        <div class="flex-1">
          <NSpin :show="loading" class="h-full">
            <template v-if="viewMode === 'card'">
              <!-- 空态 -->
              <div
                v-if="!loading && rows.length === 0"
                class="flex flex-col items-center justify-center gap-10px rd-12px border border-slate-200/90 border-dashed bg-slate-50/50 py-52px text-center dark:border-white/10 dark:bg-white/[0.02]"
              >
                <div class="text-14px text-slate-800 font-600 dark:text-slate-100">
                  {{ hasActiveFilters ? '暂无匹配的数据源' : '当前分类下暂未接入数据源' }}
                </div>
                <div class="text-12px text-slate-400">
                  {{
                    hasActiveFilters
                      ? '可点击「重置」或放宽检索条件'
                      : '可点击右上角「+ 新建数据源」或切换左侧数据源分类'
                  }}
                </div>
                <div class="mt-4px flex items-center gap-8px">
                  <NButton v-if="hasActiveFilters" size="small" secondary @click="handleReset">重置筛选</NButton>
                  <NButton v-if="hasAuth('metadata:datasource:add')" size="small" type="primary" @click="handleAdd()">
                    <template #icon>
                      <icon-carbon-add class="text-14px" />
                    </template>
                    新建数据源
                  </NButton>
                </div>
              </div>

              <!-- 原型标志性卡片网格（卡片头部 + 2×2 结构化摘要体 + 4等分底栏） -->
              <div v-else class="grid grid-cols-1 gap-16px md:grid-cols-2 2xl:grid-cols-3">
                <article
                  v-for="item in rows"
                  :key="String(item.dsId)"
                  class="ds-card flex flex-col overflow-hidden rd-12px border bg-white dark:bg-[#1e222b]"
                  :class="
                    item.status === '1'
                      ? 'border-dashed border-slate-300/90 opacity-85 hover:opacity-100 dark:border-white/15'
                      : 'border-slate-200/90 dark:border-white/10'
                  "
                >
                  <!-- 可点击卡片主体：点击打开资产详情抽屉 -->
                  <div class="min-w-0 flex flex-1 cursor-pointer flex-col" @click="handleDetail(item)">
                    <!-- Card Header -->
                    <div
                      class="flex items-center justify-between gap-8px border-b border-slate-200/75 px-14px py-12px dark:border-white/8"
                    >
                      <div class="min-w-0 flex flex-1 items-center gap-10px">
                        <DatasourceTypeIcon :type="item.dsType" :size="36" />
                        <div class="min-w-0 flex flex-col">
                          <span
                            class="truncate text-14px text-slate-800 font-600 leading-snug dark:text-slate-100"
                            :title="item.dsName"
                          >
                            {{ item.dsName }}
                          </span>
                          <span class="truncate text-11.5px text-slate-400 font-mono">ID: {{ item.dsId }}</span>
                        </div>
                      </div>

                      <div class="flex shrink-0 items-center gap-6px" @click.stop>
                        <NTooltip trigger="hover">
                          <template #trigger>
                            <NSwitch
                              size="small"
                              :value="item.status === '0'"
                              :disabled="!hasAuth('metadata:datasource:edit')"
                              @update:value="val => handleToggleStatus(item, val)"
                            />
                          </template>
                          {{ item.status === '0' ? '已启用（点击停用）' : '已停用（点击启用）' }}
                        </NTooltip>
                        <span
                          class="shrink-0 rd-full border px-8px py-2px text-11px font-600 font-mono"
                          :class="getEngineBadge(item.dsType).toneCls"
                        >
                          {{ getEngineBadge(item.dsType).short }}
                        </span>
                      </div>
                    </div>

                    <!-- Card Body：2×2 清晰元数据栅格 + 底部连接串与工作台入口 -->
                    <div class="flex flex-1 flex-col justify-between gap-10px p-14px text-12px">
                      <div class="grid grid-cols-2 gap-x-12px gap-y-10px">
                        <!-- 1. 连接状态 -->
                        <div class="min-w-0 flex flex-col gap-4px">
                          <span class="text-11.5px text-slate-400">连接状态</span>
                          <span class="flex items-center gap-6px font-500" :class="getStatusMeta(item).textClass">
                            <span
                              class="h-7px w-7px shrink-0 rd-full"
                              :class="[getStatusMeta(item).dotClass, getStatusMeta(item).live ? 'dot-live' : '']"
                            />
                            <span class="truncate">{{ getStatusMeta(item).label }}</span>
                          </span>
                        </div>

                        <!-- 2. 更新时间 -->
                        <div class="min-w-0 flex flex-col gap-4px">
                          <span class="text-11.5px text-slate-400">更新时间</span>
                          <span
                            class="truncate text-slate-700 font-mono dark:text-slate-200"
                            :title="item.lastTestTime || item.updateTime || item.createTime"
                          >
                            {{ formatPrototypeTime(item.lastTestTime || item.updateTime || item.createTime) }}
                          </span>
                        </div>

                        <!-- 3. 分类 / 纳管表数 -->
                        <div class="min-w-0 flex flex-col gap-4px">
                          <span class="text-11.5px text-slate-400">分类 / 纳管表数</span>
                          <div class="flex items-center gap-6px truncate">
                            <span
                              class="shrink-0 rd-4px border px-6px py-1px text-11px font-500"
                              :class="item.categoryName ? 'ds-tint-primary' : 'ds-tint-muted'"
                            >
                              {{ item.categoryName || '未分类' }}
                            </span>
                            <span class="truncate text-slate-500 font-mono tabular-nums dark:text-slate-300">
                              {{ (item.tableCount || 0) > 0 ? `${item.tableCount} 张表` : '待同步' }}
                            </span>
                          </div>
                        </div>

                        <!-- 4. 治理完整度 / 归属 -->
                        <div class="min-w-0 flex flex-col gap-4px">
                          <span class="text-11.5px text-slate-400">政法治理 / 归属</span>
                          <div class="flex items-center gap-5px truncate">
                            <span
                              class="shrink-0 font-600 font-mono tabular-nums"
                              :class="getCompletenessTone(item.gaCompletenessScore || 0)"
                            >
                              {{ (item.gaCompletenessScore || 0) > 0 ? `${item.gaCompletenessScore}%` : '待补全' }}
                            </span>
                            <span class="text-slate-300 dark:text-white/20">·</span>
                            <span
                              class="truncate text-slate-600 dark:text-slate-300"
                              :title="item.appName || item.ownerOrgName || '未关联应用'"
                            >
                              {{ item.appName || item.ownerOrgName || '未关联' }}
                            </span>
                          </div>
                        </div>
                      </div>

                      <!-- 底部连接串 + 进入工作台快捷按钮 -->
                      <div
                        class="flex items-center justify-between gap-8px border-t border-slate-100 pt-9px dark:border-white/8"
                      >
                        <div class="min-w-0 flex flex-1 items-center gap-4px text-slate-400">
                          <span class="truncate text-11.5px font-mono" :title="item.connSummary">
                            {{ item.connSummary }}
                          </span>
                          <button
                            type="button"
                            title="复制连接地址"
                            class="h-18px w-18px flex shrink-0 cursor-pointer items-center justify-center rd-4px border-0 bg-transparent text-slate-400 transition-colors hover:bg-slate-100 hover:text-primary dark:hover:bg-white/10"
                            @click.stop="handleCopyConn(item)"
                          >
                            <icon-carbon-checkmark
                              v-if="copiedDsId === String(item.dsId)"
                              class="text-12px text-emerald-500"
                            />
                            <icon-carbon-copy v-else class="text-11.5px" />
                          </button>
                        </div>

                        <button
                          v-if="hasAuth('metadata:catalog:list')"
                          type="button"
                          class="ds-tint-primary shrink-0 cursor-pointer rd-6px border px-8px py-2px text-11.5px font-600 transition-opacity hover:opacity-85"
                          @click.stop="handleOpenExplorer(item)"
                        >
                          {{ item.status === '1' ? '只读浏览 →' : '进入工作台 →' }}
                        </button>
                      </div>
                    </div>
                  </div>

                  <!-- 标志性 4 等分底栏（删除 | 编辑 | 调度 | 测试） -->
                  <div
                    class="grid grid-cols-4 border-t border-slate-200/80 bg-slate-50/80 text-12px divide-x divide-slate-200/80 dark:border-white/8 dark:bg-white/[0.025] dark:divide-white/8"
                    @click.stop
                  >
                    <button
                      type="button"
                      :disabled="!hasAuth('metadata:datasource:remove')"
                      class="ds-card-action-danger flex cursor-pointer items-center justify-center gap-4px border-0 bg-transparent py-9px text-rose-600 disabled:cursor-not-allowed dark:text-rose-400 disabled:opacity-40"
                      @click="confirmDeleteDatasource(item)"
                    >
                      <svg class="h-14px w-14px" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                        <path d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6" />
                      </svg>
                      <span>删除</span>
                    </button>

                    <button
                      type="button"
                      :disabled="!hasAuth('metadata:datasource:edit')"
                      class="ds-card-action flex cursor-pointer items-center justify-center gap-4px border-0 bg-transparent py-9px text-slate-700 disabled:cursor-not-allowed dark:text-slate-200 disabled:opacity-40"
                      @click="handleEdit(item)"
                    >
                      <svg class="h-14px w-14px" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                        <path d="M12 20h9M16.5 3.5a2.1 2.1 0 013 3L7 19l-4 1 1-4L16.5 3.5z" />
                      </svg>
                      <span>编辑</span>
                    </button>

                    <button
                      type="button"
                      class="ds-card-action flex cursor-pointer items-center justify-center gap-4px border-0 bg-transparent py-9px text-slate-700 dark:text-slate-200"
                      @click="handleOpenSyncSchedule(item)"
                    >
                      <svg class="h-14px w-14px" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                        <circle cx="12" cy="12" r="9" />
                        <path d="M12 7v5l3 2" />
                      </svg>
                      <span>调度</span>
                    </button>

                    <button
                      type="button"
                      :disabled="!hasAuth('metadata:datasource:test') || testingIds.has(String(item.dsId))"
                      class="ds-card-action flex cursor-pointer items-center justify-center gap-4px border-0 bg-transparent py-9px text-slate-700 disabled:cursor-not-allowed dark:text-slate-200 disabled:opacity-50"
                      @click="handleQuickTest(item)"
                    >
                      <svg
                        class="h-14px w-14px"
                        :class="testingIds.has(String(item.dsId)) ? 'animate-spin text-primary' : ''"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        stroke-width="2"
                      >
                        <path d="M10 13a5 5 0 007.54.54l3-3a5 5 0 00-7.07-7.07l-1.72 1.71" />
                        <path d="M14 11a5 5 0 00-7.54-.54l-3 3a5 5 0 007.07 7.07l1.71-1.71" />
                      </svg>
                      <span>{{ testingIds.has(String(item.dsId)) ? '检测中' : '测试' }}</span>
                    </button>
                  </div>
                </article>

                <!-- 低数量对仗引导卡：与资产卡同高同圆角，避免单卡孤悬 -->
                <button
                  v-if="showGhostAddCard"
                  type="button"
                  class="ds-type-tile group min-h-232px flex cursor-pointer flex-col items-center justify-center gap-10px rd-12px border-1.5px border-slate-300/80 border-dashed bg-slate-50/45 p-18px text-center dark:border-white/15 hover:border-primary/55 dark:bg-white/[0.015] hover:bg-primary/[0.03]"
                  @click="handleAdd()"
                >
                  <div
                    class="ds-tint-primary h-42px w-42px flex items-center justify-center rd-11px border transition-transform group-hover:scale-105"
                  >
                    <icon-carbon-add class="text-20px" />
                  </div>
                  <div>
                    <div class="text-13.5px text-slate-800 font-600 dark:text-slate-100">接入新数据源</div>
                    <div class="mt-3px text-11.5px text-slate-400">
                      支持国产信创与主流开源数据库，向导式分步连通诊断
                    </div>
                  </div>
                  <div class="mt-2px flex items-center -space-x-6px">
                    <span
                      v-for="t in previewEngineTypes"
                      :key="t"
                      class="inline-flex rd-full ring-2 ring-white dark:ring-[#181b22]"
                    >
                      <DatasourceTypeIcon :type="t" :size="24" />
                    </span>
                  </div>
                </button>
              </div>
            </template>

            <!-- 精修列表视图 -->
            <NDataTable
              v-else
              :columns="tableColumns"
              :data="rows"
              :row-key="row => row.dsId"
              :bordered="false"
              :scroll-x="1020"
              size="small"
            />
          </NSpin>
        </div>

        <!-- 贴底分页栏 -->
        <div
          class="flex shrink-0 flex-wrap items-center justify-between gap-8px border-t border-slate-200/75 pt-12px dark:border-white/8"
        >
          <span class="text-12px text-slate-400">点击卡片主体查看详情与分步诊断，点击「进入工作台」浏览库表元数据</span>
          <NPagination
            v-if="total > 0"
            v-model:page="searchParams.pageNum"
            v-model:page-size="searchParams.pageSize"
            :item-count="total"
            :page-sizes="[12, 24, 48]"
            show-size-picker
            size="small"
            @update:page="loadList"
            @update:page-size="handleSearch"
          />
        </div>
      </div>
    </section>

    <DatasourceWizardDrawer
      v-model:visible="wizardVisible"
      :operate-type="wizardType"
      :ds-id="editingDsId"
      :initial-category-id="searchParams.categoryId"
      :type-metas="typeMetas"
      :categories="categories"
      @submitted="refreshAll"
    />

    <DatasourceDetailDrawer
      v-model:visible="detailVisible"
      :ds-id="detailDsId"
      :type-metas="typeMetas"
      @tested="refreshAll"
      @open-explorer="handleOpenExplorer"
    />

    <SyncScheduleDrawer
      v-model:show="syncDrawerVisible"
      :ds-id="syncDrawerDs?.dsId ?? null"
      :ds-name="syncDrawerDs?.dsName || ''"
      :ds-disabled="syncDrawerDs?.status === '1'"
      @synced="refreshAll"
    />
  </div>
</template>

<style scoped>
/* 1:1 复刻 Tianshu Governance Prototype / tianshu-ui-master 语义色与微交互体系 */
.ds-tint-primary {
  background: rgb(14 66 210 / 10%);
  color: #0e42d2;
  border-color: rgb(14 66 210 / 26%);
}

.ds-tint-success {
  background: rgb(0 154 41 / 10%);
  color: #009a29;
  border-color: rgb(0 154 41 / 28%);
}

.ds-tint-warning {
  background: rgb(210 95 0 / 11%);
  color: #d25f00;
  border-color: rgb(210 95 0 / 30%);
}

.ds-tint-error {
  background: rgb(203 38 52 / 10%);
  color: #cb2634;
  border-color: rgb(203 38 52 / 28%);
}

.ds-tint-muted {
  background: rgb(100 116 139 / 8%);
  color: #64748b;
  border-color: rgb(148 163 184 / 30%);
}

:global(.dark) .ds-tint-primary {
  background: rgb(59 130 246 / 16%);
  color: #93c5fd;
  border-color: rgb(59 130 246 / 32%);
}

:global(.dark) .ds-tint-success {
  background: rgb(16 185 129 / 16%);
  color: #6ee7b7;
  border-color: rgb(16 185 129 / 32%);
}

:global(.dark) .ds-tint-warning {
  background: rgb(245 158 11 / 16%);
  color: #fcd34d;
  border-color: rgb(245 158 11 / 32%);
}

:global(.dark) .ds-tint-error {
  background: rgb(244 63 94 / 16%);
  color: #fda4af;
  border-color: rgb(244 63 94 / 32%);
}

:global(.dark) .ds-tint-muted {
  background: rgb(255 255 255 / 6%);
  color: #94a3b8;
  border-color: rgb(255 255 255 / 12%);
}

.ds-stat-card {
  transition:
    transform 0.3s cubic-bezier(0.4, 0, 0.2, 1),
    box-shadow 0.3s cubic-bezier(0.4, 0, 0.2, 1);
}

.ds-stat-card:hover {
  transform: translateY(-3px);
  box-shadow: 0 10px 24px -6px rgb(15 23 42 / 12%);
}

.ds-stat-watermark {
  opacity: 0.07;
  pointer-events: none;
  transition:
    opacity 0.35s ease,
    transform 0.35s ease;
}

.ds-stat-card:hover .ds-stat-watermark {
  opacity: 0.14;
  transform: scale(1.12) rotate(6deg);
}

.ds-stat-icon {
  transition: transform 0.3s ease;
}

.ds-stat-card:hover .ds-stat-icon {
  transform: scale(1.07);
}

:global(.dark) .ds-stat-icon {
  filter: brightness(0.85) saturate(1.15);
}

.ds-card {
  transition:
    transform 0.22s cubic-bezier(0.4, 0, 0.2, 1),
    box-shadow 0.22s ease,
    border-color 0.22s ease;
}

.ds-card:hover {
  transform: translateY(-3px);
  border-color: rgb(14 66 210 / 50%);
  box-shadow: 0 12px 26px -8px rgb(15 23 42 / 14%);
}

.ds-card-action {
  transition:
    background-color 0.15s ease,
    color 0.15s ease;
}

.ds-card-action:hover:not(:disabled) {
  background: rgb(15 23 42 / 5%);
}

:global(.dark) .ds-card-action:hover:not(:disabled) {
  background: rgb(255 255 255 / 6%);
}

.ds-card-action-danger {
  transition:
    background-color 0.15s ease,
    color 0.15s ease;
}

.ds-card-action-danger:hover:not(:disabled) {
  background: rgb(203 38 52 / 10%);
}

.ds-type-tile {
  transition:
    transform 0.16s ease,
    border-color 0.16s ease,
    box-shadow 0.16s ease,
    background-color 0.16s ease;
}

.ds-type-tile:hover:not(:disabled) {
  transform: translateY(-2px);
  border-color: rgb(14 66 210 / 45%);
  box-shadow: 0 6px 16px -8px rgb(14 66 210 / 20%);
}

@keyframes pulseDot {
  0%,
  100% {
    opacity: 1;
    transform: scale(1);
  }
  50% {
    opacity: 0.45;
    transform: scale(0.82);
  }
}

.dot-live {
  animation: pulseDot 1.8s infinite ease-in-out;
}
</style>
