<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { useRoute } from 'vue-router';
import { useAuth } from '@/hooks/business/auth';
import HealthScorecardTab from './modules/health-scorecard-tab.vue';
import OpsMonitorTab from './modules/ops-monitor-tab.vue';
import OpsReportTab from './modules/ops-report-tab.vue';
import OpsAuditTab from './modules/ops-audit-tab.vue';

defineOptions({
  name: 'GovernanceOverviewPage'
});

type OverviewTab = 'health' | 'ops' | 'report' | 'audit';

const route = useRoute();
const { hasAuth } = useAuth();
const canViewAudit = computed(() => hasAuth('governance:overview:audit'));
const activeTab = ref<OverviewTab>('health');

watch(
  () => [route.query.tab, canViewAudit.value] as const,
  ([rawTab, auditAllowed]) => {
    const t = String(rawTab || '').toLowerCase();
    if (t === 'ops' || t === 'report' || t === 'health') {
      activeTab.value = t;
    } else if (t === 'audit' && auditAllowed) {
      activeTab.value = 'audit';
    } else if (activeTab.value === 'audit' && !auditAllowed) {
      activeTab.value = 'health';
    }
  },
  { immediate: true }
);
</script>

<template>
  <div class="min-h-full flex flex-col gap-14px">
    <!-- 顶部克制导航栏：一屏回答全平台治理健康态与 233 运维态势 -->
    <div
      class="flex flex-wrap items-center justify-between gap-12px rd-12px border border-slate-200/75 bg-white px-18px py-12px dark:border-white/8 dark:bg-[#1c1c1e]"
    >
      <div class="flex items-center gap-10px">
        <div
          class="flex-center h-34px w-34px rd-10px bg-blue-600/10 text-blue-600 dark:bg-blue-500/20 dark:text-sky-300"
        >
          <SvgIcon icon="carbon:dashboard-reference" class="text-20px" />
        </div>
        <div>
          <div class="flex items-center gap-8px">
            <span class="text-16px text-slate-900 font-600 dark:text-slate-100">治理全景与体检中心</span>
            <NTag size="small" :bordered="false" type="info">治理健康评估</NTag>
          </div>
          <div class="mt-2px text-12px text-slate-500 dark:text-slate-400">
            五维健康记分卡 · 单位红黑榜 · 全链路运维监控 · 运维统计报表与八维审计
          </div>
        </div>
      </div>

      <NRadioGroup v-model:value="activeTab" size="small">
        <NRadioButton value="health">五维健康体检</NRadioButton>
        <NRadioButton value="ops">数据运维监控</NRadioButton>
        <NRadioButton value="report">运维统计报表</NRadioButton>
        <NRadioButton v-if="canViewAudit" value="audit">八维运维审计</NRadioButton>
      </NRadioGroup>
    </div>

    <HealthScorecardTab v-if="activeTab === 'health'" />
    <OpsMonitorTab v-else-if="activeTab === 'ops'" />
    <OpsReportTab v-else-if="activeTab === 'report'" />
    <OpsAuditTab v-else-if="canViewAudit" />
  </div>
</template>
