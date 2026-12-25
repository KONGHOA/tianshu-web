<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { fetchUpdateTableOrgCategory } from '@/service/api/metadata';
import { useAuth } from '@/hooks/business/auth';
import { useOrgCategoryTree } from '@/hooks/business/org-category';
import LineageGraphCanvas from '@/views/governance/lineage/components/lineage-graph-canvas.vue';
import LineageImpactTable from '@/views/governance/lineage/components/lineage-impact-table.vue';

defineOptions({ name: 'TableLineageTab' });

interface Props {
  tableDetail: Api.Metadata.MetaTableDetail;
}

const props = defineProps<Props>();
const emit = defineEmits<{
  (e: 'drillTable', tableId: CommonType.IdType): void;
  (e: 'updated'): void;
}>();

const { hasAuth } = useAuth();
const { refresh: refreshGlobalOrgTree } = useOrgCategoryTree(true);

const viewMode = ref<'graph' | 'impact'>('graph');
const currentOrgCode = ref<string | null>(props.tableDetail.orgLayerCode || null);
const savingLayer = ref(false);
const graphCanvasRef = ref<InstanceType<typeof LineageGraphCanvas> | null>(null);

const canEditLayer = computed(() => hasAuth('governance:lineage:edit') || hasAuth('metadata:catalog:edit'));
const hasExplicitOverride = computed(
  () => props.tableDetail.explicitOrgCatId !== null && props.tableDetail.explicitOrgCatId !== undefined
);

watch(
  () => props.tableDetail.orgLayerCode,
  val => {
    currentOrgCode.value = val || null;
  }
);

async function handleCategoryChange(val: CommonType.IdType | null) {
  const nextCode = val ? String(val) : '';
  savingLayer.value = true;
  try {
    const { data, error } = await fetchUpdateTableOrgCategory(props.tableDetail.tableId, {
      categoryCode: nextCode || undefined,
      resetToInherit: !nextCode
    });
    if (!error) {
      currentOrgCode.value = data?.categoryCode || nextCode || null;
      window.$message?.success(
        nextCode
          ? `已将表数据组织分类覆写为「${data?.categoryName || nextCode}」`
          : `已恢复继承上级数据组织分类：${data?.categoryName || '自动归类'}`
      );
      await refreshGlobalOrgTree();
      emit('updated');
      graphCanvasRef.value?.reload();
    }
  } finally {
    savingLayer.value = false;
  }
}

async function handleResetToInherit() {
  await handleCategoryChange(null);
}

function handleDrillTable(tableId: CommonType.IdType) {
  emit('drillTable', tableId);
}
</script>

<template>
  <section class="explorer-panel p-16px">
    <!-- 顶部视图切换与数据组织分类快捷配置条 -->
    <div class="mb-12px flex flex-wrap items-center justify-between gap-10px">
      <div class="flex items-center gap-10px">
        <div class="explorer-segmented" role="group" aria-label="血缘视图模式">
          <button
            type="button"
            class="explorer-seg-btn"
            :class="{ 'is-selected': viewMode === 'graph' }"
            @click="viewMode = 'graph'"
          >
            <icon-carbon-flow-data class="text-14px" />
            <span>拓扑图谱视图</span>
          </button>
          <button
            type="button"
            class="explorer-seg-btn"
            :class="{ 'is-selected': viewMode === 'impact' }"
            @click="viewMode = 'impact'"
          >
            <icon-carbon-table-split class="text-14px" />
            <span>变更影响分析表</span>
          </button>
        </div>

        <span class="explorer-muted hidden text-12px md:inline">
          双击表节点切换中心视角；开启字段级血缘后点击字段高亮列级链路
        </span>
      </div>

      <div class="flex flex-wrap items-center gap-8px">
        <span class="explorer-muted text-12px font-500">数据组织分类</span>
        <OrgCategoryBadge
          :category-id="tableDetail.effectiveOrgCatId"
          :code="tableDetail.orgLayerCode"
          :name="tableDetail.orgCategoryName"
          :color-token="tableDetail.orgColorToken"
          :source="tableDetail.orgCatSource"
          :source-label="tableDetail.orgCatSourceLabel"
          show-source
        />
        <OrgCategorySelect
          v-if="canEditLayer"
          :value="currentOrgCode"
          value-field="code"
          size="small"
          clearable
          :disabled="savingLayer"
          placeholder="调整表级组织分类"
          class="shrink-0 !w-176px"
          @update:value="handleCategoryChange"
        />
        <NButton
          v-if="canEditLayer && hasExplicitOverride"
          size="tiny"
          secondary
          :loading="savingLayer"
          @click="handleResetToInherit"
        >
          恢复继承
        </NButton>
      </div>
    </div>

    <LineageGraphCanvas
      v-if="viewMode === 'graph'"
      ref="graphCanvasRef"
      :table-id="tableDetail.tableId"
      :object-type="tableDetail.objectType"
      :ds-id="tableDetail.dsId"
      :ds-type="tableDetail.dsType"
      :db-name="tableDetail.dbName"
      :schema-name="tableDetail.schemaName"
      height="610px"
      @drill-table="handleDrillTable"
    />

    <LineageImpactTable
      v-else
      :table-id="tableDetail.tableId"
      :table-name="tableDetail.tableName"
      :columns="tableDetail.columns"
      @drill-table="handleDrillTable"
    />
  </section>
</template>
