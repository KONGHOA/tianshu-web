<script setup lang="ts">
import { computed, h, onMounted, reactive, ref } from 'vue';
import { type DataTableColumns, NButton, NSelect, NTag, type SelectOption } from 'naive-ui';
import { fetchTreeDatasources } from '@/service/api/metadata';
import { fetchPageLineageCatalog, fetchUpdateTableOrgLayer } from '@/service/api/governance';
import { useAuth } from '@/hooks/business/auth';
import { useDict } from '@/hooks/business/dict';
import DictTag from '@/components/custom/dict-tag.vue';

defineOptions({ name: 'LineageCatalogPanel' });

const emit = defineEmits<{
  (e: 'inspectLineage', row: Api.Governance.LineageCatalogRow): void;
  (e: 'openExplorer', row: Api.Governance.LineageCatalogRow): void;
  (e: 'updated'): void;
}>();

const { hasAuth } = useAuth();
const { options: orgLayerDictOptions } = useDict('gov_org_layer');
const { options: sourceDictOptions } = useDict('gov_lineage_source');

const canEdit = computed(() => hasAuth('governance:lineage:edit'));

const loading = ref(false);
const rows = ref<Api.Governance.LineageCatalogRow[]>([]);
const total = ref(0);
const dsOptions = ref<SelectOption[]>([]);

const query = reactive({
  dsId: null as CommonType.IdType | null,
  orgLayerCode: null as string | null,
  coverageFilter: null as string | null,
  sourceType: null as string | null,
  keyword: '',
  pageNum: 1,
  pageSize: 15
});

const coverageOptions: SelectOption[] = [
  { label: '已覆盖血缘', value: 'COVERED' },
  { label: '无血缘孤表', value: 'ORPHAN' }
];

const orgLayerOptions = computed<SelectOption[]>(() =>
  orgLayerDictOptions.value.length > 0
    ? orgLayerDictOptions.value
    : [
        { label: '00 来源业务系统', value: 'SOURCE' },
        { label: '00 贴源 ODS', value: 'ODS' },
        { label: '01 原始库', value: 'ORIGINAL_240' },
        { label: '02 资源库', value: 'RESOURCE_241' },
        { label: '03 主题库', value: 'TOPIC_242' },
        { label: '04 知识库', value: 'KNOWLEDGE_04' },
        { label: '05 业务/专题库', value: 'BUSINESS_05' },
        { label: '06 索引库', value: 'INDEX_243' }
      ]
);

async function loadDatasources() {
  const { data, error } = await fetchTreeDatasources();
  if (!error && data) {
    dsOptions.value = data.map(d => ({
      label: d.label,
      value: d.id
    }));
  }
}

async function loadCatalog() {
  loading.value = true;
  try {
    const { data, error } = await fetchPageLineageCatalog({
      dsId: query.dsId,
      orgLayerCode: query.orgLayerCode,
      coverageFilter: query.coverageFilter,
      sourceType: query.sourceType,
      keyword: query.keyword.trim() || undefined,
      pageNum: query.pageNum,
      pageSize: query.pageSize
    });
    if (!error && data) {
      rows.value = data.rows || [];
      total.value = Number(data.total || 0);
    }
  } finally {
    loading.value = false;
  }
}

function handleSearch() {
  query.pageNum = 1;
  loadCatalog();
}

function handleReset() {
  query.dsId = null;
  query.orgLayerCode = null;
  query.coverageFilter = null;
  query.sourceType = null;
  query.keyword = '';
  query.pageNum = 1;
  loadCatalog();
}

function applyExternalFilter(filter: { orgLayerCode?: string; dsId?: string; keyword?: string }) {
  query.orgLayerCode = filter.orgLayerCode || null;
  query.dsId = filter.dsId || null;
  query.keyword = filter.keyword || '';
  query.pageNum = 1;
  loadCatalog();
}

async function handleQuickLayerUpdate(row: Api.Governance.LineageCatalogRow, val: string | null) {
  const nextCode = val || '';
  const { error } = await fetchUpdateTableOrgLayer(row.tableId, nextCode);
  if (!error) {
    window.$message?.success(
      nextCode
        ? `已设置「${row.tableName}」表级库层覆写`
        : `已清除「${row.tableName}」表级覆写，恢复继承 Schema / 自动推断`
    );
    loadCatalog();
    emit('updated');
  }
}

const columns = computed<DataTableColumns<Api.Governance.LineageCatalogRow>>(() => [
  {
    title: '资产物理名 / 中文名',
    key: 'tableName',
    minWidth: 230,
    ellipsis: { tooltip: true },
    render: row =>
      h('div', { class: 'flex flex-col gap-2px' }, [
        h('div', { class: 'flex items-center gap-6px' }, [
          h(
            NButton,
            {
              text: true,
              type: 'primary',
              size: 'small',
              class: '!justify-start font-mono font-600',
              onClick: () => emit('inspectLineage', row)
            },
            { default: () => row.tableName }
          ),
          row.objectType === 'MATERIALIZED_VIEW'
            ? h(NTag, { size: 'tiny', bordered: false, type: 'warning' }, { default: () => 'MV' })
            : row.objectType === 'VIEW'
              ? h(NTag, { size: 'tiny', bordered: false, type: 'info' }, { default: () => 'VIEW' })
              : null
        ]),
        row.displayName && row.displayName !== row.tableName
          ? h('span', { class: 'text-11px text-slate-400 truncate' }, row.displayName)
          : null
      ])
  },
  {
    title: '所属数据源 / Schema',
    key: 'dsName',
    width: 170,
    ellipsis: { tooltip: true },
    render: row =>
      h('div', { class: 'flex flex-col text-12px' }, [
        h('div', { class: 'flex items-center gap-1' }, [
          h('span', { class: row.dsDeleted ? 'font-500 text-rose-600' : 'font-500' }, row.dsName || '已删除数据源'),
          row.dsDeleted
            ? h(NTag, { size: 'tiny', bordered: false, type: 'error' }, { default: () => '源已删除' })
            : null
        ]),
        h(
          'span',
          { class: 'text-11px text-slate-400 font-mono' },
          [row.dbName, row.schemaName].filter(Boolean).join('.') || '-'
        )
      ])
  },
  {
    title: '公安六库层级',
    key: 'orgLayerCode',
    width: 176,
    render: row => {
      const sourceText =
        row.orgLayerSource === 'TABLE' ? '表级覆写' : row.orgLayerSource === 'SCHEMA' ? '继承 Schema' : '自动推断';
      const sourceClass =
        row.orgLayerSource === 'TABLE'
          ? 'text-primary'
          : row.orgLayerSource === 'SCHEMA'
            ? 'text-sky-600 dark:text-sky-400'
            : 'text-slate-400';
      return h('div', { class: 'flex flex-col gap-2px' }, [
        canEdit.value
          ? h(NSelect, {
              size: 'tiny',
              clearable: row.orgLayerSource === 'TABLE',
              value: row.orgLayerCode || null,
              options: orgLayerOptions.value,
              placeholder: '待标注',
              onUpdateValue: (val: string | null) => handleQuickLayerUpdate(row, val)
            })
          : row.orgLayerLabel
            ? h(NTag, { size: 'tiny', bordered: false, type: 'info' }, { default: () => row.orgLayerLabel })
            : h('span', { class: 'text-slate-400 text-12px' }, '未标注'),
        h('span', { class: `text-10px ${sourceClass}` }, sourceText)
      ]);
    }
  },
  {
    title: '血缘度 (上游 / 下游 / 列)',
    key: 'degree',
    width: 165,
    render: row =>
      row.hasLineage
        ? h('div', { class: 'flex items-center gap-5px font-mono text-11.5px' }, [
            h(NTag, { size: 'tiny', bordered: false, type: 'success' }, { default: () => `↑ ${row.upstreamCount}` }),
            h(NTag, { size: 'tiny', bordered: false, type: 'warning' }, { default: () => `↓ ${row.downstreamCount}` }),
            row.columnEdgeCount > 0
              ? h('span', { class: 'text-slate-400 text-11px' }, `${row.columnEdgeCount}列`)
              : null
          ])
        : h(NTag, { size: 'tiny', bordered: false }, { default: () => '无血缘孤表' })
  },
  {
    title: '采集来源',
    key: 'sourceTypes',
    width: 150,
    render: row =>
      row.sourceTypes?.length
        ? h(
            'div',
            { class: 'flex flex-wrap gap-3px' },
            row.sourceTypes.map(s => h(DictTag, { size: 'tiny', value: s, dictCode: 'gov_lineage_source' }))
          )
        : h('span', { class: 'text-slate-400 text-11px' }, '-')
  },
  {
    title: '安全传播预警',
    key: 'openAlertCount',
    width: 115,
    align: 'center',
    render: row =>
      row.openAlertCount > 0
        ? h(NTag, { size: 'tiny', bordered: false, type: 'error' }, { default: () => `${row.openAlertCount} 项风险` })
        : h('span', { class: 'text-11.5px text-emerald-600 dark:text-emerald-400' }, '合规')
  },
  {
    title: '操作',
    key: 'actions',
    width: 168,
    fixed: 'right',
    render: row =>
      h('div', { class: 'flex items-center gap-6px' }, [
        h(
          NButton,
          {
            size: 'tiny',
            type: 'primary',
            secondary: true,
            onClick: () => emit('inspectLineage', row)
          },
          { default: () => '血缘图谱' }
        ),
        h(
          NButton,
          {
            size: 'tiny',
            quaternary: true,
            onClick: () => emit('openExplorer', row)
          },
          { default: () => '元数据工作台' }
        )
      ])
  }
]);

onMounted(() => {
  loadDatasources();
  loadCatalog();
});

defineExpose({ reload: loadCatalog, applyExternalFilter });
</script>

<template>
  <div class="flex flex-col gap-12px">
    <div class="flex flex-wrap items-center gap-8px">
      <NSelect
        v-model:value="query.dsId"
        size="small"
        clearable
        filterable
        :options="dsOptions"
        placeholder="按数据源筛选"
        class="shrink-0 !w-170px"
        @update:value="handleSearch"
      />
      <NSelect
        v-model:value="query.orgLayerCode"
        size="small"
        clearable
        :options="orgLayerOptions"
        placeholder="按公安库层筛选"
        class="shrink-0 !w-135px"
        @update:value="handleSearch"
      />
      <NSelect
        v-model:value="query.coverageFilter"
        size="small"
        clearable
        :options="coverageOptions"
        placeholder="血缘覆盖态"
        class="shrink-0 !w-120px"
        @update:value="handleSearch"
      />
      <NSelect
        v-model:value="query.sourceType"
        size="small"
        clearable
        :options="sourceDictOptions"
        placeholder="血缘采集来源"
        class="shrink-0 !w-145px"
        @update:value="handleSearch"
      />
      <NInput
        v-model:value="query.keyword"
        size="small"
        clearable
        placeholder="搜索表名、中文注释或应用名..."
        class="shrink-0 !w-220px"
        @keyup.enter="handleSearch"
      />
      <NButton size="small" type="primary" @click="handleSearch">
        <template #icon>
          <icon-carbon-search class="text-14px" />
        </template>
        检索
      </NButton>
      <NButton size="small" secondary @click="handleReset">
        <template #icon>
          <icon-carbon-reset class="text-14px" />
        </template>
        重置
      </NButton>
    </div>

    <NDataTable
      remote
      :columns="columns"
      :data="rows"
      :loading="loading"
      :bordered="false"
      size="small"
      :scroll-x="1140"
      :pagination="{
        page: query.pageNum,
        pageSize: query.pageSize,
        itemCount: total,
        showSizePicker: true,
        pageSizes: [15, 30, 50],
        onUpdatePage: p => {
          query.pageNum = p;
          loadCatalog();
        },
        onUpdatePageSize: ps => {
          query.pageSize = ps;
          query.pageNum = 1;
          loadCatalog();
        }
      }"
    />
  </div>
</template>
