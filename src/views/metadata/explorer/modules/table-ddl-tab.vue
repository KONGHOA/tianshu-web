<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import hljs from 'highlight.js/lib/core';
import sql from 'highlight.js/lib/languages/sql';
import { fetchGetTableDdl } from '@/service/api/metadata';

defineOptions({ name: 'TableDdlTab' });

hljs.registerLanguage('sql', sql);

interface Props {
  tableDetail: Api.Metadata.MetaTableDetail;
}

const props = defineProps<Props>();

const loading = ref(false);
const commentMode = ref<Api.Metadata.DdlCommentMode>('SOURCE');
const wordWrap = ref(false);
const ddlResult = ref<Api.Metadata.TableDdlResult | null>(null);

const lineCount = computed(() => {
  const text = ddlResult.value?.ddl || '';
  if (!text) return 0;
  return text.split('\n').length;
});

async function loadDdl() {
  ddlResult.value = null;
  if (!props.tableDetail?.tableId) return;
  loading.value = true;
  try {
    const { data, error } = await fetchGetTableDdl(props.tableDetail.tableId, commentMode.value);
    if (!error && data) {
      ddlResult.value = data;
    }
  } finally {
    loading.value = false;
  }
}

async function handleCopyDdl() {
  const code = ddlResult.value?.ddl || '';
  if (!code) return;
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(code);
    } else {
      const textarea = document.createElement('textarea');
      textarea.value = code;
      textarea.style.position = 'fixed';
      textarea.style.opacity = '0';
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand('copy');
      document.body.removeChild(textarea);
    }
    window.$message?.success('已复制 DDL 语句');
  } catch {
    window.$message?.warning('复制失败，请手动选中复制');
  }
}

function handleDownloadSql() {
  const code = ddlResult.value?.ddl || '';
  if (!code) return;
  const safeName = (props.tableDetail.tableName || 'table').replace(/[\\/:*?"<>|]/g, '_');
  const suffix = commentMode.value === 'GOVERNED' ? '_governed' : '';
  const blob = new Blob([code], { type: 'text/sql;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `${safeName}${suffix}.sql`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

watch(
  () => [props.tableDetail?.tableId, commentMode.value],
  () => {
    loadDdl();
  },
  { immediate: true }
);
</script>

<template>
  <section class="explorer-panel flex-col-stretch gap-12px p-16px">
    <!-- 顶部清爽单行工具栏 -->
    <div class="flex flex-wrap items-center justify-between gap-10px">
      <div class="flex flex-wrap items-center gap-8px">
        <h3 class="m-0 text-14px text-slate-900 font-600 dark:text-slate-100">DDL 建表语句</h3>
        <NTag v-if="ddlResult?.dialectLabel" size="small" :bordered="false" type="primary">
          {{ ddlResult.dialectLabel }}
        </NTag>
        <NTag
          v-if="ddlResult"
          size="small"
          :bordered="false"
          :type="ddlResult.source === 'LIVE_DB' ? 'success' : 'warning'"
        >
          {{ ddlResult.source === 'LIVE_DB' ? '源库实时采集' : '元数据离线还原' }}
        </NTag>
        <span
          v-if="ddlResult && (ddlResult.constraintCount > 0 || ddlResult.indexCount > 0)"
          class="explorer-pill tabular-nums"
        >
          约束 {{ ddlResult.constraintCount }} · 索引 {{ ddlResult.indexCount }}
        </span>
        <span v-if="ddlResult" class="explorer-pill tabular-nums">
          {{ lineCount }} 行 · {{ ddlResult.durationMs }} ms
        </span>
      </div>

      <div class="flex flex-wrap items-center gap-8px">
        <div class="explorer-segmented" role="group" aria-label="注释来源模式">
          <button
            type="button"
            class="explorer-seg-btn"
            :class="{ 'is-selected': commentMode === 'SOURCE' }"
            @click="commentMode = 'SOURCE'"
          >
            源库原生
          </button>
          <button
            type="button"
            class="explorer-seg-btn"
            :class="{ 'is-selected': commentMode === 'GOVERNED' }"
            @click="commentMode = 'GOVERNED'"
          >
            <span>含修订注释</span>
            <span
              v-if="ddlResult?.hasGovernedComments"
              class="h-6px w-6px rd-full bg-amber-500"
              title="该表或字段存在天枢人工修订注释"
            />
          </button>
        </div>

        <NCheckbox v-model:checked="wordWrap" size="small">自动换行</NCheckbox>

        <NButton size="small" secondary :loading="loading" @click="loadDdl">
          <template #icon>
            <icon-carbon-renew class="text-14px" />
          </template>
          刷新
        </NButton>
        <NButton size="small" secondary :disabled="!ddlResult?.ddl" @click="handleDownloadSql">
          <template #icon>
            <icon-carbon-download class="text-14px" />
          </template>
          下载 .sql
        </NButton>
        <NButton size="small" type="primary" :disabled="!ddlResult?.ddl" @click="handleCopyDdl">
          <template #icon>
            <icon-carbon-copy class="text-14px" />
          </template>
          复制
        </NButton>
      </div>
    </div>

    <!-- 离线降级原因提示（仅降级时展示） -->
    <div
      v-if="ddlResult?.source === 'METADATA_FALLBACK' && ddlResult.fallbackReason"
      class="flex items-center gap-8px rd-8px border border-amber-200/80 bg-amber-50/70 px-12px py-8px text-12px text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200"
    >
      <span class="h-6px w-6px shrink-0 rd-full bg-amber-500" />
      <span>{{ ddlResult.fallbackReason }}</span>
    </div>

    <!-- SQL 语法高亮展示区（内置 highlight.js 离线高亮 + NScrollbar 消除原生粗滚动条） -->
    <NSpin :show="loading">
      <NEmpty v-if="!loading && !ddlResult?.ddl" description="暂未获取到该表的 DDL 语句" class="py-48px" />
      <div v-else class="explorer-table-wrap bg-slate-50/70 dark:bg-white/4">
        <NScrollbar style="max-height: 580px" x-scrollable>
          <div class="p-14px">
            <NCode
              :code="ddlResult?.ddl || ''"
              :hljs="hljs"
              language="sql"
              show-line-numbers
              :word-wrap="wordWrap"
              class="text-13px leading-relaxed"
            />
          </div>
        </NScrollbar>
      </div>
    </NSpin>
  </section>
</template>
