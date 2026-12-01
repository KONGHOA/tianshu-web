<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue';
import {
  fetchDeleteStdQualifier,
  fetchStdDeprecate,
  fetchStdDocuments,
  fetchStdQualifierPage,
  fetchStdQualifierSummary,
  fetchSubmitStdQualifier
} from '@/service/api/governance';
import DqFormDrawer from '../components/dq-form-drawer.vue';
import {
  DQ_CATEGORY_OPTIONS,
  type LifecycleBucket,
  STD_STATUS_TAG_MAP,
  formatPendingReviewLabel
} from '../components/std-constants';

defineOptions({ name: 'StdQualifierPanel' });

const emit = defineEmits<{
  (e: 'changed'): void;
  (e: 'viewOrder', orderId: CommonType.IdType): void;
}>();

const loading = ref(false);
const keyword = ref('');
const docFilter = ref<CommonType.IdType | null>(null);
const statusFilter = ref<string | null>(null);
const categoryFilter = ref<string | null>(null);
const pageNum = ref(1);
const pageSize = ref(20);
const total = ref(0);
const list = ref<Api.GovernanceStandard.StdQualifier[]>([]);
const docs = ref<Api.GovernanceStandard.StdDocument[]>([]);
const rawSummary = ref<Api.GovernanceStandard.StdQualifierSummary>({
  total: 0,
  published: 0,
  publishedChanging: 0,
  reviewing: 0,
  draft: 0,
  rejected: 0,
  deprecated: 0,
  disambiguated: 0
});

const drawerShow = ref(false);
const editingDq = ref<Api.GovernanceStandard.StdQualifier | null>(null);

const deprecateShow = ref(false);
const deprecateTarget = ref<Api.GovernanceStandard.StdQualifier | null>(null);
const deprecateReason = ref('');
const deprecateError = ref('');
const deprecateInputRef = ref<{ focus?: () => void } | null>(null);

const docOptions = computed(() =>
  docs.value
    .filter(d => d.docCode.includes('1054'))
    .map(d => ({ label: `${d.docCode} · ${d.docName}`, value: d.docId }))
);

const summaryStats = computed(() => {
  const s = rawSummary.value;
  const buckets: LifecycleBucket[] = (
    [
      { key: 'published', label: '已发布', count: s.published, dotClass: 'bg-emerald-500' },
      { key: 'reviewing', label: '审批中', count: s.reviewing, dotClass: 'bg-amber-500' },
      { key: 'draft', label: '草稿', count: s.draft, dotClass: 'bg-slate-400' },
      { key: 'rejected', label: '未批准', count: s.rejected, dotClass: 'bg-rose-500' },
      { key: 'deprecated', label: '已废止', count: s.deprecated, dotClass: 'bg-slate-300 dark:bg-slate-500' }
    ] as LifecycleBucket[]
  ).filter(item => item.count > 0);
  return {
    total: s.total,
    buckets,
    publishedChanging: s.publishedChanging,
    disambiguated: s.disambiguated
  };
});

const hasActiveFilter = computed(() =>
  Boolean(keyword.value.trim() || docFilter.value || statusFilter.value || categoryFilter.value)
);

watch(deprecateReason, val => {
  if (deprecateError.value && val.trim()) {
    deprecateError.value = '';
  }
});

function buildFilterParams() {
  return {
    keyword: keyword.value.trim() || undefined,
    docId: docFilter.value || undefined,
    status: statusFilter.value || undefined,
    category: categoryFilter.value || undefined
  };
}

async function loadPageOnly() {
  loading.value = true;
  try {
    const { data, error } = await fetchStdQualifierPage({
      ...buildFilterParams(),
      pageNum: pageNum.value,
      pageSize: pageSize.value
    });
    if (!error && data) {
      list.value = data.rows || [];
      total.value = Number(data.total || 0);
    }
  } finally {
    loading.value = false;
  }
}

async function loadList() {
  loading.value = true;
  try {
    const filters = buildFilterParams();
    const [pageRes, sumRes] = await Promise.all([
      fetchStdQualifierPage({
        ...filters,
        pageNum: pageNum.value,
        pageSize: pageSize.value
      }),
      fetchStdQualifierSummary(filters)
    ]);
    if (!pageRes.error && pageRes.data) {
      list.value = pageRes.data.rows || [];
      total.value = Number(pageRes.data.total || 0);
    }
    if (!sumRes.error && sumRes.data) {
      rawSummary.value = sumRes.data;
    }
  } finally {
    loading.value = false;
  }
}

function handleSearch() {
  pageNum.value = 1;
  loadList();
}

function handlePageSizeChange(size: number) {
  pageSize.value = size;
  pageNum.value = 1;
  loadPageOnly();
}

function resetFilters() {
  keyword.value = '';
  docFilter.value = null;
  statusFilter.value = null;
  categoryFilter.value = null;
  pageNum.value = 1;
  loadList();
}

async function loadDocuments() {
  const { data, error } = await fetchStdDocuments();
  if (!error && data) {
    docs.value = data;
  }
}

function openCreate() {
  editingDq.value = null;
  drawerShow.value = true;
}

function openEdit(row: Api.GovernanceStandard.StdQualifier) {
  editingDq.value = row;
  drawerShow.value = true;
}

async function handleSubmit(row: Api.GovernanceStandard.StdQualifier) {
  const { error } = await fetchSubmitStdQualifier(row.dqId, { reason: '提交 GA/T 541 审批' });
  if (!error) {
    window.$message?.success(`限定词 ${row.internalId} 已提交审批`);
    await loadList();
    emit('changed');
  }
}

async function handleDelete(dqId: CommonType.IdType) {
  const { error } = await fetchDeleteStdQualifier(dqId);
  if (!error) {
    window.$message?.success('草稿态限定词已删除');
    await loadList();
    emit('changed');
  }
}

function openDeprecate(row: Api.GovernanceStandard.StdQualifier) {
  deprecateTarget.value = row;
  deprecateReason.value = '';
  deprecateError.value = '';
  deprecateShow.value = true;
}

async function handleConfirmDeprecate() {
  deprecateError.value = '';
  if (!deprecateTarget.value || !deprecateReason.value.trim()) {
    deprecateError.value = '请填写限定词废止理由后再提交';
    window.$message?.warning(deprecateError.value, { duration: 4000, closable: true });
    deprecateInputRef.value?.focus?.();
    return;
  }
  const { error } = await fetchStdDeprecate({
    targetType: 'DQ',
    targetId: deprecateTarget.value.dqId,
    reason: deprecateReason.value.trim()
  });
  if (!error) {
    window.$message?.success('已发起限定词废止审批');
    deprecateShow.value = false;
    await loadList();
    emit('changed');
  }
}

defineExpose({ reload: loadList, openCreate });

onMounted(() => {
  loadDocuments();
  loadList();
});
</script>

<template>
  <div class="flex flex-col gap-12px">
    <!-- 统一双层工具栏卡片 -->
    <div
      class="rounded-8px border border-slate-200/80 bg-slate-50/70 px-12px py-10px dark:border-slate-700/70 dark:bg-slate-800/40"
    >
      <div
        class="grid grid-cols-1 items-center gap-10px md:grid-cols-3 lg:grid-cols-[minmax(190px,1.8fr)_minmax(175px,1.4fr)_116px_102px_auto]"
      >
        <div>
          <NInput
            v-model:value="keyword"
            placeholder="搜索 DQ 编码 / 中文名 / 最短不重标识符..."
            size="small"
            clearable
            class="w-full"
            @keyup.enter="handleSearch"
            @clear="handleSearch"
          />
        </div>
        <div>
          <NSelect
            v-model:value="docFilter"
            :options="docOptions"
            :consistent-menu-width="false"
            placeholder="所属标准"
            filterable
            clearable
            size="small"
            class="w-full"
            @update:value="handleSearch"
          />
        </div>
        <div>
          <NSelect
            v-model:value="categoryFilter"
            :options="DQ_CATEGORY_OPTIONS"
            placeholder="语义分类"
            clearable
            size="small"
            class="w-full"
            @update:value="handleSearch"
          />
        </div>
        <div>
          <NSelect
            v-model:value="statusFilter"
            :options="[
              { label: '标准', value: '标准' },
              { label: '原始', value: '原始' },
              { label: '废止', value: '废止' }
            ]"
            placeholder="状态"
            clearable
            size="small"
            class="w-full"
            @update:value="handleSearch"
          />
        </div>
        <div class="flex items-center justify-end gap-6px">
          <NButton v-if="hasActiveFilter" size="small" quaternary @click="resetFilters">重置</NButton>
          <NButton size="small" type="primary" secondary @click="handleSearch">查询</NButton>
          <NButton size="small" type="primary" @click="openCreate">+ 注册限定词</NButton>
        </div>
      </div>

      <div
        class="mt-10px flex flex-wrap items-center justify-between gap-8px border-t border-slate-200/70 pt-8px text-12px text-slate-500 dark:border-slate-700/70 dark:text-slate-400"
      >
        <div class="flex flex-wrap items-center gap-10px">
          <div class="flex flex-wrap items-center gap-8px">
            <span>
              共
              <b class="mx-2px text-slate-800 tabular-nums dark:text-slate-100">{{ summaryStats.total }}</b>
              项限定词
            </span>
            <div
              v-if="summaryStats.buckets.length > 0"
              class="inline-flex flex-wrap items-center gap-8px rounded-6px border border-slate-200/80 bg-white/90 px-9px py-3px dark:border-slate-700/80 dark:bg-slate-900/50"
            >
              <template v-for="(item, idx) in summaryStats.buckets" :key="item.key">
                <span v-if="idx > 0" class="text-slate-300 dark:text-slate-600">·</span>
                <span class="inline-flex items-center gap-5px">
                  <span class="inline-block h-6px w-6px rounded-full" :class="item.dotClass" />
                  <span>{{ item.label }}</span>
                  <span class="font-semibold text-slate-700 tabular-nums dark:text-slate-200">{{ item.count }}</span>
                  <span
                    v-if="item.key === 'published' && summaryStats.publishedChanging > 0"
                    class="text-11px text-amber-600 dark:text-amber-400"
                  >
                    (含{{ summaryStats.publishedChanging }}项变更中)
                  </span>
                </span>
              </template>
            </div>
          </div>
          <template v-if="summaryStats.total > 0 && summaryStats.disambiguated > 0">
            <span class="hidden h-12px w-1px bg-slate-200 sm:inline-block dark:bg-slate-700" />
            <span>
              已触发消歧
              <span class="ml-3px font-medium text-slate-700 tabular-nums dark:text-slate-200">
                {{ summaryStats.disambiguated }}/{{ summaryStats.total }}
              </span>
            </span>
          </template>
        </div>
        <span class="text-11px text-slate-400">遵循 GA/T 1053 拼音首字母最短不重自动消歧算法</span>
      </div>
    </div>

    <!-- 圆角边框限定词表 -->
    <NSpin :show="loading">
      <div class="overflow-x-auto rounded-8px border border-slate-200 dark:border-slate-700">
        <NTable size="small" :bordered="false" :single-line="false">
          <thead>
            <tr>
              <th class="w-54px text-center">序号</th>
              <th class="w-110px">内部标识符</th>
              <th class="w-170px">限定词中文名</th>
              <th class="w-130px">最短不重标识符</th>
              <th class="w-90px">语义分类</th>
              <th>定义说明与 GA/T 1053 消歧轨迹</th>
              <th class="w-80px">版本</th>
              <th class="w-148px">状态与审批</th>
              <th class="w-156px">操作</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="(row, idx) in list" :key="String(row.dqId)">
              <td class="text-center font-mono text-12px text-slate-400 tabular-nums">
                {{ (pageNum - 1) * pageSize + idx + 1 }}
              </td>
              <td class="font-mono font-semibold text-13px text-primary">{{ row.internalId }}</td>
              <td>
                <div class="font-semibold text-13px text-slate-800 dark:text-slate-100">{{ row.cnName }}</div>
                <div class="mt-2px text-11px text-slate-400">{{ row.cnPinyin || '-' }}</div>
              </td>
              <td>
                <NTag size="small" type="info" :bordered="false" class="font-mono">{{ row.identifier }}</NTag>
              </td>
              <td>
                <NTag size="tiny" :bordered="false">{{ row.category || '-' }}</NTag>
              </td>
              <td>
                <div class="text-12px text-slate-700 dark:text-slate-200">{{ row.description || '-' }}</div>
                <div
                  v-if="row.disambigNote"
                  class="mt-4px inline-block rounded bg-emerald-50 px-6px py-2px text-11px text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300"
                >
                  {{ row.disambigNote }}
                </div>
              </td>
              <td class="font-mono text-12px text-slate-600 dark:text-slate-300">
                V{{ row.majorVer }}.{{ row.minorVer }}
              </td>
              <td>
                <div class="flex flex-col items-start gap-4px">
                  <NTag size="small" :bordered="false" :type="STD_STATUS_TAG_MAP[row.status] || 'default'">
                    {{ row.status }}
                  </NTag>
                  <NTag
                    v-if="row.activeOrderId"
                    size="tiny"
                    :bordered="false"
                    :type="row.activeOrderStatus === 'RETURNED' ? 'error' : 'warning'"
                    class="cursor-pointer"
                    @click="emit('viewOrder', row.activeOrderId)"
                  >
                    {{
                      row.activeOrderStatus === 'RETURNED'
                        ? '退回待改'
                        : formatPendingReviewLabel(row.activeOrderRequiredRole, row.activeOrderStage)
                    }}
                  </NTag>
                </div>
              </td>
              <td>
                <NSpace size="small">
                  <template v-if="row.activeOrderStatus === 'PENDING' && row.activeOrderId">
                    <NButton size="tiny" quaternary type="warning" @click="emit('viewOrder', row.activeOrderId)">
                      查看进度
                    </NButton>
                  </template>
                  <template v-else-if="row.activeOrderStatus === 'RETURNED' && row.activeOrderId">
                    <NButton size="tiny" quaternary type="error" @click="emit('viewOrder', row.activeOrderId)">
                      修改重提
                    </NButton>
                  </template>
                  <template v-else>
                    <NButton size="tiny" quaternary type="primary" @click="openEdit(row)">
                      {{ row.status === '标准' ? '详情/变更' : '编辑' }}
                    </NButton>
                    <NButton
                      v-if="row.status === '原始'"
                      size="tiny"
                      quaternary
                      type="success"
                      @click="handleSubmit(row)"
                    >
                      提审
                    </NButton>
                    <NButton
                      v-if="row.status === '标准'"
                      size="tiny"
                      quaternary
                      type="warning"
                      @click="openDeprecate(row)"
                    >
                      废止
                    </NButton>
                    <NPopconfirm v-if="row.status !== '标准'" @positive-click="handleDelete(row.dqId)">
                      <template #trigger>
                        <NButton size="tiny" quaternary type="error">删除</NButton>
                      </template>
                      确认删除限定词 {{ row.cnName }}？
                    </NPopconfirm>
                  </template>
                </NSpace>
              </td>
            </tr>
          </tbody>
        </NTable>
        <NEmpty v-if="!loading && list.length === 0" description="暂无符合条件的限定词" class="py-32px" />
      </div>

      <!-- 服务端分页栏 -->
      <div
        v-if="total > 0"
        class="mt-12px flex flex-wrap items-center justify-between gap-8px text-12px text-slate-500"
      >
        <span>
          显示第
          <b class="mx-2px text-slate-700 tabular-nums dark:text-slate-200">{{ (pageNum - 1) * pageSize + 1 }}</b>
          -
          <b class="mx-2px text-slate-700 tabular-nums dark:text-slate-200">
            {{ Math.min(pageNum * pageSize, total) }}
          </b>
          条，共
          <b class="mx-2px text-slate-700 tabular-nums dark:text-slate-200">{{ total }}</b>
          条
        </span>
        <NPagination
          v-model:page="pageNum"
          v-model:page-size="pageSize"
          :item-count="total"
          :page-sizes="[20, 50, 100]"
          show-size-picker
          show-quick-jumper
          size="small"
          @update:page="loadPageOnly"
          @update:page-size="handlePageSizeChange"
        />
      </div>
    </NSpin>

    <DqFormDrawer
      v-model:show="drawerShow"
      :qualifier="editingDq"
      @saved="
        loadList();
        emit('changed');
      "
    />

    <NModal v-model:show="deprecateShow" preset="card" title="发起限定词废止审批" class="w-460px">
      <div class="flex flex-col gap-10px">
        <div class="text-13px">
          目标限定词：
          <b>{{ deprecateTarget?.internalId }} · {{ deprecateTarget?.cnName }}</b>
        </div>
        <NFormItem
          label="废止理由"
          required
          :validation-status="deprecateError ? 'error' : undefined"
          :feedback="deprecateError || undefined"
          :show-feedback="Boolean(deprecateError)"
        >
          <NInput
            ref="deprecateInputRef"
            v-model:value="deprecateReason"
            type="textarea"
            :rows="3"
            :status="deprecateError ? 'error' : undefined"
            placeholder="请输入废止理由与影响评估..."
          />
        </NFormItem>
      </div>
      <template #footer>
        <NSpace justify="end">
          <NButton size="small" @click="deprecateShow = false">取消</NButton>
          <NButton size="small" type="warning" @click="handleConfirmDeprecate">提交废止审批</NButton>
        </NSpace>
      </template>
    </NModal>
  </div>
</template>
