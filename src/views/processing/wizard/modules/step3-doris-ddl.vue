<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue';
import { useAuth } from '@/hooks/business/auth';
import {
  fetchCompileProcTargetDdl,
  fetchExecuteProcTargetDdl,
  fetchListProcDorisDatabases
} from '@/service/api/processing';
import { fetchGetDatasourceList } from '@/service/api/metadata/datasource';

defineOptions({ name: 'ProcStep3DorisDdl' });

interface Props {
  task: Api.Processing.ProcTask;
  columns: Api.Processing.ProcTaskColumn[];
  pendingApprovalCount: number;
}

const props = defineProps<Props>();
const ddlCfg = defineModel<Api.Processing.ProcTaskTargetDdl>('ddlCfg', { required: true });
const emit = defineEmits<{
  (e: 'ddlExecuted', result: Api.Processing.ProcTaskTargetDdl): void;
}>();

const { hasAuth } = useAuth();
const canPublishAuth = computed(() => hasAuth('processing:task:publish'));

const datasources = ref<Api.Metadata.Datasource[]>([]);
const dorisDatabases = ref<string[]>([]);
const loadingDbs = ref(false);
const compiling = ref(false);
const executing = ref(false);
const saveAsLogicalModel = ref(true);
const compileResult = ref<Api.Processing.DorisDdlCompileResult | null>(null);

// 分区与索引编辑辅助
const partitionEnabled = ref(false);
const partitionCol = ref<string>('xxrksj');
const dynamicPartition = ref(true);
const partitionUnit = ref<'DAY' | 'MONTH'>('DAY');
const dynamicEnd = ref(7);
const dynamicStart = ref<number | null>(-1095);

const dorisDatasourceOptions = computed(() =>
  datasources.value
    .filter(d => (d.dsType || '').toUpperCase().includes('DORIS'))
    .map(d => ({
      label: `${d.dsName} (${d.dsType})`,
      value: d.dsId
    }))
);

const dorisDatabaseOptions = computed(() => dorisDatabases.value.map(db => ({ label: db, value: db })));

const isTargetDsValidDoris = computed(() =>
  dorisDatasourceOptions.value.some(opt => String(opt.value) === String(ddlCfg.value.targetDsId ?? ''))
);

const includedBizCols = computed(() => props.columns.filter(c => c.included !== '0' && c.isPublicCol !== '1'));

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
  () => compileResult.value?.compiledDdl || ddlCfg.value.compiledDdl || '-- 点击「刷新预览」生成标准 Doris 建表语句'
);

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
        opts.push({ label: `${pub} (公共管理列)`, value: pub });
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

async function copySql(text: string, label = 'DDL') {
  if (!text.trim()) return;
  try {
    await navigator.clipboard.writeText(text);
    window.$message?.success(`已复制${label}脚本到剪贴板`);
  } catch {
    window.$message?.warning('复制失败，请手动选中复制');
  }
}

async function handleCompileDdl() {
  if (!props.task.taskId) {
    window.$message?.warning('请先保存当前向导草稿后再预览建表语句');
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
      `仍有 ${unalignedIncludedCols.value.length} 个参与字段未完成标准数据元对标，请返回第 2 步完成全部标准化（或取消「入标」剔除）后再建表`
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
            ? '目标标准表结构演进成功并已同步元数据目录'
            : 'Doris 标准表物理创建成功并已自动同步元数据目录'
          : `建表状态：${res.data.executeMessage || res.data.executeStatus}`
      );
      emit('ddlExecuted', res.data);
      await handleCompileDdl();
    }
  } finally {
    executing.value = false;
  }
}

async function loadDorisDatabases(dsId: CommonType.IdType | null | undefined) {
  if (!dsId) {
    dorisDatabases.value = [];
    return;
  }
  loadingDbs.value = true;
  try {
    const res = await fetchListProcDorisDatabases(dsId);
    if (!res.error && res.data) {
      dorisDatabases.value = res.data;
      const cur = (ddlCfg.value.targetDbName || '').trim();
      if (!cur || cur.toLowerCase() === 'default' || cur.toLowerCase() === 'internal') {
        const preferred =
          res.data.find(d => d.toLowerCase().includes('dwd')) ||
          res.data.find(d => d.toLowerCase().includes('dwb')) ||
          res.data.find(d => d.toLowerCase().includes('doris')) ||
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
  const res = await fetchGetDatasourceList({ pageNum: 1, pageSize: 100 });
  if (!res.error && res.data?.rows) {
    datasources.value = res.data.rows;
    if ((!ddlCfg.value.targetDsId || !isTargetDsValidDoris.value) && dorisDatasourceOptions.value.length) {
      ddlCfg.value.targetDsId = dorisDatasourceOptions.value[0].value;
      if (['default', 'internal'].includes((ddlCfg.value.targetDbName || '').trim().toLowerCase())) {
        ddlCfg.value.targetDbName = '';
      }
    }
    if (ddlCfg.value.targetDsId) {
      await loadDorisDatabases(ddlCfg.value.targetDsId);
    }
  }
}

watch(
  () => ddlCfg.value.targetDsId,
  newDsId => {
    if (newDsId && isTargetDsValidDoris.value) {
      loadDorisDatabases(newDsId);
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
  <div class="grid grid-cols-1 items-stretch gap-3.5 xl:grid-cols-12">
    <!-- 左栏：可视化 Doris 建表参数配置（单容器发丝线分组） -->
    <section
      class="flex flex-col overflow-hidden rounded-xl border border-slate-200/90 bg-white shadow-[0_1px_3px_rgba(15,23,42,0.04)] xl:col-span-6 dark:border-neutral-800 dark:bg-neutral-950"
    >
      <header
        class="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-4 py-3 dark:border-neutral-800/80"
      >
        <span class="text-sm text-slate-900 font-semibold dark:text-neutral-100">Doris 标准表建模</span>
        <span
          v-if="ddlCfg.targetDbName && ddlCfg.targetTableName"
          class="rounded bg-slate-100 px-2 py-0.5 text-[11px] text-slate-600 font-mono dark:bg-neutral-800 dark:text-neutral-300"
        >
          {{ ddlCfg.targetDbName }}.{{ ddlCfg.targetTableName }}
        </span>
      </header>

      <!-- 前置门禁提醒（仅阻断或缺少 Doris 源时展示） -->
      <div
        v-if="isStandardizationBlocked || !dorisDatasourceOptions.length"
        class="flex flex-col gap-2 border-b border-slate-100 px-4 py-2.5 dark:border-neutral-800/80"
      >
        <div
          v-if="pendingApprovalCount > 0"
          class="flex items-center gap-2 rounded-lg bg-amber-50/70 px-3 py-2 text-xs text-amber-800 dark:bg-amber-950/30 dark:text-amber-300"
        >
          <icon-carbon-warning-alt class="shrink-0 text-14px" />
          <span>
            仍有
            <strong>{{ pendingApprovalCount }}</strong>
            个字段的新标准待审批，暂支持预览 DDL，审批通过后解锁建表。
          </span>
        </div>
        <div
          v-else-if="includedBizCols.length === 0 || unalignedIncludedCols.length > 0"
          class="flex items-center gap-2 rounded-lg bg-amber-50/70 px-3 py-2 text-xs text-amber-800 dark:bg-amber-950/30 dark:text-amber-300"
        >
          <icon-carbon-warning-alt class="shrink-0 text-14px" />
          <span>
            {{
              includedBizCols.length === 0
                ? '未勾选参与落表的业务字段，请返回第 2 步勾选并完成对标后再建表。'
                : `仍有 ${unalignedIncludedCols.length} 个入标字段未绑定标准数据元，请返回第 2 步补齐或剔除。`
            }}
          </span>
        </div>
        <div
          v-if="!dorisDatasourceOptions.length"
          class="flex items-center gap-2 rounded-lg bg-rose-50/70 px-3 py-2 text-xs text-rose-700 dark:bg-rose-950/30 dark:text-rose-300"
        >
          <icon-carbon-warning-alt class="shrink-0 text-14px" />
          <span>尚未配置 Doris 数据源，请先前往数据源管理注册 Doris 目标数仓。</span>
        </div>
      </div>

      <NForm
        label-placement="top"
        size="small"
        :show-feedback="false"
        class="divide-y divide-slate-100 dark:divide-neutral-800/80"
      >
        <!-- 分组 1：目标位置 -->
        <div class="p-4">
          <div class="mb-3 text-xs text-slate-500 font-semibold dark:text-neutral-400">目标位置</div>
          <div class="grid grid-cols-1 gap-3 md:grid-cols-12">
            <NFormItem label="目标 Doris 数据源" required class="md:col-span-7">
              <NSelect
                v-model:value="ddlCfg.targetDsId"
                filterable
                :options="dorisDatasourceOptions"
                placeholder="选择目标 Doris 数仓"
              />
            </NFormItem>
            <NFormItem label="目标数据库" required class="md:col-span-5">
              <NSelect
                v-model:value="ddlCfg.targetDbName"
                filterable
                tag
                :loading="loadingDbs"
                :options="dorisDatabaseOptions"
                placeholder="选择或输入库名"
              />
            </NFormItem>
            <NFormItem label="标准物理表名" required class="md:col-span-12">
              <NInput
                v-model:value="ddlCfg.targetTableName"
                class="font-mono"
                placeholder="如：dwd_std_person_contact"
              />
            </NFormItem>
          </div>
        </div>

        <!-- 分组 2：存储模型与数据分布 -->
        <div class="p-4">
          <div class="mb-3 text-xs text-slate-500 font-semibold dark:text-neutral-400">存储模型与分布</div>
          <div class="space-y-3">
            <NFormItem label="Doris 存储模型">
              <NRadioGroup v-model:value="ddlCfg.tableModel" size="small" class="w-full !flex">
                <NRadioButton value="UNIQUE" class="flex-1 text-center">主键 (UNIQUE)</NRadioButton>
                <NRadioButton value="DUPLICATE" class="flex-1 text-center">明细 (DUPLICATE)</NRadioButton>
                <NRadioButton value="AGGREGATE" class="flex-1 text-center">聚合 (AGGREGATE)</NRadioButton>
              </NRadioGroup>
            </NFormItem>

            <div
              v-if="ddlCfg.tableModel === 'UNIQUE'"
              class="flex items-center justify-between gap-3 rounded-lg border border-slate-200/80 bg-slate-50/60 px-3 py-2 dark:border-neutral-800 dark:bg-neutral-900/50"
            >
              <div class="flex flex-col">
                <span class="text-xs text-slate-800 font-medium dark:text-neutral-200">写时合并 (Merge-on-Write)</span>
                <span class="text-[11px] text-slate-400">主键去重与点查场景推荐开启，显著提升分析查询性能</span>
              </div>
              <NSwitch v-model:value="ddlCfg.enableMow" size="small" checked-value="1" unchecked-value="0" />
            </div>

            <NFormItem label="排序键 / 主键列（按顺序前置到建表首列）" required>
              <NSelect
                v-model:value="ddlCfg.keyColumnsJson"
                multiple
                filterable
                :options="allColumnOptions"
                placeholder="选择 Key 列（禁止 STRING/FLOAT 类型）"
              />
            </NFormItem>

            <div class="grid grid-cols-1 gap-3 md:grid-cols-12">
              <NFormItem label="分桶列 (HASH)" required class="md:col-span-6">
                <NSelect
                  v-model:value="ddlCfg.bucketColumnsJson"
                  multiple
                  filterable
                  :options="allColumnOptions"
                  placeholder="Unique 模型须为 Key 子集"
                />
              </NFormItem>
              <NFormItem label="分桶数 (0=AUTO)" class="md:col-span-3">
                <NInputNumber v-model:value="ddlCfg.bucketNum" :min="0" :max="128" class="w-full" />
              </NFormItem>
              <NFormItem label="副本数" class="md:col-span-3">
                <NInputNumber v-model:value="ddlCfg.replicationNum" :min="1" :max="5" class="w-full" />
              </NFormItem>
            </div>
          </div>
        </div>

        <!-- 分组 3：分区、索引与逻辑模型沉淀 -->
        <div class="space-y-3 p-4">
          <div class="text-xs text-slate-500 font-semibold dark:text-neutral-400">分区、索引与资产沉淀</div>

          <!-- 时间分区 -->
          <div
            class="rounded-lg border border-slate-200/80 bg-slate-50/45 px-3.5 py-2.5 dark:border-neutral-800 dark:bg-neutral-900/40"
          >
            <div class="flex items-center justify-between gap-2">
              <div class="flex flex-col">
                <span class="text-xs text-slate-800 font-medium dark:text-neutral-200">时间分区与动态回收</span>
                <span class="text-[11px] text-slate-400">联动第 1 步保存期限自动配置动态生命周期</span>
              </div>
              <NSwitch v-model:value="partitionEnabled" size="small" />
            </div>
            <div
              v-if="partitionEnabled"
              class="mt-3 grid grid-cols-2 gap-2.5 border-t border-slate-200/70 pt-3 md:grid-cols-4 dark:border-neutral-800"
            >
              <NFormItem label="分区时间列">
                <NSelect v-model:value="partitionCol" :options="timeColumnOptions" filterable tag />
              </NFormItem>
              <NFormItem label="分区粒度">
                <NSelect
                  v-model:value="partitionUnit"
                  :options="[
                    { label: '按天 (DAY)', value: 'DAY' },
                    { label: '按月 (MONTH)', value: 'MONTH' }
                  ]"
                />
              </NFormItem>
              <NFormItem label="回收起点">
                <NInputNumber v-model:value="dynamicStart" :max="0" placeholder="-1095" class="w-full" />
              </NFormItem>
              <NFormItem label="预建分区">
                <NInputNumber v-model:value="dynamicEnd" :min="1" :max="30" class="w-full" />
              </NFormItem>
            </div>
          </div>

          <!-- 加速索引 -->
          <div
            class="rounded-lg border border-slate-200/80 bg-slate-50/45 px-3.5 py-2.5 dark:border-neutral-800 dark:bg-neutral-900/40"
          >
            <div class="flex items-center justify-between gap-2">
              <div class="flex flex-col">
                <span class="text-xs text-slate-800 font-medium dark:text-neutral-200">加速索引</span>
                <span class="text-[11px] text-slate-400">倒排索引 (INVERTED) 与布隆过滤器 (BLOOM_FILTER)</span>
              </div>
              <NButton size="tiny" secondary @click="addIndexRow">
                <template #icon>
                  <icon-carbon-add />
                </template>
                添加索引
              </NButton>
            </div>
            <div
              v-if="ddlCfg.indexConfigJson?.length"
              class="mt-2.5 flex flex-col gap-2 border-t border-slate-200/70 pt-2.5 dark:border-neutral-800"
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
                  :style="{ width: '172px' }"
                  :options="[
                    { label: '倒排索引 (INVERTED)', value: 'INVERTED' },
                    { label: '布隆过滤器 (BLOOM_FILTER)', value: 'BLOOM_FILTER' }
                  ]"
                />
                <NButton size="tiny" quaternary circle aria-label="删除索引" @click="removeIndexRow(i)">
                  <template #icon>
                    <icon-carbon-trash-can class="text-14px text-slate-400 hover:text-rose-500" />
                  </template>
                </NButton>
              </div>
            </div>
          </div>

          <!-- 沉淀逻辑模型 -->
          <div
            class="flex items-center justify-between gap-3 rounded-lg border border-slate-200/80 bg-slate-50/45 px-3.5 py-2.5 dark:border-neutral-800 dark:bg-neutral-900/40"
          >
            <div class="flex flex-col">
              <span class="text-xs text-slate-800 font-medium dark:text-neutral-200">
                同步沉淀为数据标准中心逻辑模型
              </span>
              <span class="text-[11px] text-slate-400">建表成功后自动归档为可复用逻辑模型资产</span>
            </div>
            <NSwitch v-model:value="saveAsLogicalModel" size="small" />
          </div>
        </div>
      </NForm>
    </section>

    <!-- 右栏：校验报告与 DDL 实时预览 -->
    <section
      class="flex flex-col overflow-hidden rounded-xl border border-slate-200/90 bg-white shadow-[0_1px_3px_rgba(15,23,42,0.04)] xl:col-span-6 dark:border-neutral-800 dark:bg-neutral-950"
    >
      <header
        class="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-4 py-3 dark:border-neutral-800/80"
      >
        <div class="flex items-center gap-2">
          <span class="text-sm text-slate-900 font-semibold dark:text-neutral-100">DDL 校验与预览</span>
          <span
            v-if="compileResult"
            class="inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-medium"
            :class="
              compileResult.valid
                ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                : 'bg-rose-50 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300'
            "
          >
            <span class="h-1.5 w-1.5 rounded-full" :class="compileResult.valid ? 'bg-emerald-500' : 'bg-rose-500'" />
            {{ compileResult.valid ? '校验通过' : '存在错误' }}
          </span>
        </div>

        <div class="flex items-center gap-2">
          <NButton size="small" secondary :loading="compiling" @click="handleCompileDdl">
            <template #icon>
              <icon-carbon-renew />
            </template>
            刷新预览
          </NButton>
          <NButton
            v-if="canPublishAuth"
            size="small"
            type="primary"
            :loading="executing"
            :disabled="isStandardizationBlocked || (compileResult != null && !compileResult.valid)"
            @click="handleExecuteDdl"
          >
            <template #icon>
              <icon-carbon-table-split />
            </template>
            {{ hasAlterNeeded ? '一键演进表结构' : '一键创建标准表' }}
          </NButton>
        </div>
      </header>

      <div class="flex flex-1 flex-col gap-3 p-4">
        <!-- 建表成功状态条 -->
        <div
          v-if="ddlCfg.executeStatus === 'SUCCESS' || ddlCfg.executeStatus === 'ALTERED'"
          class="flex items-center gap-2 rounded-lg border border-emerald-200/80 bg-emerald-50/60 px-3 py-2 text-xs text-emerald-800 dark:border-emerald-900/50 dark:bg-emerald-950/30 dark:text-emerald-300"
        >
          <icon-carbon-checkmark-filled class="shrink-0 text-14px text-emerald-600 dark:text-emerald-400" />
          <span>
            目标标准表
            <strong class="mx-1 font-mono">{{ ddlCfg.targetDbName }}.{{ ddlCfg.targetTableName }}</strong>
            {{ ddlCfg.executeStatus === 'ALTERED' ? '已完成表结构演进' : '已物理创建完成' }}
            <span class="ml-1 opacity-75">({{ ddlCfg.executedTime || '刚刚' }})</span>
          </span>
        </div>

        <!-- 编译错误与警告 -->
        <div v-if="compileResult?.errors?.length" class="space-y-1.5">
          <div
            v-for="(err, i) in compileResult.errors"
            :key="i"
            class="flex items-start gap-2 rounded-lg bg-rose-50/70 px-3 py-2 text-xs text-rose-700 dark:bg-rose-950/30 dark:text-rose-300"
          >
            <icon-carbon-misuse-outline class="mt-0.5 shrink-0 text-14px" />
            <span>{{ err }}</span>
          </div>
        </div>

        <div v-if="compileResult?.warnings?.length" class="space-y-1.5">
          <div
            v-for="(w, i) in compileResult.warnings"
            :key="i"
            class="flex items-start gap-2 rounded-lg bg-amber-50/70 px-3 py-2 text-xs text-amber-800 dark:bg-amber-950/30 dark:text-amber-300"
          >
            <icon-carbon-warning-alt class="mt-0.5 shrink-0 text-14px" />
            <span>{{ w }}</span>
          </div>
        </div>

        <!-- 主建表 DDL 暗色代码面板 -->
        <div class="flex flex-1 flex-col overflow-hidden rounded-lg border border-slate-700/80 bg-slate-900">
          <div class="flex items-center justify-between border-b border-slate-700/70 bg-slate-800/90 px-3.5 py-2">
            <div class="flex items-center gap-2">
              <span class="h-2 w-2 rounded-full bg-emerald-400" />
              <span class="text-[11px] text-slate-200 font-medium font-mono">CREATE TABLE · Doris SQL</span>
              <span
                v-if="compileResult?.orderedAllColumns?.length"
                class="rounded bg-slate-700 px-1.5 py-0.5 text-[10px] text-slate-200 font-mono tabular-nums"
              >
                {{ compileResult.orderedAllColumns.length }} 列
              </span>
            </div>
            <NButton
              size="tiny"
              quaternary
              class="!text-slate-300 hover:!text-white"
              @click="copySql(ddlPreviewText, '建表 DDL')"
            >
              <template #icon>
                <icon-carbon-copy />
              </template>
              复制 SQL
            </NButton>
          </div>
          <pre class="proc-ddl-viewer">{{ ddlPreviewText }}</pre>
        </div>

        <!-- 增量演进 ALTER TABLE 代码面板 -->
        <div v-if="hasAlterNeeded" class="overflow-hidden rounded-lg border border-amber-500/40 bg-slate-900">
          <div class="flex items-center justify-between border-b border-amber-500/30 bg-amber-950/60 px-3.5 py-2">
            <div class="flex items-center gap-2">
              <span class="h-2 w-2 rounded-full bg-amber-400" />
              <span class="text-xs text-amber-200 font-medium">
                增量结构演进脚本（新增 {{ compileResult?.addedColumnsInAlter?.length || 0 }} 列）
              </span>
            </div>
            <NButton
              size="tiny"
              quaternary
              class="!text-amber-200 hover:!text-white"
              @click="copySql(compileResult?.alterDdl || '', '演进 ALTER')"
            >
              <template #icon>
                <icon-carbon-copy />
              </template>
              复制 ALTER
            </NButton>
          </div>
          <pre class="proc-alter-viewer">{{ compileResult?.alterDdl }}</pre>
        </div>
      </div>
    </section>
  </div>
</template>

<style scoped>
.proc-ddl-viewer {
  margin: 0;
  flex: 1;
  min-height: 360px;
  overflow: auto;
  white-space: pre-wrap;
  padding: 16px;
  font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
  font-size: 12px;
  line-height: 1.65;
  color: rgb(110 231 183);
}

.proc-alter-viewer {
  margin: 0;
  max-height: 176px;
  overflow: auto;
  white-space: pre-wrap;
  padding: 14px;
  font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
  font-size: 12px;
  line-height: 1.6;
  color: rgb(253 230 138);
}
</style>
