<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue';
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
  () =>
    compileResult.value?.compiledDdl ||
    ddlCfg.value.compiledDdl ||
    '-- 点击「刷新校验并预览 DDL」生成标准 Doris 建表语句'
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
        opts.push({ label: `${pub} (公共标准列)`, value: pub });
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
      if (!cur || cur.toLowerCase() === 'default') {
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
      if ((ddlCfg.value.targetDbName || '').toLowerCase() === 'default') {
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
  <div class="grid grid-cols-1 items-stretch gap-4 xl:grid-cols-12">
    <!-- 左栏：可视化 Doris 建表参数配置 -->
    <div class="xl:col-span-6">
      <NCard size="small" title="可视化创建 Doris 标准表" :bordered="true" class="h-full rounded-xl">
        <NAlert v-if="pendingApprovalCount > 0" type="warning" :bordered="false" class="mb-3 text-xs">
          当前仍有
          <strong>{{ pendingApprovalCount }}</strong>
          个字段的新标准待管理员审批，暂支持预览建表脚本，物理建表按钮将在审批通过后自动解锁。
        </NAlert>
        <NAlert
          v-else-if="includedBizCols.length === 0 || unalignedIncludedCols.length > 0"
          type="warning"
          :bordered="false"
          class="mb-3 text-xs"
        >
          {{
            includedBizCols.length === 0
              ? '当前未勾选任何参与落表的业务字段，请返回第 2 步至少勾选 1 个字段并完成对标后再建表。'
              : `仍有 ${unalignedIncludedCols.length} 个参与落表的字段尚未绑定标准数据元，请返回第 2 步全部完成标准化（或取消「入标」剔除）后再建表。`
          }}
        </NAlert>
        <NAlert v-if="!dorisDatasourceOptions.length" type="error" :bordered="false" class="mb-3 text-xs">
          当前平台尚未配置 Doris 数据源，请先前往数据源管理注册 Doris 目标数仓。
        </NAlert>

        <NForm label-placement="top" size="small" :show-feedback="false" class="space-y-4">
          <!-- 分组 1：目标位置 -->
          <div
            class="rounded-lg border border-slate-200/80 bg-slate-50/40 p-3.5 dark:border-neutral-800 dark:bg-neutral-900/40"
          >
            <div class="mb-2.5 flex items-center justify-between">
              <span class="text-xs font-semibold text-slate-700 dark:text-neutral-200">目标数仓与落表位置</span>
              <span v-if="ddlCfg.targetDbName && ddlCfg.targetTableName" class="font-mono text-[11px] text-slate-400">
                {{ ddlCfg.targetDbName }}.{{ ddlCfg.targetTableName }}
              </span>
            </div>
            <div class="grid grid-cols-1 gap-3 md:grid-cols-12">
              <NFormItem label="目标 Doris 数据源" required class="md:col-span-7">
                <NSelect
                  v-model:value="ddlCfg.targetDsId"
                  filterable
                  :options="dorisDatasourceOptions"
                  placeholder="选择目标 Doris 数仓"
                />
              </NFormItem>
              <NFormItem label="目标 Doris 数据库" required class="md:col-span-5">
                <NSelect
                  v-model:value="ddlCfg.targetDbName"
                  filterable
                  tag
                  :loading="loadingDbs"
                  :options="dorisDatabaseOptions"
                  placeholder="选择或输入真实库名"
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
          <div
            class="rounded-lg border border-slate-200/80 bg-slate-50/40 p-3.5 dark:border-neutral-800 dark:bg-neutral-900/40"
          >
            <div class="mb-2.5 text-xs font-semibold text-slate-700 dark:text-neutral-200">存储模型与分布策略</div>

            <div class="space-y-3">
              <NFormItem label="Doris 表存储模型">
                <NRadioGroup v-model:value="ddlCfg.tableModel" size="small" class="!flex w-full">
                  <NRadioButton value="UNIQUE" class="flex-1 text-center">主键模型 (UNIQUE)</NRadioButton>
                  <NRadioButton value="DUPLICATE" class="flex-1 text-center">明细模型 (DUPLICATE)</NRadioButton>
                  <NRadioButton value="AGGREGATE" class="flex-1 text-center">聚合模型 (AGGREGATE)</NRadioButton>
                </NRadioGroup>
              </NFormItem>

              <div
                v-if="ddlCfg.tableModel === 'UNIQUE'"
                class="flex items-center justify-between gap-3 rounded-md border border-blue-100 bg-blue-50/60 px-3 py-2 dark:border-blue-900/40 dark:bg-blue-950/30"
              >
                <div class="flex flex-col">
                  <span class="text-xs font-medium text-slate-700 dark:text-neutral-200">
                    启用写时合并 (Merge-on-Write)
                  </span>
                  <span class="text-[11px] text-slate-500 dark:text-neutral-400">
                    主键去重与点查场景推荐开启，可显著提升分析查询性能
                  </span>
                </div>
                <NSwitch v-model:value="ddlCfg.enableMow" size="small" checked-value="1" unchecked-value="0" />
              </div>

              <NFormItem label="排序键 / 主键列（按选中顺序自动前置到建表首列）" required>
                <NSelect
                  v-model:value="ddlCfg.keyColumnsJson"
                  multiple
                  filterable
                  :options="allColumnOptions"
                  placeholder="选择 Key 列（如 zjlid 或业务主键，禁止 STRING/FLOAT 类型）"
                />
              </NFormItem>

              <div class="grid grid-cols-1 gap-3 md:grid-cols-12">
                <NFormItem label="分桶列 (DISTRIBUTED BY HASH)" required class="md:col-span-6">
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
          <div class="space-y-2.5">
            <!-- 时间分区 -->
            <div class="rounded-lg border border-slate-200/80 px-3.5 py-2.5 dark:border-neutral-800">
              <div class="flex items-center justify-between gap-2">
                <div class="flex flex-col">
                  <span class="text-xs font-semibold text-slate-700 dark:text-neutral-200">
                    时间分区与动态生命周期回收
                  </span>
                  <span class="text-[11px] text-slate-400">自动联动第 1 步保存期限配置动态分区回收</span>
                </div>
                <NSwitch v-model:value="partitionEnabled" size="small" />
              </div>
              <div
                v-if="partitionEnabled"
                class="mt-3 grid grid-cols-2 gap-3 border-t border-slate-100 pt-3 md:grid-cols-4 dark:border-neutral-800"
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
                <NFormItem label="自动回收起点">
                  <NInputNumber v-model:value="dynamicStart" :max="0" placeholder="如 -1095" class="w-full" />
                </NFormItem>
                <NFormItem label="预创建分区数">
                  <NInputNumber v-model:value="dynamicEnd" :min="1" :max="30" class="w-full" />
                </NFormItem>
              </div>
            </div>

            <!-- 加速索引 -->
            <div class="rounded-lg border border-slate-200/80 px-3.5 py-2.5 dark:border-neutral-800">
              <div class="flex items-center justify-between gap-2">
                <div class="flex flex-col">
                  <span class="text-xs font-semibold text-slate-700 dark:text-neutral-200">加速索引配置</span>
                  <span class="text-[11px] text-slate-400">支持倒排索引 (INVERTED) 与布隆过滤器 (BLOOM_FILTER)</span>
                </div>
                <NButton size="tiny" secondary type="primary" @click="addIndexRow">+ 添加索引</NButton>
              </div>
              <div
                v-if="ddlCfg.indexConfigJson?.length"
                class="mt-2.5 flex flex-col gap-2 border-t border-slate-100 pt-2.5 dark:border-neutral-800"
              >
                <div v-for="(idx, i) in ddlCfg.indexConfigJson" :key="i" class="flex items-center gap-2">
                  <NSelect
                    v-model:value="idx.columnName"
                    size="tiny"
                    :options="allColumnOptions"
                    filterable
                    placeholder="选择索引列"
                    class="flex-1"
                  />
                  <NSelect
                    v-model:value="idx.indexType"
                    size="tiny"
                    class="w-44"
                    :options="[
                      { label: '倒排索引 (INVERTED)', value: 'INVERTED' },
                      { label: '布隆过滤器 (BLOOM_FILTER)', value: 'BLOOM_FILTER' }
                    ]"
                  />
                  <NButton size="tiny" type="error" quaternary @click="removeIndexRow(i)">删除</NButton>
                </div>
              </div>
            </div>

            <!-- 沉淀逻辑模型 -->
            <div
              class="flex items-center justify-between gap-3 rounded-lg border border-slate-200/80 bg-slate-50/70 px-3.5 py-2.5 dark:border-neutral-800 dark:bg-neutral-900/60"
            >
              <div class="flex flex-col">
                <span class="text-xs font-medium text-slate-700 dark:text-neutral-200">
                  同步沉淀为「数据标准中心逻辑模型」
                </span>
                <span class="text-[11px] text-slate-400">建表成功后自动归档为可复用逻辑模型资产</span>
              </div>
              <NSwitch v-model:value="saveAsLogicalModel" size="small" />
            </div>
          </div>
        </NForm>
      </NCard>
    </div>

    <!-- 右栏：实时校验报告与 DDL 预览执行 -->
    <div class="xl:col-span-6">
      <NCard
        size="small"
        title="建表约束校验与 DDL 实时预览"
        :bordered="true"
        class="h-full rounded-xl"
        content-class="flex h-full flex-col"
      >
        <template #header-extra>
          <NSpace :size="8">
            <NButton size="small" secondary :loading="compiling" @click="handleCompileDdl">刷新校验并预览 DDL</NButton>
            <NButton
              size="small"
              type="primary"
              :loading="executing"
              :disabled="isStandardizationBlocked || (compileResult != null && !compileResult.valid)"
              @click="handleExecuteDdl"
            >
              {{ hasAlterNeeded ? '一键演进表结构' : '一键创建标准表' }}
            </NButton>
          </NSpace>
        </template>

        <div v-if="ddlCfg.executeStatus === 'SUCCESS' || ddlCfg.executeStatus === 'ALTERED'" class="mb-3">
          <NAlert type="success" :bordered="false" class="rounded-lg text-xs">
            目标标准表
            <span class="font-mono font-semibold">{{ ddlCfg.targetDbName }}.{{ ddlCfg.targetTableName }}</span>
            {{ ddlCfg.executeStatus === 'ALTERED' ? '已完成表结构演进' : '已物理创建完成' }}（{{
              ddlCfg.executedTime || '刚刚'
            }}）。
          </NAlert>
        </div>

        <div v-if="compileResult?.errors?.length" class="mb-3 space-y-1.5">
          <NAlert
            v-for="(err, i) in compileResult.errors"
            :key="i"
            type="error"
            :bordered="false"
            class="rounded-lg text-xs"
          >
            {{ err }}
          </NAlert>
        </div>

        <div v-if="compileResult?.warnings?.length" class="mb-3 space-y-1.5">
          <NAlert
            v-for="(w, i) in compileResult.warnings"
            :key="i"
            type="warning"
            :bordered="false"
            class="rounded-lg text-xs"
          >
            {{ w }}
          </NAlert>
        </div>

        <!-- 主建表 DDL 代码面板 -->
        <div class="flex flex-1 flex-col overflow-hidden rounded-lg border border-slate-700/80 bg-slate-900">
          <div class="flex items-center justify-between border-b border-slate-700/70 bg-slate-800/90 px-3.5 py-2">
            <div class="flex items-center gap-2">
              <span class="h-2 w-2 rounded-full bg-emerald-400" />
              <span class="font-mono text-[11px] font-medium text-slate-200">CREATE TABLE · Doris SQL</span>
              <NTag
                v-if="compileResult?.orderedAllColumns?.length"
                size="tiny"
                :bordered="false"
                class="!bg-slate-700 !text-slate-200"
              >
                {{ compileResult.orderedAllColumns.length }} 列
              </NTag>
            </div>
            <NButton
              size="tiny"
              quaternary
              class="!text-slate-300 hover:!text-white"
              @click="copySql(ddlPreviewText, '建表 DDL')"
            >
              复制 SQL
            </NButton>
          </div>
          <pre
            class="min-h-[340px] flex-1 overflow-auto whitespace-pre-wrap p-4 font-mono text-[12.5px] leading-6 text-emerald-300/95"
            >{{ ddlPreviewText }}</pre
          >
        </div>

        <!-- 增量演进 ALTER TABLE 代码面板 -->
        <div v-if="hasAlterNeeded" class="mt-3 overflow-hidden rounded-lg border border-amber-500/40 bg-slate-900">
          <div class="flex items-center justify-between border-b border-amber-500/30 bg-amber-950/60 px-3.5 py-2">
            <div class="flex items-center gap-2">
              <span class="h-2 w-2 rounded-full bg-amber-400" />
              <span class="text-xs font-medium text-amber-200">
                增量表结构演进脚本（新增 {{ compileResult?.addedColumnsInAlter?.length || 0 }} 列）
              </span>
            </div>
            <NButton
              size="tiny"
              quaternary
              class="!text-amber-200 hover:!text-white"
              @click="copySql(compileResult?.alterDdl || '', '演进 ALTER')"
            >
              复制 ALTER
            </NButton>
          </div>
          <pre class="max-h-44 overflow-auto whitespace-pre-wrap p-3.5 font-mono text-xs leading-6 text-amber-200">{{
            compileResult?.alterDdl
          }}</pre>
        </div>
      </NCard>
    </div>
  </div>
</template>
