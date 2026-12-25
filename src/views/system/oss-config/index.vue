<script setup lang="tsx">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';
import { NButton, NPopconfirm, NPopover, NTag } from 'naive-ui';
import type { InputInst } from 'naive-ui';
import {
  fetchBatchDeleteOssConfig,
  fetchGetOssConfigList,
  fetchUpdateOssConfigStatus
} from '@/service/api/system/oss-config';
import { useAppStore } from '@/store/modules/app';
import { useThemeStore } from '@/store/modules/theme';
import { useAuth } from '@/hooks/business/auth';
import { defaultTransform, useNaivePaginatedTable, useTableOperate } from '@/hooks/common/table';
import { useDict } from '@/hooks/business/dict';
import StatusSwitch from '@/components/custom/status-switch.vue';
import WorkspaceShell from '@/components/custom/workspace-shell.vue';
import { $t } from '@/locales';
import ButtonIcon from '@/components/custom/button-icon.vue';
import OssConfigOperateDrawer from './modules/oss-config-operate-drawer.vue';

defineOptions({
  name: 'OssConfigList'
});

useDict('sys_yes_no');

const appStore = useAppStore();
const themeStore = useThemeStore();
const { hasAuth } = useAuth();
const filterPopoverVisible = ref(false);
const searchInputRef = ref<InputInst | null>(null);
let searchTimer: number | null = null;

const searchParams = ref<Api.System.OssConfigSearchParams>({
  pageNum: 1,
  pageSize: 10,
  configKey: null,
  bucketName: null,
  region: null,
  status: null,
  params: {}
});

const statusSegmentOptions: Array<{ label: string; value: Api.Common.EnableStatus | null }> = [
  { label: '全部配置', value: null },
  { label: '默认启用', value: '0' },
  { label: '非默认', value: '1' }
];

const { columns, data, getData, getDataByPage, loading, pagination, scrollX } = useNaivePaginatedTable({
  api: () => fetchGetOssConfigList(searchParams.value),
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
      key: 'configKey',
      title: '配置名称',
      align: 'left',
      minWidth: 130,
      render: row => <span class="ts-label-primary font-500 font-mono">{row.configKey}</span>
    },
    {
      key: 'bucketName',
      title: '存储桶名称',
      align: 'left',
      minWidth: 130,
      render: row => <span class="ts-label-primary font-mono text-12px">{row.bucketName}</span>
    },
    {
      key: 'endpoint',
      title: '访问站点',
      align: 'left',
      minWidth: 170,
      ellipsis: { tooltip: true },
      render: row => <span class="ts-label-secondary font-mono text-12px">{row.endpoint}</span>
    },
    {
      key: 'region',
      title: '域',
      align: 'center',
      width: 110,
      render: row => <span class="ts-label-secondary font-mono text-12px">{row.region || '-'}</span>
    },
    {
      key: 'accessPolicy',
      title: '桶权限类型',
      align: 'center',
      width: 104,
      render(row) {
        if (row.accessPolicy === '0') {
          return (
            <NTag type="info" size="small" bordered={false}>
              私有
            </NTag>
          );
        }
        if (row.accessPolicy === '1') {
          return (
            <NTag type="success" size="small" bordered={false}>
              公有
            </NTag>
          );
        }
        if (row.accessPolicy === '2') {
          return (
            <NTag type="warning" size="small" bordered={false}>
              自定义
            </NTag>
          );
        }
        return null;
      }
    },
    {
      key: 'status',
      title: '是否默认',
      align: 'center',
      width: 96,
      render(row) {
        return (
          <StatusSwitch
            v-model:value={row.status}
            info={row.configKey}
            onSubmitted={(value, callback) => handleStatusChange(row, value, callback)}
          />
        );
      }
    },
    {
      key: 'remark',
      title: '备注',
      align: 'left',
      minWidth: 130,
      ellipsis: { tooltip: true },
      render: row => <span class="ts-label-secondary text-12px">{row.remark || '-'}</span>
    },
    {
      key: 'operate',
      title: $t('common.operate'),
      align: 'center',
      width: 96,
      fixed: 'right',
      render: row => (
        <div class="flex-center gap-4px">
          {hasAuth('system:ossConfig:edit') && (
            <ButtonIcon
              class="hig-action-btn is-primary"
              icon="carbon:edit"
              tooltipContent={$t('common.edit')}
              onClick={() => edit(row.ossConfigId!)}
            />
          )}
          {hasAuth('system:ossConfig:remove') && (
            <ButtonIcon
              class="hig-action-btn is-danger"
              icon="carbon:trash-can"
              tooltipContent={$t('common.delete')}
              popconfirmContent={$t('common.confirmDelete')}
              onPositiveClick={() => handleDelete(row.ossConfigId!)}
            />
          )}
        </div>
      )
    }
  ]
});

const { drawerVisible, operateType, editingData, handleAdd, handleEdit, checkedRowKeys, onBatchDeleted, onDeleted } =
  useTableOperate(data, 'ossConfigId', getData);

const activePopoverFilterCount = computed(() => {
  let count = 0;
  if (searchParams.value.bucketName?.trim()) count += 1;
  if (searchParams.value.region?.trim()) count += 1;
  return count;
});

const hasAnyFilter = computed(
  () =>
    activePopoverFilterCount.value > 0 ||
    Boolean(searchParams.value.configKey?.trim()) ||
    Boolean(searchParams.value.status)
);

function handleSelectStatus(status: Api.Common.EnableStatus | null) {
  if (searchParams.value.status === status) return;
  searchParams.value.status = status;
  checkedRowKeys.value = [];
  getDataByPage();
}

function handleKeywordInput() {
  if (searchTimer !== null) window.clearTimeout(searchTimer);
  searchTimer = window.setTimeout(() => {
    getDataByPage();
  }, 240);
}

function clearPopoverFilters() {
  searchParams.value.bucketName = null;
  searchParams.value.region = null;
  getDataByPage();
}

function handleResetAll() {
  if (searchTimer !== null) {
    window.clearTimeout(searchTimer);
    searchTimer = null;
  }
  searchParams.value.configKey = null;
  searchParams.value.status = null;
  clearPopoverFilters();
}

async function handleBatchDelete() {
  const { error } = await fetchBatchDeleteOssConfig(checkedRowKeys.value);
  if (error) return;
  onBatchDeleted();
}

async function handleDelete(ossConfigId: CommonType.IdType) {
  const { error } = await fetchBatchDeleteOssConfig([ossConfigId]);
  if (error) return;
  onDeleted();
}

function edit(ossConfigId: CommonType.IdType) {
  handleEdit(ossConfigId);
}

async function handleStatusChange(
  row: Api.System.OssConfig,
  value: Api.Common.EnableStatus,
  callback: (flag: boolean) => void
) {
  const { error } = await fetchUpdateOssConfigStatus({
    configKey: row.configKey,
    ossConfigId: row.ossConfigId,
    status: value
  });

  callback(!error);

  if (!error) {
    window.$message?.success('状态修改成功');
    getData();
  }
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
      <div role="group" aria-label="按默认状态筛选" class="rbac-segmented">
        <button
          v-for="opt in statusSegmentOptions"
          :key="String(opt.value)"
          type="button"
          :aria-pressed="searchParams.status === opt.value"
          class="rbac-focus-ring rbac-seg-btn"
          :class="{ 'is-selected': searchParams.status === opt.value }"
          @click="handleSelectStatus(opt.value)"
        >
          {{ opt.label }}
        </button>
      </div>
    </template>

    <template #search>
      <NInput
        ref="searchInputRef"
        v-model:value="searchParams.configKey"
        size="small"
        clearable
        placeholder="搜索存储配置名称…"
        aria-label="搜索存储配置名称"
        class="rbac-search-input max-w-260px min-w-170px flex-1"
        @update:value="handleKeywordInput"
        @keyup.enter="getDataByPage()"
      >
        <template #prefix>
          <icon-carbon-search class="text-14px text-[var(--rbac-ink-tertiary)]" />
        </template>
        <template v-if="!searchParams.configKey" #suffix>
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
            aria-label="按桶名称与域筛选"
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

        <div class="rbac-theme-scope w-270px flex flex-col gap-12px" :class="{ 'is-dark': themeStore.darkMode }">
          <div>
            <div class="mb-6px text-12px text-[var(--rbac-ink-secondary)] font-600">存储桶名称</div>
            <NInput
              v-model:value="searchParams.bucketName"
              size="small"
              clearable
              placeholder="输入存储桶名称"
              @update:value="handleKeywordInput"
              @keyup.enter="getDataByPage()"
            />
          </div>
          <div>
            <div class="mb-6px text-12px text-[var(--rbac-ink-secondary)] font-600">域</div>
            <NInput
              v-model:value="searchParams.region"
              size="small"
              clearable
              placeholder="输入域标识"
              @update:value="handleKeywordInput"
              @keyup.enter="getDataByPage()"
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
            aria-label="刷新存储配置列表"
            :disabled="loading"
            class="rbac-focus-ring rbac-tool-btn is-icon"
            @click="getData()"
          >
            <icon-carbon-renew class="text-14px" :class="{ 'animate-spin': loading }" />
          </button>
        </template>
        刷新存储配置列表
      </NTooltip>

      <button
        v-if="hasAuth('system:ossConfig:add')"
        type="button"
        class="rbac-focus-ring rbac-primary-btn"
        @click="handleAdd"
      >
        <icon-carbon-add class="text-15px" />
        <span>新增配置</span>
      </button>
    </template>

    <template #filters>
      <div v-if="activePopoverFilterCount > 0" class="rbac-filter-strip">
        <span class="text-[var(--rbac-ink-tertiary)]">已筛选：</span>
        <span v-if="searchParams.bucketName?.trim()" class="rbac-filter-chip">
          <span>桶名称：{{ searchParams.bucketName }}</span>
          <button
            type="button"
            aria-label="清除桶名称筛选"
            class="rbac-focus-ring inline-flex h-16px w-16px cursor-pointer items-center justify-center rd-full border-0 bg-transparent p-0 text-[var(--rbac-ink-tertiary)] hover:text-[var(--rbac-ink-primary)]"
            @click="
              searchParams.bucketName = null;
              getDataByPage();
            "
          >
            <icon-carbon-close class="text-11px" />
          </button>
        </span>
        <span v-if="searchParams.region?.trim()" class="rbac-filter-chip">
          <span>域：{{ searchParams.region }}</span>
          <button
            type="button"
            aria-label="清除域筛选"
            class="rbac-focus-ring inline-flex h-16px w-16px cursor-pointer items-center justify-center rd-full border-0 bg-transparent p-0 text-[var(--rbac-ink-tertiary)] hover:text-[var(--rbac-ink-primary)]"
            @click="
              searchParams.region = null;
              getDataByPage();
            "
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
        <span class="font-600 tabular-nums">已勾选 {{ checkedRowKeys.length }} 项存储配置</span>
        <div class="flex items-center gap-8px">
          <NPopconfirm v-if="hasAuth('system:ossConfig:remove')" @positive-click="handleBatchDelete">
            <template #trigger>
              <NButton size="tiny" type="error" secondary>批量删除</NButton>
            </template>
            确认删除已勾选的 {{ checkedRowKeys.length }} 项对象存储配置？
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
        <icon-carbon-settings class="text-22px" />
      </div>
      <div class="text-14px text-[var(--rbac-ink-primary)] font-600">
        {{ hasAnyFilter ? '当前筛选条件下暂无存储配置' : '暂无对象存储配置' }}
      </div>
      <div class="mt-4px flex items-center gap-8px">
        <NButton v-if="hasAnyFilter" size="small" secondary @click="handleResetAll">重置筛选</NButton>
        <NButton v-if="hasAuth('system:ossConfig:add')" size="small" type="primary" @click="handleAdd">
          新增配置
        </NButton>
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
        :row-key="row => row.ossConfigId"
        class="rbac-data-table h-full"
      />
    </div>

    <template #footer>
      <span class="text-12px text-[var(--rbac-ink-tertiary)] tabular-nums">
        共 {{ (pagination.itemCount ?? 0).toLocaleString('zh-CN') }} 项存储配置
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
      <OssConfigOperateDrawer
        v-model:visible="drawerVisible"
        :operate-type="operateType"
        :row-data="editingData"
        @submitted="getData"
      />
    </template>
  </WorkspaceShell>
</template>

<style scoped></style>
