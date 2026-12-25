<script setup lang="tsx">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';
import { NButton, NDatePicker, NPopconfirm, NPopover } from 'naive-ui';
import type { InputInst } from 'naive-ui';
import { fetchBatchDeleteConfig, fetchGetConfigList, fetchRefreshCache } from '@/service/api/system/config';
import { useAppStore } from '@/store/modules/app';
import { useThemeStore } from '@/store/modules/theme';
import { useAuth } from '@/hooks/business/auth';
import { useDownload } from '@/hooks/business/download';
import { defaultTransform, useNaivePaginatedTable, useTableOperate } from '@/hooks/common/table';
import { useDict } from '@/hooks/business/dict';
import { $t } from '@/locales';
import DictTag from '@/components/custom/dict-tag.vue';
import ButtonIcon from '@/components/custom/button-icon.vue';
import WorkspaceShell from '@/components/custom/workspace-shell.vue';
import ConfigOperateDrawer from './modules/config-operate-drawer.vue';

defineOptions({
  name: 'ConfigList'
});

useDict('sys_yes_no');

const appStore = useAppStore();
const themeStore = useThemeStore();
const { download } = useDownload();
const { hasAuth } = useAuth();

const filterPopoverVisible = ref(false);
const searchInputRef = ref<InputInst | null>(null);
const dateRangeCreateTime = ref<[string, string] | null>(null);
let searchTimer: number | null = null;

const searchParams = ref<Api.System.ConfigSearchParams>({
  pageNum: 1,
  pageSize: 10,
  configName: null,
  configKey: null,
  configType: null,
  params: {}
});

const typeSegmentOptions: Array<{ label: string; value: 'Y' | 'N' | null }> = [
  { label: '全部参数', value: null },
  { label: '系统内置', value: 'Y' },
  { label: '自定义', value: 'N' }
];

const { columns, data, getData, getDataByPage, loading, pagination, scrollX } = useNaivePaginatedTable({
  api: () => fetchGetConfigList(searchParams.value),
  transform: response => defaultTransform(response),
  onPaginationParamsChange: params => {
    searchParams.value.pageNum = params.page;
    searchParams.value.pageSize = params.pageSize;
  },
  columns: () => [
    {
      type: 'selection',
      align: 'center',
      width: 44
    },
    {
      key: 'configName',
      title: $t('page.system.config.configName'),
      align: 'left',
      minWidth: 165,
      ellipsis: { tooltip: true },
      render: row => <span class="ts-label-primary font-500">{row.configName}</span>
    },
    {
      key: 'configKey',
      title: $t('page.system.config.configKey'),
      align: 'left',
      minWidth: 175,
      ellipsis: { tooltip: true },
      render: row => <span class="ts-label-secondary font-mono text-12px">{row.configKey}</span>
    },
    {
      key: 'configValue',
      title: $t('page.system.config.configValue'),
      align: 'left',
      minWidth: 130,
      ellipsis: { tooltip: true },
      render: row => <span class="ts-label-primary font-mono text-12px">{row.configValue}</span>
    },
    {
      key: 'configType',
      title: $t('page.system.config.configType'),
      align: 'center',
      width: 96,
      render(row) {
        return <DictTag size="small" value={row.configType} dictCode="sys_yes_no" />;
      }
    },
    {
      key: 'remark',
      title: $t('page.system.config.remark'),
      align: 'left',
      minWidth: 150,
      ellipsis: { tooltip: true },
      render: row => <span class="ts-label-secondary text-12px">{row.remark || '-'}</span>
    },
    {
      key: 'createTime',
      title: $t('page.system.config.createTime'),
      align: 'center',
      width: 164,
      render: row => <span class="ts-label-secondary text-12px tabular-nums">{row.createTime}</span>
    },
    {
      key: 'operate',
      title: $t('common.operate'),
      align: 'center',
      width: 96,
      fixed: 'right',
      render: row => (
        <div class="flex-center gap-4px">
          {hasAuth('system:config:edit') && (
            <ButtonIcon
              class="hig-action-btn is-primary"
              icon="carbon:edit"
              tooltipContent={$t('common.edit')}
              onClick={() => edit(row.configId!)}
            />
          )}
          {hasAuth('system:config:remove') && (
            <ButtonIcon
              class="hig-action-btn is-danger"
              icon="carbon:trash-can"
              tooltipContent={$t('common.delete')}
              popconfirmContent={$t('common.confirmDelete')}
              onPositiveClick={() => handleDelete(row.configId!)}
            />
          )}
        </div>
      )
    }
  ]
});

const { drawerVisible, operateType, editingData, handleAdd, handleEdit, checkedRowKeys, onBatchDeleted, onDeleted } =
  useTableOperate(data, 'configId', getData);

const activePopoverFilterCount = computed(() => {
  let count = 0;
  if (searchParams.value.configKey?.trim()) count += 1;
  if (dateRangeCreateTime.value?.length === 2) count += 1;
  return count;
});

const hasAnyFilter = computed(
  () =>
    activePopoverFilterCount.value > 0 ||
    Boolean(searchParams.value.configName?.trim()) ||
    Boolean(searchParams.value.configType)
);

function handleSelectType(configType: 'Y' | 'N' | null) {
  if (searchParams.value.configType === configType) return;
  searchParams.value.configType = configType;
  checkedRowKeys.value = [];
  getDataByPage();
}

function onDateRangeCreateTimeUpdate(value: [string, string] | null) {
  dateRangeCreateTime.value = value;
  searchParams.value.params = {
    ...searchParams.value.params,
    beginTime: value?.[0],
    endTime: value?.[1]
  };
  getDataByPage();
}

function handleKeywordInput() {
  if (searchTimer !== null) window.clearTimeout(searchTimer);
  searchTimer = window.setTimeout(() => {
    getDataByPage();
  }, 240);
}

function clearPopoverFilters() {
  searchParams.value.configKey = null;
  dateRangeCreateTime.value = null;
  searchParams.value.params = {};
  getDataByPage();
}

function handleResetAll() {
  if (searchTimer !== null) {
    window.clearTimeout(searchTimer);
    searchTimer = null;
  }
  searchParams.value.configName = null;
  searchParams.value.configType = null;
  clearPopoverFilters();
}

async function handleBatchDelete() {
  const { error } = await fetchBatchDeleteConfig(checkedRowKeys.value);
  if (error) return;
  onBatchDeleted();
}

async function handleDelete(configId: CommonType.IdType) {
  const { error } = await fetchBatchDeleteConfig([configId]);
  if (error) return;
  onDeleted();
}

function edit(configId: CommonType.IdType) {
  handleEdit(configId);
}

async function handleExport() {
  download('/system/config/export', searchParams.value, `参数配置_${new Date().getTime()}.xlsx`);
}

async function handleRefreshCache() {
  const { error } = await fetchRefreshCache();
  if (error) return;
  window.$message?.success($t('page.system.config.refreshCacheSuccess'));
  await getData();
}

function handleGlobalKeydown(e: KeyboardEvent) {
  if (e.key !== '/' || e.ctrlKey || e.metaKey || e.altKey) return;
  const target = e.target as HTMLElement | null;
  if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)) {
    return;
  }
  e.preventDefault();
  searchInputRef.value?.focus();
}

onMounted(() => {
  window.addEventListener('keydown', handleGlobalKeydown);
});

onBeforeUnmount(() => {
  window.removeEventListener('keydown', handleGlobalKeydown);
  if (searchTimer !== null) window.clearTimeout(searchTimer);
});
</script>

<template>
  <WorkspaceShell>
    <template #leading>
      <div role="group" aria-label="按是否系统内置筛选" class="rbac-segmented">
        <button
          v-for="opt in typeSegmentOptions"
          :key="String(opt.value)"
          type="button"
          :aria-pressed="searchParams.configType === opt.value"
          class="rbac-focus-ring rbac-seg-btn"
          :class="{ 'is-selected': searchParams.configType === opt.value }"
          @click="handleSelectType(opt.value)"
        >
          {{ opt.label }}
        </button>
      </div>
    </template>

    <template #search>
      <NInput
        ref="searchInputRef"
        v-model:value="searchParams.configName"
        size="small"
        clearable
        placeholder="搜索参数名称…"
        aria-label="搜索参数名称"
        class="rbac-search-input max-w-260px min-w-170px flex-1"
        @update:value="handleKeywordInput"
        @keyup.enter="getDataByPage()"
      >
        <template #prefix>
          <icon-carbon-search class="text-14px text-[var(--rbac-ink-tertiary)]" />
        </template>
        <template v-if="!searchParams.configName" #suffix>
          <kbd
            class="hidden rd-4px border border-[var(--rbac-border)] bg-[var(--rbac-surface)] px-5px py-1px text-10.5px text-[var(--rbac-ink-tertiary)] font-mono leading-none sm:inline-block"
          >
            /
          </kbd>
        </template>
      </NInput>

      <NPopover
        v-model:show="filterPopoverVisible"
        trigger="click"
        placement="bottom-start"
        :show-arrow="false"
        content-style="padding: 12px 14px;"
      >
        <template #trigger>
          <button
            type="button"
            aria-label="按参数键名与创建时间筛选"
            :aria-expanded="filterPopoverVisible"
            class="rbac-focus-ring rbac-tool-btn"
            :class="{ 'is-active': activePopoverFilterCount > 0 }"
          >
            <icon-carbon-filter class="text-13.5px" />
            <span>筛选</span>
            <span
              v-if="activePopoverFilterCount > 0"
              class="inline-flex h-16px min-w-16px items-center justify-center rd-full bg-[var(--rbac-accent)] px-4px text-10.5px text-white font-600 font-mono tabular-nums"
            >
              {{ activePopoverFilterCount }}
            </span>
          </button>
        </template>

        <div class="rbac-theme-scope w-310px flex flex-col gap-12px" :class="{ 'is-dark': themeStore.darkMode }">
          <div>
            <div class="mb-6px text-12px text-[var(--rbac-ink-secondary)] font-600">参数键名</div>
            <NInput
              v-model:value="searchParams.configKey"
              size="small"
              clearable
              placeholder="例如 sys.security.threeAdminMode"
              @update:value="handleKeywordInput"
              @keyup.enter="getDataByPage()"
            />
          </div>
          <div>
            <div class="mb-6px text-12px text-[var(--rbac-ink-secondary)] font-600">创建时间</div>
            <NDatePicker
              v-model:formatted-value="dateRangeCreateTime"
              size="small"
              type="datetimerange"
              value-format="yyyy-MM-dd HH:mm:ss"
              clearable
              :default-time="['00:00:00', '23:59:59']"
              class="w-full"
              @update:formatted-value="onDateRangeCreateTimeUpdate"
            />
          </div>
          <div v-if="activePopoverFilterCount > 0" class="flex justify-end border-t border-[var(--rbac-border)] pt-8px">
            <NButton size="tiny" quaternary @click="clearPopoverFilters">重置筛选条件</NButton>
          </div>
        </div>
      </NPopover>
    </template>

    <template #actions>
      <NTooltip trigger="hover">
        <template #trigger>
          <button
            type="button"
            aria-label="刷新参数列表"
            :disabled="loading"
            class="rbac-focus-ring rbac-tool-btn is-icon"
            @click="getData()"
          >
            <icon-carbon-renew class="text-14px" :class="{ 'animate-spin': loading }" />
          </button>
        </template>
        刷新参数列表
      </NTooltip>

      <button
        v-if="hasAuth('system:config:remove')"
        type="button"
        class="rbac-focus-ring rbac-tool-btn"
        @click="handleRefreshCache"
      >
        <icon-carbon-reset class="text-13.5px" />
        <span>{{ $t('page.system.config.refreshCache') }}</span>
      </button>

      <button
        v-if="hasAuth('system:config:export')"
        type="button"
        class="rbac-focus-ring rbac-tool-btn"
        @click="handleExport"
      >
        <icon-carbon-download class="text-13.5px" />
        <span>{{ $t('common.export') }}</span>
      </button>

      <button
        v-if="hasAuth('system:config:add')"
        type="button"
        class="rbac-focus-ring rbac-primary-btn"
        @click="handleAdd"
      >
        <icon-carbon-add class="text-15px" />
        <span>新增参数</span>
      </button>
    </template>

    <template #filters>
      <div v-if="activePopoverFilterCount > 0" class="rbac-filter-strip">
        <span class="text-[var(--rbac-ink-tertiary)]">已筛选：</span>
        <span v-if="searchParams.configKey?.trim()" class="rbac-filter-chip">
          <span>键名：{{ searchParams.configKey }}</span>
          <button
            type="button"
            aria-label="清除参数键名筛选"
            class="rbac-focus-ring inline-flex h-16px w-16px cursor-pointer items-center justify-center rd-full border-0 bg-transparent p-0 text-[var(--rbac-ink-tertiary)] hover:text-[var(--rbac-ink-primary)]"
            @click="
              searchParams.configKey = null;
              getDataByPage();
            "
          >
            <icon-carbon-close class="text-11px" />
          </button>
        </span>
        <span v-if="dateRangeCreateTime?.length === 2" class="rbac-filter-chip">
          <span>创建时间：{{ dateRangeCreateTime[0].slice(0, 10) }} ~ {{ dateRangeCreateTime[1].slice(0, 10) }}</span>
          <button
            type="button"
            aria-label="清除创建时间筛选"
            class="rbac-focus-ring inline-flex h-16px w-16px cursor-pointer items-center justify-center rd-full border-0 bg-transparent p-0 text-[var(--rbac-ink-tertiary)] hover:text-[var(--rbac-ink-primary)]"
            @click="onDateRangeCreateTimeUpdate(null)"
          >
            <icon-carbon-close class="text-11px" />
          </button>
        </span>
        <button
          type="button"
          class="rbac-focus-ring cursor-pointer border-0 bg-transparent px-4px text-12px text-[var(--rbac-accent)] font-500 hover:underline"
          @click="handleResetAll"
        >
          重置全部
        </button>
      </div>
    </template>

    <template #batch>
      <div v-if="checkedRowKeys.length > 0" class="rbac-batch-strip">
        <span class="font-600 tabular-nums">已勾选 {{ checkedRowKeys.length }} 项参数配置</span>
        <div class="flex items-center gap-8px">
          <NPopconfirm v-if="hasAuth('system:config:remove')" @positive-click="handleBatchDelete">
            <template #trigger>
              <NButton size="tiny" type="error" secondary>批量删除</NButton>
            </template>
            确认删除已勾选的 {{ checkedRowKeys.length }} 项参数配置？
          </NPopconfirm>
          <NButton size="tiny" quaternary @click="checkedRowKeys = []">取消选择</NButton>
        </div>
      </div>
    </template>

    <div
      v-if="!loading && data.length === 0"
      class="flex flex-1 flex-col items-center justify-center gap-10px px-20px py-40px text-center"
    >
      <div
        class="h-44px w-44px flex items-center justify-center rd-12px border border-[var(--rbac-border)] bg-[var(--rbac-surface-subtle)] text-[var(--rbac-ink-tertiary)]"
      >
        <icon-carbon-parameter class="text-22px" />
      </div>
      <div class="text-14px text-[var(--rbac-ink-primary)] font-600">
        {{ hasAnyFilter ? '当前筛选条件下暂无参数配置' : '暂无参数配置' }}
      </div>
      <div class="mt-4px flex items-center gap-8px">
        <NButton v-if="hasAnyFilter" size="small" secondary @click="handleResetAll">重置筛选</NButton>
        <NButton v-if="hasAuth('system:config:add')" size="small" type="primary" @click="handleAdd">新增参数</NButton>
      </div>
    </div>

    <div v-else class="rbac-table-box min-h-0 min-w-0 flex flex-1 flex-col overflow-hidden">
      <NDataTable
        v-model:checked-row-keys="checkedRowKeys"
        :columns="columns"
        :data="data"
        size="small"
        :bordered="false"
        :single-line="true"
        striped
        :flex-height="!appStore.isMobile"
        :scroll-x="scrollX"
        :loading="loading"
        remote
        :row-key="row => row.configId"
        class="rbac-data-table h-full"
      />
    </div>

    <template #footer>
      <span class="text-12px text-[var(--rbac-ink-tertiary)] tabular-nums">
        共 {{ (pagination.itemCount ?? 0).toLocaleString('zh-CN') }} 项参数配置
      </span>
      <NPagination
        size="small"
        :page="pagination.page"
        :page-size="pagination.pageSize"
        :item-count="pagination.itemCount"
        show-size-picker
        :page-sizes="[10, 15, 20, 30]"
        @update:page="pagination.onUpdatePage"
        @update:page-size="pagination.onUpdatePageSize"
      />
    </template>

    <template #modals>
      <ConfigOperateDrawer
        v-model:visible="drawerVisible"
        :operate-type="operateType"
        :row-data="editingData"
        @submitted="getData"
      />
    </template>
  </WorkspaceShell>
</template>

<style scoped></style>
