<script setup lang="ts">
import { computed, h, ref, watch } from 'vue';
import { NButton, NInput, NTag, NTooltip, useMessage } from 'naive-ui';
import type { DataTableColumns } from 'naive-ui';
import hljs from 'highlight.js/lib/core';
import jsonLang from 'highlight.js/lib/languages/json';
import sqlLang from 'highlight.js/lib/languages/sql';
import { fetchPreviewInlineDml, fetchSubmitChangeTicket } from '@/service/api/workbench';
import SqlCodeEditor from '@/components/custom/sql-code-editor.vue';

defineOptions({
  name: 'WorkbenchResultPanel'
});

hljs.registerLanguage('json', jsonLang);
hljs.registerLanguage('sql', sqlLang);

interface Props {
  results: Api.Workbench.StatementResult[];
  loading: boolean;
  canExport: boolean;
  exporting: boolean;
  canEdit?: boolean;
  dsId?: CommonType.IdType | null;
  dbName?: string;
  schemaName?: string;
  dialect?: string;
}

const props = withDefaults(defineProps<Props>(), {
  canEdit: false,
  dsId: null,
  dbName: '',
  schemaName: '',
  dialect: 'postgresql'
});

const emit = defineEmits<{
  (e: 'changePage', statementIndex: number, pageNum: number): void;
  (e: 'export', statement: Api.Workbench.StatementResult, format: Api.Workbench.ExportFormat): void;
  (e: 'openChanges'): void;
}>();

const message = useMessage();
const activeTab = ref('0');
const filterKeyword = ref('');
const selectedColName = ref<string | null>(null);

// 单元格/行详情检查抽屉
const inspectorVisible = ref(false);
const inspectedRow = ref<Record<string, any> | null>(null);
const inspectedCol = ref('');
const inspectedVal = ref<any>(null);

// Phase 2：行内受控数据编辑与 DML 变更单预览
const editMode = ref(false);
const dirtyCells = ref<Record<number, Record<string, string>>>({});
const deletedRowIndices = ref<number[]>([]);
const dmlPreviewVisible = ref(false);
const dmlPreviewLoading = ref(false);
const dmlSubmitting = ref(false);
const dmlPreview = ref<Api.Workbench.DmlEditPreviewResp | null>(null);
const dmlSubmitReason = ref('');

function resetEditState() {
  editMode.value = false;
  dirtyCells.value = {};
  deletedRowIndices.value = [];
  dmlPreview.value = null;
}

watch(
  () => props.results,
  list => {
    if (list && list.length > 0) {
      activeTab.value = '0';
      filterKeyword.value = '';
      selectedColName.value = null;
    }
    resetEditState();
  }
);

const activeResult = computed<Api.Workbench.StatementResult | null>(() => {
  if (!props.results.length) return null;
  if (activeTab.value === 'logs') return null;
  const idx = Number(activeTab.value);
  return props.results[idx] || props.results[0];
});

const filteredRows = computed(() => {
  const res = activeResult.value;
  if (!res || !res.rows) return [];
  const kw = filterKeyword.value.trim().toLowerCase();
  if (!kw) return res.rows;
  return res.rows.filter(row =>
    Object.values(row).some(v => v !== null && v !== undefined && String(v).toLowerCase().includes(kw))
  );
});

/** 仿 Excel 选中列即时数值统计（计数 / 非空 / 求和 / 均值 / 最小 / 最大） */
const columnAggregate = computed(() => {
  if (!selectedColName.value || !filteredRows.value.length) return null;
  const col = selectedColName.value;
  let nonNull = 0;
  let numericCount = 0;
  let sum = 0;
  let min = Number.POSITIVE_INFINITY;
  let max = Number.NEGATIVE_INFINITY;

  for (const row of filteredRows.value) {
    const raw = row[col];
    if (raw === null || raw === undefined || raw === '') continue;
    nonNull += 1;
    const num = typeof raw === 'number' ? raw : Number(raw);
    if (!Number.isNaN(num) && Number.isFinite(num) && String(raw).trim() !== '') {
      numericCount += 1;
      sum += num;
      if (num < min) min = num;
      if (num > max) max = num;
    }
  }
  return {
    col,
    total: filteredRows.value.length,
    nonNull,
    numericCount,
    sum: numericCount > 0 ? Number(sum.toFixed(4)) : null,
    avg: numericCount > 0 ? Number((sum / numericCount).toFixed(4)) : null,
    min: numericCount > 0 ? min : null,
    max: numericCount > 0 ? max : null
  };
});

const formattedInspectorJson = computed(() => {
  if (inspectedVal.value === null || inspectedVal.value === undefined) return 'NULL';
  const raw = String(inspectedVal.value);
  const trimmed = raw.trim();
  if ((trimmed.startsWith('{') && trimmed.endsWith('}')) || (trimmed.startsWith('[') && trimmed.endsWith(']'))) {
    try {
      return JSON.stringify(JSON.parse(trimmed), null, 2);
    } catch {
      return raw;
    }
  }
  return raw;
});

const isInspectorJson = computed(() => {
  if (inspectedVal.value === null || inspectedVal.value === undefined) return false;
  const trimmed = String(inspectedVal.value).trim();
  if (!((trimmed.startsWith('{') && trimmed.endsWith('}')) || (trimmed.startsWith('[') && trimmed.endsWith(']')))) {
    return false;
  }
  try {
    JSON.parse(trimmed);
    return true;
  } catch {
    return false;
  }
});

function openCellInspector(row: Record<string, any>, colName: string) {
  inspectedRow.value = row;
  inspectedCol.value = colName;
  inspectedVal.value = row[colName];
  selectedColName.value = colName;
  inspectorVisible.value = true;
}

const activePkCols = computed(() => {
  const res = activeResult.value;
  if (!res || !res.columns) return [];
  return res.columns.filter(c => c.primaryKey).map(c => c.name);
});

const activeSingleTable = computed(() => {
  const res = activeResult.value;
  if (!res || res.explain || res.status !== 'SUCCESS' || !res.hitTables?.length) return '';
  const bareNames = Array.from(
    new Set(res.hitTables.map(t => (t || '').trim().toLowerCase().split('.').pop() || '').filter(Boolean))
  );
  return bareNames.length === 1 ? bareNames[0] : '';
});

const canStartInlineEdit = computed(() =>
  Boolean(props.canEdit && props.dsId && activeSingleTable.value && activePkCols.value.length > 0)
);

const pendingEditCount = computed(() => {
  const updatedCount = Object.values(dirtyCells.value).filter(m => Object.keys(m).length > 0).length;
  return updatedCount + deletedRowIndices.value.length;
});

function toggleMarkRowDelete(rowIdx: number) {
  if (deletedRowIndices.value.includes(rowIdx)) {
    deletedRowIndices.value = deletedRowIndices.value.filter(i => i !== rowIdx);
  } else {
    deletedRowIndices.value = [...deletedRowIndices.value, rowIdx];
  }
}

function updateDirtyCell(rowIdx: number, colName: string, originalVal: any, nextVal: string) {
  const origStr = originalVal === null || originalVal === undefined ? '' : String(originalVal);
  const existingRow = dirtyCells.value[rowIdx];
  const nextMap: Record<string, string> =
    nextVal === origStr
      ? Object.fromEntries(Object.entries(existingRow || {}).filter(([k]) => k !== colName))
      : { ...existingRow, [colName]: nextVal };

  if (Object.keys(nextMap).length === 0) {
    dirtyCells.value = Object.fromEntries(
      Object.entries(dirtyCells.value).filter(([k]) => Number(k) !== rowIdx)
    ) as Record<number, Record<string, string>>;
  } else {
    dirtyCells.value = { ...dirtyCells.value, [rowIdx]: nextMap };
  }
}

async function handlePreviewInlineDml() {
  const res = activeResult.value;
  if (!res || !props.dsId || !activeSingleTable.value) return;
  if (pendingEditCount.value === 0) {
    message.warning('尚未产生任何行内修改或删除标记');
    return;
  }
  const updates: Api.Workbench.DmlRowUpdateItem[] = [];
  const deletes: Record<string, any>[] = [];
  const delSet = new Set(deletedRowIndices.value);

  for (const rowIdx of delSet) {
    const row = filteredRows.value[rowIdx];
    if (!row) continue;
    const pk: Record<string, any> = {};
    for (const pkCol of activePkCols.value) pk[pkCol] = row[pkCol];
    deletes.push(pk);
  }

  for (const [idxStr, changes] of Object.entries(dirtyCells.value)) {
    const rowIdx = Number(idxStr);
    if (delSet.has(rowIdx) || !Object.keys(changes).length) continue;
    const row = filteredRows.value[rowIdx];
    if (!row) continue;
    const pk: Record<string, any> = {};
    for (const pkCol of activePkCols.value) pk[pkCol] = row[pkCol];
    const beforeValues: Record<string, any> = {};
    for (const k of Object.keys(changes)) beforeValues[k] = row[k];
    updates.push({ pkValues: pk, beforeValues, afterValues: changes });
  }

  dmlPreviewLoading.value = true;
  dmlPreviewVisible.value = true;
  dmlPreview.value = null;
  dmlSubmitReason.value = '';
  try {
    const { data, error } = await fetchPreviewInlineDml({
      dsId: props.dsId,
      dbName: props.dbName || undefined,
      schemaName: props.schemaName || undefined,
      tableName: activeSingleTable.value,
      updates,
      deletes
    });
    if (!error && data) {
      dmlPreview.value = data;
    }
  } finally {
    dmlPreviewLoading.value = false;
  }
}

async function handleSubmitDmlTicket() {
  if (!dmlPreview.value?.allowed || !dmlPreview.value.generatedSql || !props.dsId) return;
  dmlSubmitting.value = true;
  try {
    const { data, error } = await fetchSubmitChangeTicket({
      ticketType: 'DML_EDIT',
      title: `行内受控编辑 · ${activeSingleTable.value} (${dmlPreview.value.updateCount}改/${dmlPreview.value.deleteCount}删)`,
      dsId: props.dsId,
      dbName: props.dbName || undefined,
      schemaName: props.schemaName || undefined,
      tableName: activeSingleTable.value,
      orgLayerCode: dmlPreview.value.orgLayerCode,
      sqlScript: dmlPreview.value.generatedSql,
      beforeAfterDiffJson: JSON.stringify(dmlPreview.value.diffRows || []),
      submitReason: dmlSubmitReason.value.trim() || '工作台行内受控数据更正'
    });
    if (!error && data) {
      message.success(`已提交写变更审批单 ${data.ticketNo}，审核通过后可原子执行`);
      dmlPreviewVisible.value = false;
      resetEditState();
      emit('openChanges');
    }
  } finally {
    dmlSubmitting.value = false;
  }
}

const tableColumns = computed<DataTableColumns<Record<string, any>>>(() => {
  const res = activeResult.value;
  if (!res || !res.columns?.length) return [];

  const rowIdxCol: DataTableColumns<Record<string, any>>[number] = {
    title: '#',
    key: '__row_idx',
    width: editMode.value ? 78 : 52,
    fixed: 'left',
    align: 'right',
    render: (_row, idx) => {
      const numEl = h(
        'span',
        { class: 'text-11px text-slate-500 tabular-nums dark:text-slate-400' },
        String((res.pageNum - 1) * res.pageSize + idx + 1)
      );
      if (!editMode.value) return numEl;
      const markedDel = deletedRowIndices.value.includes(idx);
      return h('div', { class: 'flex items-center justify-end gap-4px' }, [
        numEl,
        h(
          NButton,
          {
            size: 'tiny',
            quaternary: true,
            type: markedDel ? 'warning' : 'error',
            onClick: () => toggleMarkRowDelete(idx)
          },
          () => (markedDel ? '撤删' : '删')
        )
      ]);
    }
  };

  const dataCols: DataTableColumns<Record<string, any>> = res.columns.map(col => ({
    key: col.name,
    minWidth: Math.min(260, Math.max(120, col.name.length * 10 + 48)),
    resizable: true,
    ellipsis: editMode.value ? false : { tooltip: true },
    title: () =>
      h(
        'div',
        {
          class:
            'flex cursor-pointer flex-col gap-1px select-none ' +
            (selectedColName.value === col.name ? 'text-blue-600 dark:text-sky-400' : ''),
          onClick: () => {
            selectedColName.value = selectedColName.value === col.name ? null : col.name;
          }
        },
        [
          h('div', { class: 'flex items-center gap-4px text-12px font-600' }, [
            col.primaryKey ? h('span', { class: 'text-amber-500', title: '主键' }, '🔑') : null,
            h('span', { class: 'truncate font-mono' }, col.name),
            col.masked
              ? h(
                  NTooltip,
                  { trigger: 'hover' },
                  {
                    trigger: () => h(NTag, { size: 'tiny', bordered: false, type: 'warning' }, () => '脱敏'),
                    default: () => `已自动动态脱敏 (${col.maskStrategy})`
                  }
                )
              : null
          ]),
          h(
            'div',
            { class: 'truncate text-10px font-400 text-slate-500 dark:text-slate-400' },
            col.comment ? `${col.comment} · ${col.dataType}` : col.dataType || 'TEXT'
          )
        ]
      ),
    render: (row, rowIdx) => {
      const val = row[col.name];
      const markedDel = deletedRowIndices.value.includes(rowIdx);
      if (editMode.value && !col.primaryKey && !col.masked && !markedDel) {
        const editedVal = dirtyCells.value[rowIdx]?.[col.name];
        const isDirty = editedVal !== undefined;
        return h(NInput, {
          size: 'tiny',
          value: isDirty ? editedVal : val === null || val === undefined ? '' : String(val),
          placeholder: 'NULL',
          class: isDirty ? 'font-mono !bg-amber-50/80 dark:!bg-amber-500/15' : 'font-mono',
          'onUpdate:value': (next: string) => updateDirtyCell(rowIdx, col.name, val, next)
        });
      }
      if (val === null || val === undefined) {
        return h(
          'span',
          { class: markedDel ? 'line-through text-rose-400 italic' : 'italic text-slate-400 dark:text-slate-500' },
          'NULL'
        );
      }
      const text = String(val);
      return h(
        'span',
        {
          class: markedDel
            ? 'line-through font-mono text-12px text-rose-500 dark:text-rose-400'
            : 'cursor-pointer font-mono text-12px hover:text-blue-600 dark:hover:text-sky-400',
          title: '双击查看完整单元格与行详情',
          onDblclick: () => openCellInspector(row, col.name)
        },
        text.length > 160 ? `${text.slice(0, 160)}...` : text
      );
    }
  }));

  return [rowIdxCol, ...dataCols];
});

const tableScrollX = computed(() => {
  const cols = activeResult.value?.columns || [];
  return Math.max(760, 60 + cols.length * 165);
});

const copyOptions = [
  { label: '复制为 TSV（粘贴到 Excel）', key: 'TSV' },
  { label: '复制为 JSON 数组', key: 'JSON' },
  { label: '复制为 INSERT SQL', key: 'INSERT' },
  { label: '复制为 Markdown 表格', key: 'MARKDOWN' },
  { label: '复制选中列为 SQL IN (...)', key: 'IN_VALUES' }
];

const exportOptions = [
  { label: '导出 CSV (.csv)', key: 'CSV' },
  { label: '导出 Excel (.xlsx)', key: 'XLSX' },
  { label: '导出 JSON (.json)', key: 'JSON' },
  { label: '导出 INSERT SQL (.sql)', key: 'INSERT' },
  { label: '导出 Markdown (.md)', key: 'MARKDOWN' },
  { label: '导出标准交换包 (.zip + .bcp)', key: 'BCP_ZIP' }
];

async function handleCopyFormat(fmt: string) {
  const res = activeResult.value;
  if (!res || !filteredRows.value.length) {
    message.warning('当前结果集为空');
    return;
  }
  const cols = res.columns.map(c => c.name);
  const rows = filteredRows.value;
  let output = '';

  if (fmt === 'TSV') {
    const lines = [cols.join('\t')];
    for (const r of rows) {
      lines.push(cols.map(c => (r[c] == null ? '' : String(r[c]).replace(/[\t\r\n]+/g, ' '))).join('\t'));
    }
    output = lines.join('\n');
  } else if (fmt === 'JSON') {
    output = JSON.stringify(rows, null, 2);
  } else if (fmt === 'INSERT') {
    const tbl = res.hitTables?.[0] || 'target_table';
    const colClause = cols.map(c => `"${c}"`).join(', ');
    output = rows
      .map(r => {
        const vals = cols
          .map(c => {
            const v = r[c];
            if (v === null || v === undefined) return 'NULL';
            if (typeof v === 'number' || typeof v === 'boolean') return String(v);
            return `'${String(v).replace(/'/g, "''")}'`;
          })
          .join(', ');
        return `INSERT INTO ${tbl} (${colClause}) VALUES (${vals});`;
      })
      .join('\n');
  } else if (fmt === 'MARKDOWN') {
    const lines = [
      `| ${cols.join(' | ')} |`,
      `| ${cols.map(() => '---').join(' | ')} |`,
      ...rows.map(
        r =>
          `| ${cols.map(c => (r[c] == null ? '' : String(r[c]).replace(/\|/g, '\\|').replace(/\r?\n/g, ' '))).join(' | ')} |`
      )
    ];
    output = lines.join('\n');
  } else if (fmt === 'IN_VALUES') {
    const targetCol = selectedColName.value || cols[0];
    const uniq = Array.from(
      new Set(rows.map(r => r[targetCol]).filter(v => v !== null && v !== undefined && String(v).trim() !== ''))
    );
    output = uniq.map(v => `'${String(v).replace(/'/g, "''")}'`).join(', ');
  }

  try {
    await navigator.clipboard.writeText(output);
    message.success(`已复制 ${rows.length} 行数据到剪贴板`);
  } catch {
    message.error('浏览器剪贴板写入受限，请改用离线导出');
  }
}

function statusTagMeta(status: string): { label: string; type: 'success' | 'error' | 'warning' | 'default' } {
  if (status === 'SUCCESS') return { label: '成功', type: 'success' };
  if (status === 'BLOCKED') return { label: '安全拦截', type: 'error' };
  if (status === 'CANCELLED') return { label: '已取消', type: 'warning' };
  return { label: '执行失败', type: 'error' };
}

function handleExportSelect(key: string) {
  if (!activeResult.value) return;
  emit('export', activeResult.value, key as Api.Workbench.ExportFormat);
}

function copyInspectorValue() {
  window.navigator?.clipboard?.writeText(formattedInspectorJson.value);
  message.success('已复制字段值');
}
</script>

<template>
  <div class="h-full flex flex-col overflow-hidden bg-white dark:bg-[#18191c]">
    <!-- 空态引导 -->
    <div v-if="!loading && results.length === 0" class="flex-center flex-1 flex-col gap-8px p-20px text-center">
      <div class="text-14px text-slate-600 font-500 dark:text-slate-300">尚未执行查询</div>
      <div class="text-12px text-slate-500 dark:text-slate-400">
        在上方编辑器输入只读 SELECT 语句，按
        <NTag size="tiny" :bordered="false">Ctrl / Cmd + Enter</NTag>
        运行；所有结果自动执行敏感分级拦截、动态脱敏与防伪水印保护
      </div>
    </div>

    <NSpin v-else :show="loading" class="min-h-0 flex-1" content-class="h-full flex flex-col">
      <!-- 结果集多标签页头 -->
      <div
        class="flex flex-wrap items-center justify-between gap-8px border-b border-slate-200/80 px-12px py-6px dark:border-white/8"
      >
        <div class="flex items-center gap-6px overflow-x-auto">
          <button
            v-for="(item, idx) in results"
            :key="item.index"
            type="button"
            class="inline-flex shrink-0 cursor-pointer items-center gap-5px rd-6px border px-10px py-4px text-12px transition-colors"
            :class="
              activeTab === String(idx)
                ? 'border-blue-500/50 bg-blue-50 text-blue-700 font-600 dark:border-sky-400/40 dark:bg-sky-500/15 dark:text-sky-300'
                : 'border-transparent bg-slate-100/80 text-slate-600 hover:bg-slate-200/70 dark:bg-white/5 dark:text-slate-300'
            "
            @click="activeTab = String(idx)"
          >
            <span>{{ item.explain ? `执行计划 #${item.index}` : `结果集 #${item.index}` }}</span>
            <NTag size="tiny" :bordered="false" :type="statusTagMeta(item.status).type">
              {{ item.status === 'SUCCESS' ? `${item.returnedRows}行` : statusTagMeta(item.status).label }}
            </NTag>
          </button>

          <button
            type="button"
            class="inline-flex shrink-0 cursor-pointer items-center gap-5px rd-6px border px-10px py-4px text-12px transition-colors"
            :class="
              activeTab === 'logs'
                ? 'border-blue-500/50 bg-blue-50 text-blue-700 font-600 dark:border-sky-400/40 dark:bg-sky-500/15 dark:text-sky-300'
                : 'border-transparent bg-slate-100/80 text-slate-600 hover:bg-slate-200/70 dark:bg-white/5 dark:text-slate-300'
            "
            @click="activeTab = 'logs'"
          >
            执行日志 ({{ results.length }})
          </button>
        </div>

        <!-- 活跃结果工具栏 -->
        <div v-if="activeResult && activeResult.status === 'SUCCESS'" class="flex flex-wrap items-center gap-6px">
          <NInput
            v-model:value="filterKeyword"
            size="tiny"
            clearable
            placeholder="结果内即时筛选..."
            class="!w-150px"
          />
          <template v-if="canStartInlineEdit">
            <NButton v-if="!editMode" size="tiny" type="warning" secondary @click="editMode = true">受控编辑</NButton>
            <template v-else>
              <NButton size="tiny" type="primary" :disabled="pendingEditCount === 0" @click="handlePreviewInlineDml">
                提交变更单 ({{ pendingEditCount }})
              </NButton>
              <NButton size="tiny" quaternary @click="resetEditState">退出编辑</NButton>
            </template>
          </template>
          <NDropdown trigger="click" :options="copyOptions" @select="handleCopyFormat">
            <NButton size="tiny" secondary>复制</NButton>
          </NDropdown>
          <NDropdown
            v-if="canExport && !activeResult.explain"
            trigger="click"
            :options="exportOptions"
            @select="handleExportSelect"
          >
            <NButton size="tiny" type="primary" secondary :loading="exporting">离线导出</NButton>
          </NDropdown>
        </div>
      </div>

      <!-- A. 执行日志与拦截明细视图 -->
      <div v-if="activeTab === 'logs'" class="flex-1 overflow-y-auto p-12px">
        <div class="flex flex-col gap-10px">
          <div
            v-for="item in results"
            :key="item.index"
            class="rd-8px border border-slate-200/80 p-10px text-12px dark:border-white/10"
          >
            <div class="flex flex-wrap items-center justify-between gap-8px">
              <div class="flex items-center gap-6px">
                <span class="font-600">语句 #{{ item.index }}</span>
                <NTag size="tiny" :bordered="false" :type="statusTagMeta(item.status).type">
                  {{ statusTagMeta(item.status).label }}
                </NTag>
                <span class="text-slate-500 tabular-nums dark:text-slate-400">
                  耗时 {{ item.durationMs }}ms · 返回 {{ item.returnedRows }} 行
                </span>
              </div>
              <span v-if="item.hitTables?.length" class="text-11px text-slate-500 dark:text-slate-400">
                命中表：{{ item.hitTables.join(', ') }}
              </span>
            </div>
            <div v-if="item.message" class="mt-6px text-slate-700 dark:text-slate-200">{{ item.message }}</div>
            <div v-if="item.warnings?.length" class="mt-6px flex flex-col gap-3px text-amber-700 dark:text-amber-400">
              <div v-for="(w, wIdx) in item.warnings" :key="wIdx">⚠ {{ w }}</div>
            </div>
            <pre
              class="mt-6px overflow-x-auto rd-6px bg-slate-50 p-8px text-11px text-slate-700 font-mono dark:bg-white/5 dark:text-slate-300"
              >{{ item.sql }}</pre
            >
          </div>
        </div>
      </div>

      <!-- B. 数据网格 / 拦截告警视图 -->
      <div v-else-if="activeResult" class="min-h-0 flex flex-1 flex-col">
        <!-- 安全治理状态条 -->
        <div
          class="flex flex-wrap items-center justify-between gap-8px border-b border-slate-100 bg-slate-50/70 px-12px py-5px text-11px dark:border-white/6 dark:bg-white/3"
        >
          <div class="flex flex-wrap items-center gap-8px tabular-nums">
            <span class="text-slate-600 dark:text-slate-300">耗时 {{ activeResult.durationMs }} ms</span>
            <span class="text-slate-600 dark:text-slate-300">
              显示 {{ filteredRows.length }} / {{ activeResult.returnedRows }} 行
            </span>
            <NTag v-if="activeResult.maxSensitivityLevel" size="tiny" :bordered="false" type="info">
              最高密级 {{ activeResult.maxSensitivityLevel }}
            </NTag>
            <NTag v-if="activeResult.maskedColumns?.length" size="tiny" :bordered="false" type="warning">
              动态脱敏 {{ activeResult.maskedColumns.length }} 列
            </NTag>
            <NTag v-if="activeResult.prunedColumns?.length" size="tiny" :bordered="false" type="error">
              推导裁剪 {{ activeResult.prunedColumns.length }} 列 ({{ activeResult.prunedColumns.join(', ') }})
            </NTag>
            <NTag v-if="activeResult.watermarkApplied" size="tiny" :bordered="false" type="success">
              已嵌入隐形防伪水印
            </NTag>
          </div>

          <!-- 分页控制 -->
          <div v-if="activeResult.status === 'SUCCESS' && !activeResult.explain" class="flex items-center gap-6px">
            <NButton
              size="tiny"
              quaternary
              :disabled="activeResult.pageNum <= 1"
              @click="emit('changePage', activeResult.index, activeResult.pageNum - 1)"
            >
              上一页
            </NButton>
            <span class="text-11px text-slate-600 tabular-nums dark:text-slate-300">
              第 {{ activeResult.pageNum }} 页
            </span>
            <NButton
              size="tiny"
              quaternary
              :disabled="!activeResult.hasMore"
              @click="emit('changePage', activeResult.index, activeResult.pageNum + 1)"
            >
              下一页
            </NButton>
          </div>
        </div>

        <!-- 拦截或错误反馈态 -->
        <div v-if="activeResult.status !== 'SUCCESS'" class="p-16px">
          <NAlert
            :type="activeResult.status === 'CANCELLED' ? 'warning' : 'error'"
            :title="statusTagMeta(activeResult.status).label"
          >
            {{ activeResult.message }}
          </NAlert>
        </div>

        <!-- 虚拟滚动高密度结果网格 -->
        <div v-else class="min-h-0 flex-1 overflow-hidden p-8px">
          <NDataTable
            size="small"
            striped
            :bordered="false"
            :columns="tableColumns"
            :data="filteredRows"
            :virtual-scroll="filteredRows.length > 80"
            :max-height="310"
            :scroll-x="tableScrollX"
          />
        </div>

        <!-- 仿 Excel 选中列即时统计栏 -->
        <div
          v-if="columnAggregate"
          class="flex flex-wrap items-center gap-14px border-t border-slate-200/80 bg-blue-50/40 px-12px py-5px text-11px text-slate-700 tabular-nums dark:border-white/8 dark:bg-sky-500/10 dark:text-slate-200"
        >
          <span class="font-600">列统计 [{{ columnAggregate.col }}]</span>
          <span>总行数 {{ columnAggregate.total }}</span>
          <span>非空 {{ columnAggregate.nonNull }}</span>
          <template v-if="columnAggregate.numericCount > 0">
            <span>求和 {{ columnAggregate.sum }}</span>
            <span>均值 {{ columnAggregate.avg }}</span>
            <span>最小 {{ columnAggregate.min }}</span>
            <span>最大 {{ columnAggregate.max }}</span>
          </template>
          <span class="ml-auto text-slate-500 dark:text-slate-400">双击任意单元格查看完整 JSON / 行详情</span>
        </div>
      </div>
    </NSpin>

    <!-- 单元格与行详情抽屉 -->
    <NDrawer v-model:show="inspectorVisible" width="min(640px, 92vw)">
      <NDrawerContent :title="`单元格与行详情 · ${inspectedCol}`" closable :native-scrollbar="false">
        <div class="flex flex-col gap-14px">
          <div>
            <div class="mb-6px flex items-center justify-between text-12px font-600">
              <span>当前字段内容（{{ inspectedCol }}）</span>
              <NButton size="tiny" quaternary @click="copyInspectorValue">复制内容</NButton>
            </div>
            <div class="max-h-260px overflow-auto rd-8px border border-slate-200/80 p-10px dark:border-white/10">
              <NCode
                :code="formattedInspectorJson"
                :language="isInspectorJson ? 'json' : 'text'"
                :hljs="hljs"
                word-wrap
              />
            </div>
          </div>

          <div v-if="inspectedRow">
            <div class="mb-6px text-12px font-600">整行字段清单</div>
            <NDescriptions :column="1" label-placement="left" bordered size="small">
              <NDescriptionsItem v-for="(val, key) in inspectedRow" :key="String(key)" :label="String(key)">
                <span class="break-all text-12px font-mono">
                  {{ val === null || val === undefined ? 'NULL' : val }}
                </span>
              </NDescriptionsItem>
            </NDescriptions>
          </div>
        </div>
      </NDrawerContent>
    </NDrawer>

    <!-- Phase 2：行内受控 DML Diff 预览与写变更单提交弹窗 -->
    <NModal v-model:show="dmlPreviewVisible" preset="card" title="行内受控数据变更预览（审批提交）" class="w-760px">
      <NSpin :show="dmlPreviewLoading">
        <div v-if="dmlPreview && !dmlPreview.allowed">
          <NAlert type="error" title="安全门禁拦截">{{ dmlPreview.denyReason }}</NAlert>
        </div>
        <div v-else-if="dmlPreview" class="flex flex-col gap-12px">
          <div class="flex flex-wrap items-center gap-8px text-12px">
            <NTag size="small" :bordered="false" type="info">目标表：{{ activeSingleTable }}</NTag>
            <NTag size="small" :bordered="false" type="warning">修改 {{ dmlPreview.updateCount }} 行</NTag>
            <NTag size="small" :bordered="false" type="error">删除 {{ dmlPreview.deleteCount }} 行</NTag>
            <NTag
              size="small"
              :bordered="false"
              :type="
                dmlPreview.riskLevel === 'HIGH' ? 'error' : dmlPreview.riskLevel === 'MEDIUM' ? 'warning' : 'success'
              "
            >
              风险等级：{{
                dmlPreview.riskLevel === 'HIGH' ? '高风险' : dmlPreview.riskLevel === 'MEDIUM' ? '中风险' : '低风险'
              }}
            </NTag>
            <NTag v-if="dmlPreview.lineageImpactCount > 0" size="small" :bordered="false" type="warning">
              血缘下游影响 {{ dmlPreview.lineageImpactCount }} 表
            </NTag>
          </div>

          <NAlert v-for="(w, i) in dmlPreview.warnings || []" :key="i" type="warning" :show-icon="false">
            {{ w }}
          </NAlert>

          <div class="overflow-hidden rd-8px border border-slate-200/80 dark:border-white/10">
            <SqlCodeEditor
              :model-value="dmlPreview.generatedSql || ''"
              :dialect="props.dialect"
              readonly
              min-height="150px"
              max-height="260px"
            />
          </div>

          <NInput
            v-model:value="dmlSubmitReason"
            size="small"
            placeholder="填写数据变更原因与依据（将随审批单永久留痕）..."
          />
        </div>
      </NSpin>
      <template #footer>
        <div class="flex justify-end gap-8px">
          <NButton size="small" @click="dmlPreviewVisible = false">取消</NButton>
          <NButton
            size="small"
            type="primary"
            :disabled="!dmlPreview?.allowed"
            :loading="dmlSubmitting"
            @click="handleSubmitDmlTicket"
          >
            确认提交写变更审批单
          </NButton>
        </div>
      </template>
    </NModal>
  </div>
</template>
