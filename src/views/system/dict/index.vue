<script setup lang="tsx">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';
import { useRoute } from 'vue-router';
import type { InputInst, TreeOption } from 'naive-ui';
import { NButton, NPopconfirm, NTooltip } from 'naive-ui';
import { useBoolean, useLoading } from '@sa/hooks';
import {
  fetchBatchDeleteDictData,
  fetchBatchDeleteDictType,
  fetchGetDictDataList,
  fetchGetDictTypeOption,
  fetchRefreshCache
} from '@/service/api/system';
import { useAppStore } from '@/store/modules/app';
import { defaultTransform, useNaivePaginatedTable, useTableOperate } from '@/hooks/common/table';
import { useDict } from '@/hooks/business/dict';
import { useAuth } from '@/hooks/business/auth';
import { useDownload } from '@/hooks/business/download';
import { handleCopy } from '@/utils/copy';
import ButtonIcon from '@/components/custom/button-icon.vue';
import WorkspaceShell from '@/components/custom/workspace-shell.vue';
import { $t } from '@/locales';
import DictTag from '@/components/custom/dict-tag.vue';
import DictDataOperateDrawer from './modules/dict-data-operate-drawer.vue';
import DictTypeOperateDrawer from './modules/dict-type-operate-drawer.vue';

defineOptions({
  name: 'DictList'
});

useDict('sys_user_sex');

const { hasAuth } = useAuth();
const appStore = useAppStore();
const { download } = useDownload();
const route = useRoute();

const shellRef = ref<InstanceType<typeof WorkspaceShell> | null>(null);
const searchInputRef = ref<InputInst | null>(null);
let searchTimer: number | null = null;

const selectedKeys = ref<string[]>([]);
const dictTypeData = ref<Api.System.DictType>();
const dictOperateType = ref<NaiveUI.TableOperateType>('add');
const { bool: dictTypeDrawerVisible, setTrue: openDictTypeDrawer } = useBoolean();

const searchParams = ref<Api.System.DictDataSearchParams>({
  pageNum: 1,
  pageSize: 10,
  dictLabel: null,
  dictType: null,
  params: {}
});

const { columns, data, getData, getDataByPage, loading, pagination, scrollX } = useNaivePaginatedTable({
  api: () => fetchGetDictDataList(searchParams.value),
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
      key: 'dictLabel',
      title: $t('page.system.dict.data.label'),
      align: 'left',
      minWidth: 130,
      ellipsis: { tooltip: true },
      render(row) {
        return <DictTag size="small" dictData={row} />;
      }
    },
    {
      key: 'dictValue',
      title: $t('page.system.dict.data.value'),
      align: 'left',
      minWidth: 110,
      ellipsis: { tooltip: true },
      render: row => <span class="ts-label-primary font-mono text-12px">{row.dictValue}</span>
    },
    {
      key: 'dictSort',
      title: $t('page.system.dict.data.dictSort'),
      align: 'center',
      width: 84,
      render: row => <span class="ts-label-secondary tabular-nums">{row.dictSort}</span>
    },
    {
      key: 'remark',
      title: $t('page.system.dict.data.remark'),
      align: 'left',
      minWidth: 140,
      ellipsis: { tooltip: true },
      render: row => <span class="ts-label-secondary text-12px">{row.remark || '-'}</span>
    },
    {
      key: 'createTime',
      title: $t('page.system.dict.data.createTime'),
      align: 'center',
      width: 164,
      render: row => <span class="ts-label-secondary tabular-nums text-12px">{row.createTime}</span>
    },
    {
      key: 'operate',
      title: $t('common.operate'),
      align: 'center',
      width: 96,
      fixed: 'right',
      render: row => (
        <div class="flex-center gap-4px">
          {hasAuth('system:dict:edit') && (
            <ButtonIcon
              class="hig-action-btn is-primary"
              icon="carbon:edit"
              tooltipContent={$t('common.edit')}
              onClick={() => edit(row.dictCode!)}
            />
          )}
          {hasAuth('system:dict:remove') && (
            <ButtonIcon
              class="hig-action-btn is-danger"
              icon="carbon:trash-can"
              tooltipContent={$t('common.delete')}
              popconfirmContent={$t('common.confirmDelete')}
              onPositiveClick={() => handleDelete(row.dictCode!)}
            />
          )}
        </div>
      )
    }
  ]
});

const { drawerVisible, operateType, editingData, handleAdd, handleEdit, checkedRowKeys, onBatchDeleted, onDeleted } =
  useTableOperate(data, 'dictCode', getData);

const { loading: treeLoading, startLoading: startTreeLoading, endLoading: endTreeLoading } = useLoading();
const dictPattern = ref<string>('');
const dictData = ref<Api.System.DictType[]>([]);

const activeDictTypeObj = computed(() => dictData.value.find(item => item.dictType === searchParams.value.dictType));

const hasAnyFilter = computed(() => Boolean(searchParams.value.dictLabel?.trim()) || Boolean(searchParams.value.dictType));

function dictFilter(pattern: string, node: TreeOption) {
  const dictName = String(node.dictName || '').toLowerCase();
  const dictType = String(node.dictType || '').toLowerCase();
  const q = pattern.toLowerCase();
  return dictName.includes(q) || dictType.includes(q);
}

async function getTreeData() {
  startTreeLoading();
  const { data: tree, error } = await fetchGetDictTypeOption();
  if (!error) {
    dictData.value = tree;
    handleClickTree(route.query.dictType ? [route.query.dictType as string] : []);
  }
  endTreeLoading();
}

getTreeData();

function handleClickTree(keys: string[]) {
  const dictType = keys.length ? keys[0] : null;
  selectedKeys.value = keys;
  searchParams.value.dictType = dictType;
  window.history.pushState(null, '', `${route.path}${dictType ? `?dictType=${dictType}` : ''}`);
  checkedRowKeys.value = [];
  shellRef.value?.closeMobileSider();
  getDataByPage();
}

function clearDictTypeSelection() {
  handleClickTree([]);
}

function handleResetTreeData() {
  dictPattern.value = '';
  getTreeData();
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
  searchParams.value.dictLabel = null;
  handleClickTree([]);
}

function renderLabel({ option }: { option: TreeOption }) {
  return (
    <NTooltip placement="right">
      {{
        trigger: () => (
          <div class="min-w-0 flex flex-col py-2px leading-tight">
            <span class="truncate text-12.5px text-[var(--rbac-ink-primary)] font-500">{option.dictName}</span>
            <span class="truncate text-11px text-[var(--rbac-ink-tertiary)] font-mono">{option.dictType}</span>
          </div>
        ),
        default: () => (
          <div class="flex flex-col gap-2px text-12px">
            <span class="font-500">
              {option.dictName} ({option.dictType})
            </span>
            {option.remark ? <span>{option.remark}</span> : null}
            <span>{option.createTime}</span>
          </div>
        )
      }}
    </NTooltip>
  );
}

function renderSuffix({ option }: { option: TreeOption }) {
  return (
    <div class="flex items-center gap-2px">
      {hasAuth('system:dict:edit') && (
        <ButtonIcon
          class="hig-action-btn is-primary !h-22px !w-22px"
          icon="carbon:edit"
          tooltipContent={$t('common.edit')}
          onClick={(event: Event) => {
            event.stopPropagation();
            handleEditType(option as Api.System.DictType);
          }}
        />
      )}
      {hasAuth('system:dict:remove') && (
        <ButtonIcon
          class="hig-action-btn is-danger !h-22px !w-22px"
          icon="carbon:trash-can"
          tooltipContent={$t('common.delete')}
          popconfirmContent={`${$t('page.system.dict.confirmDeleteDictType')} ${option.dictType} ？`}
          onClick={(event: Event) => event.stopPropagation()}
          onPositiveClick={() => handleDeleteType(option as Api.System.DictType)}
        />
      )}
    </div>
  );
}

function handleAddType() {
  dictTypeData.value = undefined;
  dictOperateType.value = 'add';
  openDictTypeDrawer();
}

function handleEditType(dictType: Api.System.DictType) {
  dictTypeData.value = dictType;
  dictOperateType.value = 'edit';
  openDictTypeDrawer();
}

async function handleDeleteType(dictType: Api.System.DictType) {
  const { error } = await fetchBatchDeleteDictType([dictType.dictId]);
  if (error) return;
  window.$message?.success($t('common.deleteSuccess'));
  getTreeData();
}

async function handleExportType() {
  download(
    '/system/dict/type/export',
    searchParams.value,
    `${$t('page.system.dict.dictType')}_${new Date().getTime()}.xlsx`
  );
}

async function handleSubmitType(dictType: string) {
  await getTreeData();
  if (!dictType) return;
  handleClickTree([dictType]);
}

async function handleBatchDelete() {
  const { error } = await fetchBatchDeleteDictData(checkedRowKeys.value);
  if (error) return;
  onBatchDeleted();
}

async function handleDelete(dictCode: CommonType.IdType) {
  const { error } = await fetchBatchDeleteDictData([dictCode]);
  if (error) return;
  onDeleted();
}

function edit(dictCode: CommonType.IdType) {
  handleEdit(dictCode);
}

async function handleExport() {
  download('/system/dict/data/export', searchParams.value, `字典数据_${new Date().getTime()}.xlsx`);
}

async function handleRefreshCache() {
  const { error } = await fetchRefreshCache();
  if (error) return;
  window.$message?.success($t('page.system.dict.refreshCacheSuccess'));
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

const selectable = computed(() => !loading.value);

onMounted(() => {
  window.addEventListener('keydown', handleGlobalKeydown);
});

onBeforeUnmount(() => {
  window.removeEventListener('keydown', handleGlobalKeydown);
  if (searchTimer !== null) window.clearTimeout(searchTimer);
});
</script>

<template>
  <WorkspaceShell ref="shellRef" has-sider sider-title="字典类型" :sider-width="256" mobile-sider-label="字典类型">
    <template #leading>
      <div class="flex min-w-0 items-center gap-6px">
        <span class="truncate text-13.5px text-[var(--rbac-ink-primary)] font-600">
          {{ activeDictTypeObj ? activeDictTypeObj.dictName : '全部字典项' }}
        </span>
        <button
          v-if="activeDictTypeObj"
          type="button"
          title="点击复制字典编码"
          class="rbac-focus-ring cursor-pointer rd-6px border border-[var(--rbac-border)] bg-[var(--rbac-surface-subtle)] px-7px py-1px text-11.5px text-[var(--rbac-ink-secondary)] font-mono hover:border-[var(--rbac-accent)] hover:text-[var(--rbac-accent)]"
          @click="handleCopy(activeDictTypeObj.dictType)"
        >
          {{ activeDictTypeObj.dictType }}
        </button>
      </div>
    </template>

    <template #search>
      <NInput
        ref="searchInputRef"
        v-model:value="searchParams.dictLabel"
        size="small"
        clearable
        placeholder="搜索字典标签…"
        aria-label="搜索字典标签"
        class="rbac-search-input max-w-260px min-w-170px flex-1"
        @update:value="handleKeywordInput"
        @keyup.enter="getDataByPage()"
      >
        <template #prefix>
          <icon-carbon-search class="text-14px text-[var(--rbac-ink-tertiary)]" />
        </template>
        <template v-if="!searchParams.dictLabel" #suffix>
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
            aria-label="刷新字典列表"
            :disabled="loading"
            class="rbac-focus-ring rbac-tool-btn is-icon"
            @click="getData()"
          >
            <icon-carbon-renew class="text-14px" :class="{ 'animate-spin': loading }" />
          </button>
        </template>
        刷新列表
      </NTooltip>

      <button type="button" class="rbac-focus-ring rbac-tool-btn" @click="handleRefreshCache">
        <icon-carbon-reset class="text-13.5px" />
        <span>{{ $t('page.system.dict.refreshCache') }}</span>
      </button>

      <button
        v-if="hasAuth('system:dict:export')"
        type="button"
        class="rbac-focus-ring rbac-tool-btn"
        @click="handleExport"
      >
        <icon-carbon-download class="text-13.5px" />
        <span>{{ $t('common.export') }}</span>
      </button>

      <NTooltip v-if="hasAuth('system:dict:add')" :disabled="Boolean(searchParams.dictType)" trigger="hover">
        <template #trigger>
          <button
            type="button"
            :disabled="!searchParams.dictType"
            class="rbac-focus-ring rbac-primary-btn"
            @click="handleAdd"
          >
            <icon-carbon-add class="text-15px" />
            <span>新增字典项</span>
          </button>
        </template>
        请先从左侧选择一个字典类型
      </NTooltip>
    </template>

    <template #batch>
      <div v-if="checkedRowKeys.length > 0" class="rbac-batch-strip">
        <span class="font-600 tabular-nums">已勾选 {{ checkedRowKeys.length }} 条字典数据</span>
        <div class="flex items-center gap-8px">
          <NPopconfirm v-if="hasAuth('system:dict:remove')" @positive-click="handleBatchDelete">
            <template #trigger>
              <NButton size="tiny" type="error" secondary>批量删除</NButton>
            </template>
            确认删除已勾选的 {{ checkedRowKeys.length }} 条字典数据？此操作不可撤销。
          </NPopconfirm>
          <NButton size="tiny" quaternary @click="checkedRowKeys = []">取消选择</NButton>
        </div>
      </div>
    </template>

    <template #sider-extra>
      <button
        v-if="searchParams.dictType"
        type="button"
        class="rbac-focus-ring cursor-pointer border-0 bg-transparent px-4px text-11.5px text-[var(--rbac-accent)] font-500 hover:underline"
        @click="clearDictTypeSelection"
      >
        全部
      </button>
      <NTooltip v-if="hasAuth('system:dict:add')" trigger="hover">
        <template #trigger>
          <button
            type="button"
            aria-label="新增字典类型"
            class="rbac-focus-ring inline-flex h-24px w-24px cursor-pointer items-center justify-center rd-6px border-0 bg-transparent text-[var(--rbac-ink-secondary)] hover:bg-[var(--rbac-surface-hover)] hover:text-[var(--rbac-accent)]"
            @click="handleAddType"
          >
            <icon-carbon-add class="text-14px" />
          </button>
        </template>
        {{ $t('page.system.dict.addDictType') }}
      </NTooltip>
      <NTooltip v-if="hasAuth('system:dict:export')" trigger="hover">
        <template #trigger>
          <button
            type="button"
            aria-label="导出字典类型"
            class="rbac-focus-ring inline-flex h-24px w-24px cursor-pointer items-center justify-center rd-6px border-0 bg-transparent text-[var(--rbac-ink-tertiary)] hover:bg-[var(--rbac-surface-hover)] hover:text-[var(--rbac-ink-primary)]"
            @click="handleExportType"
          >
            <icon-carbon-download class="text-13px" />
          </button>
        </template>
        {{ $t('page.system.dict.exportDictType') }}
      </NTooltip>
      <NTooltip trigger="hover">
        <template #trigger>
          <button
            type="button"
            aria-label="刷新字典类型"
            class="rbac-focus-ring inline-flex h-24px w-24px cursor-pointer items-center justify-center rd-6px border-0 bg-transparent text-[var(--rbac-ink-tertiary)] hover:bg-[var(--rbac-surface-hover)] hover:text-[var(--rbac-ink-primary)]"
            @click="handleResetTreeData"
          >
            <icon-carbon-renew class="text-13px" :class="{ 'animate-spin': treeLoading }" />
          </button>
        </template>
        {{ $t('page.system.dict.refreshDictType') }}
      </NTooltip>
    </template>

    <template #sider>
      <div class="px-10px pt-10px">
        <NInput
          v-model:value="dictPattern"
          size="small"
          clearable
          placeholder="搜索字典名称或编码…"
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
            v-model:selected-keys="selectedKeys"
            block-node
            :data="dictData as []"
            :show-irrelevant-nodes="false"
            :pattern="dictPattern"
            :filter="dictFilter"
            key-field="dictType"
            label-field="dictName"
            :selectable="selectable"
            :render-label="renderLabel"
            :render-suffix="renderSuffix"
            class="rbac-tree-clean dict-type-tree"
            @update:selected-keys="handleClickTree"
          >
            <template #empty>
              <NEmpty :description="$t('page.system.dict.dictTypeIsEmpty')" class="py-24px" />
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
        <icon-carbon-catalog class="text-22px" />
      </div>
      <div class="text-14px text-[var(--rbac-ink-primary)] font-600">
        {{ hasAnyFilter ? '当前筛选条件下暂无字典数据' : '暂无字典数据' }}
      </div>
      <div class="mt-4px flex items-center gap-8px">
        <NButton v-if="hasAnyFilter" size="small" secondary @click="handleResetAll">重置筛选</NButton>
        <NButton
          v-if="hasAuth('system:dict:add') && searchParams.dictType"
          size="small"
          type="primary"
          @click="handleAdd"
        >
          新增字典项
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
        :row-key="row => row.dictCode"
        class="rbac-data-table h-full"
      />
    </div>

    <template #footer>
      <span class="text-12px text-[var(--rbac-ink-tertiary)] tabular-nums">
        共 {{ (pagination.itemCount ?? 0).toLocaleString('zh-CN') }} 条字典数据
      </span>
      <NPagination
        size="small"
        :page="pagination.page"
        :page-size="pagination.pageSize"
        :item-count="pagination.itemCount"
        show-size-picker
        :page-sizes="[10, 15, 20, 30, 50]"
        @update:page="pagination.onUpdatePage"
        @update:page-size="pagination.onUpdatePageSize"
      />
    </template>

    <template #modals>
      <DictDataOperateDrawer
        v-model:visible="drawerVisible"
        :operate-type="operateType"
        :row-data="editingData"
        :dict-type="searchParams.dictType || ''"
        @submitted="getData"
      />
      <DictTypeOperateDrawer
        v-model:visible="dictTypeDrawerVisible"
        :operate-type="dictOperateType"
        :row-data="dictTypeData"
        @submitted="handleSubmitType"
      />
    </template>
  </WorkspaceShell>
</template>

<style scoped>
.dict-type-tree :deep(.n-tree-node) {
  min-height: 40px;
}
</style>
