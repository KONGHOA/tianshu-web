<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { fetchGetDatasourceDetail, fetchTestDatasourceConnection } from '@/service/api/metadata';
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
}

const emit = defineEmits<Emits>();

const visible = defineModel<boolean>('visible', { default: false });

const loading = ref(false);
const retesting = ref(false);
const detail = ref<Api.Metadata.Datasource | null>(null);

const activeTypeMeta = computed(() =>
  detail.value ? props.typeMetas.find(t => t.dsType === detail.value?.dsType) || null : null
);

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

watch(visible, val => {
  if (val) {
    loadDetail();
  }
});
</script>

<template>
  <NDrawer v-model:show="visible" :width="680">
    <NDrawerContent title="数据源资产详情" closable>
      <NSpin :show="loading">
        <template v-if="detail">
          <div
            class="mb-16px flex items-center justify-between gap-12px rd-10px border border-slate-200/80 bg-slate-50/70 p-14px dark:border-white/10 dark:bg-white/4"
          >
            <div class="flex items-center gap-12px">
              <DatasourceTypeIcon :type="detail.dsType" :size="44" />
              <div>
                <div class="flex items-center gap-8px">
                  <span class="text-16px text-slate-800 font-700 dark:text-slate-100">{{ detail.dsName }}</span>
                  <DictTag size="small" :value="detail.connectStatus" dict-code="meta_connect_status" />
                </div>
                <div class="mt-4px text-12px text-slate-500 font-mono dark:text-slate-400">
                  {{ detail.connSummary }}
                </div>
              </div>
            </div>
            <NButton size="small" type="primary" :loading="retesting" @click="handleRetest">一键重新检测</NButton>
          </div>

          <NDescriptions bordered size="small" :column="2" label-placement="left" class="mb-16px">
            <NDescriptionsItem label="连接大类">
              <DictTag size="small" :value="detail.sourceCategory" dict-code="meta_source_category" />
            </NDescriptionsItem>
            <NDescriptionsItem label="数据源类型">{{ detail.dsTypeLabel || detail.dsType }}</NDescriptionsItem>
            <NDescriptionsItem label="所属分类">{{ detail.categoryName || '未分类' }}</NDescriptionsItem>
            <NDescriptionsItem label="启用状态">
              <DictTag size="small" :value="detail.status" dict-code="sys_normal_disable" />
            </NDescriptionsItem>
            <NDescriptionsItem label="最近检测时间">{{ detail.lastTestTime || '尚未检测' }}</NDescriptionsItem>
            <NDescriptionsItem label="GA 合规完整度">
              <span class="text-primary font-700 tabular-nums">{{ detail.gaCompletenessScore ?? 0 }}%</span>
            </NDescriptionsItem>
          </NDescriptions>

          <NDivider title-placement="left">GA/DSJ 政法治理属性</NDivider>
          <NDescriptions bordered size="small" :column="2" label-placement="left" class="mb-16px">
            <NDescriptionsItem label="来源应用系统" :span="2">
              {{ detail.appName ? `${detail.appName} (${detail.appCode})` : '未关联' }}
            </NDescriptionsItem>
            <NDescriptionsItem label="提供方编号(213)">{{ detail.providerCode || '-' }}</NDescriptionsItem>
            <NDescriptionsItem label="数据来源分类(230)">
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
            <NDescriptionsItem label="获取方式(231)">
              <DictTag
                v-if="detail.acquireModeCode"
                size="small"
                :value="detail.acquireModeCode"
                dict-code="meta_ga_acquire_mode"
              />
              <span v-else>-</span>
            </NDescriptionsItem>
            <NDescriptionsItem label="采集地(240)">{{ detail.collectRegionCode || '-' }}</NDescriptionsItem>
            <NDescriptionsItem label="默认敏感级别">{{ detail.defaultSensitivityLevel || '-' }}</NDescriptionsItem>
            <NDescriptionsItem label="更新周期">
              <DictTag
                v-if="detail.updateCycleCode"
                size="small"
                :value="detail.updateCycleCode"
                dict-code="meta_ga_update_cycle"
              />
              <span v-else>-</span>
            </NDescriptionsItem>
            <NDescriptionsItem label="联系人">{{ detail.contactName || '-' }}</NDescriptionsItem>
            <NDescriptionsItem label="联系电话">{{ detail.contactPhone || '-' }}</NDescriptionsItem>
          </NDescriptions>

          <NDivider title-placement="left">最近分步连接诊断</NDivider>
          <StepTestPanel
            v-if="activeTypeMeta"
            :step-defs="activeTypeMeta.testSteps"
            :result="detail.lastTestResult"
            :loading="retesting"
          />
        </template>
      </NSpin>
    </NDrawerContent>
  </NDrawer>
</template>
