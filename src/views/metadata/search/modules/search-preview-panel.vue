<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { fetchGetLineageGraph } from '@/service/api/governance/lineage';
import { fetchGetTableDetail } from '@/service/api/metadata';
import { useAuth } from '@/hooks/business/auth';
import OrgCategoryBadge from '@/components/custom/org-category-badge.vue';
import DatasourceTypeIcon from '../../components/datasource-type-icon.vue';
import { formatBytes, formatColumnType, formatCount } from '../../explorer/utils';
import { CATALOG_STATUS_LABELS, NATIONAL_TIER_LABELS, buildTablePathSegments, splitHighlightSegments } from '../utils';

defineOptions({ name: 'SearchPreviewPanel' });

interface Props {
  item: Api.Metadata.GlobalSearchItem | null;
  tokens: string[];
  preferredTab?: 'overview' | 'columns' | 'lineage';
}

const props = defineProps<Props>();

const emit = defineEmits<{
  (e: 'close'): void;
  (e: 'openExplorer', item: Api.Metadata.GlobalSearchItem, tab: string): void;
  (e: 'openLineageNode', node: Api.Governance.LineageNode): void;
}>();

const { hasAuth } = useAuth();
const canViewLineage = computed(() => hasAuth('governance:lineage:view'));

const activeTab = ref<'overview' | 'columns' | 'lineage'>('overview');
const detailLoading = ref(false);
const tableDetail = ref<Api.Metadata.MetaTableDetail | null>(null);
const columnSearch = ref('');

const lineageLoading = ref(false);
const lineageGraph = ref<Api.Governance.LineageGraph | null>(null);
const lineageLoadedTableId = ref<string | null>(null);

let detailReqSeq = 0;
let lineageReqSeq = 0;

const pathSegments = computed(() => (props.item ? buildTablePathSegments(props.item) : []));

const matchedColumnIdSet = computed(() => new Set((props.item?.matchedColumns || []).map(c => String(c.columnId))));

const displayColumns = computed(() => {
  const cols = tableDetail.value?.columns || [];
  const kw = columnSearch.value.trim().toLowerCase();
  const filtered = kw
    ? cols.filter(c => {
        const name = (c.columnName || '').toLowerCase();
        const disp = (c.displayName || '').toLowerCase();
        const cmt = (c.businessComment || c.sourceComment || '').toLowerCase();
        return name.includes(kw) || disp.includes(kw) || cmt.includes(kw);
      })
    : cols;

  // 若全局搜索带关键词，将命中列自动置顶方便一眼确认
  if (!props.tokens.length) return filtered;
  return [...filtered].sort((a, b) => {
    const aHit = isColumnTokenHit(a) ? 1 : 0;
    const bHit = isColumnTokenHit(b) ? 1 : 0;
    if (aHit !== bHit) return bHit - aHit;
    return (a.ordinalPosition || 0) - (b.ordinalPosition || 0);
  });
});

function isColumnTokenHit(col: Api.Metadata.MetaColumn): boolean {
  if (matchedColumnIdSet.value.has(String(col.columnId))) return true;
  if (!props.tokens.length) return false;
  const hay =
    `${col.columnName || ''} ${col.displayName || ''} ${col.businessComment || ''} ${col.sourceComment || ''}`.toLowerCase();
  return props.tokens.some(t => hay.includes(t.toLowerCase()));
}

const upstreamNodes = computed(() => (lineageGraph.value?.nodes || []).filter(n => n.direction === 'UPSTREAM'));

const downstreamNodes = computed(() => (lineageGraph.value?.nodes || []).filter(n => n.direction === 'DOWNSTREAM'));

async function loadTableDetail(tableId: CommonType.IdType) {
  const seq = ++detailReqSeq;
  detailLoading.value = true;
  try {
    const { data, error } = await fetchGetTableDetail(tableId);
    if (seq !== detailReqSeq) return;
    tableDetail.value = !error && data ? data : null;
  } finally {
    if (seq === detailReqSeq) {
      detailLoading.value = false;
    }
  }
}

async function loadLineageOneHop(tableId: CommonType.IdType) {
  if (!canViewLineage.value) return;
  const idStr = String(tableId);
  if (lineageLoadedTableId.value === idStr && lineageGraph.value) return;
  const seq = ++lineageReqSeq;
  lineageLoading.value = true;
  try {
    const { data, error } = await fetchGetLineageGraph({
      tableId,
      upstreamDepth: 1,
      downstreamDepth: 1,
      includeColumns: false
    });
    if (seq !== lineageReqSeq) return;
    lineageGraph.value = !error && data ? data : null;
    lineageLoadedTableId.value = idStr;
  } finally {
    if (seq === lineageReqSeq) {
      lineageLoading.value = false;
    }
  }
}

watch(
  () => props.item?.tableId,
  newId => {
    columnSearch.value = '';
    tableDetail.value = null;
    lineageGraph.value = null;
    lineageLoadedTableId.value = null;
    if (newId) {
      loadTableDetail(newId);
      if (activeTab.value === 'lineage') {
        loadLineageOneHop(newId);
      }
    }
  },
  { immediate: true }
);

watch(
  () => props.preferredTab,
  tab => {
    if (tab) {
      activeTab.value = tab;
    }
  }
);

watch(activeTab, tab => {
  if (tab === 'lineage' && props.item?.tableId) {
    loadLineageOneHop(props.item.tableId);
  }
});
</script>

<template>
  <aside
    v-if="item"
    class="h-full w-400px flex shrink-0 flex-col overflow-hidden rd-8px border border-slate-200/80 bg-white dark:border-white/10 dark:bg-#18181c"
  >
    <!-- 顶部固定身份头与主操作 -->
    <div class="shrink-0 border-b border-slate-100 px-14px py-12px dark:border-white/8">
      <div class="flex items-start justify-between gap-8px">
        <div class="min-w-0 flex-1">
          <div class="flex items-center gap-6px text-11.5px text-slate-500">
            <DatasourceTypeIcon :type="item.dsType || 'postgresql'" :size="16" class="shrink-0" />
            <span class="truncate">{{ pathSegments.join(' / ') }}</span>
          </div>
          <div
            class="mt-4px truncate text-15px text-slate-900 font-700 font-mono dark:text-slate-50"
            :title="item.tableName"
          >
            {{ item.tableName }}
          </div>
          <div v-if="item.displayName" class="mt-2px truncate text-12.5px text-slate-500">
            {{ item.displayName }}
          </div>
        </div>
        <NTooltip trigger="hover">
          <template #trigger>
            <NButton size="tiny" quaternary circle aria-label="关闭预览面板" @click="emit('close')">
              <template #icon>
                <icon-carbon-close class="text-15px" />
              </template>
            </NButton>
          </template>
          关闭预览 (Esc)
        </NTooltip>
      </div>

      <div class="mt-8px flex flex-wrap items-center gap-6px">
        <OrgCategoryBadge
          v-if="item.orgCategoryId || item.orgCategoryCode"
          size="xs"
          :category-id="item.orgCategoryId"
          :code="item.orgCategoryCode"
          :name="item.orgCategoryName"
          :color-token="item.orgCategoryColorToken"
        />
        <span
          v-if="item.securityLevelName"
          class="inline-flex items-center rd-4px border px-6px py-1px text-11px font-500"
          :style="{
            borderColor: `${item.securityLevelColor || '#64748b'}44`,
            backgroundColor: `${item.securityLevelColor || '#64748b'}14`,
            color: item.securityLevelColor || '#475569'
          }"
        >
          {{
            item.securityLevelCode ? `${item.securityLevelCode} · ${item.securityLevelName}` : item.securityLevelName
          }}
        </span>
        <NTag v-else size="tiny" :bordered="false">未定级</NTag>
      </div>

      <div class="mt-10px flex items-center gap-6px">
        <NButton type="primary" size="small" class="flex-1" @click="emit('openExplorer', item, activeTab)">
          <template #icon>
            <icon-carbon-arrow-up-right class="text-14px" />
          </template>
          进入元数据浏览
        </NButton>
        <NButton size="small" secondary @click="emit('openExplorer', item, 'ddl')">DDL</NButton>
        <NButton size="small" secondary @click="emit('openExplorer', item, 'profile')">画像</NButton>
      </div>
    </div>

    <!-- 3 轻量预览页签（不直查远端样本数据，保证秒开） -->
    <NTabs
      v-model:value="activeTab"
      type="line"
      size="small"
      pane-wrapper-class="flex-1 min-h-0 overflow-hidden"
      pane-class="h-full overflow-y-auto !p-12px"
      class="min-h-0 flex flex-1 flex-col"
      :tabs-padding="14"
    >
      <!-- Tab 1: 概览 -->
      <NTabPane name="overview" tab="概览">
        <NSpin :show="detailLoading">
          <div class="flex flex-col gap-12px">
            <!-- 4 项轻量核心指标 -->
            <div class="grid grid-cols-2 gap-8px">
              <div class="rd-6px bg-slate-50 px-10px py-8px dark:bg-white/5">
                <div class="text-11px text-slate-400">字段数</div>
                <div class="mt-2px text-16px text-slate-800 font-700 tabular-nums dark:text-slate-100">
                  {{ tableDetail?.columns?.length ?? item.columnCount ?? 0 }}
                </div>
              </div>
              <div class="rd-6px bg-slate-50 px-10px py-8px dark:bg-white/5">
                <div class="text-11px text-slate-400">行数估算</div>
                <div class="mt-2px text-16px text-slate-800 font-700 tabular-nums dark:text-slate-100">
                  {{ formatCount(tableDetail?.rowCount ?? item.rowCount) }}
                </div>
              </div>
              <div class="rd-6px bg-slate-50 px-10px py-8px dark:bg-white/5">
                <div class="text-11px text-slate-400">存储容量</div>
                <div class="mt-2px text-14px text-slate-800 font-600 tabular-nums dark:text-slate-100">
                  {{ formatBytes(tableDetail?.storageBytes ?? item.storageBytes) }}
                </div>
              </div>
              <div class="rd-6px bg-slate-50 px-10px py-8px dark:bg-white/5">
                <div class="text-11px text-slate-400">结构版本</div>
                <div class="mt-2px text-14px text-slate-800 font-600 font-mono dark:text-slate-100">
                  v{{ tableDetail?.versionLabel || '1.0' }}
                </div>
              </div>
            </div>

            <!-- 业务注释与含义 -->
            <div class="rd-6px border border-slate-100 p-10px dark:border-white/8">
              <div class="text-11.5px text-slate-400 font-600">注释与业务含义</div>
              <div class="mt-4px text-12.5px text-slate-700 leading-relaxed dark:text-slate-200">
                {{
                  tableDetail?.businessComment || tableDetail?.sourceComment || item.effectiveComment || '暂无表注释'
                }}
              </div>
              <div
                v-if="tableDetail?.businessMeaning || item.businessMeaning"
                class="mt-6px border-t border-slate-100 pt-6px text-12px text-slate-500 leading-relaxed dark:border-white/8 dark:text-slate-400"
              >
                {{ tableDetail?.businessMeaning || item.businessMeaning }}
              </div>
            </div>

            <!-- 治理状态属性清单 -->
            <div class="rd-6px border border-slate-100 p-10px dark:border-white/8">
              <div class="mb-6px text-11.5px text-slate-400 font-600">治理属性</div>
              <div class="flex flex-col gap-6px text-12px">
                <div class="flex items-center justify-between gap-8px">
                  <span class="text-slate-400">主业务分类</span>
                  <span class="truncate text-slate-700 font-500 dark:text-slate-200">
                    {{ item.dataCategoryName || '未分类' }}
                  </span>
                </div>
                <div class="flex items-center justify-between gap-8px">
                  <span class="text-slate-400">法定层级</span>
                  <span class="text-slate-700 font-500 dark:text-slate-200">
                    {{ (item.nationalTier && NATIONAL_TIER_LABELS[item.nationalTier]) || '未标注' }}
                  </span>
                </div>
                <div class="flex items-center justify-between gap-8px">
                  <span class="text-slate-400">编目状态</span>
                  <span class="text-slate-700 font-500 dark:text-slate-200">
                    {{ item.cataloged ? CATALOG_STATUS_LABELS[item.catalogStatus || ''] || '已编目' : '未编目' }}
                  </span>
                </div>
                <div class="flex items-center justify-between gap-8px">
                  <span class="text-slate-400">数据探查</span>
                  <span class="text-slate-700 font-500 dark:text-slate-200">
                    {{ item.profiled ? '已生成画像' : '未探查' }}
                  </span>
                </div>
                <div class="flex items-center justify-between gap-8px">
                  <span class="text-slate-400">最近同步</span>
                  <span class="text-slate-600 tabular-nums dark:text-slate-300">
                    {{ tableDetail?.lastSyncTime || item.lastSyncTime || '-' }}
                  </span>
                </div>
              </div>
            </div>

            <!-- 治理标签 -->
            <div v-if="(item.tags || []).length > 0" class="rd-6px border border-slate-100 p-10px dark:border-white/8">
              <div class="mb-6px text-11.5px text-slate-400 font-600">治理标签</div>
              <div class="flex flex-wrap gap-6px">
                <NTag v-for="t in item.tags" :key="String(t.tagId)" size="small" :bordered="false">
                  #{{ t.tagName }}
                </NTag>
              </div>
            </div>
          </div>
        </NSpin>
      </NTabPane>

      <!-- Tab 2: 字段结构（内置页内快搜 + 命中字段自动置顶高亮） -->
      <NTabPane name="columns" :tab="`字段 (${tableDetail?.columns?.length ?? item.columnCount ?? 0})`">
        <div class="flex flex-col gap-8px">
          <NInput v-model:value="columnSearch" size="small" clearable placeholder="在当前表内快筛字段名或注释...">
            <template #prefix>
              <icon-carbon-search class="text-13px text-slate-400" />
            </template>
          </NInput>

          <NSpin :show="detailLoading">
            <NEmpty
              v-if="!detailLoading && displayColumns.length === 0"
              description="无匹配字段"
              size="small"
              class="py-24px"
            />
            <div v-else class="flex flex-col gap-6px">
              <div
                v-for="col in displayColumns"
                :key="String(col.columnId)"
                class="rd-6px border px-10px py-7px transition-colors"
                :class="
                  isColumnTokenHit(col)
                    ? 'border-amber-300/80 bg-amber-50/70 dark:border-amber-400/35 dark:bg-amber-500/12'
                    : 'border-slate-100 bg-slate-50/50 dark:border-white/8 dark:bg-white/3'
                "
              >
                <div class="flex items-center justify-between gap-6px">
                  <div class="min-w-0 flex items-center gap-5px">
                    <span
                      v-if="col.isPk === '1'"
                      class="shrink-0 rd-3px bg-amber-500/15 px-4px py-1px text-10px text-amber-700 font-700 dark:text-amber-300"
                    >
                      PK
                    </span>
                    <span class="truncate text-12.5px text-slate-800 font-600 font-mono dark:text-slate-100">
                      <template v-for="(seg, idx) in splitHighlightSegments(col.columnName, tokens)" :key="idx">
                        <mark
                          v-if="seg.hit"
                          class="rd-2px bg-amber-200/90 px-1px text-slate-900 dark:bg-amber-500/40 dark:text-amber-100"
                        >
                          {{ seg.text }}
                        </mark>
                        <template v-else>{{ seg.text }}</template>
                      </template>
                    </span>
                  </div>
                  <span class="shrink-0 text-11px text-slate-400 font-mono">{{ formatColumnType(col) }}</span>
                </div>
                <div class="mt-3px text-11.5px text-slate-500 leading-snug dark:text-slate-400">
                  <template v-if="col.businessComment || col.sourceComment || col.displayName">
                    <template
                      v-for="(seg, idx) in splitHighlightSegments(
                        col.businessComment || col.sourceComment || col.displayName || '',
                        tokens
                      )"
                      :key="idx"
                    >
                      <mark
                        v-if="seg.hit"
                        class="rd-2px bg-amber-200/90 px-1px text-slate-900 dark:bg-amber-500/40 dark:text-amber-100"
                      >
                        {{ seg.text }}
                      </mark>
                      <template v-else>{{ seg.text }}</template>
                    </template>
                  </template>
                  <span v-else class="text-slate-400/80 italic">暂无字段注释</span>
                </div>
              </div>
            </div>
          </NSpin>
        </div>
      </NTabPane>

      <!-- Tab 3: 1 跳血缘速览（懒加载） -->
      <NTabPane v-if="canViewLineage" name="lineage" tab="1跳血缘">
        <NSpin :show="lineageLoading">
          <div class="flex flex-col gap-12px">
            <!-- 上游来源 -->
            <div>
              <div class="mb-6px flex items-center justify-between text-12px text-slate-500 font-600">
                <span>直接上游来源 ({{ upstreamNodes.length }})</span>
              </div>
              <div
                v-if="upstreamNodes.length === 0"
                class="rd-6px bg-slate-50 px-10px py-10px text-12px text-slate-400 dark:bg-white/4"
              >
                暂无直接上游血缘记录
              </div>
              <div v-else class="flex flex-col gap-6px">
                <div
                  v-for="node in upstreamNodes"
                  :key="node.nodeId"
                  class="cursor-pointer rd-6px border border-slate-100 px-10px py-7px transition-colors hover:border-primary/40 hover:bg-primary/4 dark:border-white/8"
                  @click="emit('openLineageNode', node)"
                >
                  <div class="flex items-center gap-6px">
                    <DatasourceTypeIcon :type="node.dsType || 'postgresql'" :size="14" class="shrink-0" />
                    <span class="truncate text-12.5px text-slate-800 font-600 font-mono dark:text-slate-100">
                      {{ node.name }}
                    </span>
                  </div>
                  <div class="mt-2px truncate text-11px text-slate-400">
                    {{ [node.dsName, node.schemaName].filter(Boolean).join(' / ') }}
                  </div>
                </div>
              </div>
            </div>

            <!-- 下游去向 -->
            <div>
              <div class="mb-6px flex items-center justify-between text-12px text-slate-500 font-600">
                <span>直接下游去向 ({{ downstreamNodes.length }})</span>
              </div>
              <div
                v-if="downstreamNodes.length === 0"
                class="rd-6px bg-slate-50 px-10px py-10px text-12px text-slate-400 dark:bg-white/4"
              >
                暂无直接下游血缘记录
              </div>
              <div v-else class="flex flex-col gap-6px">
                <div
                  v-for="node in downstreamNodes"
                  :key="node.nodeId"
                  class="cursor-pointer rd-6px border border-slate-100 px-10px py-7px transition-colors hover:border-primary/40 hover:bg-primary/4 dark:border-white/8"
                  @click="emit('openLineageNode', node)"
                >
                  <div class="flex items-center gap-6px">
                    <DatasourceTypeIcon :type="node.dsType || 'postgresql'" :size="14" class="shrink-0" />
                    <span class="truncate text-12.5px text-slate-800 font-600 font-mono dark:text-slate-100">
                      {{ node.name }}
                    </span>
                  </div>
                  <div class="mt-2px truncate text-11px text-slate-400">
                    {{ [node.dsName, node.schemaName].filter(Boolean).join(' / ') }}
                  </div>
                </div>
              </div>
            </div>

            <NButton block size="small" secondary type="primary" @click="emit('openExplorer', item, 'lineage')">
              在元数据浏览查看完整血缘图谱 ↗
            </NButton>
          </div>
        </NSpin>
      </NTabPane>
    </NTabs>
  </aside>
</template>
