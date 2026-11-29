<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue';
import type { SelectOption } from 'naive-ui';
import { fetchGetTableDetail } from '@/service/api/metadata';
import { fetchSaveLineageEdge, fetchSearchLineageEntities } from '@/service/api/governance';
import { useDict } from '@/hooks/business/dict';

defineOptions({ name: 'LineageEditDrawer' });

interface Props {
  show: boolean;
  anchorNode: Api.Governance.LineageNode | null;
  defaultDirection?: 'UPSTREAM' | 'DOWNSTREAM';
}

const props = withDefaults(defineProps<Props>(), {
  defaultDirection: 'DOWNSTREAM'
});

const emit = defineEmits<{
  (e: 'update:show', value: boolean): void;
  (e: 'saved'): void;
}>();

const { options: transformOptions } = useDict('gov_lineage_transform');

const visible = computed({
  get: () => props.show,
  set: val => emit('update:show', val)
});

const entityTypeOptions: SelectOption[] = [
  { label: '物理表 (TABLE)', value: 'TABLE' },
  { label: '数据库视图 (VIEW)', value: 'VIEW' },
  { label: '234 警务应用 (APPLICATION_234)', value: 'APPLICATION_234' },
  { label: '250 数据服务接口 (DATA_SERVICE_250)', value: 'DATA_SERVICE_250' },
  { label: '外部/暂未纳管资产 (EXTERNAL_ASSET)', value: 'EXTERNAL_ASSET' }
];

const form = reactive({
  direction: 'DOWNSTREAM' as 'UPSTREAM' | 'DOWNSTREAM',
  peerEntityType: 'TABLE' as Api.Governance.LineageEntityType,
  peerEntityId: null as CommonType.IdType | null,
  peerFqn: '',
  peerDisplayName: '',
  transformType: 'DIRECT' as string,
  pipelineName: '',
  edgeDesc: '',
  sqlQuery: ''
});

interface ColumnMappingRow {
  fromColumn: string | null;
  toColumn: string | null;
  transformType: string;
  transformExpr: string;
}

const columnMappings = ref<ColumnMappingRow[]>([]);
const searchingPeer = ref(false);
const peerSearchResults = ref<Api.Governance.LineageNode[]>([]);
const anchorColumns = ref<string[]>([]);
const peerColumns = ref<string[]>([]);
const saving = ref(false);

const isSearchablePeer = computed(() => ['TABLE', 'VIEW', 'APPLICATION_234'].includes(form.peerEntityType));

const peerOptions = computed<SelectOption[]>(() =>
  peerSearchResults.value.map(item => ({
    label: item.displayName && item.displayName !== item.name ? `${item.name}（${item.displayName}）` : item.name,
    value: String(item.entityId || item.fqn),
    fqn: item.fqn,
    node: item
  }))
);

const selectedPeerNode = computed(() => {
  if (!form.peerEntityId) return null;
  const target = String(form.peerEntityId);
  return peerSearchResults.value.find(n => String(n.entityId || n.fqn) === target) || null;
});

const fromColumnOptions = computed<SelectOption[]>(() => {
  const cols = form.direction === 'DOWNSTREAM' ? anchorColumns.value : peerColumns.value;
  return cols.map(c => ({ label: c, value: c }));
});

const toColumnOptions = computed<SelectOption[]>(() => {
  const cols = form.direction === 'DOWNSTREAM' ? peerColumns.value : anchorColumns.value;
  return cols.map(c => ({ label: c, value: c }));
});

function resetForm() {
  form.direction = props.defaultDirection || 'DOWNSTREAM';
  form.peerEntityType = 'TABLE';
  form.peerEntityId = null;
  form.peerFqn = '';
  form.peerDisplayName = '';
  form.transformType = 'DIRECT';
  form.pipelineName = '';
  form.edgeDesc = '';
  form.sqlQuery = '';
  columnMappings.value = [];
  peerColumns.value = [];
}

async function loadTableColumns(tableId?: CommonType.IdType | null): Promise<string[]> {
  if (!tableId) return [];
  try {
    const { data, error } = await fetchGetTableDetail(tableId);
    if (!error && data?.columns) {
      return data.columns.map(c => c.columnName);
    }
  } catch {
    // 忽略非表实体获取列失败
  }
  return [];
}

async function searchPeers(keyword = '') {
  if (!isSearchablePeer.value) {
    peerSearchResults.value = [];
    return;
  }
  searchingPeer.value = true;
  try {
    const { data, error } = await fetchSearchLineageEntities({
      entityType: form.peerEntityType,
      keyword: keyword.trim() || undefined
    });
    if (!error && data) {
      peerSearchResults.value = data.filter(item => item.fqn !== props.anchorNode?.fqn);
    }
  } finally {
    searchingPeer.value = false;
  }
}

watch(
  () => props.show,
  async opened => {
    if (!opened) return;
    resetForm();
    if (props.anchorNode?.columns && props.anchorNode.columns.length > 0) {
      anchorColumns.value = props.anchorNode.columns.map(c => c.columnName);
    } else if (
      props.anchorNode?.entityId &&
      ['TABLE', 'VIEW'].includes(String(props.anchorNode.entityType || 'TABLE'))
    ) {
      anchorColumns.value = await loadTableColumns(props.anchorNode.entityId);
    } else {
      anchorColumns.value = [];
    }
    await searchPeers('');
  }
);

watch(
  () => form.peerEntityType,
  async () => {
    form.peerEntityId = null;
    form.peerFqn = '';
    form.peerDisplayName = '';
    peerColumns.value = [];
    if (isSearchablePeer.value) {
      await searchPeers('');
    }
  }
);

watch(
  () => form.peerEntityId,
  async () => {
    const peer = selectedPeerNode.value;
    if (!peer) {
      peerColumns.value = [];
      return;
    }
    form.peerFqn = peer.fqn;
    form.peerDisplayName = peer.displayName || peer.name;
    if (['TABLE', 'VIEW'].includes(String(peer.entityType || '')) && peer.entityId) {
      peerColumns.value = await loadTableColumns(peer.entityId);
    } else {
      peerColumns.value = [];
    }
  }
);

function addColumnMappingRow() {
  columnMappings.value.push({
    fromColumn: null,
    toColumn: null,
    transformType: form.transformType || 'DIRECT',
    transformExpr: ''
  });
}

function removeColumnMappingRow(idx: number) {
  columnMappings.value.splice(idx, 1);
}

async function handleSubmit() {
  if (!props.anchorNode) return;

  let peerFqn = form.peerFqn.trim();
  let peerEntityId: CommonType.IdType | null = null;
  let peerDisplayName = form.peerDisplayName.trim();

  if (isSearchablePeer.value) {
    const peer = selectedPeerNode.value;
    if (!peer) {
      window.$message?.warning('请选择对端实体节点');
      return;
    }
    peerEntityId = peer.entityId || null;
    peerFqn = peer.fqn;
    peerDisplayName = peer.displayName || peer.name;
  } else {
    if (!peerFqn) {
      window.$message?.warning('请输入对端资产唯一标识（FQN 或接口路径）');
      return;
    }
    if (!peerDisplayName) {
      peerDisplayName = peerFqn;
    }
  }

  const anchorType = String(props.anchorNode.entityType || 'TABLE');
  const isAnchorFrom = form.direction === 'DOWNSTREAM';

  const validCols: Api.Governance.ColumnLineageItem[] = columnMappings.value
    .filter(r => r.fromColumn && r.toColumn)
    .map(r => ({
      fromColumns: [{ columnName: r.fromColumn! }],
      toColumn: { columnName: r.toColumn! },
      transformType: r.transformType || form.transformType || 'DIRECT',
      transformExpr: r.transformExpr.trim() || undefined
    }));

  const payload: Api.Governance.LineageEdgeSaveParams = {
    fromEntityType: isAnchorFrom ? anchorType : form.peerEntityType,
    fromEntityId: isAnchorFrom ? props.anchorNode.entityId : peerEntityId,
    fromFqn: isAnchorFrom ? props.anchorNode.fqn : peerFqn,
    fromDisplayName: isAnchorFrom ? props.anchorNode.displayName || props.anchorNode.name : peerDisplayName,
    toEntityType: isAnchorFrom ? form.peerEntityType : anchorType,
    toEntityId: isAnchorFrom ? peerEntityId : props.anchorNode.entityId,
    toFqn: isAnchorFrom ? peerFqn : props.anchorNode.fqn,
    toDisplayName: isAnchorFrom ? peerDisplayName : props.anchorNode.displayName || props.anchorNode.name,
    edgeCategory: 'DATA_FLOW',
    sourceType: 'MANUAL',
    transformType: form.transformType || 'DIRECT',
    pipelineName: form.pipelineName.trim() || undefined,
    edgeDesc: form.edgeDesc.trim() || undefined,
    sqlQuery: form.sqlQuery.trim() || undefined,
    columnsLineage: validCols.length > 0 ? validCols : undefined
  };

  saving.value = true;
  try {
    const { error } = await fetchSaveLineageEdge(payload);
    if (!error) {
      window.$message?.success('手工血缘关系已保存并完成 231 合规校验');
      visible.value = false;
      emit('saved');
    }
  } finally {
    saving.value = false;
  }
}
</script>

<template>
  <NDrawer v-model:show="visible" :width="600" placement="right">
    <NDrawerContent title="手工维护血缘关系" closable :native-scrollbar="false">
      <div v-if="anchorNode" class="flex flex-col gap-14px">
        <div class="rd-8px bg-slate-50 px-12px py-10px dark:bg-white/5">
          <div class="text-11px text-slate-400">当前基准节点</div>
          <div class="mt-2px flex items-center gap-8px">
            <span class="text-13px font-700 font-mono">{{ anchorNode.name }}</span>
            <NTag v-if="anchorNode.orgLayerLabel" size="tiny" :bordered="false" type="info">
              {{ anchorNode.orgLayerLabel }}
            </NTag>
          </div>
          <div class="mt-2px truncate text-11px text-slate-400 font-mono">{{ anchorNode.fqn }}</div>
        </div>

        <NForm label-placement="top" size="small">
          <NGrid :cols="2" :x-gap="12">
            <NFormItemGi label="血缘方向">
              <NRadioGroup v-model:value="form.direction">
                <NRadioButton value="UPSTREAM">添加上游来源 (源 → 当前)</NRadioButton>
                <NRadioButton value="DOWNSTREAM">添加下游去向 (当前 → 目标)</NRadioButton>
              </NRadioGroup>
            </NFormItemGi>
            <NFormItemGi label="对端实体类型">
              <NSelect v-model:value="form.peerEntityType" :options="entityTypeOptions" />
            </NFormItemGi>
          </NGrid>

          <NFormItem v-if="isSearchablePeer" label="选择对端资产节点（支持关键字模糊检索）" required>
            <NSelect
              v-model:value="form.peerEntityId"
              filterable
              remote
              clearable
              :loading="searchingPeer"
              :options="peerOptions"
              placeholder="输入表名、视图名或 234 应用名称检索..."
              @search="searchPeers"
            />
          </NFormItem>

          <NGrid v-else :cols="2" :x-gap="12">
            <NFormItemGi label="对端唯一标识 (FQN / 接口路径)" required>
              <NInput v-model:value="form.peerFqn" placeholder="如 service://population-query/v1 或 external://..." />
            </NFormItemGi>
            <NFormItemGi label="对端中文展示名称">
              <NInput v-model:value="form.peerDisplayName" placeholder="如 实有人口核查数据服务" />
            </NFormItemGi>
          </NGrid>

          <NGrid :cols="2" :x-gap="12">
            <NFormItemGi label="转换语义 (GA 240/241/242)">
              <NSelect
                v-model:value="form.transformType"
                :options="
                  transformOptions.length
                    ? transformOptions
                    : [
                        { label: '直通映射 (DIRECT)', value: 'DIRECT' },
                        { label: '清洗标准化 (NORMALIZE)', value: 'NORMALIZE' },
                        { label: '代码转换 (CODE_MAP)', value: 'CODE_MAP' },
                        { label: '关联回填 (BACKFILL)', value: 'BACKFILL' },
                        { label: '汇总聚合 (AGGREGATE)', value: 'AGGREGATE' },
                        { label: '要素抽取 (EXTRACT)', value: 'EXTRACT' },
                        { label: '复杂表达式 (EXPRESSION)', value: 'EXPRESSION' },
                        { label: '服务开放 (SERVICE_EXPOSE)', value: 'SERVICE_EXPOSE' }
                      ]
                "
              />
            </NFormItemGi>
            <NFormItemGi label="关联任务 / 作业名称">
              <NInput v-model:value="form.pipelineName" placeholder="如 ETL_实有人口汇聚同步任务" />
            </NFormItemGi>
          </NGrid>

          <NFormItem label="业务加工口径说明">
            <NInput
              v-model:value="form.edgeDesc"
              type="textarea"
              :rows="2"
              placeholder="描述清洗、脱敏、审批文号或业务加工口径..."
            />
          </NFormItem>

          <NFormItem label="关联转换 SQL（可选）">
            <NInput
              v-model:value="form.sqlQuery"
              type="textarea"
              :rows="3"
              class="font-mono"
              placeholder="INSERT INTO ... SELECT ... FROM ..."
            />
          </NFormItem>
        </NForm>

        <!-- 可选字段级血缘映射配置 -->
        <div class="rd-8px border border-slate-200/80 p-10px dark:border-white/10">
          <div class="mb-8px flex items-center justify-between">
            <div>
              <span class="text-12.5px font-600">字段级血缘映射（可选）</span>
              <span class="ml-6px text-11px text-slate-400">配置后将在图谱中绘制列到列连线</span>
            </div>
            <NButton size="tiny" type="primary" secondary @click="addColumnMappingRow">
              <template #icon>
                <icon-carbon-add class="text-12px" />
              </template>
              新增列映射
            </NButton>
          </div>

          <div v-if="columnMappings.length === 0" class="py-10px text-center text-11.5px text-slate-400">
            暂未配置字段映射，将仅建立表级血缘关系
          </div>

          <div v-else class="flex flex-col gap-6px">
            <div
              v-for="(row, idx) in columnMappings"
              :key="idx"
              class="grid grid-cols-[1fr_1fr_110px_28px] items-center gap-6px"
            >
              <NSelect
                v-if="fromColumnOptions.length > 0"
                v-model:value="row.fromColumn"
                size="tiny"
                filterable
                tag
                :options="fromColumnOptions"
                placeholder="上游源字段"
              />
              <NInput v-else v-model:value="row.fromColumn" size="tiny" placeholder="上游源字段名" />

              <NSelect
                v-if="toColumnOptions.length > 0"
                v-model:value="row.toColumn"
                size="tiny"
                filterable
                tag
                :options="toColumnOptions"
                placeholder="下游目标字段"
              />
              <NInput v-else v-model:value="row.toColumn" size="tiny" placeholder="下游目标字段名" />

              <NInput v-model:value="row.transformExpr" size="tiny" placeholder="表达式(可选)" />

              <NButton size="tiny" quaternary type="error" @click="removeColumnMappingRow(idx)">
                <template #icon>
                  <icon-carbon-trash-can class="text-13px" />
                </template>
              </NButton>
            </div>
          </div>
        </div>
      </div>

      <template #footer>
        <div class="w-full flex justify-end gap-8px">
          <NButton size="small" @click="visible = false">取消</NButton>
          <NButton size="small" type="primary" :loading="saving" @click="handleSubmit">保存血缘边</NButton>
        </div>
      </template>
    </NDrawerContent>
  </NDrawer>
</template>
