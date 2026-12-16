<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue';
import { NButton, NCheckbox, NInput, NModal, NRadioButton, NRadioGroup, NSelect, NSpin, NTag } from 'naive-ui';
import { fetchCatalogTables, fetchGetDatasourceList } from '@/service/api/metadata';
import { fetchBatchImportIntJobs, fetchPreviewIntJobAutoGroup } from '@/service/api/integration';

const props = defineProps<{
  show: boolean;
  tree: Api.Integration.JobGroupNode[];
  tags: Api.Integration.JobTag[];
  owners: Api.Integration.JobOwnerOption[];
}>();

const emit = defineEmits<{
  (e: 'update:show', val: boolean): void;
  (e: 'done', result: Api.Integration.JobBatchImportResult): void;
}>();

const loadingDs = ref(false);
const loadingTables = ref(false);
const submitting = ref(false);
const datasources = ref<Api.Metadata.Datasource[]>([]);
const sourceTables = ref<Api.Metadata.MetaTableListItem[]>([]);
const selectedTableKeys = ref<string[]>([]);
const tableKeyword = ref('');
const autoPreview = ref<Api.Integration.JobAutoGroupPreview | null>(null);

const form = reactive({
  sourceDsId: null as string | null,
  targetDsId: null as string | null,
  targetGroupId: null as string | null,
  splitBySchemaWhenLarge: true,
  targetTablePrefix: 'ods_',
  executionMode: 'PERIODIC' as 'PERIODIC' | 'ONCE',
  syncType: 'FULL',
  ownerUserId: null as string | null,
  tagIds: [] as string[]
});

const dsOptions = computed(() =>
  datasources.value.map(d => ({
    label: `${d.dsName}（${(d.dsType || '').toUpperCase()}）`,
    value: String(d.dsId)
  }))
);

const customGroupOptions = computed(() => {
  const opts: Array<{ label: string; value: string }> = [];
  const walk = (nodes: Api.Integration.JobGroupNode[], prefix: string) => {
    for (const n of nodes) {
      const lbl = prefix ? `${prefix} / ${n.groupName}` : n.groupName;
      if (n.groupType === 'CUSTOM_PACK') {
        opts.push({ label: lbl, value: String(n.groupId) });
      }
      if (n.children?.length) walk(n.children, lbl);
    }
  };
  walk(props.tree, '');
  return opts;
});

const tagOptions = computed(() =>
  props.tags.map(t => ({
    label: t.tagName,
    value: String(t.tagId)
  }))
);

const ownerOptions = computed(() =>
  props.owners.map(o => ({
    label: o.deptName ? `${o.nickName}（${o.deptName}）` : o.nickName,
    value: String(o.userId)
  }))
);

const filteredTables = computed(() => {
  const kw = tableKeyword.value.trim().toLowerCase();
  if (!kw) return sourceTables.value;
  return sourceTables.value.filter(
    t =>
      (t.tableName || '').toLowerCase().includes(kw) ||
      (t.displayComment || t.sourceComment || '').toLowerCase().includes(kw) ||
      (t.schemaName || '').toLowerCase().includes(kw)
  );
});

const allVisibleChecked = computed(
  () =>
    filteredTables.value.length > 0 && filteredTables.value.every(t => selectedTableKeys.value.includes(tableRowKey(t)))
);

function tableRowKey(t: Api.Metadata.MetaTableListItem): string {
  return String(t.tableId || `${t.schemaName || ''}.${t.tableName}`);
}

watch(
  () => props.show,
  async visible => {
    if (!visible) return;
    selectedTableKeys.value = [];
    sourceTables.value = [];
    autoPreview.value = null;
    tableKeyword.value = '';
    form.sourceDsId = null;
    form.targetGroupId = null;
    form.executionMode = 'PERIODIC';
    form.tagIds = [];
    if (!datasources.value.length) {
      loadingDs.value = true;
      try {
        const { data, error } = await fetchGetDatasourceList({ pageNum: 1, pageSize: 200 });
        if (!error && data) {
          datasources.value = data.rows || [];
          const dorisTarget = datasources.value.find(
            d => (d.dsType || '').toLowerCase() === 'doris' && (d.dsName || '').includes('汇聚')
          );
          if (dorisTarget && !form.targetDsId) {
            form.targetDsId = String(dorisTarget.dsId);
          }
        }
      } finally {
        loadingDs.value = false;
      }
    }
  }
);

watch(
  () => form.sourceDsId,
  async dsId => {
    selectedTableKeys.value = [];
    sourceTables.value = [];
    autoPreview.value = null;
    if (!dsId) return;
    loadingTables.value = true;
    try {
      const [tblRes, previewRes] = await Promise.all([
        fetchCatalogTables({ dsId, pageNum: 1, pageSize: 200 }),
        fetchPreviewIntJobAutoGroup(dsId, 0)
      ]);
      if (!tblRes.error && tblRes.data) {
        sourceTables.value = tblRes.data.rows || [];
      }
      if (!previewRes.error && previewRes.data) {
        autoPreview.value = previewRes.data;
        if (previewRes.data.defaultOwnerUserId && !form.ownerUserId) {
          form.ownerUserId = String(previewRes.data.defaultOwnerUserId);
        }
      }
    } finally {
      loadingTables.value = false;
    }
  }
);

function toggleTable(t: Api.Metadata.MetaTableListItem) {
  const key = tableRowKey(t);
  if (selectedTableKeys.value.includes(key)) {
    selectedTableKeys.value = selectedTableKeys.value.filter(k => k !== key);
  } else {
    selectedTableKeys.value = [...selectedTableKeys.value, key];
  }
}

function toggleAllVisible(checked: boolean) {
  const visibleKeys = filteredTables.value.map(tableRowKey);
  if (checked) {
    selectedTableKeys.value = Array.from(new Set([...selectedTableKeys.value, ...visibleKeys]));
  } else {
    const visibleSet = new Set(visibleKeys);
    selectedTableKeys.value = selectedTableKeys.value.filter(k => !visibleSet.has(k));
  }
}

async function handleSubmit() {
  if (!form.sourceDsId) {
    window.$message?.warning('请选择源数据源');
    return;
  }
  if (!form.targetDsId) {
    window.$message?.warning('请选择目标数据源');
    return;
  }
  if (!selectedTableKeys.value.length) {
    window.$message?.warning('请至少勾选一张源表');
    return;
  }
  if (form.tagIds.length > 5) {
    window.$message?.warning('单任务最多绑定 5 个运营标签');
    return;
  }

  const keySet = new Set(selectedTableKeys.value);
  const pickedTables: Api.Integration.JobBatchImportTableItem[] = sourceTables.value
    .filter(t => keySet.has(tableRowKey(t)))
    .map(t => ({
      sourceTableId: t.tableId,
      schemaName: t.schemaName || undefined,
      sourceTableName: t.schemaName ? `${t.schemaName}.${t.tableName}` : t.tableName,
      tableComment: t.displayComment || t.sourceComment || undefined
    }));

  const owner = props.owners.find(o => String(o.userId) === String(form.ownerUserId));
  submitting.value = true;
  try {
    const { data, error } = await fetchBatchImportIntJobs({
      sourceDsId: form.sourceDsId,
      targetDsId: form.targetDsId,
      tables: pickedTables,
      targetGroupId: form.targetGroupId || undefined,
      splitBySchemaWhenLarge: form.splitBySchemaWhenLarge,
      targetTablePrefix: form.targetTablePrefix.trim() || 'ods_',
      executionMode: form.executionMode,
      syncType: form.syncType,
      ownerUserId: form.ownerUserId || undefined,
      ownerName: owner?.nickName || undefined,
      tagIds: form.tagIds.length ? form.tagIds : undefined
    });
    if (!error && data) {
      window.$message?.success(`整库批量接入完成：已创建 ${data.createdCount} 条任务并自动归位`);
      emit('update:show', false);
      emit('done', data);
    }
  } finally {
    submitting.value = false;
  }
}
</script>

<template>
  <NModal
    :show="show"
    preset="card"
    title="整库单源批量接入（自动 3 层目录归位）"
    style="width: 720px; max-width: 94vw"
    @update:show="emit('update:show', $event)"
  >
    <div class="flex flex-col gap-14px">
      <!-- 1. 源与目标数据源 -->
      <div class="grid grid-cols-1 gap-12px sm:grid-cols-2">
        <div class="flex flex-col gap-4px">
          <span class="text-12px text-[#526074] font-500 dark:text-[#98A2B3]">
            源数据源
            <span class="text-[#C81E2B]">*</span>
          </span>
          <NSelect
            v-model:value="form.sourceDsId"
            :options="dsOptions"
            :loading="loadingDs"
            filterable
            placeholder="选择待接入的源业务库"
          />
        </div>
        <div class="flex flex-col gap-4px">
          <span class="text-12px text-[#526074] font-500 dark:text-[#98A2B3]">
            目标汇聚库
            <span class="text-[#C81E2B]">*</span>
          </span>
          <NSelect
            v-model:value="form.targetDsId"
            :options="dsOptions"
            :loading="loadingDs"
            filterable
            placeholder="选择贴源汇聚目标库"
          />
        </div>
      </div>

      <!-- 2. 实时自动目录归位预览卡 -->
      <div
        v-if="autoPreview"
        class="flex flex-wrap items-center justify-between gap-8px rd-10px border border-primary/25 bg-primary/[0.05] px-14px py-9px text-12px dark:border-primary/35 dark:bg-primary/14"
      >
        <div class="flex flex-col gap-2px">
          <span class="text-[#526074] dark:text-[#98A2B3]">
            {{ form.targetGroupId ? '已显式指定自定义专题包（锁定归属）' : '自动元数据归位路径（0 人工整理）' }}
          </span>
          <span class="text-13px text-[#0F172A] font-600 dark:text-slate-100">
            {{ autoPreview.fullBreadcrumb }}
          </span>
        </div>
        <div class="flex items-center gap-6px tabular-nums">
          <NTag size="small" :bordered="false" type="info">
            该源已有 {{ autoPreview.existingJobCount }} 条 · 本次拟建 {{ selectedTableKeys.length }} 条
          </NTag>
        </div>
      </div>

      <!-- 3. 源表多选清单 -->
      <div class="flex flex-col gap-6px">
        <div class="flex flex-wrap items-center justify-between gap-8px">
          <div class="flex items-center gap-8px">
            <span class="text-12px text-[#526074] font-500 dark:text-[#98A2B3]">
              勾选需要拆表建任务的源表（已选 {{ selectedTableKeys.length }} / {{ sourceTables.length }}）
            </span>
            <NCheckbox v-if="filteredTables.length > 0" :checked="allVisibleChecked" @update:checked="toggleAllVisible">
              全选当前
            </NCheckbox>
          </div>
          <NInput
            v-model:value="tableKeyword"
            size="tiny"
            clearable
            placeholder="过滤表名或中文注释…"
            class="!w-210px"
          />
        </div>

        <div
          class="h-185px overflow-y-auto rd-9px border border-[#0F172A]/10 bg-[#FAFBFD] p-8px dark:border-white/10 dark:bg-white/[0.02]"
        >
          <div v-if="loadingTables" class="flex h-full items-center justify-center">
            <NSpin size="small" />
          </div>
          <div
            v-else-if="!form.sourceDsId"
            class="flex h-full items-center justify-center text-12.5px text-[#64748B] dark:text-[#98A2B3]"
          >
            请先在上方选择源数据源，系统将自动读取元数据表清单
          </div>
          <div
            v-else-if="!filteredTables.length"
            class="flex h-full items-center justify-center text-12.5px text-[#64748B] dark:text-[#98A2B3]"
          >
            未检索到可接入源表，请先在元数据中心同步该源表结构
          </div>
          <div v-else class="grid grid-cols-1 gap-4px sm:grid-cols-2">
            <label
              v-for="t in filteredTables"
              :key="tableRowKey(t)"
              class="flex cursor-pointer items-center gap-8px rd-7px px-8px py-6px transition-colors hover:bg-[#0F172A]/[0.04] dark:hover:bg-white/[0.06]"
              :class="selectedTableKeys.includes(tableRowKey(t)) ? 'bg-primary/[0.08] dark:bg-primary/18' : ''"
            >
              <NCheckbox :checked="selectedTableKeys.includes(tableRowKey(t))" @update:checked="toggleTable(t)" />
              <div class="min-w-0 flex-1">
                <div class="truncate font-mono text-12px text-[#0F172A] font-500 dark:text-slate-100">
                  {{ t.schemaName ? `${t.schemaName}.${t.tableName}` : t.tableName }}
                </div>
                <div
                  v-if="t.displayComment || t.sourceComment"
                  class="truncate text-11px text-[#64748B] dark:text-[#98A2B3]"
                >
                  {{ t.displayComment || t.sourceComment }}
                </div>
              </div>
            </label>
          </div>
        </div>
      </div>

      <!-- 4. 执行意图与批量策略配置 -->
      <div
        class="flex flex-wrap items-center justify-between gap-10px rd-9px border border-[#0F172A]/8 bg-[#F8FAFC] px-12px py-9px dark:border-white/10 dark:bg-white/[0.03]"
      >
        <div class="flex flex-col gap-2px">
          <span class="text-12px text-[#0F172A] font-600 dark:text-slate-100">执行意图（运行形态归位）</span>
          <span class="text-11.5px text-[#64748B] dark:text-[#98A2B3]">
            {{
              form.executionMode === 'ONCE'
                ? '一次性临时接入：禁止挂载定时 Cron，归入「一次性」运行形态视图'
                : '周期同步任务：按同步策略自动归入「全量周期」或「增量水位」形态视图'
            }}
          </span>
        </div>
        <NRadioGroup v-model:value="form.executionMode" size="small">
          <NRadioButton value="PERIODIC">周期同步（默认）</NRadioButton>
          <NRadioButton value="ONCE">一次性临时接入</NRadioButton>
        </NRadioGroup>
      </div>

      <div class="grid grid-cols-1 gap-10px sm:grid-cols-3">
        <div class="flex flex-col gap-4px">
          <span class="text-12px text-[#526074] dark:text-[#98A2B3]">目标表前缀</span>
          <NInput v-model:value="form.targetTablePrefix" size="small" placeholder="ods_" />
        </div>
        <div class="flex flex-col gap-4px">
          <span class="text-12px text-[#526074] dark:text-[#98A2B3]">同步策略</span>
          <NSelect
            v-model:value="form.syncType"
            size="small"
            :options="[
              { label: '全量同步', value: 'FULL' },
              { label: '增量水位', value: 'INCREMENT' }
            ]"
          />
        </div>
        <div class="flex flex-col gap-4px">
          <span class="text-12px text-[#526074] dark:text-[#98A2B3]">任务责任人</span>
          <NSelect
            v-model:value="form.ownerUserId"
            size="small"
            clearable
            filterable
            :options="ownerOptions"
            placeholder="默认继承当前操作人"
          />
        </div>
      </div>

      <div class="grid grid-cols-1 gap-10px sm:grid-cols-2">
        <div class="flex flex-col gap-4px">
          <span class="text-12px text-[#526074] dark:text-[#98A2B3]">显式指定专题包（可选，留空自动归位）</span>
          <NSelect
            v-model:value="form.targetGroupId"
            size="small"
            clearable
            filterable
            :options="customGroupOptions"
            placeholder="留空按源库自动落 L1/L2/L3"
          />
        </div>
        <div class="flex flex-col gap-4px">
          <span class="text-12px text-[#526074] dark:text-[#98A2B3]">运营标签（最多 5 个）</span>
          <NSelect
            v-model:value="form.tagIds"
            size="small"
            multiple
            :max-tag-count="3"
            :options="tagOptions"
            placeholder="可选，批量打标"
          />
        </div>
      </div>

      <div
        v-if="!form.targetGroupId && autoPreview && autoPreview.existingJobCount + selectedTableKeys.length > 200"
        class="flex items-center gap-8px rd-8px bg-[#B45309]/8 px-12px py-8px text-12px text-[#B45309] dark:bg-amber-500/15 dark:text-amber-300"
      >
        <NCheckbox v-model:checked="form.splitBySchemaWhenLarge">
          该源库任务总量预计超过 200 张表，自动按 Schema / 表前缀拆分为 L3 子接入包（推荐）
        </NCheckbox>
      </div>
    </div>

    <template #footer>
      <div class="flex items-center justify-between gap-8px">
        <span class="text-12px text-[#64748B] dark:text-[#98A2B3]">
          创建后均为草稿态，使用全局序列发号无撞码风险，支持整批一键纠偏目录。
        </span>
        <div class="flex items-center gap-8px">
          <NButton size="small" @click="emit('update:show', false)">取消</NButton>
          <NButton
            size="small"
            type="primary"
            :disabled="!selectedTableKeys.length"
            :loading="submitting"
            @click="handleSubmit"
          >
            批量创建 {{ selectedTableKeys.length || '' }} 条任务
          </NButton>
        </div>
      </div>
    </template>
  </NModal>
</template>
