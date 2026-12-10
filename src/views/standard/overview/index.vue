<script setup lang="ts">
import { computed, onMounted } from 'vue';
import { useRouter } from 'vue-router';
import type { DropdownOption } from 'naive-ui';
import { useAuth } from '@/hooks/business/auth';
import DocumentPanel from '../components/document-panel.vue';
import { useStandardContext, useStandardDicts } from '../components/use-standard-context';

defineOptions({ name: 'StandardOverview' });

useStandardDicts();

const router = useRouter();
const { hasAuth } = useAuth();
const canSniffMapping = computed(() => hasAuth(['governance:standard:sniff', 'governance:standard:mapping']));

const { overviewLoading, overview, qtnStats, hasApprovalPower, refreshStandardContext } = useStandardContext();

const openDirtyCount = computed(() => qtnStats.value?.openDirtyCount ?? 0);
const myPendingCount = computed(() =>
  hasApprovalPower.value ? (overview.value?.myTodoOrderCount ?? 0) : (overview.value?.myReturnedOrderCount ?? 0)
);

const createAssetOptions: DropdownOption[] = [
  { key: 'codeSet', label: '新建代码集' },
  { key: 'qualifier', label: '新建限定词' }
];

function goTo(path: string, query?: Record<string, string>) {
  router.push({ path, query });
}

function handleCreateAssetSelect(key: string | number) {
  if (key === 'codeSet') {
    goTo('/standard/assets', { tab: 'codeSets', action: 'create' });
  } else if (key === 'qualifier') {
    goTo('/standard/assets', { tab: 'qualifiers', action: 'create' });
  }
}

onMounted(() => {
  refreshStandardContext(true);
});
</script>

<template>
  <div class="min-h-560px flex-col-stretch gap-12px">
    <!-- 顶部一体化全景壳体：命令顶栏（含快捷发起） + 4 列细线可穿透指标带 -->
    <section class="std-shell shrink-0 overflow-hidden">
      <header class="std-header flex flex-wrap items-center justify-between gap-10px px-16px py-11px">
        <div class="flex flex-wrap items-center gap-8px">
          <h1 class="m-0 text-16px text-slate-900 font-600 leading-22px dark:text-slate-100">标准体系总览</h1>
          <span class="std-count-pill tabular-nums">权威依据 {{ overview?.documentCount ?? 0 }} 份</span>
        </div>

        <div class="flex flex-wrap items-center gap-8px">
          <NTooltip trigger="hover">
            <template #trigger>
              <button
                type="button"
                class="std-action-icon std-focusable"
                aria-label="刷新标准体系概览"
                :disabled="overviewLoading"
                @click="refreshStandardContext(true)"
              >
                <icon-carbon-renew class="text-14px" :class="{ 'animate-spin': overviewLoading }" />
              </button>
            </template>
            刷新概览数据
          </NTooltip>

          <button
            v-if="canSniffMapping"
            type="button"
            class="std-action-btn std-focusable"
            @click="goTo('/standard/compliance', { tab: 'mapping', action: 'workbench' })"
          >
            <icon-carbon-flash class="text-14px text-primary" />
            <span>智能落码</span>
          </button>

          <NDropdown
            trigger="click"
            placement="bottom-end"
            :options="createAssetOptions"
            @select="handleCreateAssetSelect"
          >
            <button type="button" class="std-action-btn std-focusable">
              <span>新建基础标准</span>
              <icon-carbon-chevron-down class="text-13px opacity-75" />
            </button>
          </NDropdown>

          <button
            type="button"
            class="std-primary-btn std-focusable"
            @click="goTo('/standard/assets', { tab: 'elements', action: 'create' })"
          >
            <icon-carbon-add class="text-15px" />
            <span>注册数据元</span>
          </button>
        </div>
      </header>

      <NSpin :show="overviewLoading">
        <div
          class="grid grid-cols-1 divide-y divide-slate-200/75 md:grid-cols-2 xl:grid-cols-4 dark:divide-white/8 xl:divide-x xl:divide-y-0"
        >
          <!-- 1. 数据元 -->
          <button
            type="button"
            class="std-kpi-cell std-focusable group"
            @click="goTo('/standard/assets', { tab: 'elements' })"
          >
            <div class="w-full flex items-center justify-between gap-6px">
              <span class="std-muted text-12.5px font-500">数据元</span>
              <icon-carbon-arrow-up-right
                class="std-muted text-14px opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100"
              />
            </div>
            <div class="mt-6px flex flex-wrap items-baseline gap-6px tabular-nums">
              <span class="text-24px text-primary font-700 leading-tight">{{ overview?.deStandardCount ?? 0 }}</span>
              <span class="std-muted text-12px">已发布 / 共 {{ overview?.deTotalCount ?? 0 }} 项</span>
            </div>
            <div class="std-muted mt-6px flex flex-wrap gap-x-8px gap-y-2px text-12px tabular-nums">
              <span>关联码表 {{ overview?.deWithCodeSetCount ?? 0 }}</span>
              <span>· 规则链 {{ overview?.deWithRuleChainCount ?? 0 }}</span>
              <span>· 安全分级 {{ overview?.deWithSecurityRuleCount ?? 0 }}</span>
            </div>
          </button>

          <!-- 2. 代码集与限定词 -->
          <button
            type="button"
            class="std-kpi-cell std-focusable group"
            @click="goTo('/standard/assets', { tab: 'codeSets' })"
          >
            <div class="w-full flex items-center justify-between gap-6px">
              <span class="std-muted text-12.5px font-500">代码集与限定词</span>
              <icon-carbon-arrow-up-right
                class="std-muted text-14px opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100"
              />
            </div>
            <div class="mt-6px flex flex-wrap items-baseline gap-6px tabular-nums">
              <span class="text-24px text-emerald-600 font-700 leading-tight dark:text-emerald-400">
                {{ overview?.codeSetStandardCount ?? 0 }}
              </span>
              <span class="std-muted text-12px">代码集 · {{ overview?.dqStandardCount ?? 0 }} 项限定词</span>
            </div>
            <div class="std-muted mt-6px text-12px tabular-nums">
              收录 {{ overview?.codeItemTotalCount ?? 0 }} 条标准码值 · 依据文档 {{ overview?.documentCount ?? 0 }} 份
            </div>
          </button>

          <!-- 3. 异常码值隔离 -->
          <button
            type="button"
            class="std-kpi-cell std-focusable group"
            @click="goTo('/standard/compliance', { tab: 'quarantine' })"
          >
            <div class="w-full flex items-center justify-between gap-6px">
              <span class="std-muted text-12.5px font-500">异常码值隔离</span>
              <span class="flex items-center gap-4px">
                <span
                  v-if="openDirtyCount > 0"
                  class="inline-flex items-center gap-4px rd-full bg-rose-500/12 px-7px py-1px text-11.5px text-rose-600 font-500 dark:text-rose-400"
                >
                  <span class="h-5px w-5px rd-full bg-rose-500" />
                  待处置
                </span>
                <icon-carbon-arrow-up-right
                  class="std-muted text-14px opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100"
                />
              </span>
            </div>
            <div class="mt-6px flex flex-wrap items-baseline gap-6px tabular-nums">
              <span
                class="text-24px font-700 leading-tight"
                :class="openDirtyCount > 0 ? 'text-rose-600 dark:text-rose-400' : 'text-slate-900 dark:text-slate-100'"
              >
                {{ openDirtyCount }}
              </span>
              <span class="std-muted text-12px">待处脏码 · 原值暂留 {{ qtnStats?.openRawPendingCount ?? 0 }} 项</span>
            </div>
            <div class="std-muted mt-6px text-12px tabular-nums">
              补码回流 {{ qtnStats?.fixedCount ?? 0 }} · 升格收录 {{ qtnStats?.promotedCount ?? 0 }} · 滤除
              {{ qtnStats?.dismissedCount ?? 0 }}
            </div>
          </button>

          <!-- 4. 标准变更审签与归档 -->
          <button
            type="button"
            class="std-kpi-cell std-focusable group"
            @click="goTo('/standard/approval', { tab: 'approval' })"
          >
            <div class="w-full flex items-center justify-between gap-6px">
              <span class="std-muted text-12.5px font-500">
                {{ hasApprovalPower ? '变更审签与归档' : '我的标准申报' }}
              </span>
              <icon-carbon-arrow-up-right
                class="std-muted text-14px opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100"
              />
            </div>
            <div class="mt-6px flex flex-wrap items-baseline gap-6px tabular-nums">
              <span
                class="text-24px font-700 leading-tight"
                :class="
                  myPendingCount > 0 ? 'text-amber-600 dark:text-amber-400' : 'text-slate-900 dark:text-slate-100'
                "
              >
                {{ myPendingCount }}
              </span>
              <span class="std-muted text-12px">
                {{ hasApprovalPower ? '待我审批' : '退回待改' }} · 全库审批中 {{ overview?.pendingOrderCount ?? 0 }}
              </span>
            </div>
            <div class="std-muted mt-6px text-12px tabular-nums">
              已归档标准资产 {{ overview?.archiveTotalCount ?? 0 }} 份 · 变更全程留痕可追溯
            </div>
          </button>
        </div>
      </NSpin>
    </section>

    <!-- 权威标准文档库主视图 -->
    <DocumentPanel @changed="refreshStandardContext(true)" />
  </div>
</template>

<style scoped>
.std-shell {
  background-color: #ffffff;
  border: 1px solid rgba(15, 23, 42, 0.09);
  border-radius: 12px;
  box-shadow: 0 1px 3px rgba(15, 23, 42, 0.04);
}

.dark .std-shell {
  background-color: #1c1c1e;
  border-color: rgba(255, 255, 255, 0.1);
  box-shadow: 0 2px 8px rgba(0, 0, 0, 0.28);
}

.std-header {
  border-bottom: 1px solid rgba(15, 23, 42, 0.08);
}

.dark .std-header {
  border-bottom-color: rgba(255, 255, 255, 0.09);
}

.std-muted {
  color: #5a6577;
}

.dark .std-muted {
  color: #94a3b8;
}

.std-count-pill {
  display: inline-flex;
  align-items: center;
  padding: 2px 9px;
  border-radius: 999px;
  background-color: #f1f5f9;
  color: #475569;
  font-size: 12px;
  font-weight: 500;
}

.dark .std-count-pill {
  background-color: rgba(255, 255, 255, 0.08);
  color: #cbd5e1;
}

.std-kpi-cell {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  width: 100%;
  padding: 15px 18px;
  border: 0;
  background: transparent;
  text-align: left;
  cursor: pointer;
  transition: background-color 0.15s ease;
}

.std-kpi-cell:hover {
  background-color: rgba(15, 23, 42, 0.024);
}

.dark .std-kpi-cell:hover {
  background-color: rgba(255, 255, 255, 0.035);
}

.std-action-btn,
.std-action-icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 5px;
  height: 30px;
  border-radius: 8px;
  border: 1px solid rgba(15, 23, 42, 0.11);
  background-color: #ffffff;
  color: #334155;
  font-size: 12.5px;
  font-weight: 500;
  white-space: nowrap;
  cursor: pointer;
  box-shadow: 0 1px 1.5px rgba(15, 23, 42, 0.04);
  transition:
    background-color 0.15s ease,
    border-color 0.15s ease,
    color 0.15s ease;
}

.std-action-btn {
  padding: 0 11px;
}

.std-action-icon {
  width: 30px;
  padding: 0;
}

.std-action-btn:hover:not(:disabled),
.std-action-icon:hover:not(:disabled) {
  background-color: #f8fafc;
  border-color: rgba(15, 23, 42, 0.18);
  color: #0f172a;
}

.dark .std-action-btn,
.dark .std-action-icon {
  border-color: rgba(255, 255, 255, 0.12);
  background-color: rgba(255, 255, 255, 0.06);
  color: #cbd5e1;
  box-shadow: none;
}

.dark .std-action-btn:hover:not(:disabled),
.dark .std-action-icon:hover:not(:disabled) {
  background-color: rgba(255, 255, 255, 0.11);
  border-color: rgba(255, 255, 255, 0.2);
  color: #ffffff;
}

.std-primary-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 5px;
  height: 30px;
  padding: 0 12px;
  border: 0;
  border-radius: 8px;
  background-color: rgb(var(--primary-color));
  color: #ffffff;
  font-size: 12.5px;
  font-weight: 500;
  white-space: nowrap;
  cursor: pointer;
  box-shadow:
    0 1px 2px rgb(var(--primary-color) / 0.26),
    inset 0 1px 0 rgba(255, 255, 255, 0.16);
  transition: filter 0.15s ease;
}

.std-primary-btn:hover {
  filter: brightness(1.07);
}

.std-primary-btn:active {
  filter: brightness(0.95);
}

.std-focusable:focus-visible {
  outline: 2px solid rgb(var(--primary-color));
  outline-offset: -2px;
}

@media (prefers-reduced-motion: reduce) {
  .std-kpi-cell,
  .std-action-btn,
  .std-action-icon,
  .std-primary-btn {
    transition: none !important;
  }
}
</style>
