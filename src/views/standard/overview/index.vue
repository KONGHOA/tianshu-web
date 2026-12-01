<script setup lang="ts">
import { computed, onMounted } from 'vue';
import { useRouter } from 'vue-router';
import { useAuth } from '@/hooks/business/auth';
import DocumentPanel from '../components/document-panel.vue';
import { useStandardContext, useStandardDicts } from '../components/use-standard-context';

defineOptions({ name: 'StandardOverview' });

useStandardDicts();

const router = useRouter();
const { hasAuth } = useAuth();
const canSniffMapping = computed(() => hasAuth(['governance:standard:sniff', 'governance:standard:mapping']));

const { overviewLoading, overview, qtnStats, hasApprovalPower, refreshStandardContext } = useStandardContext();

function goTo(path: string, query?: Record<string, string>) {
  router.push({ path, query });
}

onMounted(() => {
  refreshStandardContext(true);
});
</script>

<template>
  <div class="min-h-560px flex-col-stretch gap-12px">
    <!-- 顶部 4 张可点击穿透 KPI 态势卡 -->
    <NSpin :show="overviewLoading">
      <div class="grid grid-cols-1 gap-12px md:grid-cols-2 xl:grid-cols-4">
        <NCard
          size="small"
          :bordered="false"
          class="card-wrapper cursor-pointer transition-all hover:shadow"
          @click="goTo('/standard/assets', { tab: 'elements' })"
        >
          <div class="text-12px text-slate-500">数据元</div>
          <div class="mt-6px flex items-baseline gap-8px">
            <span class="font-bold text-24px text-primary">{{ overview?.deStandardCount ?? 0 }}</span>
            <span class="text-12px text-slate-400">/ 共 {{ overview?.deTotalCount ?? 0 }} 项</span>
          </div>
          <div class="mt-4px flex flex-wrap gap-6px text-11px text-slate-500">
            <span>关联码表 {{ overview?.deWithCodeSetCount ?? 0 }}</span>
            <span>· 规则链 {{ overview?.deWithRuleChainCount ?? 0 }}</span>
            <span>· 安全分级 {{ overview?.deWithSecurityRuleCount ?? 0 }}</span>
          </div>
        </NCard>

        <NCard
          size="small"
          :bordered="false"
          class="card-wrapper cursor-pointer transition-all hover:shadow"
          @click="goTo('/standard/assets', { tab: 'codeSets' })"
        >
          <div class="text-12px text-slate-500">代码集与限定词</div>
          <div class="mt-6px flex items-baseline gap-8px">
            <span class="font-bold text-24px text-emerald-600">{{ overview?.codeSetStandardCount ?? 0 }}</span>
            <span class="text-12px text-slate-400">
              代码集 ({{ overview?.codeItemTotalCount ?? 0 }} 码值) · {{ overview?.dqStandardCount ?? 0 }} 限定词
            </span>
          </div>
          <div class="mt-4px text-11px text-slate-500">
            标准依据文档 {{ overview?.documentCount ?? 0 }} 份 · 支持树形防成环与历史继任归并
          </div>
        </NCard>

        <NCard
          size="small"
          :bordered="false"
          class="card-wrapper cursor-pointer transition-all hover:shadow"
          @click="goTo('/standard/compliance', { tab: 'quarantine' })"
        >
          <div class="text-12px text-slate-500">GA/DSJ 232 脏码隔离与暂留观察</div>
          <div class="mt-6px flex items-baseline gap-8px">
            <span class="font-bold text-24px text-rose-600">{{ qtnStats?.openDirtyCount ?? 0 }}</span>
            <span class="text-12px text-slate-400">
              待处脏码 · 原值暂留 {{ qtnStats?.openRawPendingCount ?? 0 }} 项
            </span>
          </div>
          <div class="mt-4px text-11px text-slate-500">
            已补码回流 {{ qtnStats?.fixedCount ?? 0 }} · 升格收录 {{ qtnStats?.promotedCount ?? 0 }} · 滤除
            {{ qtnStats?.dismissedCount ?? 0 }}
          </div>
        </NCard>

        <NCard
          size="small"
          :bordered="false"
          class="card-wrapper cursor-pointer transition-all hover:shadow"
          @click="goTo('/standard/approval', { tab: 'approval' })"
        >
          <div class="text-12px text-slate-500">
            {{ hasApprovalPower ? 'GA/T 541 审批待办 / 归档' : '我的标准申报 / 归档' }}
          </div>
          <div class="mt-6px flex items-baseline gap-8px">
            <span class="font-bold text-24px text-amber-600">
              {{ hasApprovalPower ? (overview?.myTodoOrderCount ?? 0) : (overview?.myReturnedOrderCount ?? 0) }}
            </span>
            <span class="text-12px text-slate-400">
              {{ hasApprovalPower ? '待我审批' : '退回待改' }} · 全库审批中 {{ overview?.pendingOrderCount ?? 0 }} ·
              归档
              {{ overview?.archiveTotalCount ?? 0 }}
            </span>
          </div>
          <div class="mt-4px text-11px text-slate-500">
            全员默认可提交 · 审批权限按账户 RBAC 严格授权（Staging 零脏写）
          </div>
        </NCard>
      </div>
    </NSpin>

    <!-- 高频快捷发起入口 -->
    <NCard size="small" :bordered="false" class="card-wrapper" content-class="!px-14px !py-8px">
      <div class="flex flex-wrap items-center justify-between gap-8px">
        <span class="font-medium text-13px text-slate-600 dark:text-slate-300">快捷操作</span>
        <NSpace size="small">
          <NButton
            v-if="canSniffMapping"
            size="small"
            type="info"
            secondary
            @click="goTo('/standard/compliance', { tab: 'mapping', action: 'workbench' })"
          >
            零扫库智能落码
          </NButton>
          <NButton
            size="small"
            type="primary"
            secondary
            @click="goTo('/standard/assets', { tab: 'codeSets', action: 'create' })"
          >
            + 新建代码集
          </NButton>
          <NButton
            size="small"
            type="primary"
            secondary
            @click="goTo('/standard/assets', { tab: 'qualifiers', action: 'create' })"
          >
            + 新建限定词
          </NButton>
          <NButton size="small" type="primary" @click="goTo('/standard/assets', { tab: 'elements', action: 'create' })">
            + 注册数据元
          </NButton>
        </NSpace>
      </div>
    </NCard>

    <!-- 常驻标准依据文档库主视图 -->
    <DocumentPanel @changed="refreshStandardContext(true)" />
  </div>
</template>
