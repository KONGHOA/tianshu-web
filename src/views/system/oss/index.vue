<script setup lang="tsx">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';
import type { DataTableSortState, InputInst } from 'naive-ui';
import { NButton, NDatePicker, NEllipsis, NImage, NPopconfirm, NPopover, NTag, NTooltip } from 'naive-ui';
import { useBoolean, useLoading } from '@sa/hooks';
import { fetchBatchDeleteOss, fetchGetOssList } from '@/service/api/system/oss';
import { fetchGetConfigByKey, fetchUpdateConfigByKey } from '@/service/api/system/config';
import { useAppStore } from '@/store/modules/app';
import { useThemeStore } from '@/store/modules/theme';
import { defaultTransform, useNaivePaginatedTable, useTableOperate } from '@/hooks/common/table';
import { useAuth } from '@/hooks/business/auth';
import { useDownload } from '@/hooks/business/download';
import { useRouterPush } from '@/hooks/common/router';
import { isImage } from '@/utils/common';
import { handleCopy } from '@/utils/copy';
import { $t } from '@/locales';
import ButtonIcon from '@/components/custom/button-icon.vue';
import WorkspaceShell from '@/components/custom/workspace-shell.vue';
import OssUploadModal from './modules/oss-upload-modal.vue';

defineOptions({
  name: 'OssList'
});

const { routerPushByKey } = useRouterPush();
const { hasAuth } = useAuth();
const { oss } = useDownload();
const appStore = useAppStore();
const themeStore = useThemeStore();

const filterPopoverVisible = ref(false);
const searchInputRef = ref<InputInst | null>(null);
const dateRangeCreateTime = ref<[string, string] | null>(null);
let searchTimer: number | null = null;

const fileUploadType = ref<'file' | 'image'>('file');
const { bool: preview, setBool: setPreview } = useBoolean(true);
const { loading: previewLoading, startLoading: startPreviewLoading, endLoading: endPreviewLoading } = useLoading(false);
const { bool: uploadVisible, setTrue: showUploadModal } = useBoolean(false);

const searchParams = ref<Api.System.OssSearchParams>({
  pageNum: 1,
  pageSize: 10,
  fileName: null,
  originalName: null,
  fileSuffix: null,
  service: null,
  isAsc: 'desc',
  orderByColumn: 'createTime',
  params: {}
});

const { columns, data, getData, getDataByPage, loading, pagination, scrollX } = useNaivePaginatedTable({
  api: () => fetchGetOssList(searchParams.value),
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
      key: 'originalName',
      title: '文件原名',
      align: 'left',
      minWidth: 165,
      ellipsis: { tooltip: true },
      render: row => <span class="ts-label-primary font-500">{row.originalName || row.fileName}</span>
    },
    {
      key: 'fileName',
      title: '存储对象名',
      align: 'left',
      minWidth: 150,
      ellipsis: { tooltip: true },
      render: row => <span class="ts-label-secondary font-mono text-12px">{row.fileName}</span>
    },
    {
      key: 'fileSuffix',
      title: '后缀',
      align: 'center',
      width: 84,
      render: row => (
        <NTag size="small" bordered={false} class="font-mono">
          {row.fileSuffix}
        </NTag>
      )
    },
    {
      key: 'url',
      title: '访问地址 / 预览',
      align: 'left',
      minWidth: 170,
      render: row => {
        if (preview.value && isImage(row.fileSuffix)) {
          return <NImage class="h-36px w-36px rd-4px object-contain" src={row.url} />;
        }
        return (
          <NTooltip>
            {{
              default: () => <span>点击复制访问地址</span>,
              trigger: () => (
                <div class="cursor-pointer" onClick={async () => await handleCopy(row.url)}>
                  <NEllipsis line-clamp={1} tooltip={false} class="ts-label-secondary font-mono text-12px">
                    {row.url}
                  </NEllipsis>
                </div>
              )
            }}
          </NTooltip>
        );
      }
    },
    {
      key: 'service',
      title: '存储服务',
      align: 'center',
      width: 100,
      render: row => (
        <NTag type="info" size="small" bordered={false}>
          {row.service}
        </NTag>
      )
    },
    {
      key: 'createByName',
      title: '上传人',
      align: 'center',
      width: 104,
      render: row => <span class="ts-label-secondary">{row.createByName || '-'}</span>
    },
    {
      key: 'createTime',
      title: '创建时间',
      align: 'center',
      width: 164,
      sorter: true,
      defaultSortOrder: 'descend',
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
          {hasAuth('system:oss:download') && (
            <ButtonIcon
              class="hig-action-btn is-primary"
              icon="carbon:download"
              tooltipContent={$t('common.download')}
              onClick={() => downloadFile(row.ossId!)}
            />
          )}
          {hasAuth('system:oss:remove') && (
            <ButtonIcon
              class="hig-action-btn is-danger"
              icon="carbon:trash-can"
              tooltipContent={$t('common.delete')}
              popconfirmContent={$t('common.confirmDelete')}
              onPositiveClick={() => handleDelete(row.ossId!)}
            />
          )}
        </div>
      )
    }
  ]
});

const { checkedRowKeys, onBatchDeleted, onDeleted } = useTableOperate(data, 'ossId', getData);

const activePopoverFilterCount = computed(() => {
  let count = 0;
  if (searchParams.value.fileName?.trim()) count += 1;
  if (searchParams.value.fileSuffix?.trim()) count += 1;
  if (searchParams.value.service?.trim()) count += 1;
  if (dateRangeCreateTime.value?.length === 2) count += 1;
  return count;
});

const hasAnyFilter = computed(
  () => activePopoverFilterCount.value > 0 || Boolean(searchParams.value.originalName?.trim())
);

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
  searchParams.value.fileName = null;
  searchParams.value.fileSuffix = null;
  searchParams.value.service = null;
  dateRangeCreateTime.value = null;
  searchParams.value.params = {};
  getDataByPage();
}

function handleResetAll() {
  if (searchTimer !== null) {
    window.clearTimeout(searchTimer);
    searchTimer = null;
  }
  searchParams.value.originalName = null;
  clearPopoverFilters();
}

async function handleBatchDelete() {
  const { error } = await fetchBatchDeleteOss(checkedRowKeys.value);
  if (error) return;
  onBatchDeleted();
}

async function handleDelete(ossId: CommonType.IdType) {
  const { error } = await fetchBatchDeleteOss([ossId]);
  if (error) return;
  onDeleted();
}

function downloadFile(ossId: CommonType.IdType) {
  oss(ossId);
}

function handleUpdateSorter(sorters: DataTableSortState) {
  if (!sorters.order) {
    searchParams.value.orderByColumn = null;
    searchParams.value.isAsc = null;
  } else {
    searchParams.value.orderByColumn = sorters.columnKey as keyof Api.System.Oss;
    searchParams.value.isAsc = sorters.order === 'ascend' ? 'asc' : 'desc';
  }
  getDataByPage();
}

function handleUpload(type: 'file' | 'image') {
  fileUploadType.value = type;
  showUploadModal();
}

async function getConfigKey() {
  const { data: previewStr, error } = await fetchGetConfigByKey('sys.oss.previewListResource');
  if (error) return;
  setPreview(previewStr === 'true');
}

function handleUpdatePreview(checked: boolean) {
  window.$dialog?.warning({
    title: '列表图片预览设置',
    content: `确认${checked ? '开启' : '关闭'}列表图片缩略图预览？`,
    positiveText: '确认',
    negativeText: '取消',
    onPositiveClick: async () => {
      startPreviewLoading();
      const { error } = await fetchUpdateConfigByKey({
        configKey: 'sys.oss.previewListResource',
        configValue: String(checked)
      });
      if (!error) {
        setPreview(checked);
        window.$message?.success('预览设置已更新');
      }
      endPreviewLoading();
    }
  });
}

function handleToOssConfig() {
  routerPushByKey('system_oss-config');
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
  getConfigKey();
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
      <button
        type="button"
        :disabled="previewLoading"
        class="rbac-focus-ring rbac-tool-btn"
        :class="{ 'is-active': preview }"
        @click="handleUpdatePreview(!preview)"
      >
        <icon-carbon-view v-if="preview" class="text-13.5px" />
        <icon-carbon-view-off v-else class="text-13.5px" />
        <span>{{ preview ? '预览已开启' : '预览已关闭' }}</span>
      </button>
    </template>

    <template #search>
      <NInput
        ref="searchInputRef"
        v-model:value="searchParams.originalName"
        size="small"
        clearable
        placeholder="搜索文件原名…"
        aria-label="搜索文件原名"
        class="rbac-search-input max-w-260px min-w-170px flex-1"
        @update:value="handleKeywordInput"
        @keyup.enter="getDataByPage()"
      >
        <template #prefix>
          <icon-carbon-search class="text-14px text-[var(--rbac-ink-tertiary)]" />
        </template>
        <template v-if="!searchParams.originalName" #suffix>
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
            aria-label="按对象名、后缀、服务商与时间筛选"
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

        <div class="rbac-theme-scope w-320px flex flex-col gap-12px" :class="{ 'is-dark': themeStore.darkMode }">
          <div>
            <div class="mb-6px text-12px text-[var(--rbac-ink-secondary)] font-600">存储对象名</div>
            <NInput
              v-model:value="searchParams.fileName"
              size="small"
              clearable
              placeholder="输入存储对象名"
              @update:value="handleKeywordInput"
              @keyup.enter="getDataByPage()"
            />
          </div>
          <div class="grid grid-cols-2 gap-8px">
            <div>
              <div class="mb-6px text-12px text-[var(--rbac-ink-secondary)] font-600">文件后缀</div>
              <NInput
                v-model:value="searchParams.fileSuffix"
                size="small"
                clearable
                placeholder="如 .png / .pdf"
                @update:value="handleKeywordInput"
                @keyup.enter="getDataByPage()"
              />
            </div>
            <div>
              <div class="mb-6px text-12px text-[var(--rbac-ink-secondary)] font-600">存储服务商</div>
              <NInput
                v-model:value="searchParams.service"
                size="small"
                clearable
                placeholder="如 minio"
                @update:value="handleKeywordInput"
                @keyup.enter="getDataByPage()"
              />
            </div>
          </div>
          <div>
            <div class="mb-6px text-12px text-[var(--rbac-ink-secondary)] font-600">上传时间</div>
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
            aria-label="刷新文件列表"
            :disabled="loading"
            class="rbac-focus-ring rbac-tool-btn is-icon"
            @click="getData()"
          >
            <icon-carbon-renew class="text-14px" :class="{ 'animate-spin': loading }" />
          </button>
        </template>
        刷新文件列表
      </NTooltip>

      <button type="button" class="rbac-focus-ring rbac-tool-btn" @click="handleToOssConfig">
        <icon-carbon-settings class="text-13.5px" />
        <span>存储配置</span>
      </button>

      <button type="button" class="rbac-focus-ring rbac-tool-btn" @click="handleUpload('image')">
        <icon-carbon-image class="text-13.5px" />
        <span>上传图片</span>
      </button>

      <button type="button" class="rbac-focus-ring rbac-primary-btn" @click="handleUpload('file')">
        <icon-carbon-cloud-upload class="text-14px" />
        <span>上传文件</span>
      </button>
    </template>

    <template #filters>
      <div v-if="activePopoverFilterCount > 0" class="rbac-filter-strip">
        <span class="text-[var(--rbac-ink-tertiary)]">已筛选：</span>
        <span v-if="searchParams.fileName?.trim()" class="rbac-filter-chip">
          <span>对象名：{{ searchParams.fileName }}</span>
          <button
            type="button"
            aria-label="清除对象名筛选"
            class="rbac-focus-ring inline-flex h-16px w-16px cursor-pointer items-center justify-center rd-full border-0 bg-transparent p-0 text-[var(--rbac-ink-tertiary)] hover:text-[var(--rbac-ink-primary)]"
            @click="
              searchParams.fileName = null;
              getDataByPage();
            "
          >
            <icon-carbon-close class="text-11px" />
          </button>
        </span>
        <span v-if="searchParams.fileSuffix?.trim()" class="rbac-filter-chip">
          <span>后缀：{{ searchParams.fileSuffix }}</span>
          <button
            type="button"
            aria-label="清除后缀筛选"
            class="rbac-focus-ring inline-flex h-16px w-16px cursor-pointer items-center justify-center rd-full border-0 bg-transparent p-0 text-[var(--rbac-ink-tertiary)] hover:text-[var(--rbac-ink-primary)]"
            @click="
              searchParams.fileSuffix = null;
              getDataByPage();
            "
          >
            <icon-carbon-close class="text-11px" />
          </button>
        </span>
        <span v-if="searchParams.service?.trim()" class="rbac-filter-chip">
          <span>服务商：{{ searchParams.service }}</span>
          <button
            type="button"
            aria-label="清除服务商筛选"
            class="rbac-focus-ring inline-flex h-16px w-16px cursor-pointer items-center justify-center rd-full border-0 bg-transparent p-0 text-[var(--rbac-ink-tertiary)] hover:text-[var(--rbac-ink-primary)]"
            @click="
              searchParams.service = null;
              getDataByPage();
            "
          >
            <icon-carbon-close class="text-11px" />
          </button>
        </span>
        <span v-if="dateRangeCreateTime?.length === 2" class="rbac-filter-chip">
          <span>上传时间：{{ dateRangeCreateTime[0].slice(0, 10) }} ~ {{ dateRangeCreateTime[1].slice(0, 10) }}</span>
          <button
            type="button"
            aria-label="清除上传时间筛选"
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
        <span class="font-600 tabular-nums">已勾选 {{ checkedRowKeys.length }} 个文件对象</span>
        <div class="flex items-center gap-8px">
          <NPopconfirm v-if="hasAuth('system:oss:remove')" @positive-click="handleBatchDelete">
            <template #trigger>
              <NButton size="tiny" type="error" secondary>批量删除</NButton>
            </template>
            确认删除已勾选的 {{ checkedRowKeys.length }} 个对象存储文件？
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
        <icon-carbon-storage-pool class="text-22px" />
      </div>
      <div class="text-14px text-[var(--rbac-ink-primary)] font-600">
        {{ hasAnyFilter ? '当前筛选条件下暂无对象存储文件' : '暂无对象存储文件' }}
      </div>
      <div class="mt-4px flex items-center gap-8px">
        <NButton v-if="hasAnyFilter" size="small" secondary @click="handleResetAll">重置筛选</NButton>
        <NButton size="small" type="primary" @click="handleUpload('file')">上传文件</NButton>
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
        :row-key="row => row.ossId"
        class="rbac-data-table h-full"
        @update:sorter="handleUpdateSorter"
      />
    </div>

    <template #footer>
      <span class="text-12px text-[var(--rbac-ink-tertiary)] tabular-nums">
        共 {{ (pagination.itemCount ?? 0).toLocaleString('zh-CN') }} 个文件对象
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
      <OssUploadModal v-model:visible="uploadVisible" :upload-type="fileUploadType" @close="getDataByPage" />
    </template>
  </WorkspaceShell>
</template>

<style scoped></style>
