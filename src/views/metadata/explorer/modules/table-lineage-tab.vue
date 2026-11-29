<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { fetchUpdateTableOrgLayer } from '@/service/api/governance';
import { useAuth } from '@/hooks/business/auth';
import { useDict } from '@/hooks/business/dict';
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
const { options: orgLayerOptions } = useDict('gov_org_layer');

const viewMode = ref<'graph' | 'impact'>('graph');
const currentOrgLayer = ref<string | null>(props.tableDetail.orgLayerCode || null);
const savingLayer = ref(false);
const graphCanvasRef = ref<InstanceType<typeof LineageGraphCanvas> | null>(null);

const canEditLayer = computed(() => hasAuth('governance:lineage:edit'));

const layerOptions = computed(() =>
  orgLayerOptions.value.length > 0
    ? orgLayerOptions.value
    : [
        { label: '01 原始库', value: '01' },
        { label: '02 资源库', value: '02' },
        { label: '03 主题库', value: '03' },
        { label: '04 知识库', value: '04' },
        { label: '05 业务库', value: '05' },
        { label: '06 专题库', value: '06' },
        { label: '07 应用服务', value: '07' }
      ]
);

watch(
  () => props.tableDetail.orgLayerCode,
  val => {
    currentOrgLayer.value = val || null;
  }
);

async function handleLayerChange(val: string | null) {
  if (!val) return;
  savingLayer.value = true;
  try {
    const { error } = await fetchUpdateTableOrgLayer(props.tableDetail.tableId, val);
    if (!error) {
      window.$message?.success('已更新表的公安数据组织库层');
      emit('updated');
      graphCanvasRef.value?.reload();
    }
  } finally {
    savingLayer.value = false;
  }
}

function handleDrillTable(tableId: CommonType.IdType) {
  emit('drillTable', tableId);
}
</script>

<template>
  <NCard size="small" :bordered="false" class="card-wrapper" content-class="!p-14px">
    <!-- 顶部视图切换与公安库层快捷配置条 -->
    <div class="mb-12px flex flex-wrap items-center justify-between gap-10px">
      <div class="flex items-center gap-10px">
        <NRadioGroup v-model:value="viewMode" size="small">
          <NRadioButton value="graph">
            <div class="flex items-center gap-5px">
              <icon-carbon-flow-data class="text-14px" />
              <span>拓扑图谱视图</span>
            </div>
          </NRadioButton>
          <NRadioButton value="impact">
            <div class="flex items-center gap-5px">
              <icon-carbon-table-split class="text-14px" />
              <span>变更影响分析表</span>
            </div>
          </NRadioButton>
        </NRadioGroup>

        <span class="hidden text-12px text-slate-400 md:inline">
          双击任意表节点可切换中心视角；开启「字段级血缘」后点击字段可端到端高亮列级链路
        </span>
      </div>

      <div class="flex items-center gap-8px">
        <span class="text-12px text-slate-500">公安六库层级 (GA 200):</span>
        <NSelect
          v-model:value="currentOrgLayer"
          size="small"
          :disabled="!canEditLayer"
          :loading="savingLayer"
          :options="layerOptions"
          placeholder="未识别库层"
          class="shrink-0 !w-136px"
          @update:value="handleLayerChange"
        />
      </div>
    </div>

    <LineageGraphCanvas
      v-if="viewMode === 'graph'"
      ref="graphCanvasRef"
      :table-id="tableDetail.tableId"
      :object-type="tableDetail.objectType"
      :ds-id="tableDetail.dsId"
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
  </NCard>
</template>
