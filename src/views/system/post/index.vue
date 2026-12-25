<script setup lang="tsx">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';
import { NButton, NPopconfirm, NPopover } from 'naive-ui';
import type { InputInst } from 'naive-ui';
import { useLoading } from '@sa/hooks';
import { fetchBatchDeletePost, fetchGetPostDeptSelect, fetchGetPostList } from '@/service/api/system/post';
import { useAppStore } from '@/store/modules/app';
import { useThemeStore } from '@/store/modules/theme';
import { useAuth } from '@/hooks/business/auth';
import { useDownload } from '@/hooks/business/download';
import { defaultTransform, useNaivePaginatedTable, useTableOperate } from '@/hooks/common/table';
import { useDict } from '@/hooks/business/dict';
import DictTag from '@/components/custom/dict-tag.vue';
import WorkspaceShell from '@/components/custom/workspace-shell.vue';
import { $t } from '@/locales';
import ButtonIcon from '@/components/custom/button-icon.vue';
import PostOperateDrawer from './modules/post-operate-drawer.vue';

defineOptions({
  name: 'PostList'
});

useDict('sys_normal_disable');
useDict('sys_post_category');
const appStore = useAppStore();
const themeStore = useThemeStore();
const { download } = useDownload();
const { hasAuth } = useAuth();

const shellRef = ref<InstanceType<typeof WorkspaceShell> | null>(null);
const filterPopoverVisible = ref(false);
const searchInputRef = ref<InputInst | null>(null);
let searchTimer: number | null = null;

const searchParams = ref<Api.System.PostSearchParams>({
  pageNum: 1,
  pageSize: 10,
  postCode: null,
  postName: null,
  status: null,
  belongDeptId: null,
  params: {}
});

const statusSegmentOptions: Array<{ label: string; value: Api.Common.EnableStatus | null; tone: string }> = [
  { label: '全部', value: null, tone: 'all' },
  { label: '正常', value: '0', tone: 'ok' },
  { label: '停用', value: '1', tone: 'muted' }
];

const { columns, data, getData, getDataByPage, loading, pagination, scrollX } = useNaivePaginatedTable({
  api: () => fetchGetPostList(searchParams.value),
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
      key: 'postName',
      title: '岗位名称',
      align: 'left',
      minWidth: 160,
      ellipsis: { tooltip: true },
      render: row => <span class="ts-label-primary font-500">{row.postName}</span>
    },
    {
      key: 'postCode',
      title: '岗位编码',
      align: 'left',
      minWidth: 130,
      render: row => <span class="ts-label-secondary font-mono text-12px">{row.postCode}</span>
    },
    {
      key: 'postCategory',
      title: '岗位分类',
      align: 'center',
      minWidth: 116,
      render: row =>
        row.postCategory ? (
          <DictTag size="small" value={row.postCategory} dictCode="sys_post_category" />
        ) : (
          <span class="ts-label-tertiary text-12px">-</span>
        )
    },
    {
      key: 'postSort',
      title: '显示顺序',
      align: 'center',
      width: 90,
      render: row => <span class="ts-label-secondary tabular-nums">{row.postSort}</span>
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
      key: 'createTime',
      title: '创建时间',
      align: 'center',
      width: 168,
      render: row => <span class="ts-label-secondary tabular-nums text-12px">{row.createTime}</span>
    },
    {
      key: 'operate',
      title: $t('common.operate'),
      align: 'center',
      width: 100,
      fixed: 'right',
      render: row => (
        <div class="flex-center gap-4px">
          {hasAuth('system:post:edit') && (
            <ButtonIcon
              class="hig-action-btn is-primary"
              icon="carbon:edit"
              tooltipContent={$t('common.edit')}
              onClick={() => edit(row.postId!)}
            />
          )}
          {hasAuth('system:post:remove') && (
            <ButtonIcon
              class="hig-action-btn is-danger"
              icon="carbon:trash-can"
              tooltipContent={$t('common.delete')}
              popconfirmContent={$t('common.confirmDelete')}
              onPositiveClick={() => handleDelete(row.postId!)}
            />
          )}
        </div>
      )
    }
  ]
});

const { drawerVisible, operateType, editingData, handleAdd, handleEdit, checkedRowKeys, onBatchDeleted, onDeleted } =
  useTableOperate(data, 'postId', getData);

const expandedKeys = ref<CommonType.IdType[]>([100]);
const selectable = computed(() => !loading.value);
const { loading: treeLoading, startLoading: startTreeLoading, endLoading: endTreeLoading } = useLoading();
const deptPattern = ref<string>('');
const deptData = ref<Api.Common.CommonTreeRecord>([]);
const selectedKeys = ref<string[]>([]);

interface DeptNodeLike {
  id: CommonType.IdType;
  label: string;
  children?: unknown;
}

function findDeptLabel(nodes: ReadonlyArray<DeptNodeLike>, targetId: CommonType.IdType): string {
  for (const node of nodes) {
    if (String(node.id) === String(targetId)) return node.label;
    if (Array.isArray(node.children) && node.children.length > 0) {
      const found = findDeptLabel(node.children as ReadonlyArray<DeptNodeLike>, targetId);
      if (found) return found;
    }
  }
  return '';
}

const selectedDeptLabel = computed(() =>
  searchParams.value.belongDeptId ? findDeptLabel(deptData.value, searchParams.value.belongDeptId) : ''
);

const activePopoverFilterCount = computed(() => (searchParams.value.postCode?.trim() ? 1 : 0));

const hasActiveFilterStrip = computed(() => Boolean(selectedDeptLabel.value) || activePopoverFilterCount.value > 0);

const hasAnyFilter = computed(
  () =>
    hasActiveFilterStrip.value || Boolean(searchParams.value.postName?.trim()) || Boolean(searchParams.value.status)
);

async function getDeptOptions() {
  startTreeLoading();
  const { data: tree, error } = await fetchGetPostDeptSelect();
  if (!error) {
    deptData.value = tree;
  }
  endTreeLoading();
}

getDeptOptions();

function handleClickTree(keys: string[]) {
  searchParams.value.belongDeptId = keys.length ? keys[0] : null;
  checkedRowKeys.value = [];
  shellRef.value?.closeMobileSider();
  getDataByPage();
}

function clearDeptSelection() {
  selectedKeys.value = [];
  searchParams.value.belongDeptId = null;
  checkedRowKeys.value = [];
  getDataByPage();
}

function handleResetTreeData() {
  deptPattern.value = '';
  getDeptOptions();
}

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
  selectedKeys.value = [];
  searchParams.value.belongDeptId = null;
  searchParams.value.postName = null;
  searchParams.value.postCode = null;
  searchParams.value.status = null;
  checkedRowKeys.value = [];
  getDataByPage();
}

async function handleBatchDelete() {
  const { error } = await fetchBatchDeletePost(checkedRowKeys.value);
  if (error) return;
  onBatchDeleted();
}

async function handleDelete(postId: CommonType.IdType) {
  const { error } = await fetchBatchDeletePost([postId]);
  if (error) return;
  onDeleted();
}

function edit(postId: CommonType.IdType) {
  handleEdit(postId);
}

async function handleExport() {
  download('/system/post/export', searchParams.value, `岗位信息_${new Date().getTime()}.xlsx`);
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
  <WorkspaceShell ref="shellRef" has-sider sider-title="组织机构" :sider-width="216" mobile-sider-label="机构">
    <template #leading>
      <div role="group" aria-label="按岗位状态筛选" class="rbac-segmented">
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
        v-model:value="searchParams.postName"
        size="small"
        clearable
        placeholder="搜索岗位名称…"
        aria-label="搜索岗位名称"
        class="rbac-search-input max-w-280px min-w-180px flex-1"
        @update:value="handleKeywordInput"
        @keyup.enter="getDataByPage()"
      >
        <template #prefix>
          <icon-carbon-search class="text-14px text-[var(--rbac-ink-tertiary)]" />
        </template>
        <template v-if="!searchParams.postName" #suffix>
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
            aria-label="按岗位编码筛选"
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
            <div class="mb-6px text-12px text-[var(--rbac-ink-secondary)] font-600">岗位编码</div>
            <NInput
              v-model:value="searchParams.postCode"
              size="small"
              clearable
              placeholder="输入岗位编码"
              @update:value="handleKeywordInput"
              @keyup.enter="getDataByPage()"
            />
          </div>
          <div v-if="activePopoverFilterCount > 0" class="flex justify-end border-t border-[var(--rbac-border)] pt-8px">
            <NButton
              size="tiny"
              quaternary
              @click="
                searchParams.postCode = null;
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
            aria-label="刷新岗位列表"
            :disabled="loading"
            class="rbac-focus-ring rbac-tool-btn is-icon"
            @click="getData()"
          >
            <icon-carbon-renew class="text-14px" :class="{ 'animate-spin': loading }" />
          </button>
        </template>
        刷新岗位列表
      </NTooltip>

      <button
        v-if="hasAuth('system:post:export')"
        type="button"
        class="rbac-focus-ring rbac-tool-btn"
        @click="handleExport"
      >
        <icon-carbon-download class="text-13.5px" />
        <span>{{ $t('common.export') }}</span>
      </button>

      <button
        v-if="hasAuth('system:post:add')"
        type="button"
        class="rbac-focus-ring rbac-primary-btn"
        @click="handleAdd"
      >
        <icon-carbon-add class="text-15px" />
        <span>新增岗位</span>
      </button>
    </template>

    <template #filters>
      <div v-if="hasActiveFilterStrip" class="rbac-filter-strip">
        <span class="text-[var(--rbac-ink-tertiary)]">已筛选：</span>
        <span v-if="selectedDeptLabel" class="rbac-filter-chip">
          <span>机构：{{ selectedDeptLabel }}</span>
          <button
            type="button"
            aria-label="清除机构筛选"
            class="rbac-focus-ring inline-flex h-16px w-16px cursor-pointer items-center justify-center rd-full border-0 bg-transparent p-0 text-[var(--rbac-ink-tertiary)] hover:text-[var(--rbac-ink-primary)]"
            @click="clearDeptSelection"
          >
            <icon-carbon-close class="text-11px" />
          </button>
        </span>
        <span v-if="searchParams.postCode?.trim()" class="rbac-filter-chip">
          <span>编码：{{ searchParams.postCode }}</span>
          <button
            type="button"
            aria-label="清除岗位编码筛选"
            class="rbac-focus-ring inline-flex h-16px w-16px cursor-pointer items-center justify-center rd-full border-0 bg-transparent p-0 text-[var(--rbac-ink-tertiary)] hover:text-[var(--rbac-ink-primary)]"
            @click="
              searchParams.postCode = null;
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
        <span class="font-600 tabular-nums">已勾选 {{ checkedRowKeys.length }} 个岗位</span>
        <div class="flex items-center gap-8px">
          <NPopconfirm v-if="hasAuth('system:post:remove')" @positive-click="handleBatchDelete">
            <template #trigger>
              <NButton size="tiny" type="error" secondary>批量删除</NButton>
            </template>
            确认删除已勾选的 {{ checkedRowKeys.length }} 个岗位？此操作不可撤销。
          </NPopconfirm>
          <NButton size="tiny" quaternary @click="checkedRowKeys = []">取消选择</NButton>
        </div>
      </div>
    </template>

    <template #sider-extra>
      <button
        v-if="searchParams.belongDeptId"
        type="button"
        class="rbac-focus-ring cursor-pointer border-0 bg-transparent px-4px text-11.5px text-[var(--rbac-accent)] font-500 hover:underline"
        @click="clearDeptSelection"
      >
        全部
      </button>
      <NTooltip trigger="hover">
        <template #trigger>
          <button
            type="button"
            aria-label="刷新组织机构树"
            class="rbac-focus-ring inline-flex h-24px w-24px cursor-pointer items-center justify-center rd-6px border-0 bg-transparent text-[var(--rbac-ink-tertiary)] hover:bg-[var(--rbac-surface-hover)] hover:text-[var(--rbac-ink-primary)]"
            @click="handleResetTreeData"
          >
            <icon-carbon-renew class="text-13px" :class="{ 'animate-spin': treeLoading }" />
          </button>
        </template>
        刷新组织机构树
      </NTooltip>
    </template>

    <template #sider>
      <div class="px-10px pt-10px">
        <NInput
          v-model:value="deptPattern"
          size="small"
          clearable
          placeholder="筛选机构名称…"
          class="rbac-search-input"
        >
          <template #prefix>
            <icon-carbon-search class="text-13px text-[var(--rbac-ink-tertiary)]" />
          </template>
        </NInput>
      </div>
      <NSpin :show="treeLoading" class="min-h-0 flex-1 overflow-hidden" content-class="h-full overflow-hidden">
        <NScrollbar class="h-full" content-class="px-8px py-8px">
          <NTree
            v-model:expanded-keys="expandedKeys"
            v-model:selected-keys="selectedKeys"
            block-node
            :data="deptData as []"
            :show-irrelevant-nodes="false"
            :pattern="deptPattern"
            key-field="id"
            label-field="label"
            :selectable="selectable"
            class="rbac-tree-clean"
            @update:selected-keys="handleClickTree"
          >
            <template #empty>
              <NEmpty description="暂无部门信息" class="py-24px" />
            </template>
          </NTree>
        </NScrollbar>
      </NSpin>
    </template>

    <div
      v-if="!loading && data.length === 0"
      class="flex flex-1 flex-col items-center justify-center gap-10px px-20px py-40px text-center"
    >
      <div
        class="h-44px w-44px flex items-center justify-center rd-12px border border-[var(--rbac-border)] bg-[var(--rbac-surface-subtle)] text-[var(--rbac-ink-tertiary)]"
      >
        <icon-carbon-badge class="text-22px" />
      </div>
      <div class="text-14px text-[var(--rbac-ink-primary)] font-600">
        {{ hasAnyFilter ? '当前筛选条件下暂无匹配岗位' : '暂无岗位记录' }}
      </div>
      <div class="mt-4px flex items-center gap-8px">
        <NButton v-if="hasAnyFilter" size="small" secondary @click="handleResetAll">重置筛选</NButton>
        <NButton v-if="hasAuth('system:post:add')" size="small" type="primary" @click="handleAdd">新增岗位</NButton>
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
        :row-key="row => row.postId"
        class="rbac-data-table h-full"
      />
    </div>

    <template #footer>
      <span class="text-12px text-[var(--rbac-ink-tertiary)] tabular-nums">
        共 {{ (pagination.itemCount ?? 0).toLocaleString('zh-CN') }} 个岗位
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
      <PostOperateDrawer
        v-model:visible="drawerVisible"
        :operate-type="operateType"
        :row-data="editingData"
        :dept-data="deptData"
        @submitted="getData"
      />
    </template>
  </WorkspaceShell>
</template>

<style scoped></style>
