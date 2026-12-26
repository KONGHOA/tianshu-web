<script setup lang="ts">
import { h, onMounted, ref } from 'vue';
import { NButton, NPopconfirm, NProgress, NSpace, NTag } from 'naive-ui';
import type { DataTableColumns } from 'naive-ui';
import {
  fetchDeleteComplianceForm,
  fetchGetComplianceFormAnalytics,
  fetchGetComplianceFormPage,
  fetchGetComplianceTaskPage,
  fetchPublishComplianceForm,
  fetchSaveComplianceForm,
  fetchSubmitComplianceTask
} from '@/service/api/governance';

defineOptions({ name: 'ComplianceFormTab' });

const props = defineProps<{
  datasources: Api.Metadata.CatalogTreeNode[];
  canManage: boolean;
  canSubmit: boolean;
  canRemove: boolean;
}>();

const loading = ref(false);
const forms = ref<Api.GovernanceLifecycle.ComplianceForm[]>([]);
const page = ref(1);
const total = ref(0);

// 创建表单弹窗
const createVisible = ref(false);
const saving = ref(false);
const formModel = ref({
  formName: '',
  formType: 'COMPLETION',
  dsId: null as CommonType.IdType | null,
  onlyMissingComment: false,
  onlyUnowned: false,
  remark: ''
});

// 表单任务与单位完成率排行抽屉
const taskDrawerVisible = ref(false);
const activeFormId = ref<CommonType.IdType | null>(null);
const analytics = ref<{
  form: Api.GovernanceLifecycle.ComplianceForm;
  totalTasks: number;
  completedTasks: number;
  completionRate: number;
  orgLeaderboard: Array<{ orgName: string; totalTasks: number; completedTasks: number; completionRate: number }>;
} | null>(null);
const tasks = ref<Api.GovernanceLifecycle.ComplianceTask[]>([]);
const taskLoading = ref(false);
const taskPage = ref(1);
const taskPageSize = ref(15);
const taskTotal = ref(0);

// 行内快速填报弹窗
const fillModalVisible = ref(false);
const fillSaving = ref(false);
const activeTask = ref<Api.GovernanceLifecycle.ComplianceTask | null>(null);
const fillAnswers = ref({
  businessComment: '',
  retentionPeriod: '3Y',
  updateCycleCode: '03',
  claimOwnership: true,
  gradingVerified: true,
  verifyNote: ''
});

async function loadForms() {
  loading.value = true;
  try {
    const { data, error } = await fetchGetComplianceFormPage({ pageNum: page.value, pageSize: 10 });
    if (!error && data) {
      forms.value = data.rows || [];
      total.value = Number(data.total || 0);
    }
  } finally {
    loading.value = false;
  }
}

async function handleSaveForm() {
  if (!formModel.value.formName.trim()) {
    window.$message?.warning('请输入合规治理表单名称');
    return;
  }
  saving.value = true;
  try {
    const { error } = await fetchSaveComplianceForm({
      formName: formModel.value.formName.trim(),
      formType: formModel.value.formType,
      scopeFilterJson: JSON.stringify({
        dsId: formModel.value.dsId,
        onlyMissingComment: formModel.value.onlyMissingComment,
        onlyUnowned: formModel.value.onlyUnowned
      }),
      remark: formModel.value.remark
    });
    if (!error) {
      window.$message?.success('合规治理表单已保存，可点击「动态派发任务」批量下发至责任人');
      createVisible.value = false;
      loadForms();
    }
  } finally {
    saving.value = false;
  }
}

async function handlePublish(formId: CommonType.IdType) {
  const { data, error } = await fetchPublishComplianceForm(formId);
  if (!error && data) {
    window.$message?.success(
      `动态派发完成：本次新增派发 ${data.newlyDispatched} 项填报任务（总计 ${data.totalTasks} 项）`
    );
    loadForms();
  }
}

async function loadTaskPage() {
  if (!activeFormId.value) return;
  taskLoading.value = true;
  try {
    const { data, error } = await fetchGetComplianceTaskPage({
      formId: activeFormId.value,
      pageNum: taskPage.value,
      pageSize: taskPageSize.value
    });
    if (!error && data) {
      tasks.value = data.rows || [];
      taskTotal.value = Number(data.total || 0);
    }
  } finally {
    taskLoading.value = false;
  }
}

async function openTasksDrawer(formId: CommonType.IdType) {
  activeFormId.value = formId;
  taskPage.value = 1;
  taskDrawerVisible.value = true;
  taskLoading.value = true;
  try {
    const [anRes, tkRes] = await Promise.all([
      fetchGetComplianceFormAnalytics(formId),
      fetchGetComplianceTaskPage({ formId, pageNum: taskPage.value, pageSize: taskPageSize.value })
    ]);
    if (!anRes.error && anRes.data) analytics.value = anRes.data;
    if (!tkRes.error && tkRes.data) {
      tasks.value = tkRes.data.rows || [];
      taskTotal.value = Number(tkRes.data.total || 0);
    }
  } finally {
    taskLoading.value = false;
  }
}

function openFillModal(task: Api.GovernanceLifecycle.ComplianceTask) {
  activeTask.value = task;
  fillAnswers.value = {
    businessComment: '',
    retentionPeriod: '3Y',
    updateCycleCode: '03',
    claimOwnership: true,
    gradingVerified: true,
    verifyNote: ''
  };
  try {
    const prev = JSON.parse(task.answersJson || '{}');
    Object.assign(fillAnswers.value, prev);
  } catch {
    // ignore
  }
  fillModalVisible.value = true;
}

async function handleSubmitTask() {
  if (!activeTask.value) return;
  fillSaving.value = true;
  try {
    const { error } = await fetchSubmitComplianceTask(activeTask.value.taskId, fillAnswers.value, true);
    if (!error) {
      window.$message?.success('填报已提交并安全回写至元数据治理轨');
      fillModalVisible.value = false;
      if (activeFormId.value) await openTasksDrawer(activeFormId.value);
      loadForms();
    }
  } finally {
    fillSaving.value = false;
  }
}

async function handleDelete(formId: CommonType.IdType) {
  const { error } = await fetchDeleteComplianceForm(formId);
  if (!error) {
    window.$message?.success('已删除合规治理表单');
    loadForms();
  }
}

const formColumns: DataTableColumns<Api.GovernanceLifecycle.ComplianceForm> = [
  {
    title: '合规治理表单名称',
    key: 'formName',
    minWidth: 210,
    render: row =>
      h('div', {}, [
        h('div', { class: 'text-13px font-600 text-slate-800 dark:text-slate-100' }, row.formName),
        h('div', { class: 'text-11px text-slate-400' }, row.formCode || '')
      ])
  },
  {
    title: '类型',
    key: 'formType',
    width: 112,
    render: row =>
      h(
        NTag,
        { size: 'small', bordered: false, type: row.formType === 'VERIFICATION' ? 'warning' : 'info' },
        { default: () => (row.formType === 'VERIFICATION' ? '合规核验签字' : '元数据补录') }
      )
  },
  {
    title: '完成进度',
    key: 'completedTasks',
    width: 185,
    render: row => {
      const tot = row.totalTasks || 0;
      const done = row.completedTasks || 0;
      const pct = tot > 0 ? Math.round((done * 100) / tot) : 0;
      return h('div', { class: 'flex items-center gap-8px' }, [
        h(NProgress, { type: 'line', percentage: pct, showIndicator: false, height: 6, class: 'w-90px' }),
        h('span', { class: 'text-12px tabular-nums text-slate-500' }, `${done}/${tot} (${pct}%)`)
      ]);
    }
  },
  {
    title: '状态',
    key: 'status',
    width: 92,
    render: row =>
      h(
        NTag,
        { size: 'small', bordered: false, type: row.status === 'PUBLISHED' ? 'success' : 'default' },
        { default: () => (row.status === 'PUBLISHED' ? '已派发' : row.status === 'CLOSED' ? '已归档' : '草稿') }
      )
  },
  {
    title: '操作',
    key: 'actions',
    width: 230,
    fixed: 'right',
    render: row =>
      h(NSpace, { size: 6 }, () => [
        props.canManage && row.formId
          ? h(
              NButton,
              {
                size: 'tiny',
                type: 'primary',
                quaternary: true,
                onClick: () => row.formId && handlePublish(row.formId)
              },
              { default: () => '动态派发' }
            )
          : null,
        row.formId
          ? h(
              NButton,
              {
                size: 'tiny',
                type: 'info',
                quaternary: true,
                onClick: () => row.formId && openTasksDrawer(row.formId)
              },
              { default: () => '任务与排行' }
            )
          : null,
        props.canRemove && row.formId
          ? h(
              NPopconfirm,
              { onPositiveClick: () => row.formId && handleDelete(row.formId) },
              {
                trigger: () => h(NButton, { size: 'tiny', quaternary: true, type: 'error' }, { default: () => '删除' }),
                default: () => '确认删除该合规表单及全部子任务？'
              }
            )
          : null
      ])
  }
];

const taskColumns: DataTableColumns<Api.GovernanceLifecycle.ComplianceTask> = [
  { title: '目标物理表', key: 'tableName', minWidth: 160 },
  { title: '责任单位', key: 'manageOrgName', width: 130 },
  { title: '责任人', key: 'assigneeName', width: 100 },
  {
    title: '状态',
    key: 'taskStatus',
    width: 92,
    render: row =>
      h(
        NTag,
        { size: 'small', bordered: false, type: row.taskStatus === 'COMPLETED' ? 'success' : 'warning' },
        { default: () => (row.taskStatus === 'COMPLETED' ? '已完成' : '待填报') }
      )
  },
  {
    title: '操作',
    key: 'actions',
    width: 90,
    render: row => {
      if (row.taskStatus === 'COMPLETED') {
        return h('span', { class: 'text-12px text-slate-500 dark:text-slate-400' }, '已归档');
      }
      return props.canSubmit
        ? h(
            NButton,
            { size: 'tiny', type: 'primary', quaternary: true, onClick: () => openFillModal(row) },
            { default: () => '立即填报' }
          )
        : null;
    }
  }
];

onMounted(() => {
  loadForms();
});
</script>

<template>
  <NCard :bordered="false" class="rd-12px border border-slate-200/75 dark:border-white/8">
    <div class="mb-14px flex items-center justify-between">
      <div class="text-12px text-slate-500">
        按数据源与缺失项动态批量派发元数据补录与合规核验任务，提交后安全回写治理轨
      </div>
      <NButton v-if="canManage" size="small" type="primary" @click="createVisible = true">新建合规填报单</NButton>
    </div>

    <NDataTable
      size="small"
      :loading="loading"
      :columns="formColumns"
      :data="forms"
      :scroll-x="880"
      :bordered="false"
      striped
    />
    <div class="mt-12px flex justify-end">
      <NPagination v-model:page="page" :item-count="total" :page-size="10" size="small" @update:page="loadForms" />
    </div>

    <!-- 新建表单弹窗 -->
    <NModal v-model:show="createVisible" preset="card" title="新建合规治理填报单" class="w-560px">
      <NForm label-placement="left" label-width="115" size="small">
        <NFormItem label="表单名称" required>
          <NInput v-model:value="formModel.formName" placeholder="如：2026Q4 全量无注释表与责任人补录专项" />
        </NFormItem>
        <NFormItem label="表单模式">
          <NRadioGroup v-model:value="formModel.formType">
            <NRadio value="COMPLETION">元数据补录型</NRadio>
            <NRadio value="VERIFICATION">合规核验签字型</NRadio>
          </NRadioGroup>
        </NFormItem>
        <NFormItem label="限定数据源">
          <NSelect
            v-model:value="formModel.dsId"
            clearable
            placeholder="留空覆盖全平台全部数据源"
            :options="props.datasources.map(d => ({ label: d.label, value: d.id }))"
          />
        </NFormItem>
        <NFormItem label="精准筛选条件">
          <NSpace>
            <NCheckbox v-model:checked="formModel.onlyMissingComment" label="仅派发无注释表" />
            <NCheckbox v-model:checked="formModel.onlyUnowned" label="仅派发无主表" />
          </NSpace>
        </NFormItem>
        <NFormItem label="专项治理要求">
          <NInput v-model:value="formModel.remark" type="textarea" :rows="2" />
        </NFormItem>
      </NForm>
      <template #footer>
        <div class="flex justify-end gap-8px">
          <NButton size="small" @click="createVisible = false">取消</NButton>
          <NButton size="small" type="primary" :loading="saving" @click="handleSaveForm">保存表单</NButton>
        </div>
      </template>
    </NModal>

    <!-- 任务清单与单位考核排行抽屉 -->
    <NDrawer v-model:show="taskDrawerVisible" width="min(780px, 92vw)">
      <NDrawerContent
        :title="analytics ? `${analytics.form.formName} · 填报进度与单位排行` : '填报任务'"
        closable
        :native-scrollbar="false"
      >
        <NSpin :show="taskLoading">
          <div v-if="analytics" class="flex flex-col gap-14px">
            <div class="rd-8px bg-slate-50 p-12px dark:bg-white/4">
              <div class="mb-8px flex items-center justify-between text-13px font-600">
                <span>各事权单位完成率排行榜</span>
                <span class="text-blue-600 tabular-nums dark:text-sky-400">
                  总计 {{ analytics.completedTasks }} / {{ analytics.totalTasks }} ({{ analytics.completionRate }}%)
                </span>
              </div>
              <div class="flex flex-wrap gap-8px">
                <div
                  v-for="org in analytics.orgLeaderboard"
                  :key="org.orgName"
                  class="rd-6px border border-slate-200/80 bg-white px-10px py-6px text-12px dark:border-white/10 dark:bg-[#1c1c1e]"
                >
                  <span class="font-500">{{ org.orgName }}</span>
                  <span class="ml-8px text-blue-600 font-700 tabular-nums dark:text-sky-400">
                    {{ org.completionRate }}%
                  </span>
                  <span class="ml-4px text-11px text-slate-500 dark:text-slate-400">
                    ({{ org.completedTasks }}/{{ org.totalTasks }})
                  </span>
                </div>
              </div>
            </div>

            <NDataTable size="small" :columns="taskColumns" :data="tasks" :scroll-x="620" :bordered="false" striped />
            <div v-if="taskTotal > 0" class="flex justify-end">
              <NPagination
                v-model:page="taskPage"
                v-model:page-size="taskPageSize"
                :item-count="taskTotal"
                :page-sizes="[15, 30, 50]"
                show-size-picker
                size="small"
                @update:page="loadTaskPage"
                @update:page-size="
                  taskPage = 1;
                  loadTaskPage();
                "
              />
            </div>
          </div>
        </NSpin>
      </NDrawerContent>
    </NDrawer>

    <!-- 行内快速填报弹窗 -->
    <NModal
      v-model:show="fillModalVisible"
      preset="card"
      :title="activeTask ? `合规填报 · ${activeTask.tableName}` : '合规填报'"
      class="w-520px"
    >
      <NForm label-placement="left" label-width="115" size="small">
        <NFormItem label="业务中文描述">
          <NInput
            v-model:value="fillAnswers.businessComment"
            type="textarea"
            :rows="2"
            placeholder="填写该表承载的警务业务含义（将安全回写治理轨）"
          />
        </NFormItem>
        <NFormItem label="留存期限">
          <NSelect
            v-model:value="fillAnswers.retentionPeriod"
            :options="[
              { label: '永久保存', value: 'PERMANENT' },
              { label: '6个月', value: '6M' },
              { label: '1年', value: '1Y' },
              { label: '3年', value: '3Y' },
              { label: '5年', value: '5Y' },
              { label: '10年', value: '10Y' }
            ]"
          />
        </NFormItem>
        <NFormItem label="更新周期">
          <NSelect
            v-model:value="fillAnswers.updateCycleCode"
            :options="[
              { label: '实时', value: '01' },
              { label: '每小时', value: '02' },
              { label: '每日', value: '03' },
              { label: '每周', value: '04' },
              { label: '每月', value: '05' },
              { label: '每季度', value: '06' },
              { label: '每年', value: '07' }
            ]"
          />
        </NFormItem>
        <NFormItem label="责任人认领">
          <NCheckbox v-model:checked="fillAnswers.claimOwnership" label="由本人认领该表资产责任人并回写" />
        </NFormItem>
        <NFormItem label="核验签字说明">
          <NInput v-model:value="fillAnswers.verifyNote" placeholder="可选：补充合规核验意见" />
        </NFormItem>
      </NForm>
      <template #footer>
        <div class="flex justify-end gap-8px">
          <NButton size="small" @click="fillModalVisible = false">取消</NButton>
          <NButton size="small" type="primary" :loading="fillSaving" @click="handleSubmitTask">
            提交并回写治理轨
          </NButton>
        </div>
      </template>
    </NModal>
  </NCard>
</template>
