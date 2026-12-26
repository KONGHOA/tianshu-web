<script setup lang="ts">
import { computed, h, ref, watch } from 'vue';
import { NButton, NInput, NTag, NTooltip, useMessage } from 'naive-ui';
import type { DataTableColumns, DropdownOption } from 'naive-ui';
import hljs from 'highlight.js/lib/core';
import jsonLang from 'highlight.js/lib/languages/json';
import sqlLang from 'highlight.js/lib/languages/sql';
import IconCarbonAiLaunch from '~icons/carbon/ai-launch';
import IconCarbonChartBar from '~icons/carbon/chart-bar';
import IconCarbonChevronDown from '~icons/carbon/chevron-down';
import IconCarbonChevronLeft from '~icons/carbon/chevron-left';
import IconCarbonChevronRight from '~icons/carbon/chevron-right';
import IconCarbonClose from '~icons/carbon/close';
import IconCarbonCopy from '~icons/carbon/copy';
import IconCarbonDownload from '~icons/carbon/download';
import IconCarbonEdit from '~icons/carbon/edit';
import IconCarbonPinFilled from '~icons/carbon/pin-filled';
import IconCarbonPlayFilledAlt from '~icons/carbon/play-filled-alt';
import IconCarbonRenew from '~icons/carbon/renew';
import IconCarbonSettings from '~icons/carbon/settings';
import IconCarbonSql from '~icons/carbon/sql';
import IconCarbonTerminal from '~icons/carbon/terminal';
import IconCarbonWarningAlt from '~icons/carbon/warning-alt';
import { fetchPreviewInlineDml, fetchSubmitChangeTicket } from '@/service/api/workbench';
import SqlCodeEditor from '@/components/custom/sql-code-editor.vue';

defineOptions({
  name: 'WorkbenchResultPanel'
});

hljs.registerLanguage('json', jsonLang);
hljs.registerLanguage('sql', sqlLang);

export interface RowInspectPayload {
  row: Record<string, any>;
  colName: string;
  cellValue: any;
  rowIndex: number;
}

interface Props {
  mode?: 'sql' | 'table';
  results: Api.Workbench.StatementResult[];
  loading: boolean;
  canExecute?: boolean;
  canExport: boolean;
  exporting: boolean;
  canEdit?: boolean;
  canUseAi?: boolean;
  dsId?: CommonType.IdType | null;
  dbName?: string;
  schemaName?: string;
  tableName?: string;
  dialect?: string;
  whereClause?: string;
  orderByClause?: string;
  pageSize?: number;
  pageSizeOptions?: { label: string; value: number }[];
  codeMode?: Api.Workbench.CodeMode;
}

const props = withDefaults(defineProps<Props>(), {
  mode: 'sql',
  canExecute: false,
  canEdit: false,
  canUseAi: false,
  dsId: null,
  dbName: '',
  schemaName: '',
  tableName: '',
  dialect: 'postgresql',
  whereClause: '',
  orderByClause: '',
  pageSize: 200,
  pageSizeOptions: () => [
    { label: '50 行/页', value: 50 },
    { label: '200 行/页', value: 200 },
    { label: '500 行/页', value: 500 }
  ],
  codeMode: '0'
});

const emit = defineEmits<{
  (e: 'runCurrent'): void;
  (e: 'changePage', statementIndex: number, pageNum: number): void;
  (e: 'export', statement: Api.Workbench.StatementResult, format: Api.Workbench.ExportFormat): void;
  (e: 'openChanges'): void;
  (e: 'inspectRow', payload: RowInspectPayload): void;
  (e: 'aiDiagnose', sql: string, errorMsg: string): void;
  (e: 'openBi', sql: string): void;
  (e: 'refreshTable', whereClause: string, orderByClause: string, pageNum: number): void;
  (e: 'convertTableToSql', sql: string): void;
  (e: 'update:pageSize', size: number): void;
  (e: 'update:codeMode', codeMode: Api.Workbench.CodeMode): void;
}>();

const message = useMessage();
const activeTab = ref('0');
const filterKeyword = ref('');
const selectedColName = ref<string | null>(null);

// 表头元数据显隐开关
const showColTypes = ref(true);
const showColComments = ref(false);

// 结果集 Pin 固定
const pinnedResults = ref<Api.Workbench.StatementResult[]>([]);

// TableData 模式专属 WHERE / ORDER BY 快捷过滤输入
const localWhere = ref(props.whereClause || '');
const localOrderBy = ref(props.orderByClause || '');

watch(
  () => props.whereClause,
  v => {
    localWhere.value = v || '';
  }
);
watch(
  () => props.orderByClause,
  v => {
    localOrderBy.value = v || '';
  }
);

// 单元格右键菜单状态（8 格式复制与行操作）
const ctxMenuShow = ref(false);
const ctxMenuX = ref(0);
const ctxMenuY = ref(0);
const ctxRow = ref<Record<string, any> | null>(null);
const ctxRowIdx = ref(-1);
const ctxColName = ref('');

// 结果 Tab 右键 Pin 菜单
const tabMenuShow = ref(false);
const tabMenuX = ref(0);
const tabMenuY = ref(0);
const tabMenuKey = ref('');

// 行内受控数据编辑与 DML 变更单预览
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

const combinedResults = computed(() => {
  const pinnedList = pinnedResults.value.map((r, i) => ({
    key: `pin_${i}`,
    pinned: true,
    item: r
  }));
  const liveList = (props.results || []).map((r, i) => ({
    key: `live_${i}`,
    pinned: false,
    item: r
  }));
  return [...pinnedList, ...liveList];
});

watch(
  () => props.results,
  list => {
    if (list && list.length > 0) {
      activeTab.value = 'live_0';
      filterKeyword.value = '';
      selectedColName.value = null;
    } else if (pinnedResults.value.length > 0) {
      activeTab.value = 'pin_0';
    }
    resetEditState();
  }
);

const activeResult = computed<Api.Workbench.StatementResult | null>(() => {
  if (props.mode === 'table') {
    return props.results[0] || null;
  }
  if (activeTab.value === 'logs') return null;
  const hit = combinedResults.value.find(entry => entry.key === activeTab.value);
  return hit ? hit.item : combinedResults.value[0]?.item || null;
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

function openCellInspector(row: Record<string, any>, colName: string, rowIdx: number) {
  selectedColName.value = colName;
  emit('inspectRow', {
    row,
    colName,
    cellValue: row[colName],
    rowIndex: rowIdx
  });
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
    const beforeValues: Record<string, any> = {};
    for (const pkCol of activePkCols.value) pk[pkCol] = row[pkCol];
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
      title: `行内受控数据修改 · ${activeSingleTable.value} (${dmlPreview.value.updateCount}改/${dmlPreview.value.deleteCount}删)`,
      dsId: props.dsId,
      dbName: props.dbName || undefined,
      schemaName: props.schemaName || undefined,
      tableName: activeSingleTable.value,
      orgLayerCode: dmlPreview.value.orgLayerCode || '',
      sqlScript: dmlPreview.value.generatedSql,
      beforeAfterDiffJson: JSON.stringify(dmlPreview.value.diffRows || []),
      submitReason: dmlSubmitReason.value.trim() || '工作台受控行内编辑数据修订'
    });
    if (!error && data) {
      message.success(`已提交写变更审批单 ${data.ticketNo}，审批通过后将原子事务执行`);
      dmlPreviewVisible.value = false;
      resetEditState();
      emit('openChanges');
    }
  } finally {
    dmlSubmitting.value = false;
  }
}

function sqlLiteral(v: any): string {
  if (v === null || v === undefined) return 'NULL';
  if (typeof v === 'number' || typeof v === 'boolean') return String(v);
  return `'${String(v).replace(/'/g, "''")}'`;
}

function formatRowsAs(rows: Record<string, any>[], cols: Api.Workbench.ColumnHeader[], formatKey: string): string {
  const tableName = activeResult.value?.hitTables?.[0] || props.tableName || 'target_table';
  const colNames = cols.map(c => c.name);
  const pkCol = cols.find(c => c.primaryKey)?.name || colNames[0];

  if (formatKey === 'TSV') {
    return rows.map(r => colNames.map(c => String(r[c] ?? '')).join('\t')).join('\n');
  }
  if (formatKey === 'TSV_WITH_HEADER') {
    const header = colNames.join('\t');
    const body = rows.map(r => colNames.map(c => String(r[c] ?? '')).join('\t'));
    return [header, ...body].join('\n');
  }
  if (formatKey === 'JSON') {
    return JSON.stringify(rows, null, 2);
  }
  if (formatKey === 'MARKDOWN') {
    const header = `| ${colNames.join(' | ')} |`;
    const sep = `| ${colNames.map(() => '---').join(' | ')} |`;
    const body = rows.map(r => `| ${colNames.map(c => String(r[c] ?? '').replace(/\|/g, '\\|')).join(' | ')} |`);
    return [header, sep, ...body].join('\n');
  }
  if (formatKey === 'INSERT') {
    return rows
      .map(
        r =>
          `INSERT INTO ${tableName} (${colNames.join(', ')}) VALUES (${colNames.map(c => sqlLiteral(r[c])).join(', ')});`
      )
      .join('\n');
  }
  if (formatKey === 'UPDATE') {
    return rows
      .map(r => {
        const sets = colNames
          .filter(c => c !== pkCol)
          .map(c => `${c} = ${sqlLiteral(r[c])}`)
          .join(', ');
        return `UPDATE ${tableName} SET ${sets || `${pkCol} = ${sqlLiteral(r[pkCol])}`} WHERE ${pkCol} = ${sqlLiteral(r[pkCol])};`;
      })
      .join('\n');
  }
  if (formatKey === 'WHERE') {
    return rows.map(r => colNames.map(c => `${c} = ${sqlLiteral(r[c])}`).join(' AND ')).join('\nOR ');
  }
  const col = ctxColName.value || selectedColName.value || colNames[0];
  const uniq = Array.from(new Set(rows.map(r => r[col]).filter(v => v !== null && v !== undefined && v !== '')));
  return uniq.map(v => sqlLiteral(v)).join(', ');
}

async function copyText(text: string, tip: string) {
  try {
    await navigator.clipboard.writeText(text);
    message.success(tip);
  } catch {
    message.error('浏览器剪贴板写入受限，请改用离线导出');
  }
}

async function handleCopyFormat(key: string) {
  const res = activeResult.value;
  if (!res || !filteredRows.value.length) return;
  const output = formatRowsAs(filteredRows.value, res.columns || [], key);
  await copyText(output, `已复制 ${filteredRows.value.length} 行 (${key})`);
}

const cellContextMenuOptions = computed<DropdownOption[]>(() => {
  const opts: DropdownOption[] = [
    { label: '查看行详情（右侧检视）', key: 'inspect_row' },
    { label: '复制单元格值', key: 'copy_cell' },
    {
      label: '复制当前行为',
      key: 'copy_row_group',
      children: [
        { label: 'INSERT SQL', key: 'row_INSERT' },
        { label: 'UPDATE SQL', key: 'row_UPDATE' },
        { label: 'WHERE 条件', key: 'row_WHERE' },
        { label: 'SQL IN 值', key: 'row_IN' },
        { label: 'Tab 分隔 (TSV)', key: 'row_TSV' },
        { label: '表头 + 数据 (TSV)', key: 'row_TSV_WITH_HEADER' },
        { label: 'Markdown 表格', key: 'row_MARKDOWN' },
        { label: 'JSON 对象', key: 'row_JSON' }
      ]
    }
  ];
  if (editMode.value) {
    opts.push(
      { type: 'divider', key: 'div_edit' },
      { label: '当前格设为 NULL', key: 'set_null' },
      { label: '标记 / 取消删除整行', key: 'toggle_del_row' }
    );
  }
  return opts;
});

function openCellContextMenu(e: MouseEvent, row: Record<string, any>, colName: string, rowIdx: number) {
  e.preventDefault();
  e.stopPropagation();
  ctxRow.value = row;
  ctxColName.value = colName;
  ctxRowIdx.value = rowIdx;
  selectedColName.value = colName;
  ctxMenuX.value = e.clientX;
  ctxMenuY.value = e.clientY;
  ctxMenuShow.value = true;
}

async function handleCellContextSelect(key: string) {
  ctxMenuShow.value = false;
  const row = ctxRow.value;
  const col = ctxColName.value;
  const idx = ctxRowIdx.value;
  const res = activeResult.value;
  if (!row || !res) return;

  if (key === 'inspect_row') {
    openCellInspector(row, col, idx);
    return;
  }
  if (key === 'copy_cell') {
    const val = row[col];
    await copyText(val === null || val === undefined ? 'NULL' : String(val), `已复制字段 ${col}`);
    return;
  }
  if (key === 'set_null') {
    updateDirtyCell(idx, col, row[col], '');
    message.info(`已将第 ${idx + 1} 行 [${col}] 标记为空值`);
    return;
  }
  if (key === 'toggle_del_row') {
    toggleMarkRowDelete(idx);
    return;
  }
  if (key.startsWith('row_')) {
    const fmt = key.slice(4);
    const out = formatRowsAs([row], res.columns || [], fmt);
    await copyText(out, `已复制第 ${idx + 1} 行 (${fmt})`);
  }
}

function openResultTabMenu(e: MouseEvent, key: string) {
  e.preventDefault();
  tabMenuKey.value = key;
  tabMenuX.value = e.clientX;
  tabMenuY.value = e.clientY;
  tabMenuShow.value = true;
}

const tabContextMenuOptions = computed<DropdownOption[]>(() => {
  const isPinned = tabMenuKey.value.startsWith('pin_');
  return [{ label: isPinned ? '取消固定结果集' : '固定结果集（重跑不覆盖）', key: 'toggle_pin' }];
});

function handleResultTabMenuSelect(key: string) {
  tabMenuShow.value = false;
  if (key !== 'toggle_pin') return;
  const entry = combinedResults.value.find(x => x.key === tabMenuKey.value);
  if (!entry) return;
  if (entry.pinned) {
    const idx = Number(tabMenuKey.value.replace('pin_', ''));
    pinnedResults.value.splice(idx, 1);
    activeTab.value = combinedResults.value[0]?.key || 'logs';
    message.info('已取消固定该结果集');
  } else {
    pinnedResults.value = [...pinnedResults.value, entry.item].slice(-5);
    activeTab.value = `pin_${pinnedResults.value.length - 1}`;
    message.success('已固定该结果集，重跑查询不会覆盖');
  }
}

const copyOptions: DropdownOption[] = [
  { label: '复制表头 + 数据 (TSV)', key: 'TSV_WITH_HEADER' },
  { label: '复制纯数据 (TSV)', key: 'TSV' },
  { label: '复制为 JSON 数组', key: 'JSON' },
  { label: '复制为 INSERT SQL', key: 'INSERT' },
  { label: '复制为 UPDATE SQL', key: 'UPDATE' },
  { label: '复制为 WHERE 条件', key: 'WHERE' },
  { label: '复制为 Markdown 表格', key: 'MARKDOWN' },
  { label: '复制选中列为 SQL IN (...)', key: 'IN' }
];

const exportOptions: DropdownOption[] = [
  { label: 'CSV 表格 (.csv)', key: 'CSV' },
  { label: 'Excel 工作簿 (.xlsx)', key: 'XLSX' },
  { label: 'JSON 结构 (.json)', key: 'JSON' },
  { label: 'INSERT SQL 脚本 (.sql)', key: 'INSERT' },
  { label: 'Markdown 文档 (.md)', key: 'MARKDOWN' },
  { label: '标准数据交换压缩包 (.zip)', key: 'BCP_ZIP' }
];

const tableColumns = computed<DataTableColumns<Record<string, any>>>(() => {
  const res = activeResult.value;
  if (!res || !res.columns) return [];

  const cols: DataTableColumns<Record<string, any>> = [
    {
      title: '#',
      key: '__wb_rownum__',
      width: 46,
      fixed: 'left',
      align: 'right',
      render: (_row, idx) =>
        h(
          'span',
          {
            class: 'select-none text-11px text-slate-500 tabular-nums dark:text-slate-400'
          },
          String((res.pageNum - 1) * res.pageSize + idx + 1)
        )
    }
  ];

  if (editMode.value) {
    cols.push({
      title: '删',
      key: '__wb_edit_del__',
      width: 44,
      fixed: 'left',
      align: 'center',
      render: (_row, idx) => {
        const marked = deletedRowIndices.value.includes(idx);
        return h(
          NButton,
          {
            size: 'tiny',
            quaternary: !marked,
            type: marked ? 'error' : 'default',
            onClick: () => toggleMarkRowDelete(idx)
          },
          () => (marked ? '撤' : h(IconCarbonClose, { class: 'h-12px w-12px' }))
        );
      }
    });
  }

  for (const col of res.columns) {
    const isSelected = selectedColName.value === col.name;
    cols.push({
      key: col.name,
      width: Math.min(300, Math.max(132, (col.name.length + 5) * 11)),
      ellipsis: false,
      title: () =>
        h(
          'div',
          {
            class: `cursor-pointer select-none leading-tight ${isSelected ? 'text-blue-600 dark:text-sky-400' : ''}`,
            onClick: () => {
              selectedColName.value = selectedColName.value === col.name ? null : col.name;
            }
          },
          [
            h('div', { class: 'flex items-center gap-4px' }, [
              col.primaryKey
                ? h('span', { class: 'text-11px text-amber-700 font-700 dark:text-amber-400', title: '主键' }, 'PK')
                : null,
              h('span', { class: 'truncate text-12px font-600 text-slate-800 dark:text-slate-100' }, col.name),
              col.masked
                ? h(
                    NTooltip,
                    { trigger: 'hover' },
                    {
                      trigger: () =>
                        h(
                          'span',
                          { class: 'rd-3px bg-amber-500/15 px-3px text-11px text-amber-700 dark:text-amber-400' },
                          '脱'
                        ),
                      default: () => `已自动动态脱敏 (${col.maskStrategy || '安全脱敏'})`
                    }
                  )
                : null
            ]),
            showColTypes.value && col.dataType
              ? h(
                  'div',
                  { class: 'mt-1px truncate text-11px text-slate-500 uppercase font-mono dark:text-slate-400' },
                  col.dataType
                )
              : null,
            showColComments.value && col.comment
              ? h(
                  'div',
                  { class: 'mt-1px truncate text-11px text-slate-500 font-400 dark:text-slate-400' },
                  col.comment
                )
              : null
          ]
        ),
      render: (row, rowIdx) => {
        const isDeletedRow = deletedRowIndices.value.includes(rowIdx);
        const origVal = row[col.name];
        const dirtyVal = dirtyCells.value[rowIdx]?.[col.name];
        const hasDirty = dirtyVal !== undefined;

        if (editMode.value && !col.primaryKey && !col.masked && !isDeletedRow) {
          return h(NInput, {
            size: 'tiny',
            value: hasDirty ? dirtyVal : origVal === null || origVal === undefined ? '' : String(origVal),
            placeholder: origVal === null || origVal === undefined ? 'NULL' : '',
            class: hasDirty ? '!bg-amber-50 dark:!bg-amber-500/15' : '',
            onUpdateValue: (val: string) => updateDirtyCell(rowIdx, col.name, origVal, val)
          });
        }

        const isNull = origVal === null || origVal === undefined;
        const display = isNull ? 'NULL' : String(origVal);
        return h(
          'div',
          {
            class: `h-22px truncate font-mono text-12px leading-22px cursor-pointer ${
              isDeletedRow
                ? 'line-through text-rose-500 opacity-60'
                : isNull
                  ? 'italic text-slate-500 dark:text-slate-400'
                  : 'text-slate-800 dark:text-slate-200'
            }`,
            title: display.length > 36 ? display.slice(0, 400) : undefined,
            onClick: () => {
              selectedColName.value = col.name;
            },
            onDblclick: () => openCellInspector(row, col.name, rowIdx),
            onContextmenu: (e: MouseEvent) => openCellContextMenu(e, row, col.name, rowIdx)
          },
          display
        );
      }
    });
  }
  return cols;
});

const tableScrollX = computed(() => Math.max(700, tableColumns.value.length * 145));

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

function triggerTableRefresh(page = 1) {
  emit('refreshTable', localWhere.value.trim(), localOrderBy.value.trim(), page);
}

function copyAggregateSummary() {
  const agg = columnAggregate.value;
  if (!agg) return;
  const parts = [`列:${agg.col}`, `行:${agg.total}`, `非空:${agg.nonNull}`];
  if (agg.numericCount > 0) {
    parts.push(`求和:${agg.sum}`, `均值:${agg.avg}`, `最小:${agg.min}`, `最大:${agg.max}`);
  }
  copyText(parts.join(' | '), '已复制列聚合统计');
}
</script>

<template>
  <div class="wb-result-root h-full min-h-0 flex flex-col overflow-hidden bg-white dark:bg-[#1c1c1e]">
    <!-- TableData 专属顶栏：WHERE / ORDER BY 快捷筛选条（宽屏自然左聚、窄屏弹性自适应） -->
    <div
      v-if="mode === 'table'"
      class="h-36px flex shrink-0 items-center gap-6px overflow-hidden border-b border-slate-200/70 bg-slate-50/45 px-10px dark:border-white/8 dark:bg-[#18191d]"
    >
      <div class="max-w-360px min-w-92px flex flex-[1.2] items-center gap-5px">
        <span class="shrink-0 text-11px text-blue-700 font-600 font-mono dark:text-sky-400">WHERE</span>
        <NInput
          v-model:value="localWhere"
          size="tiny"
          clearable
          placeholder="status = '1'（回车）"
          class="min-w-0 flex-1"
          @keyup.enter="triggerTableRefresh(1)"
        />
      </div>
      <div class="max-w-220px min-w-88px flex flex-1 items-center gap-5px">
        <span class="shrink-0 text-11px text-indigo-700 font-600 font-mono dark:text-indigo-400">ORDER BY</span>
        <NInput
          v-model:value="localOrderBy"
          size="tiny"
          clearable
          placeholder="create_time DESC"
          class="min-w-0 flex-1"
          @keyup.enter="triggerTableRefresh(1)"
        />
      </div>
      <NButton size="tiny" type="primary" secondary class="shrink-0" @click="triggerTableRefresh(1)">筛选</NButton>
      <NButton
        v-if="localWhere || localOrderBy"
        size="tiny"
        quaternary
        class="shrink-0"
        @click="
          localWhere = '';
          localOrderBy = '';
          triggerTableRefresh(1);
        "
      >
        重置
      </NButton>
      <NTooltip trigger="hover">
        <template #trigger>
          <NButton
            size="tiny"
            quaternary
            class="shrink-0"
            @click="activeResult?.sql && emit('convertTableToSql', activeResult.sql)"
          >
            <template #icon>
              <IconCarbonSql class="h-14px w-14px" />
            </template>
            转 SQL
          </NButton>
        </template>
        将当前表查询转为可编辑 SQL 控制台标签页
      </NTooltip>
    </div>

    <!-- SQL 模式：32px 结果多标签栏 -->
    <div
      v-else-if="combinedResults.length > 0 || loading"
      class="h-32px flex shrink-0 items-center justify-between border-b border-slate-200/75 bg-slate-50/70 dark:border-white/8 dark:bg-[#18191d]"
    >
      <div class="wb-ide-scroll h-full flex items-center overflow-x-auto overflow-y-hidden">
        <button
          type="button"
          class="h-full inline-flex shrink-0 cursor-pointer items-center gap-5px border-r border-slate-200/75 border-b-0 border-l-0 border-t-2px px-10px text-11.5px transition-colors dark:border-r-white/8"
          :class="
            activeTab === 'logs'
              ? 'border-t-[#0e42d2] bg-white text-slate-900 font-600 dark:border-t-sky-400 dark:bg-[#1c1c1e] dark:text-slate-100'
              : 'border-t-transparent bg-transparent text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200'
          "
          @click="activeTab = 'logs'"
        >
          <IconCarbonTerminal class="h-13px w-13px" />
          <span>输出日志</span>
          <span class="text-10.5px text-slate-400 tabular-nums">({{ results.length }})</span>
        </button>

        <NTooltip v-for="entry in combinedResults" :key="entry.key" trigger="hover" :delay="400">
          <template #trigger>
            <button
              type="button"
              class="h-full inline-flex shrink-0 cursor-pointer items-center gap-5px border-r border-slate-200/75 border-b-0 border-l-0 border-t-2px px-10px text-11.5px transition-colors dark:border-r-white/8"
              :class="
                activeTab === entry.key
                  ? 'border-t-[#0e42d2] bg-white text-slate-900 font-600 dark:border-t-sky-400 dark:bg-[#1c1c1e] dark:text-slate-100'
                  : 'border-t-transparent bg-transparent text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200'
              "
              @click="activeTab = entry.key"
              @contextmenu="e => openResultTabMenu(e, entry.key)"
            >
              <IconCarbonPinFilled v-if="entry.pinned" class="h-12px w-12px text-amber-500" />
              <span>{{ entry.item.explain ? `计划 #${entry.item.index}` : `结果 #${entry.item.index}` }}</span>
              <span
                class="rd-4px px-4px text-10px tabular-nums"
                :class="
                  entry.item.status === 'SUCCESS'
                    ? 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-400'
                    : 'bg-rose-500/15 text-rose-600 dark:text-rose-400'
                "
              >
                {{
                  entry.item.status === 'SUCCESS'
                    ? `${entry.item.returnedRows}行`
                    : statusTagMeta(entry.item.status).label
                }}
              </span>
            </button>
          </template>
          <div class="max-w-380px whitespace-pre-wrap text-11px font-mono">{{ entry.item.sql }}</div>
        </NTooltip>
      </div>

      <div class="flex shrink-0 items-center px-6px">
        <NPopover trigger="click" placement="bottom-end">
          <template #trigger>
            <button type="button" class="res-icon-btn" title="结果网格列头设置" aria-label="结果网格设置">
              <IconCarbonSettings class="h-14px w-14px" />
            </button>
          </template>
          <div class="flex flex-col gap-6px text-12px">
            <NCheckbox v-model:checked="showColTypes">表头显示字段类型</NCheckbox>
            <NCheckbox v-model:checked="showColComments">表头显示字段注释</NCheckbox>
          </div>
        </NPopover>
      </div>
    </div>

    <!-- 空态提示（带视觉锚点、AA 对比度与一键运行引导动作） -->
    <div
      v-if="!loading && combinedResults.length === 0"
      class="flex-center flex-1 flex-col gap-10px p-20px text-center"
    >
      <div
        class="h-38px w-38px flex items-center justify-center rd-10px border border-slate-200/80 bg-slate-50 text-slate-500 dark:border-white/10 dark:bg-white/5 dark:text-slate-400"
      >
        <IconCarbonSql class="h-20px w-20px" />
      </div>
      <div class="flex flex-col gap-4px">
        <div class="text-13px text-slate-700 font-600 dark:text-slate-200">尚未执行查询</div>
        <div class="text-12px text-slate-500 dark:text-slate-400">
          按
          <span
            class="rd-4px border border-slate-200/90 bg-slate-50 px-5px py-1px text-11px text-slate-700 font-mono dark:border-white/10 dark:bg-white/8 dark:text-slate-200"
          >
            Ctrl / Cmd + Enter
          </span>
          运行当前语句，或双击左侧任意物理表直看数据
        </div>
      </div>
      <button
        v-if="mode === 'sql' && canExecute"
        type="button"
        class="mt-2px h-28px inline-flex cursor-pointer items-center gap-5px rd-6px border-none bg-[#0e42d2] px-12px text-12px text-white font-500 transition-opacity hover:opacity-90 dark:bg-[#2563eb]"
        @click="emit('runCurrent')"
      >
        <IconCarbonPlayFilledAlt class="h-12px w-12px" />
        <span>运行当前 SQL</span>
      </button>
    </div>

    <NSpin v-else :show="loading" class="min-h-0 flex-1" content-class="h-full min-h-0 flex flex-col">
      <!-- A. 输出日志视图 -->
      <div v-if="mode === 'sql' && activeTab === 'logs'" class="wb-ide-scroll min-h-0 flex-1 overflow-y-auto p-12px">
        <div class="flex flex-col gap-8px">
          <div
            v-for="item in results"
            :key="item.index"
            class="rd-8px border border-slate-200/75 bg-slate-50/70 p-10px text-12px dark:border-white/8 dark:bg-[#18191d]"
          >
            <div class="flex flex-wrap items-center justify-between gap-8px">
              <div class="flex items-center gap-6px">
                <button
                  type="button"
                  class="cursor-pointer border-none bg-transparent p-0 text-12px text-blue-600 font-600 hover:underline dark:text-sky-400"
                  @click="activeTab = `live_${item.index - 1}`"
                >
                  语句 #{{ item.index }}
                </button>
                <NTag size="tiny" :bordered="false" :type="statusTagMeta(item.status).type">
                  {{ statusTagMeta(item.status).label }}
                </NTag>
                <span class="text-11px text-slate-500 tabular-nums dark:text-slate-400">
                  {{ item.durationMs }}ms · {{ item.returnedRows }} 行
                </span>
              </div>
              <div class="flex items-center gap-6px">
                <span v-if="item.hitTables?.length" class="text-11px text-slate-500 dark:text-slate-400">
                  命中表：{{ item.hitTables.join(', ') }}
                </span>
                <NButton
                  v-if="canUseAi && (item.status === 'FAILED' || item.status === 'BLOCKED')"
                  size="tiny"
                  type="info"
                  secondary
                  @click="emit('aiDiagnose', item.sql, item.message)"
                >
                  <template #icon>
                    <IconCarbonAiLaunch class="h-13px w-13px" />
                  </template>
                  AI 诊断
                </NButton>
              </div>
            </div>
            <div v-if="item.message" class="mt-4px text-12px text-slate-700 dark:text-slate-200">
              {{ item.message }}
            </div>
            <div
              v-if="item.warnings?.length"
              class="mt-4px flex flex-col gap-2px text-11.5px text-amber-700 dark:text-amber-400"
            >
              <div v-for="(w, wIdx) in item.warnings" :key="wIdx" class="flex items-center gap-4px">
                <IconCarbonWarningAlt class="h-13px w-13px shrink-0" />
                <span>{{ w }}</span>
              </div>
            </div>
            <pre
              class="mb-0 mt-6px overflow-x-auto rd-6px bg-white p-8px text-11px text-slate-700 font-mono dark:bg-[#1c1c1e] dark:text-slate-300"
              >{{ item.sql }}</pre
            >
          </div>
        </div>
      </div>

      <!-- B. 活跃结果集 -->
      <div v-else-if="activeResult" class="min-h-0 flex-1 flex flex-col">
        <!-- 34px 紧凑结果工具栏 -->
        <div
          v-if="activeResult.status === 'SUCCESS'"
          class="wb-ide-scroll h-34px flex shrink-0 items-center justify-between gap-6px overflow-x-auto overflow-y-hidden border-b border-slate-200/75 bg-white px-8px whitespace-nowrap dark:border-white/8 dark:bg-[#1c1c1e]"
        >
          <div class="flex shrink-0 items-center gap-2px">
            <template v-if="!activeResult.explain">
              <button
                type="button"
                class="res-icon-btn"
                :disabled="activeResult.pageNum <= 1"
                title="上一页"
                aria-label="上一页"
                @click="
                  mode === 'table'
                    ? triggerTableRefresh(activeResult.pageNum - 1)
                    : emit('changePage', activeResult.index, activeResult.pageNum - 1)
                "
              >
                <IconCarbonChevronLeft class="h-14px w-14px" />
              </button>
              <span class="px-2px text-11.5px text-slate-600 tabular-nums dark:text-slate-300">
                {{ activeResult.pageNum }}页
              </span>
              <button
                type="button"
                class="res-icon-btn"
                :disabled="!activeResult.hasMore"
                title="下一页"
                aria-label="下一页"
                @click="
                  mode === 'table'
                    ? triggerTableRefresh(activeResult.pageNum + 1)
                    : emit('changePage', activeResult.index, activeResult.pageNum + 1)
                "
              >
                <IconCarbonChevronRight class="h-14px w-14px" />
              </button>
              <button
                v-if="mode === 'table'"
                type="button"
                class="res-icon-btn"
                title="刷新当前页"
                aria-label="刷新当前页"
                @click="triggerTableRefresh(activeResult.pageNum)"
              >
                <IconCarbonRenew class="h-13px w-13px" />
              </button>
              <span class="mx-2px h-14px w-1px bg-slate-200 dark:bg-white/10" />
            </template>

            <NInput v-model:value="filterKeyword" size="tiny" clearable placeholder="快筛..." class="!w-74px" />

            <NPopover v-if="mode === 'table'" trigger="click" placement="bottom-start">
              <template #trigger>
                <button
                  type="button"
                  class="h-24px inline-flex shrink-0 cursor-pointer items-center gap-3px rd-6px border-none bg-transparent px-4px text-11.5px text-slate-600 hover:bg-black/5 dark:text-slate-300 dark:hover:bg-white/8"
                >
                  <span>{{ pageSize }}行</span>
                  <span class="text-slate-400">·</span>
                  <span>{{ codeMode === '1' ? '中文名' : codeMode === '2' ? '原码/中文' : '原码' }}</span>
                  <IconCarbonChevronDown class="h-12px w-12px text-slate-400" />
                </button>
              </template>
              <div class="w-190px flex flex-col gap-8px text-12px">
                <div class="flex items-center justify-between gap-8px">
                  <span class="shrink-0 text-slate-500">每页条数</span>
                  <NSelect
                    :value="pageSize"
                    size="tiny"
                    class="!w-110px"
                    :options="pageSizeOptions"
                    @update:value="v => emit('update:pageSize', v)"
                  />
                </div>
                <div class="flex items-center justify-between gap-8px">
                  <span class="shrink-0 text-slate-500">码值显示</span>
                  <NSelect
                    :value="codeMode"
                    size="tiny"
                    class="!w-110px"
                    :options="[
                      { label: '原码', value: '0' },
                      { label: '中文名', value: '1' },
                      { label: '原码/中文', value: '2' }
                    ]"
                    @update:value="v => emit('update:codeMode', v)"
                  />
                </div>
              </div>
            </NPopover>
          </div>

          <!-- 右侧：受控编辑 + BI + 复制 + 导出（图标化克制排布，确保窄屏三栏同开 0 裁剪） -->
          <div class="flex shrink-0 items-center gap-2px">
            <template v-if="canStartInlineEdit">
              <NButton v-if="!editMode" size="tiny" type="warning" quaternary @click="editMode = true">
                <template #icon>
                  <IconCarbonEdit class="h-13px w-13px" />
                </template>
                受控编辑
              </NButton>
              <template v-else>
                <NButton size="tiny" type="primary" :disabled="pendingEditCount === 0" @click="handlePreviewInlineDml">
                  提交变更单 ({{ pendingEditCount }})
                </NButton>
                <NButton size="tiny" quaternary @click="resetEditState">退出</NButton>
              </template>
            </template>

            <span class="mx-2px h-14px w-1px bg-slate-200 dark:bg-white/10" />

            <NTooltip v-if="!activeResult.explain" trigger="hover">
              <template #trigger>
                <button
                  type="button"
                  class="res-icon-btn"
                  aria-label="前往自助 BI 看板可视化"
                  @click="emit('openBi', activeResult.sql)"
                >
                  <IconCarbonChartBar class="h-15px w-15px" />
                </button>
              </template>
              携带当前 SQL 前往自助 BI 看板可视化分析
            </NTooltip>

            <NDropdown trigger="click" :options="copyOptions" @select="handleCopyFormat">
              <button
                type="button"
                class="res-icon-btn"
                title="多格式复制结果（TSV / JSON / INSERT / Markdown / IN）"
                aria-label="多格式复制结果"
              >
                <IconCarbonCopy class="h-15px w-15px" />
              </button>
            </NDropdown>

            <NDropdown
              v-if="canExport && !activeResult.explain"
              trigger="click"
              :options="exportOptions"
              @select="handleExportSelect"
            >
              <button
                type="button"
                class="res-icon-btn text-blue-600 dark:text-sky-400"
                :disabled="exporting"
                title="离线合规导出（CSV / XLSX / JSON / SQL / Markdown / BCP）"
                aria-label="离线合规导出"
              >
                <IconCarbonDownload class="h-15px w-15px" />
              </button>
            </NDropdown>
          </div>
        </div>

        <!-- 拦截或报错告警态 -->
        <div v-if="activeResult.status !== 'SUCCESS'" class="p-14px">
          <NAlert
            :type="activeResult.status === 'CANCELLED' ? 'warning' : 'error'"
            :title="statusTagMeta(activeResult.status).label"
          >
            <div class="flex flex-wrap items-center justify-between gap-8px">
              <span>{{ activeResult.message }}</span>
              <NButton
                v-if="canUseAi && activeResult.status !== 'CANCELLED'"
                size="tiny"
                type="info"
                secondary
                @click="emit('aiDiagnose', activeResult.sql, activeResult.message)"
              >
                <template #icon>
                  <IconCarbonAiLaunch class="h-13px w-13px" />
                </template>
                AI 报错诊断
              </NButton>
            </div>
          </NAlert>
        </div>

        <!-- flex-height 28px 高密度虚拟结果网格（macOS 风格：极细横线 + 轻斑马纹，去掉数据区沉重竖格线） -->
        <div v-else class="wb-dense-grid min-h-0 flex-1 overflow-hidden">
          <NDataTable
            size="small"
            striped
            flex-height
            :bordered="false"
            :single-line="true"
            :columns="tableColumns"
            :data="filteredRows"
            :virtual-scroll="filteredRows.length > 80"
            :scroll-x="tableScrollX"
            class="h-full"
          />
        </div>

        <!-- 28px 整合式底部状态栏 -->
        <div
          class="h-28px flex shrink-0 items-center justify-between gap-8px overflow-hidden border-t border-slate-200/75 bg-slate-50/70 px-12px text-11px whitespace-nowrap tabular-nums dark:border-white/8 dark:bg-[#18191d]"
        >
          <div class="min-w-0 flex items-center gap-6px overflow-hidden">
            <span class="shrink-0 text-slate-600 dark:text-slate-300">{{ activeResult.durationMs }} ms</span>
            <span class="shrink-0 text-slate-600 dark:text-slate-300">
              {{ filteredRows.length }} / {{ activeResult.returnedRows }} 行
            </span>
            <NTag v-if="activeResult.maxSensitivityLevel" size="tiny" :bordered="false" type="info" class="shrink-0">
              密级 {{ activeResult.maxSensitivityLevel }}
            </NTag>
            <NTag
              v-if="activeResult.maskedColumns?.length"
              size="tiny"
              :bordered="false"
              type="warning"
              class="shrink-0"
            >
              脱敏 {{ activeResult.maskedColumns.length }} 列
            </NTag>
            <NTag v-if="activeResult.prunedColumns?.length" size="tiny" :bordered="false" type="error" class="shrink-0">
              裁剪 {{ activeResult.prunedColumns.length }} 列
            </NTag>
            <span v-if="activeResult.watermarkApplied" class="shrink-0 text-emerald-700 dark:text-emerald-400">
              隐形水印
            </span>
          </div>

          <div
            v-if="columnAggregate"
            class="flex shrink-0 cursor-pointer items-center gap-10px text-slate-700 hover:text-blue-600 dark:text-slate-200 dark:hover:text-sky-400"
            title="点击复制列统计指标"
            @click="copyAggregateSummary"
          >
            <span class="font-600">[{{ columnAggregate.col }}]</span>
            <span>计数 {{ columnAggregate.nonNull }}/{{ columnAggregate.total }}</span>
            <template v-if="columnAggregate.numericCount > 0">
              <span>求和 {{ columnAggregate.sum }}</span>
              <span>均值 {{ columnAggregate.avg }}</span>
              <span>最小 {{ columnAggregate.min }}</span>
              <span>最大 {{ columnAggregate.max }}</span>
            </template>
          </div>
          <div v-else class="shrink-0 text-11px text-slate-500 dark:text-slate-400">双击行详情 · 右键 8 格式复制</div>
        </div>
      </div>
    </NSpin>

    <!-- 单元格右键上下文菜单 -->
    <NDropdown
      placement="bottom-start"
      trigger="manual"
      :x="ctxMenuX"
      :y="ctxMenuY"
      :options="cellContextMenuOptions"
      :show="ctxMenuShow"
      :on-clickoutside="() => (ctxMenuShow = false)"
      @select="handleCellContextSelect"
    />

    <!-- 结果 Tab 右键固定菜单 -->
    <NDropdown
      placement="bottom-start"
      trigger="manual"
      :x="tabMenuX"
      :y="tabMenuY"
      :options="tabContextMenuOptions"
      :show="tabMenuShow"
      :on-clickoutside="() => (tabMenuShow = false)"
      @select="handleResultTabMenuSelect"
    />

    <!-- 行内受控 DML Diff 预览与写变更单提交弹窗 -->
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

<style scoped>
.res-icon-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 26px;
  height: 26px;
  border-radius: 6px;
  border: none;
  background: transparent;
  color: #64748b;
  cursor: pointer;
  transition: all 0.15s ease;
}

.res-icon-btn:hover:not(:disabled) {
  background-color: rgba(148, 163, 184, 0.16);
  color: #0e42d2;
}

.res-icon-btn:disabled {
  opacity: 0.38;
  cursor: not-allowed;
}

.wb-dense-grid :deep(.n-data-table-wrapper) {
  border-radius: 0;
  border-left: none;
  border-right: none;
  border-top: none;
}

.wb-dense-grid :deep(.n-data-table-th) {
  padding: 6px 10px;
}

.wb-dense-grid :deep(.n-data-table-th:not(:last-child)) {
  border-right: 1px solid rgba(148, 163, 184, 0.18);
}

.wb-dense-grid :deep(.n-data-table-td) {
  padding: 3px 10px;
  height: 29px;
}

.wb-dense-grid :deep(.n-scrollbar-rail) {
  --n-scrollbar-width: 5px;
  --n-scrollbar-height: 5px;
}

.wb-ide-scroll {
  scrollbar-width: thin;
  scrollbar-color: transparent transparent;
}

.wb-ide-scroll:hover {
  scrollbar-color: rgba(100, 116, 139, 0.28) transparent;
}

.wb-ide-scroll::-webkit-scrollbar {
  width: 6px;
  height: 6px;
}

.wb-ide-scroll::-webkit-scrollbar-thumb {
  background: transparent;
  border-radius: 999px;
}

.wb-ide-scroll:hover::-webkit-scrollbar-thumb {
  background: rgba(148, 163, 184, 0.35);
}
</style>
