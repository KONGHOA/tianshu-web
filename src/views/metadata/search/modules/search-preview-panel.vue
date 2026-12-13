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
  inDrawer?: boolean;
}

const props = defineProps<Props>();

const emit = defineEmits<{
  (e: 'close'): void;
  (e: 'openExplorer', item: Api.Metadata.GlobalSearchItem, tab: string): void;
  (e: 'openLineageNode', node: Api.Governance.LineageNode): void;
}>();

const { hasAuth } = useAuth();
const canViewLineage = computed(
  () => hasAuth('governance:lineage:query') || hasAuth('governance:lineage:list') || hasAuth('metadata:catalog:list')
);
const canQueryTableDetail = computed(() => hasAuth('metadata:catalog:query'));
const canOpenExplorer = computed(() => hasAuth('metadata:catalog:list'));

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

const inspectorTabs = computed(() => {
  const colCount = tableDetail.value?.columns?.length ?? props.item?.columnCount ?? 0;
  const list: Array<{ label: string; value: 'overview' | 'columns' | 'lineage' }> = [
    { label: '概览', value: 'overview' },
    { label: `字段 (${colCount})`, value: 'columns' }
  ];
  if (canViewLineage.value) {
    list.push({ label: '1跳血缘', value: 'lineage' });
  }
  return list;
});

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
  if (!canQueryTableDetail.value) {
    tableDetail.value = null;
    return;
  }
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
    aria-label="资产速览检查器"
    class="inspector-pane h-full flex shrink-0 flex-col overflow-hidden"
    :class="inDrawer ? 'w-full' : 'w-408px inspector-bordered'"
  >
    <!-- 顶部身份头与唯一主按钮（遵循 Apple Color Budget：仅主操作着品牌填充色） -->
    <div class="inspector-head shrink-0 px-16px pb-12px pt-14px">
      <div class="flex items-start justify-between gap-10px">
        <div class="min-w-0 flex flex-1 items-start gap-10px">
          <div
            class="inspector-icon-well h-36px w-36px flex shrink-0 items-center justify-center rd-10px"
            aria-hidden="true"
          >
            <DatasourceTypeIcon :type="item.dsType || 'postgresql'" :size="22" />
          </div>
          <div class="min-w-0 flex-1">
            <div class="truncate text-11.5px text-#5A6577 dark:text-#94A3B8" :title="pathSegments.join(' / ')">
              {{ pathSegments.join(' / ') }}
            </div>
            <div
              class="mt-2px truncate text-15px text-#111827 font-600 font-mono tracking--0.01em dark:text-#F3F4F6"
              :title="item.tableName"
            >
              {{ item.tableName }}
            </div>
            <div v-if="item.displayName" class="mt-2px truncate text-12.5px text-#475569 dark:text-#B0BAC9">
              {{ item.displayName }}
            </div>
          </div>
        </div>

        <NTooltip trigger="hover">
          <template #trigger>
            <button
              type="button"
              class="inspector-close-btn h-28px w-28px inline-flex shrink-0 cursor-pointer items-center justify-center rd-7px border-0 bg-transparent transition-colors"
              aria-label="关闭速览检查器"
              @click="emit('close')"
            >
              <icon-carbon-close class="text-16px" />
            </button>
          </template>
          关闭检查器 (Esc)
        </NTooltip>
      </div>

      <div class="mt-10px flex flex-wrap items-center gap-6px">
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
          class="inline-flex items-center rd-5px border px-7px py-2px text-11.5px font-500"
          :style="{
            borderColor: `${item.securityLevelColor || '#475569'}40`,
            backgroundColor: `${item.securityLevelColor || '#475569'}12`,
            color: item.securityLevelColor || '#334155'
          }"
        >
          {{
            item.securityLevelCode ? `${item.securityLevelCode} · ${item.securityLevelName}` : item.securityLevelName
          }}
        </span>
        <span
          v-else
          class="inline-flex items-center rd-5px bg-slate-100 px-7px py-2px text-11.5px text-#5A6577 font-500 dark:bg-white/8 dark:text-#94A3B8"
        >
          未定级
        </span>
      </div>

      <!-- 主操作 + 静默快捷操作 -->
      <div v-if="canOpenExplorer" class="mt-12px flex items-center gap-8px">
        <NButton type="primary" size="small" class="flex-1 font-500" @click="emit('openExplorer', item, activeTab)">
          <template #icon>
            <icon-carbon-arrow-up-right class="text-14px" />
          </template>
          进入元数据浏览
        </NButton>
        <NButton v-if="canQueryTableDetail" size="small" secondary @click="emit('openExplorer', item, 'ddl')">
          DDL
        </NButton>
        <NButton v-if="canQueryTableDetail" size="small" secondary @click="emit('openExplorer', item, 'profile')">
          画像
        </NButton>
      </div>

      <!-- macOS 分段页签切换 -->
      <div
        role="tablist"
        aria-label="检查器视角"
        class="inspector-segmented mt-12px grid gap-3px rd-8px p-3px"
        :style="{ gridTemplateColumns: `repeat(${inspectorTabs.length}, minmax(0, 1fr))` }"
      >
        <button
          v-for="tab in inspectorTabs"
          :key="tab.value"
          type="button"
          role="tab"
          :aria-selected="activeTab === tab.value"
          class="inspector-seg-btn h-26px cursor-pointer rd-6px border-0 text-12px font-500 transition-all"
          :class="{ 'is-selected': activeTab === tab.value }"
          @click="activeTab = tab.value"
        >
          {{ tab.label }}
        </button>
      </div>
    </div>

    <!-- 独立悬浮细滚动内容区 -->
    <div class="min-h-0 flex-1 overflow-hidden">
      <NScrollbar class="h-full" content-class="px-16px py-14px">
        <!-- Tab 1: 概览 -->
        <NSpin v-if="activeTab === 'overview'" :show="detailLoading">
          <div class="flex flex-col gap-14px">
            <!-- 2×2 组合指标面板（单容器细线切分，无繁杂多框） -->
            <div class="inspector-card grid grid-cols-2 overflow-hidden rd-10px">
              <div class="inspector-metric-cell border-b border-r">
                <div class="text-11.5px text-#5A6577 dark:text-#94A3B8">字段数</div>
                <div class="mt-3px text-17px text-#111827 font-600 tabular-nums dark:text-#F3F4F6">
                  {{ tableDetail?.columns?.length ?? item.columnCount ?? 0 }}
                </div>
              </div>
              <div class="inspector-metric-cell border-b">
                <div class="text-11.5px text-#5A6577 dark:text-#94A3B8">行数估算</div>
                <div class="mt-3px text-17px text-#111827 font-600 tabular-nums dark:text-#F3F4F6">
                  {{ formatCount(tableDetail?.rowCount ?? item.rowCount) }}
                </div>
              </div>
              <div class="inspector-metric-cell border-r">
                <div class="text-11.5px text-#5A6577 dark:text-#94A3B8">存储容量</div>
                <div class="mt-3px text-14.5px text-#111827 font-600 tabular-nums dark:text-#F3F4F6">
                  {{ formatBytes(tableDetail?.storageBytes ?? item.storageBytes) }}
                </div>
              </div>
              <div class="inspector-metric-cell">
                <div class="text-11.5px text-#5A6577 dark:text-#94A3B8">结构版本</div>
                <div class="mt-3px text-14.5px text-#111827 font-600 font-mono dark:text-#F3F4F6">
                  v{{ tableDetail?.versionLabel || '1.0' }}
                </div>
              </div>
            </div>

            <!-- 注释与业务含义 -->
            <div>
              <div class="mb-6px px-2px text-11.5px text-#475569 font-600 dark:text-#B0BAC9">注释与业务含义</div>
              <div class="inspector-card rd-10px px-12px py-10px">
                <div class="text-12.5px text-#1F2937 leading-relaxed dark:text-#E5E7EB">
                  {{
                    tableDetail?.businessComment || tableDetail?.sourceComment || item.effectiveComment || '暂无表注释'
                  }}
                </div>
                <div
                  v-if="tableDetail?.businessMeaning || item.businessMeaning"
                  class="inspector-divider mt-8px pt-8px text-12px text-#475569 leading-relaxed dark:text-#B0BAC9"
                >
                  {{ tableDetail?.businessMeaning || item.businessMeaning }}
                </div>
              </div>
            </div>

            <!-- 治理属性（macOS 键值列表） -->
            <div>
              <div class="mb-6px px-2px text-11.5px text-#475569 font-600 dark:text-#B0BAC9">治理属性</div>
              <div class="inspector-card overflow-hidden rd-10px">
                <div class="inspector-kv-row">
                  <span class="text-#5A6577 dark:text-#94A3B8">主业务分类</span>
                  <span class="truncate text-#111827 font-500 dark:text-#F3F4F6">
                    {{ item.dataCategoryName || '未分类' }}
                  </span>
                </div>
                <div class="inspector-kv-row">
                  <span class="text-#5A6577 dark:text-#94A3B8">法定层级</span>
                  <span class="text-#111827 font-500 dark:text-#F3F4F6">
                    {{ (item.nationalTier && NATIONAL_TIER_LABELS[item.nationalTier]) || '未标注' }}
                  </span>
                </div>
                <div class="inspector-kv-row">
                  <span class="text-#5A6577 dark:text-#94A3B8">编目状态</span>
                  <span class="text-#111827 font-500 dark:text-#F3F4F6">
                    {{ item.cataloged ? CATALOG_STATUS_LABELS[item.catalogStatus || ''] || '已编目' : '未编目' }}
                  </span>
                </div>
                <div class="inspector-kv-row">
                  <span class="text-#5A6577 dark:text-#94A3B8">数据探查</span>
                  <span class="text-#111827 font-500 dark:text-#F3F4F6">
                    {{ item.profiled ? '已生成画像' : '未探查' }}
                  </span>
                </div>
                <div class="inspector-kv-row">
                  <span class="text-#5A6577 dark:text-#94A3B8">最近同步</span>
                  <span class="text-#475569 tabular-nums dark:text-#B0BAC9">
                    {{ tableDetail?.lastSyncTime || item.lastSyncTime || '—' }}
                  </span>
                </div>
              </div>
            </div>

            <!-- 治理标签 -->
            <div v-if="(item.tags || []).length > 0">
              <div class="mb-6px px-2px text-11.5px text-#475569 font-600 dark:text-#B0BAC9">治理标签</div>
              <div class="flex flex-wrap gap-6px">
                <span
                  v-for="t in item.tags"
                  :key="String(t.tagId)"
                  class="inspector-card inline-flex items-center rd-999px px-10px py-3px text-12px text-#334155 dark:text-#E5E7EB"
                >
                  #{{ t.tagName }}
                </span>
              </div>
            </div>
          </div>
        </NSpin>

        <!-- Tab 2: 字段结构（内联搜索 + 命中列自动置顶高亮） -->
        <div v-else-if="activeTab === 'columns'" class="flex flex-col gap-10px">
          <NInput v-model:value="columnSearch" size="small" clearable placeholder="在当前表内快筛字段名或注释...">
            <template #prefix>
              <icon-carbon-search class="text-13px text-#5A6577 dark:text-#94A3B8" />
            </template>
          </NInput>

          <NSpin :show="detailLoading">
            <NEmpty
              v-if="!detailLoading && displayColumns.length === 0"
              description="无匹配字段"
              size="small"
              class="py-32px"
            />
            <div v-else class="inspector-card overflow-hidden rd-10px">
              <div
                v-for="col in displayColumns"
                :key="String(col.columnId)"
                class="inspector-col-row px-12px py-9px"
                :class="{ 'is-hit': isColumnTokenHit(col) }"
              >
                <div class="flex items-center justify-between gap-8px">
                  <div class="min-w-0 flex items-center gap-6px">
                    <span
                      v-if="col.isPk === '1'"
                      class="shrink-0 rd-4px bg-amber-500/15 px-5px py-1px text-10.5px text-amber-800 font-700 dark:text-amber-300"
                    >
                      PK
                    </span>
                    <span class="truncate text-12.5px text-#111827 font-600 font-mono dark:text-#F3F4F6">
                      <template v-for="(seg, idx) in splitHighlightSegments(col.columnName, tokens)" :key="idx">
                        <mark v-if="seg.hit" class="inspector-mark">{{ seg.text }}</mark>
                        <template v-else>{{ seg.text }}</template>
                      </template>
                    </span>
                  </div>
                  <span class="shrink-0 text-11.5px text-#5A6577 font-mono dark:text-#94A3B8">
                    {{ formatColumnType(col) }}
                  </span>
                </div>
                <div class="mt-3px text-12px text-#475569 leading-snug dark:text-#B0BAC9">
                  <template v-if="col.businessComment || col.sourceComment || col.displayName">
                    <template
                      v-for="(seg, idx) in splitHighlightSegments(
                        col.businessComment || col.sourceComment || col.displayName || '',
                        tokens
                      )"
                      :key="idx"
                    >
                      <mark v-if="seg.hit" class="inspector-mark">{{ seg.text }}</mark>
                      <template v-else>{{ seg.text }}</template>
                    </template>
                  </template>
                  <span v-else class="text-#5A6577/75 dark:text-#94A3B8/75">暂无字段注释</span>
                </div>
              </div>
            </div>
          </NSpin>
        </div>

        <!-- Tab 3: 1 跳血缘速览 -->
        <NSpin v-else-if="activeTab === 'lineage' && canViewLineage" :show="lineageLoading">
          <div class="flex flex-col gap-14px">
            <div>
              <div class="mb-6px px-2px text-11.5px text-#475569 font-600 dark:text-#B0BAC9">
                直接上游来源 ({{ upstreamNodes.length }})
              </div>
              <div
                v-if="upstreamNodes.length === 0"
                class="inspector-card rd-10px px-12px py-12px text-12px text-#5A6577 dark:text-#94A3B8"
              >
                暂无直接上游血缘记录
              </div>
              <div v-else class="inspector-card overflow-hidden rd-10px">
                <button
                  v-for="node in upstreamNodes"
                  :key="node.nodeId"
                  type="button"
                  class="inspector-lineage-row"
                  @click="emit('openLineageNode', node)"
                >
                  <div class="min-w-0 flex-1">
                    <div class="flex items-center gap-6px">
                      <DatasourceTypeIcon :type="node.dsType || 'postgresql'" :size="14" class="shrink-0" />
                      <span class="truncate text-12.5px text-#111827 font-600 font-mono dark:text-#F3F4F6">
                        {{ node.name }}
                      </span>
                    </div>
                    <div class="mt-2px truncate text-11.5px text-#5A6577 dark:text-#94A3B8">
                      {{ [node.dsName, node.schemaName].filter(Boolean).join(' / ') }}
                    </div>
                  </div>
                  <icon-carbon-chevron-right class="shrink-0 text-14px text-#5A6577 dark:text-#94A3B8" />
                </button>
              </div>
            </div>

            <div>
              <div class="mb-6px px-2px text-11.5px text-#475569 font-600 dark:text-#B0BAC9">
                直接下游去向 ({{ downstreamNodes.length }})
              </div>
              <div
                v-if="downstreamNodes.length === 0"
                class="inspector-card rd-10px px-12px py-12px text-12px text-#5A6577 dark:text-#94A3B8"
              >
                暂无直接下游血缘记录
              </div>
              <div v-else class="inspector-card overflow-hidden rd-10px">
                <button
                  v-for="node in downstreamNodes"
                  :key="node.nodeId"
                  type="button"
                  class="inspector-lineage-row"
                  @click="emit('openLineageNode', node)"
                >
                  <div class="min-w-0 flex-1">
                    <div class="flex items-center gap-6px">
                      <DatasourceTypeIcon :type="node.dsType || 'postgresql'" :size="14" class="shrink-0" />
                      <span class="truncate text-12.5px text-#111827 font-600 font-mono dark:text-#F3F4F6">
                        {{ node.name }}
                      </span>
                    </div>
                    <div class="mt-2px truncate text-11.5px text-#5A6577 dark:text-#94A3B8">
                      {{ [node.dsName, node.schemaName].filter(Boolean).join(' / ') }}
                    </div>
                  </div>
                  <icon-carbon-chevron-right class="shrink-0 text-14px text-#5A6577 dark:text-#94A3B8" />
                </button>
              </div>
            </div>

            <NButton block size="small" secondary type="primary" @click="emit('openExplorer', item, 'lineage')">
              在元数据浏览查看完整血缘图谱 ↗
            </NButton>
          </div>
        </NSpin>
      </NScrollbar>
    </div>
  </aside>
</template>

<style scoped>
.inspector-pane {
  background-color: #fafbfd;
}

.dark .inspector-pane {
  background-color: #17171a;
}

.inspector-bordered {
  border-left: 1px solid rgba(15, 23, 42, 0.08);
}

.dark .inspector-bordered {
  border-left-color: rgba(255, 255, 255, 0.09);
}

.inspector-head {
  border-bottom: 1px solid rgba(15, 23, 42, 0.07);
}

.dark .inspector-head {
  border-bottom-color: rgba(255, 255, 255, 0.08);
}

.inspector-icon-well {
  background-color: #ffffff;
  border: 1px solid rgba(15, 23, 42, 0.08);
  box-shadow: 0 1px 2px rgba(15, 23, 42, 0.04);
}

.dark .inspector-icon-well {
  background-color: #242428;
  border-color: rgba(255, 255, 255, 0.1);
}

.inspector-close-btn {
  color: #5a6577;
}

.dark .inspector-close-btn {
  color: #94a3b8;
}

.inspector-close-btn:hover {
  background-color: rgba(15, 23, 42, 0.06);
  color: #111827;
}

.dark .inspector-close-btn:hover {
  background-color: rgba(255, 255, 255, 0.1);
  color: #ffffff;
}

.inspector-segmented {
  background-color: #eef2f6;
}

.dark .inspector-segmented {
  background-color: rgba(255, 255, 255, 0.08);
}

.inspector-seg-btn {
  background: transparent;
  color: #475569;
}

.dark .inspector-seg-btn {
  color: #b0bac9;
}

.inspector-seg-btn.is-selected {
  background-color: #ffffff;
  color: #111827;
  font-weight: 600;
  box-shadow: 0 1px 2px rgba(15, 23, 42, 0.1);
}

.dark .inspector-seg-btn.is-selected {
  background-color: #323236;
  color: #ffffff;
}

.inspector-card {
  background-color: #ffffff;
  border: 1px solid rgba(15, 23, 42, 0.08);
}

.dark .inspector-card {
  background-color: #1f1f23;
  border-color: rgba(255, 255, 255, 0.09);
}

.inspector-metric-cell {
  padding: 10px 12px;
  border-color: rgba(15, 23, 42, 0.06);
}

.dark .inspector-metric-cell {
  border-color: rgba(255, 255, 255, 0.07);
}

.inspector-divider {
  border-top: 1px solid rgba(15, 23, 42, 0.06);
}

.dark .inspector-divider {
  border-top-color: rgba(255, 255, 255, 0.07);
}

.inspector-kv-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 9px 12px;
  font-size: 12.5px;
  border-bottom: 1px solid rgba(15, 23, 42, 0.06);
}

.dark .inspector-kv-row {
  border-bottom-color: rgba(255, 255, 255, 0.07);
}

.inspector-kv-row:last-child {
  border-bottom: 0;
}

.inspector-col-row {
  border-bottom: 1px solid rgba(15, 23, 42, 0.06);
}

.dark .inspector-col-row {
  border-bottom-color: rgba(255, 255, 255, 0.07);
}

.inspector-col-row:last-child {
  border-bottom: 0;
}

.inspector-col-row.is-hit {
  background-color: #fffbeb;
  box-shadow: inset 3px 0 0 #d97706;
}

.dark .inspector-col-row.is-hit {
  background-color: rgba(245, 158, 11, 0.11);
  box-shadow: inset 3px 0 0 #f59e0b;
}

.inspector-mark {
  background-color: #fef08a;
  color: #111827;
  border-radius: 3px;
  padding: 0 2px;
}

.dark .inspector-mark {
  background-color: rgba(250, 204, 21, 0.28);
  color: #fef9c3;
}

.inspector-lineage-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  width: 100%;
  padding: 10px 12px;
  border: 0;
  border-bottom: 1px solid rgba(15, 23, 42, 0.06);
  background: transparent;
  text-align: left;
  cursor: pointer;
  transition: background-color 0.14s ease;
}

.dark .inspector-lineage-row {
  border-bottom-color: rgba(255, 255, 255, 0.07);
}

.inspector-lineage-row:last-child {
  border-bottom: 0;
}

.inspector-lineage-row:hover {
  background-color: #f6f8fb;
}

.dark .inspector-lineage-row:hover {
  background-color: rgba(255, 255, 255, 0.06);
}

.inspector-close-btn:focus-visible,
.inspector-seg-btn:focus-visible,
.inspector-lineage-row:focus-visible {
  outline: 2px solid rgb(var(--primary-color));
  outline-offset: -1px;
}

@media (prefers-reduced-motion: reduce) {
  .inspector-seg-btn,
  .inspector-close-btn,
  .inspector-lineage-row {
    transition: none !important;
  }
}
</style>
