<script setup lang="ts">
import { computed, ref } from 'vue';
import { Handle, Position } from '@vue-flow/core';
import type { DropdownOption } from 'naive-ui';
import DatasourceTypeIcon from '@/views/metadata/components/datasource-type-icon.vue';

defineOptions({ name: 'LineageTableNode' });

export interface LineageNodeCardData {
  node: Api.Governance.LineageNode;
  showColumns: boolean;
  showSecurity: boolean;
  showHealth: boolean;
  selectedColumnKey: string;
  highlightedColumnKeys: Set<string>;
  dimmed: boolean;
  editable: boolean;
  onFocusNode?: (node: Api.Governance.LineageNode) => void;
  onExpandDirection?: (node: Api.Governance.LineageNode, direction: 'UPSTREAM' | 'DOWNSTREAM') => void;
  onSelectColumn?: (nodeId: string, colName: string) => void;
  onAddLineage?: (node: Api.Governance.LineageNode, direction: 'UPSTREAM' | 'DOWNSTREAM') => void;
  onOpenTableDetail?: (node: Api.Governance.LineageNode) => void;
}

const props = defineProps<{
  data: LineageNodeCardData;
}>();

const expandedAllCols = ref(false);
const colSearch = ref('');

const node = computed(() => props.data.node);

const isRoot = computed(() => node.value.direction === 'ROOT');
const isUpstream = computed(() => node.value.direction === 'UPSTREAM');
const isOffline = computed(() => node.value.entityStatus === 'OFFLINE');
const isExternal = computed(() => node.value.entityStatus === 'EXTERNAL' || node.value.entityType === 'EXTERNAL_ASSET');
const isMaterializedView = computed(() => node.value.objectType === 'MATERIALIZED_VIEW');
const isView = computed(() => node.value.objectType === 'VIEW');

const headerToneClass = computed(() => {
  if (isOffline.value) {
    return 'border-dashed border-rose-400/80 bg-slate-50/95 shadow-[0_0_0_2px_rgba(244,63,94,0.12)] dark:border-rose-500/70 dark:bg-#1b1d24';
  }
  if (isExternal.value) {
    return 'border-dashed border-slate-400/75 bg-slate-50/85 dark:border-slate-500/70 dark:bg-#1b1e25';
  }
  if (props.data.showSecurity && node.value.hasSecurityRisk) {
    return 'border-rose-400/90 bg-white shadow-[0_0_0_2px_rgba(244,63,94,0.18)] dark:border-rose-500/80 dark:bg-#1e2128';
  }
  if (isRoot.value) {
    return 'border-primary bg-white shadow-[0_0_0_2px_rgba(14,66,210,0.16)] dark:bg-#1e2128';
  }
  if (isUpstream.value) {
    return 'border-emerald-400/80 bg-white dark:border-emerald-500/60 dark:bg-#1e2128';
  }
  return 'border-amber-400/80 bg-white dark:border-amber-500/60 dark:bg-#1e2128';
});

const directionBadgeClass = computed(() => {
  if (isRoot.value) return 'bg-primary text-white';
  if (isUpstream.value) return 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300';
  return 'bg-amber-500/12 text-amber-700 dark:text-amber-300';
});

const directionLabel = computed(() => {
  if (isRoot.value) return '当前聚焦';
  if (isUpstream.value) return `上游 -${node.value.depth}`;
  return `下游 +${node.value.depth}`;
});

const isAbnormal = computed(
  () => Boolean(node.value.anomalyFlag && node.value.anomalyFlag !== 'NORMAL') || Boolean(node.value.hasBreakingChange)
);

const allColumns = computed(() => node.value.columns || []);

const lineageOnlyColumns = computed(() => allColumns.value.filter(c => c.hasLineage));

const visibleColumns = computed(() => {
  if (!props.data.showColumns || allColumns.value.length === 0) return [];
  const kw = colSearch.value.trim().toLowerCase();
  let base =
    expandedAllCols.value || lineageOnlyColumns.value.length === 0 ? allColumns.value : lineageOnlyColumns.value;
  if (kw) {
    // 搜不到血缘列时自动回退搜索全表列（借鉴 OpenMetadata 体验细节）
    const filtered = base.filter(
      c => c.columnName.toLowerCase().includes(kw) || (c.displayComment || '').toLowerCase().includes(kw)
    );
    base =
      filtered.length > 0
        ? filtered
        : allColumns.value.filter(
            c => c.columnName.toLowerCase().includes(kw) || (c.displayComment || '').toLowerCase().includes(kw)
          );
  }
  return base.slice(0, expandedAllCols.value ? 60 : 12);
});

const actionMenuOptions = computed<DropdownOption[]>(() => {
  const opts: DropdownOption[] = [];
  if (!isRoot.value) {
    opts.push({ label: '设为中心视角', key: 'focus' });
  }
  if (props.data.editable) {
    opts.push({ label: '添加上游血缘', key: 'add-up' });
    opts.push({ label: '添加下游血缘', key: 'add-down' });
  }
  if (
    !isOffline.value &&
    (node.value.entityType === 'TABLE' || node.value.entityType === 'VIEW') &&
    node.value.entityId &&
    node.value.dsId
  ) {
    opts.push({ label: '前往元数据工作台查看', key: 'detail' });
  }
  return opts;
});

function handleMenuSelect(key: string) {
  if (key === 'focus') {
    props.data.onFocusNode?.(node.value);
  } else if (key === 'add-up') {
    props.data.onAddLineage?.(node.value, 'UPSTREAM');
  } else if (key === 'add-down') {
    props.data.onAddLineage?.(node.value, 'DOWNSTREAM');
  } else if (key === 'detail') {
    props.data.onOpenTableDetail?.(node.value);
  }
}

function colKey(colName: string) {
  return `${node.value.nodeId}:${colName.toLowerCase()}`;
}

function isColHighlighted(colName: string) {
  const k = colKey(colName);
  return props.data.selectedColumnKey === k || props.data.highlightedColumnKeys.has(k);
}

const showSecurityStrip = computed(() =>
  Boolean(
    props.data.showSecurity &&
    (node.value.recordSensitivityLevel ||
      node.value.acquireModeCode ||
      node.value.hasSecurityRisk ||
      node.value.appName)
  )
);

function acquireModeLabel(code?: string) {
  if (code === '01') return '侦控01';
  if (code === '02') return '管控02';
  if (code === '03') return '管理03';
  if (code === '04') return '公开04';
  return '';
}
</script>

<template>
  <div
    class="relative w-276px select-none rd-10px border text-12px transition-all"
    :class="[headerToneClass, data.dimmed ? 'opacity-35' : 'opacity-100']"
  >
    <!-- 表级左右连线锚点 -->
    <Handle
      id="table-in"
      type="target"
      :position="Position.Left"
      class="!h-8px !w-8px !border-2 !border-white !bg-primary dark:!border-#1e2128"
    />
    <Handle
      id="table-out"
      type="source"
      :position="Position.Right"
      class="!h-8px !w-8px !border-2 !border-white !bg-primary dark:!border-#1e2128"
    />

    <!-- 左侧按需懒加载展开上游 '+' 按钮 -->
    <button
      v-if="node.hasMoreUpstream"
      type="button"
      title="展开更深层上游血缘"
      class="absolute top-26px z-10 h-20px w-20px flex cursor-pointer items-center justify-center rd-full border border-emerald-400 bg-white text-emerald-600 shadow-sm -left-24px hover:bg-emerald-50 dark:bg-#1e2128 dark:text-emerald-300"
      @click.stop="data.onExpandDirection?.(node, 'UPSTREAM')"
    >
      <icon-carbon-add class="text-12px" />
    </button>

    <!-- 右侧按需懒加载展开下游 '+' 按钮 -->
    <button
      v-if="node.hasMoreDownstream"
      type="button"
      title="展开更深层下游血缘"
      class="absolute top-26px z-10 h-20px w-20px flex cursor-pointer items-center justify-center rd-full border border-amber-400 bg-white text-amber-600 shadow-sm -right-24px hover:bg-amber-50 dark:bg-#1e2128 dark:text-amber-300"
      @click.stop="data.onExpandDirection?.(node, 'DOWNSTREAM')"
    >
      <icon-carbon-add class="text-12px" />
    </button>

    <!-- 节点顶部元信息条：方向 + 状态/类型 + 库层 + 菜单 -->
    <div class="flex items-center justify-between gap-6px border-b border-slate-100 px-10px py-6px dark:border-white/8">
      <div class="min-w-0 flex items-center gap-4px">
        <span class="shrink-0 rd-4px px-5px py-1px text-10px font-600" :class="directionBadgeClass">
          {{ directionLabel }}
        </span>
        <NTooltip v-if="isOffline" trigger="hover">
          <template #trigger>
            <span
              class="shrink-0 rd-4px bg-rose-500/14 px-5px py-1px text-10px text-rose-700 font-600 dark:text-rose-300"
            >
              上游已下线
            </span>
          </template>
          该物理表已从源库下线，下游视图仍存在引用（悬空引用风险）
        </NTooltip>
        <span
          v-else-if="isMaterializedView"
          class="shrink-0 rd-4px bg-amber-500/14 px-4px py-1px text-10px text-amber-700 font-600 dark:text-amber-300"
          title="物化视图 (MATERIALIZED_VIEW)"
        >
          MV
        </span>
        <span
          v-else-if="isView"
          class="shrink-0 rd-4px bg-sky-500/12 px-4px py-1px text-10px text-sky-700 font-600 dark:text-sky-300"
          title="视图 (VIEW)"
        >
          VIEW
        </span>
        <span
          v-if="node.orgLayerLabel"
          class="truncate rd-4px px-5px py-1px text-10px"
          :class="
            isExternal
              ? 'bg-slate-200/80 text-slate-600 dark:bg-white/10 dark:text-slate-300'
              : 'bg-slate-100 text-slate-600 dark:bg-white/8 dark:text-slate-300'
          "
        >
          {{ node.orgLayerLabel }}
        </span>
      </div>

      <div class="flex shrink-0 items-center gap-4px">
        <NTooltip v-if="data.showHealth && isAbnormal" trigger="hover">
          <template #trigger>
            <span class="h-8px w-8px inline-block rd-full bg-rose-500" />
          </template>
          <div class="text-11px">
            <div v-if="node.anomalyFlag && node.anomalyFlag !== 'NORMAL'">数据量异常：{{ node.anomalyFlag }}</div>
            <div v-if="node.hasBreakingChange">近 7 天发生破坏性结构变更</div>
          </div>
        </NTooltip>

        <NDropdown
          v-if="actionMenuOptions.length > 0"
          trigger="click"
          :options="actionMenuOptions"
          @select="handleMenuSelect"
        >
          <button
            type="button"
            class="h-20px w-20px flex cursor-pointer items-center justify-center rd-4px border-0 bg-transparent text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-white/10"
            @click.stop
          >
            ⋮
          </button>
        </NDropdown>
      </div>
    </div>

    <!-- 节点主体：图标 + 物理名 + 中文名 + 位置 -->
    <div class="px-10px py-8px" @dblclick.stop="data.onFocusNode?.(node)">
      <div class="flex items-start gap-8px">
        <div class="mt-2px shrink-0">
          <DatasourceTypeIcon v-if="node.dsType" :type="node.dsType" :size="24" />
          <div v-else class="h-24px w-24px flex items-center justify-center rd-6px bg-primary/10 text-primary">
            <icon-carbon-network-3 class="text-14px" />
          </div>
        </div>
        <div class="min-w-0 flex-1">
          <div
            class="truncate text-13px font-700 font-mono"
            :class="isOffline ? 'text-slate-600 dark:text-slate-300' : 'text-slate-900 dark:text-slate-50'"
            :title="node.fqn || node.name"
          >
            {{ node.name }}
          </div>
          <div
            v-if="node.displayName && node.displayName !== node.name"
            class="mt-1px truncate text-11px text-slate-500 dark:text-slate-400"
            :title="node.displayName"
          >
            {{ node.displayName }}
          </div>
          <div
            v-if="node.dsName || node.schemaName || node.dsDeleted"
            class="mt-2px flex items-center gap-4px truncate text-10px text-slate-400 font-mono"
            :title="node.fqn"
          >
            <span class="truncate">{{ [node.dsName, node.dbName, node.schemaName].filter(Boolean).join(' / ') }}</span>
            <NTag v-if="node.dsDeleted" size="tiny" :bordered="false" type="error">源已删除</NTag>
          </div>
        </div>
      </div>

      <!-- GA 231 安全透视徽标条 -->
      <div v-if="showSecurityStrip" class="mt-7px flex flex-wrap items-center gap-4px">
        <NTag v-if="node.recordSensitivityLevel" size="tiny" :bordered="false" type="warning">
          敏 {{ node.recordSensitivityLevel }}
        </NTag>
        <NTag v-if="acquireModeLabel(node.acquireModeCode)" size="tiny" :bordered="false" type="info">
          {{ acquireModeLabel(node.acquireModeCode) }}
        </NTag>
        <NTag v-if="node.hasSecurityRisk" size="tiny" :bordered="false" type="error">
          <template #icon>
            <icon-carbon-warning-alt class="text-11px" />
          </template>
          安全风险
        </NTag>
        <span v-if="node.appName" class="max-w-120px truncate text-10px text-slate-400" :title="node.appName">
          {{ node.appName }}
        </span>
      </div>
    </div>

    <!-- 字段级展开区域 -->
    <div
      v-if="data.showColumns && allColumns.length > 0"
      class="border-t border-slate-100 bg-slate-50/70 px-8px py-6px dark:border-white/8 dark:bg-white/3"
    >
      <div class="mb-4px flex items-center justify-between gap-4px">
        <NInput
          v-model:value="colSearch"
          size="tiny"
          clearable
          placeholder="搜字段..."
          class="shrink-0 !w-135px"
          @click.stop
        />
        <button
          type="button"
          class="cursor-pointer border-0 bg-transparent px-4px text-10px text-primary hover:underline"
          @click.stop="expandedAllCols = !expandedAllCols"
        >
          {{
            expandedAllCols
              ? `收起(${allColumns.length})`
              : lineageOnlyColumns.length > 0
                ? `全部(${allColumns.length})`
                : `展开(${allColumns.length})`
          }}
        </button>
      </div>

      <div class="max-h-180px flex flex-col gap-2px overflow-y-auto">
        <div
          v-for="col in visibleColumns"
          :key="col.columnName"
          class="relative flex cursor-pointer items-center justify-between gap-6px rd-4px px-6px py-3px text-11px transition-colors"
          :class="
            isColHighlighted(col.columnName)
              ? 'bg-primary/15 text-primary font-600'
              : 'hover:bg-slate-200/60 dark:hover:bg-white/8'
          "
          @click.stop="data.onSelectColumn?.(node.nodeId, col.columnName)"
        >
          <Handle
            :id="`col-in:${col.columnName.toLowerCase()}`"
            type="target"
            :position="Position.Left"
            class="!-left-10px !h-6px !w-6px !border-0 !bg-emerald-500/80"
          />
          <div class="min-w-0 flex items-center gap-4px">
            <span v-if="col.isPk === '1'" class="shrink-0 text-9px text-amber-600 font-700">PK</span>
            <span class="truncate font-mono">{{ col.columnName }}</span>
            <span
              v-if="col.fieldCategoryCode"
              class="shrink-0 rd-3px bg-amber-500/12 px-3px text-9px text-amber-700 dark:text-amber-300"
            >
              {{ col.fieldCategoryCode }}
            </span>
          </div>
          <span class="shrink-0 text-10px text-slate-400 font-mono">{{ col.dataType || '' }}</span>
          <Handle
            :id="`col-out:${col.columnName.toLowerCase()}`"
            type="source"
            :position="Position.Right"
            class="!-right-10px !h-6px !w-6px !border-0 !bg-primary/80"
          />
        </div>
      </div>
    </div>
  </div>
</template>
