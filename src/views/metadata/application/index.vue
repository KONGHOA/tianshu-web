<script setup lang="tsx">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';
import { useRouter } from 'vue-router';
import { NButton, NDivider, NPopconfirm, NSpace, NTooltip } from 'naive-ui';
import IconCarbonCopy from '~icons/carbon/copy';
import { fetchBatchDeleteApplication, fetchGetApplicationList } from '@/service/api/metadata';
import { useAppStore } from '@/store/modules/app';
import { useAuth } from '@/hooks/business/auth';
import { useDict } from '@/hooks/business/dict';
import { useDownload } from '@/hooks/business/download';
import { defaultTransform, useNaivePaginatedTable, useTableOperate } from '@/hooks/common/table';
import DictTag from '@/components/custom/dict-tag.vue';
import ApplicationOperateDrawer from './modules/application-operate-drawer.vue';

defineOptions({
  name: 'MetadataApplication'
});

const router = useRouter();
const appStore = useAppStore();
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

async function handleCopyCode(code: string) {
  if (!code) return;
  try {
    await navigator.clipboard.writeText(code);
    window.$message?.success(`已复制应用编号：${code}`);
  } catch {
    window.$message?.warning('当前浏览器不支持自动复制，请手动选中复制');
  }
}

function handleGoDatasources() {
  router.push('/metadata/datasource');
}

const { columns, data, getData, getDataByPage, loading, pagination, mobilePagination, scrollX } = useNaivePaginatedTable({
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
      minWidth: 256,
      fixed: 'left',
      render: row => (
        <div class="group min-w-0 flex flex-col gap-2px py-2px">
          <div class="truncate text-13px text-slate-900 font-600 dark:text-slate-100" title={row.appName}>
            {row.appName}
          </div>
          <div class="flex items-center gap-4px">
            <span class="app-muted truncate text-12px font-mono tabular-nums" title={row.appCode}>
              {row.appCode || '—'}
            </span>
            {row.appCode && (
              <button
                type="button"
                aria-label={`复制应用编号 ${row.appCode}`}
                title="复制应用编号"
                class="app-focusable app-muted inline-flex shrink-0 cursor-pointer items-center justify-center rd-4px border-0 bg-transparent p-2px opacity-0 transition-opacity group-hover:opacity-100 focus-visible:opacity-100 hover:bg-slate-200/70 hover:text-primary dark:hover:bg-white/12"
                onClick={e => {
                  e.stopPropagation();
                  handleCopyCode(row.appCode);
                }}
              >
                <IconCarbonCopy class="text-12px" />
              </button>
            )}
          </div>
        </div>
      )
    },
    {
      key: 'appCategoryCode',
      title: '应用分类',
      width: 116,
      align: 'center',
      render: row => <DictTag size="small" bordered={false} value={row.appCategoryCode} dictCode="meta_ga_app_category" />
    },
    {
      key: 'ownerOrgName',
      title: '事权与管理单位',
      minWidth: 200,
      render: row => {
        const primaryOrg = row.ownerOrgName || row.ownerOrgCode || '—';
        const subOrg =
          row.manageOrgName && row.manageOrgName !== row.ownerOrgName
            ? `管理：${row.manageOrgName}`
            : row.ownerOrgName && row.ownerOrgCode
              ? row.ownerOrgCode
              : '';
        return (
          <div class="min-w-0 flex flex-col gap-2px py-1px">
            <div class="truncate text-12.5px text-slate-800 dark:text-slate-200" title={primaryOrg}>
              {primaryOrg}
            </div>
            {subOrg && (
              <div class="app-muted truncate text-11.5px font-mono" title={subOrg}>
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
      width: 100,
      align: 'center',
      render: row => <DictTag size="small" bordered={false} value={row.archType} dictCode="meta_ga_arch_type" />
    },
    {
      key: 'inUseFlag',
      title: '在用状态',
      width: 96,
      align: 'center',
      render: row => {
        const inUse = row.inUseFlag === '1';
        return (
          <span
            class={[
              'inline-flex items-center gap-5px rd-full px-8px py-2px text-12px font-500',
              inUse
                ? 'bg-emerald-500/12 text-emerald-700 dark:bg-emerald-400/15 dark:text-emerald-300'
                : 'bg-slate-200/75 text-[#5a6577] dark:bg-white/10 dark:text-slate-300'
            ]}
          >
            <span class={['h-6px w-6px rd-full', inUse ? 'bg-emerald-500' : 'bg-slate-400']} />
            <span>{inUse ? '在用' : '未用'}</span>
          </span>
        );
      }
    },
    {
      key: 'datasourceCount',
      title: '关联数据源',
      width: 110,
      align: 'right',
      render: row => {
        const count = row.datasourceCount || 0;
        if (count > 0) {
          return (
            <NTooltip trigger="hover">
              {{
                trigger: () => (
                  <button
                    type="button"
                    class="app-focusable inline-flex cursor-pointer items-center gap-3px rd-6px border-0 bg-primary/10 px-8px py-2px text-12px text-primary font-600 tabular-nums transition-colors hover:bg-primary/16"
                    onClick={handleGoDatasources}
                  >
                    <span>{count}</span>
                    <span class="text-11.5px font-400">个</span>
                  </button>
                ),
                default: () => '前往数据源管理查看已关联的数据源'
              }}
            </NTooltip>
          );
        }
        return <span class="app-muted text-12.5px tabular-nums">0</span>;
      }
    },
    {
      key: 'onlineDate',
      title: '上线日期',
      width: 116,
      align: 'center',
      render: row => <span class="app-muted text-12.5px font-mono tabular-nums">{row.onlineDate || '—'}</span>
    },
    {
      key: 'operate',
      title: '操作',
      width: 116,
      align: 'center',
      fixed: 'right',
      render: row => {
        const hasLinkedDs = (row.datasourceCount || 0) > 0;
        return (
          <NSpace justify="center" size={4}>
            {hasAuth('metadata:application:edit') && (
              <NButton text size="tiny" type="primary" onClick={() => edit(row.appId)}>
                编辑
              </NButton>
            )}
            {hasAuth('metadata:application:edit') && hasAuth('metadata:application:remove') && <NDivider vertical />}
            {hasAuth('metadata:application:remove') &&
              (hasLinkedDs ? (
                <NTooltip trigger="hover">
                  {{
                    trigger: () => (
                      <NButton text size="tiny" type="error" disabled>
                        删除
                      </NButton>
                    ),
                    default: () => `已关联 ${row.datasourceCount} 个数据源，请先在数据源管理解绑后再删除`
                  }}
                </NTooltip>
              ) : (
                <NPopconfirm onPositiveClick={() => handleDelete(row.appId)}>
                  {{
                    default: () => `确认删除应用系统「${row.appName}」？删除后不可恢复。`,
                    trigger: () => (
                      <NButton text size="tiny" type="error">
                        删除
                      </NButton>
                    )
                  }}
                </NPopconfirm>
              ))}
          </NSpace>
        );
      }
    }
  ]
});

const { drawerVisible, operateType, editingData, handleAdd, handleEdit, checkedRowKeys, onBatchDeleted, onDeleted } =
  useTableOperate(data, 'appId', getData);

const totalCount = computed(() => pagination.itemCount ?? data.value.length);

const popoverFilterCount = computed(() => {
  let count = 0;
  if (searchParams.value.appCode?.trim()) count += 1;
  if (searchParams.value.appCategoryCode) count += 1;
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
      label: `应用编号：${searchParams.value.appCode.trim()}`,
      clear: () => {
        searchParams.value.appCode = null;
        triggerSearch();
      }
    });
  }
  if (searchParams.value.appCategoryCode) {
    chips.push({
      key: 'appCategoryCode',
      label: `应用分类：${findOptionLabel(categoryOptions.value, searchParams.value.appCategoryCode)}`,
      clear: () => {
        searchParams.value.appCategoryCode = null;
        triggerSearch();
      }
    });
  }
  if (searchParams.value.archType) {
    chips.push({
      key: 'archType',
      label: `架构类型：${findOptionLabel(archOptions.value, searchParams.value.archType)}`,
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

function handleClearPopoverFilters() {
  searchParams.value.appCode = null;
  searchParams.value.appCategoryCode = null;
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
  <div class="min-h-520px flex-col-stretch overflow-hidden lt-sm:overflow-auto">
    <!-- 单一一体化仪器工作区（与「数据源管理」「元数据探索」同源设计语言） -->
    <section class="app-shell flex flex-1 flex-col overflow-hidden">
      <!-- 1. 精密三分组命令顶栏 -->
      <header class="app-header shrink-0 flex flex-wrap items-center justify-between gap-10px px-16px py-11px">
        <!-- Leading：页面标题 + 数量徽标 -->
        <div class="flex items-center gap-8px">
          <h1 class="m-0 text-16px text-slate-900 font-600 leading-22px dark:text-slate-100">来源应用系统</h1>
          <span class="app-count-pill tabular-nums">{{ totalCount }}</span>
        </div>

        <!-- Center：内嵌实时检索 + 在用状态分段器 + 更多筛选 Popover -->
        <div class="flex flex-wrap items-center gap-8px">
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
            :width="320"
            content-class="!p-14px"
          >
            <template #trigger>
              <button
                type="button"
                class="app-action-btn app-focusable"
                :class="{ 'is-active': popoverFilterCount > 0 }"
                :aria-expanded="filterPopoverShow"
                aria-label="按应用编号、分类、架构与事权单位筛选"
              >
                <icon-carbon-filter class="text-14px" />
                <span>筛选</span>
                <span
                  v-if="popoverFilterCount > 0"
                  class="inline-flex h-16px min-w-16px items-center justify-center rd-full bg-primary px-4px text-11px text-white font-600 tabular-nums"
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
                  <span class="app-muted text-12px font-500">应用分类</span>
                  <NSelect
                    v-model:value="searchParams.appCategoryCode"
                    size="small"
                    clearable
                    :options="categoryOptions"
                    placeholder="全部分类"
                    @update:value="triggerSearch"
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
        <div class="flex shrink-0 items-center gap-8px">
          <template v-if="checkedRowKeys.length > 0 && hasAuth('metadata:application:remove')">
            <span class="app-muted text-12px tabular-nums">已选 {{ checkedRowKeys.length }} 项</span>
            <NPopconfirm @positive-click="handleBatchDelete">
              <template #trigger>
                <button type="button" class="app-danger-btn app-focusable">
                  <icon-carbon-trash-can class="text-14px" />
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
            <icon-carbon-download class="text-14px" />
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

      <!-- 2. 活跃筛选条件条（有筛选条件时才出现，平时零占位） -->
      <div
        v-if="activeFilterChips.length > 0"
        class="app-filter-ribbon shrink-0 flex flex-wrap items-center gap-6px px-16px py-7px"
      >
        <span class="app-muted text-12px">已筛选：</span>
        <span
          v-for="chip in activeFilterChips"
          :key="chip.key"
          class="inline-flex items-center gap-4px rd-full border border-slate-200/90 bg-white px-9px py-2px text-12px text-slate-700 dark:border-white/12 dark:bg-white/6 dark:text-slate-200"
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
        <NButton text size="tiny" type="primary" class="ml-4px" @click="handleResetAll">重置全部</NButton>
      </div>

      <!-- 3. 主数据表格区 -->
      <div class="min-h-0 flex-1 flex-col-stretch p-14px">
        <div class="app-table-wrap flex-1">
          <NDataTable
            v-model:checked-row-keys="checkedRowKeys"
            :columns="columns"
            :data="data"
            size="small"
            striped
            :bordered="false"
            :single-line="false"
            :flex-height="!appStore.isMobile"
            :scroll-x="scrollX"
            :loading="loading"
            remote
            :row-key="row => row.appId"
            :pagination="mobilePagination"
            class="sm:h-full"
          />
        </div>
      </div>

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
  border: 1px solid rgba(15, 23, 42, 0.09);
  border-radius: 12px;
  box-shadow: 0 1px 3px rgba(15, 23, 42, 0.04);
}

.dark .app-shell {
  background-color: #1c1c1e;
  border-color: rgba(255, 255, 255, 0.1);
  box-shadow: 0 2px 8px rgba(0, 0, 0, 0.28);
}

.app-header {
  border-bottom: 1px solid rgba(15, 23, 42, 0.08);
}

.dark .app-header {
  border-bottom-color: rgba(255, 255, 255, 0.09);
}

.app-filter-ribbon {
  background-color: #fafbfd;
  border-bottom: 1px solid rgba(15, 23, 42, 0.07);
}

.dark .app-filter-ribbon {
  background-color: #18181b;
  border-bottom-color: rgba(255, 255, 255, 0.08);
}

.app-muted,
:deep(.app-muted) {
  color: #5a6577;
}

.dark .app-muted,
.dark :deep(.app-muted) {
  color: #94a3b8;
}

.app-count-pill {
  display: inline-flex;
  align-items: center;
  padding: 1px 8px;
  border-radius: 999px;
  background-color: #f1f5f9;
  color: #475569;
  font-size: 12px;
  font-weight: 500;
}

.dark .app-count-pill {
  background-color: rgba(255, 255, 255, 0.08);
  color: #cbd5e1;
}

.app-search-field {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 30px;
  width: 224px;
  padding: 0 9px;
  border-radius: 8px;
  background-color: #f1f5f9;
  border: 1px solid transparent;
  transition:
    width 0.18s ease,
    background-color 0.16s ease,
    border-color 0.16s ease,
    box-shadow 0.16s ease;
}

.dark .app-search-field {
  background-color: rgba(255, 255, 255, 0.075);
}

.app-search-field.is-focused {
  width: 256px;
  background-color: #ffffff;
  border-color: rgb(var(--primary-color));
  box-shadow: 0 0 0 3px rgb(var(--primary-color) / 0.14);
}

.dark .app-search-field.is-focused {
  background-color: #242428;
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
  color: #0f172a;
  font-size: 12.5px;
}

.app-search-input::placeholder {
  color: #5a6577;
}

.dark .app-search-input {
  color: #f1f5f9;
}

.dark .app-search-input::placeholder {
  color: #94a3b8;
}

.app-kbd {
  padding: 1px 5px;
  border-radius: 4px;
  border: 1px solid rgba(15, 23, 42, 0.12);
  background-color: #ffffff;
  color: #5a6577;
  font-size: 11px;
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  line-height: 1.2;
}

.dark .app-kbd {
  border-color: rgba(255, 255, 255, 0.14);
  background-color: rgba(255, 255, 255, 0.06);
  color: #94a3b8;
}

.app-segmented {
  display: inline-flex;
  align-items: center;
  gap: 2px;
  padding: 2px;
  height: 30px;
  border-radius: 8px;
  background-color: #eef2f6;
}

.dark .app-segmented {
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
  color: #475569;
  font-size: 12px;
  font-weight: 500;
  cursor: pointer;
  transition:
    background-color 0.16s ease,
    color 0.16s ease,
    box-shadow 0.16s ease;
}

.dark .app-seg-btn {
  color: #b0bac9;
}

.app-seg-btn:hover:not(.is-selected) {
  color: #0f172a;
}

.dark .app-seg-btn:hover:not(.is-selected) {
  color: #f8fafc;
}

.app-seg-btn.is-selected {
  background-color: #ffffff;
  color: #0f172a;
  font-weight: 600;
  box-shadow: 0 1px 2px rgba(15, 23, 42, 0.1);
}

.dark .app-seg-btn.is-selected {
  background-color: #323236;
  color: #ffffff;
  box-shadow: 0 1px 2px rgba(0, 0, 0, 0.35);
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
  border: 1px solid rgba(15, 23, 42, 0.11);
  background-color: #ffffff;
  color: #334155;
  font-size: 12.5px;
  font-weight: 500;
  white-space: nowrap;
  cursor: pointer;
  box-shadow: 0 1px 1.5px rgba(15, 23, 42, 0.04);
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
  background-color: #f8fafc;
  border-color: rgba(15, 23, 42, 0.18);
  color: #0f172a;
}

.app-action-btn.is-active {
  border-color: rgb(var(--primary-color) / 0.45);
  background-color: rgb(var(--primary-color) / 0.07);
  color: rgb(var(--primary-color));
}

.app-danger-btn {
  border-color: rgba(203, 38, 52, 0.25);
  background-color: rgba(203, 38, 52, 0.06);
  color: #cb2634;
}

.app-danger-btn:hover {
  border-color: rgba(203, 38, 52, 0.45);
  background-color: rgba(203, 38, 52, 0.12);
}

.dark .app-action-btn,
.dark .app-action-icon {
  border-color: rgba(255, 255, 255, 0.12);
  background-color: rgba(255, 255, 255, 0.06);
  color: #cbd5e1;
  box-shadow: none;
}

.dark .app-action-btn:hover:not(:disabled),
.dark .app-action-icon:hover:not(:disabled) {
  background-color: rgba(255, 255, 255, 0.11);
  border-color: rgba(255, 255, 255, 0.2);
  color: #ffffff;
}

.dark .app-danger-btn {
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
    0 1px 2px rgb(var(--primary-color) / 0.26),
    inset 0 1px 0 rgba(255, 255, 255, 0.16);
  transition: filter 0.15s ease;
}

.app-primary-btn:hover {
  filter: brightness(1.07);
}

.app-primary-btn:active {
  filter: brightness(0.95);
}

.app-table-wrap {
  overflow: hidden;
  border-radius: 8px;
  border: 1px solid rgba(15, 23, 42, 0.09);
}

.dark .app-table-wrap {
  border-color: rgba(255, 255, 255, 0.1);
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
  .app-action-btn,
  .app-action-icon,
  .app-primary-btn {
    transition: none !important;
  }
}
</style>
