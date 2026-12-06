<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue';
import {
  fetchCancelClassificationExecution,
  fetchGetClassificationExecution,
  fetchTriggerClassificationScan
} from '@/service/api/governance';
import { fetchSearchCatalogTables, fetchTreeDatabases, fetchTreeSchemas } from '@/service/api/metadata';

defineOptions({ name: 'BatchScanModal' });

interface Props {
  datasourceList: Api.Metadata.CatalogTreeNode[];
}

const props = defineProps<Props>();

const emit = defineEmits<{
  (e: 'scanned'): void;
}>();

const visible = defineModel<boolean>('visible', { default: false });

const scopeType = ref<'DATASOURCE' | 'DATABASE' | 'SCHEMA' | 'TABLE'>('DATASOURCE');
const selectedDsId = ref<string | null>(null);
const selectedDbId = ref<string | null>(null);
const selectedSchemaId = ref<string | null>(null);
const selectedTableId = ref<string | null>(null);

const dbOptions = ref<Array<{ label: string; value: string }>>([]);
const schemaOptions = ref<Array<{ label: string; value: string }>>([]);
const tableSearching = ref(false);
const tableOptions = ref<Array<{ label: string; value: string }>>([]);

const scanMode = ref<Api.Metadata.ClassificationScanMode>('SAMPLE');
const sampleRowsLimit = ref(2000);
const autoGradeTable = ref(true);
const submitting = ref(false);
const activeExec = ref<Api.Metadata.ClassificationExecution | null>(null);
let pollTimer: ReturnType<typeof setInterval> | null = null;

const dsOptions = computed(() =>
  props.datasourceList.map(ds => ({
    label: `${ds.label} (${ds.dsType || '-'} · ${ds.childCount ?? 0} 表)`,
    value: String(ds.id)
  }))
);

const isRunning = computed(() => activeExec.value?.status === 'QUEUED' || activeExec.value?.status === 'RUNNING');

const progressPct = computed(() => {
  if (!activeExec.value || !activeExec.value.totalTables) return 0;
  return Math.min(100, Math.round((activeExec.value.completedTables * 100) / activeExec.value.totalTables));
});

function stopPolling() {
  if (pollTimer) {
    clearInterval(pollTimer);
    pollTimer = null;
  }
}

watch(selectedDsId, async dsId => {
  selectedDbId.value = null;
  selectedSchemaId.value = null;
  dbOptions.value = [];
  schemaOptions.value = [];
  if (!dsId) return;
  const { data, error } = await fetchTreeDatabases(dsId);
  if (!error && data) {
    dbOptions.value = data.map(item => ({ label: item.label, value: String(item.id) }));
  }
});

watch(selectedDbId, async dbId => {
  selectedSchemaId.value = null;
  schemaOptions.value = [];
  if (!dbId) return;
  const { data, error } = await fetchTreeSchemas(dbId);
  if (!error && data) {
    schemaOptions.value = data.map(item => ({ label: item.label, value: String(item.id) }));
  }
});

async function handleSearchTables(query: string) {
  if (!query.trim()) {
    tableOptions.value = [];
    return;
  }
  tableSearching.value = true;
  try {
    const { data, error } = await fetchSearchCatalogTables(query.trim(), selectedDsId.value || null);
    if (!error && data) {
      tableOptions.value = data.map(t => ({
        label: `${t.label}${t.subLabel ? ` (${t.subLabel})` : ''}`,
        value: String(t.id)
      }));
    }
  } finally {
    tableSearching.value = false;
  }
}

async function handleTrigger() {
  if (scopeType.value === 'DATASOURCE' && !selectedDsId.value) {
    window.$message?.warning('请选择需要扫描的数据源');
    return;
  }
  if (scopeType.value === 'DATABASE' && !selectedDbId.value) {
    window.$message?.warning('请选择需要扫描的数据库');
    return;
  }
  if (scopeType.value === 'SCHEMA' && !selectedSchemaId.value) {
    window.$message?.warning('请选择需要扫描的模式');
    return;
  }
  if (scopeType.value === 'TABLE' && !selectedTableId.value) {
    window.$message?.warning('请搜索并选择需要扫描的目标表');
    return;
  }
  submitting.value = true;
  stopPolling();
  try {
    const { data, error } = await fetchTriggerClassificationScan({
      scopeType: scopeType.value,
      dsId: selectedDsId.value || undefined,
      dbId:
        scopeType.value === 'DATABASE' || scopeType.value === 'SCHEMA' ? selectedDbId.value || undefined : undefined,
      schemaId: scopeType.value === 'SCHEMA' ? selectedSchemaId.value || undefined : undefined,
      tableId: scopeType.value === 'TABLE' ? selectedTableId.value || undefined : undefined,
      scanMode: scanMode.value,
      sampleRowsLimit: scanMode.value === 'SAMPLE' ? sampleRowsLimit.value : 2000,
      async: true,
      autoGradeTable: autoGradeTable.value
    });
    if (!error && data) {
      activeExec.value = data;
      window.$message?.info('敏感字段识别扫描已提交后台独立执行');
      startPolling(data.execId);
    }
  } finally {
    submitting.value = false;
  }
}

function startPolling(execId: CommonType.IdType) {
  stopPolling();
  pollTimer = setInterval(async () => {
    const { data, error } = await fetchGetClassificationExecution(execId);
    if (error || !data) {
      stopPolling();
      return;
    }
    activeExec.value = data;
    if (data.status !== 'QUEUED' && data.status !== 'RUNNING') {
      stopPolling();
      emit('scanned');
      if (data.status === 'SUCCESS') {
        window.$message?.success(
          `批量扫描完成：共扫描 ${data.completedTables} 张表，命中 ${data.detectedColumns} 列，混杂预警 ${data.mixedRiskColumns} 列`
        );
      } else if (data.status === 'PARTIAL_SUCCESS') {
        window.$message?.warning(`扫描部分完成（失败 ${data.failedTables} 张表）`);
      } else if (data.status === 'CANCELLED') {
        window.$message?.warning('敏感字段识别扫描已中止');
      } else {
        window.$message?.error(data.errorMessage || '扫描执行失败');
      }
    }
  }, 1200);
}

async function handleCancel() {
  if (!activeExec.value?.execId) return;
  await fetchCancelClassificationExecution(activeExec.value.execId);
  stopPolling();
  const { data } = await fetchGetClassificationExecution(activeExec.value.execId);
  if (data) activeExec.value = data;
  emit('scanned');
}

watch(visible, show => {
  if (!show) {
    stopPolling();
  } else {
    activeExec.value = null;
    if (!selectedDsId.value && props.datasourceList.length > 0) {
      selectedDsId.value = String(props.datasourceList[0].id);
    }
  }
});

onBeforeUnmount(() => {
  stopPolling();
});
</script>

<template>
  <NModal v-model:show="visible" preset="card" title="发起敏感字段识别扫描" class="w-620px">
    <div class="flex-col-stretch gap-14px">
      <NAlert type="info" size="small">
        支持按数据源 / 数据库 / 模式 / 单表 4 级范围触发：可选择「智能抽样（内容校验 +
        语义）」或「仅列名/注释（零扫表）」，完成后自动联动漂移检测，并按开关决定是否执行表级定级初判。
      </NAlert>

      <NForm label-placement="left" :label-width="96" size="small">
        <NFormItem label="扫描范围">
          <NRadioGroup v-model:value="scopeType">
            <NRadioButton value="DATASOURCE">数据源</NRadioButton>
            <NRadioButton value="DATABASE">数据库</NRadioButton>
            <NRadioButton value="SCHEMA">模式</NRadioButton>
            <NRadioButton value="TABLE">指定单表</NRadioButton>
          </NRadioGroup>
        </NFormItem>

        <NFormItem label="目标数据源">
          <NSelect
            v-model:value="selectedDsId"
            :options="dsOptions"
            filterable
            clearable
            placeholder="请选择已纳管数据源"
          />
        </NFormItem>

        <NFormItem v-if="scopeType === 'DATABASE' || scopeType === 'SCHEMA'" label="目标数据库">
          <NSelect v-model:value="selectedDbId" :options="dbOptions" filterable clearable placeholder="请选择数据库" />
        </NFormItem>

        <NFormItem v-if="scopeType === 'SCHEMA'" label="目标模式">
          <NSelect
            v-model:value="selectedSchemaId"
            :options="schemaOptions"
            filterable
            clearable
            placeholder="请选择模式"
          />
        </NFormItem>

        <NFormItem v-if="scopeType === 'TABLE'" label="目标表资产">
          <NSelect
            v-model:value="selectedTableId"
            :options="tableOptions"
            :loading="tableSearching"
            filterable
            remote
            clearable
            placeholder="输入表名关键词搜索并选择..."
            @search="handleSearchTables"
          />
        </NFormItem>

        <NFormItem label="扫描模式">
          <NRadioGroup v-model:value="scanMode">
            <NRadioButton value="SAMPLE">智能抽样（内容真校验 + 列名）</NRadioButton>
            <NRadioButton value="META_ONLY">仅列名/注释（零扫表）</NRadioButton>
          </NRadioGroup>
        </NFormItem>

        <NFormItem v-if="scanMode === 'SAMPLE'" label="单表抽样上限">
          <div class="w-full flex items-center gap-8px">
            <NInputNumber v-model:value="sampleRowsLimit" :min="200" :max="20000" :step="500" class="w-150px" />
            <span class="text-12px text-slate-400">行（范围 200 ~ 20,000，推荐 2,000 行）</span>
          </div>
        </NFormItem>

        <NFormItem label="自动表级定级">
          <div class="flex items-center gap-8px">
            <NSwitch v-model:value="autoGradeTable" size="small" />
            <span class="text-12px text-slate-400">扫描完成后自动联动涉敏表的表级定级初判与跃升比对</span>
          </div>
        </NFormItem>
      </NForm>

      <div
        v-if="activeExec"
        class="flex-col-stretch gap-8px rd-8px border border-slate-200/80 bg-slate-50/70 p-12px dark:border-white/10 dark:bg-white/4"
      >
        <div class="flex items-center justify-between text-12px">
          <span>
            执行状态：
            <strong>{{ activeExec.status }}</strong>
          </span>
          <span class="tabular-nums">
            进度 {{ activeExec.completedTables }} / {{ activeExec.totalTables }} 表 · 已扫
            {{ activeExec.scannedRows }} 行
          </span>
        </div>
        <NProgress
          type="line"
          :percentage="progressPct"
          :processing="isRunning"
          :status="
            activeExec.status === 'FAILED'
              ? 'error'
              : activeExec.status === 'SUCCESS'
                ? 'success'
                : activeExec.status === 'CANCELLED'
                  ? 'warning'
                  : 'default'
          "
        />
        <div class="flex items-center justify-between text-11px text-slate-500">
          <span>命中 {{ activeExec.detectedColumns }} 列 · 混杂预警 {{ activeExec.mixedRiskColumns }} 列</span>
          <span v-if="activeExec.errorMessage" class="text-rose-500">{{ activeExec.errorMessage }}</span>
        </div>
      </div>

      <div class="flex items-center justify-end gap-8px">
        <NButton v-if="isRunning" size="small" type="error" secondary @click="handleCancel">中止任务</NButton>
        <NButton size="small" @click="visible = false">关闭</NButton>
        <NButton size="small" type="primary" :loading="submitting || isRunning" @click="handleTrigger">
          立即开始扫描
        </NButton>
      </div>
    </div>
  </NModal>
</template>
