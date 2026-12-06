<script setup lang="tsx">
import { ref, watch } from 'vue';
import { NTag } from 'naive-ui';
import type { DataTableColumns } from 'naive-ui';
import {
  fetchDownloadCatalogExcelTemplate,
  fetchExportCatalogExcel,
  fetchImportCatalogExcel
} from '@/service/api/governance';

defineOptions({ name: 'CatalogExcelBatchModal' });

const emit = defineEmits<{
  (e: 'imported'): void;
}>();

const visible = defineModel<boolean>('visible', { default: false });

const downloading = ref(false);
const exporting = ref(false);
const importing = ref(false);
const fileInputRef = ref<HTMLInputElement | null>(null);
const importResult = ref<Api.GovernanceCatalog.CatalogExcelImportResult | null>(null);

function triggerBlobDownload(blob: Blob, filename: string) {
  const url = window.URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.URL.revokeObjectURL(url);
}

async function handleDownloadTemplate() {
  downloading.value = true;
  try {
    const { data, error } = await fetchDownloadCatalogExcelTemplate();
    if (!error && data) {
      triggerBlobDownload(data, '天枢数据资源目录批量编目模板.xlsx');
      window.$message?.success('已下载标准双 Sheet 编目模板');
    }
  } finally {
    downloading.value = false;
  }
}

async function handleExportLedger() {
  exporting.value = true;
  try {
    const { data, error } = await fetchExportCatalogExcel();
    if (!error && data) {
      triggerBlobDownload(data, `天枢数据资源目录台账_${new Date().toISOString().slice(0, 10)}.xlsx`);
      window.$message?.success('已导出当前数据资源目录台账');
    }
  } finally {
    exporting.value = false;
  }
}

function openFilePicker() {
  fileInputRef.value?.click();
}

async function handleFileSelected(ev: Event) {
  const input = ev.target as HTMLInputElement;
  const file = input.files?.[0];
  input.value = '';
  if (!file) return;
  importing.value = true;
  try {
    const { data, error } = await fetchImportCatalogExcel(file);
    if (!error && data) {
      importResult.value = data;
      window.$message?.success(
        `批量导入完成：生成 ${data.createdCount} 条目录草稿、${data.itemsImported} 项数据项明细`
      );
      if (data.createdCount > 0) {
        emit('imported');
      }
    }
  } finally {
    importing.value = false;
  }
}

const resultColumns: DataTableColumns<Api.GovernanceCatalog.CatalogExcelImportRowResult> = [
  { key: 'rowNum', title: '行号', width: 65 },
  {
    key: 'resourceName',
    title: '目录资源名称',
    minWidth: 180,
    ellipsis: { tooltip: true }
  },
  {
    key: 'resourceBsf',
    title: '自动签发标识',
    width: 195,
    render: row => <span class="text-12px font-mono text-slate-600 dark:text-slate-300">{row.resourceBsf || '-'}</span>
  },
  {
    key: 'verifyScore',
    title: '合规得分',
    width: 90,
    render: row => <span class="text-12px font-600 tabular-nums">{row.status === 'CREATED' ? `${row.verifyScore} 分` : '-'}</span>
  },
  {
    key: 'status',
    title: '导入结果',
    minWidth: 210,
    render: row => (
      <div class="flex items-center gap-6px">
        <NTag size="tiny" bordered={false} type={row.status === 'CREATED' ? 'success' : 'error'}>
          {row.status === 'CREATED' ? '已建草稿' : '跳过'}
        </NTag>
        <span class="truncate text-12px text-slate-600 dark:text-slate-300">{row.message}</span>
      </div>
    )
  }
];

watch(visible, show => {
  if (show) {
    importResult.value = null;
  }
});
</script>

<template>
  <NModal
    v-model:show="visible"
    preset="card"
    title="Excel 批量编目导入与台账导出"
    class="max-w-92vw w-760px"
    :bordered="false"
  >
    <div class="flex flex-col gap-14px">
      <div class="grid grid-cols-1 gap-10px sm:grid-cols-3">
        <div class="flex flex-col justify-between gap-10px rounded-12px bg-[#f5f6f8] p-14px dark:bg-white/[0.04]">
          <div>
            <div class="text-13px font-600 text-slate-900 dark:text-slate-100">1. 下载标准双表模板</div>
            <p class="mt-4px text-12px leading-relaxed text-slate-500 dark:text-slate-400">
              含「数据资源目录主档」与「数据项明细」两个页签及标准填写示例行。
            </p>
          </div>
          <NButton size="small" secondary :loading="downloading" @click="handleDownloadTemplate">
            下载 .xlsx 模板
          </NButton>
        </div>

        <div class="flex flex-col justify-between gap-10px rounded-12px bg-[#f5f6f8] p-14px dark:bg-white/[0.04]">
          <div>
            <div class="text-13px font-600 text-slate-900 dark:text-slate-100">2. 导出当前目录台账</div>
            <p class="mt-4px text-12px leading-relaxed text-slate-500 dark:text-slate-400">
              将现网所有非注销目录及其有效数据项导出为双 Sheet 表格便于线下复核。
            </p>
          </div>
          <NButton size="small" secondary :loading="exporting" @click="handleExportLedger">导出目录台账</NButton>
        </div>

        <div class="flex flex-col justify-between gap-10px rounded-12px border border-primary/25 bg-primary/5 p-14px">
          <div>
            <div class="text-13px font-600 text-primary">3. 上传批量生成草稿</div>
            <p class="mt-4px text-12px leading-relaxed text-slate-600 dark:text-slate-300">
              自动签发唯一标识符、执行标准化核验并落为「草稿」态供进一步提审。
            </p>
          </div>
          <input ref="fileInputRef" type="file" accept=".xlsx" class="hidden" @change="handleFileSelected" />
          <NButton size="small" type="primary" :loading="importing" @click="openFilePicker">
            选择 .xlsx 上传导入
          </NButton>
        </div>
      </div>

      <div v-if="importResult" class="flex flex-col gap-10px">
        <div class="flex items-center justify-between text-13px">
          <span class="font-600 text-slate-900 dark:text-slate-100">本次导入回执与逐行合规得分</span>
          <span class="text-12px text-slate-500 tabular-nums">
            解析 {{ importResult.totalRows }} 行 · 成功建稿 {{ importResult.createdCount }} 条 · 导入数据项
            {{ importResult.itemsImported }} 项
          </span>
        </div>
        <NDataTable
          :columns="resultColumns"
          :data="importResult.rowResults"
          :bordered="false"
          size="small"
          :max-height="260"
        />
      </div>
    </div>

    <template #footer>
      <div class="flex justify-end">
        <NButton @click="visible = false">关闭</NButton>
      </div>
    </template>
  </NModal>
</template>
