<script setup lang="tsx">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';
import { NButton, NDropdown, NPopconfirm, NPopover } from 'naive-ui';
import type { DropdownOption, InputInst } from 'naive-ui';
import {
  fetchBatchDeleteTenant,
  fetchGetTenantList,
  fetchSyncTenantConfig,
  fetchSyncTenantDict,
  fetchSyncTenantPackage
} from '@/service/api/system/tenant';
import { useAppStore } from '@/store/modules/app';
import { useAuthStore } from '@/store/modules/auth';
import { useThemeStore } from '@/store/modules/theme';
import { useAuth } from '@/hooks/business/auth';
import { defaultTransform, useNaivePaginatedTable, useTableOperate } from '@/hooks/common/table';
import { useDownload } from '@/hooks/business/download';
import { useDict } from '@/hooks/business/dict';
import DictTag from '@/components/custom/dict-tag.vue';
import SvgIcon from '@/components/custom/svg-icon.vue';
import WorkspaceShell from '@/components/custom/workspace-shell.vue';
import { $t } from '@/locales';
import ButtonIcon from '@/components/custom/button-icon.vue';
import { maskPhoneNumber } from '../shared/rbac-helpers';
import TenantOperateDrawer from './modules/tenant-operate-drawer.vue';

defineOptions({
  name: 'TenantList'
});

useDict('sys_normal_disable');

const appStore = useAppStore();
const themeStore = useThemeStore();
const { download } = useDownload();
const { hasAuth } = useAuth();
const { userInfo } = useAuthStore();

const filterPopoverVisible = ref(false);
const searchInputRef = ref<InputInst | null>(null);
let searchTimer: number | null = null;

const isSuperAdmin = computed(() => String(userInfo.user?.userId) === '1');

const searchParams = ref<Api.System.TenantSearchParams>({
  pageNum: 1,
  pageSize: 10,
  tenantId: null,
  contactUserName: null,
  contactPhone: null,
  companyName: null,
  params: {}
});

const syncMenuOptions = computed<DropdownOption[]>(() => {
  if (!isSuperAdmin.value) return [];
  return [
    {
      label: '同步租户字典…',
      key: 'syncDict',
      icon: () => <SvgIcon icon="carbon:renew" class="text-15px" />
    },
    {
      label: '同步租户参数配置…',
      key: 'syncConfig',
      icon: () => <SvgIcon icon="carbon:settings" class="text-15px" />
    }
  ];
});

const { columns, data, getData, getDataByPage, loading, pagination, scrollX } = useNaivePaginatedTable({
  api: () => fetchGetTenantList(searchParams.value),
  transform: response => defaultTransform(response),
  onPaginationParamsChange: params => {
    searchParams.value.pageNum = params.page;
    searchParams.value.pageSize = params.pageSize;
  },
  columns: () => [
    {
      type: 'selection',
      align: 'center',
      width: 44,
      disabled: row => row.tenantId === '000000'
    },
    {
      key: 'tenantId',
      title: '租户编号',
      align: 'center',
      width: 112,
      render: row => <span class="ts-label-primary font-mono text-12px">{row.tenantId}</span>
    },
    {
      key: 'companyName',
      title: '单位 / 机构名称',
      align: 'left',
      minWidth: 180,
      ellipsis: { tooltip: true },
      render: row => <span class="ts-label-primary font-500">{row.companyName}</span>
    },
    {
      key: 'contactUserName',
      title: '联系人',
      align: 'center',
      width: 112,
      render: row => <span class="ts-label-secondary">{row.contactUserName || '-'}</span>
    },
    {
      key: 'contactPhone',
      title: '联系电话（脱敏）',
      align: 'center',
      width: 132,
      render: row => (
        <span class="ts-label-secondary font-mono text-12px tabular-nums">{maskPhoneNumber(row.contactPhone)}</span>
      )
    },
    {
      key: 'expireTime',
      title: '有效期至',
      align: 'center',
      width: 164,
      render: row => <span class="ts-label-secondary text-12px tabular-nums">{row.expireTime || '长期有效'}</span>
    },
    {
      key: 'status',
      title: '状态',
      align: 'center',
      width: 92,
      render(row) {
        return <DictTag size="small" value={row.status} dictCode="sys_normal_disable" />;
      }
    },
    {
      key: 'operate',
      title: $t('common.operate'),
      align: 'center',
      width: 120,
      fixed: 'right',
      render: row => {
        if (row.tenantId === '000000') {
          return <span class="ts-label-tertiary text-12px">默认租户</span>;
        }
        return (
          <div class="flex-center gap-4px">
            {hasAuth('system:tenant:edit') && (
              <ButtonIcon
                class="hig-action-btn is-primary"
                icon="carbon:edit"
                tooltipContent={$t('common.edit')}
                onClick={() => edit(row.id!)}
              />
            )}
            {hasAuth('system:tenant:edit') && (
              <ButtonIcon
                class="hig-action-btn is-primary"
                icon="carbon:renew"
                tooltipContent="同步套餐"
                popconfirmContent={`确认同步「${row.companyName}」的套餐权限配置？`}
                onPositiveClick={() => handleSyncTenantPackage(row)}
              />
            )}
            {hasAuth('system:tenant:remove') && (
              <ButtonIcon
                class="hig-action-btn is-danger"
                icon="carbon:trash-can"
                tooltipContent={$t('common.delete')}
                popconfirmContent={$t('common.confirmDelete')}
                onPositiveClick={() => handleDelete(row.id!)}
              />
            )}
          </div>
        );
      }
    }
  ]
});

const { drawerVisible, operateType, editingData, handleAdd, handleEdit, checkedRowKeys, onBatchDeleted, onDeleted } =
  useTableOperate(data, 'id', getData);

const activePopoverFilterCount = computed(() => {
  let count = 0;
  if (searchParams.value.tenantId && String(searchParams.value.tenantId).trim()) count += 1;
  if (searchParams.value.contactUserName?.trim()) count += 1;
  if (searchParams.value.contactPhone?.trim()) count += 1;
  return count;
});

const hasAnyFilter = computed(
  () => activePopoverFilterCount.value > 0 || Boolean(searchParams.value.companyName?.trim())
);

function handleKeywordInput() {
  if (searchTimer !== null) window.clearTimeout(searchTimer);
  searchTimer = window.setTimeout(() => {
    getDataByPage();
  }, 240);
}

function clearPopoverFilters() {
  searchParams.value.tenantId = null;
  searchParams.value.contactUserName = null;
  searchParams.value.contactPhone = null;
  getDataByPage();
}

function handleResetAll() {
  if (searchTimer !== null) {
    window.clearTimeout(searchTimer);
    searchTimer = null;
  }
  searchParams.value.companyName = null;
  clearPopoverFilters();
}

async function handleBatchDelete() {
  const { error } = await fetchBatchDeleteTenant(checkedRowKeys.value);
  if (error) return;
  onBatchDeleted();
}

async function handleDelete(id: CommonType.IdType) {
  const { error } = await fetchBatchDeleteTenant([id]);
  if (error) return;
  onDeleted();
}

function edit(id: CommonType.IdType) {
  handleEdit(id);
}

function handleSyncMenuSelect(key: string | number) {
  if (key === 'syncDict') handleSyncTenantDict();
  else if (key === 'syncConfig') handleSyncTenantConfig();
}

function handleSyncTenantDict() {
  window.$dialog?.warning({
    title: '同步租户字典',
    content: '确认将默认租户字典同步至全部租户？',
    positiveText: '确认同步',
    negativeText: '取消',
    onPositiveClick: async () => {
      const { error } = await fetchSyncTenantDict();
      if (error) return;
      window.$message?.success('同步租户字典成功');
      await getData();
    }
  });
}

function handleSyncTenantConfig() {
  window.$dialog?.warning({
    title: '同步租户参数配置',
    content: '确认将默认租户参数配置同步至全部租户？',
    positiveText: '确认同步',
    negativeText: '取消',
    onPositiveClick: async () => {
      const { error } = await fetchSyncTenantConfig();
      if (error) return;
      window.$message?.success('同步租户参数配置成功');
      await getData();
    }
  });
}

async function handleSyncTenantPackage(row: Api.System.Tenant) {
  const params: Api.System.TenantPackageSyncParams = {
    tenantId: row.tenantId,
    packageId: row.packageId
  };
  const { error } = await fetchSyncTenantPackage(params);
  if (error) return;
  window.$message?.success('同步租户套餐成功');
  await getData();
}

async function handleExport() {
  download('/system/tenant/export', searchParams.value, `租户列表_${new Date().getTime()}.xlsx`);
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
      <span class="text-13.5px text-[var(--rbac-ink-primary)] font-600">多租户台账</span>
    </template>

    <template #search>
      <NInput
        ref="searchInputRef"
        v-model:value="searchParams.companyName"
        size="small"
        clearable
        placeholder="搜索单位 / 机构名称…"
        aria-label="搜索单位名称"
        class="rbac-search-input max-w-280px min-w-180px flex-1"
        @update:value="handleKeywordInput"
        @keyup.enter="getDataByPage()"
      >
        <template #prefix>
          <icon-carbon-search class="text-14px text-[var(--rbac-ink-tertiary)]" />
        </template>
        <template v-if="!searchParams.companyName" #suffix>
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
            aria-label="按租户编号、联系人与电话筛选"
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

        <div class="rbac-theme-scope w-280px flex flex-col gap-12px" :class="{ 'is-dark': themeStore.darkMode }">
          <div>
            <div class="mb-6px text-12px text-[var(--rbac-ink-secondary)] font-600">租户编号</div>
            <NInput
              v-model:value="searchParams.tenantId as string"
              size="small"
              clearable
              placeholder="输入租户编号"
              @update:value="handleKeywordInput"
              @keyup.enter="getDataByPage()"
            />
          </div>
          <div class="grid grid-cols-2 gap-8px">
            <div>
              <div class="mb-6px text-12px text-[var(--rbac-ink-secondary)] font-600">联系人</div>
              <NInput
                v-model:value="searchParams.contactUserName"
                size="small"
                clearable
                placeholder="输入联系人"
                @update:value="handleKeywordInput"
                @keyup.enter="getDataByPage()"
              />
            </div>
            <div>
              <div class="mb-6px text-12px text-[var(--rbac-ink-secondary)] font-600">联系电话</div>
              <NInput
                v-model:value="searchParams.contactPhone"
                size="small"
                clearable
                placeholder="输入联系电话"
                @update:value="handleKeywordInput"
                @keyup.enter="getDataByPage()"
              />
            </div>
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
            aria-label="刷新租户列表"
            :disabled="loading"
            class="rbac-focus-ring rbac-tool-btn is-icon"
            @click="getData()"
          >
            <icon-carbon-renew class="text-14px" :class="{ 'animate-spin': loading }" />
          </button>
        </template>
        刷新租户列表
      </NTooltip>

      <NDropdown
        v-if="syncMenuOptions.length > 0"
        trigger="click"
        placement="bottom-end"
        :options="syncMenuOptions"
        @select="handleSyncMenuSelect"
      >
        <button type="button" class="rbac-focus-ring rbac-tool-btn">
          <icon-carbon-renew class="text-13.5px" />
          <span>全域同步</span>
        </button>
      </NDropdown>

      <button
        v-if="hasAuth('system:tenant:export')"
        type="button"
        class="rbac-focus-ring rbac-tool-btn"
        @click="handleExport"
      >
        <icon-carbon-download class="text-13.5px" />
        <span>{{ $t('common.export') }}</span>
      </button>

      <button
        v-if="hasAuth('system:tenant:add')"
        type="button"
        class="rbac-focus-ring rbac-primary-btn"
        @click="handleAdd"
      >
        <icon-carbon-add class="text-15px" />
        <span>新增租户</span>
      </button>
    </template>

    <template #filters>
      <div v-if="activePopoverFilterCount > 0" class="rbac-filter-strip">
        <span class="text-[var(--rbac-ink-tertiary)]">已筛选：</span>
        <span v-if="searchParams.tenantId && String(searchParams.tenantId).trim()" class="rbac-filter-chip">
          <span>编号：{{ searchParams.tenantId }}</span>
          <button
            type="button"
            aria-label="清除租户编号筛选"
            class="rbac-focus-ring inline-flex h-16px w-16px cursor-pointer items-center justify-center rd-full border-0 bg-transparent p-0 text-[var(--rbac-ink-tertiary)] hover:text-[var(--rbac-ink-primary)]"
            @click="
              searchParams.tenantId = null;
              getDataByPage();
            "
          >
            <icon-carbon-close class="text-11px" />
          </button>
        </span>
        <span v-if="searchParams.contactUserName?.trim()" class="rbac-filter-chip">
          <span>联系人：{{ searchParams.contactUserName }}</span>
          <button
            type="button"
            aria-label="清除联系人筛选"
            class="rbac-focus-ring inline-flex h-16px w-16px cursor-pointer items-center justify-center rd-full border-0 bg-transparent p-0 text-[var(--rbac-ink-tertiary)] hover:text-[var(--rbac-ink-primary)]"
            @click="
              searchParams.contactUserName = null;
              getDataByPage();
            "
          >
            <icon-carbon-close class="text-11px" />
          </button>
        </span>
        <span v-if="searchParams.contactPhone?.trim()" class="rbac-filter-chip">
          <span>电话：{{ searchParams.contactPhone }}</span>
          <button
            type="button"
            aria-label="清除联系电话筛选"
            class="rbac-focus-ring inline-flex h-16px w-16px cursor-pointer items-center justify-center rd-full border-0 bg-transparent p-0 text-[var(--rbac-ink-tertiary)] hover:text-[var(--rbac-ink-primary)]"
            @click="
              searchParams.contactPhone = null;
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
        <span class="font-600 tabular-nums">已勾选 {{ checkedRowKeys.length }} 个租户</span>
        <div class="flex items-center gap-8px">
          <NPopconfirm v-if="hasAuth('system:tenant:remove')" @positive-click="handleBatchDelete">
            <template #trigger>
              <NButton size="tiny" type="error" secondary>批量删除</NButton>
            </template>
            确认删除已勾选的 {{ checkedRowKeys.length }} 个租户？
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
        <icon-carbon-enterprise class="text-22px" />
      </div>
      <div class="text-14px text-[var(--rbac-ink-primary)] font-600">
        {{ hasAnyFilter ? '当前筛选条件下暂无匹配租户' : '暂无租户记录' }}
      </div>
      <div class="mt-4px flex items-center gap-8px">
        <NButton v-if="hasAnyFilter" size="small" secondary @click="handleResetAll">重置筛选</NButton>
        <NButton v-if="hasAuth('system:tenant:add')" size="small" type="primary" @click="handleAdd">新增租户</NButton>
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
        共 {{ (pagination.itemCount ?? 0).toLocaleString('zh-CN') }} 个租户单位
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
      <TenantOperateDrawer
        v-model:visible="drawerVisible"
        :operate-type="operateType"
        :row-data="editingData"
        @submitted="getData"
      />
    </template>
  </WorkspaceShell>
</template>

<style scoped></style>
