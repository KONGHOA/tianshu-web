<script setup lang="tsx">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';
import { NButton, NPopconfirm, NPopover } from 'naive-ui';
import type { InputInst } from 'naive-ui';
import { fetchBatchDeleteClient, fetchGetClientList, fetchUpdateClientStatus } from '@/service/api/system/client';
import { useAppStore } from '@/store/modules/app';
import { useThemeStore } from '@/store/modules/theme';
import { useAuth } from '@/hooks/business/auth';
import { useDownload } from '@/hooks/business/download';
import { defaultTransform, useNaivePaginatedTable, useTableOperate } from '@/hooks/common/table';
import { useDict } from '@/hooks/business/dict';
import { $t } from '@/locales';
import DictTag from '@/components/custom/dict-tag.vue';
import ButtonIcon from '@/components/custom/button-icon.vue';
import StatusSwitch from '@/components/custom/status-switch.vue';
import WorkspaceShell from '@/components/custom/workspace-shell.vue';
import { maskSecretValue } from '../shared/rbac-helpers';
import ClientOperateDrawer from './modules/client-operate-drawer.vue';

defineOptions({
  name: 'ClientList'
});

useDict('sys_grant_type');
useDict('sys_device_type');
useDict('sys_normal_disable');

const appStore = useAppStore();
const themeStore = useThemeStore();
const { download } = useDownload();
const { hasAuth } = useAuth();
const filterPopoverVisible = ref(false);
const searchInputRef = ref<InputInst | null>(null);
let searchTimer: number | null = null;

const searchParams = ref<Api.System.ClientSearchParams>({
  pageNum: 1,
  pageSize: 10,
  clientKey: null,
  clientSecret: null,
  status: null,
  params: {}
});

const statusSegmentOptions: Array<{ label: string; value: Api.Common.EnableStatus | null; tone: string }> = [
  { label: '全部', value: null, tone: 'all' },
  { label: '正常', value: '0', tone: 'ok' },
  { label: '停用', value: '1', tone: 'muted' }
];

const { columns, data, getData, getDataByPage, loading, pagination, scrollX } = useNaivePaginatedTable({
  api: () => fetchGetClientList(searchParams.value),
  transform: response => defaultTransform(response),
  onPaginationParamsChange: params => {
    searchParams.value.pageNum = params.page;
    searchParams.value.pageSize = params.pageSize;
  },
  columns: () => [
    {
      type: 'selection',
      align: 'center',
      disabled: row => String(row.id) === '1',
      width: 44
    },
    {
      key: 'clientId',
      title: $t('page.system.client.clientId'),
      align: 'left',
      minWidth: 180,
      ellipsis: { tooltip: true },
      render: row => <span class="ts-label-primary font-mono text-12px">{row.clientId}</span>
    },
    {
      key: 'clientKey',
      title: $t('page.system.client.clientKey'),
      align: 'left',
      minWidth: 110,
      render: row => <span class="ts-label-primary font-500 font-mono">{row.clientKey}</span>
    },
    {
      key: 'clientSecret',
      title: '客户端密钥（脱敏）',
      align: 'center',
      minWidth: 145,
      render: row => (
        <span class="ts-label-secondary font-mono text-12px tabular-nums">{maskSecretValue(row.clientSecret)}</span>
      )
    },
    {
      key: 'grantTypeList',
      title: $t('page.system.client.grantTypeList'),
      align: 'center',
      minWidth: 140,
      render: row => <DictTag value={row.grantTypeList} dict-code="sys_grant_type" />
    },
    {
      key: 'deviceType',
      title: $t('page.system.client.deviceType'),
      align: 'center',
      width: 100,
      render: row => <DictTag value={row.deviceType} dict-code="sys_device_type" />
    },
    {
      key: 'activeTimeout',
      title: $t('page.system.client.activeTimeout'),
      align: 'right',
      width: 110,
      render: row => (
        <span class="ts-label-secondary font-mono text-12px tabular-nums">
          {row.activeTimeout}
          {$t('common.second')}
        </span>
      )
    },
    {
      key: 'timeout',
      title: $t('page.system.client.timeout'),
      align: 'right',
      width: 110,
      render: row => (
        <span class="ts-label-secondary font-mono text-12px tabular-nums">
          {row.timeout}
          {$t('common.second')}
        </span>
      )
    },
    {
      key: 'status',
      title: $t('page.system.user.status'),
      align: 'center',
      width: 82,
      render(row) {
        return (
          <StatusSwitch
            v-model:value={row.status}
            disabled={String(row.id) === '1'}
            info={row.clientId}
            onSubmitted={(value, callback) => handleStatusChange(row, value, callback)}
          />
        );
      }
    },
    {
      key: 'operate',
      title: $t('common.operate'),
      align: 'center',
      width: 96,
      fixed: 'right',
      render: row => (
        <div class="flex-center gap-4px">
          {hasAuth('system:client:edit') && (
            <ButtonIcon
              class="hig-action-btn is-primary"
              icon="carbon:edit"
              tooltipContent={$t('common.edit')}
              onClick={() => edit(row.id!)}
            />
          )}
          {hasAuth('system:client:remove') && (
            <ButtonIcon
              class="hig-action-btn is-danger"
              icon="carbon:trash-can"
              tooltipContent={$t('common.delete')}
              popconfirmContent={$t('common.confirmDelete')}
              disabled={String(row.id) === '1'}
              onPositiveClick={() => handleDelete(row.id!)}
            />
          )}
        </div>
      )
    }
  ]
});

const { drawerVisible, operateType, editingData, handleAdd, handleEdit, checkedRowKeys, onBatchDeleted, onDeleted } =
  useTableOperate(data, 'id', getData);

const activePopoverFilterCount = computed(() => (searchParams.value.clientSecret?.trim() ? 1 : 0));

const hasAnyFilter = computed(
  () =>
    activePopoverFilterCount.value > 0 ||
    Boolean(searchParams.value.clientKey?.trim()) ||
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

function handleResetAll() {
  if (searchTimer !== null) {
    window.clearTimeout(searchTimer);
    searchTimer = null;
  }
  searchParams.value.clientKey = null;
  searchParams.value.clientSecret = null;
  searchParams.value.status = null;
  checkedRowKeys.value = [];
  getDataByPage();
}

async function handleBatchDelete() {
  const { error } = await fetchBatchDeleteClient(checkedRowKeys.value);
  if (error) return;
  onBatchDeleted();
}

async function handleDelete(id: CommonType.IdType) {
  const { error } = await fetchBatchDeleteClient([id]);
  if (error) return;
  onDeleted();
}

function edit(id: CommonType.IdType) {
  handleEdit(id);
}

async function handleExport() {
  download('/system/client/export', searchParams.value, `客户端_${new Date().getTime()}.xlsx`);
}

async function handleStatusChange(
  row: Api.System.Client,
  value: Api.Common.EnableStatus,
  callback: (flag: boolean) => void
) {
  const { error } = await fetchUpdateClientStatus({
    clientId: row.clientId,
    status: value
  });

  callback(!error);

  if (!error) {
    window.$message?.success($t('page.system.user.statusChangeSuccess'));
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
      <div role="group" aria-label="按客户端状态筛选" class="rbac-segmented">
        <button
          v-for="opt in statusSegmentOptions"
          :key="String(opt.value)"
          type="button"
          :aria-pressed="searchParams.status === opt.value"
          class="rbac-focus-ring rbac-seg-btn"
          :class="{ 'is-selected': searchParams.status === opt.value }"
          @click="handleSelectStatus(opt.value)"
        >
          <span v-if="opt.tone === 'ok'" class="h-6px w-6px shrink-0 rd-full bg-[var(--rbac-ok-bar)]" />
          <span v-else-if="opt.tone === 'muted'" class="h-6px w-6px shrink-0 rd-full bg-[var(--rbac-muted-bar)]" />
          <span>{{ opt.label }}</span>
        </button>
      </div>
    </template>

    <template #search>
      <NInput
        ref="searchInputRef"
        v-model:value="searchParams.clientKey"
        size="small"
        clearable
        placeholder="搜索客户端 Key…"
        aria-label="搜索客户端 Key"
        class="rbac-search-input max-w-260px min-w-170px flex-1"
        @update:value="handleKeywordInput"
        @keyup.enter="getDataByPage()"
      >
        <template #prefix>
          <icon-carbon-search class="text-14px text-[var(--rbac-ink-tertiary)]" />
        </template>
        <template v-if="!searchParams.clientKey" #suffix>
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
            aria-label="按客户端密钥筛选"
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

        <div class="rbac-theme-scope w-260px flex flex-col gap-10px" :class="{ 'is-dark': themeStore.darkMode }">
          <div>
            <div class="mb-6px text-12px text-[var(--rbac-ink-secondary)] font-600">客户端密钥</div>
            <NInput
              v-model:value="searchParams.clientSecret"
              size="small"
              clearable
              placeholder="输入密钥关键词"
              @update:value="handleKeywordInput"
              @keyup.enter="getDataByPage()"
            />
          </div>
          <div v-if="activePopoverFilterCount > 0" class="flex justify-end border-t border-[var(--rbac-border)] pt-8px">
            <NButton
              size="tiny"
              quaternary
              @click="
                searchParams.clientSecret = null;
                getDataByPage();
              "
            >
              重置筛选条件
            </NButton>
          </div>
        </div>
      </NPopover>
    </template>

    <template #actions>
      <NTooltip trigger="hover">
        <template #trigger>
          <button
            type="button"
            aria-label="刷新客户端列表"
            :disabled="loading"
            class="rbac-focus-ring rbac-tool-btn is-icon"
            @click="getData()"
          >
            <icon-carbon-renew class="text-14px" :class="{ 'animate-spin': loading }" />
          </button>
        </template>
        刷新客户端列表
      </NTooltip>

      <button
        v-if="hasAuth('system:client:export')"
        type="button"
        class="rbac-focus-ring rbac-tool-btn"
        @click="handleExport"
      >
        <icon-carbon-download class="text-13.5px" />
        <span>{{ $t('common.export') }}</span>
      </button>

      <button
        v-if="hasAuth('system:client:add')"
        type="button"
        class="rbac-focus-ring rbac-primary-btn"
        @click="handleAdd"
      >
        <icon-carbon-add class="text-15px" />
        <span>新增客户端</span>
      </button>
    </template>

    <template #filters>
      <div v-if="activePopoverFilterCount > 0" class="rbac-filter-strip">
        <span class="text-[var(--rbac-ink-tertiary)]">已筛选：</span>
        <span v-if="searchParams.clientSecret?.trim()" class="rbac-filter-chip">
          <span>密钥筛选已生效</span>
          <button
            type="button"
            aria-label="清除密钥筛选"
            class="rbac-focus-ring inline-flex h-16px w-16px cursor-pointer items-center justify-center rd-full border-0 bg-transparent p-0 text-[var(--rbac-ink-tertiary)] hover:text-[var(--rbac-ink-primary)]"
            @click="
              searchParams.clientSecret = null;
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
        <span class="font-600 tabular-nums">已勾选 {{ checkedRowKeys.length }} 个客户端</span>
        <div class="flex items-center gap-8px">
          <NPopconfirm v-if="hasAuth('system:client:remove')" @positive-click="handleBatchDelete">
            <template #trigger>
              <NButton size="tiny" type="error" secondary>批量删除</NButton>
            </template>
            确认删除已勾选的 {{ checkedRowKeys.length }} 个客户端？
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
        <icon-carbon-application-web class="text-22px" />
      </div>
      <div class="text-14px text-[var(--rbac-ink-primary)] font-600">
        {{ hasAnyFilter ? '当前筛选条件下暂无匹配客户端' : '暂无客户端记录' }}
      </div>
      <div class="mt-4px flex items-center gap-8px">
        <NButton v-if="hasAnyFilter" size="small" secondary @click="handleResetAll">重置筛选</NButton>
        <NButton v-if="hasAuth('system:client:add')" size="small" type="primary" @click="handleAdd">新增客户端</NButton>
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
        :row-key="row => row.id"
        class="rbac-data-table h-full"
      />
    </div>

    <template #footer>
      <span class="text-12px text-[var(--rbac-ink-tertiary)] tabular-nums">
        共 {{ (pagination.itemCount ?? 0).toLocaleString('zh-CN') }} 个接入客户端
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
      <ClientOperateDrawer
        v-model:visible="drawerVisible"
        :operate-type="operateType"
        :row-data="editingData"
        @submitted="getData"
      />
    </template>
  </WorkspaceShell>
</template>

<style scoped></style>
