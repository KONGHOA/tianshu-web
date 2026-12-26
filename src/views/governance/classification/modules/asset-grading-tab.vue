<script setup lang="tsx">
import { computed, onMounted, reactive, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { NButton, NTag, NTooltip } from 'naive-ui';
import type { DataTableColumns, DataTableRowKey } from 'naive-ui';
import {
  fetchAutoGradeTables,
  fetchConfirmTableGrading,
  fetchGetAssetGradingLedger
} from '@/service/api/governance';
import { useAuth } from '@/hooks/business/auth';
import { useDict } from '@/hooks/business/dict';
import DictTag from '@/components/custom/dict-tag.vue';

defineOptions({ name: 'AssetGradingTab' });

interface Props {
  datasourceList: Api.Metadata.CatalogTreeNode[];
  securityLevels: Api.GovernanceClassification.SecurityLevel[];
  categories: Api.GovernanceClassification.DataCategory[];
  tags: Api.GovernanceClassification.AssetTag[];
  selectedLevelId?: string | null;
  refreshTick: number;
}

const props = defineProps<Props>();

const emit = defineEmits<{
  (e: 'changed'): void;
}>();

const route = useRoute();
const router = useRouter();
const { hasAuth } = useAuth();
const { options: tierOptions } = useDict('gov_national_tier');
const { options: statusOptions } = useDict('gov_grading_status');
const { options: acquireModeOptions } = useDict('meta_ga_acquire_mode');

const canConfirmGrade = computed(
  () =>
    hasAuth('governance:classification:grade') ||
    hasAuth('governance:classification:manage') ||
    hasAuth('metadata:classification:review')
);
const canExploreMetadata = computed(() => hasAuth('metadata:catalog:list'));

const loading = ref(false);
const autoGrading = ref(false);
const confirming = ref(false);
const list = ref<Api.GovernanceClassification.AssetGradingLedgerItem[]>([]);
const total = ref(0);
const checkedKeys = ref<DataTableRowKey[]>([]);

const query = reactive({
  dsId: null as string | null,
  categoryId: null as string | null,
  securityLevelId: null as string | null,
  nationalTier: null as string | null,
  gradingStatus: null as string | null,
  keyword: '',
  pageNum: 1,
  pageSize: 15
});

const confirmVisible = ref(false);
const confirmForm = reactive({
  tableIds: [] as CommonType.IdType[],
  targetLabel: '',
  categoryId: null as string | null,
  securityLevelId: null as string | null,
  acquireModeCode: null as string | null,
  lock: false,
  gradingBasis: '',
  tagIds: [] as string[]
});

const dsOptions = computed(() =>
  props.datasourceList.map(ds => ({ label: ds.label, value: String(ds.id) }))
);

const levelOptions = computed(() =>
  props.securityLevels
    .filter(lv => lv.enabled !== '0' && lv.levelId)
    .map(lv => ({
      label: `${lv.levelCode} ${lv.levelName}`,
      value: String(lv.levelId)
    }))
);

const categoryOptions = computed(() =>
  props.categories
    .filter(c => c.categoryId)
    .map(c => ({
      label: c.categoryName,
      value: String(c.categoryId)
    }))
);

const tagOptions = computed(() =>
  props.tags
    .filter(t => t.tagId)
    .map(t => ({
      label: t.tagName,
      value: String(t.tagId)
    }))
);

async function loadLedger(resetPage = false) {
  if (resetPage) query.pageNum = 1;
  loading.value = true;
  try {
    const { data, error } = await fetchGetAssetGradingLedger({
      dsId: query.dsId || undefined,
      categoryId: query.categoryId || undefined,
      securityLevelId: query.securityLevelId || undefined,
      nationalTier: query.nationalTier || undefined,
      gradingStatus: query.gradingStatus || undefined,
      keyword: query.keyword.trim() || undefined,
      pageNum: query.pageNum,
      pageSize: query.pageSize
    });
    if (!error && data) {
      list.value = data.rows || [];
      total.value = Number(data.total || 0);
      checkedKeys.value = [];
    }
  } finally {
    loading.value = false;
  }
}

async function handleAutoGrade() {
  autoGrading.value = true;
  try {
    const { data, error } = await fetchAutoGradeTables({
      dsId: query.dsId || undefined,
      forceOverrideLocked: false
    });
    if (!error && data) {
      window.$message?.success(
        `自动定级完成：评估 ${data.evaluatedCount ?? 0} 张表，更新 ${data.updatedCount ?? 0} 张，触发级别跃升 ${data.escalatedCount ?? 0} 张`
      );
      await loadLedger();
      emit('changed');
    }
  } finally {
    autoGrading.value = false;
  }
}

function openConfirmSingle(row: Api.GovernanceClassification.AssetGradingLedgerItem) {
  confirmForm.tableIds = [row.tableId];
  confirmForm.targetLabel = `${row.dsName || ''} / ${row.tableName}`;
  confirmForm.categoryId = row.categoryId ? String(row.categoryId) : null;
  confirmForm.securityLevelId = row.securityLevelId ? String(row.securityLevelId) : null;
  confirmForm.acquireModeCode = row.acquireModeCode || null;
  confirmForm.lock = row.gradingStatus === 'LOCKED';
  confirmForm.gradingBasis = row.gradingBasis || '';
  confirmForm.tagIds = (row.tags || []).map(t => String(t.tagId));
  confirmVisible.value = true;
}

function openConfirmBatch() {
  if (checkedKeys.value.length === 0) {
    window.$message?.warning('请先勾选需要批量定级确认的资产表');
    return;
  }
  confirmForm.tableIds = checkedKeys.value.map(k => String(k));
  confirmForm.targetLabel = `已勾选 ${checkedKeys.value.length} 张资产表`;
  confirmForm.categoryId = null;
  confirmForm.securityLevelId = null;
  confirmForm.acquireModeCode = null;
  confirmForm.lock = false;
  confirmForm.gradingBasis = '';
  confirmForm.tagIds = [];
  confirmVisible.value = true;
}

async function submitConfirm() {
  confirming.value = true;
  try {
    const { error } = await fetchConfirmTableGrading({
      tableIds: confirmForm.tableIds,
      categoryId: confirmForm.categoryId || undefined,
      securityLevelId: confirmForm.securityLevelId || undefined,
      acquireModeCode: confirmForm.acquireModeCode || undefined,
      lock: confirmForm.lock,
      gradingBasis: confirmForm.gradingBasis.trim() || undefined,
      tagIds: confirmForm.tableIds.length === 1 || confirmForm.tagIds.length > 0 ? confirmForm.tagIds : undefined
    });
    if (!error) {
      window.$message?.success(`已完成 ${confirmForm.tableIds.length} 张资产表分类分级确认`);
      confirmVisible.value = false;
      await loadLedger();
      emit('changed');
    }
  } finally {
    confirming.value = false;
  }
}

function openExplorer(row: Api.GovernanceClassification.AssetGradingLedgerItem) {
  router.push({
    path: '/metadata/explorer',
    query: { tableId: String(row.tableId), dsId: String(row.dsId) }
  });
}

const columns = computed<DataTableColumns<Api.GovernanceClassification.AssetGradingLedgerItem>>(() => [
  { type: 'selection', width: 42 },
  {
    key: 'tableName',
    title: '数据源 / 资产表',
    width: 240,
    fixed: 'left',
    render: row => (
      <div class="min-w-0">
        <div class="truncate text-13px font-600 font-mono">{row.tableName}</div>
        <div class="truncate text-11px text-slate-400">
          {row.dsName || '-'}
          {row.dbName ? ` / ${row.dbName}` : ''}
          {row.tableComment ? ` · ${row.tableComment}` : ''}
        </div>
      </div>
    )
  },
  {
    key: 'categoryName',
    title: '所属业务分类',
    width: 145,
    render: row =>
      row.categoryName ? (
        <NTag size="small" bordered={false} type="info">
          {row.categoryName}
        </NTag>
      ) : (
        <span class="text-12px text-slate-400">未归类</span>
      )
  },
  {
    key: 'securityLevel',
    title: '双轨安全级别',
    width: 175,
    render: row => (
      <div class="flex flex-wrap items-center gap-4px">
        <span
          class="inline-flex items-center rd-4px px-7px py-1px text-12px text-white font-600"
          style={{ backgroundColor: row.levelColor || '#94a3b8' }}
        >
          {row.levelCode ? `${row.levelCode} ${row.levelName}` : '未定级'}
        </span>
        {row.nationalTier && <DictTag size="tiny" value={row.nationalTier} dictCode="gov_national_tier" />}
      </div>
    )
  },
  {
    key: 'rowCount',
    title: '表规模 / 敏感列',
    width: 145,
    render: row => (
      <div class="text-12px tabular-nums">
        <div>{row.rowCount !== null && row.rowCount !== undefined ? `${row.rowCount.toLocaleString()} 行` : '-'}</div>
        <div class="text-11px text-slate-400">
          敏感列 {row.sensitiveColCount}
          {row.pendingReviewCount > 0 && <span class="ml-6px text-amber-600">待审 {row.pendingReviewCount}</span>}
        </div>
      </div>
    )
  },
  {
    key: 'gradingStatus',
    title: '定级状态',
    width: 100,
    align: 'center',
    render: row => <DictTag size="small" value={row.gradingStatus} dictCode="gov_grading_status" />
  },
  {
    key: 'gradingBasis',
    title: '定级依据与治理标签',
    minWidth: 240,
    render: row => (
      <div class="flex flex-col gap-4px">
        <NTooltip trigger="hover" disabled={!row.gradingBasis}>
          {{
            trigger: () => (
              <span class="line-clamp-1 text-12px text-slate-600 dark:text-slate-300">
                {row.gradingBasis || '尚未生成自动定级依据'}
              </span>
            ),
            default: () => row.gradingBasis
          }}
        </NTooltip>
        {row.tags && row.tags.length > 0 && (
          <div class="flex flex-wrap gap-4px">
            {row.tags.map(tag => (
              <NTag
                key={String(tag.tagId)}
                size="tiny"
                bordered={false}
                style={{ backgroundColor: `${tag.color || '#0284c7'}18`, color: tag.color || '#0284c7' }}
              >
                {tag.tagName}
              </NTag>
            ))}
          </div>
        )}
      </div>
    )
  },
  {
    key: 'operate',
    title: '操作',
    width: 145,
    align: 'center',
    fixed: 'right',
    render: row => (
      <div class="flex items-center justify-center gap-8px">
        {canConfirmGrade.value && (
          <NButton text size="tiny" type="primary" onClick={() => openConfirmSingle(row)}>
            定级确认
          </NButton>
        )}
        {canExploreMetadata.value && (
          <NButton text size="tiny" type="info" onClick={() => openExplorer(row)}>
            资产详情
          </NButton>
        )}
      </div>
    )
  }
]);

watch(
  () => props.selectedLevelId,
  val => {
    query.securityLevelId = val || null;
    loadLedger(true);
  }
);

watch(
  () => [route.query.gradingStatus, route.query.keyword, route.query.securityLevelId] as const,
  ([gs, kw, lv]) => {
    let changed = false;
    if (typeof gs === 'string' && gs && query.gradingStatus !== gs) {
      query.gradingStatus = gs;
      changed = true;
    }
    if (typeof kw === 'string' && kw && query.keyword !== kw) {
      query.keyword = kw;
      changed = true;
    }
    if (typeof lv === 'string' && lv && query.securityLevelId !== lv) {
      query.securityLevelId = lv;
      changed = true;
    }
    if (changed) {
      loadLedger(true);
    }
  },
  { immediate: true }
);

watch(
  () => props.refreshTick,
  () => {
    loadLedger();
  }
);

onMounted(() => {
  loadLedger();
});
</script>

<template>
  <div class="flex-col-stretch gap-10px">
    <div class="flex flex-wrap items-center justify-between gap-8px">
      <div class="flex flex-wrap items-center gap-8px">
        <NSelect
          v-model:value="query.dsId"
          :options="dsOptions"
          size="small"
          clearable
          filterable
          placeholder="数据源"
          class="!w-150px"
          @update:value="() => loadLedger(true)"
        />
        <NSelect
          v-model:value="query.categoryId"
          :options="categoryOptions"
          size="small"
          clearable
          filterable
          placeholder="业务分类"
          class="!w-145px"
          @update:value="() => loadLedger(true)"
        />
        <NSelect
          v-model:value="query.securityLevelId"
          :options="levelOptions"
          size="small"
          clearable
          placeholder="安全级别"
          class="!w-135px"
          @update:value="() => loadLedger(true)"
        />
        <NSelect
          v-model:value="query.nationalTier"
          :options="tierOptions"
          size="small"
          clearable
          placeholder="法定层级"
          class="!w-115px"
          @update:value="() => loadLedger(true)"
        />
        <NSelect
          v-model:value="query.gradingStatus"
          :options="statusOptions"
          size="small"
          clearable
          placeholder="定级状态"
          class="!w-115px"
          @update:value="() => loadLedger(true)"
        />
        <NInput
          v-model:value="query.keyword"
          size="small"
          clearable
          placeholder="搜索表名 / 注释 / 定级依据..."
          class="!w-200px"
          @keyup.enter="() => loadLedger(true)"
        />
        <NButton size="small" @click="() => loadLedger(true)">查询</NButton>
      </div>

      <div class="flex items-center gap-8px">
        <NButton
          v-if="canConfirmGrade && query.dsId"
          size="small"
          type="info"
          secondary
          :loading="autoGrading"
          @click="handleAutoGrade"
        >
          重算当前数据源
        </NButton>
        <NButton
          v-if="canConfirmGrade"
          size="small"
          type="primary"
          :disabled="checkedKeys.length === 0"
          @click="openConfirmBatch"
        >
          批量确认 ({{ checkedKeys.length }})
        </NButton>
      </div>
    </div>

    <NDataTable
      v-model:checked-row-keys="checkedKeys"
      size="small"
      striped
      :loading="loading"
      :columns="columns"
      :data="list"
      :row-key="r => String(r.tableId)"
      :scroll-x="1220"
    />

    <div class="flex justify-end">
      <NPagination
        v-model:page="query.pageNum"
        v-model:page-size="query.pageSize"
        :item-count="total"
        :page-sizes="[15, 30, 50]"
        show-size-picker
        size="small"
        @update:page="() => loadLedger()"
        @update:page-size="() => loadLedger(true)"
      />
    </div>

    <NModal v-model:show="confirmVisible" preset="card" title="资产分类分级人工确认与锁定" class="w-560px">
      <NForm label-placement="left" :label-width="96" size="small">
        <NFormItem label="目标资产">
          <span class="text-13px font-600">{{ confirmForm.targetLabel }}</span>
        </NFormItem>
        <NFormItem label="业务分类目录">
          <NSelect
            v-model:value="confirmForm.categoryId"
            :options="categoryOptions"
            clearable
            filterable
            placeholder="选择所属公安业务分类（留空保持不变）"
          />
        </NFormItem>
        <NFormItem label="双轨安全级别">
          <NSelect
            v-model:value="confirmForm.securityLevelId"
            :options="levelOptions"
            clearable
            placeholder="选择 L1~L5 安全级别（留空保持不变）"
          />
        </NFormItem>
        <NFormItem label="数据获取渠道">
          <NSelect
            v-model:value="confirmForm.acquireModeCode"
            :options="acquireModeOptions"
            clearable
            placeholder="选择数据获取渠道（可选）"
          />
        </NFormItem>
        <NFormItem label="资产治理标签">
          <NSelect
            v-model:value="confirmForm.tagIds"
            :options="tagOptions"
            multiple
            clearable
            filterable
            placeholder="为资产挂载多维治理标签"
          />
        </NFormItem>
        <NFormItem label="锁定人工定级">
          <div class="flex items-center gap-8px">
            <NSwitch v-model:value="confirmForm.lock" />
            <span class="text-12px text-slate-400">锁定后自动定级引擎不再覆盖该表级别</span>
          </div>
        </NFormItem>
        <NFormItem label="定级依据说明">
          <div class="w-full flex flex-col gap-4px">
            <NInput
              v-model:value="confirmForm.gradingBasis"
              type="textarea"
              :rows="2"
              placeholder="填写人工裁定或业务备案说明（重要/核心数据降级或解锁须填写不少于6字依据并由安全保密员复核）..."
            />
          </div>
        </NFormItem>
      </NForm>
      <template #footer>
        <div class="flex justify-end gap-8px">
          <NButton size="small" @click="confirmVisible = false">取消</NButton>
          <NButton size="small" type="primary" :loading="confirming" @click="submitConfirm">保存并确认</NButton>
        </div>
      </template>
    </NModal>
  </div>
</template>
