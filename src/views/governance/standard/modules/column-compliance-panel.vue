<script setup lang="ts">
import { computed, h, onMounted, reactive, ref, watch } from 'vue';
import { NButton, NPopconfirm, NSpace, NTag, NTooltip } from 'naive-ui';
import type { DataTableColumns } from 'naive-ui';
import {
  fetchConfirmStdColumnMapping,
  fetchExemptStdColumnMapping,
  fetchRecommendTableColumnMappings,
  fetchStdCodeSets,
  fetchStdDataElements,
  fetchStdPhysicalTables,
  fetchStdQualifiers,
  fetchStdTableColumnCompliance,
  fetchUnbindStdColumnMapping
} from '@/service/api/governance';
import { useAuth } from '@/hooks/business/auth';
import {
  COMPLIANCE_STATUS_MAP,
  CONFIRM_STATUS_MAP,
  MAPPING_SOURCE_LABEL_MAP,
  SENSITIVITY_CATEGORY_LABEL_MAP
} from '../components/std-constants';

defineOptions({ name: 'ColumnCompliancePanel' });

interface Props {
  initialTableId?: CommonType.IdType | null;
}

const props = defineProps<Props>();
const emit = defineEmits<{ (e: 'changed'): void }>();
const { hasAuth } = useAuth();
const canMapColumn = computed(() => hasAuth(['governance:standard:mapping', 'governance:standard:edit']));
const canUnbindColumn = computed(() => hasAuth(['governance:standard:mapping', 'governance:standard:remove']));

const loadingTables = ref(false);
const loadingCols = ref(false);
const recommending = ref(false);
const triggerLineageScan = ref(false);

const tables = ref<Api.GovernanceStandard.PhysicalTableOption[]>([]);
const selectedTableId = ref<CommonType.IdType | null>(null);
const rows = ref<Api.GovernanceStandard.StdColumnComplianceVo[]>([]);

const deList = ref<Api.GovernanceStandard.StdDataElement[]>([]);
const dqList = ref<Api.GovernanceStandard.StdQualifier[]>([]);
const csList = ref<Api.GovernanceStandard.StdCodeSet[]>([]);

// 人工选标/改标弹窗
const bindModalShow = ref(false);
const savingBind = ref(false);
const bindTargetCol = ref<Api.GovernanceStandard.StdColumnComplianceVo | null>(null);
const bindForm = reactive<{
  mappingId: CommonType.IdType | null;
  columnId: CommonType.IdType | null;
  deId: CommonType.IdType | null;
  dqId: CommonType.IdType | null;
  codeSetId: CommonType.IdType | null;
  remark: string;
}>({
  mappingId: null,
  columnId: null,
  deId: null,
  dqId: null,
  codeSetId: null,
  remark: ''
});

const tableOptions = computed(() =>
  tables.value.map(t => ({
    label: `${t.tableName}${t.displayName ? ` (${t.displayName})` : ''} · ${t.columnCount}列${t.recordSensitivityLevel ? ` · 敏${t.recordSensitivityLevel}` : ''}`,
    value: t.tableId
  }))
);

const deOptions = computed(() =>
  deList.value.map(de => ({
    label: `${de.internalId} · ${de.cnName} (${de.identifier} / ${de.dataType} ${de.dataFormat})`,
    value: de.deId
  }))
);

const dqOptions = computed(() =>
  dqList.value.map(dq => ({
    label: `${dq.internalId} · ${dq.cnName} (${dq.identifier})`,
    value: dq.dqId
  }))
);

const csOptions = computed(() =>
  csList.value.map(cs => ({
    label: `${cs.codeSetCode} · ${cs.codeSetName}`,
    value: cs.codeSetId
  }))
);

const stats = computed(() => {
  const total = rows.value.length;
  const confirmed = rows.value.filter(r => r.confirmStatus === 'CONFIRMED').length;
  const suggested = rows.value.filter(r => r.confirmStatus === 'SUGGESTED').length;
  const exempted = rows.value.filter(r => r.confirmStatus === 'EXEMPTED').length;
  const dirtyAlerts = rows.value.reduce((acc, r) => acc + (r.openDirtyCount || 0), 0);
  return { total, confirmed, suggested, exempted, dirtyAlerts };
});

async function loadDicts() {
  const [deRes, dqRes, csRes] = await Promise.all([fetchStdDataElements(), fetchStdQualifiers(), fetchStdCodeSets()]);
  if (!deRes.error && deRes.data) deList.value = deRes.data;
  if (!dqRes.error && dqRes.data) dqList.value = dqRes.data;
  if (!csRes.error && csRes.data) csList.value = csRes.data;
}

async function searchTables(kw?: string) {
  loadingTables.value = true;
  try {
    const res = await fetchStdPhysicalTables(kw);
    if (!res.error && res.data) {
      tables.value = res.data;
    }
  } finally {
    loadingTables.value = false;
  }
}

async function loadTableCompliance(tableId: CommonType.IdType | null) {
  if (!tableId) {
    rows.value = [];
    return;
  }
  loadingCols.value = true;
  try {
    const res = await fetchStdTableColumnCompliance(tableId);
    if (!res.error && res.data) {
      rows.value = res.data;
    }
  } finally {
    loadingCols.value = false;
  }
}

async function reload() {
  await searchTables();
  if (props.initialTableId && !selectedTableId.value) {
    selectedTableId.value = props.initialTableId;
  } else if (!selectedTableId.value && tables.value.length > 0) {
    selectedTableId.value = tables.value[0].tableId;
  }
  await loadTableCompliance(selectedTableId.value);
}

async function handleRecommend() {
  const tid = selectedTableId.value;
  if (!tid) {
    window.$message?.warning('请先选择目标物理表');
    return;
  }
  recommending.value = true;
  try {
    const res = await fetchRecommendTableColumnMappings(tid);
    if (!res.error && res.data) {
      rows.value = res.data;
      const sugCnt = res.data.filter(r => r.confirmStatus === 'SUGGESTED').length;
      window.$message?.success(`智能贯标推荐完成，生成 ${sugCnt} 条待审推荐（已自动跳过已确认与误报豁免列）`);
    }
  } finally {
    recommending.value = false;
  }
}

async function handleQuickConfirm(row: Api.GovernanceStandard.StdColumnComplianceVo) {
  if (!row.deId) return;
  const res = await fetchConfirmStdColumnMapping({
    mappingId: row.mappingId,
    columnId: row.columnId,
    deId: row.deId,
    dqId: row.dqId,
    codeSetId: row.codeSetId,
    mappingSource: row.mappingSource || 'AUTO_RECOMMEND',
    triggerLineageSecurityScan: triggerLineageScan.value
  });
  if (!res.error && res.data) {
    window.$message?.success(
      `列「${row.columnName}」已确认落标，SJXBH: ${res.data.sjxbh}${res.data.securityDerived ? ' · 已正向派生 231 安全分类' : ''}`
    );
    await loadTableCompliance(selectedTableId.value);
    emit('changed');
  }
}

function openBindModal(row: Api.GovernanceStandard.StdColumnComplianceVo) {
  bindTargetCol.value = row;
  bindForm.mappingId = row.mappingId ?? null;
  bindForm.columnId = row.columnId;
  bindForm.deId = row.deId ?? null;
  bindForm.dqId = row.dqId ?? null;
  bindForm.codeSetId = row.codeSetId ?? null;
  bindForm.remark = '';
  bindModalShow.value = true;
}

async function handleSaveBind() {
  if (!bindForm.columnId || !bindForm.deId) {
    window.$message?.warning('请选择标准数据元');
    return;
  }
  savingBind.value = true;
  try {
    const res = await fetchConfirmStdColumnMapping({
      mappingId: bindForm.mappingId,
      columnId: bindForm.columnId,
      deId: bindForm.deId,
      dqId: bindForm.dqId,
      codeSetId: bindForm.codeSetId,
      mappingSource: 'MANUAL',
      triggerLineageSecurityScan: triggerLineageScan.value,
      remark: bindForm.remark
    });
    if (!res.error && res.data) {
      window.$message?.success(`贯标落盘成功，SJXBH: ${res.data.sjxbh}`);
      bindModalShow.value = false;
      await loadTableCompliance(selectedTableId.value);
      emit('changed');
    }
  } finally {
    savingBind.value = false;
  }
}

async function handleExempt(mappingId: CommonType.IdType) {
  const res = await fetchExemptStdColumnMapping(mappingId, '人工标记误报豁免');
  if (!res.error) {
    window.$message?.success('已标记误报豁免，后续一键推荐不再复推该组合');
    await loadTableCompliance(selectedTableId.value);
    emit('changed');
  }
}

async function handleUnbind(mappingId: CommonType.IdType) {
  const res = await fetchUnbindStdColumnMapping(mappingId);
  if (!res.error) {
    window.$message?.success('已安全解绑贯标映射并同步重算数据元引用数');
    await loadTableCompliance(selectedTableId.value);
    emit('changed');
  }
}

watch(
  () => props.initialTableId,
  val => {
    if (val) {
      selectedTableId.value = val;
      loadTableCompliance(val);
    }
  }
);

const columns = computed<DataTableColumns<Api.GovernanceStandard.StdColumnComplianceVo>>(() => [
  {
    title: '物理列 / 类型',
    key: 'columnName',
    minWidth: 180,
    render: r =>
      h('div', { class: 'flex flex-col gap-2px' }, [
        h('span', { class: 'font-mono font-semibold text-13px' }, r.columnName),
        h(
          'span',
          { class: 'text-11px text-slate-500' },
          `${r.dataType || '-'}${r.dataLength ? `(${r.dataLength})` : ''} · ${r.displayComment || '无注释'}`
        )
      ])
  },
  {
    title: '贯标状态与来源',
    key: 'confirmStatus',
    width: 155,
    render: r => {
      const cfg = CONFIRM_STATUS_MAP[r.confirmStatus || 'UNMAPPED'] || CONFIRM_STATUS_MAP.UNMAPPED;
      return h('div', { class: 'flex flex-col gap-3px' }, [
        h('div', { class: 'flex items-center gap-4px' }, [
          h(NTag, { size: 'tiny', type: cfg.type, bordered: false }, { default: () => cfg.label }),
          r.confidenceScore
            ? h('span', { class: 'font-mono text-11px text-slate-500' }, `${Number(r.confidenceScore).toFixed(0)}%`)
            : null
        ]),
        r.mappingSource
          ? h(
              NTooltip,
              { trigger: 'hover' },
              {
                trigger: () =>
                  h(
                    'span',
                    { class: 'text-11px text-primary cursor-help' },
                    MAPPING_SOURCE_LABEL_MAP[r.mappingSource || ''] || r.mappingSource
                  ),
                default: () => r.matchReason || '标准贯标记录'
              }
            )
          : null
      ]);
    }
  },
  {
    title: '标准 DE / DQ / 码表 / SJXBH',
    key: 'std',
    minWidth: 240,
    render: r =>
      r.deInternalId
        ? h('div', { class: 'flex flex-col gap-3px' }, [
            h('div', { class: 'flex flex-wrap items-center gap-4px' }, [
              r.dqInternalId
                ? h(
                    NTag,
                    { size: 'tiny', type: 'info', bordered: false },
                    { default: () => `${r.dqInternalId} ${r.dqCnName || ''}` }
                  )
                : null,
              h(
                NTag,
                { size: 'tiny', type: 'primary', bordered: false },
                { default: () => `${r.deInternalId} ${r.deCnName || ''}` }
              ),
              r.codeSetCode
                ? h(NTag, { size: 'tiny', type: 'success', bordered: false }, { default: () => r.codeSetCode })
                : null
            ]),
            r.sjxbh ? h('span', { class: 'font-mono text-11px text-slate-500' }, `SJXBH: ${r.sjxbh}`) : null
          ])
        : h('span', { class: 'text-12px text-slate-400' }, '未关联标准数据元')
  },
  {
    title: '合规 / 231安全 / 232红点',
    key: 'security',
    minWidth: 200,
    render: r => {
      const comp = COMPLIANCE_STATUS_MAP[r.complianceStatus || 'PENDING'] || COMPLIANCE_STATUS_MAP.PENDING;
      return h('div', { class: 'flex flex-wrap items-center gap-4px' }, [
        r.deInternalId
          ? h(NTag, { size: 'tiny', type: comp.type, bordered: false }, { default: () => comp.label })
          : null,
        r.sensitivityCategoryCode
          ? h(
              NTag,
              { size: 'tiny', type: 'error', bordered: false },
              {
                default: () =>
                  SENSITIVITY_CATEGORY_LABEL_MAP[r.sensitivityCategoryCode || ''] ||
                  `231敏:${r.sensitivityCategoryCode}`
              }
            )
          : null,
        r.securityDerived === '1'
          ? h(NTag, { size: 'tiny', type: 'success', bordered: false }, { default: () => '231已派生' })
          : null,
        r.openDirtyCount > 0
          ? h(NTag, { size: 'tiny', type: 'error', round: true }, { default: () => `232脏码 ${r.openDirtyCount}` })
          : null
      ]);
    }
  },
  ...(canMapColumn.value || canUnbindColumn.value
    ? [
        {
          title: '操作',
          key: 'actions',
          width: 210,
          render: (r: Api.GovernanceStandard.StdColumnComplianceVo) =>
            h(NSpace, { size: 4 }, () => [
              canMapColumn.value && r.confirmStatus === 'SUGGESTED' && r.deId
                ? h(
                    NButton,
                    { size: 'tiny', type: 'success', secondary: true, onClick: () => handleQuickConfirm(r) },
                    { default: () => '采纳落标' }
                  )
                : null,
              canMapColumn.value
                ? h(
                    NButton,
                    { size: 'tiny', type: 'primary', secondary: true, onClick: () => openBindModal(r) },
                    { default: () => (r.confirmStatus === 'CONFIRMED' ? '改标' : '选标') }
                  )
                : null,
              canMapColumn.value && r.confirmStatus === 'SUGGESTED' && r.mappingId
                ? h(
                    NButton,
                    { size: 'tiny', type: 'warning', secondary: true, onClick: () => handleExempt(r.mappingId!) },
                    { default: () => '误报豁免' }
                  )
                : null,
              canUnbindColumn.value && r.mappingId
                ? h(
                    NPopconfirm,
                    { onPositiveClick: () => handleUnbind(r.mappingId!) },
                    {
                      trigger: () =>
                        h(NButton, { size: 'tiny', type: 'error', secondary: true }, { default: () => '解绑' }),
                      default: () => '确认解绑该列贯标并清空物理列标准编码？'
                    }
                  )
                : null
            ])
        }
      ]
    : [])
]);

onMounted(async () => {
  await loadDicts();
  await reload();
});

defineExpose({
  reload,
  selectTable(tableId: CommonType.IdType) {
    selectedTableId.value = tableId;
    loadTableCompliance(tableId);
  }
});
</script>

<template>
  <div class="flex-col-stretch gap-12px">
    <div class="flex flex-wrap items-center justify-between gap-10px">
      <div class="flex flex-wrap items-center gap-8px">
        <NSelect
          v-model:value="selectedTableId"
          size="small"
          filterable
          remote
          clearable
          :loading="loadingTables"
          :options="tableOptions"
          placeholder="检索并选择物理表（支持表名 / 中文名 / FQN）..."
          class="!w-380px"
          @search="searchTables"
          @update:value="v => loadTableCompliance(v)"
        />
        <NButton
          v-if="canMapColumn"
          size="small"
          type="primary"
          :loading="recommending"
          :disabled="!selectedTableId"
          @click="handleRecommend"
        >
          一键智能贯标推荐 (210反推 + 1053命名)
        </NButton>
        <NCheckbox v-if="canMapColumn" v-model:checked="triggerLineageScan" size="small">
          落标同步触发 231 血缘安全扫描
        </NCheckbox>
      </div>

      <div class="flex flex-wrap items-center gap-6px text-12px">
        <NTag size="small" bordered>共 {{ stats.total }} 列</NTag>
        <NTag size="small" type="success" bordered>已落标 {{ stats.confirmed }}</NTag>
        <NTag size="small" type="warning" bordered>待审推荐 {{ stats.suggested }}</NTag>
        <NTag size="small" bordered>豁免 {{ stats.exempted }}</NTag>
        <NTag v-if="stats.dirtyAlerts > 0" size="small" type="error" round>232 脏码红点 {{ stats.dirtyAlerts }}</NTag>
      </div>
    </div>

    <NDataTable
      size="small"
      striped
      :loading="loadingCols"
      :columns="columns"
      :data="rows"
      :row-key="r => r.columnId"
      :scroll-x="1050"
    />

    <NModal v-model:show="bindModalShow" preset="card" title="物理列人工选标 / 改标落盘" class="!w-580px">
      <div v-if="bindTargetCol" class="mb-10px rounded-6px bg-slate-50 p-8px text-12px dark:bg-slate-800/50">
        物理列：
        <span class="font-mono font-semibold">{{ bindTargetCol.columnName }}</span>
        （{{ bindTargetCol.dataType }}{{ bindTargetCol.dataLength ? `(${bindTargetCol.dataLength})` : '' }} ·
        {{ bindTargetCol.displayComment || '无注释' }}）
      </div>
      <NForm label-placement="top" size="small">
        <NFormItem label="标准数据元 (DE，自动核发 SJXBH 并按策略正向派生 231 安全分类)" required>
          <NSelect v-model:value="bindForm.deId" filterable :options="deOptions" placeholder="选择标准数据元" />
        </NFormItem>
        <NFormItem label="主限定词 (DQ，可选)">
          <NSelect
            v-model:value="bindForm.dqId"
            filterable
            clearable
            :options="dqOptions"
            placeholder="可选：如 户籍 / 居住"
          />
        </NFormItem>
        <NFormItem label="关联标准代码集（留空自动继承数据元绑定代码集）">
          <NSelect v-model:value="bindForm.codeSetId" filterable clearable :options="csOptions" />
        </NFormItem>
        <NFormItem label="贯标说明备注">
          <NInput v-model:value="bindForm.remark" placeholder="可选备注" />
        </NFormItem>
      </NForm>
      <template #footer>
        <div class="flex justify-end gap-8px">
          <NButton size="small" @click="bindModalShow = false">取消</NButton>
          <NButton size="small" type="primary" :loading="savingBind" @click="handleSaveBind">
            确认落标并回写元数据
          </NButton>
        </div>
      </template>
    </NModal>
  </div>
</template>
