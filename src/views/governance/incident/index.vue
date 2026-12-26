<script setup lang="ts">
import { computed, h, onMounted, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { NButton, NSpace, NTag } from 'naive-ui';
import type { DataTableColumns } from 'naive-ui';
import {
  fetchAssignIncident,
  fetchCreateManualIncident,
  fetchGetIncidentDetail,
  fetchGetIncidentOverview,
  fetchGetIncidentPage,
  fetchMarkIncidentFalsePositive,
  fetchPromoteIncidentToKb,
  fetchResolveIncidentManual,
  fetchSyncAllGovernanceIssues,
  fetchUpdateIncidentProgress,
  fetchVerifyIncidentAndClose
} from '@/service/api/governance';
import { fetchGetUserSelect } from '@/service/api/system/user';
import { useAuth } from '@/hooks/business/auth';

defineOptions({ name: 'GovernanceIncident' });

const route = useRoute();
const router = useRouter();
const { hasAuth } = useAuth();
const canEdit = computed(() => hasAuth('governance:incident:edit'));
const canAssign = computed(() => hasAuth('governance:incident:assign'));
const canVerify = computed(() => hasAuth('governance:incident:verify'));
const canResolve = computed(() => hasAuth('governance:incident:resolve'));
const canSync = computed(() => hasAuth('governance:incident:sync'));
const canKb = computed(() => hasAuth('governance:incident:kb'));
const canOperateDetail = computed(() => canAssign.value || canVerify.value || canResolve.value);
const canExploreMetadata = computed(() => hasAuth('metadata:catalog:list'));

const TIMELINE_ACTION_LABEL: Record<string, string> = {
  CREATE: '工单登记创建',
  ASSIGN: '派单指派',
  PROGRESS: '整改进度更新',
  SUBMIT_VERIFY: '提交待复测',
  VERIFY_PASS: '复测验真通过',
  VERIFY_FAIL: '复测未通过',
  RECURRENCE: '问题复发归并',
  RESOLVE: '人工验收关闭',
  FALSE_POSITIVE: '误报/豁免关闭',
  LINK_KB: '沉淀质量知识库',
  HANDOVER: '离岗责任交接'
};

const REASON_OPTIONS = [
  { label: '数据缺失', value: 'MISSING_DATA' },
  { label: '格式/码值不规范', value: 'FORMAT_ERROR' },
  { label: '重复入库', value: 'DUPLICATES' },
  { label: '结构/契约漂移', value: 'SCHEMA_DRIFT' },
  { label: '安全分级越权', value: 'SECURITY_VIOLATION' },
  { label: '源头系统故障', value: 'SOURCE_FAULT' },
  { label: '误报豁免', value: 'FALSE_POSITIVE' }
];

const REASON_LABEL_MAP: Record<string, string> = Object.fromEntries(REASON_OPTIONS.map(o => [o.value, o.label]));

const SOURCE_ROUTE_MAP: Record<string, { path: string; query?: Record<string, string>; perm: string; label: string }> =
  {
    DQC_RULE_FAIL: { path: '/governance/quality', perm: 'governance:quality:list', label: '前往质量检核中心' },
    STD_DIRTY_QUARANTINE: { path: '/standard/data-element', perm: 'standard:element:list', label: '前往标准贯标中心' },
    STD_NON_COMPLIANT: { path: '/standard/data-element', perm: 'standard:element:list', label: '前往标准贯标中心' },
    CLASSIFICATION_DRIFT: {
      path: '/governance/classification',
      query: { tab: 'schedule' },
      perm: 'governance:classification:list',
      label: '前往分级漂移台账'
    },
    LINEAGE_SECURITY_ALERT: {
      path: '/governance/lineage',
      query: { tab: 'alerts' },
      perm: 'governance:lineage:list',
      label: '前往血缘安全告警'
    },
    CATALOG_UPSTREAM_DRIFT: { path: '/catalog/governance', perm: 'governance:catalog:list', label: '前往目录治理中心' },
    PROFILE_ANOMALY: { path: '/metadata/explorer', perm: 'metadata:catalog:list', label: '前往资产探查详情' },
    INTEGRATION_PROC_FAULT: { path: '/ops/instances', perm: 'ops:task:list', label: '前往任务运维中心' },
    LIFECYCLE_CONTRACT_VIOLATION: {
      path: '/governance/lifecycle',
      query: { tab: 'storage' },
      perm: 'governance:lifecycle:list',
      label: '前往生命周期体检'
    },
    SERVICE_GRANT_COMPENSATION: { path: '/service/monitor', perm: 'service:api:list', label: '前往服务运行监控' }
  };

const sourceLabelMap: Record<string, string> = {
  DQC_RULE_FAIL: '数据质量不达标',
  STD_DIRTY_QUARANTINE: '标准脏码隔离',
  STD_NON_COMPLIANT: '贯标合规异常',
  CLASSIFICATION_DRIFT: '敏感分级漂移',
  LINEAGE_SECURITY_ALERT: '血缘安全越权',
  CATALOG_UPSTREAM_DRIFT: '目录上游漂移',
  PROFILE_ANOMALY: '探查波动异常',
  INTEGRATION_PROC_FAULT: '接入处理故障',
  LIFECYCLE_CONTRACT_VIOLATION: '生命周期/契约',
  SERVICE_GRANT_COMPENSATION: '服务授权补偿',
  MANUAL: '人工提单'
};

const stageMetaMap: Record<
  string,
  { label: string; type: 'error' | 'warning' | 'info' | 'primary' | 'success' | 'default' }
> = {
  TRIAGE: { label: '待分诊', type: 'error' },
  ASSIGNED: { label: '已派单', type: 'warning' },
  IN_PROGRESS: { label: '整改中', type: 'info' },
  PENDING_VERIFY: { label: '待复测', type: 'primary' },
  AUTO_RESOLVED: { label: '复测自动销单', type: 'success' },
  FIXED: { label: '人工验收关闭', type: 'success' },
  FALSE_POSITIVE: { label: '误报/豁免', type: 'default' }
};

const overview = ref<Api.GovernanceIncident.Overview | null>(null);
const loading = ref(false);
const syncing = ref(false);
const myTodoOnly = ref(false);
const stateFilter = ref<string>('ACTIVE');
const sourceFilter = ref<string | null>(null);
const sevFilter = ref<string | null>(null);
const keyword = ref('');
const rows = ref<Api.GovernanceIncident.Incident[]>([]);
const page = ref(1);
const total = ref(0);

// 责任人用户下拉列表（绑定 assigneeUserId + assigneeName，使「仅看指派给我的」准确生效）
const userOptions = ref<Array<{ label: string; value: CommonType.IdType; nickName: string }>>([]);

// 详情抽屉
const detailVisible = ref(false);
const detailLoading = ref(false);
const detail = ref<Api.GovernanceIncident.IncidentDetail | null>(null);
const actionLoading = ref(false);
const assignUserIdInput = ref<CommonType.IdType | null>(null);
const assignNameInput = ref('');
const fixPlanInput = ref('');
const reasonInput = ref('FORMAT_ERROR');
const commentInput = ref('');

// 人工提单弹窗
const createVisible = ref(false);
const creating = ref(false);
const createForm = ref({
  title: '',
  severity: 'P2',
  tableName: '',
  assigneeUserId: null as CommonType.IdType | null,
  assigneeName: '',
  description: '',
  fixPlan: ''
});

async function loadUsers() {
  try {
    const { data, error } = await fetchGetUserSelect();
    if (!error && Array.isArray(data)) {
      userOptions.value = data.map(u => {
        const display = u.nickName || u.userName;
        return {
          label: u.userName && u.nickName ? `${u.nickName} (${u.userName})` : display,
          value: u.userId,
          nickName: display
        };
      });
    }
  } catch {
    // 无系统用户列表权限时自动退化为自由输入
  }
}

function handleSelectAssignUser(val: CommonType.IdType | null) {
  assignUserIdInput.value = val;
  const hit = userOptions.value.find(u => String(u.value) === String(val));
  if (hit) assignNameInput.value = hit.nickName;
}

function handleSelectCreateUser(val: CommonType.IdType | null) {
  createForm.value.assigneeUserId = val;
  const hit = userOptions.value.find(u => String(u.value) === String(val));
  createForm.value.assigneeName = hit ? hit.nickName : '';
}

function getSourceJumpMeta(inc: Api.GovernanceIncident.Incident) {
  const cfg = SOURCE_ROUTE_MAP[inc.sourceType];
  if (!cfg || !hasAuth(cfg.perm)) return null;
  const q: Record<string, string> = { ...cfg.query };
  if (inc.sourceType === 'PROFILE_ANOMALY' && inc.tableId) {
    q.tableId = String(inc.tableId);
  }
  return { label: cfg.label, to: { path: cfg.path, query: q } };
}

async function loadAll() {
  loading.value = true;
  try {
    const [ovRes, pageRes] = await Promise.all([
      fetchGetIncidentOverview(),
      fetchGetIncidentPage({
        state: stateFilter.value || undefined,
        sourceType: sourceFilter.value || undefined,
        severity: sevFilter.value || undefined,
        myTodoOnly: myTodoOnly.value || undefined,
        keyword: keyword.value || undefined,
        pageNum: page.value,
        pageSize: 12
      })
    ]);
    if (!ovRes.error && ovRes.data) overview.value = ovRes.data;
    if (!pageRes.error && pageRes.data) {
      rows.value = pageRes.data.rows || [];
      total.value = Number(pageRes.data.total || 0);
    }
  } finally {
    loading.value = false;
  }
}

async function handleSyncSources() {
  syncing.value = true;
  try {
    const { data, error } = await fetchSyncAllGovernanceIssues();
    if (!error && data) {
      window.$message?.success(
        `全平台 9 源汇聚完成：扫描 ${data.scannedCount} 项，新开工单 ${data.createdCount} 张，归并去重 ${data.mergedCount} 项`
      );
      page.value = 1;
      await loadAll();
    }
  } finally {
    syncing.value = false;
  }
}

async function openDetail(incidentId: CommonType.IdType) {
  detailVisible.value = true;
  detailLoading.value = true;
  try {
    const { data, error } = await fetchGetIncidentDetail(incidentId);
    if (!error && data) {
      detail.value = data;
      assignUserIdInput.value = data.incident.assigneeUserId ?? null;
      assignNameInput.value = data.incident.assigneeName || '';
      fixPlanInput.value = data.incident.fixPlan || '';
      reasonInput.value = data.incident.failureReasonType || 'FORMAT_ERROR';
      commentInput.value = '';
    }
  } finally {
    detailLoading.value = false;
  }
}

async function handleCreateManual() {
  if (!createForm.value.title.trim()) {
    window.$message?.warning('请输入工单问题标题');
    return;
  }
  creating.value = true;
  try {
    const { error } = await fetchCreateManualIncident({
      sourceType: 'MANUAL',
      ...createForm.value
    });
    if (!error) {
      window.$message?.success('整改工单创建成功');
      createVisible.value = false;
      createForm.value = {
        title: '',
        severity: 'P2',
        tableName: '',
        assigneeUserId: null,
        assigneeName: '',
        description: '',
        fixPlan: ''
      };
      loadAll();
    }
  } finally {
    creating.value = false;
  }
}

async function handleAssign() {
  if (!detail.value || (!assignUserIdInput.value && !assignNameInput.value.trim())) {
    window.$message?.warning('请选择或填写指派责任人');
    return;
  }
  actionLoading.value = true;
  try {
    const { error } = await fetchAssignIncident(detail.value.incident.incidentId, {
      assigneeUserId: assignUserIdInput.value || undefined,
      assigneeName: assignNameInput.value.trim(),
      comment: commentInput.value
    });
    if (!error) {
      window.$message?.success('派单成功');
      await openDetail(detail.value.incident.incidentId);
      loadAll();
    }
  } finally {
    actionLoading.value = false;
  }
}

async function handleUpdateProgress(submitForVerify: boolean) {
  if (!detail.value) return;
  actionLoading.value = true;
  try {
    const { error } = await fetchUpdateIncidentProgress(
      detail.value.incident.incidentId,
      {
        failureReasonType: reasonInput.value,
        fixPlan: fixPlanInput.value,
        comment: commentInput.value
      },
      submitForVerify
    );
    if (!error) {
      window.$message?.success(submitForVerify ? '已提交整改并转入待复测' : '已更新整改进度');
      await openDetail(detail.value.incident.incidentId);
      loadAll();
    }
  } finally {
    actionLoading.value = false;
  }
}

async function handleVerifyAutoClose() {
  if (!detail.value) return;
  actionLoading.value = true;
  try {
    const { data, error } = await fetchVerifyIncidentAndClose(detail.value.incident.incidentId);
    if (!error && data) {
      if (data.passed) {
        window.$message?.success(data.message);
      } else {
        window.$message?.warning(data.message);
      }
      await openDetail(detail.value.incident.incidentId);
      loadAll();
    }
  } finally {
    actionLoading.value = false;
  }
}

async function handleResolveManual(isFalsePositive: boolean) {
  if (!detail.value) return;
  actionLoading.value = true;
  try {
    const req = isFalsePositive
      ? fetchMarkIncidentFalsePositive(detail.value.incident.incidentId, { comment: commentInput.value })
      : fetchResolveIncidentManual(detail.value.incident.incidentId, {
          failureReasonType: reasonInput.value,
          fixPlan: fixPlanInput.value,
          comment: commentInput.value
        });
    const { error } = await req;
    if (!error) {
      window.$message?.success(isFalsePositive ? '已标记误报豁免关闭' : '已验收关闭工单');
      await openDetail(detail.value.incident.incidentId);
      loadAll();
    }
  } finally {
    actionLoading.value = false;
  }
}

async function handlePromoteKb() {
  if (!detail.value) return;
  actionLoading.value = true;
  try {
    const { error } = await fetchPromoteIncidentToKb(detail.value.incident.incidentId);
    if (!error) {
      window.$message?.success('已一键沉淀至数据质量知识库');
      await openDetail(detail.value.incident.incidentId);
    }
  } finally {
    actionLoading.value = false;
  }
}

const columns: DataTableColumns<Api.GovernanceIncident.Incident> = [
  {
    title: '级别',
    key: 'severity',
    width: 68,
    render: row =>
      h(
        NTag,
        {
          size: 'small',
          bordered: false,
          type: row.severity === 'P0' || row.severity === 'P1' ? 'error' : row.severity === 'P2' ? 'warning' : 'info'
        },
        { default: () => row.severity }
      )
  },
  {
    title: '工单标题与受影响资产',
    key: 'title',
    minWidth: 260,
    render: row =>
      h('div', {}, [
        h(
          'button',
          {
            type: 'button',
            class:
              'cursor-pointer border-none bg-transparent p-0 text-left text-13px font-600 text-blue-600 hover:underline dark:text-sky-400',
            onClick: () => openDetail(row.incidentId)
          },
          row.title
        ),
        h(
          'div',
          { class: 'text-11px text-slate-400 tabular-nums' },
          `${row.incidentNo}${row.tableName ? ` · 表 ${row.tableName}` : ''}${row.recurrenceCount > 1 ? ` · 累计触发 ${row.recurrenceCount} 次` : ''}`
        )
      ])
  },
  {
    title: '问题来源',
    key: 'sourceType',
    width: 128,
    render: row =>
      h(NTag, { size: 'small', bordered: false }, { default: () => sourceLabelMap[row.sourceType] || row.sourceType })
  },
  {
    title: '状态 × 阶段',
    key: 'stage',
    width: 128,
    render: row => {
      const m = stageMetaMap[row.stage] || { label: row.stage, type: 'default' };
      return h(NTag, { size: 'small', bordered: false, type: m.type }, { default: () => m.label });
    }
  },
  {
    title: '处理责任人',
    key: 'assigneeName',
    width: 112,
    render: row => row.assigneeName || '待派单'
  },
  {
    title: 'SLA 截止',
    key: 'dueTime',
    width: 158,
    render: row => {
      const overdue = row.state === 'ACTIVE' && row.dueTime && new Date(row.dueTime).getTime() < Date.now();
      return h(
        'span',
        { class: overdue ? 'text-rose-600 font-600 tabular-nums' : 'text-slate-500 tabular-nums' },
        row.dueTime ? `${row.dueTime}${overdue ? ' (逾期)' : ''}` : '—'
      );
    }
  },
  {
    title: '操作',
    key: 'actions',
    width: 110,
    fixed: 'right',
    render: row =>
      h(
        NButton,
        { size: 'tiny', type: 'primary', quaternary: true, onClick: () => openDetail(row.incidentId) },
        { default: () => (row.state === 'ACTIVE' ? '处置/复测' : '查看归档') }
      )
  }
];

watch(
  () =>
    [
      route.query.incidentId,
      route.query.sourceType,
      route.query.tableName,
      route.query.keyword,
      route.query.myTodoOnly
    ] as const,
  ([incId, src, tbl, kw, todo]) => {
    let filterChanged = false;
    if (typeof src === 'string' && src && sourceFilter.value !== src) {
      sourceFilter.value = src;
      filterChanged = true;
    }
    const nextKw = (typeof kw === 'string' && kw) || (typeof tbl === 'string' && tbl) || '';
    if (nextKw && keyword.value !== nextKw) {
      keyword.value = nextKw;
      filterChanged = true;
    }
    if (todo === '1' || todo === 'true') {
      if (!myTodoOnly.value) {
        myTodoOnly.value = true;
        filterChanged = true;
      }
    }
    if (filterChanged) {
      page.value = 1;
      loadAll();
    }
    if (typeof incId === 'string' && incId) {
      openDetail(incId);
    }
  },
  { immediate: true }
);

onMounted(() => {
  loadUsers();
  loadAll();
});
</script>

<template>
  <NSpace vertical :size="16" class="min-h-full">
    <!-- 顶部标题栏 -->
    <div
      class="flex flex-wrap items-center justify-between gap-12px rd-12px border border-slate-200/75 bg-white px-20px py-14px dark:border-white/8 dark:bg-[#1c1c1e]"
    >
      <div>
        <div class="flex items-center gap-8px">
          <span class="text-17px text-slate-800 font-700 dark:text-slate-100">统一治理问题与整改工单中心</span>
          <NTag size="small" type="info" :bordered="false">9 源统一收敛</NTag>
          <NTag size="small" :bordered="false">复测验真自动销单</NTag>
        </div>
        <div class="mt-2px text-12px text-slate-500">
          收敛质量/脏码/贯标/分级漂移/血缘安全/目录/探查/接入处理/生命周期与授权异常 · 终态不可重开保 MTTA/MTTR 考核精准
        </div>
      </div>
      <NSpace :size="8">
        <NButton v-if="canSync" size="small" type="info" secondary :loading="syncing" @click="handleSyncSources">
          一键汇聚全平台 9 源问题
        </NButton>
        <NButton v-if="canEdit" size="small" type="primary" @click="createVisible = true">人工登记提单</NButton>
      </NSpace>
    </div>

    <!-- 5 维效能 KPI 条 -->
    <NGrid :x-gap="14" :y-gap="14" responsive="screen" item-responsive>
      <NGi span="12 m:4">
        <NCard
          :bordered="false"
          class="rd-12px border border-slate-200/75 dark:border-white/8"
          content-style="padding: 14px 16px"
        >
          <div class="text-12px text-slate-600 dark:text-slate-400">未结工单</div>
          <div class="mt-4px text-24px text-slate-800 font-700 tabular-nums dark:text-slate-100">
            {{ overview?.activeCount ?? 0 }}
          </div>
        </NCard>
      </NGi>
      <NGi span="12 m:5">
        <NCard
          :bordered="false"
          class="rd-12px border border-slate-200/75 dark:border-white/8"
          content-style="padding: 14px 16px"
        >
          <div class="text-12px text-slate-500">高危 P0/P1 · 逾期</div>
          <div class="mt-4px text-24px font-700 tabular-nums">
            <span
              :class="
                (overview?.highSeverityActiveCount ?? 0) > 0 ? 'text-rose-600' : 'text-slate-800 dark:text-slate-100'
              "
            >
              {{ overview?.highSeverityActiveCount ?? 0 }}
            </span>
            <span class="mx-6px text-14px text-slate-400">/</span>
            <span :class="(overview?.overdueActiveCount ?? 0) > 0 ? 'text-amber-600' : 'text-slate-500'">
              {{ overview?.overdueActiveCount ?? 0 }} 逾期
            </span>
          </div>
        </NCard>
      </NGi>
      <NGi span="12 m:5">
        <NCard
          :bordered="false"
          class="rd-12px border border-slate-200/75 dark:border-white/8"
          content-style="padding: 14px 16px"
        >
          <div class="text-12px text-slate-500">总闭环率 (自动销单)</div>
          <div class="mt-4px text-24px text-emerald-600 font-700 tabular-nums">
            {{
              overview?.closureRate !== null && overview?.closureRate !== undefined ? `${overview.closureRate}%` : '—'
            }}
            <span class="text-12px text-slate-400 font-400">({{ overview?.autoResolvedCount ?? 0 }} 自动)</span>
          </div>
        </NCard>
      </NGi>
      <NGi span="12 m:5">
        <NCard
          :bordered="false"
          class="rd-12px border border-slate-200/75 dark:border-white/8"
          content-style="padding: 14px 16px"
        >
          <div class="text-12px text-slate-500">平均首次响应 MTTA</div>
          <div class="mt-4px text-24px text-slate-800 font-700 tabular-nums dark:text-slate-100">
            {{
              overview?.avgMttaHours !== null && overview?.avgMttaHours !== undefined
                ? `${overview.avgMttaHours} h`
                : '—'
            }}
          </div>
        </NCard>
      </NGi>
      <NGi span="24 m:5">
        <NCard
          :bordered="false"
          class="rd-12px border border-slate-200/75 dark:border-white/8"
          content-style="padding: 14px 16px"
        >
          <div class="text-12px text-slate-500">平均修复关闭 MTTR</div>
          <div class="mt-4px text-24px text-blue-600 font-700 tabular-nums dark:text-sky-400">
            {{
              overview?.avgMttrHours !== null && overview?.avgMttrHours !== undefined
                ? `${overview.avgMttrHours} h`
                : '—'
            }}
          </div>
        </NCard>
      </NGi>
    </NGrid>

    <!-- 主工单台账卡片 -->
    <NCard :bordered="false" class="rd-12px border border-slate-200/75 dark:border-white/8">
      <div class="mb-14px flex flex-wrap items-center justify-between gap-10px">
        <div class="flex flex-wrap items-center gap-8px">
          <NRadioGroup
            v-model:value="stateFilter"
            size="small"
            @update:value="
              page = 1;
              loadAll();
            "
          >
            <NRadioButton value="ACTIVE">未结工单</NRadioButton>
            <NRadioButton value="RESOLVED">已闭环归档</NRadioButton>
            <NRadioButton value="">全部</NRadioButton>
          </NRadioGroup>

          <NSelect
            v-model:value="sourceFilter"
            size="small"
            clearable
            placeholder="问题来源"
            :options="Object.entries(sourceLabelMap).map(([value, label]) => ({ label, value }))"
            class="w-150px"
            @update:value="
              page = 1;
              loadAll();
            "
          />
          <NSelect
            v-model:value="sevFilter"
            size="small"
            clearable
            placeholder="严重级"
            :options="['P0', 'P1', 'P2', 'P3'].map(v => ({ label: v, value: v }))"
            class="w-95px"
            @update:value="
              page = 1;
              loadAll();
            "
          />
          <NInput
            v-model:value="keyword"
            size="small"
            clearable
            placeholder="搜索工单号/标题/表名..."
            class="w-200px"
            @keyup.enter="
              page = 1;
              loadAll();
            "
          />
        </div>

        <NSpace :size="10" align="center">
          <NCheckbox
            v-model:checked="myTodoOnly"
            @update:checked="
              page = 1;
              loadAll();
            "
          >
            仅看指派给我的
          </NCheckbox>
          <NButton size="small" quaternary @click="loadAll">刷新</NButton>
        </NSpace>
      </div>

      <NDataTable
        size="small"
        :loading="loading"
        :columns="columns"
        :data="rows"
        :scroll-x="960"
        :bordered="false"
        striped
      />
      <div class="mt-12px flex justify-end">
        <NPagination v-model:page="page" :item-count="total" :page-size="12" size="small" @update:page="loadAll" />
      </div>
    </NCard>

    <!-- 工单详情与一键复测闭环抽屉 -->
    <NDrawer v-model:show="detailVisible" width="min(740px, 92vw)">
      <NDrawerContent
        :title="detail ? `${detail.incident.incidentNo} · 整改闭环详情` : '工单详情'"
        closable
        :native-scrollbar="false"
      >
        <NSpin :show="detailLoading">
          <div v-if="detail" class="flex flex-col gap-14px">
            <div class="rd-8px bg-slate-50 p-14px dark:bg-white/4">
              <div class="flex flex-wrap items-center justify-between gap-8px">
                <div class="text-15px text-slate-800 font-700 dark:text-slate-100">{{ detail.incident.title }}</div>
                <NSpace :size="6">
                  <NTag
                    size="small"
                    :type="detail.incident.severity === 'P0' || detail.incident.severity === 'P1' ? 'error' : 'warning'"
                  >
                    {{ detail.incident.severity }}
                  </NTag>
                  <NTag size="small" :type="stageMetaMap[detail.incident.stage]?.type || 'default'">
                    {{ stageMetaMap[detail.incident.stage]?.label || detail.incident.stage }}
                  </NTag>
                </NSpace>
              </div>
              <div class="mt-8px text-12px text-slate-600 dark:text-slate-300">
                {{ detail.incident.description || '无补充说明' }}
              </div>
              <div
                class="mt-10px flex flex-wrap items-center justify-between gap-10px text-12px text-slate-600 tabular-nums dark:text-slate-400"
              >
                <div class="flex flex-wrap items-center gap-14px">
                  <span>来源：{{ sourceLabelMap[detail.incident.sourceType] || detail.incident.sourceType }}</span>
                  <span v-if="detail.incident.tableName">
                    受影响表：
                    <NButton
                      v-if="detail.incident.tableId && canExploreMetadata"
                      text
                      size="tiny"
                      type="primary"
                      @click="
                        router.push({
                          path: '/metadata/explorer',
                          query: { tableId: String(detail.incident.tableId) }
                        })
                      "
                    >
                      {{ detail.incident.tableName }}
                    </NButton>
                    <span v-else>{{ detail.incident.tableName }}</span>
                  </span>
                  <span>累计触发：{{ detail.incident.recurrenceCount }} 次</span>
                  <span>复测未通过：{{ detail.incident.verifyFailCount }} 次</span>
                </div>
                <NButton
                  v-if="getSourceJumpMeta(detail.incident)"
                  size="tiny"
                  type="info"
                  secondary
                  @click="router.push(getSourceJumpMeta(detail.incident)!.to)"
                >
                  溯源定位 →
                </NButton>
              </div>
            </div>

            <!-- 活动态操作面板（无操作权限时展示只读整改信息） -->
            <NCard
              v-if="detail.incident.state === 'ACTIVE' && canOperateDetail"
              size="small"
              title="整改处置与强制复测验真"
            >
              <NForm label-placement="left" label-width="92" size="small">
                <NFormItem label="指派责任人">
                  <div class="w-full flex gap-8px">
                    <NSelect
                      v-if="userOptions.length > 0"
                      :value="assignUserIdInput"
                      :options="userOptions"
                      filterable
                      clearable
                      placeholder="选择整改责任人（关联我的待办）"
                      @update:value="handleSelectAssignUser"
                    />
                    <NInput v-else v-model:value="assignNameInput" placeholder="输入整改责任人/单位" />
                    <NButton v-if="canAssign" size="small" secondary :loading="actionLoading" @click="handleAssign">
                      派单/改派
                    </NButton>
                  </div>
                </NFormItem>
                <NFormItem label="根因归类">
                  <NSelect v-model:value="reasonInput" :options="REASON_OPTIONS" />
                </NFormItem>
                <NFormItem label="整改方案">
                  <NInput
                    v-model:value="fixPlanInput"
                    type="textarea"
                    :rows="2"
                    placeholder="记录源头清洗、补录、归档或转码整改措施"
                  />
                </NFormItem>
                <NFormItem label="流转备注">
                  <NInput v-model:value="commentInput" placeholder="本次操作说明" />
                </NFormItem>
              </NForm>
              <NSpace :size="8" wrap>
                <NButton
                  v-if="canAssign"
                  size="small"
                  secondary
                  :loading="actionLoading"
                  @click="handleUpdateProgress(false)"
                >
                  保存整改进度
                </NButton>
                <NButton
                  v-if="canAssign"
                  size="small"
                  type="info"
                  secondary
                  :loading="actionLoading"
                  @click="handleUpdateProgress(true)"
                >
                  提交待复测
                </NButton>
                <NButton
                  v-if="canVerify && detail.incident.autoClosable === '1'"
                  size="small"
                  type="primary"
                  :loading="actionLoading"
                  @click="handleVerifyAutoClose"
                >
                  一键实时复测并自动销单
                </NButton>
                <NPopconfirm
                  v-if="canResolve"
                  positive-text="确认验收关闭"
                  negative-text="取消"
                  @positive-click="handleResolveManual(false)"
                >
                  <template #trigger>
                    <NButton size="small" type="success" secondary :loading="actionLoading">人工验收关闭</NButton>
                  </template>
                  确认问题已完成整改并人工验收关闭？终态关闭后不可重开。
                </NPopconfirm>
                <NPopconfirm
                  v-if="canResolve"
                  positive-text="确认误报豁免"
                  negative-text="取消"
                  @positive-click="handleResolveManual(true)"
                >
                  <template #trigger>
                    <NButton size="small" quaternary :loading="actionLoading">误报/豁免</NButton>
                  </template>
                  确认标记为误报/业务豁免并关闭工单？涉及安全红线项需由安全保密员确认。
                </NPopconfirm>
              </NSpace>
            </NCard>

            <NCard v-else-if="detail.incident.state === 'ACTIVE'" size="small" title="当前整改进展（只读视图）">
              <NDescriptions :column="2" label-placement="left" size="small">
                <NDescriptionsItem label="当前责任人">{{ detail.incident.assigneeName || '待派单' }}</NDescriptionsItem>
                <NDescriptionsItem label="根因归类">
                  {{ REASON_LABEL_MAP[detail.incident.failureReasonType || ''] || '待研判' }}
                </NDescriptionsItem>
                <NDescriptionsItem label="整改方案" :span="2">
                  {{ detail.incident.fixPlan || '尚未填写整改方案' }}
                </NDescriptionsItem>
              </NDescriptions>
            </NCard>

            <!-- 沉淀知识库入口 -->
            <div
              class="flex items-center justify-between rd-8px border border-slate-200/80 px-14px py-10px dark:border-white/10"
            >
              <span class="text-12px text-slate-600 dark:text-slate-400">
                {{
                  detail.incident.knowledgeId
                    ? `已关联质量知识库条目 #${detail.incident.knowledgeId}`
                    : '可将本次根因与治理经验一键沉淀至数据质量知识库'
                }}
              </span>
              <NButton
                v-if="canKb && !detail.incident.knowledgeId"
                size="tiny"
                type="info"
                secondary
                :loading="actionLoading"
                @click="handlePromoteKb"
              >
                一键沉淀知识库
              </NButton>
            </div>

            <!-- 全生命周期审计时间轴 -->
            <div>
              <div class="mb-10px text-13px text-slate-700 font-600 dark:text-slate-200">工单流转审计时间轴</div>
              <NTimeline>
                <NTimelineItem
                  v-for="lg in detail.logs"
                  :key="String(lg.logId)"
                  :type="
                    lg.actionType === 'VERIFY_PASS' || lg.actionType === 'RESOLVE'
                      ? 'success'
                      : lg.actionType === 'VERIFY_FAIL'
                        ? 'error'
                        : 'info'
                  "
                  :title="`${TIMELINE_ACTION_LABEL[lg.actionType] || lg.actionType} · ${lg.operatorName || '系统自动'}`"
                  :content="lg.comment"
                  :time="lg.createTime"
                />
              </NTimeline>
            </div>
          </div>
        </NSpin>
      </NDrawerContent>
    </NDrawer>

    <!-- 人工登记提单弹窗 -->
    <NModal v-model:show="createVisible" preset="card" title="人工登记治理整改工单" class="w-560px">
      <NForm label-placement="left" label-width="95" size="small">
        <NFormItem label="问题标题" required>
          <NInput v-model:value="createForm.title" placeholder="简洁描述发现的治理问题" />
        </NFormItem>
        <NFormItem label="严重级别">
          <NRadioGroup v-model:value="createForm.severity">
            <NRadio value="P0">P0 红线</NRadio>
            <NRadio value="P1">P1 高危</NRadio>
            <NRadio value="P2">P2 中危</NRadio>
            <NRadio value="P3">P3 一般</NRadio>
          </NRadioGroup>
        </NFormItem>
        <NFormItem label="关联表名">
          <NInput v-model:value="createForm.tableName" placeholder="如 人口基础信息表" />
        </NFormItem>
        <NFormItem label="指派责任人">
          <NSelect
            v-if="userOptions.length > 0"
            :value="createForm.assigneeUserId"
            :options="userOptions"
            filterable
            clearable
            placeholder="可选：直接选择整改责任人"
            @update:value="handleSelectCreateUser"
          />
          <NInput v-else v-model:value="createForm.assigneeName" placeholder="可选：直接指定整改责任人" />
        </NFormItem>
        <NFormItem label="问题描述">
          <NInput v-model:value="createForm.description" type="textarea" :rows="3" />
        </NFormItem>
        <NFormItem label="建议方案">
          <NInput v-model:value="createForm.fixPlan" type="textarea" :rows="2" />
        </NFormItem>
      </NForm>
      <template #footer>
        <div class="flex justify-end gap-8px">
          <NButton size="small" @click="createVisible = false">取消</NButton>
          <NButton size="small" type="primary" :loading="creating" @click="handleCreateManual">确认提单</NButton>
        </div>
      </template>
    </NModal>
  </NSpace>
</template>
