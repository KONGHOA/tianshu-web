<script setup lang="tsx">
import { computed, onMounted, reactive, ref } from 'vue';
import { NButton, NTag } from 'naive-ui';
import type { DataTableColumns } from 'naive-ui';
import {
  fetchExportCatalogOfflinePackage,
  fetchGetCatalogSyncLogs,
  fetchGetCatalogSyncSummary,
  fetchImportCatalogOfflinePackage,
  fetchRetryCatalogSync,
  fetchTriggerCatalogConverge
} from '@/service/api/governance';
import { useAuth } from '@/hooks/business/auth';

defineOptions({ name: 'CatalogSyncLinkagePanel' });

const { hasAuth } = useAuth();

const loading = ref(false);
const dispatching = ref(false);
const exporting = ref(false);
const importing = ref(false);
const retryingId = ref<string>('');
const fileInputRef = ref<HTMLInputElement | null>(null);
const lastImportResult = ref<Api.GovernanceCatalog.CatalogSyncImportResult | null>(null);

const summary = ref<Api.GovernanceCatalog.CatalogSyncSummary>({
  totalCount: 0,
  pendingCount: 0,
  retryingCount: 0,
  successCount: 0,
  failedCount: 0,
  localNodeCode: '430000000000',
  superiorNodeCode: '100000000000',
  remoteConfigured: false
});

const query = reactive({
  syncStatus: 'ALL',
  syncDirection: null as string | null,
  keyword: '',
  pageNum: 1,
  pageSize: 15
});

const rows = ref<Api.GovernanceCatalog.CatalogSyncLog[]>([]);
const total = ref(0);

const canSync = computed(() => hasAuth(['governance:catalog:sync', 'governance:catalog:review']));

const directionOptions = [
  { label: '向上汇聚上报', value: 'CONVERGE_UP' },
  { label: '向下分发导出', value: 'DISTRIBUTE_DOWN' },
  { label: '离线包订阅导入', value: 'SUBSCRIBE_PULL' }
];

function syncStatusMeta(status?: string) {
  switch (status) {
    case 'SUCCESS':
      return { label: '同步成功', color: '#059669' };
    case 'RETRYING':
      return { label: '退避重试中', color: '#D97706' };
    case 'FAILED':
      return { label: '同步失败', color: '#DC2626' };
    default:
      return { label: '待发送', color: '#2563EB' };
  }
}

function directionLabel(dir?: string) {
  if (dir === 'CONVERGE_UP') return '向上汇聚';
  if (dir === 'DISTRIBUTE_DOWN') return '离线导出';
  if (dir === 'SUBSCRIBE_PULL') return '订阅导入';
  return dir || '-';
}

async function loadSummary() {
  const { data, error } = await fetchGetCatalogSyncSummary();
  if (!error && data) {
    summary.value = data;
  }
}

async function loadLogs() {
  loading.value = true;
  try {
    const { data, error } = await fetchGetCatalogSyncLogs({
      syncStatus: query.syncStatus === 'ALL' ? undefined : query.syncStatus,
      syncDirection: query.syncDirection || undefined,
      keyword: query.keyword.trim() || undefined,
      pageNum: query.pageNum,
      pageSize: query.pageSize
    });
    if (!error && data) {
      rows.value = data.rows || [];
      total.value = data.total || 0;
    }
  } finally {
    loading.value = false;
  }
}

async function reloadAll() {
  await Promise.all([loadSummary(), loadLogs()]);
}

async function handleBatchConverge() {
  dispatching.value = true;
  try {
    const { data, error } = await fetchTriggerCatalogConverge({});
    if (!error && data) {
      window.$message?.success(
        `已触发汇聚：入队 ${data.enqueuedCount} 条，成功 ${data.dispatchedCount} 条，待重试/失败 ${data.failedCount} 条`
      );
      await reloadAll();
    }
  } finally {
    dispatching.value = false;
  }
}

async function handleRetry(row: Api.GovernanceCatalog.CatalogSyncLog) {
  retryingId.value = String(row.syncId);
  try {
    const { data, error } = await fetchRetryCatalogSync(row.syncId);
    if (!error && data) {
      window.$message?.success(data.syncStatus === 'SUCCESS' ? '重试发送成功' : `重试状态：${data.syncStatus}`);
      await reloadAll();
    }
  } finally {
    retryingId.value = '';
  }
}

async function handleExportPackage() {
  exporting.value = true;
  try {
    const { data, error } = await fetchExportCatalogOfflinePackage({});
    if (!error && data) {
      const url = window.URL.createObjectURL(data);
      const a = document.createElement('a');
      a.href = url;
      a.download = `天枢数据资源目录离线同步包_${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      window.URL.revokeObjectURL(url);
      window.$message?.success('已生成并下载离线同步包');
      await reloadAll();
    }
  } finally {
    exporting.value = false;
  }
}

function triggerImportClick() {
  fileInputRef.value?.click();
}

async function handleFileChange(ev: Event) {
  const input = ev.target as HTMLInputElement;
  const file = input.files?.[0];
  input.value = '';
  if (!file) return;
  importing.value = true;
  try {
    const { data, error } = await fetchImportCatalogOfflinePackage(file);
    if (!error && data) {
      lastImportResult.value = data;
      window.$message?.success(
        `离线同步包导入完成：新增 ${data.importedCount}、更新 ${data.updatedCount}、跳过同版本 ${data.skippedCount}`
      );
      await reloadAll();
    }
  } finally {
    importing.value = false;
  }
}

const columns = computed<DataTableColumns<Api.GovernanceCatalog.CatalogSyncLog>>(() => [
  {
    key: 'resourceBsf',
    title: '目录标识与联动方向',
    minWidth: 250,
    render: row => (
      <div class="flex items-center gap-8px">
        <NTag size="small" bordered={false} type={row.syncDirection === 'CONVERGE_UP' ? 'info' : 'default'}>
          {directionLabel(row.syncDirection)}
        </NTag>
        <div class="min-w-0">
          <div class="truncate text-12px font-600 font-mono text-slate-900 dark:text-slate-100">{row.resourceBsf}</div>
          <div class="truncate text-11px font-mono text-slate-400">
            v{row.versionNo} · {row.actionType}
          </div>
        </div>
      </div>
    )
  },
  {
    key: 'targetNodeCode',
    title: '目标/来源节点',
    width: 145,
    render: row => <span class="text-12px font-mono text-slate-600 dark:text-slate-300">{row.targetNodeCode || '-'}</span>
  },
  {
    key: 'syncStatus',
    title: '同步状态',
    width: 120,
    render: row => {
      const st = syncStatusMeta(row.syncStatus);
      return (
        <span class="inline-flex items-center gap-6px text-12px font-600" style={{ color: st.color }}>
          <span class="h-6px w-6px rounded-full" style={{ backgroundColor: st.color }} />
          {st.label}
        </span>
      );
    }
  },
  {
    key: 'retryCount',
    title: '重试进度与下次时间',
    width: 190,
    render: row => (
      <div class="text-12px tabular-nums">
        <span class="text-slate-700 dark:text-slate-200">
          {row.retryCount ?? 0} / {row.maxRetry ?? 5} 次
        </span>
        {row.nextRetryTime && <div class="text-11px text-amber-600 dark:text-amber-400">下次 {row.nextRetryTime}</div>}
      </div>
    )
  },
  {
    key: 'errorMsg',
    title: '回执与异常说明',
    minWidth: 200,
    ellipsis: { tooltip: true },
    render: row =>
      row.errorMsg ? (
        <span class="text-12px text-rose-600 dark:text-rose-400">{row.errorMsg}</span>
      ) : (
        <span class="text-12px text-slate-400">{row.syncStatus === 'SUCCESS' ? '已完成标准化签收' : '等待调度投递'}</span>
      )
  },
  {
    key: 'createTime',
    title: '创建时间',
    width: 155,
    render: row => <span class="text-12px text-slate-500 tabular-nums dark:text-slate-400">{row.createTime || '-'}</span>
  },
  {
    key: 'actions',
    title: '操作',
    width: 100,
    fixed: 'right',
    render: row =>
      row.syncStatus !== 'SUCCESS' && canSync.value ? (
        <NButton
          size="tiny"
          quaternary
          type="primary"
          loading={retryingId.value === String(row.syncId)}
          onClick={() => handleRetry(row)}
        >
          立即重试
        </NButton>
      ) : (
        <span class="text-12px text-slate-400">-</span>
      )
  }
]);

onMounted(() => {
  reloadAll();
});
</script>

<template>
  <div class="flex flex-col gap-14px">
    <!-- Node & Queue Status Bar -->
    <div class="grid grid-cols-2 gap-12px lg:grid-cols-4">
      <div class="rounded-12px bg-[#f5f6f8] px-14px py-11px dark:bg-white/[0.04]">
        <div class="text-12px text-slate-500 dark:text-slate-400">本级 / 上级节点</div>
        <div class="mt-4px truncate text-13px font-600 font-mono text-slate-900 dark:text-slate-100">
          {{ summary.localNodeCode }} → {{ summary.superiorNodeCode }}
        </div>
        <div class="mt-2px text-11px text-slate-400">
          {{ summary.remoteConfigured ? '已接入在线汇聚接口' : '内网离线归档与同步包模式' }}
        </div>
      </div>

      <div class="rounded-12px bg-[#f5f6f8] px-14px py-11px dark:bg-white/[0.04]">
        <div class="text-12px text-slate-500 dark:text-slate-400">已同步成功</div>
        <div class="mt-4px text-22px font-700 text-emerald-600 tabular-nums dark:text-emerald-400">
          {{ summary.successCount }}
        </div>
        <div class="mt-2px text-11px text-slate-400 tabular-nums">总流水 {{ summary.totalCount }} 条</div>
      </div>

      <div class="rounded-12px bg-[#f5f6f8] px-14px py-11px dark:bg-white/[0.04]">
        <div class="text-12px text-slate-500 dark:text-slate-400">待发 / 指数退避重试</div>
        <div class="mt-4px text-22px font-700 text-amber-600 tabular-nums dark:text-amber-400">
          {{ summary.pendingCount + summary.retryingCount }}
        </div>
        <div class="mt-2px text-11px text-slate-400 tabular-nums">
          待发 {{ summary.pendingCount }} · 退避重试 {{ summary.retryingCount }}
        </div>
      </div>

      <div class="rounded-12px bg-[#f5f6f8] px-14px py-11px dark:bg-white/[0.04]">
        <div class="text-12px text-slate-500 dark:text-slate-400">失败待干预</div>
        <div
          class="mt-4px text-22px font-700 tabular-nums"
          :class="summary.failedCount > 0 ? 'text-rose-600 dark:text-rose-400' : 'text-slate-700 dark:text-slate-200'"
        >
          {{ summary.failedCount }}
        </div>
        <div class="mt-2px text-11px text-slate-400">超过 5 次退避后转人工重试</div>
      </div>
    </div>

    <NAlert v-if="lastImportResult" type="success" closable :bordered="false" @close="lastImportResult = null">
      离线同步包回导完成：共解析 {{ lastImportResult.totalCount }} 条，新增 {{ lastImportResult.importedCount }} 条，
      版本更新 {{ lastImportResult.updatedCount }} 条，幂等跳过 {{ lastImportResult.skippedCount }} 条。
    </NAlert>

    <!-- Filter & Action Toolbar -->
    <div class="flex flex-wrap items-center justify-between gap-10px">
      <div class="flex flex-wrap items-center gap-8px">
        <div class="inline-flex rounded-9px bg-[#f2f3f5] p-3px dark:bg-white/[0.06]">
          <button
            v-for="st in [
              { value: 'ALL', label: '全部' },
              { value: 'PENDING', label: '待发送' },
              { value: 'RETRYING', label: '重试中' },
              { value: 'FAILED', label: '失败' },
              { value: 'SUCCESS', label: '已成功' }
            ]"
            :key="st.value"
            type="button"
            class="cursor-pointer rounded-7px px-10px py-4px text-12px font-500 transition-all"
            :class="
              query.syncStatus === st.value
                ? 'bg-white text-slate-900 shadow-xs dark:bg-[#232734] dark:text-white'
                : 'text-slate-600 dark:text-slate-400'
            "
            @click="
              query.syncStatus = st.value;
              query.pageNum = 1;
              loadLogs();
            "
          >
            {{ st.label }}
          </button>
        </div>

        <NSelect
          v-model:value="query.syncDirection"
          clearable
          size="small"
          class="w-140px"
          placeholder="联动方向"
          :options="directionOptions"
          @update:value="
            query.pageNum = 1;
            loadLogs();
          "
        />

        <NInput
          v-model:value="query.keyword"
          clearable
          size="small"
          class="w-210px"
          placeholder="资源标识符 / 节点码"
          @keyup.enter="
            query.pageNum = 1;
            loadLogs();
          "
          @clear="
            query.pageNum = 1;
            loadLogs();
          "
        />
      </div>

      <div v-if="canSync" class="flex flex-wrap items-center gap-8px">
        <input
          ref="fileInputRef"
          type="file"
          accept=".json,application/json"
          class="hidden"
          @change="handleFileChange"
        />
        <NButton size="small" secondary :loading="importing" @click="triggerImportClick">导入离线同步包</NButton>
        <NButton size="small" secondary :loading="exporting" @click="handleExportPackage">导出离线同步包</NButton>
        <NButton size="small" type="primary" :loading="dispatching" @click="handleBatchConverge">立即汇聚上报</NButton>
      </div>
    </div>

    <NDataTable
      :loading="loading"
      :columns="columns"
      :data="rows"
      :row-key="row => String(row.syncId)"
      :bordered="false"
      :scroll-x="1100"
      size="small"
    />

    <div class="flex items-center justify-between pt-2px">
      <span class="text-12px text-slate-500 tabular-nums dark:text-slate-400">共 {{ total }} 条同步流水</span>
      <NPagination
        v-model:page="query.pageNum"
        v-model:page-size="query.pageSize"
        :item-count="total"
        :page-sizes="[15, 30, 50]"
        show-size-picker
        @update:page="loadLogs"
        @update:page-size="
          query.pageNum = 1;
          loadLogs();
        "
      />
    </div>
  </div>
</template>
