<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue';
import { useAuth } from '@/hooks/business/auth';
import {
  fetchCompileProcTargetDdl,
  fetchExecuteProcTargetDdl,
  fetchListProcDorisDatabases
} from '@/service/api/processing';
import { fetchGetDatasourceList } from '@/service/api/metadata/datasource';
import ProcSqlViewer from '../../components/proc-sql-viewer.vue';
import { formatTableModel } from '../../utils/proc-copy';

defineOptions({ name: 'ProcStep3DorisDdl' });

interface Props {
  task: Api.Processing.ProcTask;
  columns: Api.Processing.ProcTaskColumn[];
  pendingApprovalCount: number;
  /** 当独立嵌入抽屉且外层无向导主按钮时，可设为 true 突出建表 CTA */
  prominentAction?: boolean;
}

const props = withDefaults(defineProps<Props>(), {
  prominentAction: false
});
const ddlCfg = defineModel<Api.Processing.ProcTaskTargetDdl>('ddlCfg', { required: true });
const emit = defineEmits<{
  (e: 'ddlExecuted', result: Api.Processing.ProcTaskTargetDdl): void;
}>();

const { hasAuth } = useAuth();
const canPublishAuth = computed(() => hasAuth('processing:task:publish'));

const datasources = ref<Api.Metadata.Datasource[]>([]);
const loadingDatasources = ref(true);
const targetDatabases = ref<string[]>([]);
const loadingDbs = ref(false);
const compiling = ref(false);
const executing = ref(false);
const saveAsLogicalModel = ref(true);
const advancedStorageExpanded = ref(false);
const schemaViewMode = ref<'VISUAL' | 'DDL'>('VISUAL');
const draggingColKey = ref<string | null>(null);
const dragOverColKey = ref<string | null>(null);
const compileResult = ref<Api.Processing.DorisDdlCompileResult | null>(null);

const PUBLIC_STANDARD_COLUMNS = [
  { colName: 'zjlid', cnName: '主记录标识', dataType: 'VARCHAR(64)', deName: '信息主键编号' },
  { colName: 'sjlyxtfldm', cnName: '数据来源系统代码', dataType: 'VARCHAR(32)', deName: '数据来源系统分类代码' },
  { colName: 'cjd', cnName: '采集地行政区划', dataType: 'VARCHAR(16)', deName: '行政区划代码' },
  { colName: 'xxrksj', cnName: '信息入库时间', dataType: 'DATETIME', deName: '信息入库时间' },
  { colName: 'sjmgjb', cnName: '数据敏感级别', dataType: 'VARCHAR(8)', deName: '数据敏感级别代码' },
  { colName: 'bz', cnName: '备注', dataType: 'VARCHAR(500)', deName: '备注' }
] as const;

// 分区与索引编辑辅助
const partitionEnabled = ref(false);
const partitionCol = ref<string>('xxrksj');
const dynamicPartition = ref(true);
const partitionUnit = ref<'DAY' | 'MONTH'>('DAY');
const dynamicEnd = ref(7);
const dynamicStart = ref<number | null>(-1095);

const storageModelOptions = [
  { label: '主键更新', value: 'UNIQUE' },
  { label: '明细追加', value: 'DUPLICATE' },
  { label: '指标聚合', value: 'AGGREGATE' }
] as const;

const warehouseDatasourceOptions = computed(() =>
  datasources.value
    .filter(d => (d.dsType || '').toUpperCase().includes('DORIS'))
    .map(d => ({
      label: d.dsName,
      value: d.dsId
    }))
);

const targetDatabaseOptions = computed(() => targetDatabases.value.map(db => ({ label: db, value: db })));

const isTargetDsValidWarehouse = computed(() =>
  warehouseDatasourceOptions.value.some(opt => String(opt.value) === String(ddlCfg.value.targetDsId ?? ''))
);

const includedBizCols = computed(() => props.columns.filter(c => c.included !== '0' && c.isPublicCol !== '1'));

const orderedBizCols = computed(() =>
  [...includedBizCols.value].sort((a, b) => Number(a.sortOrder ?? 9999) - Number(b.sortOrder ?? 9999))
);

const keyColSet = computed(() => new Set((ddlCfg.value.keyColumnsJson || []).map(s => String(s).toLowerCase())));

const visiblePublicCols = computed(() => {
  if (props.task.includePublicCols === '0') return [];
  const bizNames = new Set(orderedBizCols.value.map(c => (c.targetColName || '').toLowerCase()));
  return PUBLIC_STANDARD_COLUMNS.filter(p => !bizNames.has(p.colName));
});

const totalSchemaColumnCount = computed(() => orderedBizCols.value.length + visiblePublicCols.value.length);

function moveBizColumn(fromIdx: number, toIdx: number) {
  const list = [...orderedBizCols.value];
  if (fromIdx < 0 || toIdx < 0 || fromIdx >= list.length || toIdx >= list.length || fromIdx === toIdx) return;
  const [moved] = list.splice(fromIdx, 1);
  list.splice(toIdx, 0, moved);
  list.forEach((col, idx) => {
    col.sortOrder = idx + 1;
  });
}

function handleColDragStart(colName: string) {
  draggingColKey.value = colName;
}

function handleColDragOver(e: DragEvent, colName: string) {
  e.preventDefault();
  dragOverColKey.value = colName;
}

function handleColDrop(targetColName: string) {
  const srcKey = draggingColKey.value;
  draggingColKey.value = null;
  dragOverColKey.value = null;
  if (!srcKey || srcKey === targetColName) return;
  const fromIdx = orderedBizCols.value.findIndex(c => c.sourceColName === srcKey);
  const toIdx = orderedBizCols.value.findIndex(c => c.sourceColName === targetColName);
  moveBizColumn(fromIdx, toIdx);
}

function handleColDragEnd() {
  draggingColKey.value = null;
  dragOverColKey.value = null;
}

const unalignedIncludedCols = computed(() =>
  includedBizCols.value.filter(c => c.deId == null || (c.stdApprovalStatus && c.stdApprovalStatus !== 'APPROVED'))
);

const isStandardizationBlocked = computed(
  () => props.pendingApprovalCount > 0 || includedBizCols.value.length === 0 || unalignedIncludedCols.value.length > 0
);

const hasAlterNeeded = computed(() =>
  Boolean(compileResult.value?.tableAlreadyExists && compileResult.value?.alterDdl?.trim())
);

const ddlPreviewText = computed(
  () => compileResult.value?.compiledDdl || ddlCfg.value.compiledDdl || '-- 点击「刷新预览」自动生成标准建表脚本'
);

const advancedStorageSummary = computed(() => {
  const model = formatTableModel(ddlCfg.value.tableModel);
  const bucket = !ddlCfg.value.bucketNum ? '自动分桶' : `${ddlCfg.value.bucketNum} 分桶`;
  const rep = `${ddlCfg.value.replicationNum || 1} 副本`;
  const part = partitionEnabled.value ? `按${partitionUnit.value === 'MONTH' ? '月' : '天'}分区` : '无时间分区';
  const idxCnt = (ddlCfg.value.indexConfigJson || []).length;
  return `${model} · ${bucket} · ${rep} · ${part} · ${idxCnt} 个索引`;
});

const allColumnOptions = computed(() => {
  const opts = props.columns
    .filter(c => c.included !== '0')
    .map(c => ({
      label: `${c.targetColName} (${c.targetDataType})`,
      value: c.targetColName
    }));
  if (props.task.includePublicCols !== '0') {
    for (const pub of ['zjlid', 'sjlyxtfldm', 'cjd', 'xxrksj', 'sjmgjb', 'bz']) {
      if (!opts.some(o => o.value === pub)) {
        opts.push({ label: `${pub} (公共数据项)`, value: pub });
      }
    }
  }
  return opts;
});

const timeColumnOptions = computed(() =>
  allColumnOptions.value.filter(
    o =>
      o.label.includes('DATE') ||
      o.label.includes('TIME') ||
      o.value === 'xxrksj' ||
      o.value.includes('sj') ||
      o.value.includes('rq')
  )
);

function syncPartitionToDdlCfg() {
  if (!partitionEnabled.value) {
    ddlCfg.value.partitionConfigJson = { enabled: false };
    return;
  }
  ddlCfg.value.partitionConfigJson = {
    enabled: true,
    partitionColumn: partitionCol.value,
    dynamicEnabled: dynamicPartition.value,
    timeUnit: partitionUnit.value,
    preCreateCount: dynamicEnd.value,
    start: dynamicStart.value
  };
}

function addIndexRow() {
  const list = [...(ddlCfg.value.indexConfigJson || [])];
  list.push({ columnName: allColumnOptions.value[0]?.value || '', indexType: 'INVERTED' });
  ddlCfg.value.indexConfigJson = list;
}

function removeIndexRow(idx: number) {
  const list = [...(ddlCfg.value.indexConfigJson || [])];
  list.splice(idx, 1);
  ddlCfg.value.indexConfigJson = list;
}

async function handleCompileDdl() {
  if (!props.task.taskId) {
    window.$message?.warning('请先暂存当前向导草稿后再预览建表脚本');
    return;
  }
  syncPartitionToDdlCfg();
  compiling.value = true;
  try {
    const res = await fetchCompileProcTargetDdl(props.task.taskId, ddlCfg.value);
    if (!res.error && res.data) {
      compileResult.value = res.data;
      ddlCfg.value.compiledDdl = res.data.compiledDdl;
      if (res.data.dynamicRetentionDays && !dynamicStart.value) {
        dynamicStart.value = -Math.abs(res.data.dynamicRetentionDays);
      }
    }
  } finally {
    compiling.value = false;
  }
}

async function handleExecuteDdl() {
  if (!canPublishAuth.value) {
    window.$message?.error('没有访问权限，请联系管理员授权');
    return;
  }
  if (props.pendingApprovalCount > 0) {
    window.$message?.warning('仍有待管理员审批的新增数据元或限定词，请待审批通过后再执行物理建表');
    return;
  }
  if (includedBizCols.value.length === 0 || unalignedIncludedCols.value.length > 0) {
    window.$message?.warning(
      `仍有 ${unalignedIncludedCols.value.length} 个参与字段未完成标准数据元对标，请返回第 2 步完成全部标准化后再建表`
    );
    return;
  }
  if (!props.task.taskId) return;
  syncPartitionToDdlCfg();
  executing.value = true;
  try {
    const res = await fetchExecuteProcTargetDdl(props.task.taskId, ddlCfg.value, saveAsLogicalModel.value);
    if (!res.error && res.data) {
      ddlCfg.value = { ...ddlCfg.value, ...res.data };
      window.$message?.success(
        res.data.executeStatus === 'SUCCESS' || res.data.executeStatus === 'ALTERED'
          ? res.data.executeStatus === 'ALTERED'
            ? '目标标准表结构变更成功并已同步元数据目录'
            : '目标标准表创建成功并已自动同步元数据目录'
          : `建表状态：${res.data.executeMessage || res.data.executeStatus}`
      );
      emit('ddlExecuted', res.data);
      await handleCompileDdl();
    }
  } finally {
    executing.value = false;
  }
}

async function loadTargetDatabases(dsId: CommonType.IdType | null | undefined) {
  if (!dsId) {
    targetDatabases.value = [];
    return;
  }
  loadingDbs.value = true;
  try {
    const res = await fetchListProcDorisDatabases(dsId);
    if (!res.error && res.data) {
      targetDatabases.value = res.data;
      const cur = (ddlCfg.value.targetDbName || '').trim();
      if (!cur || cur.toLowerCase() === 'default' || cur.toLowerCase() === 'internal') {
        const preferred =
          res.data.find(d => d.toLowerCase().includes('dwd')) ||
          res.data.find(d => d.toLowerCase().includes('dwb')) ||
          res.data[0] ||
          '';
        if (preferred) {
          ddlCfg.value.targetDbName = preferred;
        }
      }
    }
  } finally {
    loadingDbs.value = false;
  }
}

async function loadDatasources() {
  loadingDatasources.value = true;
  try {
    const res = await fetchGetDatasourceList({ pageNum: 1, pageSize: 100 });
    if (!res.error && res.data?.rows) {
      datasources.value = res.data.rows;
      if ((!ddlCfg.value.targetDsId || !isTargetDsValidWarehouse.value) && warehouseDatasourceOptions.value.length) {
        ddlCfg.value.targetDsId = warehouseDatasourceOptions.value[0].value;
        if (['default', 'internal'].includes((ddlCfg.value.targetDbName || '').trim().toLowerCase())) {
          ddlCfg.value.targetDbName = '';
        }
      }
      if (ddlCfg.value.targetDsId) {
        await loadTargetDatabases(ddlCfg.value.targetDsId);
      }
    }
  } finally {
    loadingDatasources.value = false;
  }
}

watch(
  () => ddlCfg.value.targetDsId,
  newDsId => {
    if (newDsId && isTargetDsValidWarehouse.value) {
      loadTargetDatabases(newDsId);
    }
  }
);

watch(
  () => ddlCfg.value.partitionConfigJson,
  cfg => {
    if (cfg && typeof cfg === 'object') {
      partitionEnabled.value = Boolean(cfg.enabled);
      if (cfg.partitionColumn || cfg.partitionCol) partitionCol.value = String(cfg.partitionColumn || cfg.partitionCol);
      if (cfg.timeUnit === 'MONTH' || cfg.timeUnit === 'DAY') partitionUnit.value = cfg.timeUnit;
      if (cfg.dynamicEnabled !== undefined || cfg.dynamic !== undefined) {
        dynamicPartition.value = Boolean(cfg.dynamicEnabled ?? cfg.dynamic);
      }
      if (cfg.start !== undefined && cfg.start !== null) dynamicStart.value = Number(cfg.start);
      if (cfg.preCreateCount !== undefined || cfg.end !== undefined) {
        dynamicEnd.value = Number(cfg.preCreateCount ?? cfg.end);
      }
    }
  },
  { immediate: true }
);

onMounted(async () => {
  await loadDatasources();
  if (props.task.taskId) {
    await handleCompileDdl();
  }
});
</script>

<template>
  <div class="mx-auto flex max-w-[1360px] flex-col gap-4">
    <!-- 区块 1：标准表基础配置（清晰 3 列网格 + 高级存储折叠，零原始 SQL 噪音） -->
    <section class="proc-elevated-sheet overflow-hidden">
      <header
        class="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--proc-border)] px-5 py-3.5"
      >
        <div class="flex flex-wrap items-baseline gap-2.5">
          <h2 class="proc-section-title">标准表配置</h2>
          <span
            v-if="ddlCfg.executeStatus === 'SUCCESS' || ddlCfg.executeStatus === 'ALTERED'"
            class="text-xs text-rose-700 dark:text-rose-400"
          >
            （注意：修改表名、增删字段或调整列类型后，请重新点击「同步变更表结构」生效）
          </span>
          <span v-else class="text-xs proc-ink-3">核对目标数仓表名、主键排序列与物理存储参数</span>
        </div>

        <span
          v-if="ddlCfg.targetDbName && ddlCfg.targetTableName"
          class="proc-pill proc-pill-neutral !py-0 font-mono text-[11.5px]"
        >
          {{ ddlCfg.targetDbName }}.{{ ddlCfg.targetTableName }}
        </span>
      </header>

      <!-- 前置门禁提醒（仅阻断或缺少目标数仓时展示） -->
      <div
        v-if="isStandardizationBlocked || (!loadingDatasources && !warehouseDatasourceOptions.length)"
        class="flex flex-col gap-2 border-b border-[var(--proc-border)] px-5 py-3"
      >
        <div
          v-if="pendingApprovalCount > 0"
          class="flex items-center gap-2 rounded-lg border border-[var(--proc-warn-border)] bg-[var(--proc-warn-soft)] px-3 py-2 text-xs text-amber-800 dark:text-amber-300"
        >
          <icon-carbon-warning-alt class="shrink-0 text-14px" />
          <span>
            仍有
            <strong>{{ pendingApprovalCount }}</strong>
            个字段的新标准待审批，暂支持预览脚本，审批通过后解锁建表。
          </span>
        </div>
        <div
          v-else-if="includedBizCols.length === 0 || unalignedIncludedCols.length > 0"
          class="flex items-center gap-2 rounded-lg border border-[var(--proc-warn-border)] bg-[var(--proc-warn-soft)] px-3 py-2 text-xs text-amber-800 dark:text-amber-300"
        >
          <icon-carbon-warning-alt class="shrink-0 text-14px" />
          <span>
            {{
              includedBizCols.length === 0
                ? '未勾选参与标准化的业务字段，请返回第 2 步完成对标后再建表。'
                : `仍有 ${unalignedIncludedCols.length} 个参与标准化的字段未绑定标准数据元，请返回第 2 步补齐或设为不对标。`
            }}
          </span>
        </div>
        <div
          v-if="!loadingDatasources && !warehouseDatasourceOptions.length"
          class="flex items-center gap-2 rounded-lg border border-[var(--proc-err-border)] bg-[var(--proc-err-soft)] px-3 py-2 text-xs text-rose-700 dark:text-rose-300"
        >
          <icon-carbon-warning-alt class="shrink-0 text-14px" />
          <span>尚未配置目标分析数仓数据源，请先前往数据源管理注册目标数仓。</span>
        </div>
      </div>

      <NForm label-placement="top" size="small" :show-feedback="false" class="flex flex-col gap-4 p-5">
        <!-- 核心配置：清爽 3 列分布 -->
        <div class="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <NFormItem label="目标数仓数据源" required>
            <NSelect
              v-model:value="ddlCfg.targetDsId"
              filterable
              :options="warehouseDatasourceOptions"
              placeholder="选择目标分析数仓"
            />
          </NFormItem>
          <NFormItem label="目标数据库" required>
            <NSelect
              v-model:value="ddlCfg.targetDbName"
              filterable
              tag
              :loading="loadingDbs"
              :options="targetDatabaseOptions"
              placeholder="选择或输入目标库名"
            />
          </NFormItem>
          <NFormItem label="标准物理表名" required>
            <NInput v-model:value="ddlCfg.targetTableName" class="font-mono" placeholder="如：dwd_std_person_contact" />
          </NFormItem>
        </div>

        <div class="grid grid-cols-1 gap-4 lg:grid-cols-3">
          <NFormItem label="业务主键 / 排序键列（按顺序前置到建表首列）" required class="lg:col-span-2">
            <NSelect
              v-model:value="ddlCfg.keyColumnsJson"
              multiple
              filterable
              :options="allColumnOptions"
              placeholder="选择主键或排序列（支持多选）"
            />
          </NFormItem>
          <div class="proc-recessed flex items-center justify-between gap-3 self-end px-3.5 py-2">
            <div class="min-w-0">
              <div class="text-xs font-semibold proc-ink-1">同步沉淀为逻辑模型</div>
              <div class="mt-0.5 truncate text-[11px] proc-ink-3">建表后自动归档为可复用逻辑模型资产</div>
            </div>
            <NSwitch v-model:value="saveAsLogicalModel" size="small" />
          </div>
        </div>

        <!-- 渐进披露区：高级存储模型、分桶、分区与索引配置 -->
        <div class="proc-disclosure">
          <button
            type="button"
            class="proc-disclosure-trigger"
            :aria-expanded="advancedStorageExpanded"
            @click="advancedStorageExpanded = !advancedStorageExpanded"
          >
            <div class="min-w-0 flex-1">
              <div class="text-[13px] font-semibold proc-ink-1">高级存储、分桶、分区与索引配置</div>
              <div class="mt-0.5 truncate text-xs proc-ink-3">{{ advancedStorageSummary }}</div>
            </div>
            <icon-carbon-chevron-down
              class="shrink-0 text-15px proc-ink-2 transition-transform"
              :class="{ 'rotate-180': advancedStorageExpanded }"
            />
          </button>

          <div
            v-if="advancedStorageExpanded"
            class="flex flex-col gap-3.5 border-t border-[var(--proc-border)] bg-[var(--proc-bg-surface)] p-4"
          >
            <div class="grid grid-cols-1 gap-4 lg:grid-cols-3">
              <NFormItem label="存储模型">
                <div class="proc-segmented w-full">
                  <button
                    v-for="opt in storageModelOptions"
                    :key="opt.value"
                    type="button"
                    class="proc-seg-btn flex-1 justify-center"
                    :class="{ 'is-selected': ddlCfg.tableModel === opt.value }"
                    @click="ddlCfg.tableModel = opt.value"
                  >
                    {{ opt.label }}
                  </button>
                </div>
              </NFormItem>

              <NFormItem label="哈希分桶列" required>
                <NSelect
                  v-model:value="ddlCfg.bucketColumnsJson"
                  multiple
                  filterable
                  :options="allColumnOptions"
                  placeholder="主键更新模型下须为主键列子集"
                />
              </NFormItem>

              <div class="grid grid-cols-2 gap-3">
                <NFormItem label="分桶数 (0=自动)">
                  <NInputNumber v-model:value="ddlCfg.bucketNum" :min="0" :max="128" class="w-full" />
                </NFormItem>
                <NFormItem label="数据副本数">
                  <NInputNumber v-model:value="ddlCfg.replicationNum" :min="1" :max="5" class="w-full" />
                </NFormItem>
              </div>
            </div>

            <div class="grid grid-cols-1 gap-3.5 lg:grid-cols-2">
              <!-- 时间分区与动态回收 -->
              <div class="proc-recessed px-3.5 py-2.5">
                <div class="flex items-center justify-between gap-2">
                  <div class="flex flex-col">
                    <span class="text-xs font-medium proc-ink-1">时间分区与动态回收</span>
                    <span class="text-[11.5px] proc-ink-3">联动第 1 步存储周期自动配置数据生命周期</span>
                  </div>
                  <NSwitch v-model:value="partitionEnabled" size="small" />
                </div>
                <div
                  v-if="partitionEnabled"
                  class="mt-3 grid grid-cols-2 gap-2.5 border-t border-[var(--proc-border)] pt-3"
                >
                  <NFormItem label="分区时间列">
                    <NSelect v-model:value="partitionCol" :options="timeColumnOptions" filterable tag />
                  </NFormItem>
                  <NFormItem label="分区粒度">
                    <NSelect
                      v-model:value="partitionUnit"
                      :options="[
                        { label: '按天分区', value: 'DAY' },
                        { label: '按月分区', value: 'MONTH' }
                      ]"
                    />
                  </NFormItem>
                  <NFormItem label="回收起点（天/月前）">
                    <NInputNumber v-model:value="dynamicStart" :max="0" placeholder="-1095" class="w-full" />
                  </NFormItem>
                  <NFormItem label="预建未来分区数">
                    <NInputNumber v-model:value="dynamicEnd" :min="1" :max="30" class="w-full" />
                  </NFormItem>
                </div>
              </div>

              <!-- 加速索引与主键合并 -->
              <div class="flex flex-col gap-3">
                <div
                  v-if="ddlCfg.tableModel === 'UNIQUE'"
                  class="proc-recessed flex items-center justify-between gap-3 px-3.5 py-2.5"
                >
                  <div class="flex flex-col">
                    <span class="text-xs font-medium proc-ink-1">主键更新合并加速</span>
                    <span class="text-[11.5px] proc-ink-3">主键去重与点查场景推荐开启，显著提升查询性能</span>
                  </div>
                  <NSwitch v-model:value="ddlCfg.enableMow" size="small" checked-value="1" unchecked-value="0" />
                </div>

                <div class="proc-recessed px-3.5 py-2.5">
                  <div class="flex items-center justify-between gap-2">
                    <div class="flex flex-col">
                      <span class="text-xs font-medium proc-ink-1">查询加速索引</span>
                      <span class="text-[11.5px] proc-ink-3">支持全文倒排索引与高基数等值过滤索引</span>
                    </div>
                    <button type="button" class="proc-tool-btn !h-6.5 !px-2 !text-xs" @click="addIndexRow">
                      <icon-carbon-add class="text-13px" />
                      <span>添加索引</span>
                    </button>
                  </div>
                  <div
                    v-if="ddlCfg.indexConfigJson?.length"
                    class="mt-2.5 flex flex-col gap-2 border-t border-[var(--proc-border)] pt-2.5"
                  >
                    <div v-for="(idx, i) in ddlCfg.indexConfigJson" :key="i" class="flex items-center gap-2">
                      <NSelect
                        v-model:value="idx.columnName"
                        size="tiny"
                        :options="allColumnOptions"
                        filterable
                        placeholder="选择索引列"
                        class="min-w-0 flex-1"
                      />
                      <NSelect
                        v-model:value="idx.indexType"
                        size="tiny"
                        :style="{ width: '148px' }"
                        :options="[
                          { label: '全文倒排索引', value: 'INVERTED' },
                          { label: '等值过滤索引', value: 'BLOOM_FILTER' }
                        ]"
                      />
                      <button
                        type="button"
                        class="proc-row-icon-btn is-danger"
                        aria-label="删除索引"
                        @click="removeIndexRow(i)"
                      >
                        <icon-carbon-trash-can class="text-14px" />
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </NForm>
    </section>

    <!-- 区块 2：可视化标准表字段清单（默认） ⇄ DDL 建表脚本（一键切换） -->
    <section class="proc-elevated-sheet flex flex-col overflow-hidden">
      <header
        class="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--proc-border)] px-5 py-3.5"
      >
        <div class="flex flex-wrap items-center gap-2.5">
          <h2 class="proc-section-title">标准表字段</h2>
          <span class="proc-pill proc-pill-neutral !py-0 font-mono text-[11px] proc-tabular">
            共 {{ totalSchemaColumnCount }} 列{{
              visiblePublicCols.length ? ` · 含 ${visiblePublicCols.length} 项公共数据项` : ''
            }}
          </span>
          <span v-if="schemaViewMode === 'VISUAL'" class="hidden text-xs proc-ink-3 sm:inline">
            （支持上下拖拽或点击箭头调整字段顺序）
          </span>
          <span
            v-if="compileResult"
            class="proc-pill !py-0 !text-[11px]"
            :class="compileResult.valid ? 'proc-pill-ok' : 'proc-pill-err'"
          >
            <span
              class="h-1.5 w-1.5 rounded-full"
              :class="compileResult.valid ? 'bg-emerald-600 dark:bg-emerald-400' : 'bg-rose-600 dark:bg-rose-400'"
            />
            {{ compileResult.valid ? '结构校验通过' : '存在错误' }}
          </span>
        </div>

        <div class="flex flex-wrap items-center gap-2">
          <div class="proc-segmented !h-7.5" role="tablist" aria-label="标准表视图切换">
            <button
              type="button"
              role="tab"
              :aria-selected="schemaViewMode === 'VISUAL'"
              class="proc-seg-btn !h-6.5 !text-xs"
              :class="{ 'is-selected': schemaViewMode === 'VISUAL' }"
              @click="schemaViewMode = 'VISUAL'"
            >
              可视化表结构
            </button>
            <button
              type="button"
              role="tab"
              :aria-selected="schemaViewMode === 'DDL'"
              class="proc-seg-btn !h-6.5 !text-xs"
              :class="{ 'is-selected': schemaViewMode === 'DDL' }"
              @click="schemaViewMode = 'DDL'"
            >
              建表脚本预览
            </button>
          </div>

          <button type="button" class="proc-ghost-btn !h-7.5 !text-xs" :disabled="compiling" @click="handleCompileDdl">
            <icon-carbon-renew class="text-13px" :class="{ 'animate-spin': compiling }" />
            <span>刷新校验</span>
          </button>

          <button
            v-if="canPublishAuth"
            type="button"
            :class="
              prominentAction
                ? 'proc-primary-btn !h-8 !rounded-full !px-3.5 !text-xs'
                : 'proc-tool-btn is-active !h-8 !rounded-full !px-3.5 !text-xs'
            "
            :disabled="executing || isStandardizationBlocked || (compileResult != null && !compileResult.valid)"
            @click="handleExecuteDdl"
          >
            <icon-carbon-table-split class="text-13px" />
            <span>{{ executing ? '执行中...' : hasAlterNeeded ? '同步变更表结构' : '一键创建标准表' }}</span>
          </button>
        </div>
      </header>

      <!-- 状态与编译反馈提示区（双视图共享） -->
      <div
        v-if="
          ddlCfg.executeStatus === 'SUCCESS' ||
          ddlCfg.executeStatus === 'ALTERED' ||
          compileResult?.errors?.length ||
          compileResult?.warnings?.length
        "
        class="flex flex-col gap-2 border-b border-[var(--proc-border)] px-5 py-3"
      >
        <div
          v-if="ddlCfg.executeStatus === 'SUCCESS' || ddlCfg.executeStatus === 'ALTERED'"
          class="flex items-center gap-2 rounded-lg border border-[var(--proc-ok-border)] bg-[var(--proc-ok-soft)] px-3 py-2 text-xs text-emerald-800 dark:text-emerald-300"
        >
          <icon-carbon-checkmark-filled class="shrink-0 text-14px" />
          <span>
            目标标准表
            <strong class="mx-1 font-mono">{{ ddlCfg.targetDbName }}.{{ ddlCfg.targetTableName }}</strong>
            {{ ddlCfg.executeStatus === 'ALTERED' ? '已完成表结构变更' : '已创建完成' }}
            <span class="ml-1 opacity-80">({{ ddlCfg.executedTime || '刚刚' }})</span>
          </span>
        </div>

        <div
          v-for="(err, i) in compileResult?.errors || []"
          :key="`err-${i}`"
          class="flex items-start gap-2 rounded-lg border border-[var(--proc-err-border)] bg-[var(--proc-err-soft)] px-3 py-2 text-xs text-rose-700 dark:text-rose-300"
        >
          <icon-carbon-misuse-outline class="mt-0.5 shrink-0 text-14px" />
          <span>{{ err }}</span>
        </div>

        <div
          v-for="(w, i) in compileResult?.warnings || []"
          :key="`warn-${i}`"
          class="flex items-start gap-2 rounded-lg border border-[var(--proc-warn-border)] bg-[var(--proc-warn-soft)] px-3 py-2 text-xs text-amber-800 dark:text-amber-300"
        >
          <icon-carbon-warning-alt class="mt-0.5 shrink-0 text-14px" />
          <span>{{ w }}</span>
        </div>
      </div>

      <!-- 视图 A（默认）：可视化目标标准表字段清单（支持拖拽排序） -->
      <div v-if="schemaViewMode === 'VISUAL'" class="overflow-x-auto">
        <table class="w-full border-collapse text-left text-xs">
          <thead>
            <tr class="border-b border-[var(--proc-border)] bg-[var(--proc-bg-recessed)] proc-ink-3">
              <th class="w-[68px] px-4 py-2.5 font-semibold">序号</th>
              <th class="min-w-[180px] px-4 py-2.5 font-semibold">目标字段名称</th>
              <th class="min-w-[160px] px-4 py-2.5 font-semibold">字段中文名</th>
              <th class="w-[148px] px-4 py-2.5 font-semibold">字段类型</th>
              <th class="w-[130px] px-4 py-2.5 font-semibold">对标限定词</th>
              <th class="min-w-[150px] px-4 py-2.5 font-semibold">对标数据元</th>
              <th class="w-[72px] px-4 py-2.5 font-semibold">可空</th>
              <th class="w-[92px] px-4 py-2.5 text-right font-semibold">调整顺序</th>
            </tr>
          </thead>
          <tbody class="divide-y divide-[var(--proc-border)]">
            <tr
              v-for="(col, idx) in orderedBizCols"
              :key="col.sourceColName"
              draggable="true"
              class="transition-colors hover:bg-[var(--proc-bg-hover)]"
              :class="{
                'opacity-50': draggingColKey === col.sourceColName,
                'bg-[var(--proc-accent-soft)]': dragOverColKey === col.sourceColName
              }"
              @dragstart="handleColDragStart(col.sourceColName)"
              @dragover="handleColDragOver($event, col.sourceColName)"
              @drop="handleColDrop(col.sourceColName)"
              @dragend="handleColDragEnd"
            >
              <td class="px-4 py-2.5">
                <div class="flex items-center gap-1.5 font-mono proc-ink-3 proc-tabular">
                  <icon-carbon-draggable class="cursor-grab text-13px opacity-60" />
                  <span>{{ idx + 1 }}</span>
                </div>
              </td>
              <td class="px-4 py-2.5">
                <div class="flex items-center gap-1.5">
                  <span class="font-mono font-semibold proc-ink-1">{{ col.targetColName || col.sourceColName }}</span>
                  <span
                    v-if="keyColSet.has((col.targetColName || col.sourceColName || '').toLowerCase())"
                    class="proc-pill proc-pill-warn !px-1 !py-0 !text-[10px] font-mono"
                  >
                    PK
                  </span>
                </div>
              </td>
              <td class="px-4 py-2.5 proc-ink-1">{{ col.targetColComment || col.itemName || col.deCnName || '—' }}</td>
              <td class="px-4 py-2.5 font-mono proc-ink-2">{{ col.targetDataType || 'VARCHAR(128)' }}</td>
              <td class="px-4 py-2.5">
                <div v-if="(col.dqNamesJson || []).length" class="flex flex-wrap gap-1">
                  <span
                    v-for="dq in col.dqNamesJson"
                    :key="dq"
                    class="proc-pill proc-pill-accent !px-1.5 !py-0 !text-[10.5px]"
                  >
                    {{ dq }}
                  </span>
                </div>
                <span v-else class="proc-ink-3">—</span>
              </td>
              <td class="px-4 py-2.5 proc-ink-2">{{ col.deCnName || '未对标' }}</td>
              <td class="px-4 py-2.5 proc-ink-3">{{ col.targetNullable === '0' ? '非空' : '允许' }}</td>
              <td class="px-4 py-2.5 text-right">
                <div class="inline-flex items-center gap-0.5">
                  <button
                    type="button"
                    class="proc-row-icon-btn !h-6 !w-6"
                    aria-label="上移字段"
                    :disabled="idx === 0"
                    @click="moveBizColumn(idx, idx - 1)"
                  >
                    <icon-carbon-arrow-up class="text-12px" />
                  </button>
                  <button
                    type="button"
                    class="proc-row-icon-btn !h-6 !w-6"
                    aria-label="下移字段"
                    :disabled="idx === orderedBizCols.length - 1"
                    @click="moveBizColumn(idx, idx + 1)"
                  >
                    <icon-carbon-arrow-down class="text-12px" />
                  </button>
                </div>
              </td>
            </tr>

            <!-- 自动补充的 6 项标准公共数据项 -->
            <tr v-for="(pub, pIdx) in visiblePublicCols" :key="pub.colName" class="bg-[var(--proc-bg-recessed)]/55">
              <td class="px-4 py-2.5 font-mono proc-ink-3 proc-tabular">{{ orderedBizCols.length + pIdx + 1 }}</td>
              <td class="px-4 py-2.5">
                <div class="flex items-center gap-1.5">
                  <span class="font-mono font-medium proc-ink-2">{{ pub.colName }}</span>
                  <span
                    v-if="keyColSet.has(pub.colName)"
                    class="proc-pill proc-pill-warn !px-1 !py-0 !text-[10px] font-mono"
                  >
                    PK
                  </span>
                </div>
              </td>
              <td class="px-4 py-2.5 proc-ink-2">{{ pub.cnName }}</td>
              <td class="px-4 py-2.5 font-mono proc-ink-3">{{ pub.dataType }}</td>
              <td class="px-4 py-2.5 proc-ink-3">—</td>
              <td class="px-4 py-2.5 proc-ink-3">{{ pub.deName }}</td>
              <td class="px-4 py-2.5 proc-ink-3">{{ pub.colName === 'zjlid' ? '非空' : '允许' }}</td>
              <td class="px-4 py-2.5 text-right">
                <span class="proc-pill proc-pill-neutral !px-1.5 !py-0 !text-[10px]">公共数据项</span>
              </td>
            </tr>
          </tbody>
        </table>
      </div>

      <!-- 视图 B：双主题自适应建表脚本视窗 -->
      <div v-else class="flex flex-col gap-3 p-5">
        <ProcSqlViewer
          :model-value="ddlPreviewText"
          title="标准建表脚本"
          :badge="compileResult?.orderedAllColumns?.length ? `${compileResult.orderedAllColumns.length} 列` : ''"
          min-height="340px"
          max-height="500px"
        />

        <ProcSqlViewer
          v-if="hasAlterNeeded"
          :model-value="compileResult?.alterDdl || ''"
          :title="`表结构变更脚本（新增 ${compileResult?.addedColumnsInAlter?.length || 0} 列）`"
          tone="warn"
          min-height="120px"
          max-height="220px"
        />
      </div>
    </section>
  </div>
</template>
