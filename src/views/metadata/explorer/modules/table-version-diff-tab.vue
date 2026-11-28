<script setup lang="tsx">
import { computed, ref, watch } from 'vue';
import { NTag } from 'naive-ui';
import type { DataTableColumns } from 'naive-ui';
import { fetchDiffTableVersions, fetchGetSchemaChanges, fetchGetTableVersions } from '@/service/api/metadata';
import DictTag from '@/components/custom/dict-tag.vue';
import { formatColumnType } from '../utils';

defineOptions({ name: 'TableVersionDiffTab' });

interface Props {
  tableId: CommonType.IdType;
}

const props = defineProps<Props>();

const loading = ref(false);
const diffLoading = ref(false);
const changeLoading = ref(false);

const versions = ref<Api.Metadata.MetaTableVersion[]>([]);
const fromVersionId = ref<CommonType.IdType | null>(null);
const toVersionId = ref<CommonType.IdType | null>(null);
const diffResult = ref<Api.Metadata.MetaVersionDiff | null>(null);
const hideUnchanged = ref(false);

const onlyBreakingChanges = ref(false);
const changes = ref<Api.Metadata.MetaSchemaChange[]>([]);
const changeTotal = ref(0);
const changePage = ref(1);

const versionSelectOptions = computed(() =>
  versions.value.map(v => ({
    label: `v${v.versionLabel}${v.isMajor === '1' ? ' (Major 破坏性)' : ''} · ${v.createTime || ''}`,
    value: String(v.versionId)
  }))
);

const displayedDiffItems = computed(() => {
  const list = diffResult.value?.items || [];
  return hideUnchanged.value ? list.filter(i => i.diffType !== 'UNCHANGED') : list;
});

async function loadVersions() {
  if (!props.tableId) return;
  loading.value = true;
  try {
    const { data, error } = await fetchGetTableVersions(props.tableId);
    if (!error && data) {
      versions.value = data;
      if (data.length >= 2) {
        toVersionId.value = String(data[0].versionId);
        fromVersionId.value = String(data[1].versionId);
        await runDiff();
      } else if (data.length === 1) {
        toVersionId.value = String(data[0].versionId);
        fromVersionId.value = String(data[0].versionId);
        await runDiff();
      } else {
        diffResult.value = null;
      }
    }
  } finally {
    loading.value = false;
  }
}

async function runDiff() {
  if (!props.tableId || !fromVersionId.value || !toVersionId.value) return;
  diffLoading.value = true;
  try {
    const { data, error } = await fetchDiffTableVersions(props.tableId, fromVersionId.value, toVersionId.value);
    if (!error && data) {
      diffResult.value = data;
    }
  } finally {
    diffLoading.value = false;
  }
}

async function loadChanges() {
  if (!props.tableId) return;
  changeLoading.value = true;
  try {
    const { data, error } = await fetchGetSchemaChanges({
      tableId: props.tableId,
      isBreaking: onlyBreakingChanges.value ? '1' : null,
      pageNum: changePage.value,
      pageSize: 10
    });
    if (!error && data) {
      changes.value = data.rows || [];
      changeTotal.value = data.total || 0;
    }
  } finally {
    changeLoading.value = false;
  }
}

function handlePickTimelineVersion(v: Api.Metadata.MetaTableVersion, idx: number) {
  toVersionId.value = String(v.versionId);
  if (idx + 1 < versions.value.length) {
    fromVersionId.value = String(versions.value[idx + 1].versionId);
  } else {
    fromVersionId.value = String(v.versionId);
  }
  runDiff();
}

function renderColSpec(snap?: Api.Metadata.ColumnSnapshotItem | null) {
  if (!snap) return <span class="text-slate-400">（不存在）</span>;
  return (
    <div class="flex flex-col gap-2px text-12px">
      <div class="flex flex-wrap items-center gap-4px font-mono">
        <span class="font-600">{formatColumnType(snap)}</span>
        {snap.isPk === '1' && (
          <NTag size="tiny" bordered={false} type="warning">
            PK
          </NTag>
        )}
        <span class="text-11px text-slate-400">{snap.isNullable === '0' ? 'NOT NULL' : 'NULL'}</span>
      </div>
      {snap.sourceComment && <div class="truncate text-11px text-slate-500">{snap.sourceComment}</div>}
    </div>
  );
}

const diffColumns = computed<DataTableColumns<Api.Metadata.DiffColumnItem>>(() => [
  {
    key: 'columnName',
    title: '字段名',
    width: 160,
    render: row => <span class="font-600 font-mono">{row.columnName}</span>
  },
  {
    key: 'diffType',
    title: '变更类型',
    width: 130,
    render: row => {
      const typeMap: Record<string, { label: string; color: 'success' | 'error' | 'warning' | 'default' }> = {
        ADDED: { label: '新增列', color: 'success' },
        DELETED: { label: '删除列', color: 'error' },
        MODIFIED: { label: '属性变更', color: 'warning' },
        UNCHANGED: { label: '无变化', color: 'default' }
      };
      const meta = typeMap[row.diffType] || typeMap.UNCHANGED;
      return (
        <div class="flex items-center gap-4px">
          <NTag size="small" bordered={false} type={meta.color}>
            {meta.label}
          </NTag>
          {row.breaking && (
            <NTag size="tiny" bordered={false} type="error">
              破坏性
            </NTag>
          )}
        </div>
      );
    }
  },
  {
    key: 'before',
    title: () => `基准版本 (v${diffResult.value?.fromVersionLabel || '-'})`,
    minWidth: 200,
    render: row => renderColSpec(row.before)
  },
  {
    key: 'after',
    title: () => `目标版本 (v${diffResult.value?.toVersionLabel || '-'})`,
    minWidth: 200,
    render: row => renderColSpec(row.after)
  },
  {
    key: 'changedFields',
    title: '差异项',
    width: 140,
    render: row =>
      row.changedFields?.length ? (
        <div class="flex flex-wrap gap-4px">
          {row.changedFields.map(f => (
            <NTag key={f} size="tiny" bordered={false} type="info">
              {f}
            </NTag>
          ))}
        </div>
      ) : (
        <span class="text-slate-400">-</span>
      )
  }
]);

const changeColumns = computed<DataTableColumns<Api.Metadata.MetaSchemaChange>>(() => [
  {
    key: 'versionLabel',
    title: '版本',
    width: 78,
    render: row => <NTag size="small" bordered={false} type="primary">v{row.versionLabel || '-'}</NTag>
  },
  {
    key: 'changeType',
    title: '变更类型',
    width: 118,
    render: row => <DictTag size="small" value={row.changeType} dictCode="meta_change_type" />
  },
  {
    key: 'isBreaking',
    title: '影响级别',
    width: 96,
    align: 'center',
    render: row =>
      row.isBreaking === '1' ? (
        <NTag size="small" bordered={false} type="error">
          破坏性
        </NTag>
      ) : (
        <NTag size="small" bordered={false} type="success">
          兼容
        </NTag>
      )
  },
  {
    key: 'entityName',
    title: '对象名称',
    width: 150,
    render: row => (
      <span class="font-mono">
        [{row.entityType}] {row.entityName}
      </span>
    )
  },
  {
    key: 'detail',
    title: '前后变更内容',
    minWidth: 240,
    render: row => (
      <div class="break-all text-11px text-slate-500 font-mono">
        {row.changeBefore ? `前: ${JSON.stringify(row.changeBefore)}` : ''}
        {row.changeBefore && row.changeAfter ? '  →  ' : ''}
        {row.changeAfter ? `后: ${JSON.stringify(row.changeAfter)}` : ''}
      </div>
    )
  },
  { key: 'changeTime', title: '变更时间', width: 162 }
]);

watch(
  () => props.tableId,
  () => {
    changePage.value = 1;
    loadVersions();
    loadChanges();
  },
  { immediate: true }
);

watch(onlyBreakingChanges, () => {
  changePage.value = 1;
  loadChanges();
});
</script>

<template>
  <div class="flex-col-stretch gap-12px">
    <div class="flex gap-12px lt-lg:flex-col">
      <!-- 左侧 Major.Minor 版本时间轴 -->
      <NCard
        size="small"
        :bordered="false"
        title="Major.Minor 版本时间轴"
        class="w-260px shrink-0 card-wrapper lt-lg:w-full"
      >
        <NSpin :show="loading">
          <NEmpty v-if="!loading && versions.length === 0" description="暂无版本快照" class="py-24px" />
          <NTimeline v-else>
            <NTimelineItem
              v-for="(v, idx) in versions"
              :key="String(v.versionId)"
              :type="v.isMajor === '1' ? 'error' : idx === 0 ? 'success' : 'info'"
            >
              <div
                class="cursor-pointer rd-6px p-6px transition-colors hover:bg-primary/5"
                :class="{ 'bg-primary/8': String(v.versionId) === String(toVersionId) }"
                @click="handlePickTimelineVersion(v, idx)"
              >
                <div class="flex items-center justify-between gap-4px">
                  <span class="text-13px font-700">v{{ v.versionLabel }}</span>
                  <NTag size="tiny" :bordered="false" :type="v.isMajor === '1' ? 'error' : 'info'">
                    {{ v.isMajor === '1' ? 'Major 破坏' : 'Minor 兼容' }}
                  </NTag>
                </div>
                <div class="mt-2px text-11px text-slate-400">共 {{ v.columnCount }} 列 · {{ v.createTime }}</div>
                <div v-if="v.changeSummary" class="mt-4px flex flex-wrap gap-4px text-11px">
                  <span v-if="v.changeSummary.initial" class="text-slate-500">初始基线快照</span>
                  <span v-if="v.changeSummary.addedColumns" class="text-emerald-600 dark:text-emerald-400">
                    +{{ v.changeSummary.addedColumns }} 列
                  </span>
                  <span v-if="v.changeSummary.deletedColumns" class="text-rose-500">
                    -{{ v.changeSummary.deletedColumns }} 列
                  </span>
                  <span v-if="v.changeSummary.modifiedColumns" class="text-amber-600 dark:text-amber-400">
                    ~{{ v.changeSummary.modifiedColumns }} 列
                  </span>
                  <span v-if="v.changeSummary.reactivated" class="text-purple-500">重建复活</span>
                </div>
              </div>
            </NTimelineItem>
          </NTimeline>
        </NSpin>
      </NCard>

      <!-- 右侧双版本并排结构 Diff -->
      <NCard
        size="small"
        :bordered="false"
        class="min-w-0 flex-1 card-wrapper"
        content-class="flex-col-stretch gap-10px"
      >
        <template #header>
          <div class="flex flex-wrap items-center justify-between gap-8px">
            <span class="text-14px font-600">双版本并排结构 Diff</span>
            <div class="flex flex-wrap items-center gap-8px">
              <NSelect
                v-model:value="fromVersionId"
                size="small"
                :options="versionSelectOptions"
                placeholder="基准版本"
                class="w-200px"
              />
              <span class="text-12px text-slate-400">对比</span>
              <NSelect
                v-model:value="toVersionId"
                size="small"
                :options="versionSelectOptions"
                placeholder="目标版本"
                class="w-200px"
              />
              <NButton size="small" type="primary" :loading="diffLoading" @click="runDiff">对比</NButton>
            </div>
          </div>
        </template>

        <div v-if="diffResult" class="flex flex-wrap items-center justify-between gap-8px">
          <div class="flex flex-wrap items-center gap-6px">
            <NTag size="small" :bordered="false" type="success">新增 {{ diffResult.addedCount }}</NTag>
            <NTag size="small" :bordered="false" type="error">删除 {{ diffResult.deletedCount }}</NTag>
            <NTag size="small" :bordered="false" type="warning">修改 {{ diffResult.modifiedCount }}</NTag>
            <NTag size="small" :bordered="false">未变 {{ diffResult.unchangedCount }}</NTag>
            <NTag v-if="diffResult.breakingCount > 0" size="small" type="error">
              破坏性变更 {{ diffResult.breakingCount }}
            </NTag>
          </div>
          <NCheckbox v-model:checked="hideUnchanged">仅显示差异字段</NCheckbox>
        </div>

        <NDataTable
          size="small"
          :loading="diffLoading"
          :columns="diffColumns"
          :data="displayedDiffItems"
          :row-key="r => r.columnName"
          :scroll-x="820"
          :max-height="360"
        />
      </NCard>
    </div>

    <!-- 表级结构变更审计流水 -->
    <NCard size="small" :bordered="false" class="card-wrapper">
      <template #header>
        <div class="flex items-center justify-between">
          <span class="text-14px font-600">结构变更审计明细</span>
          <NCheckbox v-model:checked="onlyBreakingChanges">仅看破坏性变更</NCheckbox>
        </div>
      </template>

      <NDataTable
        size="small"
        :loading="changeLoading"
        :columns="changeColumns"
        :data="changes"
        :row-key="r => r.changeId"
        :scroll-x="840"
      />
      <div class="mt-10px flex justify-end">
        <NPagination
          v-model:page="changePage"
          :page-size="10"
          :item-count="changeTotal"
          size="small"
          @update:page="loadChanges"
        />
      </div>
    </NCard>
  </div>
</template>
