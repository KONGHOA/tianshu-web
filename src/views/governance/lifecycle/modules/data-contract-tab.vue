<script setup lang="ts">
import { h, onMounted, ref } from 'vue';
import { NButton, NPopconfirm, NSpace, NTag } from 'naive-ui';
import type { DataTableColumns } from 'naive-ui';
import {
  fetchDeleteContract,
  fetchExportContractYaml,
  fetchGetContractPage,
  fetchGetContractRuns,
  fetchSaveContract,
  fetchValidateContract
} from '@/service/api/governance';
import { fetchCatalogTables } from '@/service/api/metadata';

defineOptions({ name: 'DataContractTab' });

const props = defineProps<{
  datasources: Api.Metadata.CatalogTreeNode[];
  canManage: boolean;
  canRemove: boolean;
}>();

const loading = ref(false);
const rows = ref<Api.GovernanceLifecycle.DataContract[]>([]);
const page = ref(1);
const total = ref(0);
const validatingId = ref<CommonType.IdType | null>(null);

// 新建/编辑契约弹窗
const modalVisible = ref(false);
const saving = ref(false);
const tableOpts = ref<Array<{ label: string; value: CommonType.IdType }>>([]);
const form = ref({
  contractName: '',
  dsId: null as CommonType.IdType | null,
  tableId: null as CommonType.IdType | null,
  ownerName: '',
  requireOwner: true,
  requireComment: true,
  requireGradingConfirmed: false,
  minCommentRate: 50,
  minRowCount: 1,
  minQualityScore: 80,
  maxLatencyHours: 48,
  remark: ''
});

// 断言历史抽屉 & YAML 预览弹窗
const runDrawerVisible = ref(false);
const activeRuns = ref<Api.GovernanceLifecycle.DataContractRun[]>([]);
const yamlVisible = ref(false);
const yamlContent = ref('');

async function loadContracts() {
  loading.value = true;
  try {
    const { data, error } = await fetchGetContractPage({ pageNum: page.value, pageSize: 10 });
    if (!error && data) {
      rows.value = data.rows || [];
      total.value = Number(data.total || 0);
    }
  } finally {
    loading.value = false;
  }
}

async function loadTables(dsId: CommonType.IdType | null) {
  if (!dsId) {
    tableOpts.value = [];
    return;
  }
  const { data, error } = await fetchCatalogTables({ dsId, pageNum: 1, pageSize: 200 });
  tableOpts.value = !error && data?.rows ? data.rows.map(t => ({ label: t.tableName, value: t.tableId })) : [];
}

async function openCreate() {
  const firstDs = props.datasources[0]?.id || null;
  form.value = {
    contractName: '',
    dsId: firstDs,
    tableId: null,
    ownerName: '',
    requireOwner: true,
    requireComment: true,
    requireGradingConfirmed: false,
    minCommentRate: 50,
    minRowCount: 1,
    minQualityScore: 80,
    maxLatencyHours: 48,
    remark: ''
  };
  if (firstDs) await loadTables(firstDs);
  modalVisible.value = true;
}

async function handleSave() {
  if (!form.value.contractName.trim() || !form.value.tableId) {
    window.$message?.warning('请填写契约名称并绑定目标物理表');
    return;
  }
  saving.value = true;
  try {
    const { error } = await fetchSaveContract({
      contractName: form.value.contractName.trim(),
      dsId: form.value.dsId,
      tableId: form.value.tableId,
      ownerName: form.value.ownerName,
      semanticsSpecJson: JSON.stringify({
        requireOwner: form.value.requireOwner,
        requireComment: form.value.requireComment,
        requireGradingConfirmed: form.value.requireGradingConfirmed,
        minCommentRate: form.value.minCommentRate
      }),
      slaSpecJson: JSON.stringify({
        minRowCount: form.value.minRowCount,
        minQualityScore: form.value.minQualityScore,
        maxLatencyHours: form.value.maxLatencyHours
      }),
      remark: form.value.remark
    });
    if (!error) {
      window.$message?.success('数据契约已保存（已自动锁定当前物理表 Schema 类型族基线）');
      modalVisible.value = false;
      loadContracts();
    }
  } finally {
    saving.value = false;
  }
}

async function handleValidate(contractId: CommonType.IdType) {
  validatingId.value = contractId;
  try {
    const { data, error } = await fetchValidateContract(contractId);
    if (!error && data) {
      const msg = `四维契约断言完成 [${data.overallStatus}]：Schema=${data.schemaStatus} · 语义=${data.semanticsStatus} · 质量=${data.qualityStatus} · SLA=${data.slaStatus}`;
      if (data.overallStatus === 'PASS') window.$message?.success(msg);
      else window.$message?.warning(`${msg}${data.incidentId ? `（已自动生成整改工单 #${data.incidentId}）` : ''}`);
      loadContracts();
    }
  } finally {
    validatingId.value = null;
  }
}

async function openRuns(contractId: CommonType.IdType) {
  runDrawerVisible.value = true;
  const { data, error } = await fetchGetContractRuns(contractId);
  activeRuns.value = !error && data ? data : [];
}

async function openYaml(contractId: CommonType.IdType) {
  const { data, error } = await fetchExportContractYaml(contractId);
  if (!error && data) {
    yamlContent.value = data;
    yamlVisible.value = true;
  }
}

async function handleDelete(contractId: CommonType.IdType) {
  const { error } = await fetchDeleteContract(contractId);
  if (!error) {
    window.$message?.success('已删除数据契约');
    loadContracts();
  }
}

function statusTag(st?: string) {
  const type = st === 'PASS' ? 'success' : st === 'FAIL' ? 'error' : st === 'WARN' ? 'warning' : 'default';
  return h(NTag, { size: 'small', bordered: false, type }, { default: () => st || '未评估' });
}

const columns: DataTableColumns<Api.GovernanceLifecycle.DataContract> = [
  {
    title: '数据契约名称',
    key: 'contractName',
    minWidth: 200,
    render: row =>
      h('div', {}, [
        h('div', { class: 'text-13px font-600 text-slate-800 dark:text-slate-100' }, row.contractName),
        h('div', { class: 'text-11px text-slate-400' }, `${row.contractCode} · 表 ${row.tableName}`)
      ])
  },
  { title: '契约责任人', key: 'ownerName', width: 110, render: row => row.ownerName || '—' },
  {
    title: '最新履约状态',
    key: 'lastStatus',
    width: 112,
    render: row => statusTag(row.lastStatus)
  },
  { title: '最近断言时间', key: 'lastRunTime', width: 165, render: row => row.lastRunTime || '—' },
  {
    title: '操作',
    key: 'actions',
    width: 245,
    fixed: 'right',
    render: row =>
      h(NSpace, { size: 6 }, () => [
        props.canManage && row.contractId
          ? h(
              NButton,
              {
                size: 'tiny',
                type: 'primary',
                loading: validatingId.value === row.contractId,
                onClick: () => row.contractId && handleValidate(row.contractId)
              },
              { default: () => '联合断言' }
            )
          : null,
        row.contractId
          ? h(
              NButton,
              { size: 'tiny', quaternary: true, onClick: () => row.contractId && openRuns(row.contractId) },
              { default: () => '历史' }
            )
          : null,
        row.contractId
          ? h(
              NButton,
              { size: 'tiny', quaternary: true, onClick: () => row.contractId && openYaml(row.contractId) },
              { default: () => 'YAML' }
            )
          : null,
        props.canRemove && row.contractId
          ? h(
              NPopconfirm,
              { onPositiveClick: () => row.contractId && handleDelete(row.contractId) },
              {
                trigger: () => h(NButton, { size: 'tiny', quaternary: true, type: 'error' }, { default: () => '删除' }),
                default: () => '确认删除该数据契约？'
              }
            )
          : null
      ])
  }
];

onMounted(() => {
  loadContracts();
});
</script>

<template>
  <NCard :bordered="false" class="rd-12px border border-slate-200/75 dark:border-white/8">
    <div class="mb-14px flex items-center justify-between">
      <div class="text-12px text-slate-500">
        四维联合断言（字段结构跨方言逻辑类型族 + 语义完整性 + 质量检查集 + 刷新 SLA），违约自动建单、复测自动销单
      </div>
      <NButton v-if="canManage" size="small" type="primary" @click="openCreate">新建数据契约</NButton>
    </div>

    <NDataTable
      size="small"
      :loading="loading"
      :columns="columns"
      :data="rows"
      :scroll-x="880"
      :bordered="false"
      striped
    />
    <div class="mt-12px flex justify-end">
      <NPagination v-model:page="page" :item-count="total" :page-size="10" size="small" @update:page="loadContracts" />
    </div>

    <!-- 新建契约弹窗 -->
    <NModal
      v-model:show="modalVisible"
      preset="card"
      title="新建轻量数据契约（自动快照表 Schema 基线）"
      class="w-620px"
    >
      <NForm label-placement="left" label-width="125" size="small">
        <NFormItem label="契约名称" required>
          <NInput v-model:value="form.contractName" placeholder="如：人口基础库 DWD 供给数据契约" />
        </NFormItem>
        <NFormItem label="数据源" required>
          <NSelect
            v-model:value="form.dsId"
            :options="props.datasources.map(d => ({ label: d.label, value: d.id }))"
            @update:value="
              form.tableId = null;
              loadTables($event);
            "
          />
        </NFormItem>
        <NFormItem label="绑定物理表" required>
          <NSelect v-model:value="form.tableId" filterable :options="tableOpts" placeholder="选择契约覆盖物理表" />
        </NFormItem>
        <NFormItem label="契约责任人">
          <NInput v-model:value="form.ownerName" placeholder="如：治安总队数据管理员" />
        </NFormItem>
        <NDivider title-placement="left" class="my-8px! text-12px!">语义完整性断言</NDivider>
        <NFormItem label="语义约束项">
          <NSpace>
            <NCheckbox v-model:checked="form.requireOwner" label="必须有责任人" />
            <NCheckbox v-model:checked="form.requireComment" label="必须有表注释" />
            <NCheckbox v-model:checked="form.requireGradingConfirmed" label="需完成敏感定级确认" />
          </NSpace>
        </NFormItem>
        <NFormItem label="列注释覆盖率底线(%)">
          <NInputNumber v-model:value="form.minCommentRate" :min="0" :max="100" class="w-160px" />
        </NFormItem>
        <NDivider title-placement="left" class="my-8px! text-12px!">SLA 规模与时效断言</NDivider>
        <NGrid :x-gap="12" :cols="3">
          <NGi>
            <NFormItem label="最低行数" label-width="72">
              <NInputNumber v-model:value="form.minRowCount" :min="0" class="w-full" />
            </NFormItem>
          </NGi>
          <NGi>
            <NFormItem label="最低质量分" label-width="80">
              <NInputNumber v-model:value="form.minQualityScore" :min="0" :max="100" class="w-full" />
            </NFormItem>
          </NGi>
          <NGi>
            <NFormItem label="最大延迟(h)" label-width="82">
              <NInputNumber v-model:value="form.maxLatencyHours" :min="1" class="w-full" />
            </NFormItem>
          </NGi>
        </NGrid>
      </NForm>
      <template #footer>
        <div class="flex justify-end gap-8px">
          <NButton size="small" @click="modalVisible = false">取消</NButton>
          <NButton size="small" type="primary" :loading="saving" @click="handleSave">保存契约</NButton>
        </div>
      </template>
    </NModal>

    <!-- 四维断言历史抽屉 -->
    <NDrawer v-model:show="runDrawerVisible" :width="680">
      <NDrawerContent title="数据契约四维联合断言历史" closable>
        <NEmpty v-if="!activeRuns.length" description="暂无断言执行历史" />
        <NSpace v-else vertical :size="10">
          <div
            v-for="r in activeRuns"
            :key="String(r.runId)"
            class="rd-8px border border-slate-200/80 p-12px dark:border-white/10"
          >
            <div class="flex items-center justify-between text-12px">
              <NSpace :size="6">
                <NTag
                  size="small"
                  :type="r.overallStatus === 'PASS' ? 'success' : r.overallStatus === 'FAIL' ? 'error' : 'warning'"
                >
                  总评: {{ r.overallStatus }}
                </NTag>
                <NTag size="tiny" :bordered="false">Schema: {{ r.schemaStatus }}</NTag>
                <NTag size="tiny" :bordered="false">语义: {{ r.semanticsStatus }}</NTag>
                <NTag size="tiny" :bordered="false">质量: {{ r.qualityStatus }}</NTag>
                <NTag size="tiny" :bordered="false">SLA: {{ r.slaStatus }}</NTag>
              </NSpace>
              <span class="text-slate-400 tabular-nums">{{ r.runTime }} ({{ r.durationMs }}ms)</span>
            </div>
            <div v-if="r.detailJson" class="mt-8px text-11.5px text-slate-500 dark:text-slate-400">
              已留存四维断言明细快照（{{ String(r.detailJson).length }} 字符）
            </div>
          </div>
        </NSpace>
      </NDrawerContent>
    </NDrawer>

    <!-- YAML 快照弹窗 -->
    <NModal v-model:show="yamlVisible" preset="card" title="数据契约 YAML 规范快照" class="w-680px">
      <NCode :code="yamlContent" language="yaml" word-wrap />
    </NModal>
  </NCard>
</template>
