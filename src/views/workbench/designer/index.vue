<script setup lang="ts">
import { computed, h, onMounted, ref } from 'vue';
import { useRouter } from 'vue-router';
import { NButton, NTag, useMessage } from 'naive-ui';
import type { DataTableColumns, UploadFileInfo } from 'naive-ui';
import { fetchTreeDatasources } from '@/service/api/metadata';
import {
  fetchCommitBatchImport,
  fetchCompareSchemas,
  fetchPreviewBatchImport,
  fetchPreviewTableDdl,
  fetchRecommendedPublicFields,
  fetchSubmitChangeTicket,
  fetchSuggestDataElements,
  fetchWorkbenchImportJobs,
  fetchWorkbenchSchemaContext
} from '@/service/api/workbench';
import { useAuth } from '@/hooks/business/auth';
import SqlCodeEditor from '@/components/custom/sql-code-editor.vue';

defineOptions({
  name: 'WorkbenchSchemaDesigner'
});

const router = useRouter();
const message = useMessage();
const { hasAuth } = useAuth();

const canSubmitDdl = computed(() => hasAuth('workbench:ddl:submit'));
const canImport = computed(() => hasAuth('workbench:import:execute'));

const activeTab = ref<'designer' | 'diff' | 'import'>('designer');
const datasources = ref<Api.Metadata.CatalogTreeNode[]>([]);

const dsOptions = computed(() =>
  datasources.value.map(d => ({
    label: `${d.label} (${(d.dsType || 'DB').toUpperCase()})`,
    value: d.id
  }))
);

const orgLayerOptions = [
  { label: '01 原始库（只读保护 · 禁写）', value: '01' },
  { label: '02 资源库', value: '02' },
  { label: '03 主题库', value: '03' },
  { label: '04 专题库', value: '04' },
  { label: '05 业务应用库', value: '05' },
  { label: '06 知识库', value: '06' }
];

const dataTypeOptions = [
  { label: 'VARCHAR', value: 'VARCHAR' },
  { label: 'BIGINT', value: 'BIGINT' },
  { label: 'INTEGER', value: 'INTEGER' },
  { label: 'NUMERIC', value: 'NUMERIC' },
  { label: 'TIMESTAMP', value: 'TIMESTAMP' },
  { label: 'DATE', value: 'DATE' },
  { label: 'CHAR', value: 'CHAR' },
  { label: 'TEXT', value: 'TEXT' }
];

// ==================== Tab 1: 贯标可视化建表器 ====================
const designForm = ref<{
  dsId: CommonType.IdType | null;
  schemaName: string;
  tableName: string;
  tableComment: string;
  orgLayerCode: string;
  submitReason: string;
  columns: Api.Workbench.ColumnDesignItem[];
}>({
  dsId: null,
  schemaName: 'public',
  tableName: '',
  tableComment: '',
  orgLayerCode: '02',
  submitReason: '',
  columns: [
    {
      columnName: 'id',
      dataType: 'BIGINT',
      length: null,
      scale: 0,
      primaryKey: true,
      nullable: false,
      comment: '主键编号',
      stdDeCode: '',
      fieldCategoryCode: '15',
      sensitivityCategoryCode: '01'
    }
  ]
});

const elementKeyword = ref('');
const elementSuggestions = ref<Api.Workbench.DataElementSuggest[]>([]);
const suggesting = ref(false);
const ddlPreviewLoading = ref(false);
const ddlPreview = ref<Api.Workbench.TableDdlPreviewResp | null>(null);
const submittingDdl = ref(false);

const selectedDesignDialect = computed(() => {
  const hit = datasources.value.find(d => String(d.id) === String(designForm.value.dsId));
  return hit?.dsType || 'postgresql';
});

async function handleSuggestElements() {
  suggesting.value = true;
  try {
    const { data, error } = await fetchSuggestDataElements(elementKeyword.value.trim() || undefined);
    if (!error && data) {
      elementSuggestions.value = data;
    }
  } finally {
    suggesting.value = false;
  }
}

function appendSuggestedElement(item: Api.Workbench.DataElementSuggest) {
  const exists = designForm.value.columns.some(
    c => c.columnName.toLowerCase() === item.suggestedColumnName.toLowerCase()
  );
  if (exists) {
    message.warning(`字段 ${item.suggestedColumnName} 已存在`);
    return;
  }
  designForm.value.columns.push({
    columnName: item.suggestedColumnName,
    dataType: item.dataType || 'VARCHAR',
    length: item.length ?? 64,
    scale: item.scale ?? 0,
    primaryKey: false,
    nullable: !item.defaultNotNull,
    comment: item.cnName,
    stdDeCode: item.code,
    fieldCategoryCode: item.fieldCategoryCode || '',
    sensitivityCategoryCode: item.sensitivityCategoryCode || ''
  });
  message.success(`已按标准数据元「${item.cnName}」追加字段 ${item.suggestedColumnName}`);
}

async function handleInjectPublicFields() {
  const { data, error } = await fetchRecommendedPublicFields(designForm.value.orgLayerCode);
  if (!error && data) {
    let added = 0;
    for (const col of data) {
      if (!designForm.value.columns.some(c => c.columnName.toLowerCase() === col.columnName.toLowerCase())) {
        designForm.value.columns.push({ ...col });
        added += 1;
      }
    }
    message.success(added > 0 ? `已一键注入 ${added} 个分层治理公共字段` : '推荐公共字段均已包含');
  }
}

function addBlankColumn() {
  designForm.value.columns.push({
    columnName: `col_${designForm.value.columns.length + 1}`,
    dataType: 'VARCHAR',
    length: 64,
    scale: 0,
    primaryKey: false,
    nullable: true,
    comment: '',
    stdDeCode: '',
    fieldCategoryCode: '',
    sensitivityCategoryCode: ''
  });
}

function removeColumn(idx: number) {
  if (designForm.value.columns.length <= 1) {
    message.warning('表设计至少保留 1 个字段');
    return;
  }
  designForm.value.columns.splice(idx, 1);
}

async function handlePreviewDdl() {
  if (!designForm.value.dsId) {
    message.warning('请先选择目标数据源');
    return;
  }
  if (!designForm.value.tableName.trim()) {
    message.warning('请输入物理表名');
    return;
  }
  ddlPreviewLoading.value = true;
  try {
    const { data, error } = await fetchPreviewTableDdl({
      dsId: designForm.value.dsId,
      schemaName: designForm.value.schemaName.trim() || undefined,
      tableName: designForm.value.tableName.trim(),
      tableComment: designForm.value.tableComment.trim() || undefined,
      orgLayerCode: designForm.value.orgLayerCode,
      columns: designForm.value.columns
    });
    if (!error && data) {
      ddlPreview.value = data;
    }
  } finally {
    ddlPreviewLoading.value = false;
  }
}

async function handleSubmitDesignTicket() {
  if (!ddlPreview.value || ddlPreview.value.writeBlocked || !designForm.value.dsId) return;
  submittingDdl.value = true;
  try {
    const { data, error } = await fetchSubmitChangeTicket({
      ticketType: ddlPreview.value.mode === 'ALTER' ? 'DDL_ALTER' : 'DDL_CREATE',
      title: `贯标建表 · ${designForm.value.tableName.trim()}${designForm.value.tableComment ? ` (${designForm.value.tableComment.trim()})` : ''}`,
      dsId: designForm.value.dsId,
      schemaName: designForm.value.schemaName.trim() || undefined,
      tableName: designForm.value.tableName.trim(),
      orgLayerCode: designForm.value.orgLayerCode,
      sqlScript: ddlPreview.value.ddlSql,
      stdComplianceScore: ddlPreview.value.complianceScore,
      submitReason: designForm.value.submitReason.trim() || '贯标可视化建表器提交变更审批'
    });
    if (!error && data) {
      message.success(`已提交建表审批单 ${data.ticketNo}，请前往审批中心复核执行`);
      router.push('/workbench/changes');
    }
  } finally {
    submittingDdl.value = false;
  }
}

// ==================== Tab 2: Schema 结构比对 ====================
const diffForm = ref<{
  sourceDsId: CommonType.IdType | null;
  sourceSchemaName: string;
  targetDsId: CommonType.IdType | null;
  targetSchemaName: string;
}>({
  sourceDsId: null,
  sourceSchemaName: '',
  targetDsId: null,
  targetSchemaName: ''
});
const diffLoading = ref(false);
const diffResult = ref<Api.Workbench.SchemaDiffResp | null>(null);
const submittingDiff = ref(false);

async function handleCompareSchemas() {
  if (!diffForm.value.sourceDsId || !diffForm.value.targetDsId) {
    message.warning('请同时选择基准源与目标数据源');
    return;
  }
  diffLoading.value = true;
  try {
    const { data, error } = await fetchCompareSchemas({
      sourceDsId: diffForm.value.sourceDsId,
      sourceSchemaName: diffForm.value.sourceSchemaName.trim() || undefined,
      targetDsId: diffForm.value.targetDsId,
      targetSchemaName: diffForm.value.targetSchemaName.trim() || undefined
    });
    if (!error && data) {
      diffResult.value = data;
    }
  } finally {
    diffLoading.value = false;
  }
}

async function handleSubmitDiffTicket() {
  if (!diffResult.value?.migrationDdl || !diffForm.value.targetDsId) return;
  submittingDiff.value = true;
  try {
    const { data, error } = await fetchSubmitChangeTicket({
      ticketType: 'DDL_DIFF',
      title: `结构同步 · ${diffResult.value.sourceLabel} → ${diffResult.value.targetLabel}`,
      dsId: diffForm.value.targetDsId,
      schemaName: diffForm.value.targetSchemaName.trim() || undefined,
      sqlScript: diffResult.value.migrationDdl,
      submitReason: '跨源 Schema 结构比对自动生成的安全增量迁移 DDL'
    });
    if (!error && data) {
      message.success(`已提交结构同步审批单 ${data.ticketNo}`);
      router.push('/workbench/changes');
    }
  } finally {
    submittingDiff.value = false;
  }
}

const diffTableColumns: DataTableColumns<Api.Workbench.TableDiffItem> = [
  {
    title: '物理表名',
    key: 'tableName',
    width: 220,
    render: r => h('span', { class: 'font-mono font-600' }, r.tableName)
  },
  {
    title: '差异类型',
    key: 'diffType',
    width: 110,
    render: r => {
      const map: Record<string, { label: string; type: 'success' | 'warning' | 'error' | 'default' }> = {
        ADDED: { label: '目标缺失', type: 'success' },
        MODIFIED: { label: '字段差异', type: 'warning' },
        REMOVED: { label: '目标多余', type: 'error' },
        IDENTICAL: { label: '完全一致', type: 'default' }
      };
      const meta = map[r.diffType] || { label: r.diffType, type: 'default' };
      return h(NTag, { size: 'tiny', bordered: false, type: meta.type }, () => meta.label);
    }
  },
  { title: '差异说明', key: 'summary', ellipsis: { tooltip: true } }
];

// ==================== Tab 3: 6 维质检批量导入与 SHA-256 对账 ====================
const importForm = ref<{
  dsId: CommonType.IdType | null;
  schemaName: string;
  tableName: string;
}>({
  dsId: null,
  schemaName: 'public',
  tableName: ''
});
const importTableOptions = ref<Array<{ label: string; value: string }>>([]);
const selectedImportFile = ref<File | null>(null);
const importPreviewLoading = ref(false);
const importPreview = ref<Api.Workbench.ImportPreviewResp | null>(null);
const importCommitting = ref(false);
const importJobsLoading = ref(false);
const importJobs = ref<Api.Workbench.ImportJob[]>([]);

async function loadImportTablesForDs(dsId: CommonType.IdType | null) {
  importTableOptions.value = [];
  importForm.value.tableName = '';
  if (!dsId) return;
  const { data, error } = await fetchWorkbenchSchemaContext(dsId);
  if (!error && data) {
    importTableOptions.value = (data.tables || []).map(t => ({
      label: t.displayName ? `${t.tableName} (${t.displayName})` : t.tableName,
      value: t.tableName
    }));
  }
}

function handleImportFileChange(data: { fileList: UploadFileInfo[] }) {
  const first = data.fileList[0]?.file || null;
  selectedImportFile.value = first;
  importPreview.value = null;
}

async function handlePreviewImport() {
  if (!importForm.value.dsId || !importForm.value.tableName.trim() || !selectedImportFile.value) {
    message.warning('请先选择目标数据源、物理表并上传 CSV/XLSX/JSON 文件');
    return;
  }
  importPreviewLoading.value = true;
  try {
    importPreview.value = await fetchPreviewBatchImport({
      dsId: importForm.value.dsId,
      schemaName: importForm.value.schemaName.trim() || undefined,
      tableName: importForm.value.tableName.trim(),
      file: selectedImportFile.value
    });
    message.success(
      `6 维质检预检完成：合格 ${importPreview.value.validRows} 行，隔离问题 ${importPreview.value.dirtyRows} 行`
    );
  } catch (e: any) {
    message.error(e?.message || '批量导入预检失败');
  } finally {
    importPreviewLoading.value = false;
  }
}

async function handleCommitImport() {
  if (
    !importForm.value.dsId ||
    !importForm.value.tableName.trim() ||
    !selectedImportFile.value ||
    !importPreview.value
  ) {
    return;
  }
  const mapObj: Record<string, string> = {};
  for (const m of importPreview.value.columnMappings || []) {
    if (m.targetColumn) mapObj[m.sourceHeader] = m.targetColumn;
  }
  importCommitting.value = true;
  try {
    const job = await fetchCommitBatchImport({
      dsId: importForm.value.dsId,
      schemaName: importForm.value.schemaName.trim() || undefined,
      tableName: importForm.value.tableName.trim(),
      mappingJson: JSON.stringify(mapObj),
      file: selectedImportFile.value
    });
    message.success(
      `导入完成：成功入库 ${job.importedRows} 行，隔离问题 ${job.dirtyRows} 行（SHA-256 指纹已留痕对账）`
    );
    await loadImportJobs();
  } catch (e: any) {
    message.error(e?.message || '批量导入提交失败');
  } finally {
    importCommitting.value = false;
  }
}

async function loadImportJobs() {
  importJobsLoading.value = true;
  try {
    const { data, error } = await fetchWorkbenchImportJobs({ pageNum: 1, pageSize: 15 });
    if (!error && data) {
      importJobs.value = data.rows || [];
    }
  } finally {
    importJobsLoading.value = false;
  }
}

const importJobColumns: DataTableColumns<Api.Workbench.ImportJob> = [
  { title: '执行时间', key: 'createTime', width: 162 },
  { title: '目标库表', key: 'tableName', width: 190, render: r => `${r.dsName} / ${r.tableName}` },
  { title: '源文件', key: 'fileName', width: 160, ellipsis: { tooltip: true } },
  {
    title: '对账指纹 (SHA-256)',
    key: 'fileSha256',
    width: 150,
    render: r => h('span', { class: 'font-mono text-11px' }, `${(r.fileSha256 || '').slice(0, 14)}...`)
  },
  {
    title: '入库 / 隔离 / 总行',
    key: 'importedRows',
    width: 145,
    render: r => `${r.importedRows} / ${r.dirtyRows} / ${r.totalRows}`
  },
  {
    title: '状态',
    key: 'status',
    width: 100,
    render: r => {
      const m: Record<string, { label: string; type: 'success' | 'warning' | 'error' }> = {
        COMPLETED: { label: '全部入库', type: 'success' },
        PARTIAL_DIRTY: { label: '部分隔离', type: 'warning' },
        BLOCKED: { label: '全量拦截', type: 'error' },
        FAILED: { label: '失败回滚', type: 'error' }
      };
      const meta = m[r.status] || { label: r.status, type: 'warning' };
      return h(NTag, { size: 'tiny', bordered: false, type: meta.type }, () => meta.label);
    }
  },
  { title: '操作人', key: 'operatorName', width: 96 }
];

onMounted(async () => {
  const { data, error } = await fetchTreeDatasources();
  if (!error && data) {
    datasources.value = data;
    if (data.length > 0) {
      const online = data.find(d => d.status === 'ONLINE') || data[0];
      designForm.value.dsId = online.id;
      diffForm.value.sourceDsId = online.id;
      diffForm.value.targetDsId = data[Math.min(1, data.length - 1)].id;
      importForm.value.dsId = online.id;
      loadImportTablesForDs(online.id);
    }
  }
  handleSuggestElements();
  loadImportJobs();
});
</script>

<template>
  <div class="min-h-full flex flex-col gap-12px p-12px">
    <!-- 顶栏 -->
    <div
      class="flex flex-wrap items-center justify-between gap-10px rd-10px border border-slate-200/80 bg-white px-14px py-10px dark:border-white/10 dark:bg-[#18191c]"
    >
      <div>
        <div class="text-15px text-slate-900 font-600 dark:text-slate-100">贯标建表、结构比对与批量质检导入</div>
        <div class="mt-2px text-12px text-slate-500 dark:text-slate-400">
          数据元实时联想建表 · 5 维贯标实时评分 · 跨源结构差异同步 · 6 维质检隔离与 SHA-256 指纹对账
        </div>
      </div>
      <NButton size="small" secondary @click="router.push('/workbench/changes')">前往写变更审批单 →</NButton>
    </div>

    <NTabs v-model:value="activeTab" type="segment" size="small">
      <!-- Tab 1: 贯标可视化建表器 -->
      <NTabPane name="designer" tab="贯标可视化建表器">
        <div class="mt-10px grid grid-cols-1 gap-12px xl:grid-cols-12">
          <!-- 左 8 列：表信息 + 字段设计表 + 数据元联想 -->
          <div
            class="flex flex-col gap-12px rd-10px border border-slate-200/80 bg-white p-14px xl:col-span-8 dark:border-white/10 dark:bg-[#18191c]"
          >
            <NAlert v-if="designForm.orgLayerCode === '01'" type="error" title="原始库写保护">
              原始库（01）受溯源与数据指纹保护，仅支持结构预览与贯标评分，严禁提交物理建表或改表变更单。
            </NAlert>

            <div class="grid grid-cols-1 gap-10px md:grid-cols-4">
              <div>
                <div class="mb-4px text-11px text-slate-500 dark:text-slate-400">目标数据源</div>
                <NSelect v-model:value="designForm.dsId" size="small" filterable :options="dsOptions" />
              </div>
              <div>
                <div class="mb-4px text-11px text-slate-500 dark:text-slate-400">目标 Schema</div>
                <NInput v-model:value="designForm.schemaName" size="small" placeholder="如 public" />
              </div>
              <div>
                <div class="mb-4px text-11px text-slate-500 dark:text-slate-400">数据组织分层</div>
                <NSelect v-model:value="designForm.orgLayerCode" size="small" :options="orgLayerOptions" />
              </div>
              <div>
                <div class="mb-4px text-11px text-slate-500 dark:text-slate-400">物理表名</div>
                <NInput
                  v-model:value="designForm.tableName"
                  size="small"
                  class="font-mono"
                  placeholder="如 dwd_case_info"
                />
              </div>
            </div>

            <div class="grid grid-cols-1 gap-10px md:grid-cols-2">
              <NInput v-model:value="designForm.tableComment" size="small" placeholder="表中文业务注释（贯标必填项）" />
              <NInput
                v-model:value="designForm.submitReason"
                size="small"
                placeholder="变更申请原因与业务用途（可选）"
              />
            </div>

            <!-- 公安标准数据元一键联想条 -->
            <div class="rd-8px border border-slate-200/75 bg-slate-50/70 p-10px dark:border-white/8 dark:bg-white/3">
              <div class="mb-6px flex flex-wrap items-center justify-between gap-8px">
                <span class="text-12px text-slate-700 font-600 dark:text-slate-200">
                  标准数据元智能联想（点击即追加贯标字段）
                </span>
                <div class="flex items-center gap-6px">
                  <NInput
                    v-model:value="elementKeyword"
                    size="tiny"
                    clearable
                    placeholder="搜身份证/手机/姓名/警情..."
                    class="!w-200px"
                    @keyup.enter="handleSuggestElements"
                  />
                  <NButton size="tiny" secondary :loading="suggesting" @click="handleSuggestElements">检索</NButton>
                  <NButton size="tiny" type="info" secondary @click="handleInjectPublicFields">
                    一键注入分层公共字段
                  </NButton>
                </div>
              </div>
              <div class="flex flex-wrap gap-6px">
                <button
                  v-for="item in elementSuggestions.slice(0, 10)"
                  :key="item.code + item.suggestedColumnName"
                  type="button"
                  class="inline-flex cursor-pointer items-center gap-5px rd-6px border border-slate-200/90 bg-white px-8px py-3px text-11px text-slate-700 transition-colors hover:border-blue-500/60 hover:text-blue-600 dark:border-white/10 dark:bg-[#23252a] dark:text-slate-200"
                  @click="appendSuggestedElement(item)"
                >
                  <span class="font-600">{{ item.cnName }}</span>
                  <span class="text-10px text-slate-400 font-mono">{{ item.suggestedColumnName }}</span>
                </button>
              </div>
            </div>

            <!-- 字段结构编辑器 -->
            <div class="flex items-center justify-between">
              <span class="text-12px font-600">字段规格清单 ({{ designForm.columns.length }} 列)</span>
              <div class="flex items-center gap-8px">
                <NButton size="tiny" secondary @click="addBlankColumn">+ 新增字段</NButton>
                <NButton size="tiny" type="primary" :loading="ddlPreviewLoading" @click="handlePreviewDdl">
                  预览多方言 DDL 与贯标评分
                </NButton>
              </div>
            </div>

            <div class="flex flex-col gap-6px overflow-x-auto">
              <div
                v-for="(col, idx) in designForm.columns"
                :key="idx"
                class="min-w-680px flex items-center gap-6px rd-6px border border-slate-200/75 px-8px py-6px dark:border-white/8"
              >
                <NInput
                  v-model:value="col.columnName"
                  size="tiny"
                  placeholder="字段名"
                  class="!w-118px shrink-0 font-mono"
                />
                <NSelect
                  v-model:value="col.dataType"
                  size="tiny"
                  :options="dataTypeOptions"
                  class="!w-108px shrink-0"
                />
                <NInputNumber
                  v-model:value="col.length"
                  size="tiny"
                  :show-button="false"
                  :min="1"
                  :max="65535"
                  placeholder="长度"
                  class="!w-60px shrink-0"
                />
                <NInput v-model:value="col.comment" size="tiny" placeholder="中文注释" class="min-w-110px flex-1" />
                <NInput
                  v-model:value="col.stdDeCode"
                  size="tiny"
                  placeholder="数据元编码"
                  class="!w-102px shrink-0 font-mono"
                />
                <div class="flex shrink-0 items-center gap-8px whitespace-nowrap text-11px">
                  <NCheckbox v-model:checked="col.primaryKey" size="small" class="whitespace-nowrap">PK</NCheckbox>
                  <NCheckbox v-model:checked="col.nullable" size="small" class="whitespace-nowrap">可空</NCheckbox>
                  <NButton size="tiny" quaternary type="error" @click="removeColumn(idx)">删</NButton>
                </div>
              </div>
            </div>
          </div>

          <!-- 右 4 列：实时贯标评分 + 多方言 DDL 预览 + 提单 -->
          <div
            class="flex flex-col gap-12px rd-10px border border-slate-200/80 bg-white p-14px xl:col-span-4 dark:border-white/10 dark:bg-[#18191c]"
          >
            <div class="flex items-center justify-between">
              <span class="text-13px font-600">贯标评分与 DDL 预览</span>
              <NTag
                v-if="ddlPreview"
                size="small"
                :bordered="false"
                :type="
                  ddlPreview.complianceScore >= 80 ? 'success' : ddlPreview.complianceScore >= 60 ? 'warning' : 'error'
                "
              >
                贯标评分 {{ ddlPreview.complianceScore }} / 100
              </NTag>
            </div>

            <div v-if="!ddlPreview" class="py-40px text-center text-12px text-slate-500 dark:text-slate-400">
              配置表名与字段后，点击「预览多方言 DDL 与贯标评分」实时生成建表语句与 5 维合规评分。
            </div>

            <template v-else>
              <NAlert v-if="ddlPreview.writeBlocked" type="error" :title="ddlPreview.blockReason" />

              <div class="flex flex-col gap-5px">
                <div
                  v-for="chk in ddlPreview.complianceChecks"
                  :key="chk.ruleName"
                  class="flex items-center justify-between rd-6px bg-slate-50 px-8px py-5px text-11px dark:bg-white/4"
                >
                  <div>
                    <span class="font-600">{{ chk.ruleName }}</span>
                    <div class="text-10px text-slate-500 dark:text-slate-400">{{ chk.detail }}</div>
                  </div>
                  <NTag size="tiny" :bordered="false" :type="chk.passed ? 'success' : 'warning'">
                    {{ chk.score }}/{{ chk.maxScore }}
                  </NTag>
                </div>
              </div>

              <div class="overflow-hidden rd-8px border border-slate-200/80 dark:border-white/10">
                <SqlCodeEditor
                  :model-value="ddlPreview.ddlSql"
                  :dialect="selectedDesignDialect"
                  readonly
                  min-height="210px"
                  max-height="320px"
                />
              </div>

              <NButton
                v-if="canSubmitDdl"
                type="primary"
                size="small"
                :disabled="ddlPreview.writeBlocked"
                :loading="submittingDdl"
                @click="handleSubmitDesignTicket"
              >
                提交建表变更审批单
              </NButton>
            </template>
          </div>
        </div>
      </NTabPane>

      <!-- Tab 2: Schema 结构比对 -->
      <NTabPane name="diff" tab="Schema 结构比对 Diff">
        <div class="mt-10px flex flex-col gap-12px">
          <div
            class="flex flex-wrap items-end gap-10px rd-10px border border-slate-200/80 bg-white p-14px dark:border-white/10 dark:bg-[#18191c]"
          >
            <div class="w-210px">
              <div class="mb-4px text-11px text-slate-500 dark:text-slate-400">基准数据源（源端）</div>
              <NSelect v-model:value="diffForm.sourceDsId" size="small" filterable :options="dsOptions" />
            </div>
            <div class="w-130px">
              <div class="mb-4px text-11px text-slate-500 dark:text-slate-400">基准 Schema</div>
              <NInput v-model:value="diffForm.sourceSchemaName" size="small" clearable placeholder="全部" />
            </div>
            <div class="w-210px">
              <div class="mb-4px text-11px text-slate-500 dark:text-slate-400">对比目标数据源</div>
              <NSelect v-model:value="diffForm.targetDsId" size="small" filterable :options="dsOptions" />
            </div>
            <div class="w-130px">
              <div class="mb-4px text-11px text-slate-500 dark:text-slate-400">目标 Schema</div>
              <NInput v-model:value="diffForm.targetSchemaName" size="small" clearable placeholder="全部" />
            </div>
            <NButton size="small" type="primary" :loading="diffLoading" @click="handleCompareSchemas">
              开始结构比对
            </NButton>
            <NButton
              v-if="canSubmitDdl && diffResult?.migrationDdl"
              size="small"
              type="warning"
              secondary
              :loading="submittingDiff"
              @click="handleSubmitDiffTicket"
            >
              提交增量同步审批单
            </NButton>
          </div>

          <div v-if="diffResult" class="grid grid-cols-1 gap-12px xl:grid-cols-12">
            <div
              class="rd-10px border border-slate-200/80 bg-white p-12px xl:col-span-7 dark:border-white/10 dark:bg-[#18191c]"
            >
              <div class="mb-8px flex flex-wrap gap-8px text-12px">
                <NTag size="small" :bordered="false" type="success">目标缺失表 {{ diffResult.addedTableCount }}</NTag>
                <NTag size="small" :bordered="false" type="warning">
                  字段差异表 {{ diffResult.modifiedTableCount }}
                </NTag>
                <NTag size="small" :bordered="false" type="error">目标多余表 {{ diffResult.removedTableCount }}</NTag>
                <NTag size="small" :bordered="false">完全一致 {{ diffResult.identicalTableCount }}</NTag>
              </div>
              <NDataTable
                size="small"
                :bordered="false"
                :columns="diffTableColumns"
                :data="diffResult.tableDiffs"
                :max-height="360"
              />
            </div>
            <div
              class="flex flex-col gap-8px rd-10px border border-slate-200/80 bg-white p-12px xl:col-span-5 dark:border-white/10 dark:bg-[#18191c]"
            >
              <div class="text-12px font-600">自动生成的安全增量迁移 DDL（{{ diffResult.targetDialect }}）</div>
              <div class="overflow-hidden rd-8px border border-slate-200/80 dark:border-white/10">
                <SqlCodeEditor
                  :model-value="diffResult.migrationDdl || '-- 未检测到需要补建或变更的表结构'"
                  :dialect="diffResult.targetDialect"
                  readonly
                  min-height="340px"
                  max-height="400px"
                />
              </div>
            </div>
          </div>
        </div>
      </NTabPane>

      <!-- Tab 3: 6 维质检批量导入 -->
      <NTabPane name="import" tab="6 维质检批量导入">
        <div class="mt-10px flex flex-col gap-12px">
          <div
            class="flex flex-col gap-10px rd-10px border border-slate-200/80 bg-white p-14px dark:border-white/10 dark:bg-[#18191c]"
          >
            <div class="grid grid-cols-1 gap-10px md:grid-cols-4">
              <div>
                <div class="mb-4px text-11px text-slate-500 dark:text-slate-400">目标数据源</div>
                <NSelect
                  v-model:value="importForm.dsId"
                  size="small"
                  filterable
                  :options="dsOptions"
                  @update:value="loadImportTablesForDs"
                />
              </div>
              <div>
                <div class="mb-4px text-11px text-slate-500 dark:text-slate-400">目标 Schema</div>
                <NInput v-model:value="importForm.schemaName" size="small" placeholder="public" />
              </div>
              <div>
                <div class="mb-4px text-11px text-slate-500 dark:text-slate-400">目标物理表</div>
                <NSelect
                  v-model:value="importForm.tableName"
                  size="small"
                  filterable
                  tag
                  :options="importTableOptions"
                  placeholder="选择或输入目标表名"
                />
              </div>
              <div class="flex items-end gap-8px">
                <NUpload
                  :max="1"
                  :default-upload="false"
                  accept=".csv,.xlsx,.xls,.json"
                  :show-file-list="false"
                  @change="handleImportFileChange"
                >
                  <NButton size="small" secondary>
                    {{ selectedImportFile ? `已选: ${selectedImportFile.name}` : '选择 CSV/XLSX/JSON' }}
                  </NButton>
                </NUpload>
                <NButton
                  v-if="canImport"
                  size="small"
                  type="primary"
                  :loading="importPreviewLoading"
                  @click="handlePreviewImport"
                >
                  6 维预检
                </NButton>
              </div>
            </div>

            <template v-if="importPreview">
              <NAlert v-if="importPreview.writeBlocked" type="error" :title="importPreview.blockReason" />

              <div
                class="flex flex-wrap items-center justify-between gap-8px rd-8px bg-slate-50 px-12px py-8px text-12px dark:bg-white/4"
              >
                <div class="flex flex-wrap items-center gap-10px tabular-nums">
                  <span>
                    总解析
                    <b>{{ importPreview.totalRows }}</b>
                    行
                  </span>
                  <NTag size="tiny" :bordered="false" type="success">合格 {{ importPreview.validRows }} 行</NTag>
                  <NTag size="tiny" :bordered="false" :type="importPreview.dirtyRows > 0 ? 'warning' : 'default'">
                    隔离问题 {{ importPreview.dirtyRows }} 行
                  </NTag>
                  <span class="text-11px text-slate-500 font-mono dark:text-slate-400">
                    SHA-256: {{ importPreview.fileSha256.slice(0, 18) }}...
                  </span>
                </div>
                <NPopconfirm
                  v-if="canImport && !importPreview.writeBlocked && importPreview.validRows > 0"
                  @positive-click="handleCommitImport"
                >
                  <template #trigger>
                    <NButton size="small" type="primary" :loading="importCommitting">
                      仅入库合格行 ({{ importPreview.validRows }} 行) 并留存问题回执
                    </NButton>
                  </template>
                  确认单事务写入 {{ importPreview.validRows }} 条合格记录至表
                  {{ importForm.tableName }}？问题行将记入隔离回执台账而不入主表。
                </NPopconfirm>
              </div>

              <div
                v-if="importPreview.dirtyIssues?.length"
                class="max-h-180px overflow-y-auto rd-6px border border-amber-300/60 p-8px text-11px dark:border-amber-500/30"
              >
                <div class="mb-4px text-amber-700 font-600 dark:text-amber-400">
                  问题隔离回执明细（前 {{ importPreview.dirtyIssues.length }} 条，脱敏不落敏感明文）
                </div>
                <div v-for="(iss, i) in importPreview.dirtyIssues" :key="i" class="py-2px">
                  第 {{ iss.rowIndex }} 行 · 字段 [{{ iss.columnName }}] ·
                  <b>{{ iss.dimension }}</b>
                  ：{{ iss.reason }}
                </div>
              </div>
            </template>
          </div>

          <div class="rd-10px border border-slate-200/80 bg-white p-12px dark:border-white/10 dark:bg-[#18191c]">
            <div class="mb-8px flex items-center justify-between">
              <span class="text-13px font-600">批量导入 SHA-256 对账与隔离回执历史</span>
              <NButton size="tiny" quaternary @click="loadImportJobs">刷新</NButton>
            </div>
            <NDataTable
              size="small"
              :bordered="false"
              :loading="importJobsLoading"
              :columns="importJobColumns"
              :data="importJobs"
              :scroll-x="960"
            />
          </div>
        </div>
      </NTabPane>
    </NTabs>
  </div>
</template>
