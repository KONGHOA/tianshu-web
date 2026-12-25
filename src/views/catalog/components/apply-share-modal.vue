<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue';
import { fetchSubmitCatalogApply } from '@/service/api/governance';
import { fetchGetActiveConsumerOptions, fetchGetPublishedServiceOptions } from '@/service/api/data-service';

defineOptions({ name: 'CatalogApplyShareModal' });

interface ResourceSummary {
  resourceId: CommonType.IdType;
  resourceBsf?: string;
  resourceName: string;
  shareType?: string;
  shareCondition?: string;
  levelCode?: string;
  levelName?: string;
  levelColor?: string;
  nationalTier?: string;
}

interface Props {
  target: ResourceSummary | null;
}

const props = defineProps<Props>();

const emit = defineEmits<{
  (e: 'submitted', apply: Api.GovernanceCatalog.CatalogApply): void;
}>();

const visible = defineModel<boolean>('visible', { default: false });

const submitting = ref(false);
const loadingOptions = ref(false);
const consumerOptions = ref<Api.DataService.AppCredential[]>([]);
const serviceOptions = ref<Api.DataService.ApiService[]>([]);

const form = reactive<{
  accessChannel: Api.GovernanceCatalog.AccessChannel;
  consumerAppId: CommonType.IdType | null;
  targetServiceId: CommonType.IdType | null;
  expireDate: string | null;
  applyScene: string;
  maskRequirement: string;
}>({
  accessChannel: 'API',
  consumerAppId: null,
  targetServiceId: null,
  expireDate: null,
  applyScene: '',
  maskRequirement: ''
});

const consumerSelectOptions = computed(() =>
  consumerOptions.value.map(item => ({
    label: `${item.appName || item.appCode || item.appId} (${item.appCode || item.appKey})`,
    value: item.appId as CommonType.IdType
  }))
);

const matchedServiceSelectOptions = computed(() => {
  const resId = props.target?.resourceId ? String(props.target.resourceId) : '';
  const list = serviceOptions.value.filter(s => !resId || !s.resourceId || String(s.resourceId) === resId);
  const effective = list.length > 0 ? list : serviceOptions.value;
  return effective.map(s => ({
    label: `${s.serviceName} (${s.httpMethod} ${s.apiPath})`,
    value: s.serviceId as CommonType.IdType
  }));
});

async function loadBindingOptions() {
  loadingOptions.value = true;
  try {
    const [consRes, svcRes] = await Promise.all([fetchGetActiveConsumerOptions(), fetchGetPublishedServiceOptions()]);
    if (!consRes.error && consRes.data) {
      consumerOptions.value = consRes.data;
    }
    if (!svcRes.error && svcRes.data) {
      serviceOptions.value = svcRes.data;
    }
  } finally {
    loadingOptions.value = false;
  }
}

const channelOptions: Array<{
  value: Api.GovernanceCatalog.AccessChannel;
  title: string;
  desc: string;
}> = [
  { value: 'API', title: 'API 服务调用', desc: '通过数据服务接口按鉴权令牌受控调用' },
  { value: 'DB_QUERY', title: '库表受控查询', desc: '在平台安全工作区或分析环境内只读查询' },
  { value: 'MASK_EXPORT', title: '脱敏批量导出', desc: '按脱敏策略导出限定范围内的离线文件' }
];

const isHighSensitive = computed(() => {
  const lv = (props.target?.levelCode || '').toUpperCase();
  const tier = (props.target?.nationalTier || '').toUpperCase();
  return lv === 'L4' || lv === 'L5' || tier === 'IMPORTANT' || tier === 'CORE';
});

const isAutoApproveEligible = computed(() => props.target?.shareType === 'UNCONDITIONAL' && !isHighSensitive.value);

function disablePastDate(ts: number) {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  return ts < today.getTime();
}

async function handleSubmit() {
  if (!props.target?.resourceId) return;
  if (form.accessChannel === 'API' && !form.consumerAppId) {
    window.$message?.warning('API 服务调用通道必须选择消费方应用，以便审批通过后自动开通网关调用授权');
    return;
  }
  if (!form.applyScene.trim()) {
    window.$message?.warning('请填写业务使用场景与用途说明');
    return;
  }
  if (isHighSensitive.value && !form.maskRequirement.trim()) {
    window.$message?.warning('高敏感/重要核心级别资产必须填写脱敏与安全防护要求');
    return;
  }
  submitting.value = true;
  try {
    const selectedConsumer = consumerOptions.value.find(c => String(c.appId) === String(form.consumerAppId));
    const { data, error } = await fetchSubmitCatalogApply({
      resourceId: props.target.resourceId,
      accessChannel: form.accessChannel,
      consumerAppId: form.consumerAppId || undefined,
      consumerAppCode: selectedConsumer?.appCode || undefined,
      targetServiceId: form.targetServiceId || undefined,
      expireDate: form.expireDate || undefined,
      applyScene: form.applyScene.trim(),
      maskRequirement: form.maskRequirement.trim() || undefined
    });
    if (!error && data) {
      if (data.applyStatus === 'APPROVED') {
        window.$message?.success(`申请单 ${data.applyNo} 已自动即时授权生效`);
      } else {
        window.$message?.success(`已提交共享申请单 ${data.applyNo}，请等待审核员审批`);
      }
      visible.value = false;
      emit('submitted', data);
    }
  } finally {
    submitting.value = false;
  }
}

watch(visible, show => {
  if (show) {
    form.accessChannel = 'API';
    form.consumerAppId = null;
    form.targetServiceId = null;
    form.expireDate = null;
    form.applyScene = '';
    form.maskRequirement = isHighSensitive.value
      ? '身份证号、手机号、住址等敏感字段强制掩码脱敏展示，禁止明文导出'
      : '';
    loadBindingOptions();
  }
});
</script>

<template>
  <NModal
    v-model:show="visible"
    preset="card"
    title="申请共享使用数据资源"
    class="max-w-92vw w-600px"
    :bordered="false"
    :mask-closable="false"
  >
    <div v-if="target" class="flex flex-col gap-14px">
      <!-- Resource Context Well -->
      <div class="rounded-12px bg-[#f5f6f8] px-14px py-12px dark:bg-white/[0.04]">
        <div class="flex flex-wrap items-center justify-between gap-8px">
          <div class="min-w-0 flex-1">
            <div class="truncate text-15px font-600 text-slate-900 dark:text-slate-100">{{ target.resourceName }}</div>
            <div class="mt-2px text-12px font-mono text-slate-500 dark:text-slate-400">
              {{ target.resourceBsf || '-' }}
            </div>
          </div>
          <span
            v-if="target.levelCode"
            class="inline-flex items-center gap-5px rounded-full bg-white px-9px py-3px text-12px font-600 dark:bg-white/8"
            :style="{ color: target.levelColor || undefined }"
          >
            <span class="h-6px w-6px rounded-full" :style="{ backgroundColor: target.levelColor || '#64748b' }" />
            {{ target.levelCode }} {{ target.levelName }}
          </span>
        </div>
        <div
          v-if="target.shareCondition"
          class="mt-8px border-t border-slate-200/70 pt-8px text-12px text-slate-600 dark:border-white/8 dark:text-slate-300"
        >
          <span class="font-600 text-slate-500 dark:text-slate-400">共享前置条件：</span>
          {{ target.shareCondition }}
        </div>
      </div>

      <!-- Compliance Policy Notice -->
      <NAlert v-if="isAutoApproveEligible" type="success" :bordered="false">
        该资源属于无条件共享且非高敏感级别，提交申请单后将由系统自动即时授权生效。
      </NAlert>
      <NAlert v-else-if="isHighSensitive" type="warning" :bordered="false">
        该资源属于重要/核心高敏感级别，须经审核员按审提分离机制审批，并强制落实脱敏与最小化访问控制。
      </NAlert>

      <!-- Access Channel Selector -->
      <div>
        <div class="mb-6px text-13px font-600 text-slate-800 dark:text-slate-200">
          期望使用通道
          <span class="text-rose-500">*</span>
        </div>
        <div class="grid grid-cols-1 gap-8px sm:grid-cols-3">
          <button
            v-for="ch in channelOptions"
            :key="ch.value"
            type="button"
            class="cursor-pointer rounded-10px border p-10px text-left transition-all"
            :class="
              form.accessChannel === ch.value
                ? 'border-primary bg-primary/6 ring-1 ring-primary/30'
                : 'border-slate-200/80 bg-white hover:border-slate-300 dark:border-white/10 dark:bg-white/[0.04] dark:hover:border-white/20'
            "
            @click="form.accessChannel = ch.value"
          >
            <div
              class="text-13px font-600"
              :class="form.accessChannel === ch.value ? 'text-primary' : 'text-slate-800 dark:text-slate-100'"
            >
              {{ ch.title }}
            </div>
            <div class="mt-3px text-11px leading-snug text-slate-500 dark:text-slate-400">{{ ch.desc }}</div>
          </button>
        </div>
      </div>

      <!-- Consumer App & Target Service Binding -->
      <div class="grid grid-cols-1 gap-10px sm:grid-cols-2">
        <div>
          <div class="mb-6px text-13px font-600 text-slate-800 dark:text-slate-200">
            消费方应用
            <span v-if="form.accessChannel === 'API'" class="text-rose-500">*</span>
          </div>
          <NSelect
            v-model:value="form.consumerAppId"
            :options="consumerSelectOptions"
            :loading="loadingOptions"
            filterable
            clearable
            placeholder="选择需开通授权的消费应用"
          />
        </div>
        <div>
          <div class="mb-6px text-13px font-600 text-slate-800 dark:text-slate-200">目标数据服务（可选）</div>
          <NSelect
            v-model:value="form.targetServiceId"
            :options="matchedServiceSelectOptions"
            :loading="loadingOptions"
            filterable
            clearable
            placeholder="留空则审批后自动匹配目录已发布服务"
          />
        </div>
      </div>

      <!-- Expire Date -->
      <div>
        <div class="mb-6px text-13px font-600 text-slate-800 dark:text-slate-200">申请使用截止日期</div>
        <NDatePicker
          v-model:formatted-value="form.expireDate"
          type="date"
          value-format="yyyy-MM-dd"
          clearable
          class="w-full"
          placeholder="可选：留空表示按单位年度授权周期管理"
          :is-date-disabled="disablePastDate"
        />
      </div>

      <!-- Scene -->
      <div>
        <div class="mb-6px text-13px font-600 text-slate-800 dark:text-slate-200">
          业务使用场景与用途说明
          <span class="text-rose-500">*</span>
        </div>
        <NInput
          v-model:value="form.applyScene"
          type="textarea"
          :rows="3"
          maxlength="500"
          show-count
          placeholder="请说明所属警种业务系统、研判/办案场景及预期调用频次..."
        />
      </div>

      <!-- Masking & Security -->
      <div>
        <div class="mb-6px text-13px font-600 text-slate-800 dark:text-slate-200">
          脱敏与安全防护要求
          <span v-if="isHighSensitive" class="text-rose-500">*</span>
        </div>
        <NInput
          v-model:value="form.maskRequirement"
          type="textarea"
          :rows="2"
          maxlength="500"
          show-count
          placeholder="说明需脱敏字段、IP/账号范围限制或水印留痕要求..."
        />
      </div>
    </div>

    <template #footer>
      <div class="flex justify-end gap-8px">
        <NButton @click="visible = false">取消</NButton>
        <NButton type="primary" :loading="submitting" @click="handleSubmit">
          {{ isAutoApproveEligible ? '提交并即时授权' : '提交共享审批' }}
        </NButton>
      </div>
    </template>
  </NModal>
</template>
