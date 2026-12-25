<script setup lang="ts">
import { computed, h, onMounted, ref } from 'vue';
import { NButton, NPopconfirm, NSpace, NTag } from 'naive-ui';
import type { DataTableColumns } from 'naive-ui';
import {
  fetchDrillDownDqcSamples,
  fetchGetDqcExecutionDetail,
  fetchGetDqcExecutionPage,
  fetchPurgeDqcSamples,
  fetchRecordDqcFeedback
} from '@/service/api/governance';

defineOptions({ name: 'ExecutionReportTab' });

const props = defineProps<{
  canSample: boolean;
  canReport: boolean;
}>();

const emit = defineEmits<{
  (e: 'changed'): void;
}>();

const loading = ref(false);
const modeFilter = ref<string | null>(null);
const statusFilter = ref<string | null>(null);
const rows = ref<Api.GovernanceQuality.Execution[]>([]);
const page = ref(1);
const total = ref(0);

// 报告详情抽屉
const detailVisible = ref(false);
const detailLoading = ref(false);
const detail = ref<Api.GovernanceQuality.ExecutionDetail | null>(null);

// 只读分页脱敏样本下钻弹窗
const sampleModalVisible = ref(false);
const sampleLoading = ref(false);
const activeResult = ref<Api.GovernanceQuality.ExecutionResult | null>(null);
const samplePageData = ref<Api.GovernanceQuality.SamplePage | null>(null);
const samplePageNum = ref(1);

// 三方报告反馈弹窗
const feedbackVisible = ref(false);
const feedbackSaving = ref(false);
const feedbackExecId = ref<CommonType.IdType | null>(null);
const feedbackForm = ref({
  targetRoles: ['PROVIDER', 'PROCESSOR'] as string[],
  receivers: '',
  feedbackNote: ''
});

const statusTagMap: Record<string, { label: string; type: 'success' | 'warning' | 'error' | 'info' | 'default' }> = {
  SUCCESS: { label: '达标通过', type: 'success' },
  PASS: { label: '通过', type: 'success' },
  WARN: { label: '存在告警', type: 'warning' },
  FAILED: { label: '不达标', type: 'error' },
  FAIL: { label: '失败', type: 'error' },
  ERROR: { label: '执行异常', type: 'error' },
  NOT_EVALUATED: { label: '未评估', type: 'default' },
  RUNNING: { label: '执行中', type: 'info' }
};

const modeLabelMap: Record<string, string> = {
  OFFLINE_MANUAL: '手工离线',
  OFFLINE_SCHEDULE: '定时周期',
  REALTIME_HOURLY: '实时小时报',
  DRY_RUN: '在线试跑'
};

async function loadExecutions() {
  loading.value = true;
  try {
    const { data, error } = await fetchGetDqcExecutionPage({
      execMode: modeFilter.value || undefined,
      execStatus: statusFilter.value || undefined,
      pageNum: page.value,
      pageSize: 12
    });
    if (!error && data) {
      rows.value = data.rows || [];
      total.value = Number(data.total || 0);
    }
  } finally {
    loading.value = false;
  }
}

async function openExecutionDetail(execId: CommonType.IdType) {
  detailVisible.value = true;
  detailLoading.value = true;
  try {
    const { data, error } = await fetchGetDqcExecutionDetail(execId);
    if (!error && data) {
      detail.value = data;
    }
  } finally {
    detailLoading.value = false;
  }
}

async function openSampleDrillDown(res: Api.GovernanceQuality.ExecutionResult) {
  activeResult.value = res;
  samplePageNum.value = 1;
  sampleModalVisible.value = true;
  await loadSamplePage();
}

async function loadSamplePage() {
  if (!activeResult.value) return;
  sampleLoading.value = true;
  try {
    const { data, error } = await fetchDrillDownDqcSamples(activeResult.value.resultId, samplePageNum.value, 20);
    if (!error && data) {
      samplePageData.value = data;
    }
  } finally {
    sampleLoading.value = false;
  }
}

async function handlePurgeSample(params: { resultId?: CommonType.IdType; execId?: CommonType.IdType }) {
  const { data, error } = await fetchPurgeDqcSamples(params);
  if (!error) {
    window.$message?.success(`已完成脱敏样例清理销毁（清理 ${data ?? 0} 条记录）`);
    if (detail.value?.execution.execId) {
      openExecutionDetail(detail.value.execution.execId);
    }
    emit('changed');
  }
}

function openFeedbackModal(execId: CommonType.IdType) {
  feedbackExecId.value = execId;
  feedbackForm.value = { targetRoles: ['PROVIDER', 'PROCESSOR'], receivers: '', feedbackNote: '' };
  feedbackVisible.value = true;
}

async function handleSubmitFeedback() {
  if (!feedbackExecId.value || !feedbackForm.value.targetRoles.length) {
    window.$message?.warning('请至少勾选一个反馈对象角色');
    return;
  }
  feedbackSaving.value = true;
  try {
    const { error } = await fetchRecordDqcFeedback(feedbackExecId.value, feedbackForm.value);
    if (!error) {
      window.$message?.success('已登记三方质量检测报告反馈记录');
      feedbackVisible.value = false;
      loadExecutions();
      if (detail.value?.execution.execId === feedbackExecId.value) {
        openExecutionDetail(feedbackExecId.value);
      }
    }
  } finally {
    feedbackSaving.value = false;
  }
}

const sampleTableColumns = computed<DataTableColumns<Record<string, any>>>(() => {
  const cols = samplePageData.value?.columns || [];
  return cols.map(c => ({
    key: c.columnName,
    minWidth: 140,
    ellipsis: { tooltip: true },
    title: () =>
      h('div', { class: 'leading-tight' }, [
        h('div', { class: 'flex items-center gap-4px text-12px font-600' }, [
          h('span', {}, c.columnName),
          c.masked ? h(NTag, { size: 'tiny', type: 'warning', bordered: false }, { default: () => '敏感脱敏' }) : null
        ]),
        c.columnComment ? h('div', { class: 'text-11px text-slate-400 font-400' }, c.columnComment) : null
      ])
  }));
});

const execColumns: DataTableColumns<Api.GovernanceQuality.Execution> = [
  {
    title: '执行批次与检查集',
    key: 'suiteName',
    minWidth: 210,
    render: row =>
      h('div', {}, [
        h(
          'button',
          {
            type: 'button',
            class:
              'cursor-pointer border-none bg-transparent p-0 text-left text-13px font-600 text-blue-600 hover:underline dark:text-sky-400',
            onClick: () => openExecutionDetail(row.execId)
          },
          row.suiteName
        ),
        h('div', { class: 'text-11px text-slate-400 tabular-nums' }, `${row.execNo} · ${row.startTime}`)
      ])
  },
  {
    title: '类型',
    key: 'execMode',
    width: 100,
    render: row =>
      h(NTag, { size: 'small', bordered: false }, { default: () => modeLabelMap[row.execMode] || row.execMode })
  },
  {
    title: '状态',
    key: 'execStatus',
    width: 96,
    render: row => {
      const st = statusTagMap[row.execStatus] || { label: row.execStatus, type: 'default' };
      return h(NTag, { size: 'small', bordered: false, type: st.type }, { default: () => st.label });
    }
  },
  {
    title: '综合分',
    key: 'score',
    width: 82,
    align: 'right',
    render: row =>
      h(
        'span',
        {
          class:
            Number(row.score) < 80
              ? 'text-rose-600 font-700 tabular-nums'
              : Number(row.score) < 90
                ? 'text-amber-600 font-700 tabular-nums'
                : 'text-emerald-600 font-700 tabular-nums'
        },
        Number(row.score).toFixed(1)
      )
  },
  {
    title: '规则结果 (通/警/败)',
    key: 'passedRules',
    width: 140,
    align: 'right',
    render: row => `${row.passedRules} / ${row.warnRules} / ${row.failedRules}`
  },
  {
    title: '下推 SQL',
    key: 'compiledSqlCount',
    width: 100,
    align: 'right',
    render: row => (row.compiledSqlCount > 0 ? `${row.totalRules}规→${row.compiledSqlCount}SQL` : '过程汇聚')
  },
  {
    title: '三方反馈',
    key: 'feedbackStatus',
    width: 92,
    render: row =>
      h(
        NTag,
        { size: 'small', bordered: false, type: row.feedbackStatus === 'SENT' ? 'success' : 'default' },
        { default: () => (row.feedbackStatus === 'SENT' ? '已反馈' : '未反馈') }
      )
  },
  {
    title: '操作',
    key: 'actions',
    width: 165,
    fixed: 'right',
    render: row =>
      h(NSpace, { size: 6 }, () => [
        h(
          NButton,
          { size: 'tiny', type: 'primary', quaternary: true, onClick: () => openExecutionDetail(row.execId) },
          { default: () => '质量报告' }
        ),
        props.canReport
          ? h(
              NButton,
              { size: 'tiny', quaternary: true, onClick: () => openFeedbackModal(row.execId) },
              { default: () => '三方反馈' }
            )
          : null
      ])
  }
];

const resultColumns: DataTableColumns<Api.GovernanceQuality.ExecutionResult> = [
  {
    title: '规则与目标字段',
    key: 'ruleName',
    minWidth: 190,
    render: row =>
      h('div', {}, [
        h('div', { class: 'text-13px font-500' }, row.ruleName),
        h('div', { class: 'text-11px text-slate-400' }, `${row.tableName}${row.columnName ? `.${row.columnName}` : ''}`)
      ])
  },
  {
    title: '判定',
    key: 'resultStatus',
    width: 82,
    render: row => {
      const st = statusTagMap[row.resultStatus] || { label: row.resultStatus, type: 'default' };
      return h(NTag, { size: 'small', bordered: false, type: st.type }, { default: () => st.label });
    }
  },
  {
    title: '总行 / 实测 / 计算值',
    key: 'actualValue',
    width: 175,
    align: 'right',
    render: row => `${row.totalRows} / ${row.actualValue ?? '—'} / ${row.calculatedValue ?? '—'}`
  },
  {
    title: '得分',
    key: 'score',
    width: 72,
    align: 'right',
    render: row => Number(row.score).toFixed(1)
  },
  {
    title: '脱敏样例留存',
    key: 'sampleCount',
    width: 120,
    render: row =>
      row.samplePurged === '1'
        ? h(NTag, { size: 'tiny', bordered: false }, { default: () => '已销毁/无样例' })
        : h(NTag, { size: 'tiny', type: 'warning', bordered: false }, { default: () => `留存 ${row.sampleCount} 条` })
  },
  {
    title: '溯源操作',
    key: 'actions',
    width: 155,
    render: row =>
      h(NSpace, { size: 4 }, () => [
        props.canSample && row.inspectionSql
          ? h(
              NButton,
              { size: 'tiny', type: 'primary', quaternary: true, onClick: () => openSampleDrillDown(row) },
              { default: () => '异常下钻' }
            )
          : null,
        props.canSample && row.samplePurged === '0' && row.sampleCount > 0
          ? h(
              NPopconfirm,
              { onPositiveClick: () => handlePurgeSample({ resultId: row.resultId }) },
              {
                trigger: () => h(NButton, { size: 'tiny', type: 'error', quaternary: true }, { default: () => '销毁' }),
                default: () => '立即清空并销毁该规则留存的脱敏异常样例？'
              }
            )
          : null
      ])
  }
];

defineExpose({ openExecutionDetail, reload: loadExecutions });

onMounted(() => {
  loadExecutions();
});
</script>

<template>
  <NCard :bordered="false" class="rd-12px border border-slate-200/75 dark:border-white/8">
    <div class="mb-14px flex flex-wrap items-center justify-between gap-10px">
      <div class="flex items-center gap-8px">
        <NSelect
          v-model:value="modeFilter"
          size="small"
          clearable
          placeholder="报告类型"
          :options="[
            { label: '手工离线报告', value: 'OFFLINE_MANUAL' },
            { label: '定时周期报告', value: 'OFFLINE_SCHEDULE' },
            { label: '实时过程小时报', value: 'REALTIME_HOURLY' }
          ]"
          class="w-150px"
          @update:value="
            page = 1;
            loadExecutions();
          "
        />
        <NSelect
          v-model:value="statusFilter"
          size="small"
          clearable
          placeholder="执行状态"
          :options="[
            { label: '达标通过', value: 'SUCCESS' },
            { label: '存在告警', value: 'WARN' },
            { label: '不达标', value: 'FAILED' }
          ]"
          class="w-130px"
          @update:value="
            page = 1;
            loadExecutions();
          "
        />
      </div>

      <NSpace :size="8">
        <NButton v-if="canSample" size="small" secondary type="warning" @click="handlePurgeSample({})">
          立即清理过期样例
        </NButton>
        <NButton size="small" quaternary @click="loadExecutions">刷新</NButton>
      </NSpace>
    </div>

    <NDataTable
      size="small"
      :loading="loading"
      :columns="execColumns"
      :data="rows"
      :scroll-x="980"
      :bordered="false"
      striped
    />
    <div class="mt-12px flex justify-end">
      <NPagination v-model:page="page" :item-count="total" :page-size="12" size="small" @update:page="loadExecutions" />
    </div>

    <!-- 执行批次完整质量报告抽屉 -->
    <NDrawer v-model:show="detailVisible" :width="900">
      <NDrawerContent :title="detail ? `质量检测报告 · ${detail.execution.suiteName}` : '质量报告'" closable>
        <NSpin :show="detailLoading">
          <div v-if="detail" class="flex flex-col gap-14px">
            <NAlert type="info" :bordered="false">
              <div class="flex flex-wrap items-center justify-between gap-8px text-13px">
                <span>
                  <strong>{{ detail.pushdownCompressionDesc }}</strong>
                  · 耗时 {{ detail.execution.durationMs }} ms · 综合得分
                  <strong>{{ Number(detail.execution.score).toFixed(1) }}</strong>
                </span>
                <NSpace :size="8">
                  <NButton
                    v-if="canReport"
                    size="tiny"
                    type="primary"
                    @click="openFeedbackModal(detail.execution.execId)"
                  >
                    登记三方反馈
                  </NButton>
                  <NButton
                    v-if="canSample"
                    size="tiny"
                    type="error"
                    secondary
                    @click="handlePurgeSample({ execId: detail.execution.execId })"
                  >
                    销毁本批全部样例
                  </NButton>
                </NSpace>
              </div>
            </NAlert>

            <NAlert v-if="detail.execution.alertSummary" type="warning" :bordered="false">
              告警摘要：{{ detail.execution.alertSummary }}
            </NAlert>

            <!-- 六维汇总条 -->
            <div v-if="detail.dimensionSummary.length" class="flex flex-wrap gap-8px">
              <div
                v-for="ds in detail.dimensionSummary"
                :key="ds.dimensionCode"
                class="rd-8px border border-slate-200/80 px-12px py-6px text-12px dark:border-white/10"
              >
                <span class="text-slate-500">{{ ds.label }}</span>
                <strong class="ml-6px tabular-nums">
                  {{ ds.avgScore !== null ? `${Number(ds.avgScore).toFixed(1)}分` : '—' }}
                </strong>
                <span v-if="ds.failedCount > 0" class="ml-4px text-rose-600">({{ ds.failedCount }}败)</span>
              </div>
            </div>

            <NDataTable
              size="small"
              :columns="resultColumns"
              :data="detail.results"
              :scroll-x="820"
              :bordered="false"
              striped
            />
          </div>
        </NSpin>
      </NDrawerContent>
    </NDrawer>

    <!-- 异常样本只读分页下钻弹窗（强制 231 动态脱敏） -->
    <NModal
      v-model:show="sampleModalVisible"
      preset="card"
      :title="activeResult ? `异常样本只读溯源 · ${activeResult.ruleName}` : '异常样本'"
      class="w-920px"
    >
      <NSpin :show="sampleLoading">
        <NAlert v-if="samplePageData && !samplePageData.allowed" type="error" class="mb-12px">
          {{ samplePageData.denyReason || '无权查看该表敏感异常样本' }}
        </NAlert>
        <template v-else>
          <div class="mb-10px flex items-center justify-between text-12px text-slate-500">
            <span>严格只读下钻（受动态安全脱敏策略保护，严禁源库修改）</span>
            <span class="tabular-nums">
              <template v-if="samplePageData?.totalHint !== null && samplePageData?.totalHint !== undefined">
                共 {{ samplePageData.totalHint }} 条异常 · 第 {{ samplePageNum }} 页（当前
                {{ samplePageData?.rows?.length || 0 }} 行）
              </template>
              <template v-else>第 {{ samplePageNum }} 页 · 已加载 {{ samplePageData?.rows?.length || 0 }} 条</template>
            </span>
          </div>
          <NDataTable
            size="small"
            :max-height="360"
            :columns="sampleTableColumns"
            :data="samplePageData?.rows || []"
            :scroll-x="860"
            striped
          />
          <div class="mt-10px flex justify-end gap-8px">
            <NButton
              size="tiny"
              :disabled="samplePageNum <= 1"
              @click="
                samplePageNum--;
                loadSamplePage();
              "
            >
              上一页
            </NButton>
            <NButton
              size="tiny"
              :disabled="
                samplePageData?.totalHint !== null && samplePageData?.totalHint !== undefined
                  ? samplePageNum * (samplePageData?.pageSize || 20) >= samplePageData.totalHint
                  : (samplePageData?.rows?.length || 0) < (samplePageData?.pageSize || 20)
              "
              @click="
                samplePageNum++;
                loadSamplePage();
              "
            >
              下一页
            </NButton>
          </div>
        </template>
      </NSpin>
    </NModal>

    <!-- GA/DSJ 232 6.4.2 b) 三方质量报告反馈弹窗 -->
    <NModal v-model:show="feedbackVisible" preset="card" title="登记三方质量报告反馈" class="w-520px">
      <NForm label-placement="left" label-width="100" size="small">
        <NFormItem label="反馈责任方" required>
          <NCheckboxGroup v-model:value="feedbackForm.targetRoles">
            <NSpace>
              <NCheckbox value="PROVIDER" label="数据提供方" />
              <NCheckbox value="PROCESSOR" label="数据处理方" />
              <NCheckbox value="CONSUMER" label="数据使用方" />
            </NSpace>
          </NCheckboxGroup>
        </NFormItem>
        <NFormItem label="接收单位/人">
          <NInput v-model:value="feedbackForm.receivers" placeholder="如：情指中心运维组、治安支队数据员" />
        </NFormItem>
        <NFormItem label="整改反馈说明">
          <NInput
            v-model:value="feedbackForm.feedbackNote"
            type="textarea"
            :rows="3"
            placeholder="填写限期整改要求及复核时间节点"
          />
        </NFormItem>
      </NForm>
      <template #footer>
        <div class="flex justify-end gap-8px">
          <NButton size="small" @click="feedbackVisible = false">取消</NButton>
          <NButton size="small" type="primary" :loading="feedbackSaving" @click="handleSubmitFeedback">
            确认反馈
          </NButton>
        </div>
      </template>
    </NModal>
  </NCard>
</template>
