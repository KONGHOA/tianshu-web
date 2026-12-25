<script setup lang="ts">
import { computed, h, ref, watch } from 'vue';
import { type DataTableColumns, NButton, NTag } from 'naive-ui';
import { fetchAnalyzeLineageImpact, fetchExportLineageImpactCsv } from '@/service/api/governance';
import { useAuth } from '@/hooks/business/auth';
import DictTag from '@/components/custom/dict-tag.vue';
import OrgCategoryBadge from '@/components/custom/org-category-badge.vue';

defineOptions({ name: 'LineageImpactTable' });

interface Props {
  tableId: CommonType.IdType;
  tableName: string;
  columns?: { columnName: string; displayComment?: string }[];
}

const props = defineProps<Props>();
const emit = defineEmits<{
  (e: 'drillTable', tableId: CommonType.IdType): void;
}>();

const { hasAuth } = useAuth();
const canExportCsv = computed(
  () => hasAuth('governance:lineage:export') || hasAuth('governance:lineage:list') || hasAuth('metadata:catalog:list')
);

const direction = ref<'DOWNSTREAM' | 'UPSTREAM'>('DOWNSTREAM');
const granularity = ref<'TABLE' | 'COLUMN'>('TABLE');
const selectedColumn = ref<string | null>(null);
const maxDepth = ref<number>(5);
const onlyRisk = ref(false);
const keyword = ref('');

const loading = ref(false);
const exporting = ref(false);
const rows = ref<Api.Governance.LineageImpactItem[]>([]);

const columnSelectOptions = computed(() =>
  (props.columns || []).map(c => ({
    label: c.displayComment ? `${c.columnName}（${c.displayComment}）` : c.columnName,
    value: c.columnName
  }))
);

const depthOptions = [
  { label: '1 层', value: 1 },
  { label: '2 层', value: 2 },
  { label: '3 层', value: 3 },
  { label: '4 层', value: 4 },
  { label: '5 层', value: 5 }
];

const riskCount = computed(
  () => rows.value.filter(r => (r.securityRisks && r.securityRisks.length > 0) || r.hasBreakingChange).length
);

async function loadImpact() {
  if (!props.tableId) return;
  loading.value = true;
  try {
    const { data, error } = await fetchAnalyzeLineageImpact({
      tableId: props.tableId,
      direction: direction.value,
      granularity: granularity.value,
      columnName: granularity.value === 'COLUMN' ? selectedColumn.value || undefined : undefined,
      maxDepth: maxDepth.value,
      onlyRisk: onlyRisk.value,
      keyword: keyword.value.trim() || undefined
    });
    if (!error && data) {
      rows.value = data;
    }
  } finally {
    loading.value = false;
  }
}

async function handleExportCsv() {
  if (!props.tableId) return;
  exporting.value = true;
  try {
    const { data, error } = await fetchExportLineageImpactCsv({
      tableId: props.tableId,
      direction: direction.value,
      granularity: granularity.value,
      columnName: granularity.value === 'COLUMN' ? selectedColumn.value || undefined : undefined,
      maxDepth: maxDepth.value,
      onlyRisk: onlyRisk.value,
      keyword: keyword.value.trim() || undefined
    });
    if (!error && data) {
      const blob = data instanceof Blob ? data : new Blob([data], { type: 'text/csv;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `lineage-impact-${props.tableName || props.tableId}-${direction.value.toLowerCase()}.csv`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      window.$message?.success('已导出变更影响评估 CSV 报告');
    }
  } finally {
    exporting.value = false;
  }
}

const tableColumns = computed<DataTableColumns<Api.Governance.LineageImpactItem>>(() => {
  const base: DataTableColumns<Api.Governance.LineageImpactItem> = [
    {
      title: '跳数',
      key: 'hop',
      width: 66,
      align: 'center',
      render: row =>
        h(
          NTag,
          { size: 'tiny', bordered: false, type: row.direction === 'UPSTREAM' ? 'success' : 'warning' },
          { default: () => (row.direction === 'UPSTREAM' ? `-${row.hop}` : `+${row.hop}`) }
        )
    },
    {
      title: '波及资产 / 表名',
      key: 'tableName',
      minWidth: 210,
      ellipsis: { tooltip: true },
      render: row => {
        const canDrill = Boolean(row.entityId) && ['TABLE', 'VIEW'].includes(row.entityType);
        return h('div', { class: 'flex flex-col gap-2px' }, [
          canDrill
            ? h(
                NButton,
                {
                  text: true,
                  type: 'primary',
                  size: 'small',
                  class: '!justify-start font-mono font-600',
                  onClick: () => emit('drillTable', row.entityId!)
                },
                { default: () => row.tableName }
              )
            : h('span', { class: 'font-mono font-600 text-12.5px' }, row.tableName),
          row.displayName && row.displayName !== row.tableName
            ? h('span', { class: 'text-11px text-slate-400 truncate' }, row.displayName)
            : null
        ]);
      }
    }
  ];

  if (granularity.value === 'COLUMN') {
    base.push(
      {
        title: '上游源字段',
        key: 'sourceColumn',
        width: 140,
        ellipsis: { tooltip: true },
        render: row =>
          h('span', { class: 'font-mono text-12px text-emerald-700 dark:text-emerald-300' }, row.sourceColumn || '-')
      },
      {
        title: '下游受影响字段',
        key: 'affectedColumn',
        width: 150,
        ellipsis: { tooltip: true },
        render: row =>
          h(
            'span',
            { class: 'font-mono text-12px font-600 text-amber-700 dark:text-amber-300' },
            row.affectedColumn || '-'
          )
      },
      {
        title: '转换语义',
        key: 'transformType',
        width: 110,
        render: row =>
          row.transformType
            ? h(DictTag, { size: 'tiny', value: row.transformType, dictCode: 'gov_lineage_transform' })
            : h('span', { class: 'text-slate-400' }, '-')
      }
    );
  }

  base.push(
    {
      title: '所属数据源',
      key: 'dsName',
      width: 130,
      ellipsis: { tooltip: true },
      render: row => h('span', { class: 'text-12px' }, row.dsName || '-')
    },
    {
      title: '数据组织分类',
      key: 'orgLayerLabel',
      width: 132,
      render: row =>
        row.orgLayerCode || row.orgLayerLabel
          ? h(OrgCategoryBadge, { size: 'xs', code: row.orgLayerCode, name: row.orgLayerLabel })
          : h('span', { class: 'text-slate-400' }, '-')
    },
    {
      title: '安全 / 异常风险',
      key: 'securityRisks',
      minWidth: 160,
      render: row => {
        const nodes: any[] = [];
        if (row.recordSensitivityLevel) {
          nodes.push(
            h(
              NTag,
              { size: 'tiny', bordered: false, type: 'warning' },
              { default: () => `敏 ${row.recordSensitivityLevel}` }
            )
          );
        }
        (row.securityRisks || []).forEach(r => {
          nodes.push(h(DictTag, { size: 'tiny', value: r, dictCode: 'gov_lineage_risk_type' }));
        });
        if (row.hasBreakingChange) {
          nodes.push(h(NTag, { size: 'tiny', bordered: false, type: 'error' }, { default: () => '近7日破坏性变更' }));
        }
        return nodes.length
          ? h('div', { class: 'flex flex-wrap gap-4px' }, nodes)
          : h('span', { class: 'text-slate-400 text-11px' }, '正常');
      }
    },
    {
      title: '关联应用系统 / 责任单位',
      key: 'appName',
      width: 150,
      ellipsis: { tooltip: true },
      render: row =>
        h('span', { class: 'text-12px text-slate-600 dark:text-slate-300' }, row.appName || row.ownerOrgName || '-')
    },
    {
      title: '最短传导路径',
      key: 'shortestPath',
      minWidth: 200,
      ellipsis: { tooltip: true },
      render: row => h('span', { class: 'font-mono text-11px text-slate-500' }, row.shortestPath || '-')
    }
  );

  return base;
});

watch(
  [() => props.tableId, direction, granularity, selectedColumn, maxDepth, onlyRisk],
  () => {
    loadImpact();
  },
  { immediate: true }
);
</script>

<template>
  <div class="flex flex-col gap-12px">
    <!-- 影响分析筛选条 -->
    <div
      class="flex flex-wrap items-center justify-between gap-10px rd-8px bg-slate-50/90 px-12px py-9px dark:bg-white/4"
    >
      <div class="flex flex-wrap items-center gap-8px">
        <NRadioGroup v-model:value="direction" size="small">
          <NRadioButton value="DOWNSTREAM">下游影响评估</NRadioButton>
          <NRadioButton value="UPSTREAM">上游血缘溯源</NRadioButton>
        </NRadioGroup>

        <NRadioGroup v-model:value="granularity" size="small">
          <NRadioButton value="TABLE">表级</NRadioButton>
          <NRadioButton value="COLUMN">字段级</NRadioButton>
        </NRadioGroup>

        <NSelect
          v-if="granularity === 'COLUMN'"
          v-model:value="selectedColumn"
          size="small"
          clearable
          filterable
          :options="columnSelectOptions"
          placeholder="限定字段（默认全部）"
          class="shrink-0 !w-190px"
        />

        <NSelect v-model:value="maxDepth" size="small" :options="depthOptions" class="shrink-0 !w-86px" />

        <NCheckbox v-model:checked="onlyRisk" size="small">仅看风险项</NCheckbox>

        <NInput
          v-model:value="keyword"
          size="small"
          clearable
          placeholder="筛选表名/应用/字段..."
          class="shrink-0 !w-180px"
          @keyup.enter="loadImpact"
        />
        <NButton size="small" secondary @click="loadImpact">查询</NButton>
      </div>

      <div class="flex items-center gap-10px">
        <span class="text-12px text-slate-500">
          共波及
          <strong class="text-slate-900 dark:text-slate-100">{{ rows.length }}</strong>
          项
          <template v-if="riskCount > 0">
            · 含风险
            <strong class="text-rose-600">{{ riskCount }}</strong>
            项
          </template>
        </span>
        <NButton
          v-if="canExportCsv"
          size="small"
          type="primary"
          secondary
          :loading="exporting"
          @click="handleExportCsv"
        >
          <template #icon>
            <icon-carbon-download class="text-14px" />
          </template>
          导出评估报告 CSV
        </NButton>
      </div>
    </div>

    <NDataTable
      :columns="tableColumns"
      :data="rows"
      :loading="loading"
      :bordered="false"
      size="small"
      :pagination="{ pageSize: 15 }"
      :scroll-x="1080"
    />
  </div>
</template>
