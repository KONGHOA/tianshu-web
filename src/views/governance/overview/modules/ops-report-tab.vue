<script setup lang="ts">
import { computed, h, onMounted, ref } from 'vue';
import { NButton, NDropdown, NPopconfirm, NSpace, NTag, useMessage } from 'naive-ui';
import type { DataTableColumns } from 'naive-ui';
import { useAuth } from '@/hooks/business/auth';
import {
  downloadOpsReportFile,
  fetchDeleteOpsReport,
  fetchGenerateOpsReport,
  fetchGetOpsReportDetail,
  fetchGetOpsReportPage
} from '@/service/api/governance';

defineOptions({
  name: 'OpsReportTab'
});

const message = useMessage();
const { hasAuth } = useAuth();
const canReportWrite = computed(() => hasAuth('governance:overview:report'));
const canReportRemove = computed(() => hasAuth('governance:overview:remove'));

const SUMMARY_LABEL_MAP: Record<string, string> = {
  totalDatasources: '数据源总数',
  datasourceCount: '数据源数',
  totalTables: '活跃表数',
  totalCataloged: '已编目表数',
  totalRows: '总记录行',
  totalStorageMb: '总容量(MB)',
  catalogRate: '编目率(%)',
  liveTableRate: '活表率(%)',
  totalBills: '对账单总数',
  passedBills: '平账单数',
  failedBills: '异常单数',
  passRate: '平账率(%)',
  totalDiffRows: '累计差异行',
  profiledColumns: '已探查列数',
  lowFillColumnsBelow80: '低填充预警列(<80%)',
  avgNonNullRate: '平均有值率(%)',
  avgComplianceRate: '平均达标率(%)',
  totalColumns: '总字段数',
  mappedColumns: '已贯标列数',
  confirmedMappedColumns: '已确认贯标列',
  overallMappingRate: '综合贯标率(%)',
  compliantColumns: '达标字段数',
  dirtyRecords: '异常码值数',
  openDirtyQuarantine: '待处置异常码值'
};

function formatSummaryKey(k: string | number): string {
  return SUMMARY_LABEL_MAP[String(k)] || String(k);
}

const reportCatalog = [
  {
    type: 'RESOURCE_CAPACITY',
    title: '数据资源与容量报表',
    code: '运维报表 1',
    desc: '数据源活跃表数、编目率、总行数、容量(MB)与数据活表率',
    icon: 'ph:hard-drives-duotone'
  },
  {
    type: 'RECONCILE_INTEGRITY',
    title: '数据对账完整性报表',
    code: '运维报表 2',
    desc: '数据提供方与接收方记录核对、平账率与差异明细',
    icon: 'ph:scales-duotone'
  },
  {
    type: 'NON_NULL_RATE',
    title: '数据有值率分析报表',
    code: '运维报表 3',
    desc: '字段级探查扫描行数、空值数、有值率(%)与低填充预警列',
    icon: 'ph:percent-duotone'
  },
  {
    type: 'STANDARDIZATION_ANALYSIS',
    title: '数据标准化分析报表',
    code: '运维报表 4',
    desc: '物理表贯标率、达标字段、待处置脏码隔离与注释覆盖率',
    icon: 'ph:certificate-duotone'
  }
];

const reportLabelMap: Record<string, string> = {
  RESOURCE_CAPACITY: '资源与容量',
  RECONCILE_INTEGRITY: '对账完整性',
  NON_NULL_RATE: '数据有值率',
  STANDARDIZATION_ANALYSIS: '标准化分析'
};

const loading = ref(false);
const generatingType = ref<string | null>(null);
const filterType = ref<string | null>(null);
const page = ref(1);
const total = ref(0);
const rows = ref<Api.GovernanceOverview.OpsReportRecord[]>([]);

// 预览抽屉
const previewVisible = ref(false);
const previewLoading = ref(false);
const previewRecord = ref<Api.GovernanceOverview.OpsReportRecord | null>(null);
const previewRows = ref<Record<string, any>[]>([]);
const previewSummary = ref<Record<string, any>>({});
const previewColumns = ref<DataTableColumns<Record<string, any>>>([]);

async function loadReports() {
  loading.value = true;
  try {
    const { data, error } = await fetchGetOpsReportPage({
      reportType: filterType.value || undefined,
      pageNum: page.value,
      pageSize: 10
    });
    if (!error && data) {
      rows.value = data.rows || [];
      total.value = data.total || 0;
    }
  } finally {
    loading.value = false;
  }
}

async function handleGenerate(reportType: string) {
  generatingType.value = reportType;
  try {
    const { data, error } = await fetchGenerateOpsReport({ reportType });
    if (!error && data) {
      message.success(`已生成 ${data.reportNo}（共 ${data.rowCount} 行）`);
      await loadReports();
    }
  } finally {
    generatingType.value = null;
  }
}

async function openPreview(row: Api.GovernanceOverview.OpsReportRecord) {
  previewVisible.value = true;
  previewLoading.value = true;
  try {
    const { data, error } = await fetchGetOpsReportDetail(row.reportId);
    if (!error && data) {
      previewRecord.value = data;
      try {
        previewSummary.value = JSON.parse(data.summaryJson || '{}');
      } catch {
        previewSummary.value = {};
      }
      try {
        const parsed = JSON.parse(data.payloadJson || '[]') as Record<string, any>[];
        previewRows.value = parsed;
        const keys = parsed.length > 0 ? Object.keys(parsed[0]) : [];
        previewColumns.value = keys.map(k => ({
          title: k,
          key: k,
          minWidth: 110,
          ellipsis: { tooltip: true }
        }));
      } catch {
        previewRows.value = [];
        previewColumns.value = [];
      }
    }
  } finally {
    previewLoading.value = false;
  }
}

async function handleExport(
  row: Api.GovernanceOverview.OpsReportRecord,
  fmt: 'XLSX' | 'CSV' | 'JSON' | 'HTML' | 'XML'
) {
  try {
    await downloadOpsReportFile(row.reportId, fmt, `${row.reportNo}_${row.reportType}`);
    message.success(`已触发 ${fmt} 格式离线导出`);
  } catch (e: any) {
    message.error(e?.message || '导出失败');
  }
}

async function handleDelete(row: Api.GovernanceOverview.OpsReportRecord) {
  const { error } = await fetchDeleteOpsReport(row.reportId);
  if (!error) {
    message.success('报表归档已删除');
    await loadReports();
  }
}

const tableColumns: DataTableColumns<Api.GovernanceOverview.OpsReportRecord> = [
  { title: '报表编号', key: 'reportNo', width: 150 },
  {
    title: '报表类型',
    key: 'reportType',
    width: 118,
    render: row =>
      h(NTag, { size: 'small', bordered: false, type: 'info' }, () => reportLabelMap[row.reportType] || row.reportType)
  },
  { title: '报表标题', key: 'reportTitle', minWidth: 230, ellipsis: { tooltip: true } },
  { title: '明细行数', key: 'rowCount', width: 88, align: 'right' },
  { title: '生成人', key: 'generatedBy', width: 96 },
  { title: '生成时间', key: 'generatedTime', width: 165 },
  {
    title: '操作',
    key: 'actions',
    width: 210,
    render: row =>
      h(NSpace, { size: 6 }, () => [
        h(NButton, { size: 'tiny', type: 'primary', quaternary: true, onClick: () => openPreview(row) }, () => '预览'),
        canReportWrite.value
          ? h(
              NDropdown,
              {
                trigger: 'click',
                options: [
                  { label: '导出 Excel (.xlsx)', key: 'XLSX' },
                  { label: '导出 CSV (.csv)', key: 'CSV' },
                  { label: '导出 JSON (.json)', key: 'JSON' },
                  { label: '导出打印版 HTML (.html)', key: 'HTML' },
                  { label: '导出标准 XML (.xml)', key: 'XML' }
                ],
                onSelect: (key: string) => handleExport(row, key as any)
              },
              () => h(NButton, { size: 'tiny', type: 'info', secondary: true }, () => '多格式导出')
            )
          : null,
        canReportRemove.value
          ? h(
              NPopconfirm,
              {
                positiveText: '确认删除',
                negativeText: '取消',
                onPositiveClick: () => handleDelete(row)
              },
              {
                trigger: () => h(NButton, { size: 'tiny', type: 'error', quaternary: true }, () => '删除'),
                default: () => `确认删除报表归档「${row.reportNo}」？删除后无法恢复。`
              }
            )
          : null
      ])
  }
];

onMounted(() => {
  loadReports();
});
</script>

<template>
  <div class="flex flex-col gap-14px">
    <!-- 4 类 GA/DSJ 233 标准报表一键生成矩阵 -->
    <NGrid :x-gap="14" :y-gap="14" responsive="screen" item-responsive>
      <NGi v-for="item in reportCatalog" :key="item.type" span="24 s:12 m:6">
        <div
          class="h-full flex flex-col justify-between rd-12px border border-slate-200/75 bg-white p-16px dark:border-white/8 dark:bg-[#1c1c1e]"
        >
          <div>
            <div class="flex items-center justify-between">
              <span class="text-11px text-blue-600 font-600 dark:text-sky-400">{{ item.code }}</span>
              <SvgIcon :icon="item.icon" class="text-20px text-slate-400" />
            </div>
            <div class="mt-6px text-15px text-slate-900 font-600 dark:text-slate-100">{{ item.title }}</div>
            <div class="mt-4px text-12px text-slate-500 leading-relaxed dark:text-slate-400">{{ item.desc }}</div>
          </div>
          <div v-if="canReportWrite" class="mt-12px flex justify-end">
            <NButton
              size="small"
              type="primary"
              secondary
              :loading="generatingType === item.type"
              @click="handleGenerate(item.type)"
            >
              立即生成快照
            </NButton>
          </div>
        </div>
      </NGi>
    </NGrid>

    <!-- 报表归档台账 -->
    <NCard :bordered="false" class="rd-12px border border-slate-200/75 dark:border-white/8">
      <div class="mb-12px flex flex-wrap items-center justify-between gap-10px">
        <span class="text-14px text-slate-800 font-600 dark:text-slate-100">运维报表历史归档与离线多格式导出</span>
        <NSelect
          v-model:value="filterType"
          size="small"
          clearable
          placeholder="筛选报表类型"
          class="w-180px"
          :options="reportCatalog.map(c => ({ label: c.title, value: c.type }))"
          @update:value="
            page = 1;
            loadReports();
          "
        />
      </div>

      <NDataTable
        size="small"
        :loading="loading"
        :bordered="false"
        :scroll-x="960"
        :columns="tableColumns"
        :data="rows"
        remote
        :pagination="{
          page,
          pageSize: 10,
          itemCount: total,
          onUpdatePage: p => {
            page = p;
            loadReports();
          }
        }"
      />
    </NCard>

    <!-- 报表在线预览抽屉 -->
    <NDrawer v-model:show="previewVisible" width="min(860px, 92vw)">
      <NDrawerContent :title="previewRecord?.reportTitle || '运维报表预览'" closable :native-scrollbar="false">
        <NSpin :show="previewLoading">
          <div class="mb-12px flex flex-wrap items-center justify-between gap-8px">
            <div class="flex flex-wrap gap-8px">
              <NTag v-for="(val, key) in previewSummary" :key="key" size="small" :bordered="false">
                {{ formatSummaryKey(key) }}: {{ val ?? '—' }}
              </NTag>
            </div>
            <NSpace v-if="previewRecord && canReportWrite" :size="6">
              <NButton size="tiny" type="primary" secondary @click="handleExport(previewRecord, 'XLSX')">XLSX</NButton>
              <NButton size="tiny" secondary @click="handleExport(previewRecord, 'CSV')">CSV</NButton>
              <NButton size="tiny" secondary @click="handleExport(previewRecord, 'HTML')">HTML</NButton>
              <NButton size="tiny" secondary @click="handleExport(previewRecord, 'XML')">XML</NButton>
            </NSpace>
          </div>

          <NDataTable
            size="small"
            :bordered="false"
            :columns="previewColumns"
            :data="previewRows"
            :pagination="{ pageSize: 15 }"
            :scroll-x="780"
          />
        </NSpin>
      </NDrawerContent>
    </NDrawer>
  </div>
</template>
