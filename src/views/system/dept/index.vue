<script setup lang="tsx">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';
import type { InputInst } from 'naive-ui';
import { jsonClone } from '@sa/utils';
import { fetchBatchDeleteDept, fetchGetDeptList } from '@/service/api/system/dept';
import { useAppStore } from '@/store/modules/app';
import { useAuth } from '@/hooks/business/auth';
import { treeTransform, useNaiveTreeTable, useTableOperate } from '@/hooks/common/table';
import { useDict } from '@/hooks/business/dict';
import DictTag from '@/components/custom/dict-tag.vue';
import WorkspaceShell from '@/components/custom/workspace-shell.vue';
import { $t } from '@/locales';
import ButtonIcon from '@/components/custom/button-icon.vue';
import DeptOperateDrawer from './modules/dept-operate-drawer.vue';

defineOptions({
  name: 'DeptList'
});

useDict('sys_normal_disable');
useDict('gov_catalog_police_biz');

const appStore = useAppStore();
const { hasAuth } = useAuth();
const searchInputRef = ref<InputInst | null>(null);
let searchTimer: number | null = null;

const searchParams = ref<Api.System.DeptSearchParams>({
  deptName: null,
  status: null,
  params: {}
});

const statusSegmentOptions: Array<{ label: string; value: Api.Common.EnableStatus | null; tone: string }> = [
  { label: '全部', value: null, tone: 'all' },
  { label: '正常', value: '0', tone: 'ok' },
  { label: '停用', value: '1', tone: 'muted' }
];

const { columns, data, rows, getData, loading, expandedRowKeys, isCollapse, expandAll, collapseAll, scrollX } =
  useNaiveTreeTable({
    keyField: 'deptId',
    api: () => fetchGetDeptList(searchParams.value),
    transform: response => treeTransform(response, { idField: 'deptId' }),
    columns: () => [
      {
        key: 'deptName',
        title: $t('page.system.dept.deptName'),
        align: 'left',
        minWidth: 240,
        ellipsis: { tooltip: true },
        render: row => <span class="ts-label-primary font-500">{row.deptName}</span>
      },
      {
        key: 'gaOrgCode',
        title: '机构代码',
        align: 'left',
        width: 148,
        render: row => <span class="ts-label-secondary font-mono text-12px tabular-nums">{row.gaOrgCode || '-'}</span>
      },
      {
        key: 'deptCategory',
        title: '所属警种',
        align: 'center',
        minWidth: 120,
        render: row =>
          row.deptCategory ? (
            <DictTag size="small" value={row.deptCategory} dictCode="gov_catalog_police_biz" />
          ) : (
            <span class="ts-label-tertiary text-12px">-</span>
          )
      },
      {
        key: 'orderNum',
        title: $t('page.system.dept.sort'),
        align: 'center',
        width: 80,
        render: row => <span class="ts-label-secondary tabular-nums">{row.orderNum}</span>
      },
      {
        key: 'status',
        title: $t('page.system.dept.status'),
        align: 'center',
        width: 100,
        render(row) {
          return <DictTag size="small" value={row.status} dictCode="sys_normal_disable" />;
        }
      },
      {
        key: 'createTime',
        title: $t('page.system.dept.createTime'),
        align: 'center',
        width: 168,
        render: row => <span class="ts-label-secondary tabular-nums text-12px">{row.createTime}</span>
      },
      {
        key: 'operate',
        title: $t('common.operate'),
        align: 'center',
        width: 120,
        fixed: 'right',
        render: row => (
          <div class="flex-center gap-4px">
            {hasAuth('system:dept:add') && (
              <ButtonIcon
                class="hig-action-btn is-primary"
                icon="carbon:add"
                tooltipContent={$t('common.add')}
                onClick={() => addInRow(row)}
              />
            )}
            {hasAuth('system:dept:edit') && (
              <ButtonIcon
                class="hig-action-btn is-primary"
                icon="carbon:edit"
                tooltipContent={$t('common.edit')}
                onClick={() => edit(row.deptId)}
              />
            )}
            {hasAuth('system:dept:remove') && (
              <ButtonIcon
                class="hig-action-btn is-danger"
                icon="carbon:trash-can"
                tooltipContent={$t('common.delete')}
                popconfirmContent={$t('common.confirmDelete')}
                onPositiveClick={() => handleDelete(row.deptId)}
              />
            )}
          </div>
        )
      }
    ]
  });

const { drawerVisible, operateType, editingData, handleAdd, handleEdit, onDeleted } = useTableOperate(
  rows,
  'deptId',
  getData
);

const hasAnyFilter = computed(() => Boolean(searchParams.value.deptName?.trim()) || Boolean(searchParams.value.status));

function handleSelectStatus(status: Api.Common.EnableStatus | null) {
  if (searchParams.value.status === status) return;
  searchParams.value.status = status;
  getData();
}

function handleKeywordInput() {
  if (searchTimer !== null) window.clearTimeout(searchTimer);
  searchTimer = window.setTimeout(() => {
    getData();
  }, 240);
}

function handleResetAll() {
  if (searchTimer !== null) {
    window.clearTimeout(searchTimer);
    searchTimer = null;
  }
  searchParams.value.deptName = null;
  searchParams.value.status = null;
  getData();
}

async function handleDelete(deptId: CommonType.IdType) {
  const { error } = await fetchBatchDeleteDept([deptId]);
  if (error) return;
  onDeleted();
}

function edit(deptId: CommonType.IdType) {
  handleEdit(deptId);
}

function addInRow(row: Api.System.Dept) {
  editingData.value = jsonClone(row);
  handleAdd();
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
      <div role="group" aria-label="按部门状态筛选" class="rbac-segmented">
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
        v-model:value="searchParams.deptName"
        size="small"
        clearable
        placeholder="搜索机构部门名称…"
        aria-label="搜索机构部门名称"
        class="rbac-search-input max-w-280px min-w-180px flex-1"
        @update:value="handleKeywordInput"
        @keyup.enter="getData()"
      >
        <template #prefix>
          <icon-carbon-search class="text-14px text-[var(--rbac-ink-tertiary)]" />
        </template>
        <template v-if="!searchParams.deptName" #suffix>
          <kbd
            class="hidden rd-4px border border-[var(--rbac-border)] bg-[var(--rbac-surface)] px-5px py-1px text-10.5px text-[var(--rbac-ink-tertiary)] font-mono leading-none sm:inline-block"
          >
            /
          </kbd>
        </template>
      </NInput>
    </template>

    <template #actions>
      <button
        type="button"
        :disabled="!data.length"
        class="rbac-focus-ring rbac-tool-btn"
        @click="isCollapse ? collapseAll() : expandAll()"
      >
        <icon-carbon-tree-view class="text-13.5px" />
        <span>{{ isCollapse ? $t('page.system.dept.collapseAll') : $t('page.system.dept.expandAll') }}</span>
      </button>

      <NTooltip trigger="hover">
        <template #trigger>
          <button
            type="button"
            aria-label="刷新部门列表"
            :disabled="loading"
            class="rbac-focus-ring rbac-tool-btn is-icon"
            @click="getData()"
          >
            <icon-carbon-renew class="text-14px" :class="{ 'animate-spin': loading }" />
          </button>
        </template>
        刷新部门列表
      </NTooltip>

      <button
        v-if="hasAuth('system:dept:add')"
        type="button"
        class="rbac-focus-ring rbac-primary-btn"
        @click="handleAdd"
      >
        <icon-carbon-add class="text-15px" />
        <span>新增部门</span>
      </button>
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
        {{ hasAnyFilter ? '当前筛选条件下暂无匹配部门' : '暂无组织机构记录' }}
      </div>
      <div class="mt-4px flex items-center gap-8px">
        <NButton v-if="hasAnyFilter" size="small" secondary @click="handleResetAll">重置筛选</NButton>
        <NButton v-if="hasAuth('system:dept:add')" size="small" type="primary" @click="handleAdd">新增部门</NButton>
      </div>
    </div>

    <div v-else class="rbac-table-box min-h-0 min-w-0 flex flex-1 flex-col overflow-hidden">
      <NDataTable
        v-model:expanded-row-keys="expandedRowKeys"
        :columns="columns"
        :data="data"
        size="small"
        :bordered="false"
        :single-line="true"
        striped
        :flex-height="!appStore.isMobile"
        :scroll-x="scrollX"
        :loading="loading"
        :row-key="row => row.deptId"
        class="rbac-data-table h-full"
      />
    </div>

    <template #footer>
      <span class="text-12px text-[var(--rbac-ink-tertiary)] tabular-nums">
        共 {{ rows.length.toLocaleString('zh-CN') }} 个组织机构节点
      </span>
    </template>

    <template #modals>
      <DeptOperateDrawer
        v-model:visible="drawerVisible"
        :operate-type="operateType"
        :row-data="editingData"
        @submitted="getData"
      />
    </template>
  </WorkspaceShell>
</template>

<style scoped></style>
