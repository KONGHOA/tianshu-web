<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { fetchGetDatasourceDetail, fetchTestDatasourceConnection } from '@/service/api/metadata';
import { useAuth } from '@/hooks/business/auth';
import DictTag from '@/components/custom/dict-tag.vue';
import DatasourceTypeIcon from '../../components/datasource-type-icon.vue';
import StepTestPanel from '../../components/step-test-panel.vue';

defineOptions({
  name: 'DatasourceDetailDrawer'
});

interface Props {
  dsId?: CommonType.IdType | null;
  typeMetas: Api.Metadata.DatasourceTypeMeta[];
}

const props = defineProps<Props>();

interface Emits {
  (e: 'tested'): void;
  (e: 'openExplorer', ds: Api.Metadata.Datasource): void;
}

const emit = defineEmits<Emits>();

const visible = defineModel<boolean>('visible', { default: false });

const { hasAuth } = useAuth();
const loading = ref(false);
const retesting = ref(false);
const detail = ref<Api.Metadata.Datasource | null>(null);

const activeTypeMeta = computed(() =>
  detail.value ? props.typeMetas.find(t => t.dsType === detail.value?.dsType) || null : null
);

const statusPill = computed(() => {
  const d = detail.value;
  if (!d) return { label: '', dot: '', cls: '' };
  if (d.status === '1') {
    return {
      label: '已停用',
      dot: 'bg-slate-400',
      cls: 'bg-slate-100 text-slate-500 dark:bg-white/10 dark:text-slate-400'
    };
  }
  if (d.connectStatus === '1') {
    return {
      label: '在线',
      dot: 'bg-emerald-500',
      cls: 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300'
    };
  }
  if (d.connectStatus === '2') {
    return {
      label: '离线',
      dot: 'bg-rose-500',
      cls: 'bg-rose-500/12 text-rose-700 dark:text-rose-300'
    };
  }
  return {
    label: '待检测',
    dot: 'bg-amber-400',
    cls: 'bg-amber-500/12 text-amber-700 dark:text-amber-300'
  };
});

async function loadDetail() {
  if (!props.dsId) return;
  loading.value = true;
  try {
    const { data } = await fetchGetDatasourceDetail(props.dsId);
    detail.value = data || null;
  } finally {
    loading.value = false;
  }
}

async function handleRetest() {
  if (!detail.value) return;
  retesting.value = true;
  try {
    const { data, error } = await fetchTestDatasourceConnection({
      dsId: detail.value.dsId,
      dsType: detail.value.dsType
    });
    if (!error && data) {
      detail.value.lastTestResult = data;
      detail.value.connectStatus = data.passed ? '1' : '2';
      window.$message?.[data.passed ? 'success' : 'error'](data.message);
      emit('tested');
    }
  } finally {
    retesting.value = false;
  }
}

function handleEnterExplorer() {
  if (!detail.value) return;
  visible.value = false;
  emit('openExplorer', detail.value);
}

function maskPhoneDisplay(raw?: string | null): string {
  const s = (raw || '').trim();
  if (!s) return '-';
  if (s.includes('*')) return s;
  if (s.length <= 2) return '*'.repeat(s.length);
  if (s.length <= 7) return `${s[0]}${'*'.repeat(Math.max(1, s.length - 2))}${s[s.length - 1]}`;
  return `${s.slice(0, 3)}${'*'.repeat(Math.min(8, Math.max(4, s.length - 7)))}${s.slice(-4)}`;
}

watch(visible, val => {
  if (val) {
    loadDetail();
  }
});
</script>

<template>
  <NDrawer v-model:show="visible" :width="680">
    <NDrawerContent title="数据源资产详情" closable :native-scrollbar="false">
      <NSpin :show="loading">
        <div v-if="detail" class="flex flex-col gap-18px">
          <!-- 顶部身份主卡片 -->
          <div
            class="flex flex-wrap items-center justify-between gap-12px rd-10px border border-slate-200/80 bg-slate-50/80 p-14px dark:border-white/10 dark:bg-white/[0.03]"
          >
            <div class="min-w-0 flex flex-1 items-center gap-12px">
              <DatasourceTypeIcon :type="detail.dsType" :size="44" />
              <div class="min-w-0 flex-1">
                <div class="flex flex-wrap items-center gap-8px">
                  <span class="truncate text-16px text-slate-900 font-700 dark:text-slate-50">{{ detail.dsName }}</span>
                  <span
                    class="inline-flex items-center gap-5px rd-full px-8px py-2px text-11px font-600"
                    :class="statusPill.cls"
                  >
                    <i class="h-6px w-6px inline-block rd-full" :class="statusPill.dot" />
                    {{ statusPill.label }}
                  </span>
                </div>
                <div class="mt-4px truncate text-12px text-slate-500 font-mono dark:text-slate-400">
                  {{ detail.connSummary }}
                </div>
              </div>
            </div>

            <div class="flex shrink-0 items-center gap-8px">
              <NButton
                v-if="hasAuth('metadata:catalog:list')"
                size="small"
                secondary
                type="primary"
                @click="handleEnterExplorer"
              >
                <template #icon>
                  <icon-carbon-arrow-right class="text-14px" />
                </template>
                元数据浏览
              </NButton>
              <NButton
                v-if="hasAuth('metadata:datasource:test')"
                size="small"
                type="primary"
                :loading="retesting"
                @click="handleRetest"
              >
                <template #icon>
                  <icon-carbon-plug class="text-14px" />
                </template>
                重新检测
              </NButton>
            </div>
          </div>

          <!-- 基础连接与纳管概况 -->
          <div>
            <div class="mb-10px flex items-center gap-7px text-13px text-slate-800 font-700 dark:text-slate-100">
              <span class="h-13px w-3px rd-full bg-primary" />
              <span>基础连接与资产概况</span>
            </div>
            <NDescriptions bordered size="small" :column="2" label-placement="left">
              <NDescriptionsItem label="连接大类">
                <DictTag size="small" :value="detail.sourceCategory" dict-code="meta_source_category" />
              </NDescriptionsItem>
              <NDescriptionsItem label="数据源类型">{{ detail.dsTypeLabel || detail.dsType }}</NDescriptionsItem>
              <NDescriptionsItem label="数据组织分类">
                <OrgCategoryBadge
                  :category-id="detail.categoryId"
                  :code="detail.categoryCode"
                  :name="detail.categoryName"
                  :color-token="detail.categoryColorToken"
                  :multi-scope="detail.orgScopeMode === 'MULTI'"
                />
              </NDescriptionsItem>
              <NDescriptionsItem label="已纳管资产">
                <span class="font-600 tabular-nums">
                  {{ (detail.tableCount || 0) > 0 ? `${detail.tableCount} 张活跃表/视图` : '尚未同步' }}
                </span>
              </NDescriptionsItem>
              <NDescriptionsItem label="最近检测时间">{{ detail.lastTestTime || '尚未检测' }}</NDescriptionsItem>
              <NDescriptionsItem label="最近同步时间">
                <span>{{ detail.lastSyncTime || '尚未同步' }}</span>
                <NTag v-if="detail.syncEnabled === '1'" size="tiny" type="info" :bordered="false" class="ml-6px">
                  定时同步中
                </NTag>
              </NDescriptionsItem>
            </NDescriptions>
          </div>

          <!-- 来源与权属属性 -->
          <div>
            <div class="mb-10px flex items-center gap-7px text-13px text-slate-800 font-700 dark:text-slate-100">
              <span class="h-13px w-3px rd-full bg-primary" />
              <span>来源与权属属性</span>
            </div>
            <NDescriptions bordered size="small" :column="2" label-placement="left">
              <NDescriptionsItem label="来源应用系统" :span="2">
                {{ detail.appName ? `${detail.appName} (${detail.appCode})` : '未关联' }}
              </NDescriptionsItem>
              <NDescriptionsItem label="提供方编号">{{ detail.providerCode || '-' }}</NDescriptionsItem>
              <NDescriptionsItem label="数据获取方式">
                <DictTag
                  v-if="detail.acquireModeCode"
                  size="small"
                  :value="detail.acquireModeCode"
                  dict-code="meta_ga_acquire_mode"
                />
                <span v-else>-</span>
              </NDescriptionsItem>
              <NDescriptionsItem label="数据资源来源类型" :span="2">
                <DictTag
                  v-if="detail.sourceTypeCode"
                  size="small"
                  :value="detail.sourceTypeCode"
                  dict-code="meta_ga_source_type"
                />
                <span v-else>-</span>
              </NDescriptionsItem>
              <NDescriptionsItem label="事权单位">
                {{ detail.ownerOrgName || detail.ownerOrgCode || '-' }}
              </NDescriptionsItem>
              <NDescriptionsItem label="管理单位">
                {{ detail.manageOrgName || detail.manageOrgCode || '-' }}
              </NDescriptionsItem>
              <NDescriptionsItem label="默认采集地行政区划">{{ detail.collectRegionCode || '-' }}</NDescriptionsItem>
              <NDescriptionsItem label="默认敏感级别">{{ detail.defaultSensitivityLevel || '-' }}</NDescriptionsItem>
              <NDescriptionsItem label="联系人">{{ detail.contactName || '-' }}</NDescriptionsItem>
              <NDescriptionsItem label="联系电话">{{ maskPhoneDisplay(detail.contactPhone) }}</NDescriptionsItem>
            </NDescriptions>
          </div>

          <!-- 分步连通诊断 -->
          <div>
            <div class="mb-10px flex items-center gap-7px text-13px text-slate-800 font-700 dark:text-slate-100">
              <span class="h-13px w-3px rd-full bg-primary" />
              <span>最近分步连接诊断</span>
            </div>
            <StepTestPanel
              v-if="activeTypeMeta"
              :step-defs="activeTypeMeta.testSteps"
              :result="detail.lastTestResult"
              :loading="retesting"
            />
          </div>
        </div>
      </NSpin>
    </NDrawerContent>
  </NDrawer>
</template>
