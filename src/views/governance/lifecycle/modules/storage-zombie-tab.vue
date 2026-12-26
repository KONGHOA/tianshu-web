<script setup lang="ts">
import { computed, h, onMounted, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { NButton, NPopconfirm, NSpace, NTag } from 'naive-ui';
import type { DataTableColumns } from 'naive-ui';
import {
  fetchDispatchLifecycleTicket,
  fetchExemptLifecycleFinding,
  fetchGetLifecycleFindingPage,
  fetchRunLifecycleInspect
} from '@/service/api/governance';
import { useAuth } from '@/hooks/business/auth';
import OrgCategoryBadge from '@/components/custom/org-category-badge.vue';

defineOptions({ name: 'StorageZombieTab' });

const props = defineProps<{
  datasources: Api.Metadata.CatalogTreeNode[];
  canScan: boolean;
  canTicket: boolean;
  externalFindingType?: string | null;
}>();

const emit = defineEmits<{
  (e: 'changed'): void;
}>();

const route = useRoute();
const router = useRouter();
const { hasAuth } = useAuth();
const canViewIncident = computed(() => hasAuth('governance:incident:list'));
const canExploreMetadata = computed(() => hasAuth('metadata:catalog:list'));

const typeMetaMap: Record<string, { label: string; type: 'error' | 'warning' | 'info' }> = {
  ZOMBIE_TABLE: { label: '四源僵尸表', type: 'error' },
  OVERDUE_RETENTION: { label: '超期留存表', type: 'error' },
  EMPTY_TABLE: { label: '空表', type: 'warning' },
  UNOWNED_TABLE: { label: '无主表', type: 'warning' },
  INACTIVE_CYCLE: { label: '非活表(>2周期)', type: 'warning' },
  NO_COMMENT_TABLE: { label: '无注释表', type: 'info' }
};

const actionLabelMap: Record<string, string> = {
  ARCHIVE: '归档冷存',
  OFFLINE_APPLY: '申请下线',
  ASSIGN_OWNER: '认领责任人',
  EXTEND_TTL: '清理或延期',
  COMPLETE_COMMENT: '补全业务注释'
};

const loading = ref(false);
const scanning = ref(false);
const typeFilter = ref<string | null>(null);
const statusFilter = ref<string | null>('OPEN');
const dsFilter = ref<CommonType.IdType | null>(null);
const keyword = ref('');
const rows = ref<Api.GovernanceLifecycle.Finding[]>([]);
const page = ref(1);
const total = ref(0);

function formatBytes(bytes: number) {
  if (!bytes || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

function parseEvidenceBadges(jsonStr: string, findingType: string): string[] {
  const tags: string[] = [];
  try {
    const obj = JSON.parse(jsonStr || '{}');
    if (obj.profileStale) tags.push(`探查:${obj.profileStale}`);
    if (obj.lineageOutDegree !== undefined) tags.push(`下游血缘:${obj.lineageOutDegree}`);
    if (obj.recentServiceCalls !== undefined) tags.push(`服务调用:${obj.recentServiceCalls}`);
    if (obj.catalogActivity) tags.push(`目录:${obj.catalogActivity}`);
    if (obj.retentionPeriod) tags.push(`留存:${obj.retentionPeriod}`);
    if (obj.staleDays !== undefined && obj.maxAllowedDays !== undefined) {
      tags.push(`停滞${obj.staleDays}天/上限${obj.maxAllowedDays}天`);
    }
    if (obj.inactiveDays !== undefined && obj.cycleLimitDays !== undefined) {
      tags.push(`未更新${obj.inactiveDays}天/2周期${obj.cycleLimitDays}天`);
    }
    if (obj.updateCycleCode) tags.push(`周期码:${obj.updateCycleCode}`);
    if (obj.rowCount !== undefined && findingType === 'EMPTY_TABLE') {
      tags.push(`当前行数:${obj.rowCount}`);
    }
    if (obj.reason && typeof obj.reason === 'string') {
      tags.push(obj.reason);
    }
  } catch {
    // ignore malformed json
  }
  if (tags.length === 0) {
    if (findingType === 'EMPTY_TABLE') tags.push('物理表记录数为 0');
    else if (findingType === 'UNOWNED_TABLE') tags.push('未指派资产责任人');
    else if (findingType === 'NO_COMMENT_TABLE') tags.push('缺失业务中文注释');
    else if (findingType === 'INACTIVE_CYCLE') tags.push('超2个更新周期无刷新');
    else if (findingType === 'OVERDUE_RETENTION') tags.push('超出留存期限要求');
    else tags.push('四源低活跃待核查');
  }
  return tags;
}

async function loadFindings() {
  loading.value = true;
  try {
    const { data, error } = await fetchGetLifecycleFindingPage({
      findingType: typeFilter.value || undefined,
      handleStatus: statusFilter.value || undefined,
      dsId: dsFilter.value || undefined,
      keyword: keyword.value || undefined,
      pageNum: page.value,
      pageSize: 12
    });
    if (!error && data) {
      rows.value = data.rows || [];
      total.value = Number(data.total || 0);
    }
  } finally {
    loading.value = false;
  }
}

async function handleRunInspect() {
  scanning.value = true;
  try {
    const { data, error } = await fetchRunLifecycleInspect({
      dsId: dsFilter.value || undefined,
      zombieDaysThreshold: 30
    });
    if (!error && data) {
      window.$message?.success(
        `四源生命周期体检完成：扫描 ${data.scannedTables} 张表，识别僵尸表 ${data.zombieCount} 张、空表 ${data.emptyCount} 张、无主表 ${data.unownedCount} 张，活表率 ${data.activeTableRate}%`
      );
      page.value = 1;
      await loadFindings();
      emit('changed');
    }
  } finally {
    scanning.value = false;
  }
}

async function handleDispatchTicket(findingId: CommonType.IdType) {
  const { data, error } = await fetchDispatchLifecycleTicket(findingId);
  if (!error) {
    window.$message?.success(`已安全生成统一整改工单 (#${data})，请前往「问题与整改工单」跟进闭环（严禁直接物理删表）`);
    loadFindings();
    emit('changed');
  }
}

async function handleExempt(findingId: CommonType.IdType) {
  const { error } = await fetchExemptLifecycleFinding(findingId, '业务确认低频留存，加入豁免白名单');
  if (!error) {
    window.$message?.success('已加入生命周期豁免白名单');
    loadFindings();
    emit('changed');
  }
}

const columns: DataTableColumns<Api.GovernanceLifecycle.Finding> = [
  {
    title: '体检问题类型',
    key: 'findingType',
    width: 132,
    render: row => {
      const m = typeMetaMap[row.findingType] || { label: row.findingType, type: 'info' };
      return h(NTag, { size: 'small', bordered: false, type: m.type }, { default: () => m.label });
    }
  },
  {
    title: '目标物理表与数据源',
    key: 'tableName',
    minWidth: 190,
    render: row =>
      h('div', { class: 'flex flex-col gap-3px' }, [
        canExploreMetadata.value && row.tableId
          ? h(
              'button',
              {
                type: 'button',
                class:
                  'cursor-pointer border-none bg-transparent p-0 text-left text-13px font-600 text-blue-600 hover:underline dark:text-sky-400',
                onClick: () =>
                  router.push({
                    path: '/metadata/explorer',
                    query: { tableId: String(row.tableId), dsId: row.dsId ? String(row.dsId) : undefined }
                  })
              },
              row.tableName
            )
          : h('div', { class: 'text-13px font-600 text-slate-800 dark:text-slate-100' }, row.tableName),
        h('div', { class: 'flex flex-wrap items-center gap-6px text-11px text-slate-500 dark:text-slate-400' }, [
          h('span', {}, row.dsName || `数据源#${row.dsId}`),
          row.orgLayerCode ? h(OrgCategoryBadge, { size: 'xs', code: row.orgLayerCode }) : null
        ])
      ])
  },
  {
    title: '规模 (行 / 容量)',
    key: 'storageBytes',
    width: 155,
    align: 'right',
    render: row => `${Number(row.rowCount || 0).toLocaleString()} 行 · ${formatBytes(row.storageBytes)}`
  },
  {
    title: '四源交叉判定证据',
    key: 'evidenceJson',
    minWidth: 260,
    render: row => {
      const badges = parseEvidenceBadges(row.evidenceJson, row.findingType);
      return h(NSpace, { size: 4, wrap: true }, () =>
        badges.map(b => h(NTag, { size: 'tiny', bordered: false }, { default: () => b }))
      );
    }
  },
  {
    title: '建议动作',
    key: 'recommendAction',
    width: 105,
    render: row => actionLabelMap[row.recommendAction] || row.recommendAction
  },
  {
    title: '处置状态',
    key: 'handleStatus',
    width: 96,
    render: row =>
      h(
        NTag,
        {
          size: 'small',
          bordered: false,
          type:
            row.handleStatus === 'RESOLVED'
              ? 'success'
              : row.handleStatus === 'TICKETED'
                ? 'info'
                : row.handleStatus === 'EXEMPTED'
                  ? 'default'
                  : 'warning'
        },
        {
          default: () =>
            row.handleStatus === 'TICKETED'
              ? '已发工单'
              : row.handleStatus === 'RESOLVED'
                ? '已解决'
                : row.handleStatus === 'EXEMPTED'
                  ? '已豁免'
                  : '待处置'
        }
      )
  },
  {
    title: '操作',
    key: 'actions',
    width: 155,
    fixed: 'right',
    render: row =>
      row.handleStatus === 'OPEN' && props.canTicket
        ? h(NSpace, { size: 6 }, () => [
            h(
              NButton,
              { size: 'tiny', type: 'primary', quaternary: true, onClick: () => handleDispatchTicket(row.findingId) },
              { default: () => '发起整改工单' }
            ),
            h(
              NPopconfirm,
              { onPositiveClick: () => handleExempt(row.findingId) },
              {
                trigger: () => h(NButton, { size: 'tiny', quaternary: true }, { default: () => '豁免' }),
                default: () => '确认将该表加入生命周期豁免白名单？'
              }
            )
          ])
        : row.incidentId && canViewIncident.value
          ? h(
              NButton,
              {
                size: 'tiny',
                type: 'info',
                quaternary: true,
                onClick: () =>
                  router.push({ path: '/governance/incident', query: { incidentId: String(row.incidentId) } })
              },
              { default: () => `工单 #${row.incidentId}` }
            )
          : h(
              'span',
              { class: 'text-12px text-slate-500 dark:text-slate-400' },
              row.incidentId ? `工单 #${row.incidentId}` : '—'
            )
  }
];

defineExpose({ handleRunInspect });

watch(
  () => props.externalFindingType,
  val => {
    if (val !== undefined && val !== typeFilter.value) {
      typeFilter.value = val;
      page.value = 1;
      loadFindings();
    }
  }
);

watch(
  () => [route.query.findingType, route.query.keyword] as const,
  ([ft, kw]) => {
    let changed = false;
    if (typeof ft === 'string' && ft && typeFilter.value !== ft) {
      typeFilter.value = ft;
      changed = true;
    }
    if (typeof kw === 'string' && kw && keyword.value !== kw) {
      keyword.value = kw;
      changed = true;
    }
    if (changed) {
      page.value = 1;
      loadFindings();
    }
  },
  { immediate: true }
);

onMounted(() => {
  loadFindings();
});
</script>

<template>
  <NCard :bordered="false" class="rd-12px border border-slate-200/75 dark:border-white/8">
    <div class="mb-14px flex flex-wrap items-center justify-between gap-10px">
      <div class="flex flex-wrap items-center gap-8px">
        <NSelect
          v-model:value="typeFilter"
          size="small"
          clearable
          placeholder="问题类型"
          :options="Object.entries(typeMetaMap).map(([value, m]) => ({ label: m.label, value }))"
          class="w-150px"
          @update:value="
            page = 1;
            loadFindings();
          "
        />
        <NSelect
          v-model:value="statusFilter"
          size="small"
          clearable
          placeholder="处置状态"
          :options="[
            { label: '待处置', value: 'OPEN' },
            { label: '已发工单', value: 'TICKETED' },
            { label: '已豁免', value: 'EXEMPTED' },
            { label: '已解决', value: 'RESOLVED' }
          ]"
          class="w-120px"
          @update:value="
            page = 1;
            loadFindings();
          "
        />
        <NSelect
          v-model:value="dsFilter"
          size="small"
          clearable
          placeholder="筛选数据源"
          :options="props.datasources.map(d => ({ label: d.label, value: d.id }))"
          class="w-180px"
          @update:value="
            page = 1;
            loadFindings();
          "
        />
        <NInput
          v-model:value="keyword"
          size="small"
          clearable
          placeholder="搜索表名..."
          class="w-170px"
          @keyup.enter="
            page = 1;
            loadFindings();
          "
        />
      </div>

      <NButton
        v-if="canScan && dsFilter"
        size="small"
        type="info"
        secondary
        :loading="scanning"
        @click="handleRunInspect"
      >
        体检当前数据源
      </NButton>
    </div>

    <NDataTable
      size="small"
      :loading="loading"
      :columns="columns"
      :data="rows"
      :scroll-x="1040"
      :bordered="false"
      striped
    />
    <div class="mt-12px flex justify-end">
      <NPagination v-model:page="page" :item-count="total" :page-size="12" size="small" @update:page="loadFindings" />
    </div>
  </NCard>
</template>
