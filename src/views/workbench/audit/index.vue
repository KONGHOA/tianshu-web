<script setup lang="ts">
import { computed, h, onMounted, ref } from 'vue';
import { NButton, NTag, useMessage } from 'naive-ui';
import type { DataTableColumns } from 'naive-ui';
import hljs from 'highlight.js/lib/core';
import sqlLang from 'highlight.js/lib/languages/sql';
import {
  downloadWorkbenchAuditFile,
  fetchWorkbenchAiAuditPage,
  fetchWorkbenchAuditPage
} from '@/service/api/workbench';
import { useAuth } from '@/hooks/business/auth';

defineOptions({
  name: 'WorkbenchSqlAudit'
});

hljs.registerLanguage('sql', sqlLang);

const message = useMessage();
const { hasAuth } = useAuth();
const canExportAudit = computed(() => hasAuth('workbench:audit:export'));
const canViewAiAudit = computed(() => hasAuth('workbench:ai:audit:list'));

const activeAuditTab = ref<'sql' | 'ai'>('sql');

// 内网 AI 副驾审计状态
const aiLoading = ref(false);
const aiDays = ref(30);
const aiOperatorName = ref('');
const aiTaskMode = ref<string | null>(null);
const aiExecStatus = ref<string | null>(null);
const aiKeyword = ref('');
const aiPage = ref(1);
const aiAuditData = ref<Api.Workbench.AiAuditPageResp | null>(null);
const aiDetailVisible = ref(false);
const aiDetailRow = ref<Api.Workbench.AiAuditLog | null>(null);

const aiTaskModeLabelMap: Record<string, string> = {
  NL2SQL: '自然语言生成',
  EXPLAIN: '解释 SQL',
  OPTIMIZE: '性能优化',
  FIX: '报错修复',
  CONVERT: '方言互转'
};

const loading = ref(false);
const exporting = ref(false);
const days = ref(30);
const operatorName = ref('');
const actionType = ref<string | null>(null);
const execStatus = ref<string | null>(null);
const clientIp = ref('');
const keyword = ref('');
const page = ref(1);
const auditData = ref<Api.Workbench.AuditOverviewResp | null>(null);

const detailVisible = ref(false);
const detailRow = ref<Api.Workbench.SqlAuditLog | null>(null);

const actionLabelMap: Record<string, string> = {
  QUERY: '即席查询',
  EXPLAIN: '执行计划',
  EXPORT: '离线导出',
  DDL_EXEC: '贯标建表/改表',
  DML_EXEC: '受控行内改数',
  IMPORT_EXEC: '批量质检导入'
};

const statusMetaMap: Record<string, { label: string; type: 'success' | 'error' | 'warning' }> = {
  SUCCESS: { label: '成功', type: 'success' },
  BLOCKED: { label: '安全拦截', type: 'error' },
  FAILED: { label: '执行失败', type: 'error' },
  CANCELLED: { label: '已取消', type: 'warning' }
};

const exportOptions = [
  { label: '导出 CSV (.csv)', key: 'CSV' },
  { label: '导出 Excel (.xlsx)', key: 'XLSX' },
  { label: '导出 JSON (.json)', key: 'JSON' }
];

const successRate = computed(() => {
  const tot = auditData.value?.totalCount || 0;
  if (!tot) return '—';
  return `${(((auditData.value?.successCount || 0) * 100) / tot).toFixed(1)}%`;
});

async function loadAudit() {
  loading.value = true;
  try {
    const { data, error } = await fetchWorkbenchAuditPage({
      operatorName: operatorName.value.trim() || undefined,
      actionType: actionType.value,
      execStatus: execStatus.value,
      clientIp: clientIp.value.trim() || undefined,
      keyword: keyword.value.trim() || undefined,
      days: days.value,
      pageNum: page.value,
      pageSize: 15
    });
    if (!error && data) {
      auditData.value = data;
    }
  } finally {
    loading.value = false;
  }
}

async function handleExport(fmt: string) {
  exporting.value = true;
  try {
    await downloadWorkbenchAuditFile(
      {
        operatorName: operatorName.value.trim() || undefined,
        actionType: actionType.value,
        execStatus: execStatus.value,
        clientIp: clientIp.value.trim() || undefined,
        keyword: keyword.value.trim() || undefined,
        days: days.value
      },
      fmt as 'CSV' | 'XLSX' | 'JSON'
    );
    message.success(`已触发 ${fmt} 格式 SQL 安全审计日志导出`);
  } catch (e: any) {
    message.error(e?.message || '审计日志导出失败');
  } finally {
    exporting.value = false;
  }
}

const columns: DataTableColumns<Api.Workbench.SqlAuditLog> = [
  {
    title: '① 操作者 / 部门',
    key: 'operatorName',
    width: 140,
    render: r =>
      h('div', {}, [
        h('div', { class: 'text-12px font-600' }, r.operatorName || '—'),
        h('div', { class: 'truncate text-11px text-slate-500 dark:text-slate-400' }, r.deptName || '—')
      ])
  },
  { title: '② 执行时间', key: 'execTime', width: 160 },
  {
    title: '③ 数据源与命中表',
    key: 'dsName',
    width: 185,
    ellipsis: { tooltip: true },
    render: r =>
      h('div', {}, [
        h('div', { class: 'text-12px font-500' }, r.dsName || '—'),
        h('div', { class: 'truncate text-11px text-slate-500 dark:text-slate-400' }, r.hitTables || '无实体表')
      ])
  },
  {
    title: '④ 操作类型',
    key: 'actionType',
    width: 92,
    render: r =>
      h(
        NTag,
        { size: 'tiny', bordered: false, type: r.actionType === 'EXPORT' ? 'warning' : 'info' },
        () => actionLabelMap[r.actionType] || r.actionType
      )
  },
  {
    title: '⑤ 安全脱敏与推导拦截',
    key: 'security',
    width: 180,
    render: r =>
      h('div', { class: 'flex flex-wrap items-center gap-4px' }, [
        r.maxSensitivityLevel
          ? h(NTag, { size: 'tiny', bordered: false, type: 'info' }, () => r.maxSensitivityLevel)
          : null,
        r.maskedColCount > 0
          ? h(NTag, { size: 'tiny', bordered: false, type: 'warning' }, () => `脱敏${r.maskedColCount}列`)
          : null,
        r.prunedColCount > 0
          ? h(NTag, { size: 'tiny', bordered: false, type: 'error' }, () => `裁剪${r.prunedColCount}列`)
          : null,
        !r.maxSensitivityLevel && r.maskedColCount === 0 && r.prunedColCount === 0
          ? h('span', { class: 'text-11px text-slate-500 dark:text-slate-400' }, '常规')
          : null
      ])
  },
  {
    title: '⑥ 来源 IP / 地域',
    key: 'clientIp',
    width: 150,
    render: r =>
      h('div', { class: 'text-11px tabular-nums' }, [
        h('div', {}, r.clientIp || '—'),
        h('div', { class: 'text-slate-500 dark:text-slate-400' }, r.clientLocation || '—')
      ])
  },
  {
    title: '⑦ 行数 / 耗时',
    key: 'rowCount',
    width: 112,
    align: 'right',
    render: r => `${r.rowCount ?? 0}行 · ${r.durationMs ?? 0}ms`
  },
  {
    title: '⑧ 结果',
    key: 'execStatus',
    width: 96,
    render: r => {
      const m = statusMetaMap[r.execStatus] || { label: r.execStatus, type: 'warning' as const };
      return h(NTag, { size: 'tiny', bordered: false, type: m.type }, () => m.label);
    }
  },
  {
    title: '操作',
    key: 'actions',
    width: 82,
    fixed: 'right',
    render: r =>
      h(
        NButton,
        {
          size: 'tiny',
          type: 'primary',
          quaternary: true,
          onClick: () => {
            detailRow.value = r;
            detailVisible.value = true;
          }
        },
        () => 'SQL详情'
      )
  }
];

async function loadAiAudit() {
  if (!canViewAiAudit.value) return;
  aiLoading.value = true;
  try {
    const { data, error } = await fetchWorkbenchAiAuditPage({
      operatorName: aiOperatorName.value.trim() || undefined,
      taskMode: aiTaskMode.value,
      execStatus: aiExecStatus.value,
      keyword: aiKeyword.value.trim() || undefined,
      days: aiDays.value,
      pageNum: aiPage.value,
      pageSize: 15
    });
    if (!error && data) {
      aiAuditData.value = data;
    }
  } finally {
    aiLoading.value = false;
  }
}

const aiColumns: DataTableColumns<Api.Workbench.AiAuditLog> = [
  {
    title: '操作者 / 部门',
    key: 'operatorName',
    width: 136,
    render: r =>
      h('div', {}, [
        h('div', { class: 'text-12px font-600' }, r.operatorName || '—'),
        h('div', { class: 'truncate text-11px text-slate-500 dark:text-slate-400' }, r.deptName || '—')
      ])
  },
  { title: '交互时间', key: 'createTime', width: 158 },
  {
    title: '模型与引擎',
    key: 'modelName',
    width: 180,
    ellipsis: { tooltip: true },
    render: r =>
      h('div', {}, [
        h('div', { class: 'truncate text-12px font-500' }, r.modelName || '—'),
        h(NTag, { size: 'tiny', bordered: false, type: r.execMode === 'REMOTE_LLM' ? 'primary' : 'info' }, () =>
          r.execMode === 'REMOTE_LLM' ? '内网大模型' : '离线语义引擎'
        )
      ])
  },
  {
    title: '任务模式',
    key: 'taskMode',
    width: 102,
    render: r =>
      h(NTag, { size: 'tiny', bordered: false, type: 'info' }, () => aiTaskModeLabelMap[r.taskMode] || r.taskMode)
  },
  {
    title: '脱敏提问摘要',
    key: 'promptMasked',
    minWidth: 200,
    ellipsis: { tooltip: true },
    render: r => r.promptMasked || '—'
  },
  {
    title: '只读安检',
    key: 'sqlReadonlyPassed',
    width: 96,
    render: r =>
      h(NTag, { size: 'tiny', bordered: false, type: r.sqlReadonlyPassed === '1' ? 'success' : 'error' }, () =>
        r.sqlReadonlyPassed === '1' ? '只读通过' : '安全拦截'
      )
  },
  {
    title: '耗时 / 状态',
    key: 'execStatus',
    width: 120,
    render: r => {
      const m = statusMetaMap[r.execStatus] || { label: r.execStatus, type: 'warning' as const };
      return h('div', { class: 'flex items-center gap-4px' }, [
        h(NTag, { size: 'tiny', bordered: false, type: m.type }, () => m.label),
        h('span', { class: 'text-11px text-slate-500 tabular-nums dark:text-slate-400' }, `${r.durationMs ?? 0}ms`)
      ]);
    }
  },
  {
    title: '操作',
    key: 'actions',
    width: 78,
    fixed: 'right',
    render: r =>
      h(
        NButton,
        {
          size: 'tiny',
          type: 'primary',
          quaternary: true,
          onClick: () => {
            aiDetailRow.value = r;
            aiDetailVisible.value = true;
          }
        },
        () => '详情'
      )
  }
];

onMounted(() => {
  loadAudit();
});
</script>

<template>
  <div class="min-h-full flex flex-col gap-14px">
    <div
      class="flex flex-wrap items-center justify-between gap-12px rd-12px border border-slate-200/75 bg-white px-18px py-12px dark:border-white/8 dark:bg-[#1c1c1e]"
    >
      <div>
        <div class="flex items-center gap-8px">
          <span class="text-16px text-slate-900 font-600 dark:text-slate-100">工作台八维 SQL 安全审计中心</span>
          <NTag size="small" :bordered="false" type="info">只追加防篡改</NTag>
        </div>
        <div class="mt-2px text-12px text-slate-500 dark:text-slate-400">
          全量追踪即席查询、执行计划、安全越权拦截与离线导出行为，内置敏感字面量脱敏与 SHA-256 语句摘要
        </div>
      </div>
      <div class="flex items-center gap-8px">
        <NRadioGroup
          v-if="canViewAiAudit"
          v-model:value="activeAuditTab"
          size="small"
          @update:value="v => v === 'ai' && !aiAuditData && loadAiAudit()"
        >
          <NRadioButton value="sql">SQL 执行审计</NRadioButton>
          <NRadioButton value="ai">内网 AI 副驾审计</NRadioButton>
        </NRadioGroup>
        <NDropdown
          v-if="canExportAudit && activeAuditTab === 'sql'"
          trigger="click"
          :options="exportOptions"
          @select="handleExport"
        >
          <NButton size="small" type="primary" secondary :loading="exporting">导出审计台账</NButton>
        </NDropdown>
      </div>
    </div>

    <template v-if="activeAuditTab === 'sql'">
      <!-- 5 维核心审计态势 -->
      <NGrid :x-gap="14" :y-gap="14" responsive="screen" item-responsive>
        <NGi span="12 m:5">
          <div class="rd-12px border border-slate-200/75 bg-white p-14px dark:border-white/8 dark:bg-[#1c1c1e]">
            <div class="text-12px text-slate-600 dark:text-slate-400">近 {{ days }} 天执行总量</div>
            <div class="mt-6px text-24px text-slate-900 font-700 tabular-nums dark:text-slate-100">
              {{ auditData?.totalCount ?? 0 }}
            </div>
          </div>
        </NGi>
        <NGi span="12 m:5">
          <div class="rd-12px border border-slate-200/75 bg-white p-14px dark:border-white/8 dark:bg-[#1c1c1e]">
            <div class="text-12px text-slate-600 dark:text-slate-400">合规通过率</div>
            <div class="mt-6px text-24px text-blue-600 font-700 tabular-nums dark:text-sky-400">{{ successRate }}</div>
          </div>
        </NGi>
        <NGi span="12 m:5">
          <div class="rd-12px border border-slate-200/75 bg-white p-14px dark:border-white/8 dark:bg-[#1c1c1e]">
            <div class="text-12px text-slate-600 dark:text-slate-400">高危安全拦截</div>
            <div
              class="mt-6px text-24px font-700 tabular-nums"
              :class="
                (auditData?.blockedCount || 0) > 0
                  ? 'text-rose-600 dark:text-rose-400'
                  : 'text-slate-900 dark:text-slate-100'
              "
            >
              {{ auditData?.blockedCount ?? 0 }}
            </div>
          </div>
        </NGi>
        <NGi span="12 m:4">
          <div class="rd-12px border border-slate-200/75 bg-white p-14px dark:border-white/8 dark:bg-[#1c1c1e]">
            <div class="text-12px text-slate-600 dark:text-slate-400">离线导出次数</div>
            <div class="mt-6px text-24px text-amber-600 font-700 tabular-nums dark:text-amber-400">
              {{ auditData?.exportCount ?? 0 }}
            </div>
          </div>
        </NGi>
        <NGi span="24 m:5">
          <div class="rd-12px border border-slate-200/75 bg-white p-14px dark:border-white/8 dark:bg-[#1c1c1e]">
            <div class="text-12px text-slate-600 dark:text-slate-400">活跃人员 / 平均耗时</div>
            <div class="mt-6px text-24px text-slate-900 font-700 tabular-nums dark:text-slate-100">
              {{ auditData?.operatorCount ?? 0 }}
              <span class="text-13px text-slate-500 font-400 dark:text-slate-400">
                人 · {{ auditData?.avgDurationMs ?? 0 }}ms
              </span>
            </div>
          </div>
        </NGi>
      </NGrid>

      <!-- 审计明细表 -->
      <NCard :bordered="false" class="rd-12px border border-slate-200/75 dark:border-white/8">
        <div class="mb-12px flex flex-wrap items-center justify-between gap-8px">
          <NRadioGroup
            v-model:value="days"
            size="small"
            @update:value="
              page = 1;
              loadAudit();
            "
          >
            <NRadioButton :value="7">近7天</NRadioButton>
            <NRadioButton :value="30">近30天</NRadioButton>
            <NRadioButton :value="90">近90天</NRadioButton>
          </NRadioGroup>

          <div class="flex flex-wrap items-center gap-8px">
            <NInput
              v-model:value="operatorName"
              size="small"
              clearable
              placeholder="操作者账号"
              class="!w-116px"
              @keyup.enter="
                page = 1;
                loadAudit();
              "
            />
            <NSelect
              v-model:value="actionType"
              size="small"
              clearable
              placeholder="操作类型"
              class="!w-108px"
              :options="[
                { label: '即席查询', value: 'QUERY' },
                { label: '执行计划', value: 'EXPLAIN' },
                { label: '离线导出', value: 'EXPORT' }
              ]"
              @update:value="
                page = 1;
                loadAudit();
              "
            />
            <NSelect
              v-model:value="execStatus"
              size="small"
              clearable
              placeholder="执行结果"
              class="!w-108px"
              :options="[
                { label: '成功', value: 'SUCCESS' },
                { label: '安全拦截', value: 'BLOCKED' },
                { label: '执行失败', value: 'FAILED' },
                { label: '已取消', value: 'CANCELLED' }
              ]"
              @update:value="
                page = 1;
                loadAudit();
              "
            />
            <NInput
              v-model:value="clientIp"
              size="small"
              clearable
              placeholder="来源 IP"
              class="!w-118px"
              @keyup.enter="
                page = 1;
                loadAudit();
              "
            />
            <NInput
              v-model:value="keyword"
              size="small"
              clearable
              placeholder="SQL / 表名关键字"
              class="!w-150px"
              @keyup.enter="
                page = 1;
                loadAudit();
              "
            />
            <NButton
              size="small"
              type="primary"
              secondary
              @click="
                page = 1;
                loadAudit();
              "
            >
              查询
            </NButton>
          </div>
        </div>

        <NDataTable
          size="small"
          striped
          :loading="loading"
          :bordered="false"
          :columns="columns"
          :data="auditData?.rows || []"
          :scroll-x="1200"
          remote
          :pagination="{
            page,
            pageSize: 15,
            itemCount: auditData?.total || 0,
            onUpdatePage: p => {
              page = p;
              loadAudit();
            }
          }"
        />
      </NCard>

      <!-- SQL 审计详情抽屉 -->
      <NDrawer v-model:show="detailVisible" width="min(680px, 92vw)">
        <NDrawerContent title="SQL 安全审计追踪详情" closable :native-scrollbar="false">
          <div v-if="detailRow" class="flex flex-col gap-12px">
            <NDescriptions :column="2" label-placement="left" bordered size="small">
              <NDescriptionsItem label="追踪号">{{ detailRow.queryId }}</NDescriptionsItem>
              <NDescriptionsItem label="操作者">
                {{ detailRow.operatorName }} ({{ detailRow.deptName || '—' }})
              </NDescriptionsItem>
              <NDescriptionsItem label="数据源">{{ detailRow.dsName || '—' }}</NDescriptionsItem>
              <NDescriptionsItem label="命中表">{{ detailRow.hitTables || '—' }}</NDescriptionsItem>
              <NDescriptionsItem label="来源终端">
                {{ detailRow.clientIp }} · {{ detailRow.clientLocation }}
              </NDescriptionsItem>
              <NDescriptionsItem label="执行结果">
                {{ statusMetaMap[detailRow.execStatus]?.label || detailRow.execStatus }} ({{ detailRow.durationMs }}ms /
                {{ detailRow.rowCount }}行)
              </NDescriptionsItem>
              <NDescriptionsItem label="SQL 哈希" :span="2">
                <span class="break-all text-11px font-mono">{{ detailRow.sqlHash }}</span>
              </NDescriptionsItem>
              <NDescriptionsItem v-if="detailRow.errorMsg" label="拦截/异常说明" :span="2">
                <span class="text-rose-600 dark:text-rose-400">{{ detailRow.errorMsg }}</span>
              </NDescriptionsItem>
            </NDescriptions>
            <div>
              <div class="mb-6px text-12px font-600">脱敏留痕 SQL 正文</div>
              <div class="rd-8px border border-slate-200/80 p-10px dark:border-white/10">
                <NCode :code="detailRow.sqlText || ''" language="sql" :hljs="hljs" word-wrap />
              </div>
            </div>
          </div>
        </NDrawerContent>
      </NDrawer>
    </template>

    <!-- 内网 AI 副驾安全审计台账 -->
    <template v-else-if="canViewAiAudit">
      <NGrid :x-gap="14" :y-gap="14" responsive="screen" item-responsive>
        <NGi span="12 m:5">
          <div class="rd-12px border border-slate-200/75 bg-white p-14px dark:border-white/8 dark:bg-[#1c1c1e]">
            <div class="text-12px text-slate-600 dark:text-slate-400">近 {{ aiDays }} 天 AI 交互总量</div>
            <div class="mt-6px text-24px text-slate-900 font-700 tabular-nums dark:text-slate-100">
              {{ aiAuditData?.totalCount ?? 0 }}
            </div>
          </div>
        </NGi>
        <NGi span="12 m:5">
          <div class="rd-12px border border-slate-200/75 bg-white p-14px dark:border-white/8 dark:bg-[#1c1c1e]">
            <div class="text-12px text-slate-600 dark:text-slate-400">合规完成次数</div>
            <div class="mt-6px text-24px text-emerald-600 font-700 tabular-nums dark:text-emerald-400">
              {{ aiAuditData?.successCount ?? 0 }}
            </div>
          </div>
        </NGi>
        <NGi span="12 m:5">
          <div class="rd-12px border border-slate-200/75 bg-white p-14px dark:border-white/8 dark:bg-[#1c1c1e]">
            <div class="text-12px text-slate-600 dark:text-slate-400">安全拦截次数</div>
            <div class="mt-6px text-24px text-rose-600 font-700 tabular-nums dark:text-rose-400">
              {{ aiAuditData?.blockedCount ?? 0 }}
            </div>
          </div>
        </NGi>
        <NGi span="12 m:4">
          <div class="rd-12px border border-slate-200/75 bg-white p-14px dark:border-white/8 dark:bg-[#1c1c1e]">
            <div class="text-12px text-slate-600 dark:text-slate-400">内网大模型调用</div>
            <div class="mt-6px text-24px text-blue-600 font-700 tabular-nums dark:text-sky-400">
              {{ aiAuditData?.remoteLlmCount ?? 0 }}
            </div>
          </div>
        </NGi>
        <NGi span="24 m:5">
          <div class="rd-12px border border-slate-200/75 bg-white p-14px dark:border-white/8 dark:bg-[#1c1c1e]">
            <div class="text-12px text-slate-600 dark:text-slate-400">离线语义引擎调用</div>
            <div class="mt-6px text-24px text-slate-900 font-700 tabular-nums dark:text-slate-100">
              {{ aiAuditData?.offlineEngineCount ?? 0 }}
            </div>
          </div>
        </NGi>
      </NGrid>

      <NCard :bordered="false" class="rd-12px border border-slate-200/75 dark:border-white/8">
        <div class="mb-12px flex flex-wrap items-center justify-between gap-8px">
          <NRadioGroup
            v-model:value="aiDays"
            size="small"
            @update:value="
              aiPage = 1;
              loadAiAudit();
            "
          >
            <NRadioButton :value="7">近7天</NRadioButton>
            <NRadioButton :value="30">近30天</NRadioButton>
            <NRadioButton :value="90">近90天</NRadioButton>
          </NRadioGroup>

          <div class="flex flex-wrap items-center gap-8px">
            <NInput
              v-model:value="aiOperatorName"
              size="small"
              clearable
              placeholder="操作者账号"
              class="!w-116px"
              @keyup.enter="
                aiPage = 1;
                loadAiAudit();
              "
            />
            <NSelect
              v-model:value="aiTaskMode"
              size="small"
              clearable
              placeholder="任务模式"
              class="!w-120px"
              :options="[
                { label: '自然语言生成', value: 'NL2SQL' },
                { label: '解释 SQL', value: 'EXPLAIN' },
                { label: '性能优化', value: 'OPTIMIZE' },
                { label: '报错修复', value: 'FIX' },
                { label: '方言互转', value: 'CONVERT' }
              ]"
              @update:value="
                aiPage = 1;
                loadAiAudit();
              "
            />
            <NSelect
              v-model:value="aiExecStatus"
              size="small"
              clearable
              placeholder="执行状态"
              class="!w-108px"
              :options="[
                { label: '成功', value: 'SUCCESS' },
                { label: '安全拦截', value: 'BLOCKED' },
                { label: '失败', value: 'FAILED' }
              ]"
              @update:value="
                aiPage = 1;
                loadAiAudit();
              "
            />
            <NInput
              v-model:value="aiKeyword"
              size="small"
              clearable
              placeholder="脱敏提示词 / SQL / 模型"
              class="!w-168px"
              @keyup.enter="
                aiPage = 1;
                loadAiAudit();
              "
            />
            <NButton
              size="small"
              type="primary"
              secondary
              @click="
                aiPage = 1;
                loadAiAudit();
              "
            >
              查询
            </NButton>
          </div>
        </div>

        <NDataTable
          size="small"
          striped
          :loading="aiLoading"
          :bordered="false"
          :columns="aiColumns"
          :data="aiAuditData?.rows || []"
          :scroll-x="1100"
          remote
          :pagination="{
            page: aiPage,
            pageSize: 15,
            itemCount: aiAuditData?.total || 0,
            onUpdatePage: p => {
              aiPage = p;
              loadAiAudit();
            }
          }"
        />
      </NCard>

      <NDrawer v-model:show="aiDetailVisible" width="min(680px, 92vw)">
        <NDrawerContent title="内网 AI 副驾审计追踪详情" closable :native-scrollbar="false">
          <div v-if="aiDetailRow" class="flex flex-col gap-12px">
            <NDescriptions :column="2" label-placement="left" bordered size="small">
              <NDescriptionsItem label="操作者">
                {{ aiDetailRow.operatorName }} ({{ aiDetailRow.deptName || '—' }})
              </NDescriptionsItem>
              <NDescriptionsItem label="来源 IP">{{ aiDetailRow.clientIp || '—' }}</NDescriptionsItem>
              <NDescriptionsItem label="数据源">{{ aiDetailRow.dsName || '—' }}</NDescriptionsItem>
              <NDescriptionsItem label="调用模型">{{ aiDetailRow.modelName || '—' }}</NDescriptionsItem>
              <NDescriptionsItem label="任务模式">
                {{ aiTaskModeLabelMap[aiDetailRow.taskMode] || aiDetailRow.taskMode }}
              </NDescriptionsItem>
              <NDescriptionsItem label="耗时 / Token">
                {{ aiDetailRow.durationMs }}ms · {{ aiDetailRow.promptTokens }}/{{ aiDetailRow.completionTokens }}
              </NDescriptionsItem>
              <NDescriptionsItem label="零样本上下文摘要" :span="2">
                <span class="break-all text-11px font-mono">{{ aiDetailRow.schemaSummary || '—' }}</span>
              </NDescriptionsItem>
              <NDescriptionsItem label="脱敏提问输入" :span="2">
                <span class="whitespace-pre-wrap text-12px">{{ aiDetailRow.promptMasked || '—' }}</span>
              </NDescriptionsItem>
              <NDescriptionsItem v-if="aiDetailRow.errorMsg" label="拦截/异常说明" :span="2">
                <span class="text-rose-600 dark:text-rose-400">{{ aiDetailRow.errorMsg }}</span>
              </NDescriptionsItem>
            </NDescriptions>
            <div v-if="aiDetailRow.generatedSql">
              <div class="mb-6px text-12px font-600">AI 生成候选 SQL（须人工确认执行）</div>
              <div class="rd-8px border border-slate-200/80 p-10px dark:border-white/10">
                <NCode :code="aiDetailRow.generatedSql" language="sql" :hljs="hljs" word-wrap />
              </div>
            </div>
            <div v-if="aiDetailRow.explanation">
              <div class="mb-6px text-12px font-600">AI 中文解读与建议</div>
              <div class="whitespace-pre-wrap rd-8px bg-slate-50 p-10px text-12px dark:bg-white/4">
                {{ aiDetailRow.explanation }}
              </div>
            </div>
          </div>
        </NDrawerContent>
      </NDrawer>
    </template>
  </div>
</template>
