<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue';
import { useRoute } from 'vue-router';
import {
  fetchAutoGradeTables,
  fetchGetAssetTagList,
  fetchGetClassificationOverview,
  fetchGetClassificationValidators,
  fetchGetDataCategoryList,
  fetchGetSecurityLevelList
} from '@/service/api/governance';
import { fetchTreeDatasources } from '@/service/api/metadata';
import { useAuth } from '@/hooks/business/auth';
import AssetGradingTab from './modules/asset-grading-tab.vue';
import BatchScanModal from './modules/batch-scan-modal.vue';
import CategoryTagTab from './modules/category-tag-tab.vue';
import LevelRuleTab from './modules/level-rule-tab.vue';
import RecognitionReviewTab from './modules/recognition-review-tab.vue';
import ScheduleDriftTab from './modules/schedule-drift-tab.vue';

defineOptions({ name: 'GovernanceClassification' });

const route = useRoute();
const { hasAuth } = useAuth();

const canScan = computed(() => hasAuth('governance:classification:manage') || hasAuth('metadata:classification:scan'));
const canAutoGrade = computed(
  () =>
    hasAuth('governance:classification:grade') ||
    hasAuth('governance:classification:manage') ||
    hasAuth('metadata:classification:review')
);

const activeTab = ref<'ledger' | 'review' | 'category' | 'rules' | 'schedule'>('ledger');
const selectedLevelFilter = ref<string | null>(null);
const batchScanVisible = ref(false);
const autoGrading = ref(false);
const refreshTick = ref(0);

const overview = ref<Api.GovernanceClassification.OverviewStats | null>(null);
const datasourceList = ref<Api.Metadata.CatalogTreeNode[]>([]);
const securityLevels = ref<Api.GovernanceClassification.SecurityLevel[]>([]);
const categories = ref<Api.GovernanceClassification.DataCategory[]>([]);
const tags = ref<Api.GovernanceClassification.AssetTag[]>([]);
const validators = ref<Api.Metadata.EntityValidatorMeta[]>([]);

async function loadSharedContext() {
  const [ovRes, dsRes, lvRes, catRes, tagRes, valRes] = await Promise.all([
    fetchGetClassificationOverview(),
    fetchTreeDatasources(),
    fetchGetSecurityLevelList(),
    fetchGetDataCategoryList({ enabled: '1' }),
    fetchGetAssetTagList(),
    fetchGetClassificationValidators()
  ]);
  if (!ovRes.error && ovRes.data) overview.value = ovRes.data;
  if (!dsRes.error && dsRes.data) datasourceList.value = dsRes.data;
  if (!lvRes.error && lvRes.data) securityLevels.value = lvRes.data;
  if (!catRes.error && catRes.data) categories.value = catRes.data;
  if (!tagRes.error && tagRes.data) tags.value = tagRes.data;
  if (!valRes.error && valRes.data) validators.value = valRes.data;
}

function handleGlobalRefresh() {
  loadSharedContext();
  refreshTick.value += 1;
}

function handleSelectLevelPill(levelId: CommonType.IdType) {
  const target = String(levelId);
  selectedLevelFilter.value = selectedLevelFilter.value === target ? null : target;
  activeTab.value = 'ledger';
}

async function handleGlobalAutoGrade() {
  autoGrading.value = true;
  try {
    const { data, error } = await fetchAutoGradeTables({ forceOverrideLocked: false });
    if (!error && data) {
      window.$message?.success(
        `全量自动定级完成：共评估 ${data.evaluatedCount ?? 0} 张表，更新 ${data.updatedCount ?? 0} 张，级别跃升 ${data.escalatedCount ?? 0} 张`
      );
      handleGlobalRefresh();
    }
  } finally {
    autoGrading.value = false;
  }
}

watch(
  () => route.query.tab,
  rawTab => {
    const qTab = String(rawTab || '');
    if (['ledger', 'review', 'category', 'rules', 'schedule'].includes(qTab)) {
      activeTab.value = qTab as typeof activeTab.value;
    }
  },
  { immediate: true }
);

onMounted(() => {
  loadSharedContext();
});
</script>

<template>
  <div class="min-h-600px flex-col-stretch gap-12px">
    <!-- 顶部标题与全局动作栏 -->
    <NCard size="small" :bordered="false" class="card-wrapper" content-class="!p-14px">
      <div class="flex flex-wrap items-center justify-between gap-10px">
        <div>
          <div class="text-16px font-700">数据分类分级治理中心</div>
          <div class="mt-2px text-12px text-slate-500 dark:text-slate-400">
            统一承接多级业务分类目录、双轨安全级别体系、表级自动定级与规模跃升、行级动态定级、敏感字段自动识别与漂移监测闭环
          </div>
        </div>
        <div class="flex items-center gap-8px">
          <NButton v-if="canScan" size="small" type="info" secondary @click="batchScanVisible = true">
            发起敏感字段扫描
          </NButton>
          <NButton
            v-if="canAutoGrade"
            size="small"
            type="primary"
            :loading="autoGrading"
            @click="handleGlobalAutoGrade"
          >
            全量自动定级
          </NButton>
          <NButton size="small" @click="handleGlobalRefresh">刷新</NButton>
        </div>
      </div>

      <!-- 6 项核心治理态势 KPI（1366px 紧凑压缩，首屏直见台账） -->
      <NGrid :cols="6" :x-gap="8" :y-gap="8" responsive="screen" item-responsive class="mt-10px">
        <NGridItem span="3 m:2 l:1">
          <div class="rd-8px bg-slate-50 px-10px py-6px dark:bg-white/5">
            <div class="text-11px text-slate-600 dark:text-slate-400">纳管资产表</div>
            <div class="mt-2px text-18px font-700 tabular-nums">{{ overview?.totalTables ?? 0 }}</div>
          </div>
        </NGridItem>
        <NGridItem span="3 m:2 l:1">
          <div class="rd-8px bg-slate-50 px-10px py-6px dark:bg-white/5">
            <div class="text-11px text-slate-600 dark:text-slate-400">已定级覆盖率</div>
            <div class="mt-2px text-18px text-primary font-700 tabular-nums">{{ overview?.coverageRate ?? 0 }}%</div>
          </div>
        </NGridItem>
        <NGridItem span="3 m:2 l:1">
          <div class="rd-8px bg-orange-50/70 px-10px py-6px dark:bg-orange-500/10">
            <div class="text-11px text-orange-700 dark:text-orange-300">重要数据 (L4)</div>
            <div class="mt-2px text-18px text-orange-600 font-700 tabular-nums dark:text-orange-400">
              {{ overview?.importantCount ?? 0 }}
            </div>
          </div>
        </NGridItem>
        <NGridItem span="3 m:2 l:1">
          <div class="rd-8px bg-rose-50/70 px-10px py-6px dark:bg-rose-500/10">
            <div class="text-11px text-rose-700 dark:text-rose-300">核心数据 (L5)</div>
            <div class="mt-2px text-18px text-rose-600 font-700 tabular-nums dark:text-rose-400">
              {{ overview?.coreCount ?? 0 }}
            </div>
          </div>
        </NGridItem>
        <NGridItem span="3 m:2 l:1">
          <div
            class="cursor-pointer rd-8px bg-amber-50/70 px-10px py-6px hover:bg-amber-100/70 dark:bg-amber-500/10"
            @click="activeTab = 'review'"
          >
            <div class="text-11px text-amber-700 dark:text-amber-300">待审敏感建议</div>
            <div class="mt-2px text-18px text-amber-600 font-700 tabular-nums dark:text-amber-400">
              {{ overview?.pendingReviewCount ?? 0 }}
            </div>
          </div>
        </NGridItem>
        <NGridItem span="3 m:2 l:1">
          <div
            class="cursor-pointer rd-8px bg-slate-50 px-10px py-6px hover:bg-slate-100 dark:bg-white/5"
            @click="activeTab = 'schedule'"
          >
            <div class="text-11px text-slate-600 dark:text-slate-400">待处置漂移告警</div>
            <div
              class="mt-2px text-18px font-700 tabular-nums"
              :class="
                (overview?.openDriftCount ?? 0) > 0
                  ? 'text-rose-600 dark:text-rose-400'
                  : 'text-emerald-600 dark:text-emerald-400'
              "
            >
              {{ overview?.openDriftCount ?? 0 }}
            </div>
          </div>
        </NGridItem>
      </NGrid>

      <!-- 安全级别分布胶囊条（点击可快速按密级筛选台账） -->
      <div v-if="overview?.levelDistribution?.length" class="mt-8px flex flex-wrap items-center gap-6px text-12px">
        <span class="text-slate-500 dark:text-slate-400">安全级别分布：</span>
        <button
          v-for="item in overview.levelDistribution"
          :key="String(item.levelId)"
          type="button"
          class="inline-flex cursor-pointer items-center gap-5px rd-full border px-8px py-2px text-11px font-500 tabular-nums transition-all"
          :style="{
            backgroundColor: `${item.colorHex}18`,
            color: item.colorHex,
            borderColor: selectedLevelFilter === String(item.levelId) ? item.colorHex : 'transparent'
          }"
          @click="handleSelectLevelPill(item.levelId)"
        >
          <span class="h-6px w-6px rd-full" :style="{ backgroundColor: item.colorHex }" />
          {{ item.levelCode }} {{ item.levelName }} · {{ item.tableCount }}
        </button>
      </div>
    </NCard>

    <!-- 主工作台 5 标签页 -->
    <NCard size="small" :bordered="false" class="card-wrapper flex-1" content-class="!p-14px">
      <NTabs v-model:value="activeTab" type="line" animated>
        <NTabPane name="ledger" tab="资产定级台账">
          <AssetGradingTab
            :datasource-list="datasourceList"
            :security-levels="securityLevels"
            :categories="categories"
            :tags="tags"
            :selected-level-id="selectedLevelFilter"
            :refresh-tick="refreshTick"
            @changed="handleGlobalRefresh"
          />
        </NTabPane>

        <NTabPane name="review" tab="敏感识别与审核">
          <RecognitionReviewTab
            :datasource-list="datasourceList"
            :refresh-tick="refreshTick"
            @changed="handleGlobalRefresh"
            @open-scan="batchScanVisible = true"
          />
        </NTabPane>

        <NTabPane name="category" tab="业务分类目录与标签">
          <CategoryTagTab
            :security-levels="securityLevels"
            :tags="tags"
            :refresh-tick="refreshTick"
            @changed="handleGlobalRefresh"
          />
        </NTabPane>

        <NTabPane name="rules" tab="安全级别与定级规则">
          <LevelRuleTab
            :security-levels="securityLevels"
            :validators="validators"
            :refresh-tick="refreshTick"
            @changed="handleGlobalRefresh"
          />
        </NTabPane>

        <NTabPane name="schedule" tab="定时巡检与漂移监测">
          <ScheduleDriftTab
            :datasource-list="datasourceList"
            :refresh-tick="refreshTick"
            @changed="handleGlobalRefresh"
          />
        </NTabPane>
      </NTabs>
    </NCard>

    <BatchScanModal
      v-model:visible="batchScanVisible"
      :datasource-list="datasourceList"
      @scanned="handleGlobalRefresh"
    />
  </div>
</template>
