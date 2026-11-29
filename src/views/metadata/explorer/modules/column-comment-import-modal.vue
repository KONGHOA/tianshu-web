<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import type { UploadFileInfo } from 'naive-ui';
import { fetchImportSchemaColumnComments, fetchImportTableColumnComments } from '@/service/api/metadata';
import { useDownload } from '@/hooks/business/download';

defineOptions({ name: 'ColumnCommentImportModal' });

interface Props {
  scope: 'table' | 'schema';
  tableId?: CommonType.IdType | null;
  schemaId?: CommonType.IdType | null;
  targetName?: string;
}

const props = withDefaults(defineProps<Props>(), {
  tableId: null,
  schemaId: null,
  targetName: ''
});

const emit = defineEmits<{
  (e: 'imported'): void;
}>();

const visible = defineModel<boolean>('visible', { default: false });

const { download } = useDownload();

const fileList = ref<UploadFileInfo[]>([]);
const uploading = ref(false);
const downloading = ref(false);
const result = ref<Api.Metadata.ColumnCommentImportResult | null>(null);

const isSchemaScope = computed(() => props.scope === 'schema');

const modalTitle = computed(() => {
  const name = (props.targetName || '').trim();
  if (isSchemaScope.value) {
    return name ? `批量导入表与字段注释 — ${name}` : 'Schema 级批量导入表与字段注释';
  }
  return name ? `批量导入字段注释 — ${name}` : '批量导入字段注释';
});

const maxFileMb = computed(() => (isSchemaScope.value ? 10 : 5));

const selectedRawFile = computed<File | null>(() => {
  const first = fileList.value[0];
  return first?.file instanceof File ? first.file : null;
});

function handleFileListChange(list: UploadFileInfo[]) {
  fileList.value = list.slice(-1);
  result.value = null;
}

async function handleDownloadTemplate() {
  const safeName = (props.targetName || (isSchemaScope.value ? 'schema' : 'table')).replace(/[\\/:*?"<>|]/g, '_');
  downloading.value = true;
  try {
    if (isSchemaScope.value) {
      if (!props.schemaId) return;
      await download(
        `/metadata/catalog/schema/${props.schemaId}/columns/comment-template`,
        {},
        `字段注释导入模板_${safeName}.xlsx`
      );
    } else {
      if (!props.tableId) return;
      await download(
        `/metadata/catalog/table/${props.tableId}/columns/comment-template`,
        {},
        `字段注释导入模板_${safeName}.xlsx`
      );
    }
  } finally {
    downloading.value = false;
  }
}

async function handleImport() {
  const rawFile = selectedRawFile.value;
  if (!rawFile) {
    window.$message?.warning('请先选择要导入的 Excel 文件');
    return;
  }
  const lowerName = rawFile.name.toLowerCase();
  if (!lowerName.endsWith('.xlsx') && !lowerName.endsWith('.xls')) {
    window.$message?.warning('仅支持 .xlsx 或 .xls 格式的 Excel 文件');
    return;
  }
  if (rawFile.size > maxFileMb.value * 1024 * 1024) {
    window.$message?.warning(`文件大小不能超过 ${maxFileMb.value}MB`);
    return;
  }

  uploading.value = true;
  try {
    const res = isSchemaScope.value
      ? await fetchImportSchemaColumnComments(props.schemaId!, rawFile)
      : await fetchImportTableColumnComments(props.tableId!, rawFile);

    if (!res.error && res.data) {
      result.value = res.data;
      const updatedTotal = res.data.updatedColumnCount + res.data.updatedTableCount;
      if (updatedTotal > 0) {
        const msg = isSchemaScope.value
          ? `导入完成：更新 ${res.data.updatedTableCount} 张表注释、${res.data.updatedColumnCount} 个字段注释`
          : `导入完成：更新 ${res.data.updatedColumnCount} 个字段注释`;
        window.$message?.success(msg);
        emit('imported');
      } else {
        window.$message?.info('本次导入未产生新的注释变更');
      }
    }
  } finally {
    uploading.value = false;
  }
}

watch(visible, show => {
  if (show) {
    fileList.value = [];
    result.value = null;
  }
});
</script>

<template>
  <NModal
    v-model:show="visible"
    preset="card"
    :title="modalTitle"
    :bordered="false"
    class="max-w-92% w-580px"
    :mask-closable="!uploading"
  >
    <div class="flex flex-col gap-12px">
      <!-- 规则说明与预填模板下载 -->
      <div
        class="flex flex-wrap items-center justify-between gap-10px rd-8px border border-slate-200/80 bg-slate-50/80 px-12px py-10px text-12px dark:border-white/10 dark:bg-white/4"
      >
        <div class="min-w-0 flex-1 leading-relaxed text-slate-600 dark:text-slate-300">
          <template v-if="isSchemaScope">
            模板含
            <b class="text-slate-800 dark:text-slate-100">表名 / 表注释 / 字段名 / 字段注释</b>
            4 列（已预填当前 Schema
            全部表与字段）；仅更新人工注释并记录修订，绝不修改数据库物理原注释，空值不会覆盖已有注释。
          </template>
          <template v-else>
            模板含
            <b class="text-slate-800 dark:text-slate-100">字段名 / 字段注释</b>
            2 列（已预填当前表全部字段）；仅更新人工字段注释并记录修订，绝不修改数据库物理原注释，空值不会覆盖已有注释。
          </template>
        </div>
        <NButton
          size="small"
          type="primary"
          ghost
          :loading="downloading"
          class="shrink-0"
          @click="handleDownloadTemplate"
        >
          <template #icon>
            <span class="i-carbon-download text-14px" />
          </template>
          下载导入模板
        </NButton>
      </div>

      <!-- 拖拽上传区 -->
      <NUpload
        :file-list="fileList"
        :max="1"
        accept=".xlsx,.xls"
        :multiple="false"
        :default-upload="false"
        @update:file-list="handleFileListChange"
      >
        <NUploadDragger>
          <div class="mb-8px flex-center">
            <span class="i-carbon-document-add text-36px text-slate-400" />
          </div>
          <div class="text-13.5px text-slate-700 font-500 dark:text-slate-200">点击或拖拽 Excel 文件到此区域</div>
          <div class="mt-4px text-12px text-slate-400">
            支持 .xlsx / .xls 格式，单文件不超过 {{ maxFileMb }}MB（覆盖更新 · 空值自动跳过）
          </div>
        </NUploadDragger>
      </NUpload>

      <!-- 结构化导入结果回执 -->
      <div
        v-if="result"
        class="flex flex-col gap-10px rd-8px border border-slate-200/80 bg-slate-50/70 p-12px dark:border-white/10 dark:bg-white/4"
      >
        <div class="flex items-center justify-between text-12.5px">
          <span class="text-slate-800 font-600 dark:text-slate-100">导入结果统计</span>
          <span class="text-11.5px text-slate-400 tabular-nums">
            共解析 {{ result.totalRows }} 行
            <template v-if="isSchemaScope">· 涉及更新 {{ result.affectedTableCount }} 张表</template>
          </span>
        </div>

        <div class="grid gap-8px" :class="isSchemaScope ? 'grid-cols-5' : 'grid-cols-4'">
          <div v-if="isSchemaScope" class="rd-6px bg-white px-8px py-6px text-center dark:bg-white/5">
            <div class="text-11px text-slate-400">更新表注释</div>
            <div class="mt-2px text-16px text-primary font-700 tabular-nums">{{ result.updatedTableCount }}</div>
          </div>
          <div class="rd-6px bg-white px-8px py-6px text-center dark:bg-white/5">
            <div class="text-11px text-slate-400">更新字段</div>
            <div class="mt-2px text-16px text-emerald-600 font-700 tabular-nums dark:text-emerald-400">
              {{ result.updatedColumnCount }}
            </div>
          </div>
          <div class="rd-6px bg-white px-8px py-6px text-center dark:bg-white/5">
            <div class="text-11px text-slate-400">空值跳过</div>
            <div class="mt-2px text-16px text-slate-500 font-700 tabular-nums dark:text-slate-300">
              {{ result.skippedBlankCount }}
            </div>
          </div>
          <div class="rd-6px bg-white px-8px py-6px text-center dark:bg-white/5">
            <div class="text-11px text-slate-400">无变化跳过</div>
            <div class="mt-2px text-16px text-slate-500 font-700 tabular-nums dark:text-slate-300">
              {{ result.skippedUnchangedCount }}
            </div>
          </div>
          <div class="rd-6px bg-white px-8px py-6px text-center dark:bg-white/5">
            <div class="text-11px text-slate-400">未匹配</div>
            <div
              class="mt-2px text-16px font-700 tabular-nums"
              :class="result.unmatchedCount > 0 ? 'text-amber-600 dark:text-amber-400' : 'text-slate-400'"
            >
              {{ result.unmatchedCount }}
            </div>
          </div>
        </div>

        <div
          v-if="result.warnings.length > 0"
          class="flex flex-col gap-2px rd-6px bg-amber-500/10 px-10px py-6px text-11.5px text-amber-700 dark:text-amber-300"
        >
          <div v-for="(w, idx) in result.warnings" :key="idx">{{ w }}</div>
        </div>

        <div v-if="result.unmatchedItems.length > 0" class="flex flex-col gap-6px">
          <div class="text-11.5px text-slate-500 dark:text-slate-400">未匹配项明细（最多展示前 50 条）：</div>
          <div class="max-h-110px flex flex-wrap gap-6px overflow-y-auto">
            <NTag v-for="(item, idx) in result.unmatchedItems" :key="idx" size="tiny" :bordered="false" type="warning">
              {{ item }}
            </NTag>
          </div>
        </div>
      </div>
    </div>

    <template #footer>
      <div class="flex items-center justify-end gap-10px">
        <NButton size="small" :disabled="uploading" @click="visible = false">
          {{ result ? '完成关闭' : '取消' }}
        </NButton>
        <NButton size="small" type="primary" :loading="uploading" :disabled="!selectedRawFile" @click="handleImport">
          开始导入
        </NButton>
      </div>
    </template>
  </NModal>
</template>
