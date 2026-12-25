<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import {
  fetchBatchCommitDeriveDqcRules,
  fetchGetDqcOverview,
  fetchGetDqcSubjectProfile,
  fetchGetDqcTemplates
} from '@/service/api/governance';
import { fetchTreeDatasources } from '@/service/api/metadata';
import { useAuth } from '@/hooks/business/auth';
import QualityOverviewTab from './modules/quality-overview-tab.vue';
import SuiteRuleTab from './modules/suite-rule-tab.vue';
import ExecutionReportTab from './modules/execution-report-tab.vue';
import KnowledgeBaseTab from './modules/knowledge-base-tab.vue';

defineOptions({ name: 'GovernanceQuality' });

const { hasAuth } = useAuth();
const canEdit = computed(() => hasAuth('governance:quality:edit'));
const canRun = computed(() => hasAuth('governance:quality:run'));
const canDerive = computed(() => hasAuth('governance:quality:derive'));
const canSample = computed(() => hasAuth('governance:quality:sample'));
const canReport = computed(() => hasAuth('governance:quality:report'));
const canKb = computed(() => hasAuth('governance:quality:kb'));
const canRemove = computed(() => hasAuth('governance:quality:remove'));

const activeTab = ref<'overview' | 'suites' | 'executions' | 'knowledge'>('overview');
const trendDays = ref(14);
const overview = ref<Api.GovernanceQuality.Overview | null>(null);
const subjectProfile = ref<Api.GovernanceQuality.SubjectProfile | null>(null);
const batchDeriving = ref(false);
const datasources = ref<Api.Metadata.CatalogTreeNode[]>([]);
const templates = ref<Api.GovernanceQuality.RuleTemplate[]>([]);
const inspectTableId = ref<CommonType.IdType | null>(null);

const suiteTabRef = ref<InstanceType<typeof SuiteRuleTab> | null>(null);
const execTabRef = ref<InstanceType<typeof ExecutionReportTab> | null>(null);

async function loadSharedContext() {
  const [ovRes, dsRes, tplRes, profileRes] = await Promise.all([
    fetchGetDqcOverview(trendDays.value),
    fetchTreeDatasources(),
    fetchGetDqcTemplates(),
    fetchGetDqcSubjectProfile()
  ]);
  if (!ovRes.error && ovRes.data) overview.value = ovRes.data;
  if (!dsRes.error && dsRes.data) datasources.value = dsRes.data;
  if (!tplRes.error && tplRes.data) templates.value = tplRes.data;
  if (!profileRes.error && profileRes.data) subjectProfile.value = profileRes.data;
}

async function handleBatchDeriveUnguardedCatalogs() {
  batchDeriving.value = true;
  try {
    const { data, error } = await fetchBatchCommitDeriveDqcRules({});
    if (!error && data) {
      if (data.processedTables === 0) {
        window.$message?.info(data.message || '所有已上架目录表均已建立质量检查集');
      } else {
        window.$message?.success(
          `目录级批量派生完成：覆盖 ${data.processedTables} 张表，新增 ${data.createdRules} 条可执行规则`
        );
      }
      await loadSharedContext();
    }
  } finally {
    batchDeriving.value = false;
  }
}

function handleDaysChange(days: number) {
  trendDays.value = days;
  loadSharedContext();
}

function handleInspectTable(tableId: CommonType.IdType) {
  inspectTableId.value = tableId;
  activeTab.value = 'suites';
}

function handleViewExecution(execId: CommonType.IdType) {
  activeTab.value = 'executions';
  setTimeout(() => {
    execTabRef.value?.reload();
    execTabRef.value?.openExecutionDetail(execId);
  }, 100);
}

function openQuickDerive() {
  activeTab.value = 'suites';
  setTimeout(() => suiteTabRef.value?.openDeriveModal(), 80);
}

function openQuickCreateSuite() {
  activeTab.value = 'suites';
  setTimeout(() => suiteTabRef.value?.openCreateSuite(), 80);
}

onMounted(() => {
  loadSharedContext();
});
</script>

<template>
  <NSpace vertical :size="16" class="min-h-full">
    <!-- 顶部工作台标题栏 -->
    <div
      class="flex flex-wrap items-center justify-between gap-12px rd-12px border border-slate-200/75 bg-white px-20px py-14px dark:border-white/8 dark:bg-[#1c1c1e]"
    >
      <div>
        <div class="flex items-center gap-8px">
          <span class="text-17px text-slate-800 font-700 dark:text-slate-100">数据质量管理中心</span>
          <NTag size="small" type="info" :bordered="false">数据质量管控</NTag>
          <NTag size="small" :bordered="false">单趟聚合下推引擎</NTag>
        </div>
        <div class="mt-2px text-12px text-slate-500">
          六维十一项检核 · 标准/目录一键派生 · 双轨报告 · 脱敏样例定时销毁
        </div>
      </div>

      <NSpace :size="8" align="center" wrap>
        <span
          v-if="subjectProfile"
          class="inline-flex items-center gap-6px rd-full border px-10px py-3px text-12px font-500"
          :class="
            subjectProfile.vendorRestricted
              ? 'border-amber-300/80 bg-amber-50 text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/15 dark:text-amber-300'
              : 'border-emerald-300/80 bg-emerald-50 text-emerald-700 dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-300'
          "
        >
          <span
            class="h-6px w-6px rd-full"
            :class="subjectProfile.vendorRestricted ? 'bg-amber-500' : 'bg-emerald-500'"
          />
          {{ subjectProfile.guardSummary }}
        </span>
        <NButton size="small" quaternary @click="loadSharedContext">刷新</NButton>
        <NPopconfirm v-if="canDerive" @positive-click="handleBatchDeriveUnguardedCatalogs">
          <template #trigger>
            <NButton size="small" secondary :loading="batchDeriving">批量补齐目录护栏</NButton>
          </template>
          将为全部已上架且尚未配置基础检查集的数据资源目录表自动生成检查集与标准派生规则，是否继续？
        </NPopconfirm>
        <NButton v-if="canDerive" size="small" type="info" secondary @click="openQuickDerive">一键标准派生</NButton>
        <NButton v-if="canEdit" size="small" type="primary" @click="openQuickCreateSuite">新建检查集</NButton>
      </NSpace>
    </div>

    <!-- 5 维核心 KPI 摘要条（遵循 Quiet / Wordless / Honest 原则） -->
    <NGrid :x-gap="14" :y-gap="14" responsive="screen" item-responsive>
      <NGi span="12 m:4">
        <NCard
          :bordered="false"
          class="rd-12px border border-slate-200/75 dark:border-white/8"
          content-style="padding: 14px 16px"
        >
          <div class="text-12px text-slate-500">全局质量分</div>
          <div class="mt-4px flex items-baseline gap-8px">
            <span
              class="text-24px font-700 tabular-nums"
              :class="
                overview?.globalScore === null || overview?.globalScore === undefined
                  ? 'text-slate-400'
                  : Number(overview.globalScore) < 80
                    ? 'text-rose-600'
                    : 'text-slate-800 dark:text-slate-100'
              "
            >
              {{
                overview?.globalScore !== null && overview?.globalScore !== undefined
                  ? Number(overview.globalScore).toFixed(1)
                  : '—'
              }}
            </span>
            <span
              v-if="overview?.scoreDelta !== null && overview?.scoreDelta !== undefined"
              class="text-12px tabular-nums"
              :class="Number(overview.scoreDelta) >= 0 ? 'text-emerald-600' : 'text-rose-600'"
            >
              {{ Number(overview.scoreDelta) >= 0 ? '+' : '' }}{{ Number(overview.scoreDelta).toFixed(1) }} 较昨日
            </span>
            <span v-else-if="overview?.latestScoreDate" class="text-11.5px text-slate-400 tabular-nums">
              评估于 {{ overview.latestScoreDate }}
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
          <div class="text-12px text-slate-500">质量检查集 (定时/总计)</div>
          <div class="mt-4px text-24px text-slate-800 font-700 tabular-nums dark:text-slate-100">
            {{ overview?.activeSuites ?? 0 }}
            <span class="text-14px text-slate-400 font-400">/ {{ overview?.totalSuites ?? 0 }}</span>
          </div>
        </NCard>
      </NGi>

      <NGi span="12 m:5">
        <NCard
          :bordered="false"
          class="rd-12px border border-slate-200/75 dark:border-white/8"
          content-style="padding: 14px 16px"
        >
          <div class="text-12px text-slate-500">可执行规则 (标准派生)</div>
          <div class="mt-4px text-24px text-slate-800 font-700 tabular-nums dark:text-slate-100">
            {{ overview?.enabledRules ?? 0 }}
            <span class="text-13px text-blue-600 font-500">({{ overview?.stdDerivedRules ?? 0 }} 派生)</span>
          </div>
        </NCard>
      </NGi>

      <NGi span="12 m:5">
        <NCard
          :bordered="false"
          class="rd-12px border border-slate-200/75 dark:border-white/8"
          content-style="padding: 14px 16px"
        >
          <div class="text-12px text-slate-500">今日执行 / 不达标规则</div>
          <div class="mt-4px text-24px font-700 tabular-nums">
            <span class="text-slate-800 dark:text-slate-100">{{ overview?.todayExecCount ?? 0 }}</span>
            <span class="mx-4px text-14px text-slate-400">/</span>
            <span :class="(overview?.todayFailedRules ?? 0) > 0 ? 'text-rose-600' : 'text-emerald-600'">
              {{ overview?.todayFailedRules ?? 0 }}
            </span>
          </div>
        </NCard>
      </NGi>

      <NGi span="24 m:5">
        <NCard
          :bordered="false"
          class="rd-12px border border-slate-200/75 dark:border-white/8"
          content-style="padding: 14px 16px"
        >
          <div class="text-12px text-slate-500">待销毁脱敏样例 / 知识库</div>
          <div class="mt-4px text-24px font-700 tabular-nums">
            <span
              :class="
                (overview?.unpurgedSampleCount ?? 0) > 0 ? 'text-amber-600' : 'text-slate-800 dark:text-slate-100'
              "
            >
              {{ overview?.unpurgedSampleCount ?? 0 }}
            </span>
            <span class="mx-4px text-14px text-slate-400">/</span>
            <span class="text-slate-700 dark:text-slate-200">{{ overview?.knowledgeCount ?? 0 }}</span>
          </div>
        </NCard>
      </NGi>
    </NGrid>

    <!-- 四大核心业务页签 -->
    <NTabs v-model:value="activeTab" type="segment" animated>
      <NTabPane name="overview" tab="质量总览与双轨监控">
        <QualityOverviewTab
          :overview="overview"
          :days="trendDays"
          @update:days="handleDaysChange"
          @inspect-table="handleInspectTable"
        />
      </NTabPane>

      <NTabPane name="suites" tab="检查集与规则工作台">
        <SuiteRuleTab
          ref="suiteTabRef"
          :datasources="datasources"
          :templates="templates"
          :can-edit="canEdit"
          :can-run="canRun"
          :can-derive="canDerive"
          :can-remove="canRemove"
          :initial-table-id="inspectTableId"
          @changed="loadSharedContext"
          @view-execution="handleViewExecution"
        />
      </NTabPane>

      <NTabPane name="executions" tab="执行报告与样本溯源">
        <ExecutionReportTab
          ref="execTabRef"
          :can-sample="canSample"
          :can-report="canReport"
          @changed="loadSharedContext"
        />
      </NTabPane>

      <NTabPane name="knowledge" tab="数据质量知识库">
        <KnowledgeBaseTab :can-manage="canKb" />
      </NTabPane>
    </NTabs>
  </NSpace>
</template>
