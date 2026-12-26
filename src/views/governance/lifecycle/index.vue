<script setup lang="ts">
import { computed, nextTick, onMounted, ref, watch } from 'vue';
import { useRoute } from 'vue-router';
import { fetchGetLifecycleOverview } from '@/service/api/governance';
import { fetchTreeDatasources } from '@/service/api/metadata';
import { useAuth } from '@/hooks/business/auth';
import StorageZombieTab from './modules/storage-zombie-tab.vue';
import DataContractTab from './modules/data-contract-tab.vue';
import ComplianceFormTab from './modules/compliance-form-tab.vue';

defineOptions({ name: 'GovernanceLifecycle' });

const route = useRoute();
const { hasAuth } = useAuth();
const canScan = computed(() => hasAuth('governance:lifecycle:scan'));
const canTicket = computed(() => hasAuth('governance:lifecycle:ticket'));
const canContract = computed(() => hasAuth('governance:lifecycle:contract'));
const canForm = computed(() => hasAuth('governance:lifecycle:form'));
const canSubmit = computed(() => hasAuth('governance:lifecycle:submit'));
const canRemove = computed(() => hasAuth('governance:lifecycle:remove'));

const activeTab = ref<'storage' | 'contracts' | 'forms'>('storage');
const quickFindingType = ref<string | null>(null);
const overview = ref<Api.GovernanceLifecycle.Overview | null>(null);
const datasources = ref<Api.Metadata.CatalogTreeNode[]>([]);
const zombieTabRef = ref<InstanceType<typeof StorageZombieTab> | null>(null);

function formatBytes(bytes?: number | null) {
  if (!bytes || bytes <= 0) return '0 B';
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

async function loadShared() {
  const [ovRes, dsRes] = await Promise.all([fetchGetLifecycleOverview(), fetchTreeDatasources()]);
  if (!ovRes.error && ovRes.data) overview.value = ovRes.data;
  if (!dsRes.error && dsRes.data) datasources.value = dsRes.data;
}

async function triggerFullInspect() {
  activeTab.value = 'storage';
  await nextTick();
  zombieTabRef.value?.handleRunInspect();
}

function jumpFindingFilter(findingType: string | null) {
  activeTab.value = 'storage';
  quickFindingType.value = findingType;
}

watch(
  () => [route.query.tab, route.query.findingType] as const,
  ([rawTab, rawFinding]) => {
    const t = String(rawTab || '').toLowerCase();
    if (t === 'storage' || t === 'contracts' || t === 'forms') {
      activeTab.value = t;
    }
    if (typeof rawFinding === 'string' && rawFinding) {
      activeTab.value = 'storage';
      quickFindingType.value = rawFinding;
    }
  },
  { immediate: true }
);

onMounted(() => {
  loadShared();
});
</script>

<template>
  <NSpace vertical :size="16" class="min-h-full">
    <div
      class="flex flex-wrap items-center justify-between gap-12px rd-12px border border-slate-200/75 bg-white px-20px py-14px dark:border-white/8 dark:bg-[#1c1c1e]"
    >
      <div>
        <div class="flex items-center gap-8px">
          <span class="text-17px text-slate-800 font-700 dark:text-slate-100">数据生命周期与合规治理中心</span>
          <NTag size="small" type="info" :bordered="false">四源交叉僵尸表</NTag>
          <NTag size="small" :bordered="false">轻量契约 · 合规填报</NTag>
        </div>
        <div class="mt-2px text-12px text-slate-500">
          数据活表率监控 · 留存期合规 · 归档下线全工单化（严禁直删物理表）· 四维数据契约 · 动态批量填报
        </div>
      </div>
      <NSpace :size="8">
        <NButton size="small" quaternary @click="loadShared">刷新</NButton>
        <NButton v-if="canScan" size="small" type="primary" @click="triggerFullInspect">立即全量体检</NButton>
      </NSpace>
    </div>

    <!-- 5 维核心 KPI 摘要条（点击卡片可直达对应异常类型筛选） -->
    <NGrid :x-gap="14" :y-gap="14" responsive="screen" item-responsive>
      <NGi span="12 m:4">
        <NCard
          :bordered="false"
          class="cursor-pointer rd-12px border border-slate-200/75 transition-colors hover:border-blue-400/60 dark:border-white/8"
          content-style="padding: 14px 16px"
          @click="jumpFindingFilter('INACTIVE_CYCLE')"
        >
          <div class="text-12px text-slate-600 dark:text-slate-400">活表率（2周期内更新）</div>
          <div class="mt-4px text-24px text-blue-600 font-700 tabular-nums dark:text-sky-400">
            {{
              overview?.activeTableRate !== null && overview?.activeTableRate !== undefined
                ? `${overview.activeTableRate}%`
                : '—'
            }}
          </div>
        </NCard>
      </NGi>
      <NGi span="12 m:5">
        <NCard
          :bordered="false"
          class="cursor-pointer rd-12px border border-slate-200/75 transition-colors hover:border-rose-400/60 dark:border-white/8"
          content-style="padding: 14px 16px"
          @click="jumpFindingFilter('ZOMBIE_TABLE')"
        >
          <div class="text-12px text-slate-600 dark:text-slate-400">僵尸表 / 超期留存表</div>
          <div class="mt-4px text-24px font-700 tabular-nums">
            <span
              :class="
                (overview?.zombieCount ?? 0) > 0
                  ? 'text-rose-600 dark:text-rose-400'
                  : 'text-slate-800 dark:text-slate-100'
              "
            >
              {{ overview?.zombieCount ?? 0 }}
            </span>
            <span class="mx-6px text-14px text-slate-400">/</span>
            <span
              :class="
                (overview?.overdueCount ?? 0) > 0
                  ? 'text-amber-600 dark:text-amber-400'
                  : 'text-slate-500 dark:text-slate-400'
              "
            >
              {{ overview?.overdueCount ?? 0 }}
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
          <div class="text-12px text-slate-600 dark:text-slate-400">可释放冷存储估算</div>
          <div class="mt-4px text-24px text-slate-800 font-700 tabular-nums dark:text-slate-100">
            {{ formatBytes(overview?.reclaimableBytes) }}
          </div>
        </NCard>
      </NGi>
      <NGi span="12 m:5">
        <NCard
          :bordered="false"
          class="cursor-pointer rd-12px border border-slate-200/75 transition-colors hover:border-amber-400/60 dark:border-white/8"
          content-style="padding: 14px 16px"
          @click="jumpFindingFilter('UNOWNED_TABLE')"
        >
          <div class="text-12px text-slate-600 dark:text-slate-400">空表 / 无主表</div>
          <div class="mt-4px text-24px text-slate-800 font-700 tabular-nums dark:text-slate-100">
            {{ overview?.emptyCount ?? 0 }}
            <span class="mx-4px text-14px text-slate-400">/</span>
            {{ overview?.unownedCount ?? 0 }}
          </div>
        </NCard>
      </NGi>
      <NGi span="24 m:5">
        <NCard
          :bordered="false"
          class="cursor-pointer rd-12px border border-slate-200/75 transition-colors hover:border-blue-400/60 dark:border-white/8"
          content-style="padding: 14px 16px"
          @click="jumpFindingFilter('NO_COMMENT_TABLE')"
        >
          <div class="text-12px text-slate-600 dark:text-slate-400">无注释表 / 待处理总项</div>
          <div class="mt-4px text-24px text-slate-800 font-700 tabular-nums dark:text-slate-100">
            {{ overview?.noCommentCount ?? 0 }}
            <span class="mx-4px text-14px text-slate-400">/</span>
            {{ overview?.openFindings ?? 0 }}
          </div>
        </NCard>
      </NGi>
    </NGrid>

    <NTabs v-model:value="activeTab" type="segment" animated>
      <NTabPane name="storage" tab="存储与四源僵尸表体检">
        <StorageZombieTab
          ref="zombieTabRef"
          :datasources="datasources"
          :can-scan="canScan"
          :can-ticket="canTicket"
          :external-finding-type="quickFindingType"
          @changed="loadShared"
        />
      </NTabPane>
      <NTabPane name="contracts" tab="轻量数据契约">
        <DataContractTab :datasources="datasources" :can-manage="canContract" :can-remove="canRemove" />
      </NTabPane>
      <NTabPane name="forms" tab="合规治理填报单">
        <ComplianceFormTab
          :datasources="datasources"
          :can-manage="canForm"
          :can-submit="canSubmit"
          :can-remove="canRemove"
        />
      </NTabPane>
    </NTabs>
  </NSpace>
</template>
