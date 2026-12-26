<script setup lang="ts">
import { computed, ref } from 'vue';
import {
  JOB_MODE_OPTIONS,
  MISSED_FIRE_OPTIONS,
  PIPELINE_STAGE_OPTIONS,
  SCHEDULE_PRESET_OPTIONS,
  SUBMIT_CHANNEL_OPTIONS
} from './int-constants';
import IntTermHelp from './int-term-help.vue';

defineOptions({ name: 'StudioScheduleCard' });

export interface ScheduleFormState {
  jobMode: string;
  executionMode: 'PERIODIC' | 'ONCE' | 'REALTIME';
  syncType: string;
  pipelineStage: string;
  submitChannel: string;
  zetaClusterId: CommonType.IdType | null;
  dsClusterId: CommonType.IdType | null;
  cronExpr: string;
  missedFirePolicy: string;
}

interface Props {
  form: ScheduleFormState;
  zetaOptions: Array<{ label: string; value: CommonType.IdType }>;
  dsClusterOptions: Array<{ label: string; value: CommonType.IdType }>;
  cronPreviewTimes: string[];
  cronPreviewLoading?: boolean;
  hasStreamCronConflict?: boolean;
}

const props = withDefaults(defineProps<Props>(), {
  cronPreviewLoading: false,
  hasStreamCronConflict: false
});

const emit = defineEmits<{
  previewCron: [];
  patch: [partial: Partial<ScheduleFormState>];
}>();

const showAdvancedChannel = ref(false);

const activePresetKey = computed<string>(() => {
  if (props.form.jobMode === 'STREAMING' || props.form.syncType === 'CDC') return 'REALTIME';
  if (props.form.executionMode === 'ONCE') return 'ONCE';
  const cron = (props.form.cronExpr || '').trim();
  if (cron === '0 0 2 * * ?') return 'DAILY_02';
  if (cron === '0 0 * * * ?') return 'HOURLY';
  if (cron === '0 0/15 * * * ?') return 'EVERY_15M';
  return 'CUSTOM';
});

function selectPreset(preset: (typeof SCHEDULE_PRESET_OPTIONS)[number]) {
  if (preset.key === 'REALTIME') {
    emit('patch', {
      jobMode: 'STREAMING',
      executionMode: 'REALTIME',
      syncType: 'CDC',
      submitChannel: 'ZETA_DIRECT',
      cronExpr: ''
    });
    return;
  }
  const next: Partial<ScheduleFormState> = {};
  if (props.form.jobMode === 'STREAMING') next.jobMode = 'BATCH';
  if (props.form.syncType === 'CDC') next.syncType = 'INCREMENT';
  if (props.form.submitChannel === 'ZETA_DIRECT') next.submitChannel = 'DOLPHIN_ZETA_REST';
  if (preset.key === 'ONCE') {
    next.executionMode = 'ONCE';
    next.cronExpr = '';
    emit('patch', next);
    return;
  }
  next.executionMode = 'PERIODIC';
  if (preset.key !== 'CUSTOM') {
    next.cronExpr = preset.cron;
  } else if (!props.form.cronExpr?.trim()) {
    next.cronExpr = '0 0 2 * * ?';
  }
  emit('patch', next);
}

const channelSummary = computed(() => {
  const ch = SUBMIT_CHANNEL_OPTIONS.find(o => o.value === props.form.submitChannel)?.label || props.form.submitChannel;
  const st = PIPELINE_STAGE_OPTIONS.find(o => o.value === props.form.pipelineStage)?.label || props.form.pipelineStage;
  return `${st} · ${ch}`;
});
</script>

<template>
  <div class="flex flex-col gap-12px">
    <NAlert v-if="hasStreamCronConflict" type="error" size="small">
      防呆提醒：实时流/整库多表模式不可同时配置定时表达式，请选择「实时常驻（CDC）」预设或清空 Cron 表达式。
    </NAlert>

    <!-- 1. 自然语言 6 态执行频率预设卡（一键自动对齐模式与通道，消除 Cron/流冲突） -->
    <div class="grid grid-cols-2 gap-8px sm:grid-cols-3 lg:grid-cols-6">
      <button
        v-for="preset in SCHEDULE_PRESET_OPTIONS"
        :key="preset.key"
        type="button"
        class="flex flex-col cursor-pointer gap-3px rd-9px border px-11px py-9px text-left transition-all"
        :class="
          activePresetKey === preset.key
            ? 'border-primary bg-primary/[0.07] shadow-[0_0_0_1px_rgba(var(--primary-color),0.2)] dark:bg-primary/18'
            : 'border-[#0F172A]/[0.08] bg-[#F8FAFC] hover:border-primary/40 hover:bg-white dark:border-white/10 dark:bg-white/[0.025] dark:hover:bg-white/[0.05]'
        "
        @click="selectPreset(preset)"
      >
        <span
          class="text-12.5px font-600"
          :class="
            activePresetKey === preset.key ? 'text-primary dark:text-sky-300' : 'text-[#0F172A] dark:text-[#F1F5F9]'
          "
        >
          {{ preset.label }}
        </span>
        <span class="text-11px text-[#64748B] leading-snug dark:text-[#98A2B3]">{{ preset.desc }}</span>
      </button>
    </div>

    <!-- 2. 周期定时细调区（仅在周期定时态下呈现，一次性/实时常驻态自动隐藏，零冗余噪音） -->
    <div
      v-if="activePresetKey !== 'ONCE' && activePresetKey !== 'REALTIME'"
      class="grid grid-cols-1 gap-12px rd-9px border border-[#0F172A]/[0.07] bg-[#F8FAFC] p-12px md:grid-cols-12 dark:border-white/10 dark:bg-white/[0.025]"
    >
      <div class="flex flex-col gap-4px md:col-span-7">
        <span class="text-12px text-[#526074] font-500 dark:text-[#98A2B3]">
          <IntTermHelp term="cron" label="定时表达式（Cron）" />
        </span>
        <NInputGroup>
          <NInput
            :value="form.cronExpr"
            size="small"
            class="font-mono"
            placeholder="0 0 2 * * ?"
            @update:value="v => emit('patch', { cronExpr: v })"
          />
          <NButton
            size="small"
            :disabled="!form.cronExpr?.trim()"
            :loading="cronPreviewLoading"
            @click="emit('previewCron')"
          >
            预览未来 5 次
          </NButton>
        </NInputGroup>
        <div v-if="cronPreviewTimes.length" class="mt-4px flex flex-wrap gap-4px">
          <NTag v-for="t in cronPreviewTimes" :key="t" size="tiny" type="info" :bordered="false">{{ t }}</NTag>
        </div>
      </div>

      <div class="flex flex-col gap-4px md:col-span-5">
        <span class="text-12px text-[#526074] font-500 dark:text-[#98A2B3]">
          <IntTermHelp term="missed_fire" label="失火补偿策略" />
        </span>
        <NSelect
          :value="form.missedFirePolicy"
          size="small"
          :options="MISSED_FIRE_OPTIONS"
          @update:value="v => emit('patch', { missedFirePolicy: v })"
        />
      </div>
    </div>

    <!-- 3. 可折叠高级引擎通道与集群指定（默认折起，一行回显关键通道） -->
    <div class="rd-9px border border-[#0F172A]/[0.07] bg-[#F8FAFC] dark:border-white/10 dark:bg-white/[0.025]">
      <button
        type="button"
        class="w-full flex cursor-pointer items-center justify-between gap-8px border-0 bg-transparent px-12px py-9px text-left transition-colors hover:bg-[#0F172A]/[0.02] dark:hover:bg-white/[0.03]"
        @click="showAdvancedChannel = !showAdvancedChannel"
      >
        <div class="flex items-center gap-6px">
          <icon-carbon-chevron-down v-if="showAdvancedChannel" class="text-14px text-[#526074]" />
          <icon-carbon-chevron-right v-else class="text-14px text-[#526074]" />
          <span class="text-12.5px text-[#0F172A] font-600 dark:text-[#F1F5F9]">高级引擎通道、数仓分层与指定集群</span>
        </div>
        <span class="truncate text-11.5px text-[#64748B] dark:text-[#98A2B3]">{{ channelSummary }}</span>
      </button>

      <div v-if="showAdvancedChannel" class="border-t border-[#0F172A]/[0.06] p-12px dark:border-white/8">
        <NForm label-placement="top" size="small" :show-feedback="false">
          <NGrid :cols="3" :x-gap="12" :y-gap="10">
            <NFormItemGi label="作业运行模式">
              <NSelect
                :value="form.jobMode"
                :options="JOB_MODE_OPTIONS"
                @update:value="v => emit('patch', { jobMode: v })"
              />
            </NFormItemGi>
            <NFormItemGi label="数仓分层阶段">
              <NSelect
                :value="form.pipelineStage"
                :options="PIPELINE_STAGE_OPTIONS"
                @update:value="v => emit('patch', { pipelineStage: v })"
              />
            </NFormItemGi>
            <NFormItemGi label="底层执行与编排通道">
              <NSelect
                :value="form.submitChannel"
                :options="SUBMIT_CHANNEL_OPTIONS"
                @update:value="v => emit('patch', { submitChannel: v })"
              />
            </NFormItemGi>
            <NFormItemGi label="同步计算集群">
              <NSelect
                :value="form.zetaClusterId"
                :options="zetaOptions"
                clearable
                placeholder="默认同步计算集群"
                @update:value="v => emit('patch', { zetaClusterId: v })"
              />
            </NFormItemGi>
            <NFormItemGi label="定时调度集群">
              <NSelect
                :value="form.dsClusterId"
                :options="dsClusterOptions"
                clearable
                placeholder="默认定时调度集群"
                @update:value="v => emit('patch', { dsClusterId: v })"
              />
            </NFormItemGi>
          </NGrid>
        </NForm>
      </div>
    </div>
  </div>
</template>
