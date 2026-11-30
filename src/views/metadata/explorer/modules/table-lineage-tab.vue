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

const canEditLayer = computed(() => hasAuth('governance:lineage:edit') || hasAuth('metadata:catalog:edit'));

const layerOptions = computed(() =>
  orgLayerOptions.value.length > 0
    ? orgLayerOptions.value
    : [
        { label: '00 来源业务系统', value: 'SOURCE' },
        { label: '00 贴源 ODS', value: 'ODS' },
        { label: '01 原始库 (GA 240)', value: 'ORIGINAL_240' },
        { label: '02 资源库 (GA 241)', value: 'RESOURCE_241' },
        { label: '03 主题库 (GA 242)', value: 'TOPIC_242' },
        { label: '04 知识库', value: 'KNOWLEDGE_04' },
        { label: '05 业务/专题库', value: 'BUSINESS_05' },
        { label: '06 索引库 (GA 243)', value: 'INDEX_243' }
      ]
);

const inheritedSchemaLabel = computed(() => {
  const code = props.tableDetail.schemaOrgLayerCode;
  if (!code) return '';
  const hit = layerOptions.value.find(o => o.value === code);
  return String(hit?.label || code);
});

watch(
  () => props.tableDetail.orgLayerCode,
  val => {
    currentOrgLayer.value = val || null;
  }
);

async function handleLayerChange(val: string | null) {
  const nextCode = val || '';
  savingLayer.value = true;
  try {
    const { error } = await fetchUpdateTableOrgLayer(props.tableDetail.tableId, nextCode);
    if (!error) {
      currentOrgLayer.value = val;
      window.$message?.success(
        nextCode
          ? '已保存表级公安库层覆写'
          : inheritedSchemaLabel.value
            ? `已清除表级覆写，恢复继承 Schema「${inheritedSchemaLabel.value}」`
            : '已清除表级覆写，恢复自动推断'
      );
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
        <NTag v-if="currentOrgLayer" size="tiny" :bordered="false" type="primary">表级覆写</NTag>
        <NTag v-else-if="inheritedSchemaLabel" size="tiny" :bordered="false" type="info">
          继承 Schema · {{ inheritedSchemaLabel }}
        </NTag>
        <NSelect
          :value="currentOrgLayer"
          size="small"
          clearable
          :disabled="!canEditLayer"
          :loading="savingLayer"
          :options="layerOptions"
          :placeholder="inheritedSchemaLabel ? '单表覆写（清空恢复继承）' : '自动推断（可手工标注）'"
          class="shrink-0 !w-176px"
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
  </NCard>
</template>
