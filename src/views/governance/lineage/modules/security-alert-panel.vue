<script setup lang="ts">
import { computed, h, onMounted, reactive, ref } from 'vue';
import { type DataTableColumns, NButton, NTag, type SelectOption } from 'naive-ui';
import {
  fetchHandleLineageSecurityAlert,
  fetchPageLineageSecurityAlerts,
  fetchScanLineageSecurityAlerts
} from '@/service/api/governance';
import { useAuth } from '@/hooks/business/auth';
import { useDict } from '@/hooks/business/dict';
import DictTag from '@/components/custom/dict-tag.vue';

defineOptions({ name: 'SecurityAlertPanel' });

const emit = defineEmits<{
  (e: 'inspectTable', tableId: CommonType.IdType, tableName?: string): void;
  (e: 'changed'): void;
}>();

const { hasAuth } = useAuth();
const { options: riskTypeDictOptions } = useDict('gov_lineage_risk_type');
const canSecurity = computed(() => hasAuth('governance:lineage:security'));

const loading = ref(false);
const scanning = ref(false);
const rows = ref<Api.Governance.LineageSecurityAlert[]>([]);
const total = ref(0);

const query = reactive({
  riskType: null as string | null,
  handleStatus: 'OPEN' as string | null,
  keyword: '',
  pageNum: 1,
  pageSize: 15
});

const statusOptions: SelectOption[] = [
  { label: '待处置 (OPEN)', value: 'OPEN' },
  { label: '审批例外 (APPROVED_EXCEPTION)', value: 'APPROVED_EXCEPTION' },
  { label: '已整改关闭 (RESOLVED)', value: 'RESOLVED' }
];

const riskOptions = computed<SelectOption[]>(() =>
  riskTypeDictOptions.value.length > 0
    ? riskTypeDictOptions.value
    : [
        { label: '降密派生风险', value: 'SENSITIVITY_DOWNGRADE' },
        { label: '侦控手段外溢', value: 'ACQUIRE_MODE_LEAK' },
        { label: '合表关联推导风险', value: 'DERIVATION_PAIR_RISK' }
      ]
);

// 处置弹窗
const handleModalShow = ref(false);
const currentAlert = ref<Api.Governance.LineageSecurityAlert | null>(null);
const handling = ref(false);
const handleForm = reactive({
  handleStatus: 'APPROVED_EXCEPTION' as Api.Governance.LineageAlertStatus,
  handleComment: ''
});

async function loadAlerts() {
  loading.value = true;
  try {
    const { data, error } = await fetchPageLineageSecurityAlerts({
      riskType: query.riskType,
      handleStatus: query.handleStatus,
      keyword: query.keyword.trim() || undefined,
      pageNum: query.pageNum,
      pageSize: query.pageSize
    });
    if (!error && data) {
      rows.value = data.rows || [];
      total.value = Number(data.total || 0);
    }
  } finally {
    loading.value = false;
  }
}

async function handleFullScan() {
  scanning.value = true;
  try {
    const { data, error } = await fetchScanLineageSecurityAlerts();
    if (!error) {
      window.$message?.success(`全域 GADSJ 231 合规扫描完成，检出风险记录 ${data?.detectedCount ?? 0} 条`);
      query.pageNum = 1;
      await loadAlerts();
      emit('changed');
    }
  } finally {
    scanning.value = false;
  }
}

function openHandleModal(row: Api.Governance.LineageSecurityAlert) {
  currentAlert.value = row;
  handleForm.handleStatus = row.handleStatus === 'RESOLVED' ? 'RESOLVED' : 'APPROVED_EXCEPTION';
  handleForm.handleComment = row.handleComment || '';
  handleModalShow.value = true;
}

async function submitHandle() {
  if (!currentAlert.value) return;
  if (!handleForm.handleComment.trim()) {
    window.$message?.warning('请填写整改依据或审批例外说明（留痕备查）');
    return;
  }
  handling.value = true;
  try {
    const { error } = await fetchHandleLineageSecurityAlert(currentAlert.value.alertId, {
      handleStatus: handleForm.handleStatus,
      handleComment: handleForm.handleComment.trim()
    });
    if (!error) {
      window.$message?.success('已更新安全预警处置状态');
      handleModalShow.value = false;
      await loadAlerts();
      emit('changed');
    }
  } finally {
    handling.value = false;
  }
}

function statusTagMeta(status: string) {
  if (status === 'OPEN') return { label: '待处置', type: 'error' as const };
  if (status === 'APPROVED_EXCEPTION') return { label: '审批例外', type: 'warning' as const };
  return { label: '已整改', type: 'success' as const };
}

const columns = computed<DataTableColumns<Api.Governance.LineageSecurityAlert>>(() => [
  {
    title: '风险类型 / 等级',
    key: 'riskType',
    width: 170,
    render: row =>
      h('div', { class: 'flex flex-col gap-4px' }, [
        h('div', { class: 'flex items-center gap-4px' }, [
          h(
            NTag,
            { size: 'tiny', bordered: false, type: row.riskLevel === 'HIGH' ? 'error' : 'warning' },
            { default: () => (row.riskLevel === 'HIGH' ? '高危' : '中危') }
          ),
          h(DictTag, { size: 'tiny', value: row.riskType, dictCode: 'gov_lineage_risk_type' })
        ])
      ])
  },
  {
    title: '波及目标表',
    key: 'targetTableName',
    width: 190,
    ellipsis: { tooltip: true },
    render: row =>
      h('div', { class: 'flex flex-col gap-2px' }, [
        h(
          NButton,
          {
            text: true,
            type: 'primary',
            size: 'small',
            class: '!justify-start font-mono font-600',
            onClick: () => emit('inspectTable', row.targetTableId, row.targetTableName)
          },
          { default: () => row.targetTableName || row.targetTableFqn }
        ),
        row.targetOrgLayer ? h(DictTag, { size: 'tiny', value: row.targetOrgLayer, dictCode: 'gov_org_layer' }) : null
      ])
  },
  {
    title: '违规风险说明与血缘传导链',
    key: 'riskSummary',
    minWidth: 320,
    render: row =>
      h('div', { class: 'flex flex-col gap-3px text-12px' }, [
        h('div', { class: 'font-600 text-slate-800 dark:text-slate-100' }, row.riskTitle),
        row.riskSummary ? h('div', { class: 'text-11.5px text-slate-500 dark:text-slate-400' }, row.riskSummary) : null,
        row.lineagePath?.length
          ? h(
              'div',
              { class: 'truncate font-mono text-11px text-rose-600/90 dark:text-rose-400' },
              `传导路径：${row.lineagePath.join(' → ')}`
            )
          : null
      ])
  },
  {
    title: '处置状态',
    key: 'handleStatus',
    width: 110,
    align: 'center',
    render: row => {
      const meta = statusTagMeta(row.handleStatus);
      return h(NTag, { size: 'small', bordered: false, type: meta.type }, { default: () => meta.label });
    }
  },
  {
    title: '处置依据 / 检出时间',
    key: 'handleComment',
    width: 190,
    ellipsis: { tooltip: true },
    render: row =>
      h('div', { class: 'flex flex-col gap-2px text-11.5px' }, [
        h('span', { class: 'truncate text-slate-600 dark:text-slate-300' }, row.handleComment || '-'),
        h('span', { class: 'text-10.5px text-slate-400 font-mono' }, row.lastDetectedTime || '')
      ])
  },
  {
    title: '操作',
    key: 'actions',
    width: 145,
    fixed: 'right',
    render: row =>
      h('div', { class: 'flex items-center gap-6px' }, [
        h(
          NButton,
          {
            size: 'tiny',
            secondary: true,
            type: 'primary',
            onClick: () => emit('inspectTable', row.targetTableId, row.targetTableName)
          },
          { default: () => '查血缘' }
        ),
        canSecurity.value
          ? h(
              NButton,
              {
                size: 'tiny',
                secondary: true,
                type: row.handleStatus === 'OPEN' ? 'warning' : 'default',
                onClick: () => openHandleModal(row)
              },
              { default: () => '处置' }
            )
          : null
      ])
  }
]);

onMounted(() => {
  loadAlerts();
});

defineExpose({ reload: loadAlerts });
</script>

<template>
  <div class="flex flex-col gap-12px">
    <NAlert type="info" :bordered="false" size="small">
      依据
      <strong>GADSJ 231（数据安全分类分级规范）</strong>
      ，平台在血缘建边与扫描时自动校验三类安全传播红线： ①
      <strong>降密派生</strong>
      （上游高敏感表流入下游低敏感表）；②
      <strong>侦控手段外溢</strong>
      （01 侦控数据流入非侦控下游表）；③
      <strong>附表 A.2 18 条合表关联推导风险</strong>
      （多表 JOIN 合表导致信息敏感级跃升）。
    </NAlert>

    <div class="flex flex-wrap items-center justify-between gap-8px">
      <div class="flex flex-wrap items-center gap-8px">
        <NSelect
          v-model:value="query.riskType"
          size="small"
          clearable
          :options="riskOptions"
          placeholder="风险类型"
          class="shrink-0 !w-155px"
          @update:value="
            query.pageNum = 1;
            loadAlerts();
          "
        />
        <NSelect
          v-model:value="query.handleStatus"
          size="small"
          clearable
          :options="statusOptions"
          placeholder="全部处置状态"
          class="shrink-0 !w-155px"
          @update:value="
            query.pageNum = 1;
            loadAlerts();
          "
        />
        <NInput
          v-model:value="query.keyword"
          size="small"
          clearable
          placeholder="搜索目标表或风险标题..."
          class="shrink-0 !w-210px"
          @keyup.enter="
            query.pageNum = 1;
            loadAlerts();
          "
        />
        <NButton
          size="small"
          secondary
          @click="
            query.pageNum = 1;
            loadAlerts();
          "
        >
          查询
        </NButton>
      </div>

      <NButton v-if="canSecurity" size="small" type="primary" :loading="scanning" @click="handleFullScan">
        <template #icon>
          <icon-carbon-security class="text-14px" />
        </template>
        一键全域 231 合规扫描
      </NButton>
    </div>

    <NDataTable
      remote
      :columns="columns"
      :data="rows"
      :loading="loading"
      :bordered="false"
      size="small"
      :scroll-x="1120"
      :pagination="{
        page: query.pageNum,
        pageSize: query.pageSize,
        itemCount: total,
        showSizePicker: true,
        pageSizes: [15, 30, 50],
        onUpdatePage: p => {
          query.pageNum = p;
          loadAlerts();
        },
        onUpdatePageSize: ps => {
          query.pageSize = ps;
          query.pageNum = 1;
          loadAlerts();
        }
      }"
    />

    <!-- 安全预警处置 / 审批例外弹窗 -->
    <NModal v-model:show="handleModalShow" preset="card" title="GADSJ 231 血缘安全预警处置" class="w-540px">
      <div v-if="currentAlert" class="flex flex-col gap-12px">
        <div class="rd-6px bg-rose-50/80 p-10px text-12px dark:bg-rose-500/10">
          <div class="font-600 text-rose-700 dark:text-rose-300">{{ currentAlert.riskTitle }}</div>
          <div class="mt-4px text-11.5px text-slate-600 dark:text-slate-300">{{ currentAlert.riskSummary }}</div>
        </div>

        <NForm label-placement="top" size="small">
          <NFormItem label="处置结论">
            <NRadioGroup v-model:value="handleForm.handleStatus">
              <NRadioButton value="APPROVED_EXCEPTION">审批例外放行</NRadioButton>
              <NRadioButton value="RESOLVED">已完成定级整改</NRadioButton>
              <NRadioButton value="OPEN">重新置为待处置</NRadioButton>
            </NRadioGroup>
          </NFormItem>
          <NFormItem label="审批文号 / 整改说明" required>
            <NInput
              v-model:value="handleForm.handleComment"
              type="textarea"
              :rows="3"
              placeholder="请填写审批单号、脱敏措施或定级上调说明（审计留痕）..."
            />
          </NFormItem>
        </NForm>
      </div>
      <template #footer>
        <div class="flex justify-end gap-8px">
          <NButton size="small" @click="handleModalShow = false">取消</NButton>
          <NButton size="small" type="primary" :loading="handling" @click="submitHandle">提交处置</NButton>
        </div>
      </template>
    </NModal>
  </div>
</template>
