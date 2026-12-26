<script setup lang="tsx">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';
import { useRouter } from 'vue-router';
import { NButton, NPagination, NPopconfirm, NTooltip } from 'naive-ui';
import IconCarbonChartLine from '~icons/carbon/chart-line';
import IconCarbonCheckmark from '~icons/carbon/checkmark';
import IconCarbonCopy from '~icons/carbon/copy';
import IconCarbonDataBase from '~icons/carbon/data-base';
import IconCarbonGrid from '~icons/carbon/grid';
import IconCarbonLayers from '~icons/carbon/layers';
import IconCarbonTrashCan from '~icons/carbon/trash-can';
import { fetchBatchDeleteApplication, fetchGetApplicationList } from '@/service/api/metadata';
import { useAppStore } from '@/store/modules/app';
import { useThemeStore } from '@/store/modules/theme';
import { useAuth } from '@/hooks/business/auth';
import { useDict } from '@/hooks/business/dict';
import { useDownload } from '@/hooks/business/download';
import { defaultTransform, useNaivePaginatedTable, useTableOperate } from '@/hooks/common/table';
import ApplicationOperateDrawer from './modules/application-operate-drawer.vue';

defineOptions({
  name: 'MetadataApplication'
});

const router = useRouter();
const appStore = useAppStore();
const themeStore = useThemeStore();
const { hasAuth } = useAuth();
const { download } = useDownload();

const { options: categoryOptions } = useDict('meta_ga_app_category');
const { options: archOptions } = useDict('meta_ga_arch_type');
useDict('meta_ga_auth_level');
useDict('meta_ga_usage_scene');
useDict('meta_ga_privacy_category');

const searchInputRef = ref<HTMLInputElement | null>(null);
const searchFocused = ref(false);
const filterPopoverShow = ref(false);
const copiedAppCode = ref<string | null>(null);
let searchDebounceTimer: ReturnType<typeof setTimeout> | null = null;

const searchParams = ref<Api.Metadata.ApplicationSearchParams>({
  pageNum: 1,
  pageSize: 10,
  appCode: null,
  appName: null,
  ownerOrgCode: null,
  appCategoryCode: null,
  inUseFlag: null,
  archType: null,
  params: {}
});

const statusSegments: Array<{ label: string; value: string | null }> = [
  { label: '全部', value: null },
  { label: '在用', value: '1' },
  { label: '未用', value: '0' }
];

interface CategoryVisual {
  dot: string;
  tileBg: string;
  tileFg: string;
  icon: typeof IconCarbonGrid;
}

const CATEGORY_VISUAL_MAP: Record<string, CategoryVisual> = {
  '01': {
    dot: '#2563eb',
    tileBg: 'bg-[#eff4ff] dark:bg-blue-500/15',
    tileFg: 'text-[#1d4ed8] dark:text-blue-400',
    icon: IconCarbonGrid
  },
  '02': {
    dot: '#7c3aed',
    tileBg: 'bg-[#f5f3ff] dark:bg-violet-500/15',
    tileFg: 'text-[#6d28d9] dark:text-violet-300',
    icon: IconCarbonLayers
  },
  '03': {
    dot: '#d97706',
    tileBg: 'bg-[#fffbeb] dark:bg-amber-500/15',
    tileFg: 'text-[#b45309] dark:text-amber-300',
    icon: IconCarbonChartLine
  },
  '04': {
    dot: '#0d9488',
    tileBg: 'bg-[#f0fdfa] dark:bg-teal-500/15',
    tileFg: 'text-[#0f766e] dark:text-teal-300',
    icon: IconCarbonDataBase
  }
};

const DEFAULT_CATEGORY_VISUAL: CategoryVisual = {
  dot: '#64748b',
  tileBg: 'bg-slate-100 dark:bg-white/10',
  tileFg: 'text-slate-600 dark:text-slate-300',
  icon: IconCarbonLayers
};

function getCategoryVisual(code?: string | null): CategoryVisual {
  return (code && CATEGORY_VISUAL_MAP[code]) || DEFAULT_CATEGORY_VISUAL;
}

function getCategoryLabel(code?: string | null): string {
  if (!code) return '未分类';
  return categoryOptions.value.find(o => o.value === code)?.label || code;
}

/** 兼容字典键值 ('1'/'2') 与存量业务文本 ('B/S'/'C/S')，避免架构类型列静默空白 */
function resolveArchDisplay(raw?: string | null): { short: string; full: string } | null {
  const val = (raw || '').trim();
  if (!val) return null;
  const matched = archOptions.value.find(o => o.value === val);
  if (matched) {
    const short = matched.label.replace(/\s*架构$/, '').trim() || matched.label;
    return { short, full: matched.label };
  }
  const upper = val.toUpperCase();
  if (upper === 'B/S' || upper === 'BS') return { short: 'B/S', full: 'B/S 架构' };
  if (upper === 'C/S' || upper === 'CS') return { short: 'C/S', full: 'C/S 架构' };
  return { short: val.replace(/\s*架构$/, '').trim() || val, full: val };
}

async function handleCopyCode(code: string) {
  if (!code) return;
  try {
    await navigator.clipboard.writeText(code);
    copiedAppCode.value = code;
    window.$message?.success(`已复制应用编号：${code}`);
    window.setTimeout(() => {
      if (copiedAppCode.value === code) copiedAppCode.value = null;
    }, 1500);
  } catch {
    window.$message?.warning('当前浏览器不支持自动复制，请手动选中复制');
  }
}

function handleGoDatasources() {
  router.push('/metadata/datasource');
}

const canEditApp = computed(() => hasAuth('metadata:application:edit'));
const canDeleteApp = computed(() => hasAuth('metadata:application:remove'));

const { columns, data, getData, getDataByPage, loading, pagination, scrollX } = useNaivePaginatedTable({
  api: () => fetchGetApplicationList(searchParams.value),
  transform: response => defaultTransform(response),
  onPaginationParamsChange: params => {
    searchParams.value.pageNum = params.page ?? 1;
    searchParams.value.pageSize = params.pageSize ?? 10;
  },
  columns: () => [
    { type: 'selection', align: 'center', width: 44 },
    {
      key: 'appName',
      title: '应用系统',
      minWidth: 268,
      fixed: 'left',
      render: row => {
        const visual = getCategoryVisual(row.appCategoryCode);
        const GlyphIcon = visual.icon;
        return (
          <div class="group flex items-center gap-10px">
            <span
              class={`h-28px w-28px flex shrink-0 items-center justify-center rd-7px ${visual.tileBg} ${visual.tileFg}`}
              aria-hidden="true"
            >
              <GlyphIcon class="text-15px" />
            </span>
            <div class="min-w-0 flex-1">
              <div class="flex items-center gap-6px">
                <button
                  type="button"
                  disabled={!canEditApp.value}
                  class={`app-focusable inline-flex max-w-full items-center border-0 bg-transparent p-0 text-left text-13.5px text-slate-900 font-600 transition-colors dark:text-slate-100 ${
                    canEditApp.value ? 'cursor-pointer hover:text-primary' : 'cursor-default'
                  }`}
                  title={row.appDesc ? `${row.appName}：${row.appDesc}` : row.appName}
                  onClick={() => canEditApp.value && edit(row.appId)}
                >
                  <span class="truncate">{row.appName}</span>
                </button>
              </div>
              <div class="mt-1px flex items-center gap-4px">
                <span class="app-muted truncate text-11.5px font-mono tabular-nums" title={row.appCode}>
                  {row.appCode || '—'}
                </span>
                {row.appCode && (
                  <button
                    type="button"
                    aria-label={`复制应用编号 ${row.appCode}`}
                    title="复制应用编号"
                    class="app-focusable app-muted h-18px w-18px inline-flex shrink-0 cursor-pointer items-center justify-center rd-4px border-0 bg-transparent p-0 opacity-0 transition-opacity group-hover:opacity-100 focus-visible:opacity-100 hover:bg-black/6 hover:text-slate-900 dark:hover:bg-white/12 dark:hover:text-white"
                    onClick={e => {
                      e.stopPropagation();
                      handleCopyCode(row.appCode);
                    }}
                  >
                    {copiedAppCode.value === row.appCode ? (
                      <IconCarbonCheckmark class="text-11.5px text-emerald-600 dark:text-emerald-400" />
                    ) : (
                      <IconCarbonCopy class="text-11px" />
                    )}
                  </button>
                )}
              </div>
            </div>
          </div>
        );
      }
    },
    {
      key: 'appCategoryCode',
      title: '应用分类',
      width: 112,
      render: row => {
        const visual = getCategoryVisual(row.appCategoryCode);
        return (
          <span class="inline-flex items-center gap-6px text-12.5px text-slate-700 font-500 dark:text-slate-200">
            <span class="h-6px w-6px shrink-0 rd-full" style={{ backgroundColor: visual.dot }} />
            <span>{getCategoryLabel(row.appCategoryCode)}</span>
          </span>
        );
      }
    },
    {
      key: 'ownerOrgName',
      title: '事权与管理单位',
      minWidth: 216,
      render: row => {
        const primaryOrg = row.ownerOrgName || row.ownerOrgCode || '—';
        const subOrg =
          row.manageOrgName && row.manageOrgName !== row.ownerOrgName
            ? `管理：${row.manageOrgName}`
            : row.ownerOrgName && row.ownerOrgCode
              ? row.ownerOrgCode
              : '';
        return (
          <div class="min-w-0 flex flex-col gap-1px">
            <div class="truncate text-13px text-slate-800 dark:text-slate-200" title={primaryOrg}>
              {primaryOrg}
            </div>
            {subOrg && (
              <div class="app-muted truncate text-11.5px font-mono tabular-nums" title={subOrg}>
                {subOrg}
              </div>
            )}
          </div>
        );
      }
    },
    {
      key: 'archType',
      title: '架构类型',
      width: 96,
      align: 'center',
      render: row => {
        const arch = resolveArchDisplay(row.archType);
        if (!arch) {
          return <span class="app-muted text-12px">—</span>;
        }
        return (
          <span
            class="app-arch-badge inline-flex items-center rd-5px border px-6px py-2px text-11px font-600 font-mono leading-none"
            title={arch.full}
          >
            {arch.short}
          </span>
        );
      }
    },
    {
      key: 'inUseFlag',
      title: '在用状态',
      width: 92,
      align: 'center',
      render: row => {
        const inUse = row.inUseFlag === '1';
        return (
          <span
            class={[
              'inline-flex items-center gap-5px text-12.5px font-500',
              inUse ? 'text-[#047857] dark:text-emerald-400' : 'app-muted'
            ]}
          >
            <span
              class={['h-6px w-6px shrink-0 rd-full', inUse ? 'bg-[#059669] dark:bg-emerald-400' : 'bg-slate-400']}
            />
            <span>{inUse ? '在用' : '未用'}</span>
          </span>
        );
      }
    },
    {
      key: 'datasourceCount',
      title: '关联数据源',
      width: 112,
      align: 'center',
      render: row => {
        const count = row.datasourceCount || 0;
        if (count > 0) {
          return (
            <NTooltip trigger="hover">
              {{
                trigger: () => (
                  <button
                    type="button"
                    class="app-focusable app-ds-link inline-flex cursor-pointer items-center gap-3px rd-6px border-0 px-8px py-3px text-12px font-600 font-mono tabular-nums transition-colors"
                    onClick={handleGoDatasources}
                  >
                    <span>{count} 个</span>
                    <span class="text-11px opacity-75" aria-hidden="true">
                      ↗
                    </span>
                  </button>
                ),
                default: () => `已关联 ${count} 个数据源，点击前往数据源管理查看`
              }}
            </NTooltip>
          );
        }
        return <span class="app-muted text-12px font-mono tabular-nums">0</span>;
      }
    },
    {
      key: 'onlineDate',
      title: '上线日期',
      width: 112,
      align: 'center',
      render: row => <span class="app-muted text-12px font-mono tabular-nums">{row.onlineDate || '—'}</span>
    },
    {
      key: 'operate',
      title: '操作',
      width: 116,
      align: 'right',
      fixed: 'right',
      render: row => {
        const hasLinkedDs = (row.datasourceCount || 0) > 0;
        return (
          <div class="inline-flex items-center justify-end gap-4px">
            {canEditApp.value && (
              <NButton size="small" secondary type="primary" onClick={() => edit(row.appId)}>
                编辑
              </NButton>
            )}
            {canDeleteApp.value &&
              (hasLinkedDs ? (
                <NTooltip trigger="hover">
                  {{
                    trigger: () => (
                      <button
                        type="button"
                        disabled
                        aria-label={`删除 ${row.appName}（已关联数据源不可删除）`}
                        class="h-28px w-28px inline-flex cursor-not-allowed items-center justify-center rd-7px border-0 bg-transparent text-slate-400/55 dark:text-slate-500/50"
                      >
                        <IconCarbonTrashCan class="text-14px" />
                      </button>
                    ),
                    default: () => `已关联 ${row.datasourceCount} 个数据源，请先在数据源管理解绑后再删除`
                  }}
                </NTooltip>
              ) : (
                <NPopconfirm onPositiveClick={() => handleDelete(row.appId)}>
                  {{
                    default: () => `确认删除应用系统「${row.appName}」？删除后不可恢复。`,
                    trigger: () => (
                      <button
                        type="button"
                        aria-label={`删除 ${row.appName}`}
                        title="删除应用系统"
                        class="app-focusable h-28px w-28px inline-flex cursor-pointer items-center justify-center rd-7px border-0 bg-transparent text-slate-500 transition-colors hover:bg-rose-500/10 hover:text-[#be123c] dark:text-slate-400 dark:hover:bg-rose-500/15 dark:hover:text-rose-400"
                      >
                        <IconCarbonTrashCan class="text-14px" />
                      </button>
                    )
                  }}
                </NPopconfirm>
              ))}
          </div>
        );
      }
    }
  ]
});

const { drawerVisible, operateType, editingData, handleAdd, handleEdit, checkedRowKeys, onBatchDeleted, onDeleted } =
  useTableOperate(data, 'appId', getData);

const totalCount = computed(() => pagination.itemCount ?? data.value.length);

const pageInUseCount = computed(() => data.value.filter(row => row.inUseFlag === '1').length);

const pageLinkedDatasourceTotal = computed(() =>
  data.value.reduce((sum, row) => sum + (Number(row.datasourceCount) || 0), 0)
);

const hasAnyFilter = computed(
  () =>
    Boolean(searchParams.value.appName?.trim()) ||
    Boolean(searchParams.value.inUseFlag) ||
    Boolean(searchParams.value.appCategoryCode) ||
    Boolean(searchParams.value.appCode?.trim()) ||
    Boolean(searchParams.value.archType) ||
    Boolean(searchParams.value.ownerOrgCode?.trim())
);

const popoverFilterCount = computed(() => {
  let count = 0;
  if (searchParams.value.appCode?.trim()) count += 1;
  if (searchParams.value.archType) count += 1;
  if (searchParams.value.ownerOrgCode?.trim()) count += 1;
  return count;
});

function findOptionLabel(options: CommonType.Option<string>[], val?: string | null) {
  if (!val) return '';
  return options.find(o => o.value === val)?.label || val;
}

interface FilterChip {
  key: string;
  label: string;
  clear: () => void;
}

const activeFilterChips = computed<FilterChip[]>(() => {
  const chips: FilterChip[] = [];
  if (searchParams.value.appCode?.trim()) {
    chips.push({
      key: 'appCode',
      label: `编号：${searchParams.value.appCode.trim()}`,
      clear: () => {
        searchParams.value.appCode = null;
        triggerSearch();
      }
    });
  }
  if (searchParams.value.archType) {
    chips.push({
      key: 'archType',
      label: `架构：${findOptionLabel(archOptions.value, searchParams.value.archType)}`,
      clear: () => {
        searchParams.value.archType = null;
        triggerSearch();
      }
    });
  }
  if (searchParams.value.ownerOrgCode?.trim()) {
    chips.push({
      key: 'ownerOrgCode',
      label: `事权单位：${searchParams.value.ownerOrgCode.trim()}`,
      clear: () => {
        searchParams.value.ownerOrgCode = null;
        triggerSearch();
      }
    });
  }
  return chips;
});

function triggerSearch() {
  if (searchDebounceTimer) clearTimeout(searchDebounceTimer);
  searchParams.value.pageNum = 1;
  getDataByPage();
}

function handleAppNameInput() {
  if (searchDebounceTimer) clearTimeout(searchDebounceTimer);
  searchDebounceTimer = setTimeout(() => {
    triggerSearch();
  }, 280);
}

function handleClearAppName() {
  searchParams.value.appName = null;
  triggerSearch();
}

function handleStatusChange(val: string | null) {
  if (searchParams.value.inUseFlag === val) return;
  searchParams.value.inUseFlag = val;
  triggerSearch();
}

function handleCategoryChange(val: string | null) {
  if (searchParams.value.appCategoryCode === val) return;
  searchParams.value.appCategoryCode = val;
  triggerSearch();
}

function handleClearPopoverFilters() {
  searchParams.value.appCode = null;
  searchParams.value.archType = null;
  searchParams.value.ownerOrgCode = null;
  filterPopoverShow.value = false;
  triggerSearch();
}

function handleResetAll() {
  searchParams.value = {
    pageNum: 1,
    pageSize: searchParams.value.pageSize ?? 10,
    appCode: null,
    appName: null,
    ownerOrgCode: null,
    appCategoryCode: null,
    inUseFlag: null,
    archType: null,
    params: {}
  };
  filterPopoverShow.value = false;
  triggerSearch();
}

async function handleBatchDelete() {
  const { error } = await fetchBatchDeleteApplication(checkedRowKeys.value);
  if (!error) {
    onBatchDeleted();
  }
}

async function handleDelete(appId: CommonType.IdType) {
  const { error } = await fetchBatchDeleteApplication([appId]);
  if (!error) {
    onDeleted();
  }
}

function edit(appId: CommonType.IdType) {
  handleEdit(appId);
}

function handlePageChange(page: number) {
  pagination.page = page;
}

function handlePageSizeChange(pageSize: number) {
  pagination.pageSize = pageSize;
  pagination.page = 1;
}

function handleExport() {
  download('/metadata/application/export', searchParams.value, `来源应用系统_${Date.now()}.xlsx`);
}

function handleGlobalKeydown(e: KeyboardEvent) {
  if (e.key !== '/' || e.ctrlKey || e.metaKey || e.altKey) return;
  const tag = (e.target as HTMLElement | null)?.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || (e.target as HTMLElement | null)?.isContentEditable) return;
  e.preventDefault();
  searchInputRef.value?.focus();
}

onMounted(() => {
  window.addEventListener('keydown', handleGlobalKeydown);
});

onBeforeUnmount(() => {
  window.removeEventListener('keydown', handleGlobalKeydown);
  if (searchDebounceTimer) clearTimeout(searchDebounceTimer);
});
</script>

<template>
  <div
    class="app-page-root min-h-500px flex-col-stretch overflow-hidden lt-sm:overflow-auto"
    :class="{ 'is-dark': themeStore.darkMode }"
  >
    <!-- 单一一体化精密仪器工作区（与「数据源管理」「元数据检索」同源设计语言） -->
    <section class="app-shell min-h-0 flex flex-1 flex-col overflow-hidden">
      <!-- 1. 精密三分组命令顶栏（统一 30px 控件高度 + 8px 同心圆角） -->
      <header class="app-header flex shrink-0 flex-wrap items-center justify-between gap-10px px-16px py-11px">
        <!-- Leading：页面标题 + 数量徽标 -->
        <div class="flex items-center gap-8px">
          <h1 class="m-0 text-15.5px text-slate-900 font-600 leading-22px tracking-[-0.01em] dark:text-slate-100">
            来源应用系统
          </h1>
          <span class="app-count-pill font-mono tabular-nums">{{ totalCount }}</span>
        </div>

        <!-- Center：Spotlight 检索 + 在用状态分段器 + 更多筛选 Popover -->
        <div class="flex flex-1 flex-wrap items-center justify-start gap-8px xl:justify-center">
          <div class="app-search-field" :class="{ 'is-focused': searchFocused }">
            <icon-carbon-search class="app-muted shrink-0 text-14px" />
            <input
              ref="searchInputRef"
              v-model="searchParams.appName"
              type="text"
              class="app-search-input"
              placeholder="搜索应用系统名称…"
              aria-label="搜索应用系统名称"
              @focus="searchFocused = true"
              @blur="searchFocused = false"
              @input="handleAppNameInput"
              @keyup.enter="triggerSearch"
            />
            <button
              v-if="searchParams.appName"
              type="button"
              class="app-focusable app-muted inline-flex shrink-0 cursor-pointer items-center justify-center rd-full border-0 bg-transparent p-2px transition-colors hover:bg-slate-200/80 hover:text-slate-800 dark:hover:bg-white/12 dark:hover:text-slate-100"
              aria-label="清空搜索"
              @click="handleClearAppName"
            >
              <icon-carbon-close class="text-12px" />
            </button>
            <kbd v-else class="app-kbd hidden sm:inline-block">/</kbd>
          </div>

          <div class="app-segmented" role="group" aria-label="在用状态筛选">
            <button
              v-for="seg in statusSegments"
              :key="String(seg.value)"
              type="button"
              class="app-seg-btn"
              :class="{ 'is-selected': searchParams.inUseFlag === seg.value }"
              @click="handleStatusChange(seg.value)"
            >
              {{ seg.label }}
            </button>
          </div>

          <NPopover
            v-model:show="filterPopoverShow"
            trigger="click"
            placement="bottom-start"
            :show-arrow="false"
            :width="310"
            content-class="!p-14px"
          >
            <template #trigger>
              <button
                type="button"
                class="app-action-btn app-focusable"
                :class="{ 'is-active': popoverFilterCount > 0 }"
                :aria-expanded="filterPopoverShow"
                aria-label="按应用编号、架构类型与事权单位筛选"
              >
                <icon-carbon-filter class="text-13.5px" />
                <span>筛选</span>
                <span
                  v-if="popoverFilterCount > 0"
                  class="inline-flex h-16px min-w-16px items-center justify-center rd-full bg-primary px-4px text-10.5px text-white font-600 font-mono tabular-nums"
                >
                  {{ popoverFilterCount }}
                </span>
              </button>
            </template>

            <div class="flex flex-col gap-12px">
              <div class="flex items-center justify-between">
                <span class="text-13px text-slate-900 font-600 dark:text-slate-100">精确筛选</span>
                <NButton
                  v-if="popoverFilterCount > 0"
                  text
                  size="tiny"
                  type="primary"
                  @click="handleClearPopoverFilters"
                >
                  清空条件
                </NButton>
              </div>

              <div class="flex flex-col gap-10px">
                <div class="flex flex-col gap-4px">
                  <span class="app-muted text-12px font-500">应用编号</span>
                  <NInput
                    v-model:value="searchParams.appCode"
                    size="small"
                    clearable
                    placeholder="按编号前缀或关键字匹配"
                    @keyup.enter="
                      () => {
                        filterPopoverShow = false;
                        triggerSearch();
                      }
                    "
                    @clear="triggerSearch"
                  />
                </div>

                <div class="flex flex-col gap-4px">
                  <span class="app-muted text-12px font-500">架构类型</span>
                  <NSelect
                    v-model:value="searchParams.archType"
                    size="small"
                    clearable
                    :options="archOptions"
                    placeholder="全部架构"
                    @update:value="triggerSearch"
                  />
                </div>

                <div class="flex flex-col gap-4px">
                  <span class="app-muted text-12px font-500">事权单位代码</span>
                  <NInput
                    v-model:value="searchParams.ownerOrgCode"
                    size="small"
                    clearable
                    placeholder="如 430000000000"
                    @keyup.enter="
                      () => {
                        filterPopoverShow = false;
                        triggerSearch();
                      }
                    "
                    @clear="triggerSearch"
                  />
                </div>
              </div>

              <div class="flex justify-end gap-8px border-t border-slate-100 pt-10px dark:border-white/8">
                <NButton size="small" quaternary @click="filterPopoverShow = false">关闭</NButton>
                <NButton
                  size="small"
                  type="primary"
                  @click="
                    () => {
                      filterPopoverShow = false;
                      triggerSearch();
                    }
                  "
                >
                  应用筛选
                </NButton>
              </div>
            </div>
          </NPopover>
        </div>

        <!-- Trailing：按需批量操作 + 刷新 + 导出 + 单一主操作 -->
        <div class="flex shrink-0 items-center gap-7px">
          <template v-if="checkedRowKeys.length > 0 && canDeleteApp">
            <span class="app-muted text-12px font-mono tabular-nums">已选 {{ checkedRowKeys.length }} 项</span>
            <NPopconfirm @positive-click="handleBatchDelete">
              <template #trigger>
                <button type="button" class="app-danger-btn app-focusable">
                  <icon-carbon-trash-can class="text-13.5px" />
                  <span>批量删除</span>
                </button>
              </template>
              确认批量删除选中的 {{ checkedRowKeys.length }} 个来源应用系统？已关联数据源的应用将自动受保护拦截。
            </NPopconfirm>
            <span class="h-16px w-1px bg-slate-200 dark:bg-white/12" aria-hidden="true" />
          </template>

          <NTooltip trigger="hover">
            <template #trigger>
              <button
                type="button"
                class="app-action-icon app-focusable"
                aria-label="刷新列表"
                :disabled="loading"
                @click="getData"
              >
                <icon-carbon-renew class="text-14px" :class="{ 'animate-spin': loading }" />
              </button>
            </template>
            刷新列表
          </NTooltip>

          <button
            v-if="hasAuth('metadata:application:export')"
            type="button"
            class="app-action-btn app-focusable"
            @click="handleExport"
          >
            <icon-carbon-download class="text-13.5px" />
            <span>导出</span>
          </button>

          <button
            v-if="hasAuth('metadata:application:add')"
            type="button"
            class="app-primary-btn app-focusable"
            @click="handleAdd"
          >
            <icon-carbon-add class="text-15px" />
            <span>新增应用系统</span>
          </button>
        </div>
      </header>

      <!-- 2. 冷静分类快捷带 + 活跃筛选 / 页内遥测摘要（与数据源管理保持同源次级带节奏） -->
      <div class="app-sub-ribbon flex shrink-0 flex-wrap items-center justify-between gap-8px px-16px py-7px">
        <div role="group" aria-label="按应用分类快速筛选" class="flex flex-wrap items-center gap-4px">
          <button
            type="button"
            :aria-pressed="searchParams.appCategoryCode === null"
            class="app-focusable app-cat-pill"
            :class="{ 'is-active': searchParams.appCategoryCode === null }"
            @click="handleCategoryChange(null)"
          >
            <span>全部分类</span>
          </button>
          <button
            v-for="opt in categoryOptions"
            :key="opt.value"
            type="button"
            :aria-pressed="searchParams.appCategoryCode === opt.value"
            class="app-focusable app-cat-pill"
            :class="{ 'is-active': searchParams.appCategoryCode === opt.value }"
            @click="handleCategoryChange(opt.value)"
          >
            <span class="h-6px w-6px shrink-0 rd-full" :style="{ backgroundColor: getCategoryVisual(opt.value).dot }" />
            <span>{{ opt.label }}</span>
          </button>
        </div>

        <div class="flex flex-wrap items-center gap-6px text-12px">
          <template v-if="activeFilterChips.length > 0">
            <span
              v-for="chip in activeFilterChips"
              :key="chip.key"
              class="inline-flex h-24px items-center gap-4px rd-full border border-slate-200/90 bg-white px-9px text-12px text-slate-700 dark:border-white/12 dark:bg-white/6 dark:text-slate-200"
            >
              <span>{{ chip.label }}</span>
              <button
                type="button"
                class="app-focusable app-muted inline-flex cursor-pointer items-center border-0 bg-transparent p-1px hover:text-slate-900 dark:hover:text-white"
                :aria-label="`移除筛选：${chip.label}`"
                @click="chip.clear"
              >
                <icon-carbon-close class="text-11px" />
              </button>
            </span>
            <NButton text size="tiny" type="primary" class="ml-2px" @click="handleResetAll">重置全部</NButton>
          </template>
          <span v-else class="app-muted text-11.5px font-mono tabular-nums">
            本页 {{ pageInUseCount }}/{{ data.length }} 在用 · 关联 {{ pageLinkedDatasourceTotal }} 个数据源
          </span>
        </div>
      </div>

      <!-- 3. 主数据表格区（无缝贴边、去竖向网格线与双层套盒，表头吸顶内部滚动） -->
      <div class="app-table-box min-h-0 flex flex-1 flex-col overflow-hidden">
        <NDataTable
          v-model:checked-row-keys="checkedRowKeys"
          :columns="columns"
          :data="data"
          size="small"
          :bordered="false"
          :single-line="true"
          :flex-height="!appStore.isMobile"
          :scroll-x="scrollX"
          :loading="loading"
          remote
          :row-key="row => row.appId"
          :pagination="false"
          class="app-data-table h-full"
        >
          <template #empty>
            <div class="flex flex-col items-center justify-center gap-10px py-48px text-center">
              <div
                class="h-44px w-44px flex items-center justify-center rd-12px border border-slate-200/80 bg-slate-50 text-slate-400 dark:border-white/10 dark:bg-white/6 dark:text-slate-400"
              >
                <icon-carbon-grid class="text-22px" />
              </div>
              <div class="text-14.5px text-slate-900 font-600 dark:text-slate-100">
                {{ hasAnyFilter ? '当前筛选条件下暂无来源应用系统' : '尚未登记任何来源应用系统' }}
              </div>
              <div class="app-muted max-w-380px text-12.5px leading-relaxed">
                {{
                  hasAnyFilter
                    ? '可放宽关键词、应用分类或精确筛选条件，或一键重置查看全部系统台账。'
                    : '点击右上角「新增应用系统」完成警务业务系统登记，便于数据源接入时精准关联归属。'
                }}
              </div>
              <div class="mt-4px flex items-center gap-8px">
                <NButton v-if="hasAnyFilter" size="small" @click="handleResetAll">重置筛选</NButton>
                <NButton v-if="hasAuth('metadata:application:add')" type="primary" size="small" @click="handleAdd">
                  <template #icon>
                    <icon-carbon-add />
                  </template>
                  新增应用系统
                </NButton>
              </div>
            </div>
          </template>
        </NDataTable>
      </div>

      <!-- 4. 统一吸底分页栏（与数据源管理、元数据检索同口径） -->
      <footer
        v-if="totalCount > 0"
        class="app-footer flex shrink-0 flex-wrap items-center justify-between gap-12px px-16px py-9px"
      >
        <span class="app-muted text-12px font-mono tabular-nums">共 {{ totalCount }} 个来源应用</span>
        <NPagination
          :page="pagination.page"
          :page-size="pagination.pageSize"
          :item-count="totalCount"
          :page-sizes="[10, 20, 50]"
          show-size-picker
          size="small"
          @update:page="handlePageChange"
          @update:page-size="handlePageSizeChange"
        />
      </footer>

      <ApplicationOperateDrawer
        v-model:visible="drawerVisible"
        :operate-type="operateType"
        :row-data="editingData"
        @submitted="getData"
      />
    </section>
  </div>
</template>

<style scoped>
.app-shell {
  background-color: #ffffff;
  border: 1px solid #e5e7eb;
  border-radius: 12px;
  box-shadow: 0 1px 3px rgba(15, 23, 42, 0.04);
}

.app-page-root.is-dark .app-shell {
  background-color: #181b22;
  border-color: rgba(255, 255, 255, 0.09);
  box-shadow: 0 2px 8px rgba(0, 0, 0, 0.28);
}

.app-header {
  border-bottom: 1px solid #e5e7eb;
}

.app-page-root.is-dark .app-header {
  border-bottom-color: rgba(255, 255, 255, 0.09);
}

.app-sub-ribbon {
  background-color: #f8f9fb;
  border-bottom: 1px solid #e5e7eb;
}

.app-page-root.is-dark .app-sub-ribbon {
  background-color: #14171e;
  border-bottom-color: rgba(255, 255, 255, 0.09);
}

.app-footer {
  background-color: #ffffff;
  border-top: 1px solid #e5e7eb;
}

.app-page-root.is-dark .app-footer {
  background-color: #181b22;
  border-top-color: rgba(255, 255, 255, 0.09);
}

.app-muted,
:deep(.app-muted) {
  color: #596373;
}

.app-page-root.is-dark .app-muted,
.app-page-root.is-dark :deep(.app-muted) {
  color: #8b97ab;
}

.app-count-pill {
  display: inline-flex;
  align-items: center;
  padding: 1px 8px;
  border-radius: 999px;
  background-color: #f3f5f8;
  color: #596373;
  font-size: 11.5px;
  font-weight: 500;
}

.app-page-root.is-dark .app-count-pill {
  background-color: rgba(255, 255, 255, 0.08);
  color: #a1adbf;
}

.app-search-field {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 30px;
  width: 232px;
  padding: 0 9px;
  border-radius: 8px;
  background-color: rgba(15, 23, 42, 0.045);
  border: 1px solid transparent;
  transition:
    width 0.18s ease,
    background-color 0.16s ease,
    border-color 0.16s ease,
    box-shadow 0.16s ease;
}

.app-page-root.is-dark .app-search-field {
  background-color: rgba(255, 255, 255, 0.07);
}

.app-search-field.is-focused {
  width: 264px;
  background-color: #ffffff;
  border-color: rgb(var(--primary-color));
  box-shadow: 0 0 0 3px rgb(var(--primary-color) / 0.14);
}

.app-page-root.is-dark .app-search-field.is-focused {
  background-color: #222630;
  border-color: rgb(var(--primary-color));
  box-shadow: 0 0 0 3px rgb(var(--primary-color) / 0.24);
}

.app-search-input {
  flex: 1;
  min-width: 0;
  height: 28px;
  border: 0;
  outline: none;
  background: transparent;
  color: #111827;
  font-size: 12.5px;
}

.app-search-input::placeholder {
  color: #596373;
}

.app-page-root.is-dark .app-search-input {
  color: #f1f5f9;
}

.app-page-root.is-dark .app-search-input::placeholder {
  color: #8b97ab;
}

.app-kbd {
  padding: 1px 5px;
  border-radius: 4px;
  border: 1px solid #e5e7eb;
  background-color: #ffffff;
  color: #596373;
  font-size: 10.5px;
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  line-height: 1.2;
}

.app-page-root.is-dark .app-kbd {
  border-color: rgba(255, 255, 255, 0.14);
  background-color: rgba(255, 255, 255, 0.06);
  color: #8b97ab;
}

.app-segmented {
  display: inline-flex;
  align-items: center;
  gap: 2px;
  padding: 2px;
  height: 30px;
  border-radius: 8px;
  background-color: rgba(15, 23, 42, 0.055);
}

.app-page-root.is-dark .app-segmented {
  background-color: rgba(255, 255, 255, 0.08);
}

.app-seg-btn {
  display: inline-flex;
  align-items: center;
  height: 26px;
  padding: 0 10px;
  border: 0;
  border-radius: 6px;
  background: transparent;
  color: #4b5563;
  font-size: 12px;
  font-weight: 500;
  cursor: pointer;
  transition:
    background-color 0.15s ease,
    color 0.15s ease,
    box-shadow 0.15s ease;
}

.app-page-root.is-dark .app-seg-btn {
  color: #a1adbf;
}

.app-seg-btn:hover:not(.is-selected) {
  color: #111827;
}

.app-page-root.is-dark .app-seg-btn:hover:not(.is-selected) {
  color: #f8fafc;
}

.app-seg-btn.is-selected {
  background-color: #ffffff;
  color: #111827;
  font-weight: 600;
  box-shadow: 0 1px 2px rgba(15, 23, 42, 0.1);
}

.app-page-root.is-dark .app-seg-btn.is-selected {
  background-color: #2c313d;
  color: #ffffff;
  box-shadow: 0 1px 2px rgba(0, 0, 0, 0.35);
}

.app-cat-pill {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  height: 26px;
  padding: 0 9px;
  border-radius: 7px;
  border: 1px solid transparent;
  background: transparent;
  color: #4b5563;
  font-size: 12.5px;
  font-weight: 500;
  cursor: pointer;
  transition:
    background-color 0.15s ease,
    border-color 0.15s ease,
    color 0.15s ease,
    box-shadow 0.15s ease;
}

.app-cat-pill:hover:not(.is-active) {
  background-color: #eff1f5;
  color: #111827;
}

.app-cat-pill.is-active {
  border-color: #d1d5db;
  background-color: #ffffff;
  color: #111827;
  font-weight: 600;
  box-shadow: 0 1px 2px rgba(15, 23, 42, 0.06);
}

.app-page-root.is-dark .app-cat-pill {
  color: #a1adbf;
}

.app-page-root.is-dark .app-cat-pill:hover:not(.is-active) {
  background-color: rgba(255, 255, 255, 0.07);
  color: #f1f5f9;
}

.app-page-root.is-dark .app-cat-pill.is-active {
  border-color: rgba(255, 255, 255, 0.16);
  background-color: #242936;
  color: #ffffff;
  box-shadow: none;
}

.app-action-btn,
.app-action-icon,
.app-danger-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 5px;
  height: 30px;
  border-radius: 8px;
  border: 1px solid rgba(15, 23, 42, 0.1);
  background-color: #ffffff;
  color: #4b5563;
  font-size: 12.5px;
  font-weight: 500;
  white-space: nowrap;
  cursor: pointer;
  box-shadow: 0 1px 1.5px rgba(15, 23, 42, 0.035);
  transition:
    background-color 0.15s ease,
    border-color 0.15s ease,
    color 0.15s ease;
}

.app-action-btn,
.app-danger-btn {
  padding: 0 10px;
}

.app-action-icon {
  width: 30px;
  padding: 0;
}

.app-action-btn:hover:not(:disabled),
.app-action-icon:hover:not(:disabled) {
  background-color: #f3f5f8;
  border-color: rgba(15, 23, 42, 0.18);
  color: #111827;
}

.app-action-btn.is-active {
  border-color: rgb(var(--primary-color) / 0.42);
  background-color: rgb(var(--primary-color) / 0.07);
  color: rgb(var(--primary-color));
}

.app-danger-btn {
  border-color: rgba(190, 18, 60, 0.25);
  background-color: rgba(190, 18, 60, 0.06);
  color: #be123c;
}

.app-danger-btn:hover {
  border-color: rgba(190, 18, 60, 0.45);
  background-color: rgba(190, 18, 60, 0.12);
}

.app-page-root.is-dark .app-action-btn,
.app-page-root.is-dark .app-action-icon {
  border-color: rgba(255, 255, 255, 0.12);
  background-color: rgba(255, 255, 255, 0.055);
  color: #a1adbf;
  box-shadow: none;
}

.app-page-root.is-dark .app-action-btn:hover:not(:disabled),
.app-page-root.is-dark .app-action-icon:hover:not(:disabled) {
  background-color: rgba(255, 255, 255, 0.1);
  border-color: rgba(255, 255, 255, 0.2);
  color: #f1f5f9;
}

.app-page-root.is-dark .app-danger-btn {
  border-color: rgba(248, 113, 113, 0.35);
  background-color: rgba(248, 113, 113, 0.12);
  color: #fca5a5;
}

.app-primary-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 5px;
  height: 30px;
  padding: 0 12px;
  border: 0;
  border-radius: 8px;
  background-color: rgb(var(--primary-color));
  color: #ffffff;
  font-size: 12.5px;
  font-weight: 500;
  white-space: nowrap;
  cursor: pointer;
  box-shadow:
    0 1px 2px rgb(var(--primary-color) / 0.25),
    inset 0 1px 0 rgba(255, 255, 255, 0.16);
  transition: filter 0.15s ease;
}

.app-primary-btn:hover {
  filter: brightness(1.06);
}

.app-primary-btn:active {
  filter: brightness(0.95);
}

:deep(.app-arch-badge) {
  background-color: #f8f9fb;
  border-color: #e5e7eb;
  color: #4b5563;
}

.app-page-root.is-dark :deep(.app-arch-badge) {
  background-color: rgba(255, 255, 255, 0.06);
  border-color: rgba(255, 255, 255, 0.12);
  color: #cbd5e1;
}

:deep(.app-ds-link) {
  background-color: #eff4ff;
  color: #1d4ed8;
}

:deep(.app-ds-link:hover) {
  background-color: #dbeafe;
}

.app-page-root.is-dark :deep(.app-ds-link) {
  background-color: rgba(59, 130, 246, 0.16);
  color: #60a5fa;
}

.app-page-root.is-dark :deep(.app-ds-link:hover) {
  background-color: rgba(59, 130, 246, 0.25);
}

/* :bordered="false" 防御性高度约束 + Apple 细腻表头与舒展行韵律 */
.app-table-box :deep(.n-data-table-wrapper),
.app-table-box :deep(.n-data-table-base-table) {
  min-height: 0;
}

.app-data-table {
  --n-th-color: #fafbfc;
  --n-th-text-color: #596373;
  --n-th-font-weight: 500;
  --n-th-padding: 9px 14px;
  --n-td-padding: 11px 14px;
  --n-td-color: #ffffff;
  --n-td-color-hover: #f8fafc;
  --n-border-color: rgba(15, 23, 42, 0.065);
}

.app-page-root.is-dark .app-data-table {
  --n-th-color: #161920;
  --n-th-text-color: #8b97ab;
  --n-td-color: #181b22;
  --n-td-color-hover: rgba(255, 255, 255, 0.035);
  --n-border-color: rgba(255, 255, 255, 0.07);
}

.app-data-table :deep(.n-data-table-th) {
  font-size: 12px;
  letter-spacing: 0.01em;
}

.app-focusable:focus-visible,
:deep(.app-focusable:focus-visible),
.app-seg-btn:focus-visible {
  outline: 2px solid rgb(var(--primary-color));
  outline-offset: 2px;
}

@media (prefers-reduced-motion: reduce) {
  .app-search-field,
  .app-seg-btn,
  .app-cat-pill,
  .app-action-btn,
  .app-action-icon,
  .app-primary-btn {
    transition: none !important;
  }
}
</style>
