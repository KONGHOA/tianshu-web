<script setup lang="tsx">
import { computed, ref, watch } from 'vue';
import { NPopover, NTag } from 'naive-ui';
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
const selectedVersionLabel = ref<string | null>(null);
const changes = ref<Api.Metadata.MetaSchemaChange[]>([]);
const changeTotal = ref(0);
const changePage = ref(1);

const selectedVersion = computed(
  () => versions.value.find(v => v.versionLabel === selectedVersionLabel.value) || null
);

const changeEmptyDescription = computed(() => {
  if (!selectedVersionLabel.value) {
    return onlyBreakingChanges.value ? '暂无破坏性变更明细' : '暂无结构变更明细';
  }
  if (selectedVersion.value?.changeSummary?.initial && !onlyBreakingChanges.value) {
    return `v${selectedVersionLabel.value} 为首次同步初始基线，无增量变更明细`;
  }
  return onlyBreakingChanges.value
    ? `v${selectedVersionLabel.value} 暂无破坏性变更明细`
    : `v${selectedVersionLabel.value} 暂无结构变更明细`;
});

function getVersionBadgeMeta(v: Api.Metadata.MetaTableVersion) {
  if (v.isMajor === '1') {
    return {
      label: '破坏性变更',
      type: 'error' as const,
      tip: '包含删列、改类型或缩短长度等变更，可能影响下游任务'
    };
  }
  if (v.changeSummary?.initial) {
    return {
      label: '初始基线',
      type: 'default' as const,
      tip: '首次同步采集的表结构基准快照'
    };
  }
  return {
    label: '兼容变更',
    type: 'info' as const,
    tip: '向后兼容变更（如新增列、改注释、扩宽长度等），一般不影响下游'
  };
}

const versionSelectOptions = computed(() =>
  versions.value.map(v => {
    const suffix = v.isMajor === '1' ? ' (破坏性变更)' : v.changeSummary?.initial ? ' (初始基线)' : '';
    return {
      label: `v${v.versionLabel}${suffix} · ${v.createTime || ''}`,
      value: String(v.versionId)
    };
  })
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
      versionLabel: selectedVersionLabel.value,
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
  selectedVersionLabel.value = v.versionLabel;
  changePage.value = 1;
  runDiff();
  loadChanges();
}

function clearVersionFilter() {
  if (!selectedVersionLabel.value) return;
  selectedVersionLabel.value = null;
  changePage.value = 1;
  loadChanges();
}

function getChangedFieldMeta(field: string, diffType: Api.Metadata.DiffColumnItem['diffType']) {
  if (field === 'column') {
    return diffType === 'DELETED'
      ? { label: '删除字段', type: 'error' as const }
      : { label: '新增字段', type: 'success' as const };
  }
  const map: Record<string, { label: string; type: 'error' | 'warning' | 'info' | 'default' }> = {
    dataType: { label: '字段类型', type: 'error' },
    length: { label: '长度精度', type: 'warning' },
    isNullable: { label: '非空约束', type: 'info' },
    isPk: { label: '主键约束', type: 'warning' },
    defaultValue: { label: '默认值', type: 'default' },
    sourceComment: { label: '字段注释', type: 'default' }
  };
  return map[field] || { label: field, type: 'info' as const };
}

function formatLengthSpec(payload: Record<string, any>) {
  const len = payload.dataLength;
  const prec = payload.dataPrecision;
  const scale = payload.dataScale;
  if (prec !== null && prec !== undefined && prec !== '') {
    return scale !== null && scale !== undefined && scale !== '' ? `精度 (${prec}, ${scale})` : `精度 (${prec})`;
  }
  if (len !== null && len !== undefined && len !== '') {
    return `长度 ${len}`;
  }
  return '无长度限制';
}

function formatChangePayload(
  changeType: string,
  entityType: string,
  side: 'before' | 'after',
  payload?: Record<string, any> | null
) {
  if (!payload || Object.keys(payload).length === 0) return '';

  switch (changeType) {
    case 'NULLABLE_CHANGED':
      return String(payload.isNullable) === '0' ? '非空 (NOT NULL)' : '允许为空 (NULL)';
    case 'PK_CHANGED':
      return String(payload.isPk) === '1' ? '主键 (PK)' : '非主键';
    case 'COMMENT_CHANGED': {
      const cmt = String(payload.sourceComment ?? '').trim();
      return cmt || '（无注释）';
    }
    case 'DEFAULT_CHANGED': {
      const defVal = String(payload.defaultValue ?? '').trim();
      return defVal || '（无默认值）';
    }
    case 'TYPE_CHANGED': {
      const raw = String(payload.rawDataType || '').trim();
      const norm = String(payload.dataType || '').trim();
      if (raw && norm && raw.toUpperCase() !== norm.toUpperCase()) {
        return `${raw} (${norm})`;
      }
      return raw || norm || '-';
    }
    case 'LENGTH_CHANGED':
      return formatLengthSpec(payload);
    case 'ADDED':
      if (entityType === 'TABLE') {
        const cnt = payload.columnCount ?? 0;
        return `新增表（共 ${cnt} 列）`;
      }
      return `类型 ${payload.rawDataType || payload.dataType || '-'}`;
    case 'DELETED':
      if (side === 'after') {
        return entityType === 'TABLE' ? '表已下线' : '字段已删除';
      }
      if (entityType === 'TABLE') {
        return '在线';
      }
      return `原类型 ${payload.rawDataType || payload.dataType || '-'}`;
    case 'REACTIVATED':
      if (side === 'before') return '已下线';
      return payload.rawDataType ? `重新上线（${payload.rawDataType}）` : '重新上线';
    default:
      return Object.entries(payload)
        .map(([k, v]) => `${k}: ${v ?? '-'}`)
        .join('，');
  }
}

function renderColSpec(snap?: Api.Metadata.ColumnSnapshotItem | null, changedFields: string[] = []) {
  if (!snap) return <span class="explorer-muted">（不存在）</span>;
  const showDefault = Boolean((snap.defaultValue || '').trim()) || changedFields.includes('defaultValue');
  const showComment = Boolean((snap.sourceComment || '').trim()) || changedFields.includes('sourceComment');
  const commentText = (snap.sourceComment || '').trim();

  const commentNode = commentText ? (
    commentText.length > 16 ? (
      <NPopover trigger="hover" placement="top-start" delay={180}>
        {{
          trigger: () => <div class="truncate text-11px text-slate-500 dark:text-slate-400">{commentText}</div>,
          default: () => (
            <div class="max-w-360px whitespace-pre-wrap break-all text-12px text-slate-700 leading-relaxed dark:text-slate-200">
              {commentText}
            </div>
          )
        }}
      </NPopover>
    ) : (
      <div class="truncate text-11px text-slate-500 dark:text-slate-400">{commentText}</div>
    )
  ) : (
    <div class="explorer-muted text-11.5px italic">（无注释）</div>
  );

  return (
    <div class="min-w-0 flex flex-col gap-2px text-12px">
      <div class="flex flex-wrap items-center gap-4px font-mono">
        <span class="font-600">{formatColumnType(snap)}</span>
        {snap.isPk === '1' && (
          <span class="inline-flex shrink-0" title="主键约束 (PRIMARY KEY)">
            <NTag size="tiny" bordered={false} type="warning">
              PK
            </NTag>
          </span>
        )}
        {snap.isNullable === '0' ? (
          <span class="inline-flex shrink-0" title="非空约束 (NOT NULL)">
            <NTag size="tiny" bordered={false} type="info">
              NN
            </NTag>
          </span>
        ) : (
          <span class="explorer-muted text-11.5px">可空</span>
        )}
      </div>
      {showDefault && (
        <div class="truncate text-11px text-slate-500 dark:text-slate-400">
          默认值：<span class="font-mono">{snap.defaultValue?.trim() || '无'}</span>
        </div>
      )}
      {showComment && commentNode}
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
    render: row => renderColSpec(row.before, row.changedFields || [])
  },
  {
    key: 'after',
    title: () => `目标版本 (v${diffResult.value?.toVersionLabel || '-'})`,
    minWidth: 200,
    render: row => renderColSpec(row.after, row.changedFields || [])
  },
  {
    key: 'changedFields',
    title: '差异项',
    width: 184,
    render: row =>
      row.changedFields?.length ? (
        <div class="flex flex-wrap gap-4px">
          {row.changedFields.map(f => {
            const meta = getChangedFieldMeta(f, row.diffType);
            return (
              <NTag key={f} size="tiny" bordered={false} type={meta.type}>
                {meta.label}
              </NTag>
            );
          })}
        </div>
      ) : (
        <span class="explorer-muted">-</span>
      )
  }
]);

const changeColumns = computed<DataTableColumns<Api.Metadata.MetaSchemaChange>>(() => [
  {
    key: 'changeTime',
    title: '变更时间',
    width: 168,
    render: row => <span class="text-12px text-slate-500 tabular-nums dark:text-slate-400">{row.changeTime || '-'}</span>
  },
  {
    key: 'versionLabel',
    title: '版本',
    width: 82,
    align: 'center',
    render: row => <NTag size="small" bordered={false} type="primary">v{row.versionLabel || '-'}</NTag>
  },
  {
    key: 'changeType',
    title: '变更类型',
    width: 120,
    align: 'center',
    render: row => <DictTag size="small" value={row.changeType} dictCode="meta_change_type" />
  },
  {
    key: 'isBreaking',
    title: '影响级别',
    width: 112,
    align: 'center',
    render: row =>
      row.isBreaking === '1' ? (
        <NTag size="small" bordered={false} type="error">
          破坏性变更
        </NTag>
      ) : (
        <NTag size="small" bordered={false} type="success">
          兼容变更
        </NTag>
      )
  },
  {
    key: 'entityName',
    title: '对象名称',
    minWidth: 180,
    render: row => (
      <div class="min-w-0 flex items-center gap-6px">
        <NTag size="tiny" bordered={false} type={row.entityType === 'TABLE' ? 'info' : 'default'} class="shrink-0">
          {row.entityType === 'TABLE' ? '数据表' : '字段'}
        </NTag>
        <span class="truncate text-12.5px font-500 font-mono">{row.entityName}</span>
      </div>
    )
  },
  {
    key: 'changeBefore',
    title: '变更前',
    minWidth: 210,
    render: row => {
      const beforeText = formatChangePayload(row.changeType, row.entityType, 'before', row.changeBefore);
      if (!beforeText) {
        return <span class="explorer-muted">-</span>;
      }
      return <span class="break-all text-12px text-slate-500 leading-relaxed dark:text-slate-400">{beforeText}</span>;
    }
  },
  {
    key: 'changeAfter',
    title: '变更后',
    minWidth: 210,
    render: row => {
      const afterText = formatChangePayload(row.changeType, row.entityType, 'after', row.changeAfter);
      if (!afterText) {
        return <span class="explorer-muted">-</span>;
      }
      return (
        <span
          class={[
            'break-all text-12px leading-relaxed',
            row.isBreaking === '1'
              ? 'text-rose-600 font-500 dark:text-rose-400'
              : 'text-slate-800 font-500 dark:text-slate-100'
          ]}
        >
          {afterText}
        </span>
      );
    }
  }
]);

watch(
  () => props.tableId,
  () => {
    selectedVersionLabel.value = null;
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
      <!-- 左侧版本变更时间轴（NScrollbar + 键盘可达按钮项） -->
      <section class="explorer-panel w-268px shrink-0 p-16px lt-lg:w-full">
        <h3 class="m-0 mb-12px text-14px text-slate-900 font-600 dark:text-slate-100">版本变更时间轴</h3>
        <NSpin :show="loading">
          <NEmpty v-if="!loading && versions.length === 0" description="暂无版本快照" class="py-24px" />
          <NScrollbar v-else style="max-height: 460px">
            <div class="pr-6px">
              <NTimeline>
                <NTimelineItem
                  v-for="(v, idx) in versions"
                  :key="String(v.versionId)"
                  :type="v.isMajor === '1' ? 'error' : idx === 0 ? 'success' : 'info'"
                >
                  <button
                    type="button"
                    class="explorer-focusable w-full cursor-pointer rd-6px border-0 p-7px text-left transition-colors hover:bg-primary/6"
                    :class="String(v.versionId) === String(toVersionId) ? 'bg-primary/10' : 'bg-transparent'"
                    @click="handlePickTimelineVersion(v, idx)"
                  >
                    <div class="flex items-center justify-between gap-4px">
                      <span class="text-13px text-slate-900 font-700 dark:text-slate-100">v{{ v.versionLabel }}</span>
                      <span class="inline-flex shrink-0" :title="getVersionBadgeMeta(v).tip">
                        <NTag size="tiny" :bordered="false" :type="getVersionBadgeMeta(v).type">
                          {{ getVersionBadgeMeta(v).label }}
                        </NTag>
                      </span>
                    </div>
                    <div class="explorer-muted mt-2px text-11.5px tabular-nums">
                      共 {{ v.columnCount }} 列 · {{ v.createTime }}
                    </div>
                    <div v-if="v.changeSummary" class="mt-4px flex flex-wrap gap-6px text-11.5px tabular-nums">
                      <span v-if="v.changeSummary.initial" class="explorer-muted">首次同步采集</span>
                      <span v-if="v.changeSummary.addedColumns" class="text-emerald-600 font-500 dark:text-emerald-400">
                        +{{ v.changeSummary.addedColumns }} 列
                      </span>
                      <span v-if="v.changeSummary.deletedColumns" class="text-rose-600 font-500 dark:text-rose-400">
                        -{{ v.changeSummary.deletedColumns }} 列
                      </span>
                      <span v-if="v.changeSummary.modifiedColumns" class="text-amber-600 font-500 dark:text-amber-400">
                        ~{{ v.changeSummary.modifiedColumns }} 列
                      </span>
                      <span v-if="v.changeSummary.reactivated" class="text-purple-600 font-500 dark:text-purple-400">
                        重建复活
                      </span>
                    </div>
                  </button>
                </NTimelineItem>
              </NTimeline>
            </div>
          </NScrollbar>
        </NSpin>
      </section>

      <!-- 右侧版本结构对比 -->
      <section class="explorer-panel min-w-0 flex-1 flex-col-stretch gap-12px p-16px">
        <div class="flex flex-wrap items-center justify-between gap-8px">
          <h3 class="m-0 text-14px text-slate-900 font-600 dark:text-slate-100">版本结构对比</h3>
          <div class="flex flex-wrap items-center gap-8px">
            <NSelect
              v-model:value="fromVersionId"
              size="small"
              :options="versionSelectOptions"
              placeholder="基准版本"
              class="w-200px"
            />
            <span class="explorer-muted text-12px">对比</span>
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

        <div class="explorer-table-wrap">
          <NDataTable
            size="small"
            striped
            :bordered="false"
            :single-line="false"
            :loading="diffLoading"
            :columns="diffColumns"
            :data="displayedDiffItems"
            :row-key="r => r.columnName"
            :scroll-x="880"
            :max-height="360"
          />
        </div>
      </section>
    </div>

    <!-- 表级结构变更审计流水 -->
    <section class="explorer-panel flex-col-stretch gap-12px p-16px">
      <div class="flex flex-wrap items-center justify-between gap-8px">
        <div class="flex flex-wrap items-center gap-8px">
          <h3 class="m-0 text-14px text-slate-900 font-600 dark:text-slate-100">结构变更审计明细</h3>
          <NTag
            v-if="selectedVersionLabel"
            size="small"
            :bordered="false"
            type="primary"
            closable
            @close="clearVersionFilter"
          >
            当前版本：v{{ selectedVersionLabel }}
          </NTag>
          <NButton v-if="selectedVersionLabel" text size="tiny" type="primary" @click="clearVersionFilter">
            查看全部版本
          </NButton>
          <span v-else class="explorer-pill">全部版本</span>
        </div>
        <NCheckbox v-model:checked="onlyBreakingChanges">仅看破坏性变更</NCheckbox>
      </div>

      <div class="explorer-table-wrap">
        <NDataTable
          size="small"
          striped
          :bordered="false"
          :single-line="false"
          :loading="changeLoading"
          :columns="changeColumns"
          :data="changes"
          :row-key="r => r.changeId"
          :scroll-x="1080"
        >
          <template #empty>
            <NEmpty :description="changeEmptyDescription" class="py-16px" />
          </template>
        </NDataTable>
      </div>
      <div class="flex justify-end">
        <NPagination
          v-model:page="changePage"
          :page-size="10"
          :item-count="changeTotal"
          size="small"
          @update:page="loadChanges"
        />
      </div>
    </section>
  </div>
</template>
