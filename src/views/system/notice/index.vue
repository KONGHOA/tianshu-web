<script setup lang="tsx">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';
import { NButton, NPopconfirm } from 'naive-ui';
import type { InputInst } from 'naive-ui';
import { fetchBatchDeleteNotice, fetchGetNoticeList } from '@/service/api/system/notice';
import { useAppStore } from '@/store/modules/app';
import { useAuth } from '@/hooks/business/auth';
import { defaultTransform, useNaivePaginatedTable, useTableOperate } from '@/hooks/common/table';
import { useDict } from '@/hooks/business/dict';
import { $t } from '@/locales';
import DictTag from '@/components/custom/dict-tag.vue';
import ButtonIcon from '@/components/custom/button-icon.vue';
import WorkspaceShell from '@/components/custom/workspace-shell.vue';
import NoticeOperateDrawer from './modules/notice-operate-drawer.vue';

defineOptions({
  name: 'NoticeList'
});

useDict('sys_notice_type');
useDict('sys_normal_disable');
const appStore = useAppStore();
const { hasAuth } = useAuth();
const searchInputRef = ref<InputInst | null>(null);
let searchTimer: number | null = null;

const searchParams = ref<Api.System.NoticeSearchParams>({
  pageNum: 1,
  pageSize: 10,
  noticeTitle: null,
  noticeType: null,
  params: {}
});

const typeSegmentOptions: Array<{ label: string; value: '1' | '2' | null }> = [
  { label: '全部公告', value: null },
  { label: '通知', value: '1' },
  { label: '公告', value: '2' }
];

const { columns, data, getData, getDataByPage, loading, pagination, scrollX } = useNaivePaginatedTable({
  api: () => fetchGetNoticeList(searchParams.value),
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
      key: 'noticeTitle',
      title: '公告标题',
      align: 'left',
      minWidth: 260,
      ellipsis: { tooltip: true },
      render: row => <span class="ts-label-primary font-500">{row.noticeTitle}</span>
    },
    {
      key: 'noticeType',
      title: '公告类型',
      align: 'center',
      width: 104,
      render(row) {
        return <DictTag size="small" value={row.noticeType} dictCode="sys_notice_type" />;
      }
    },
    {
      key: 'status',
      title: '状态',
      align: 'center',
      width: 96,
      render(row) {
        return <DictTag size="small" value={row.status} dictCode="sys_normal_disable" />;
      }
    },
    {
      key: 'createByName',
      title: '发布人',
      align: 'center',
      width: 120,
      render: row => <span class="ts-label-secondary">{row.createByName || '-'}</span>
    },
    {
      key: 'createTime',
      title: '创建时间',
      align: 'center',
      width: 168,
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
          {hasAuth('system:notice:edit') && (
            <ButtonIcon
              class="hig-action-btn is-primary"
              icon="carbon:edit"
              tooltipContent={$t('common.edit')}
              onClick={() => edit(row.noticeId!)}
            />
          )}
          {hasAuth('system:notice:remove') && (
            <ButtonIcon
              class="hig-action-btn is-danger"
              icon="carbon:trash-can"
              tooltipContent={$t('common.delete')}
              popconfirmContent={$t('common.confirmDelete')}
              onPositiveClick={() => handleDelete(row.noticeId!)}
            />
          )}
        </div>
      )
    }
  ]
});

const { drawerVisible, operateType, editingData, handleAdd, handleEdit, checkedRowKeys, onBatchDeleted, onDeleted } =
  useTableOperate(data, 'noticeId', getData);

const hasAnyFilter = computed(
  () => Boolean(searchParams.value.noticeTitle?.trim()) || Boolean(searchParams.value.noticeType)
);

function handleSelectType(noticeType: '1' | '2' | null) {
  if (searchParams.value.noticeType === noticeType) return;
  searchParams.value.noticeType = noticeType;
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
  searchParams.value.noticeTitle = null;
  searchParams.value.noticeType = null;
  checkedRowKeys.value = [];
  getDataByPage();
}

async function handleBatchDelete() {
  const { error } = await fetchBatchDeleteNotice(checkedRowKeys.value);
  if (error) return;
  onBatchDeleted();
}

async function handleDelete(noticeId: CommonType.IdType) {
  const { error } = await fetchBatchDeleteNotice([noticeId]);
  if (error) return;
  onDeleted();
}

function edit(noticeId: CommonType.IdType) {
  handleEdit(noticeId);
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
      <div role="group" aria-label="按公告类型筛选" class="rbac-segmented">
        <button
          v-for="opt in typeSegmentOptions"
          :key="String(opt.value)"
          type="button"
          :aria-pressed="searchParams.noticeType === opt.value"
          class="rbac-focus-ring rbac-seg-btn"
          :class="{ 'is-selected': searchParams.noticeType === opt.value }"
          @click="handleSelectType(opt.value)"
        >
          {{ opt.label }}
        </button>
      </div>
    </template>

    <template #search>
      <NInput
        ref="searchInputRef"
        v-model:value="searchParams.noticeTitle"
        size="small"
        clearable
        placeholder="搜索公告标题…"
        aria-label="搜索公告标题"
        class="rbac-search-input max-w-280px min-w-180px flex-1"
        @update:value="handleKeywordInput"
        @keyup.enter="getDataByPage()"
      >
        <template #prefix>
          <icon-carbon-search class="text-14px text-[var(--rbac-ink-tertiary)]" />
        </template>
        <template v-if="!searchParams.noticeTitle" #suffix>
          <kbd
            class="hidden rd-4px border border-[var(--rbac-border)] bg-[var(--rbac-surface)] px-5px py-1px text-10.5px text-[var(--rbac-ink-tertiary)] font-mono leading-none sm:inline-block"
          >
            /
          </kbd>
        </template>
      </NInput>
    </template>

    <template #actions>
      <NTooltip trigger="hover">
        <template #trigger>
          <button
            type="button"
            aria-label="刷新通知公告列表"
            :disabled="loading"
            class="rbac-focus-ring rbac-tool-btn is-icon"
            @click="getData()"
          >
            <icon-carbon-renew class="text-14px" :class="{ 'animate-spin': loading }" />
          </button>
        </template>
        刷新通知公告列表
      </NTooltip>

      <button
        v-if="hasAuth('system:notice:add')"
        type="button"
        class="rbac-focus-ring rbac-primary-btn"
        @click="handleAdd"
      >
        <icon-carbon-add class="text-15px" />
        <span>发布公告</span>
      </button>
    </template>

    <template #batch>
      <div v-if="checkedRowKeys.length > 0" class="rbac-batch-strip">
        <span class="font-600 tabular-nums">已勾选 {{ checkedRowKeys.length }} 条通知公告</span>
        <div class="flex items-center gap-8px">
          <NPopconfirm v-if="hasAuth('system:notice:remove')" @positive-click="handleBatchDelete">
            <template #trigger>
              <NButton size="tiny" type="error" secondary>批量删除</NButton>
            </template>
            确认删除已勾选的 {{ checkedRowKeys.length }} 条通知公告？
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
        <icon-carbon-notification class="text-22px" />
      </div>
      <div class="text-14px text-[var(--rbac-ink-primary)] font-600">
        {{ hasAnyFilter ? '当前筛选条件下暂无通知公告' : '暂无通知公告' }}
      </div>
      <div class="mt-4px flex items-center gap-8px">
        <NButton v-if="hasAnyFilter" size="small" secondary @click="handleResetAll">重置筛选</NButton>
        <NButton v-if="hasAuth('system:notice:add')" size="small" type="primary" @click="handleAdd">发布公告</NButton>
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
        :row-key="row => row.noticeId"
        class="rbac-data-table h-full"
      />
    </div>

    <template #footer>
      <span class="text-12px text-[var(--rbac-ink-tertiary)] tabular-nums">
        共 {{ (pagination.itemCount ?? 0).toLocaleString('zh-CN') }} 条通知公告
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
      <NoticeOperateDrawer
        v-model:visible="drawerVisible"
        :operate-type="operateType"
        :row-data="editingData"
        @submitted="getData"
      />
    </template>
  </WorkspaceShell>
</template>

<style scoped></style>
