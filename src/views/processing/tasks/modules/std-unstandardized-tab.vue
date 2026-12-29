<script setup lang="tsx">
import { computed, reactive, ref, watch } from 'vue';
import { NButton, NDataTable, NModal, NNumberAnimation, NPagination, NSelect, NSwitch, NTooltip } from 'naive-ui';
import type { DataTableColumns } from 'naive-ui';
import { useThemeStore } from '@/store/modules/theme';
import { fetchBatchCreateStdTasks, fetchGetUnstandardizedTables } from '@/service/api/processing';
import DatasourceTypeIcon from '@/views/metadata/components/datasource-type-icon.vue';
import { createProcTableThemeOverrides } from '../../utils/proc-copy';

defineOptions({ name: 'StdUnstandardizedTab' });

const props = defineProps<{
  viewScope: string;
  groupId: CommonType.IdType | null;
  keyword: string;
  canBatchCreate: boolean;
  canAdd: boolean;
}>();

const emit = defineEmits<{
  (e: 'created', createdCount: number): void;
  (e: 'openWizardWithTable', item: Api.Processing.UnstandardizedTableItem): void;
  (e: 'openSyncJob', jobId: CommonType.IdType): void;
}>();

const themeStore = useThemeStore();
const tableThemeOverrides = computed(() => createProcTableThemeOverrides(themeStore.darkMode));

const loading = ref(false);
const rows = ref<Api.Processing.UnstandardizedTableItem[]>([]);
const total = ref(0);
const pageNum = ref(1);
const pageSize = ref(20);
const runShapeFilter = ref<string>('ALL');
const checkedRowKeys = ref<CommonType.IdType[]>([]);

const batchModalShow = ref(false);
const batchSubmitting = ref(false);
const batchForm = reactive({
  targetTablePrefix: 'dwd_std_',
  microBatchIntervalMin: 15,
  requireReconcilePass: true,
  skipIfZeroRows: true,
  autoAlign: true
});

const shapeOptions = [
  { label: '全部形态', value: 'ALL' },
  { label: '全量批同步', value: 'FULL' },
  { label: '增量批同步', value: 'INCREMENT' },
  { label: '实时同步', value: 'REALTIME' },
  { label: '一次性', value: 'ONCE' }
];

const intervalOptions = [
  { label: '每 5 分钟', value: 5 },
  { label: '每 15 分钟（推荐）', value: 15 },
  { label: '每 30 分钟', value: 30 },
  { label: '每 60 分钟', value: 60 }
];

const checkedItems = computed(() => {
  const idSet = new Set(checkedRowKeys.value.map(String));
  return rows.value.filter(r => idSet.has(String(r.jobId)));
});

const checkedCdcCount = computed(() => checkedItems.value.filter(r => r.isRealtime).length);
const checkedBatchCount = computed(() => checkedItems.value.length - checkedCdcCount.value);

async function loadList() {
  loading.value = true;
  try {
    const res = await fetchGetUnstandardizedTables({
      viewScope: props.viewScope,
      groupId: props.groupId ?? undefined,
      keyword: props.keyword.trim() || undefined,
      runShape: runShapeFilter.value === 'ALL' ? undefined : runShapeFilter.value,
      pageNum: pageNum.value,
      pageSize: pageSize.value
    });
    if (!res.error && res.data) {
      rows.value = res.data.rows || [];
      total.value = Number(res.data.total || 0);
    }
  } finally {
    loading.value = false;
  }
}

watch(
  () => [props.viewScope, props.groupId, props.keyword],
  () => {
    pageNum.value = 1;
    checkedRowKeys.value = [];
    loadList();
  },
  { immediate: true }
);

function handleShapeChange(val: string) {
  runShapeFilter.value = val;
  pageNum.value = 1;
  checkedRowKeys.value = [];
  loadList();
}

function openBatchModal(singleJobId?: CommonType.IdType) {
  if (singleJobId !== undefined) {
    checkedRowKeys.value = [singleJobId];
  }
  if (!checkedRowKeys.value.length) return;
  batchModalShow.value = true;
}

async function submitBatchCreate() {
  if (!checkedRowKeys.value.length) return;
  batchSubmitting.value = true;
  try {
    const res = await fetchBatchCreateStdTasks({
      intJobIds: checkedRowKeys.value,
      targetTablePrefix: batchForm.targetTablePrefix.trim() || 'dwd_std_',
      microBatchIntervalMin: batchForm.microBatchIntervalMin,
      requireReconcilePass: batchForm.requireReconcilePass,
      skipIfZeroRows: batchForm.skipIfZeroRows,
      autoAlign: batchForm.autoAlign
    });
    if (!res.error && res.data) {
      const { createdCount, skippedCount, failedCount } = res.data;
      const summary = `已生成 ${createdCount} 个单表标准化任务${skippedCount ? `，跳过已建标 ${skippedCount} 个` : ''}${failedCount ? `，失败 ${failedCount} 个` : ''}`;
      if (failedCount > 0 && createdCount === 0) {
        window.$message?.warning(summary);
      } else {
        window.$message?.success(summary);
      }
      batchModalShow.value = false;
      checkedRowKeys.value = [];
      await loadList();
      emit('created', createdCount);
    }
  } finally {
    batchSubmitting.value = false;
  }
}

const columns = computed<DataTableColumns<Api.Processing.UnstandardizedTableItem>>(() => [
  {
    type: 'selection',
    width: 42
  },
  {
    title: '贴源目标表',
    key: 'targetTable',
    minWidth: 220,
    render: row => (
      <div class="flex flex-col gap-0.5 py-0.5">
        <div class="flex items-center gap-1.5">
          <DatasourceTypeIcon type={row.targetDsType || 'DORIS'} size={15} />
          <span class="truncate font-mono text-[12.5px] font-semibold proc-ink-1" title={row.targetTableName}>
            {row.targetTableName || '待建表'}
          </span>
          {!row.metaReady && (
            <span class="proc-pill proc-pill-warn !px-1.5 !py-0 !text-[10.5px]">未探查元数据</span>
          )}
        </div>
        <div class="flex items-center gap-1.5 text-[11px] proc-ink-3">
          <span class="truncate">{row.targetDsName || '目标库'}</span>
          {row.groupBreadcrumb && (
            <>
              <span>·</span>
              <span class="truncate" title={row.groupBreadcrumb}>
                {row.groupBreadcrumb}
              </span>
            </>
          )}
        </div>
      </div>
    )
  },
  {
    title: '上游同步任务',
    key: 'syncJob',
    minWidth: 210,
    render: row => (
      <div class="flex flex-col gap-0.5">
        <div class="flex items-center gap-1.5">
          <span
            class={`proc-pill !px-1.5 !py-0 !text-[10.5px] ${
              row.isRealtime ? 'proc-pill-ok' : 'proc-pill-accent'
            }`}
          >
            {row.isRealtime ? '实时' : '批同步'}
          </span>
          <button
            type="button"
            class="cursor-pointer truncate border-0 bg-transparent p-0 text-left text-xs font-medium proc-ink-1 hover:text-[var(--proc-accent)]"
            title={row.jobName}
            onClick={() => emit('openSyncJob', row.jobId)}
          >
            {row.jobName}
          </button>
        </div>
        <span class="font-mono text-[11px] proc-ink-3">{row.jobCode}</span>
      </div>
    )
  },
  {
    title: '最近同步与今日入库',
    key: 'syncStatus',
    width: 150,
    render: row => (
      <div class="flex flex-col gap-0.5 text-xs proc-tabular">
        <span
          class={
            row.lastRunStatus === 'SUCCESS' || row.lastRunStatus === 'RUNNING'
              ? 'text-emerald-700 dark:text-emerald-400'
              : row.lastRunStatus === 'FAILED'
                ? 'text-rose-700 dark:text-rose-400'
                : 'proc-ink-3'
          }
        >
          {row.lastRunStatus === 'SUCCESS'
            ? '同步成功'
            : row.lastRunStatus === 'RUNNING'
              ? '实时运行中'
              : row.lastRunStatus === 'FAILED'
                ? '最近失败'
                : '尚未运行'}
        </span>
        <span class="font-mono text-[11px] proc-ink-3">今日 {(row.todayRows ?? 0).toLocaleString()} 行</span>
      </div>
    )
  },
  {
    title: '推荐自动联动策略',
    key: 'recommendPolicy',
    width: 175,
    render: row => (
      <div class="flex flex-col gap-0.5">
        <span class="text-xs font-medium proc-ink-1">
          {row.isRealtime ? '实时水位微批（15分）' : '同步完成后自动触发'}
        </span>
        <span class="font-mono text-[11px] proc-ink-3" title={row.recommendedTargetTableName}>
          标表 {row.recommendedTargetTableName}
        </span>
      </div>
    )
  },
  {
    title: '责任人',
    key: 'ownerName',
    width: 92,
    render: row => <span class="text-xs proc-ink-2">{row.ownerName || '未指定'}</span>
  },
  {
    title: '操作',
    key: 'actions',
    width: 158,
    align: 'right',
    render: row => (
      <div class="flex items-center justify-end gap-1.5 whitespace-nowrap">
        {props.canBatchCreate && (
          <NButton size="tiny" type="primary" secondary onClick={() => openBatchModal(row.jobId)}>
            一键建标
          </NButton>
        )}
        {props.canAdd && (
          <NButton size="tiny" quaternary onClick={() => emit('openWizardWithTable', row)}>
            进向导
          </NButton>
        )}
      </div>
    )
  }
]);

defineExpose({ reload: loadList });
</script>

<template>
  <div class="flex min-h-0 flex-1 flex-col overflow-hidden">
    <!-- 顶部形态快筛与批量生成操作条（与同步任务统一的凹槽分段器） -->
    <div
      class="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-[var(--proc-border)] px-3.5 py-2"
    >
      <div class="proc-seg-track">
        <button
          v-for="opt in shapeOptions"
          :key="opt.value"
          type="button"
          class="proc-seg-item"
          :class="{ 'is-selected': runShapeFilter === opt.value }"
          @click="handleShapeChange(opt.value)"
        >
          {{ opt.label }}
        </button>
      </div>

      <div class="flex items-center gap-2">
        <div
          v-if="checkedRowKeys.length > 0 && canBatchCreate"
          class="flex items-center gap-2 rounded-full border border-[var(--proc-accent-border)] bg-[var(--proc-accent-soft)] px-3 py-1 text-xs"
        >
          <span class="font-medium text-[var(--proc-accent)] proc-tabular">
            已勾选 {{ checkedRowKeys.length }} 张贴源表
          </span>
          <NButton size="tiny" type="primary" @click="openBatchModal()">批量生成标准化任务</NButton>
          <button
            type="button"
            class="cursor-pointer border-0 bg-transparent p-0 text-xs proc-ink-2 hover:proc-ink-1"
            @click="checkedRowKeys = []"
          >
            清空
          </button>
        </div>

        <NTooltip trigger="hover">
          <template #trigger>
            <button type="button" class="proc-icon-square-btn" aria-label="刷新待标准化贴源表" @click="loadList">
              <icon-carbon-renew class="text-14px" :class="{ 'animate-spin': loading }" />
            </button>
          </template>
          刷新待标准化贴源表清单
        </NTooltip>
      </div>
    </div>

    <!-- 列表主体 -->
    <div class="min-h-0 flex-1 overflow-hidden">
      <div
        v-if="!loading && rows.length === 0"
        class="flex h-full flex-col items-center justify-center gap-2 px-6 py-12 text-center"
      >
        <icon-carbon-checkmark-outline class="text-32px text-emerald-600 dark:text-emerald-400" />
        <div class="text-sm font-medium proc-ink-1">当前目录下所有同步贴源表均已纳管标准化</div>
        <div class="text-xs proc-ink-3">新建数据同步任务后，未建标的表会自动出现在此清单中等待一键纳管</div>
      </div>

      <NDataTable
        v-else
        v-model:checked-row-keys="checkedRowKeys"
        :loading="loading"
        :columns="columns"
        :data="rows"
        :row-key="row => row.jobId"
        :bordered="false"
        :flex-height="true"
        :scroll-x="960"
        :theme-overrides="tableThemeOverrides"
        size="small"
        class="h-full"
      />
    </div>

    <footer
      class="flex shrink-0 flex-wrap items-center justify-between gap-8px border-t border-[var(--proc-border)] bg-[#FAFBFD] px-16px py-8px rd-br-12px dark:bg-white/[0.02]"
    >
      <span class="text-xs proc-ink-3 proc-tabular">
        共
        <NNumberAnimation :from="0" :to="total" :duration="260" />
        张贴源表待标准化
      </span>
      <NPagination
        v-model:page="pageNum"
        v-model:page-size="pageSize"
        size="small"
        :item-count="total"
        show-size-picker
        :page-sizes="[20, 50, 100]"
        @update:page="loadList"
        @update:page-size="
          () => {
            pageNum = 1;
            loadList();
          }
        "
      />
    </footer>

    <!-- 批量建标确认弹窗 -->
    <NModal v-model:show="batchModalShow" preset="card" title="批量生成单表标准化任务" style="width: 520px">
      <div class="flex flex-col gap-3.5 text-xs">
        <div class="proc-recessed flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5">
          <span class="proc-ink-2">
            即将为
            <strong class="proc-ink-1">{{ checkedRowKeys.length }}</strong>
            张贴源表生成单表标准化草稿
          </span>
          <div class="flex items-center gap-2 font-mono text-[11px] proc-tabular">
            <span v-if="checkedBatchCount > 0" class="proc-pill proc-pill-accent">
              批同步联动 {{ checkedBatchCount }}
            </span>
            <span v-if="checkedCdcCount > 0" class="proc-pill proc-pill-ok">实时水位微批 {{ checkedCdcCount }}</span>
          </div>
        </div>

        <div class="grid grid-cols-[128px_1fr] items-center gap-y-3">
          <span class="proc-ink-2">目标标准表前缀</span>
          <NInput v-model:value="batchForm.targetTablePrefix" size="small" placeholder="默认 dwd_std_" />

          <span class="proc-ink-2">实时上游微批周期</span>
          <NSelect v-model:value="batchForm.microBatchIntervalMin" size="small" :options="intervalOptions" />

          <span class="proc-ink-2">自动智能对标</span>
          <div class="flex items-center gap-2">
            <NSwitch v-model:value="batchForm.autoAlign" size="small" />
            <span class="proc-ink-3">建标同时自动运行数据元与限定词对标</span>
          </div>

          <span class="proc-ink-2">上游对账差异阻断</span>
          <div class="flex items-center gap-2">
            <NSwitch v-model:value="batchForm.requireReconcilePass" size="small" />
            <span class="proc-ink-3">上游同步对账存在差异时暂停标准化</span>
          </div>

          <span class="proc-ink-2">0 行增量自动跳过</span>
          <div class="flex items-center gap-2">
            <NSwitch v-model:value="batchForm.skipIfZeroRows" size="small" />
            <span class="proc-ink-3">上游无新增数据时免计算自动跳过</span>
          </div>
        </div>
      </div>

      <template #footer>
        <div class="flex justify-end gap-2">
          <NButton size="small" @click="batchModalShow = false">取消</NButton>
          <NButton size="small" type="primary" :loading="batchSubmitting" @click="submitBatchCreate">
            确认生成（{{ checkedRowKeys.length }} 个）
          </NButton>
        </div>
      </template>
    </NModal>
  </div>
</template>
