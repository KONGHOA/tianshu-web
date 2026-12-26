<script setup lang="ts">
import { computed, h, ref, watch } from 'vue';
import { NButton, NInput, NTag, NTooltip, useMessage } from 'naive-ui';
import type { DataTableColumns, DropdownOption } from 'naive-ui';
import hljs from 'highlight.js/lib/core';
import jsonLang from 'highlight.js/lib/languages/json';
import sqlLang from 'highlight.js/lib/languages/sql';
import IconLucideArrowDown from '~icons/lucide/arrow-down';
import IconLucideArrowLeftRight from '~icons/lucide/arrow-left-right';
import IconLucideArrowUp from '~icons/lucide/arrow-up';
import IconLucideArrowUpDown from '~icons/lucide/arrow-up-down';
import IconLucideBarChart3 from '~icons/lucide/bar-chart-3';
import IconLucideChevronDown from '~icons/lucide/chevron-down';
import IconLucideChevronLeft from '~icons/lucide/chevron-left';
import IconLucideChevronRight from '~icons/lucide/chevron-right';
import IconLucideClock from '~icons/lucide/clock';
import IconLucideColumns3 from '~icons/lucide/columns-3';
import IconLucideCopy from '~icons/lucide/copy';
import IconLucideDownload from '~icons/lucide/download';
import IconLucideFileTerminal from '~icons/lucide/file-terminal';
import IconLucideListFilter from '~icons/lucide/list-filter';
import IconLucidePencilLine from '~icons/lucide/pencil-line';
import IconLucidePin from '~icons/lucide/pin';
import IconLucidePlay from '~icons/lucide/play';
import IconLucideRefreshCw from '~icons/lucide/refresh-cw';
import IconLucideSlidersHorizontal from '~icons/lucide/sliders-horizontal';
import IconLucideSparkles from '~icons/lucide/sparkles';
import IconLucideTerminal from '~icons/lucide/terminal';
import IconLucideTriangleAlert from '~icons/lucide/triangle-alert';
import IconLucideX from '~icons/lucide/x';
import { fetchPreviewInlineDml, fetchSubmitChangeTicket } from '@/service/api/workbench';
import SqlCodeEditor from '@/components/custom/sql-code-editor.vue';
import {
  applyColumnFilters,
  composeWhereClause,
  describeColumnFilter,
  extractDistinctValues,
  formatSqlLiteral,
  getDefaultFilterOperator,
  getFilterOperatorsForType,
  loadGridHeaderPrefs,
  parseOrderByClause,
  quoteSqlIdent,
  resolveColumnHeaderDisplay,
  saveGridHeaderPrefs,
  serializeOrderByClause,
  sortResultRows,
  toggleSortRules
} from '../result-grid-ops';
import type {
  ColumnFilterOperator,
  ColumnFilterRule,
  ColumnSortRule,
  GridHeaderDisplayPrefs,
  GridHeaderLabelMode
} from '../result-grid-ops';
import { formatSnapshotClock } from '../result-snapshot';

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
  snapshotRestoredAt?: number | null;
  snapshotSkippedLevel?: string;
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
  codeMode: '0',
  snapshotRestoredAt: null,
  snapshotSkippedLevel: ''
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

// 表头显示偏好（全局 localStorage 持久化，SQL 与双击看表模式共用）、转置视图与列显隐控制
const headerPrefs = ref<GridHeaderDisplayPrefs>(loadGridHeaderPrefs());
const transposeMode = ref(false);
const hiddenColumns = ref<string[]>([]);
const colPickerKeyword = ref('');
const TRANSPOSE_ROW_LIMIT = 30;

function updateHeaderLabelMode(mode: GridHeaderLabelMode) {
  headerPrefs.value = { ...headerPrefs.value, labelMode: mode };
  saveGridHeaderPrefs(headerPrefs.value);
}

function updateHeaderShowType(checked: boolean) {
  headerPrefs.value = { ...headerPrefs.value, showType: checked };
  saveGridHeaderPrefs(headerPrefs.value);
}

// 结果集 Pin 固定
const pinnedResults = ref<Api.Workbench.StatementResult[]>([]);

// TableData 模式专属 WHERE / ORDER BY 快捷过滤输入
const localWhere = ref(props.whereClause || '');
const localOrderBy = ref(props.orderByClause || '');
const manualBaseWhere = ref(props.whereClause || '');
const lastComposedWhere = ref('');

// DataGrip 风格单列排序与单列筛选状态（TableData 同步数据库查询，SQL 模式 0ms 内存执行）
const columnSortRules = ref<ColumnSortRule[]>(
  props.mode === 'table' ? parseOrderByClause(props.orderByClause || '') : []
);
const columnFilters = ref<Record<string, ColumnFilterRule>>({});

// 共享列筛选浮层状态（单实例按需定位，避免宽表渲染 50+ Popover 节点）
const filterPopoverCol = ref<Api.Workbench.ColumnHeader | null>(null);
const filterPopoverX = ref(0);
const filterPopoverY = ref(0);
const filterDraftMode = ref<'condition' | 'values'>('condition');
const filterDraftOp = ref<ColumnFilterOperator>('contains');
const filterDraftVal = ref('');
const filterDraftValTo = ref('');
const filterDraftSelectedValues = ref<(string | null)[]>([]);
const filterValueSearch = ref('');

watch(
  () => props.whereClause,
  v => {
    const next = v || '';
    localWhere.value = next;
    if (next !== lastComposedWhere.value) {
      manualBaseWhere.value = next;
      if (!next) {
        columnFilters.value = {};
      }
    }
  }
);
watch(
  () => props.orderByClause,
  v => {
    const next = v || '';
    localOrderBy.value = next;
    if (props.mode === 'table') {
      columnSortRules.value = parseOrderByClause(next);
    }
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
      if (props.mode === 'sql') {
        columnSortRules.value = [];
        columnFilters.value = {};
      }
    } else if (pinnedResults.value.length > 0) {
      activeTab.value = 'pin_0';
    }
    filterPopoverCol.value = null;
    resetEditState();
  }
);

watch(activeTab, () => {
  if (props.mode === 'sql') {
    columnSortRules.value = [];
    columnFilters.value = {};
  }
  filterPopoverCol.value = null;
});

const activeResult = computed<Api.Workbench.StatementResult | null>(() => {
  if (props.mode === 'table') {
    return props.results[0] || null;
  }
  if (activeTab.value === 'logs') return null;
  const hit = combinedResults.value.find(entry => entry.key === activeTab.value);
  return hit ? hit.item : combinedResults.value[0]?.item || null;
});

const activeColumnFilterList = computed<ColumnFilterRule[]>(() => Object.values(columnFilters.value));

const columnTypeMap = computed<Record<string, string>>(() => {
  const map: Record<string, string> = {};
  for (const col of activeResult.value?.columns || []) {
    map[col.name] = col.dataType || '';
  }
  return map;
});

const filteredRows = computed(() => {
  const res = activeResult.value;
  if (!res || !res.rows) return [];
  let rows = res.rows;

  // SQL 模式走 0ms 内存多列筛选与排序；TableData 模式由数据库全表执行 WHERE/ORDER BY
  if (props.mode === 'sql') {
    if (activeColumnFilterList.value.length > 0) {
      rows = applyColumnFilters(rows, activeColumnFilterList.value);
    }
    if (columnSortRules.value.length > 0) {
      rows = sortResultRows(rows, columnSortRules.value, columnTypeMap.value);
    }
  }

  const kw = filterKeyword.value.trim().toLowerCase();
  if (!kw) return rows;
  return rows.filter(row =>
    Object.values(row).some(v => v !== null && v !== undefined && String(v).toLowerCase().includes(kw))
  );
});

const filterPopoverOperators = computed(() => getFilterOperatorsForType(filterPopoverCol.value?.dataType));

const filterPopoverDistinctValues = computed(() => {
  const col = filterPopoverCol.value;
  const res = activeResult.value;
  if (!col || !res?.rows?.length) return [];
  const list = extractDistinctValues(res.rows, col.name, 80);
  const kw = filterValueSearch.value.trim().toLowerCase();
  if (!kw) return list;
  return list.filter(item => item.label.toLowerCase().includes(kw));
});

const snapshotClockLabel = computed(() =>
  props.snapshotRestoredAt ? formatSnapshotClock(props.snapshotRestoredAt) : ''
);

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
  return formatSqlLiteral(v);
}

function safeSqlIdent(name: string): string {
  return quoteSqlIdent(name, props.dialect);
}

function appendWhereCondition(expr: string) {
  const cur = localWhere.value.trim();
  if (!cur) {
    localWhere.value = expr;
  } else {
    const wrapped = /\s+or\s+/i.test(cur) ? `(${cur})` : cur;
    localWhere.value = `${wrapped} AND ${expr}`;
  }
  manualBaseWhere.value = localWhere.value;
  lastComposedWhere.value = '';
  triggerTableRefresh(1);
  message.success(`已追加筛选条件：${expr}`);
}

function handleColumnSortClick(colName: string, multi = false) {
  const next = toggleSortRules(columnSortRules.value, colName, multi);
  columnSortRules.value = next;
  if (props.mode === 'table') {
    localOrderBy.value = serializeOrderByClause(next, props.dialect);
    triggerTableRefresh(1);
  }
}

function applyQuickColumnSort(colName: string, dir: 'asc' | 'desc') {
  const next: ColumnSortRule[] = [{ col: colName, dir }];
  columnSortRules.value = next;
  if (props.mode === 'table') {
    localOrderBy.value = serializeOrderByClause(next, props.dialect);
    triggerTableRefresh(1);
  }
  filterPopoverCol.value = null;
}

function openColumnFilterPopover(e: MouseEvent, col: Api.Workbench.ColumnHeader) {
  e.stopPropagation();
  if (filterPopoverCol.value?.name === col.name) {
    filterPopoverCol.value = null;
    return;
  }
  const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
  filterPopoverX.value = Math.min(window.innerWidth - 296, Math.max(12, rect.left));
  filterPopoverY.value = rect.bottom + 6;
  filterPopoverCol.value = col;
  filterValueSearch.value = '';

  const existing = columnFilters.value[col.name];
  if (existing) {
    if (existing.operator === 'in') {
      filterDraftMode.value = 'values';
      filterDraftOp.value = getDefaultFilterOperator(col.dataType);
      filterDraftVal.value = '';
      filterDraftValTo.value = '';
      filterDraftSelectedValues.value = [...(existing.values || [])];
    } else {
      filterDraftMode.value = 'condition';
      filterDraftOp.value = existing.operator;
      filterDraftVal.value = existing.value || '';
      filterDraftValTo.value = existing.valueTo || '';
      filterDraftSelectedValues.value = [];
    }
  } else {
    filterDraftMode.value = 'condition';
    filterDraftOp.value = getDefaultFilterOperator(col.dataType);
    filterDraftVal.value = '';
    filterDraftValTo.value = '';
    filterDraftSelectedValues.value = [];
  }
}

function handleFilterPopoverClickOutside(e: MouseEvent) {
  const target = e.target as HTMLElement | null;
  if (target?.closest('.n-base-select-menu') || target?.closest('.wb-col-filter-trigger')) {
    return;
  }
  filterPopoverCol.value = null;
}

function toggleDistinctFilterValue(val: string | null, checked: boolean) {
  filterDraftMode.value = 'values';
  const cur = filterDraftSelectedValues.value;
  if (checked) {
    if (!cur.includes(val)) {
      filterDraftSelectedValues.value = [...cur, val];
    }
  } else {
    filterDraftSelectedValues.value = cur.filter(v => v !== val);
  }
}

function syncTableModeFiltersAndRefresh() {
  const composed = composeWhereClause(manualBaseWhere.value, Object.values(columnFilters.value), props.dialect);
  lastComposedWhere.value = composed;
  localWhere.value = composed;
  triggerTableRefresh(1);
}

function applyActiveColumnFilter() {
  const col = filterPopoverCol.value;
  if (!col) return;

  let rule: ColumnFilterRule | null = null;
  if (filterDraftMode.value === 'values' && filterDraftSelectedValues.value.length > 0) {
    rule = {
      col: col.name,
      operator: 'in',
      values: [...filterDraftSelectedValues.value],
      dataType: col.dataType
    };
  } else if (filterDraftOp.value === 'is_null' || filterDraftOp.value === 'is_not_null') {
    rule = {
      col: col.name,
      operator: filterDraftOp.value,
      dataType: col.dataType
    };
  } else if (filterDraftOp.value === 'between') {
    if (filterDraftVal.value.trim() || filterDraftValTo.value.trim()) {
      rule = {
        col: col.name,
        operator: 'between',
        value: filterDraftVal.value.trim(),
        valueTo: filterDraftValTo.value.trim(),
        dataType: col.dataType
      };
    }
  } else if (filterDraftVal.value.trim()) {
    rule = {
      col: col.name,
      operator: filterDraftOp.value,
      value: filterDraftVal.value.trim(),
      dataType: col.dataType
    };
  }

  if (rule) {
    columnFilters.value = { ...columnFilters.value, [col.name]: rule };
  } else {
    columnFilters.value = Object.fromEntries(Object.entries(columnFilters.value).filter(([k]) => k !== col.name));
  }
  filterPopoverCol.value = null;

  if (props.mode === 'table') {
    syncTableModeFiltersAndRefresh();
  }
}

function clearSingleColumnFilter(colName: string) {
  if (!columnFilters.value[colName]) {
    filterPopoverCol.value = null;
    return;
  }
  columnFilters.value = Object.fromEntries(Object.entries(columnFilters.value).filter(([k]) => k !== colName));
  filterPopoverCol.value = null;

  if (props.mode === 'table') {
    syncTableModeFiltersAndRefresh();
  }
}

function clearAllColumnFilters() {
  columnFilters.value = {};
  if (props.mode === 'table') {
    syncTableModeFiltersAndRefresh();
  }
}

function clearAllColumnSorts() {
  columnSortRules.value = [];
  if (props.mode === 'table') {
    localOrderBy.value = '';
    triggerTableRefresh(1);
  }
}

function handleManualTableFilterSubmit() {
  manualBaseWhere.value = localWhere.value.trim();
  lastComposedWhere.value = '';
  if (!manualBaseWhere.value) {
    columnFilters.value = {};
  }
  columnSortRules.value = parseOrderByClause(localOrderBy.value);
  triggerTableRefresh(1);
}

function handleResetTableQueryBar() {
  localWhere.value = '';
  localOrderBy.value = '';
  manualBaseWhere.value = '';
  lastComposedWhere.value = '';
  columnFilters.value = {};
  columnSortRules.value = [];
  triggerTableRefresh(1);
}

const visibleResultColumns = computed<Api.Workbench.ColumnHeader[]>(() => {
  const cols = activeResult.value?.columns || [];
  if (hiddenColumns.value.length === 0) return cols;
  const hiddenSet = new Set(hiddenColumns.value);
  const kept = cols.filter(c => !hiddenSet.has(c.name));
  return kept.length > 0 ? kept : cols;
});

const filteredPickerColumns = computed(() => {
  const cols = activeResult.value?.columns || [];
  const kw = colPickerKeyword.value.trim().toLowerCase();
  if (!kw) return cols;
  return cols.filter(c => c.name.toLowerCase().includes(kw) || (c.comment || '').toLowerCase().includes(kw));
});

watch(
  () => activeResult.value?.columns,
  cols => {
    if (!cols || cols.length === 0) {
      hiddenColumns.value = [];
      return;
    }
    const validNames = new Set(cols.map(c => c.name));
    hiddenColumns.value = hiddenColumns.value.filter(name => validNames.has(name));
  }
);

function toggleColumnVisible(colName: string, visible: boolean) {
  const allCols = activeResult.value?.columns || [];
  if (visible) {
    hiddenColumns.value = hiddenColumns.value.filter(n => n !== colName);
    return;
  }
  if (allCols.length - hiddenColumns.value.length <= 1) {
    message.warning('至少保留 1 个可见列');
    return;
  }
  if (!hiddenColumns.value.includes(colName)) {
    hiddenColumns.value = [...hiddenColumns.value, colName];
  }
}

function showAllColumns() {
  hiddenColumns.value = [];
}

function showFirstColumns(limit = 8) {
  const cols = activeResult.value?.columns || [];
  if (cols.length <= limit) {
    hiddenColumns.value = [];
    return;
  }
  hiddenColumns.value = cols.slice(limit).map(c => c.name);
}

function toggleTransposeMode() {
  if (!transposeMode.value && editMode.value) {
    resetEditState();
    message.info('已退出受控编辑并切换为转置对比视图');
  }
  transposeMode.value = !transposeMode.value;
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
  const val = ctxRow.value?.[ctxColName.value];
  const isNull = val === null || val === undefined;
  const rawStr = isNull ? 'NULL' : String(val);
  const shortVal = rawStr.length > 18 ? `${rawStr.slice(0, 18)}…` : rawStr;

  const opts: DropdownOption[] = [{ label: '查看行详情（右侧检视）', key: 'inspect_row' }];

  if (props.mode === 'table') {
    const filterChildren: DropdownOption[] = [];
    if (!isNull) {
      filterChildren.push(
        { label: `等于 = ${shortVal}`, key: 'filter_eq' },
        { label: `不等于 <> ${shortVal}`, key: 'filter_neq' }
      );
      if (rawStr.trim()) {
        filterChildren.push({ label: `包含 ${shortVal} (LIKE)`, key: 'filter_like' });
      }
      filterChildren.push({ type: 'divider', key: 'div_filter_null' });
    }
    filterChildren.push(
      { label: '为空 (IS NULL)', key: 'filter_is_null' },
      { label: '非空 (IS NOT NULL)', key: 'filter_is_not_null' }
    );
    opts.push({
      label: '以此值筛选 (WHERE)',
      key: 'filter_by_val_group',
      children: filterChildren
    });
  } else if (!isNull && rawStr.trim()) {
    opts.push({ label: `仅看含「${shortVal}」的行（当前页）`, key: 'filter_quick' });
  }

  opts.push(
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
    },
    { type: 'divider', key: 'div_col_hide' },
    { label: `隐藏列 [${ctxColName.value || ''}]`, key: 'hide_col' }
  );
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
  if (key === 'filter_eq') {
    appendWhereCondition(`${safeSqlIdent(col)} = ${sqlLiteral(row[col])}`);
    return;
  }
  if (key === 'filter_neq') {
    appendWhereCondition(`${safeSqlIdent(col)} <> ${sqlLiteral(row[col])}`);
    return;
  }
  if (key === 'filter_like') {
    const escaped = String(row[col] ?? '').replace(/'/g, "''");
    appendWhereCondition(`${safeSqlIdent(col)} LIKE '%${escaped}%'`);
    return;
  }
  if (key === 'filter_is_null') {
    appendWhereCondition(`${safeSqlIdent(col)} IS NULL`);
    return;
  }
  if (key === 'filter_is_not_null') {
    appendWhereCondition(`${safeSqlIdent(col)} IS NOT NULL`);
    return;
  }
  if (key === 'filter_quick') {
    filterKeyword.value = String(row[col] ?? '');
    message.success(`已按当前页关键字筛选：${filterKeyword.value}`);
    return;
  }
  if (key === 'hide_col') {
    toggleColumnVisible(col, false);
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
          () => (marked ? '撤' : h(IconLucideX, { class: 'h-12px w-12px' }))
        );
      }
    });
  }

  for (const col of visibleResultColumns.value) {
    const isSelected = selectedColName.value === col.name;
    const sortIndex = columnSortRules.value.findIndex(r => r.col.toLowerCase() === col.name.toLowerCase());
    const sortEntry = sortIndex >= 0 ? columnSortRules.value[sortIndex] : null;
    const activeFilter = columnFilters.value[col.name] || null;
    const sortModeHint = props.mode === 'table' ? '全表排序' : res.hasMore ? '当前页排序' : '排序';
    const sortTooltip = sortEntry
      ? `${sortModeHint}：${sortEntry.dir === 'asc' ? '升序' : '降序'}（点击切换，Shift+点击多列排序）`
      : `按 ${col.name} ${sortModeHint}（Shift+点击多列排序）`;
    const hdrDisplay = resolveColumnHeaderDisplay(col, headerPrefs.value);
    const labelVisualUnits = Math.max(
      hdrDisplay.primaryText.length * (/[\u4E00-\u9FA5]/.test(hdrDisplay.primaryText) ? 1.55 : 1),
      hdrDisplay.commentLine ? Math.min(14, hdrDisplay.commentLine.length * 1.45) : 0
    );
    const extraWidth = (col.primaryKey ? 24 : 0) + (col.masked ? 46 : 0) + 46;

    cols.push({
      key: col.name,
      width: Math.min(320, Math.max(146, Math.ceil(labelVisualUnits * 10 + extraWidth))),
      ellipsis: false,
      title: () =>
        h(
          'div',
          {
            class: `cursor-pointer select-none leading-normal ${isSelected ? 'text-blue-600 dark:text-sky-400' : ''}`,
            onClick: () => {
              selectedColName.value = selectedColName.value === col.name ? null : col.name;
            }
          },
          [
            h('div', { class: 'flex items-center justify-between gap-4px' }, [
              h('div', { class: 'min-w-0 flex items-center gap-4px' }, [
                col.primaryKey
                  ? h(
                      'span',
                      {
                        class: 'shrink-0 text-11px text-amber-700 font-700 leading-18px dark:text-amber-400',
                        title: '主键'
                      },
                      'PK'
                    )
                  : null,
                h(
                  'span',
                  {
                    class: 'truncate py-1px text-12px font-600 leading-18px text-slate-800 dark:text-slate-100',
                    title: hdrDisplay.tooltip
                  },
                  hdrDisplay.primaryText
                ),
                col.masked
                  ? h(
                      NTooltip,
                      { trigger: 'hover' },
                      {
                        trigger: () =>
                          h(
                            'span',
                            {
                              class:
                                'shrink-0 whitespace-nowrap rd-3px bg-amber-500/15 px-4px py-0.5px text-10.5px leading-15px text-amber-700 dark:text-amber-400'
                            },
                            '已脱敏'
                          ),
                        default: () => `已自动动态脱敏 (${col.maskStrategy || '安全脱敏'})`
                      }
                    )
                  : null
              ]),
              h('div', { class: 'flex shrink-0 items-center gap-1px' }, [
                h(
                  'button',
                  {
                    type: 'button',
                    class: `wb-col-action-btn ${sortEntry ? 'is-active' : 'wb-col-idle'}`,
                    title: sortTooltip,
                    'aria-label': `按 ${col.name} 排序`,
                    onClick: (e: MouseEvent) => {
                      e.stopPropagation();
                      handleColumnSortClick(col.name, e.shiftKey);
                    }
                  },
                  [
                    sortEntry
                      ? h(sortEntry.dir === 'asc' ? IconLucideArrowUp : IconLucideArrowDown, {
                          class: 'h-12px w-12px'
                        })
                      : h(IconLucideArrowUpDown, { class: 'h-12px w-12px' }),
                    sortIndex >= 0 && columnSortRules.value.length > 1
                      ? h('span', { class: 'text-9.5px leading-none font-700 tabular-nums' }, String(sortIndex + 1))
                      : null
                  ]
                ),
                h(
                  'button',
                  {
                    type: 'button',
                    class: `wb-col-action-btn wb-col-filter-trigger ${activeFilter ? 'is-active' : 'wb-col-idle'}`,
                    title: activeFilter
                      ? `已筛选：${describeColumnFilter(activeFilter)}（点击编辑）`
                      : `按 ${col.name} 筛选`,
                    'aria-label': `按 ${col.name} 筛选`,
                    onClick: (e: MouseEvent) => openColumnFilterPopover(e, col)
                  },
                  [h(IconLucideListFilter, { class: 'h-12px w-12px' })]
                )
              ])
            ]),
            hdrDisplay.commentLine
              ? h(
                  'div',
                  { class: 'truncate text-11px leading-16px text-slate-600 font-400 dark:text-slate-300' },
                  hdrDisplay.commentLine
                )
              : null,
            hdrDisplay.typeLine
              ? h(
                  'div',
                  { class: 'truncate text-11px leading-16px text-slate-500 uppercase font-mono dark:text-slate-400' },
                  hdrDisplay.typeLine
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

// 转置对比视图：字段作为行、前 N 条记录作为列，专治公安 40-100 列宽表横向对比痛点
const transposeSliceRows = computed(() => filteredRows.value.slice(0, TRANSPOSE_ROW_LIMIT));

const transposeRows = computed<Record<string, any>[]>(() =>
  visibleResultColumns.value.map(col => ({
    wbCol: col,
    wbColName: col.name
  }))
);

const transposeColumns = computed<DataTableColumns<Record<string, any>>>(() => {
  const res = activeResult.value;
  if (!res) return [];
  const cols: DataTableColumns<Record<string, any>> = [
    {
      key: 'wbColName',
      width: 210,
      fixed: 'left',
      title: () =>
        h('div', { class: 'flex items-center justify-between gap-6px text-12px font-600' }, [
          h('span', '字段'),
          h(
            'span',
            { class: 'text-11px text-slate-500 font-400 tabular-nums dark:text-slate-400' },
            `${visibleResultColumns.value.length} 列`
          )
        ]),
      render: tRow => {
        const col = tRow.wbCol as Api.Workbench.ColumnHeader;
        const hdrDisplay = resolveColumnHeaderDisplay(col, headerPrefs.value);
        return h('div', { class: 'flex min-w-0 items-center gap-5px py-1px', title: hdrDisplay.tooltip }, [
          col.primaryKey
            ? h('span', { class: 'shrink-0 text-11px text-amber-700 font-700 dark:text-amber-400' }, 'PK')
            : null,
          h(
            'span',
            { class: 'truncate text-12px text-slate-800 font-600 font-mono dark:text-slate-100' },
            hdrDisplay.primaryText
          ),
          col.masked
            ? h(
                'span',
                {
                  class:
                    'shrink-0 whitespace-nowrap rd-3px bg-amber-500/15 px-4px py-0.5px text-10.5px leading-tight text-amber-700 dark:text-amber-400'
                },
                '已脱敏'
              )
            : null,
          hdrDisplay.commentLine
            ? h('span', { class: 'truncate text-11px text-slate-500 dark:text-slate-400' }, hdrDisplay.commentLine)
            : hdrDisplay.typeLine
              ? h(
                  'span',
                  { class: 'ml-auto shrink-0 text-10.5px text-slate-500 uppercase font-mono dark:text-slate-400' },
                  hdrDisplay.typeLine
                )
              : null
        ]);
      }
    }
  ];

  transposeSliceRows.value.forEach((origRow, rIdx) => {
    const seqNo = (res.pageNum - 1) * res.pageSize + rIdx + 1;
    cols.push({
      key: `wbRec_${rIdx}`,
      width: 196,
      title: () =>
        h('span', { class: 'text-11.5px text-slate-600 font-600 tabular-nums dark:text-slate-300' }, `#${seqNo}`),
      render: tRow => {
        const col = tRow.wbCol as Api.Workbench.ColumnHeader;
        const val = origRow[col.name];
        const isNull = val === null || val === undefined;
        const display = isNull ? 'NULL' : String(val);
        return h(
          'div',
          {
            class: `h-22px truncate font-mono text-12px leading-22px cursor-pointer ${
              isNull ? 'italic text-slate-500 dark:text-slate-400' : 'text-slate-800 dark:text-slate-200'
            }`,
            title: display.length > 28 ? display.slice(0, 400) : undefined,
            onDblclick: () => openCellInspector(origRow, col.name, rIdx),
            onContextmenu: (e: MouseEvent) => openCellContextMenu(e, origRow, col.name, rIdx)
          },
          display
        );
      }
    });
  });
  return cols;
});

const transposeScrollX = computed(() => Math.max(640, 210 + transposeSliceRows.value.length * 196));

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
          placeholder=""
          class="min-w-0 flex-1"
          @keyup.enter="handleManualTableFilterSubmit"
        />
      </div>
      <div class="max-w-220px min-w-88px flex flex-1 items-center gap-5px">
        <span class="shrink-0 text-11px text-indigo-700 font-600 font-mono dark:text-indigo-400">ORDER BY</span>
        <NInput
          v-model:value="localOrderBy"
          size="tiny"
          clearable
          placeholder=""
          class="min-w-0 flex-1"
          @keyup.enter="handleManualTableFilterSubmit"
        />
      </div>
      <NButton size="tiny" type="primary" secondary class="shrink-0" @click="handleManualTableFilterSubmit">
        筛选
      </NButton>
      <NButton
        v-if="localWhere || localOrderBy || activeColumnFilterList.length > 0 || columnSortRules.length > 0"
        size="tiny"
        quaternary
        class="shrink-0"
        @click="handleResetTableQueryBar"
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
              <IconLucideFileTerminal class="h-14px w-14px" />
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
          <IconLucideTerminal class="h-13px w-13px" />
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
              <IconLucidePin v-if="entry.pinned" class="h-12px w-12px fill-current text-amber-500" />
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
    </div>

    <!-- 空态提示（带视觉锚点、AA 对比度与一键运行引导动作） -->
    <div
      v-if="!loading && combinedResults.length === 0"
      class="flex-center flex-1 flex-col gap-10px p-20px text-center"
    >
      <div
        class="h-38px w-38px flex items-center justify-center rd-10px border border-slate-200/80 bg-slate-50 text-slate-500 dark:border-white/10 dark:bg-white/5 dark:text-slate-400"
      >
        <IconLucideFileTerminal class="h-20px w-20px" />
      </div>
      <div class="flex flex-col gap-4px">
        <div class="text-13px text-slate-700 font-600 dark:text-slate-200">
          {{ snapshotSkippedLevel ? `高敏查询结果（${snapshotSkippedLevel}）未暂存本地` : '尚未执行查询' }}
        </div>
        <div v-if="snapshotSkippedLevel" class="text-12px text-slate-500 dark:text-slate-400">
          按公安数据安全策略，高敏数据刷新后不在浏览器终端留存，请重新执行获取最新结果
        </div>
        <div v-else class="text-12px text-slate-500 dark:text-slate-400">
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
        v-if="(mode === 'sql' && canExecute) || (mode === 'table' && snapshotSkippedLevel)"
        type="button"
        class="mt-2px h-28px inline-flex cursor-pointer items-center gap-5px rd-6px border-none bg-[#0e42d2] px-12px text-12px text-white font-500 transition-opacity hover:opacity-90 dark:bg-[#2563eb]"
        @click="mode === 'table' ? triggerTableRefresh(1) : emit('runCurrent')"
      >
        <IconLucidePlay class="h-12px w-12px fill-current" />
        <span>{{ snapshotSkippedLevel ? '重新执行查询' : '运行当前 SQL' }}</span>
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
                    <IconLucideSparkles class="h-13px w-13px" />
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
                <IconLucideTriangleAlert class="h-13px w-13px shrink-0" />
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
                <IconLucideChevronLeft class="h-14px w-14px" />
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
                <IconLucideChevronRight class="h-14px w-14px" />
              </button>
              <button
                v-if="mode === 'table'"
                type="button"
                class="res-icon-btn"
                title="刷新当前页"
                aria-label="刷新当前页"
                @click="triggerTableRefresh(activeResult.pageNum)"
              >
                <IconLucideRefreshCw class="h-13px w-13px" />
              </button>
              <span class="mx-2px h-14px w-1px bg-slate-200 dark:bg-white/10" />
            </template>

            <NInput
              v-model:value="filterKeyword"
              size="tiny"
              clearable
              placeholder="快筛..."
              class="!w-64px 2xl:!w-116px"
            />

            <NPopover v-if="mode === 'table'" trigger="click" placement="bottom-start">
              <template #trigger>
                <button
                  type="button"
                  class="h-24px inline-flex shrink-0 cursor-pointer items-center gap-3px rd-6px border-none bg-transparent px-4px text-11.5px text-slate-600 hover:bg-black/5 dark:text-slate-300 dark:hover:bg-white/8"
                >
                  <span>{{ pageSize }}行</span>
                  <span class="text-slate-400">·</span>
                  <span>{{ codeMode === '1' ? '中文名' : codeMode === '2' ? '原码/中文' : '原码' }}</span>
                  <IconLucideChevronDown class="h-12px w-12px text-slate-400" />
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

          <!-- 右侧：受控编辑 + 转置 + 列管理 + BI + 复制 + 导出（响应式克制排布，1366 三栏 0 裁切） -->
          <div class="flex shrink-0 items-center gap-2px">
            <template v-if="canStartInlineEdit">
              <NTooltip v-if="!editMode" trigger="hover">
                <template #trigger>
                  <NButton size="tiny" type="warning" quaternary :disabled="transposeMode" @click="editMode = true">
                    <template #icon>
                      <IconLucidePencilLine class="h-13px w-13px" />
                    </template>
                    <span class="hidden 2xl:inline">受控</span>
                    <span>编辑</span>
                  </NButton>
                </template>
                {{ transposeMode ? '请先退出转置视图再开启受控编辑' : '开启受控行内编辑（变更经审批单留痕）' }}
              </NTooltip>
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
                  :class="transposeMode ? 'is-active' : ''"
                  aria-label="切换转置视图（行列互换）"
                  @click="toggleTransposeMode"
                >
                  <IconLucideArrowLeftRight class="h-15px w-15px" />
                </button>
              </template>
              {{ transposeMode ? '退出转置视图，恢复标准行列网格' : '转置视图（行列互换，便于宽表多行字段对比）' }}
            </NTooltip>

            <NPopover v-if="!activeResult.explain" trigger="click" placement="bottom-end">
              <template #trigger>
                <button
                  type="button"
                  class="res-icon-btn relative"
                  :class="hiddenColumns.length > 0 ? 'is-active' : ''"
                  title="列显隐选择"
                  aria-label="列显隐选择"
                >
                  <IconLucideColumns3 class="h-15px w-15px" />
                  <span
                    v-if="hiddenColumns.length > 0"
                    class="absolute right-2px top-2px h-5px w-5px rd-full bg-blue-600 dark:bg-sky-400"
                  />
                </button>
              </template>
              <div class="w-248px flex flex-col gap-8px text-12px">
                <div class="flex items-center justify-between gap-6px">
                  <span class="text-12px text-slate-800 font-600 dark:text-slate-100">
                    列显隐 ({{ visibleResultColumns.length }}/{{ activeResult.columns?.length || 0 }})
                  </span>
                  <div class="flex items-center gap-6px text-11px">
                    <button
                      type="button"
                      class="cursor-pointer border-none bg-transparent p-0 text-blue-600 hover:underline dark:text-sky-400"
                      @click="showAllColumns"
                    >
                      全选
                    </button>
                    <button
                      type="button"
                      class="cursor-pointer border-none bg-transparent p-0 text-slate-500 hover:text-blue-600 dark:text-slate-400 dark:hover:text-sky-400"
                      @click="showFirstColumns(8)"
                    >
                      仅前 8 列
                    </button>
                  </div>
                </div>
                <NInput v-model:value="colPickerKeyword" size="tiny" clearable placeholder="搜索列名或中文注释..." />
                <div class="wb-ide-scroll max-h-220px flex flex-col gap-4px overflow-y-auto pr-2px">
                  <div
                    v-for="col in filteredPickerColumns"
                    :key="col.name"
                    class="flex items-center justify-between gap-6px rd-5px px-4px py-2px hover:bg-slate-100/80 dark:hover:bg-white/6"
                  >
                    <NCheckbox
                      :checked="!hiddenColumns.includes(col.name)"
                      class="min-w-0 flex-1"
                      @update:checked="v => toggleColumnVisible(col.name, v)"
                    >
                      <span class="font-mono text-12px">{{ col.name }}</span>
                      <span v-if="col.comment" class="ml-5px text-11px text-slate-500 dark:text-slate-400">
                        {{ col.comment }}
                      </span>
                    </NCheckbox>
                    <span
                      v-if="col.primaryKey"
                      class="shrink-0 text-10.5px text-amber-700 font-700 dark:text-amber-400"
                    >
                      PK
                    </span>
                  </div>
                </div>
              </div>
            </NPopover>

            <!-- 双模式统一表头显示设置（SQL 控制台与双击看表共用，跨页签与刷新持久化） -->
            <NPopover v-if="!activeResult.explain" trigger="click" placement="bottom-end">
              <template #trigger>
                <button
                  type="button"
                  class="res-icon-btn"
                  :class="headerPrefs.labelMode !== 'name' ? 'is-active' : ''"
                  title="表头显示设置（字段名 / 中文注释 / 字段类型）"
                  aria-label="表头显示设置"
                >
                  <IconLucideSlidersHorizontal class="h-15px w-15px" />
                </button>
              </template>
              <div class="w-216px flex flex-col gap-8px text-12px">
                <div class="text-12px text-slate-800 font-600 dark:text-slate-100">表头显示设置</div>
                <NRadioGroup
                  :value="headerPrefs.labelMode"
                  size="small"
                  class="flex flex-col gap-6px"
                  @update:value="v => updateHeaderLabelMode(v as GridHeaderLabelMode)"
                >
                  <NRadio value="name">仅字段名</NRadio>
                  <NRadio value="comment">仅中文注释（无注释回退字段名）</NRadio>
                  <NRadio value="both">字段名 + 中文注释</NRadio>
                </NRadioGroup>
                <div class="border-t border-slate-200/75 pt-8px dark:border-white/8">
                  <NCheckbox :checked="headerPrefs.showType" @update:checked="updateHeaderShowType">
                    表头显示字段类型
                  </NCheckbox>
                </div>
              </div>
            </NPopover>

            <NTooltip v-if="!activeResult.explain" trigger="hover">
              <template #trigger>
                <button
                  type="button"
                  class="res-icon-btn"
                  aria-label="前往自助 BI 看板可视化"
                  @click="emit('openBi', activeResult.sql)"
                >
                  <IconLucideBarChart3 class="h-15px w-15px" />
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
                <IconLucideCopy class="h-15px w-15px" />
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
                <IconLucideDownload class="h-15px w-15px" />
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
                  <IconLucideSparkles class="h-13px w-13px" />
                </template>
                AI 报错诊断
              </NButton>
            </div>
          </NAlert>
        </div>

        <!-- flex-height 28px 高密度虚拟结果网格（支持标准视图与 DataGrip 风格转置视图） -->
        <div v-else class="wb-dense-grid min-h-0 flex-1 overflow-hidden">
          <NDataTable
            size="small"
            striped
            flex-height
            :bordered="false"
            :single-line="true"
            :columns="transposeMode ? transposeColumns : tableColumns"
            :data="transposeMode ? transposeRows : filteredRows"
            :virtual-scroll="!transposeMode && filteredRows.length > 80"
            :scroll-x="transposeMode ? transposeScrollX : tableScrollX"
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
              <template v-if="!activeResult.explain">· {{ activeResult.hasMore ? '还有更多' : '已加载全部' }}</template>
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
              已脱敏 {{ activeResult.maskedColumns.length }} 列
            </NTag>
            <NTag v-if="activeResult.prunedColumns?.length" size="tiny" :bordered="false" type="error" class="shrink-0">
              裁剪 {{ activeResult.prunedColumns.length }} 列
            </NTag>
            <NTag
              v-if="activeColumnFilterList.length > 0"
              size="tiny"
              :bordered="false"
              type="info"
              class="shrink-0 cursor-pointer"
              :title="`${activeColumnFilterList.map(describeColumnFilter).join('；')}（点击清空列筛选）`"
              @click="clearAllColumnFilters"
            >
              已筛选 {{ activeColumnFilterList.length }} 列{{
                mode === 'sql' && activeResult.hasMore ? ' · 当前页' : ''
              }}
            </NTag>
            <NTag
              v-if="columnSortRules.length > 0"
              size="tiny"
              :bordered="false"
              type="info"
              class="shrink-0 cursor-pointer"
              :title="`${columnSortRules.map(r => `${r.col} ${r.dir.toUpperCase()}`).join(', ')}（点击清空排序）`"
              @click="clearAllColumnSorts"
            >
              已排序 {{ columnSortRules.length }} 列{{ mode === 'sql' && activeResult.hasMore ? ' · 当前页' : '' }}
            </NTag>
            <NTag
              v-if="snapshotClockLabel"
              size="tiny"
              :bordered="false"
              type="default"
              class="shrink-0 cursor-pointer"
              title="来自刷新前的会话缓存快照，点击立即重新查库获取最新数据"
              @click="mode === 'table' ? triggerTableRefresh(activeResult.pageNum || 1) : emit('runCurrent')"
            >
              <template #icon>
                <IconLucideClock class="h-11px w-11px" />
              </template>
              刷新前快照 · {{ snapshotClockLabel }}
            </NTag>
            <NTag
              v-if="transposeMode"
              size="tiny"
              :bordered="false"
              type="info"
              class="shrink-0 cursor-pointer"
              @click="transposeMode = false"
            >
              转置对比（前 {{ transposeSliceRows.length }} 行）
            </NTag>
            <NTag
              v-if="hiddenColumns.length > 0"
              size="tiny"
              :bordered="false"
              type="warning"
              class="shrink-0 cursor-pointer"
              title="点击恢复显示全部列"
              @click="showAllColumns"
            >
              已隐藏 {{ hiddenColumns.length }} 列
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

    <!-- 单实例列头筛选浮层（DataGrip 风格：按字段类型智能操作符 + 当前值多选速筛） -->
    <NPopover
      :show="Boolean(filterPopoverCol)"
      :x="filterPopoverX"
      :y="filterPopoverY"
      trigger="manual"
      placement="bottom-start"
      :on-clickoutside="handleFilterPopoverClickOutside"
    >
      <div v-if="filterPopoverCol" class="w-272px flex flex-col gap-8px text-12px">
        <div class="flex items-center justify-between gap-6px border-b border-slate-200/75 pb-6px dark:border-white/8">
          <div class="min-w-0 flex items-center gap-5px">
            <span class="truncate text-12.5px text-slate-800 font-600 font-mono dark:text-slate-100">
              {{ filterPopoverCol.name }}
            </span>
            <NTag size="tiny" :bordered="false" type="info" class="shrink-0">
              {{ mode === 'table' ? '全表筛选' : '当前页筛选' }}
            </NTag>
          </div>
          <div class="flex shrink-0 items-center gap-2px">
            <button
              type="button"
              class="wb-col-action-btn"
              title="按此列升序"
              @click="applyQuickColumnSort(filterPopoverCol.name, 'asc')"
            >
              <IconLucideArrowUp class="h-12px w-12px" />
            </button>
            <button
              type="button"
              class="wb-col-action-btn"
              title="按此列降序"
              @click="applyQuickColumnSort(filterPopoverCol.name, 'desc')"
            >
              <IconLucideArrowDown class="h-12px w-12px" />
            </button>
          </div>
        </div>

        <div
          v-if="filterPopoverCol.masked && mode === 'table'"
          class="rd-6px bg-amber-50/90 px-8px py-5px text-11px text-amber-800 dark:bg-amber-500/12 dark:text-amber-300"
        >
          该列已脱敏展示，按掩码值查库可能无命中，建议按原始业务值或切至 SQL 模式筛选。
        </div>

        <div class="flex flex-col gap-6px">
          <NSelect
            v-model:value="filterDraftOp"
            size="tiny"
            :options="filterPopoverOperators"
            @update:value="filterDraftMode = 'condition'"
          />
          <template v-if="filterDraftOp !== 'is_null' && filterDraftOp !== 'is_not_null'">
            <NInput
              v-model:value="filterDraftVal"
              size="tiny"
              clearable
              :placeholder="filterDraftOp === 'between' ? '起始值（含）' : '输入筛选值，回车应用...'"
              @update:value="filterDraftMode = 'condition'"
              @keyup.enter="applyActiveColumnFilter"
            />
            <NInput
              v-if="filterDraftOp === 'between'"
              v-model:value="filterDraftValTo"
              size="tiny"
              clearable
              placeholder="结束值（含）"
              @update:value="filterDraftMode = 'condition'"
              @keyup.enter="applyActiveColumnFilter"
            />
          </template>
        </div>

        <div
          v-if="filterPopoverDistinctValues.length > 0"
          class="flex flex-col gap-5px border-t border-slate-200/75 pt-6px dark:border-white/8"
        >
          <div class="flex items-center justify-between text-11px text-slate-500 dark:text-slate-400">
            <span>或勾选当前结果值（{{ filterDraftSelectedValues.length }} 已选）</span>
            <button
              v-if="filterDraftSelectedValues.length > 0"
              type="button"
              class="cursor-pointer border-none bg-transparent p-0 text-11px text-blue-600 hover:underline dark:text-sky-400"
              @click="
                filterDraftSelectedValues = [];
                filterDraftMode = 'condition';
              "
            >
              清空勾选
            </button>
          </div>
          <NInput v-model:value="filterValueSearch" size="tiny" clearable placeholder="检索候选值..." />
          <div class="wb-ide-scroll max-h-140px flex flex-col gap-3px overflow-y-auto pr-2px">
            <label
              v-for="item in filterPopoverDistinctValues"
              :key="item.value === null ? '__wb_null__' : item.value"
              class="flex cursor-pointer items-center justify-between gap-6px rd-4px px-4px py-2px hover:bg-slate-100 dark:hover:bg-white/6"
            >
              <NCheckbox
                size="small"
                :checked="filterDraftSelectedValues.includes(item.value)"
                @update:checked="checked => toggleDistinctFilterValue(item.value, checked)"
              >
                <span
                  class="block max-w-176px truncate text-11.5px font-mono"
                  :class="item.value === null ? 'italic text-slate-400' : ''"
                >
                  {{ item.label }}
                </span>
              </NCheckbox>
              <span class="shrink-0 text-10.5px text-slate-400 tabular-nums">{{ item.count }}</span>
            </label>
          </div>
        </div>

        <div class="flex items-center justify-between border-t border-slate-200/75 pt-7px dark:border-white/8">
          <NButton
            size="tiny"
            quaternary
            :disabled="!columnFilters[filterPopoverCol.name]"
            @click="clearSingleColumnFilter(filterPopoverCol.name)"
          >
            清空此列
          </NButton>
          <div class="flex items-center gap-6px">
            <NButton size="tiny" quaternary @click="filterPopoverCol = null">取消</NButton>
            <NButton size="tiny" type="primary" @click="applyActiveColumnFilter">应用筛选</NButton>
          </div>
        </div>
      </div>
    </NPopover>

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

.res-icon-btn.is-active {
  background-color: rgba(14, 66, 210, 0.12);
  color: #0e42d2;
}

.res-icon-btn:disabled {
  opacity: 0.38;
  cursor: not-allowed;
}

.wb-col-action-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 1px;
  min-width: 19px;
  height: 19px;
  padding: 0 2px;
  border-radius: 4px;
  border: none;
  background: transparent;
  color: #64748b;
  cursor: pointer;
  transition:
    opacity 0.15s ease,
    background-color 0.15s ease,
    color 0.15s ease;
}

.wb-col-action-btn:hover {
  opacity: 1 !important;
  background-color: rgba(148, 163, 184, 0.2);
  color: #0e42d2;
}

.wb-col-action-btn.is-active {
  opacity: 1 !important;
  background-color: rgba(14, 66, 210, 0.12);
  color: #0e42d2;
}

.wb-col-idle {
  opacity: 0.28;
}

.wb-dense-grid :deep(.n-data-table-th:hover) .wb-col-idle {
  opacity: 0.92;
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
