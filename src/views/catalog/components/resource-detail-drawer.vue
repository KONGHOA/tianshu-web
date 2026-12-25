<script setup lang="tsx">
import { computed, ref, watch } from 'vue';
import { useRouter } from 'vue-router';
import { NTag } from 'naive-ui';
import type { DataTableColumns } from 'naive-ui';
import {
  fetchGetCatalogResourceDetail,
  fetchPreviewCatalogSample,
  fetchRateCatalogResource,
  fetchToggleCatalogFavorite
} from '@/service/api/governance';
import { useAuth } from '@/hooks/business/auth';
import { useDict } from '@/hooks/business/dict';
import DictTag from '@/components/custom/dict-tag.vue';
import CatalogApplyShareModal from './apply-share-modal.vue';

defineOptions({ name: 'CatalogResourceDetailDrawer' });

interface Props {
  resourceId: CommonType.IdType | null;
  trackView?: boolean;
}

const props = withDefaults(defineProps<Props>(), {
  trackView: false
});

const emit = defineEmits<{
  (e: 'updated'): void;
}>();

const visible = defineModel<boolean>('visible', { default: false });
const router = useRouter();
const { hasAuth } = useAuth();

useDict('gov_catalog_location', true);
useDict('gov_catalog_org_l1', true);
useDict('gov_catalog_lifecycle', true);
useDict('gov_catalog_cert_level', true);
useDict('gov_catalog_match_mode', true);
useDict('meta_share_type', true);
useDict('meta_ga_acquire_mode', true);
useDict('meta_ga_update_cycle', true);
useDict('gov_national_tier', true);

const loading = ref(false);
const activeTab = ref('overview');
const detail = ref<Api.GovernanceCatalog.CatalogResourceDetail | null>(null);
const itemKeyword = ref('');
const showInvalidItems = ref(false);

const sampleLoading = ref(false);
const sampleLoaded = ref(false);
const sampleResult = ref<Api.GovernanceCatalog.SamplePreviewResult | null>(null);

const favLoading = ref(false);
const ratingValue = ref(0);
const feedbackText = ref('');
const ratingSubmitting = ref(false);
const applyModalVisible = ref(false);

const res = computed(() => detail.value?.resource || null);

const canApplyShare = computed(
  () =>
    hasAuth(['governance:catalog:apply', 'governance:catalog:list']) &&
    res.value?.lifecycleStatus === 'ENABLED'
);

const isNoShare = computed(() => res.value?.shareType === 'NO_SHARE');

const applyTarget = computed(() => {
  if (!res.value?.resourceId) return null;
  return {
    resourceId: res.value.resourceId,
    resourceBsf: res.value.resourceBsf,
    resourceName: res.value.resourceName,
    shareType: res.value.shareType,
    shareCondition: res.value.shareCondition,
    levelCode: detail.value?.levelCode,
    levelName: detail.value?.levelName,
    levelColor: detail.value?.levelColor,
    nationalTier: res.value.nationalTier
  };
});

function openApplyModal() {
  if (!applyTarget.value || isNoShare.value) return;
  visible.value = false;
  applyModalVisible.value = true;
}

function handleApplySubmitted() {
  emit('updated');
}

const filteredItems = computed(() => {
  const list = detail.value?.items || [];
  const kw = itemKeyword.value.trim().toLowerCase();
  if (!kw) return list;
  return list.filter(
    it =>
      it.itemCnName?.toLowerCase().includes(kw) ||
      it.itemEnName?.toLowerCase().includes(kw) ||
      it.itemIdentifier?.toLowerCase().includes(kw) ||
      it.deInternalId?.toLowerCase().includes(kw) ||
      it.itemCode?.toLowerCase().includes(kw)
  );
});

const trustDimensionItems = computed(() => {
  const dims = detail.value?.trustDimensions || {};
  return [
    { key: 'completeness', label: '编目属性完整度', score: dims.completeness ?? 0, max: 25 },
    { key: 'standardCompliance', label: '标准数据元落标率', score: dims.standardCompliance ?? 0, max: 25 },
    { key: 'securityGrading', label: '安全分级确认度', score: dims.securityGrading ?? 0, max: 20 },
    { key: 'qualityHealth', label: '探查质量与规模', score: dims.qualityHealth ?? 0, max: 20 },
    { key: 'engagement', label: '资产活跃与热度', score: dims.engagement ?? 0, max: 10 }
  ];
});

const matchModeLabels: Record<string, string> = {
  '01': '等值',
  '02': '模糊',
  '03': '正则',
  '04': '逻辑',
  '05': '样本',
  '99': '其他'
};

const actionLabels: Record<string, string> = {
  REGISTER: '首次注册上架',
  UPDATE: '目录内容更新',
  DISABLE: '停用下架',
  ENABLE: '重新启用',
  REVOKE: '目录注销'
};

const itemColumns: DataTableColumns<Api.GovernanceCatalog.CatalogResourceItem> = [
  {
    key: 'itemCode',
    title: '数据项编号',
    width: 195,
    render: row => <span class="text-12px font-mono tabular-nums text-slate-600 dark:text-slate-300">{row.itemCode}</span>
  },
  {
    key: 'itemCnName',
    title: '中文名称 / 标识',
    minWidth: 190,
    render: row => (
      <div class="min-w-0">
        <div class="flex items-center gap-6px">
          <span class="truncate text-13px font-500 text-slate-900 dark:text-slate-100">{row.itemCnName}</span>
          {row.isTagItem === '1' && (
            <NTag size="tiny" bordered={false} type="info">
              标签项
            </NTag>
          )}
          {row.isRequired === '1' && (
            <NTag size="tiny" bordered={false} type="error">
              必填
            </NTag>
          )}
        </div>
        <div class="truncate text-12px font-mono text-slate-500 dark:text-slate-400">
          {row.itemEnName || row.itemIdentifier || '-'}
          {row.dataType ? ` · ${row.dataType}` : ''}
        </div>
      </div>
    )
  },
  {
    key: 'deInternalId',
    title: '标准数据元',
    width: 145,
    render: row =>
      row.deInternalId ? (
        <NTag size="small" bordered={false} type="success" class="font-mono">
          {row.deInternalId}
        </NTag>
      ) : (
        <span class="text-12px text-slate-500 dark:text-slate-400">待对标</span>
      )
  },
  {
    key: 'contract',
    title: '查询 / 订阅契约',
    width: 190,
    render: row => (
      <div class="flex flex-wrap items-center gap-4px">
        {row.isQueryCond === '1' && (
          <NTag size="tiny" bordered={false} type="primary">
            可查询
          </NTag>
        )}
        {row.isSubscribeCond === '1' && (
          <NTag size="tiny" bordered={false} type="warning">
            可订阅
          </NTag>
        )}
        {row.matchModes &&
          row.matchModes
            .split(',')
            .filter(Boolean)
            .map(m => (
              <NTag key={m} size="tiny" bordered={false}>
                {matchModeLabels[m.trim()] || m.trim()}
              </NTag>
            ))}
        {row.isQueryCond !== '1' && row.isSubscribeCond !== '1' && (
          <span class="text-12px text-slate-400">仅展示</span>
        )}
      </div>
    )
  },
  {
    key: 'security',
    title: '分类 / 敏感度',
    width: 135,
    render: row =>
      row.fieldCategoryCode || row.sensitivityCategoryCode ? (
        <span class="text-12px font-mono text-slate-600 dark:text-slate-300">
          分类 {row.fieldCategoryCode || '-'} / 敏 {row.sensitivityCategoryCode || '-'}
        </span>
      ) : (
        <span class="text-12px text-slate-400">-</span>
      )
  }
];

async function loadDetail() {
  if (!props.resourceId) return;
  loading.value = true;
  sampleLoaded.value = false;
  sampleResult.value = null;
  try {
    const { data, error } = await fetchGetCatalogResourceDetail(props.resourceId, props.trackView);
    if (!error && data) {
      detail.value = data;
      ratingValue.value = data.myRating || 0;
    }
  } finally {
    loading.value = false;
  }
}

async function loadSample() {
  if (!props.resourceId || sampleLoading.value) return;
  sampleLoading.value = true;
  try {
    const { data, error } = await fetchPreviewCatalogSample(props.resourceId, 10);
    if (!error && data) {
      sampleResult.value = data;
      sampleLoaded.value = true;
    }
  } finally {
    sampleLoading.value = false;
  }
}

async function handleToggleFavorite() {
  if (!props.resourceId || favLoading.value) return;
  favLoading.value = true;
  try {
    const { data, error } = await fetchToggleCatalogFavorite(props.resourceId);
    if (!error && data && detail.value) {
      detail.value.favorited = data.favorited;
      if (detail.value.resource) {
        detail.value.resource.favCount = data.favCount;
      }
      window.$message?.success(data.favorited ? '已收藏该数据资源' : '已取消收藏');
      emit('updated');
    }
  } finally {
    favLoading.value = false;
  }
}

async function handleSubmitRating() {
  if (!props.resourceId || ratingValue.value < 1) {
    window.$message?.warning('请先选择 1~5 星评分');
    return;
  }
  ratingSubmitting.value = true;
  try {
    const { error } = await fetchRateCatalogResource(props.resourceId, ratingValue.value, feedbackText.value);
    if (!error) {
      window.$message?.success('感谢评价，已记录到资产可信反馈');
      feedbackText.value = '';
      await loadDetail();
    }
  } finally {
    ratingSubmitting.value = false;
  }
}

function goMetadataExplorer() {
  if (!res.value?.tableId) return;
  visible.value = false;
  router.push({
    path: '/metadata/explorer',
    query: { tableId: String(res.value.tableId), dsId: res.value.dsId ? String(res.value.dsId) : undefined }
  });
}

function goLineage() {
  if (!res.value?.tableId) return;
  visible.value = false;
  router.push({
    path: '/metadata/explorer',
    query: {
      tableId: String(res.value.tableId),
      dsId: res.value.dsId ? String(res.value.dsId) : undefined,
      tab: 'lineage'
    }
  });
}

watch(
  () => [visible.value, props.resourceId],
  ([show, id]) => {
    if (show && id) {
      activeTab.value = 'overview';
      itemKeyword.value = '';
      showInvalidItems.value = false;
      loadDetail();
    }
  }
);

watch(activeTab, tab => {
  if (tab === 'sample' && !sampleLoaded.value) {
    loadSample();
  }
});
</script>

<template>
  <NDrawer v-model:show="visible" width="min(84vw, 1140px)" placement="right" :trap-focus="false">
    <NDrawerContent :native-scrollbar="false" closable>
      <template #header>
        <div class="flex flex-wrap items-center justify-between gap-12px pr-16px">
          <div class="min-w-0 flex items-center gap-10px">
            <span class="truncate text-17px text-slate-900 font-600 tracking-[-0.01em] dark:text-slate-100">
              {{ res?.resourceName || '数据资源详情' }}
            </span>
            <DictTag
              v-if="res?.certLevel"
              size="small"
              :bordered="false"
              :value="res.certLevel"
              dict-code="gov_catalog_cert_level"
            />
            <DictTag
              v-if="res?.lifecycleStatus"
              size="small"
              :bordered="false"
              :value="res.lifecycleStatus"
              dict-code="gov_catalog_lifecycle"
            />
          </div>
          <div class="flex flex-wrap items-center gap-8px">
            <NTooltip v-if="canApplyShare" :disabled="!isNoShare">
              <template #trigger>
                <NButton size="small" type="primary" :disabled="isNoShare" @click="openApplyModal">
                  <template #icon>
                    <SvgIcon icon="carbon:send-alt" />
                  </template>
                  {{ isNoShare ? '不予共享' : '申请共享使用' }}
                </NButton>
              </template>
              该资源共享属性为「不予共享」，按安全合规策略禁止发起共享申请
            </NTooltip>
            <NButton size="small" secondary :loading="favLoading" @click="handleToggleFavorite">
              <template #icon>
                <SvgIcon :icon="detail?.favorited ? 'carbon:star-filled' : 'carbon:star'" />
              </template>
              {{ detail?.favorited ? '已收藏' : '收藏' }} ({{ res?.favCount ?? 0 }})
            </NButton>
            <NButton v-if="res?.tableId" size="small" secondary @click="goLineage">
              <template #icon>
                <SvgIcon icon="carbon:flow-connection" />
              </template>
              血缘图谱
            </NButton>
            <NButton v-if="res?.tableId" size="small" type="primary" ghost @click="goMetadataExplorer">
              <template #icon>
                <SvgIcon icon="carbon:table-split" />
              </template>
              元数据详情
            </NButton>
          </div>
        </div>
      </template>

      <NSpin :show="loading">
        <div v-if="detail && res" class="flex-col-stretch gap-16px">
          <!-- 顶部关键身份与可信状态条（Apple HIG Grouped Inset Well） -->
          <div
            class="grid grid-cols-1 gap-12px rd-12px border border-slate-200/80 bg-[#f5f6f8] p-14px md:grid-cols-4 dark:border-white/10 dark:bg-white/[0.04]"
          >
            <div class="flex flex-col gap-4px">
              <span class="text-12px text-slate-500 dark:text-slate-400">资源唯一标识</span>
              <span class="text-13px text-slate-900 font-600 font-mono tabular-nums dark:text-slate-100">
                {{ res.resourceBsf || '-' }}
              </span>
              <span v-if="res.catalogNo" class="truncate text-12px text-slate-500 font-mono dark:text-slate-400">
                编号 {{ res.catalogNo }}
              </span>
            </div>
            <div class="flex flex-col gap-4px">
              <span class="text-12px text-slate-500 dark:text-slate-400">安全分级与共享策略</span>
              <div class="flex flex-wrap items-center gap-6px">
                <span
                  class="inline-flex items-center gap-5px text-13px font-600"
                  :style="{ color: detail.levelColor || undefined }"
                >
                  <span class="h-7px w-7px rd-full" :style="{ backgroundColor: detail.levelColor || '#64748b' }" />
                  {{ detail.levelCode ? `${detail.levelCode} ${detail.levelName}` : '未定级' }}
                </span>
                <DictTag
                  v-if="res.shareType"
                  size="tiny"
                  :bordered="false"
                  :value="res.shareType"
                  dict-code="meta_share_type"
                />
              </div>
              <span class="text-12px text-slate-500 dark:text-slate-400">
                数据项 {{ detail.items.length }} 项 · 浏览 {{ res.viewCount ?? 0 }} 次
              </span>
            </div>
            <div class="flex flex-col gap-4px">
              <span class="text-12px text-slate-500 dark:text-slate-400">事权与管理单位</span>
              <span class="truncate text-13px text-slate-900 font-500 dark:text-slate-100">
                {{ res.ownerOrgName || res.ownerOrgCode || '-' }}
              </span>
              <span class="truncate text-12px text-slate-500 font-mono dark:text-slate-400">
                代码 {{ res.ownerOrgCode || '-' }}
              </span>
            </div>
            <div class="flex items-center justify-between gap-12px">
              <div class="flex flex-col gap-4px">
                <span class="text-12px text-slate-500 dark:text-slate-400">综合可信评分</span>
                <div class="flex items-baseline gap-6px">
                  <span class="text-22px text-[#0E42D2] font-700 tabular-nums dark:text-[#6694ff]">
                    {{ res.trustScore ?? 0 }}
                  </span>
                  <span class="text-12px text-slate-500">/ 100</span>
                </div>
                <span class="text-12px text-slate-500 dark:text-slate-400">版本 v{{ res.currentVersion ?? 1 }}</span>
              </div>
              <NProgress
                type="circle"
                :percentage="res.trustScore ?? 0"
                :stroke-width="8"
                :show-indicator="false"
                class="!h-46px !w-46px"
                :color="(res.trustScore ?? 0) >= 85 ? '#d97706' : (res.trustScore ?? 0) >= 65 ? '#16a34a' : '#0E42D2'"
              />
            </div>
          </div>

          <NAlert v-if="res.upstreamDriftFlag === '1'" type="warning" size="small">
            上游物理表或安全分级已发生变更：{{ res.upstreamDriftSummary || '建议核对后发起目录更新' }}
          </NAlert>

          <NTabs v-model:value="activeTab" type="line" animated>
            <!-- Tab 1: 概览与权责 -->
            <NTabPane name="overview" tab="概览与权责">
              <div class="flex-col-stretch gap-16px pt-6px">
                <div
                  class="rd-10px border border-slate-200/80 bg-white p-14px dark:border-white/10 dark:bg-white/[0.02]"
                >
                  <div class="mb-8px text-14px text-slate-900 font-600 dark:text-slate-100">业务内容与用途说明</div>
                  <p class="m-0 text-13px text-slate-700 leading-relaxed dark:text-slate-300">
                    {{ res.resourceDesc || '暂无业务说明，建议注册员在编目工作台完善描述信息。' }}
                  </p>
                  <div v-if="detail.categoryNames.length || detail.tags.length" class="mt-12px flex flex-wrap gap-6px">
                    <NTag v-for="c in detail.categoryNames" :key="c" size="small" :bordered="false" type="info">
                      {{ c }}
                    </NTag>
                    <NTag
                      v-for="tag in detail.tags"
                      :key="tag.tagId"
                      size="small"
                      :bordered="false"
                      :color="tag.color ? { color: `${tag.color}1A`, textColor: tag.color } : undefined"
                    >
                      {{ tag.tagName }}
                    </NTag>
                  </div>
                </div>

                <NDescriptions label-placement="left" :column="2" bordered size="small">
                  <NDescriptionsItem label="事权单位">
                    {{ res.ownerOrgName || '-' }} ({{ res.ownerOrgCode || '-' }})
                  </NDescriptionsItem>
                  <NDescriptionsItem label="管理单位">
                    {{ res.manageOrgName || '-' }} ({{ res.manageOrgCode || '-' }})
                  </NDescriptionsItem>
                  <NDescriptionsItem label="来源应用系统">
                    {{ detail.appName || '-' }} {{ res.appCode ? `(${res.appCode})` : '' }}
                  </NDescriptionsItem>
                  <NDescriptionsItem label="来源数据源与物理表">
                    <span class="font-mono text-12px">
                      {{ detail.dsName || '-' }}{{ detail.tableName ? ` / ${detail.tableName}` : '' }}
                    </span>
                  </NDescriptionsItem>
                  <NDescriptionsItem label="数据组织分类">
                    <div class="flex items-center gap-6px">
                      <DictTag
                        v-if="res.orgL1Code"
                        size="tiny"
                        :bordered="false"
                        :value="res.orgL1Code"
                        dict-code="gov_catalog_org_l1"
                      />
                      <span v-if="res.orgL2Code" class="text-12px font-mono text-slate-500">
                        子类 {{ res.orgL2Code }}
                      </span>
                    </div>
                  </NDescriptionsItem>
                  <NDescriptionsItem label="数据获取方式">
                    <DictTag
                      v-if="res.acquireModeCode"
                      size="tiny"
                      :bordered="false"
                      :value="res.acquireModeCode"
                      dict-code="meta_ga_acquire_mode"
                    />
                    <span v-else>-</span>
                  </NDescriptionsItem>
                  <NDescriptionsItem label="标准数据项集">
                    {{ res.datasetName || '-' }}
                    <span class="font-mono text-12px text-slate-500">({{ res.datasetCode || '-' }})</span>
                  </NDescriptionsItem>
                  <NDescriptionsItem label="存储位置与分中心">
                    <DictTag
                      v-if="res.resourceLocation"
                      size="tiny"
                      :bordered="false"
                      :value="res.resourceLocation"
                      dict-code="gov_catalog_location"
                    />
                    <span class="ml-6px">{{ res.storageSubcenter || '-' }}</span>
                  </NDescriptionsItem>
                  <NDescriptionsItem label="存量规模">
                    {{ res.stockRecordScale || '-' }}{{ res.stockStorageScale ? ` / ${res.stockStorageScale}` : '' }}
                  </NDescriptionsItem>
                  <NDescriptionsItem label="更新周期与保存期限">
                    <DictTag
                      v-if="res.updateCycleCode"
                      size="tiny"
                      :bordered="false"
                      :value="res.updateCycleCode"
                      dict-code="meta_ga_update_cycle"
                    />
                    <span class="ml-6px">{{ res.storagePeriod || '-' }}</span>
                  </NDescriptionsItem>
                  <NDescriptionsItem label="共享条件说明" :span="2">
                    {{
                      res.shareCondition ||
                      (res.shareType === 'UNCONDITIONAL' ? '各警种部门可按需共享使用' : '需经事权单位审批授权后使用')
                    }}
                  </NDescriptionsItem>
                  <NDescriptionsItem label="使用限制与脱敏要求" :span="2">
                    {{ res.usageRestriction || '遵循平台数据安全分级基线与脱敏管控要求' }}
                  </NDescriptionsItem>
                </NDescriptions>
              </div>
            </NTabPane>

            <!-- Tab 2: 数据项与查询/订阅契约 -->
            <NTabPane name="items" :tab="`数据项与契约 (${detail.items.length})`">
              <div class="flex-col-stretch gap-12px pt-6px">
                <div class="flex flex-wrap items-center justify-between gap-8px">
                  <NInput
                    v-model:value="itemKeyword"
                    size="small"
                    clearable
                    placeholder="筛选数据项中文名、英文名、标准数据元或编号..."
                    class="!w-320px"
                  />
                  <NSwitch v-if="detail.invalidItems.length > 0" v-model:value="showInvalidItems" size="small">
                    <template #checked>显示已作废项 ({{ detail.invalidItems.length }})</template>
                    <template #unchecked>隐藏已作废项 ({{ detail.invalidItems.length }})</template>
                  </NSwitch>
                </div>
                <NDataTable
                  size="small"
                  striped
                  :columns="itemColumns"
                  :data="filteredItems"
                  :row-key="r => String(r.itemId || r.itemCode)"
                  :max-height="420"
                />
                <div
                  v-if="showInvalidItems && detail.invalidItems.length > 0"
                  class="rd-8px border border-amber-200/80 bg-amber-50/50 p-10px dark:border-amber-500/20 dark:bg-amber-500/5"
                >
                  <div class="mb-6px text-12px text-amber-700 font-600 dark:text-amber-300">
                    已作废历史数据项（遵循编号不可复用原则保留审计记录）
                  </div>
                  <div class="flex flex-col gap-4px text-12px text-slate-600 dark:text-slate-300">
                    <div v-for="inv in detail.invalidItems" :key="String(inv.itemId)" class="flex items-center gap-8px">
                      <span class="font-mono line-through">{{ inv.itemCode }}</span>
                      <span>{{ inv.itemCnName }} ({{ inv.itemEnName }})</span>
                      <span v-if="inv.deInternalId" class="font-mono text-slate-500">
                        原数据元 {{ inv.deInternalId }}
                      </span>
                    </div>
                  </div>
                </div>
              </div>
            </NTabPane>

            <!-- Tab 3: 脱敏样例预览（Security by Design） -->
            <NTabPane name="sample" tab="脱敏样例预览">
              <div class="flex-col-stretch gap-12px pt-6px">
                <NSpin :show="sampleLoading">
                  <div
                    v-if="sampleResult && !sampleResult.allowed"
                    class="flex flex-col items-center justify-center gap-10px rd-12px border border-slate-200/80 bg-[#f5f6f8] py-48px text-center dark:border-white/10 dark:bg-white/[0.03]"
                  >
                    <SvgIcon icon="carbon:security" class="text-36px text-amber-500" />
                    <div class="text-15px text-slate-800 font-600 dark:text-slate-100">样例预览受安全合规策略保护</div>
                    <p class="m-0 max-w-460px text-13px text-slate-600 dark:text-slate-300">
                      {{ sampleResult.reason }}
                    </p>
                  </div>
                  <div v-else-if="sampleResult?.sample" class="flex-col-stretch gap-10px">
                    <NAlert type="info" size="small">
                      已启用实时内容安全脱敏：展示前 {{ sampleResult.sample.returnedRows }} 条抽样记录，自动脱敏
                      {{ sampleResult.sample.maskedColumnCount }} 个敏感字段（耗时
                      {{ sampleResult.sample.durationMs }} ms）。
                    </NAlert>
                    <NDataTable
                      size="small"
                      striped
                      :scroll-x="960"
                      :max-height="400"
                      :columns="
                        (sampleResult.sample.columns || []).map(c => ({
                          key: c.columnName,
                          title: c.displayName || c.columnName,
                          width: 150,
                          ellipsis: { tooltip: true }
                        }))
                      "
                      :data="sampleResult.sample.rows || []"
                    />
                  </div>
                </NSpin>
              </div>
            </NTabPane>

            <!-- Tab 4: 可信度与合规核验 + 评价 -->
            <NTabPane name="health" tab="可信度与核验">
              <div class="grid grid-cols-1 gap-16px pt-6px md:grid-cols-2">
                <div
                  class="flex-col-stretch gap-12px rd-10px border border-slate-200/80 bg-white p-14px dark:border-white/10 dark:bg-white/[0.02]"
                >
                  <div class="flex items-center justify-between">
                    <span class="text-14px text-slate-900 font-600 dark:text-slate-100">五维可信度拆解</span>
                    <span class="text-13px text-[#0E42D2] font-600 tabular-nums dark:text-[#6694ff]">
                      总分 {{ res.trustScore ?? 0 }} / 100
                    </span>
                  </div>
                  <div v-for="dim in trustDimensionItems" :key="dim.key" class="flex flex-col gap-4px">
                    <div class="flex items-center justify-between text-12px">
                      <span class="text-slate-700 dark:text-slate-300">{{ dim.label }}</span>
                      <span class="font-mono tabular-nums text-slate-600 dark:text-slate-300">
                        {{ dim.score }} / {{ dim.max }}
                      </span>
                    </div>
                    <NProgress
                      type="line"
                      :percentage="Math.round((dim.score * 100) / dim.max)"
                      :show-indicator="false"
                      :height="6"
                      color="#0E42D2"
                    />
                  </div>

                  <NDivider class="!my-6px" />
                  <div class="flex flex-col gap-8px">
                    <div class="flex items-center justify-between">
                      <span class="text-13px text-slate-800 font-600 dark:text-slate-100">资产使用评分与反馈</span>
                      <span v-if="detail.avgRating" class="text-12px text-amber-600 font-500">
                        综合均分 {{ detail.avgRating }} 星
                      </span>
                    </div>
                    <NRate v-model:value="ratingValue" />
                    <NInput
                      v-model:value="feedbackText"
                      type="textarea"
                      :rows="2"
                      size="small"
                      placeholder="选填：如发现字段口径歧义或数据延迟，可在此反馈给注册员..."
                    />
                    <div class="flex justify-end">
                      <NButton size="small" type="primary" :loading="ratingSubmitting" @click="handleSubmitRating">
                        提交评分反馈
                      </NButton>
                    </div>
                  </div>
                </div>

                <div
                  class="flex-col-stretch gap-10px rd-10px border border-slate-200/80 bg-white p-14px dark:border-white/10 dark:bg-white/[0.02]"
                >
                  <div class="flex items-center justify-between">
                    <span class="text-14px text-slate-900 font-600 dark:text-slate-100">标准化合规核验报告</span>
                    <NTag size="small" :bordered="false" :type="detail.verifyReport.passed ? 'success' : 'error'">
                      {{ detail.verifyReport.passed ? '核验通过' : `含 ${detail.verifyReport.errorCount} 项阻断` }} ·
                      {{ detail.verifyReport.score }} 分
                    </NTag>
                  </div>
                  <div
                    v-if="detail.verifyReport.issues.length === 0"
                    class="flex flex-col items-center justify-center gap-8px py-36px text-emerald-600"
                  >
                    <SvgIcon icon="carbon:checkmark-filled" class="text-32px" />
                    <span class="text-13px font-500">全部标准化编目与安全策略核验项均已通过</span>
                  </div>
                  <div v-else class="flex max-h-360px flex-col gap-6px overflow-y-auto pr-4px">
                    <div
                      v-for="(issue, idx) in detail.verifyReport.issues"
                      :key="idx"
                      class="flex items-start gap-8px rd-6px p-8px text-12px"
                      :class="
                        issue.severity === 'ERROR'
                          ? 'bg-rose-50 text-rose-800 dark:bg-rose-500/10 dark:text-rose-200'
                          : 'bg-amber-50 text-amber-800 dark:bg-amber-500/10 dark:text-amber-200'
                      "
                    >
                      <NTag size="tiny" :bordered="false" :type="issue.severity === 'ERROR' ? 'error' : 'warning'">
                        {{ issue.severity === 'ERROR' ? '阻断' : '建议' }}
                      </NTag>
                      <span class="flex-1 leading-relaxed">{{ issue.message }}</span>
                    </div>
                  </div>
                </div>
              </div>
            </NTabPane>

            <!-- Tab 5: 版本历史与服务绑定 -->
            <NTabPane name="versions" :tab="`版本与服务 (${detail.versions.length})`">
              <div class="flex-col-stretch gap-16px pt-6px">
                <div
                  class="rd-10px border border-slate-200/80 bg-white p-14px dark:border-white/10 dark:bg-white/[0.02]"
                >
                  <div class="mb-10px text-14px text-slate-900 font-600 dark:text-slate-100">已发布版本归档</div>
                  <NTimeline v-if="detail.versions.length > 0">
                    <NTimelineItem
                      v-for="v in detail.versions"
                      :key="String(v.versionId)"
                      :type="v.actionType === 'REVOKE' ? 'error' : v.actionType === 'DISABLE' ? 'warning' : 'success'"
                      :title="`v${v.versionNo} · ${actionLabels[v.actionType] || v.actionType}`"
                      :content="`${v.publishByName || '系统'} · ${v.remark || '-'}`"
                      :time="v.publishTime"
                    />
                  </NTimeline>
                  <NEmpty v-else size="small" description="尚未正式发布上架，审批生效后将自动归档版本快照" />
                </div>

                <div
                  class="rd-10px border border-slate-200/80 bg-white p-14px dark:border-white/10 dark:bg-white/[0.02]"
                >
                  <div class="mb-8px text-14px text-slate-900 font-600 dark:text-slate-100">
                    关联数据服务资源 ({{ detail.serviceBindings.length }})
                  </div>
                  <div v-if="detail.serviceBindings.length > 0" class="flex flex-col gap-6px">
                    <div
                      v-for="sb in detail.serviceBindings"
                      :key="String(sb.relId)"
                      class="flex items-center justify-between rd-8px bg-[#f5f6f8] px-12px py-8px text-13px dark:bg-white/[0.04]"
                    >
                      <div>
                        <div class="font-500">{{ sb.serviceName }}</div>
                        <div class="text-12px font-mono text-slate-500">{{ sb.serviceBsf }}</div>
                      </div>
                      <NTag size="small" :bordered="false" :type="sb.serviceStatus === '1' ? 'success' : 'default'">
                        {{ sb.serviceStatus === '1' ? '运行中' : '已停用' }}
                      </NTag>
                    </div>
                  </div>
                  <NEmpty
                    v-else
                    size="small"
                    description="暂未绑定对外数据服务接口，接入数据服务总线后将自动展示关联服务"
                  />
                </div>
              </div>
            </NTabPane>
          </NTabs>
        </div>
      </NSpin>
    </NDrawerContent>
  </NDrawer>

  <CatalogApplyShareModal v-model:visible="applyModalVisible" :target="applyTarget" @submitted="handleApplySubmitted" />
</template>
