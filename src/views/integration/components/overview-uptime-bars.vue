<script setup lang="ts">
import { computed } from 'vue';
import { NButton, NTooltip } from 'naive-ui';

defineOptions({ name: 'OverviewUptimeBars' });

const props = defineProps<{
  clusters: Api.Integration.EngineCluster[];
  channels: Api.Integration.OverviewChannelUptime[];
  testingClusterId?: CommonType.IdType | null;
  canManage?: boolean;
  canProbe?: boolean;
}>();

const emit = defineEmits<{
  (e: 'testCluster', clusterId: CommonType.IdType): void;
  (e: 'manageClusters'): void;
  (e: 'openDatasources'): void;
}>();

const enabledClusters = computed(() => props.clusters.filter(c => c.status !== '0'));

function engineShortLabel(type: string) {
  if (type === 'SEATUNNEL_ZETA') return '计算';
  if (type === 'DOLPHINSCHEDULER') return '调度';
  return type;
}

function clusterStatusMeta(status: string) {
  const s = (status || '').toUpperCase();
  if (s === 'ONLINE') {
    return {
      label: '在线',
      symbol: '●',
      cls: 'text-[#009A29] bg-[#009A29]/10 dark:text-emerald-300 dark:bg-emerald-400/15'
    };
  }
  if (s === 'OFFLINE') {
    return {
      label: '离线',
      symbol: '▲',
      cls: 'text-[#CB2634] bg-[#CB2634]/12 font-600 dark:text-rose-300 dark:bg-rose-500/20'
    };
  }
  if (s === 'DEGRADED') {
    return {
      label: '降级',
      symbol: '▲',
      cls: 'text-[#D25F00] bg-[#D25F00]/12 font-600 dark:text-amber-300 dark:bg-amber-500/20'
    };
  }
  return {
    label: '待探活',
    symbol: '○',
    cls: 'text-slate-500 bg-slate-500/10 dark:text-slate-400 dark:bg-white/8'
  };
}

function slotColorClass(state: Api.Integration.OverviewUptimeSlot['state']) {
  if (state === 'down') return 'bg-[#CB2634] hover:brightness-110 dark:bg-rose-500';
  if (state === 'degraded') return 'bg-[#D25F00] hover:brightness-110 dark:bg-amber-500';
  if (state === 'up')
    return 'bg-[#009A29]/32 hover:bg-[#009A29]/60 dark:bg-emerald-400/32 dark:hover:bg-emerald-400/60';
  return 'bg-slate-900/[0.06] dark:bg-white/[0.07]';
}

function slotStateLabel(state: Api.Integration.OverviewUptimeSlot['state']) {
  if (state === 'down') return '断连';
  if (state === 'degraded') return '延迟预警';
  if (state === 'up') return '正常';
  return '无记录';
}

function formatPct(pct?: number | null) {
  if (pct === null || pct === undefined) return '—';
  return pct >= 100 ? '100%' : `${pct.toFixed(1)}%`;
}
</script>

<template>
  <section
    class="flex flex-col rd-12px border border-slate-900/[0.08] bg-white p-16px shadow-[0_1px_2px_rgba(0,0,0,0.03)] dark:border-white/[0.09] dark:bg-[#1c1c1c]"
  >
    <div class="mb-12px flex items-center justify-between gap-8px">
      <div class="flex items-center gap-8px">
        <h2 class="m-0 text-14px text-slate-900 font-600 dark:text-slate-100">引擎与数据源通道</h2>
        <span class="text-12px text-slate-500 tabular-nums dark:text-slate-400">
          {{ enabledClusters.length }} 引擎 · {{ channels.length }} 源通道
        </span>
      </div>
      <NButton v-if="canManage" size="tiny" text type="primary" @click="emit('manageClusters')">管理集群 →</NButton>
    </div>

    <!-- 计算与调度引擎（仅展示真实当前探活态，不伪造历史格） -->
    <div class="flex flex-col divide-y divide-slate-900/[0.06] dark:divide-white/[0.07]">
      <div
        v-for="c in enabledClusters"
        :key="String(c.clusterId)"
        class="flex items-center justify-between gap-10px py-8px first:pt-2px"
      >
        <div class="min-w-0 flex items-center gap-8px">
          <span
            class="inline-flex shrink-0 items-center rd-4px bg-slate-900/[0.05] px-6px py-1px font-mono text-11px text-slate-600 dark:bg-white/[0.08] dark:text-slate-300"
          >
            {{ engineShortLabel(c.engineType) }}
          </span>
          <NTooltip placement="top">
            <template #trigger>
              <span class="truncate text-13px text-slate-800 font-500 dark:text-slate-100">{{ c.clusterName }}</span>
            </template>
            <div class="text-12px leading-relaxed">
              <div class="font-600">{{ c.clusterName }}</div>
              <div v-if="canManage && c.endpointUrl" class="font-mono opacity-85">{{ c.endpointUrl }}</div>
              <div class="opacity-75">{{ c.lastCheckMsg || '等待探活' }}</div>
              <div v-if="c.lastCheckTime" class="opacity-70 tabular-nums">探活于 {{ c.lastCheckTime }}</div>
            </div>
          </NTooltip>
        </div>

        <div class="flex shrink-0 items-center gap-8px">
          <span
            class="inline-flex items-center gap-4px rd-full px-8px py-2px text-11.5px leading-tight"
            :class="clusterStatusMeta(c.healthStatus).cls"
          >
            <span aria-hidden="true">{{ clusterStatusMeta(c.healthStatus).symbol }}</span>
            <span>{{ clusterStatusMeta(c.healthStatus).label }}</span>
          </span>
          <NButton
            v-if="canProbe"
            size="tiny"
            quaternary
            :loading="String(testingClusterId) === String(c.clusterId)"
            @click="emit('testCluster', c.clusterId)"
          >
            探活
          </NButton>
        </div>
      </div>

      <div v-if="!enabledClusters.length" class="flex items-center justify-between py-8px text-12.5px text-slate-500">
        <span>暂未配置计算或调度引擎集群</span>
        <NButton v-if="canManage" size="tiny" type="primary" secondary @click="emit('manageClusters')">
          配置集群
        </NButton>
      </div>
    </div>

    <!-- 分隔线 + 数据源通道近 24 次 1min 探活 Uptime Bars -->
    <div class="mt-10px border-t border-slate-900/[0.07] pt-12px dark:border-white/[0.08]">
      <div class="mb-8px flex items-center justify-between text-12px text-slate-500 dark:text-slate-400">
        <span>数据源通道 · 近 24 次探活（1m）</span>
        <span class="hidden items-center gap-10px sm:inline-flex">
          <span class="inline-flex items-center gap-4px">
            <i class="h-8px w-8px inline-block rd-2px bg-[#009A29]/35 dark:bg-emerald-400/35" />
            正常
          </span>
          <span class="inline-flex items-center gap-4px">
            <i class="h-8px w-8px inline-block rd-2px bg-[#D25F00]" />
            慢
          </span>
          <span class="inline-flex items-center gap-4px">
            <i class="h-8px w-8px inline-block rd-2px bg-[#CB2634]" />
            断连
          </span>
        </span>
      </div>

      <div v-if="channels.length" class="flex flex-col gap-12px">
        <div v-for="ch in channels" :key="ch.key" class="flex flex-col gap-5px">
          <div class="flex items-center justify-between gap-8px text-13px">
            <div class="min-w-0 flex items-center gap-6px">
              <span
                v-if="ch.currentStatus === 'DOWN'"
                class="shrink-0 text-11px text-[#CB2634] font-600 dark:text-rose-400"
                aria-label="通道断连"
              >
                ▲
              </span>
              <span
                v-else-if="ch.currentStatus === 'DEGRADED'"
                class="shrink-0 text-11px text-[#D25F00] font-600 dark:text-amber-400"
                aria-label="延迟预警"
              >
                ▲
              </span>
              <span class="truncate text-slate-800 font-500 dark:text-slate-100">{{ ch.name }}</span>
              <span class="hidden shrink-0 font-mono text-11px text-slate-400 sm:inline">{{ ch.subType }}</span>
            </div>
            <div class="flex shrink-0 items-center gap-10px text-12px tabular-nums">
              <span
                :class="
                  ch.currentStatus === 'DOWN'
                    ? 'text-[#CB2634] font-600 dark:text-rose-400'
                    : ch.currentStatus === 'DEGRADED'
                      ? 'text-[#D25F00] font-600 dark:text-amber-400'
                      : 'text-slate-600 dark:text-slate-300'
                "
              >
                {{ formatPct(ch.uptimePct) }}
              </span>
              <span class="w-48px text-right text-slate-500 dark:text-slate-400">
                {{ ch.latestLatencyMs !== null && ch.latestLatencyMs !== undefined ? `${ch.latestLatencyMs} ms` : '—' }}
              </span>
            </div>
          </div>

          <div
            class="h-22px flex items-stretch gap-2px"
            role="img"
            :aria-label="`${ch.name} 最近 ${ch.probeCount} 次探活可用率 ${formatPct(ch.uptimePct)}`"
          >
            <NTooltip v-for="(slot, idx) in ch.slots" :key="`${ch.key}-${idx}`" placement="top" :delay="80">
              <template #trigger>
                <span
                  tabindex="0"
                  class="flex-1 cursor-default rd-2px transition-all focus-visible:outline-2 focus-visible:outline-[#0E42D2] focus-visible:outline-offset-1"
                  :class="slotColorClass(slot.state)"
                />
              </template>
              <div class="text-12px leading-snug tabular-nums">
                <div class="font-600">
                  {{ ch.name }} · {{ slotStateLabel(slot.state) }}
                  <span v-if="slot.latencyMs !== null && slot.latencyMs !== undefined">· {{ slot.latencyMs }} ms</span>
                </div>
                <div v-if="slot.time" class="mt-2px opacity-80">{{ slot.time }}</div>
                <div v-if="slot.detail" class="mt-2px max-w-260px opacity-75">{{ slot.detail }}</div>
              </div>
            </NTooltip>
          </div>
        </div>

        <div class="flex items-center justify-between text-11px text-slate-400">
          <span>24 次前</span>
          <span>最新探活</span>
        </div>
      </div>

      <div
        v-else
        class="flex items-center justify-between rd-8px bg-slate-900/[0.03] px-12px py-10px text-12.5px text-slate-500 dark:bg-white/[0.04]"
      >
        <span>暂无启用中的接入数据源通道</span>
        <NButton size="tiny" type="primary" secondary @click="emit('openDatasources')">配置数据源</NButton>
      </div>
    </div>
  </section>
</template>
