<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue';
import {
  fetchDeleteStdDataElement,
  fetchStdDataElementPage,
  fetchStdDataElementSummary,
  fetchStdDeprecate,
  fetchStdDocuments,
  fetchSubmitStdDataElement
} from '@/service/api/governance';
import DeFormDrawer from '../components/de-form-drawer.vue';
import {
  GA_DATA_TYPE_OPTIONS,
  GA_REP_TERM_OPTIONS,
  type LifecycleBucket,
  STD_STATUS_TAG_MAP,
  formatDeVersion,
  formatPendingReviewLabel
} from '../components/std-constants';

defineOptions({ name: 'StdDataElementPanel' });

const emit = defineEmits<{
  (e: 'changed'): void;
  (e: 'viewOrder', orderId: CommonType.IdType): void;
}>();

const loading = ref(false);
const keyword = ref('');
const docFilter = ref<CommonType.IdType | null>(null);
const statusFilter = ref<string | null>(null);
const dataTypeFilter = ref<string | null>(null);
const repTermFilter = ref<string | null>(null);
const onlySecurity = ref(false);
const pageNum = ref(1);
const pageSize = ref(20);
const total = ref(0);
const list = ref<Api.GovernanceStandard.StdDataElement[]>([]);
const docs = ref<Api.GovernanceStandard.StdDocument[]>([]);
const rawSummary = ref<Api.GovernanceStandard.StdDataElementSummary>({
  total: 0,
  published: 0,
  publishedChanging: 0,
  reviewing: 0,
  draft: 0,
  rejected: 0,
  deprecated: 0,
  withCodeSet: 0,
  withSecurity: 0
});

const drawerShow = ref(false);
const editingDeId = ref<CommonType.IdType | null>(null);

const deprecateShow = ref(false);
const deprecateTarget = ref<Api.GovernanceStandard.StdDataElement | null>(null);
const deprecateReason = ref('');
const deprecateError = ref('');
const deprecateInputRef = ref<{ focus?: () => void } | null>(null);
const replaceTargetId = ref<CommonType.IdType | null>(null);
const replaceOptions = ref<Array<{ label: string; value: CommonType.IdType }>>([]);
const replaceLoading = ref(false);

const statusOptions = [
  { label: '标准', value: '标准' },
  { label: '原始', value: '原始' },
  { label: '草案', value: '草案' },
  { label: '征求意见', value: '征求意见' },
  { label: '报批', value: '报批' },
  { label: '未批准', value: '未批准' },
  { label: '废止', value: '废止' }
];

const VALUE_DOMAIN_LABEL_MAP: Record<string, string> = {
  REFERENCE: '参照值域',
  INLINE_ENUM: '内联枚举',
  RULE_EXPR: '规则表达式'
};

const docOptions = computed(() =>
  docs.value.map(d => ({
    label: `${d.docCode} · ${d.docName}`,
    value: d.docId
  }))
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
    withCodeSet: s.withCodeSet,
    withSecurity: s.withSecurity
  };
});

const hasActiveFilter = computed(() =>
  Boolean(
    keyword.value.trim() ||
    docFilter.value ||
    statusFilter.value ||
    dataTypeFilter.value ||
    repTermFilter.value ||
    onlySecurity.value
  )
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
    dataType: dataTypeFilter.value || undefined,
    repTerm: repTermFilter.value || undefined,
    hasSecurityRule: onlySecurity.value || undefined
  };
}

async function loadPageOnly() {
  loading.value = true;
  try {
    const { data, error } = await fetchStdDataElementPage({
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
    const [pageRes, summaryRes] = await Promise.all([
      fetchStdDataElementPage({
        ...filters,
        pageNum: pageNum.value,
        pageSize: pageSize.value
      }),
      fetchStdDataElementSummary(filters)
    ]);
    if (!pageRes.error && pageRes.data) {
      list.value = pageRes.data.rows || [];
      total.value = Number(pageRes.data.total || 0);
    }
    if (!summaryRes.error && summaryRes.data) {
      rawSummary.value = summaryRes.data;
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
  dataTypeFilter.value = null;
  repTermFilter.value = null;
  onlySecurity.value = false;
  pageNum.value = 1;
  loadList();
}

async function searchReplaceOptions(kw = '') {
  replaceLoading.value = true;
  try {
    const { data, error } = await fetchStdDataElementPage({
      keyword: kw.trim() || undefined,
      status: '标准',
      pageNum: 1,
      pageSize: 30
    });
    if (!error && data?.rows) {
      replaceOptions.value = data.rows
        .filter(d => String(d.deId) !== String(deprecateTarget.value?.deId))
        .map(d => ({ label: `${d.internalId} · ${d.cnName} (${d.identifier})`, value: d.deId }));
    }
  } finally {
    replaceLoading.value = false;
  }
}

async function loadDocuments() {
  const { data, error } = await fetchStdDocuments();
  if (!error && data) {
    docs.value = data;
  }
}

function openCreate() {
  editingDeId.value = null;
  drawerShow.value = true;
}

function openEdit(row: Api.GovernanceStandard.StdDataElement) {
  editingDeId.value = row.deId;
  drawerShow.value = true;
}

async function handleSubmitApproval(row: Api.GovernanceStandard.StdDataElement) {
  const { error } = await fetchSubmitStdDataElement(row.deId, { reason: '提交 GA/T 541 审核发布' });
  if (!error) {
    window.$message?.success(`数据元 ${row.internalId} 已提交 GA/T 541 审批`);
    await loadList();
    emit('changed');
  }
}

async function handleDelete(deId: CommonType.IdType) {
  const { error } = await fetchDeleteStdDataElement(deId);
  if (!error) {
    window.$message?.success('已删除草稿态数据元');
    await loadList();
    emit('changed');
  }
}

function openDeprecate(row: Api.GovernanceStandard.StdDataElement) {
  deprecateTarget.value = row;
  deprecateReason.value = '';
  deprecateError.value = '';
  replaceTargetId.value = null;
  deprecateShow.value = true;
  searchReplaceOptions('');
}

async function handleConfirmDeprecate() {
  deprecateError.value = '';
  if (!deprecateTarget.value || !deprecateReason.value.trim()) {
    deprecateError.value = '请填写数据元废止理由后再提交';
    window.$message?.warning(deprecateError.value, { duration: 4000, closable: true });
    deprecateInputRef.value?.focus?.();
    return;
  }
  const { error } = await fetchStdDeprecate({
    targetType: 'DE',
    targetId: deprecateTarget.value.deId,
    replaceTargetId: replaceTargetId.value,
    reason: deprecateReason.value.trim()
  });
  if (!error) {
    window.$message?.success('已发起数据元废止审批（待技术评审 → 终审批准）');
    deprecateShow.value = false;
    await loadList();
    emit('changed');
  }
}

function formatSecurityBadge(row: Api.GovernanceStandard.StdDataElement) {
  const cat = row.defaultSensitivityCategory ? `安全分级 ${row.defaultSensitivityCategory}` : '安全分级';
  const mask = row.defaultMaskStrategy && row.defaultMaskStrategy !== 'NONE' ? ` · ${row.defaultMaskStrategy}` : '';
  return `${cat}${mask}`;
}

function hasAnyBinding(row: Api.GovernanceStandard.StdDataElement) {
  return Boolean(
    (row.valueDomainType && row.valueDomainType !== 'NONE') ||
    row.normFlag === '1' ||
    row.classificationRuleId ||
    row.defaultSensitivityCategory
  );
}

function handleDrawerSaved() {
  loadList();
  emit('changed');
}

defineExpose({ reload: loadList, openCreate });

onMounted(() => {
  loadDocuments();
  loadList();
});
</script>

<template>
  <div class="flex flex-col gap-12px">
    <!-- 统一双层工具栏卡片（严格 CSS 网格，彻底杜绝筛选栏折行错位） -->
    <div
      class="rounded-8px border border-slate-200/80 bg-slate-50/70 px-12px py-10px dark:border-slate-700/70 dark:bg-slate-800/40"
    >
      <!-- 第一行：搜索与多维条件筛选（支持 24 部 GA/T 543 标准按册筛选） -->
      <div
        class="grid grid-cols-1 items-center gap-10px md:grid-cols-3 lg:grid-cols-[minmax(190px,1.7fr)_minmax(175px,1.4fr)_102px_122px_108px_auto]"
      >
        <div>
          <NInput
            v-model:value="keyword"
            placeholder="搜索 DE 编号 / 旧5位码 / 中文名 / 标识符..."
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
            v-model:value="statusFilter"
            :options="statusOptions"
            placeholder="状态"
            clearable
            size="small"
            class="w-full"
            @update:value="handleSearch"
          />
        </div>
        <div>
          <NSelect
            v-model:value="dataTypeFilter"
            :options="GA_DATA_TYPE_OPTIONS"
            placeholder="数据类型"
            clearable
            size="small"
            class="w-full"
            @update:value="handleSearch"
          />
        </div>
        <div>
          <NSelect
            v-model:value="repTermFilter"
            :options="GA_REP_TERM_OPTIONS"
            placeholder="表示词"
            clearable
            size="small"
            class="w-full"
            @update:value="handleSearch"
          />
        </div>
        <div class="flex items-center justify-end gap-6px">
          <NButton v-if="hasActiveFilter" size="small" quaternary @click="resetFilters">重置</NButton>
          <NButton size="small" type="primary" secondary @click="handleSearch">查询</NButton>
        </div>
      </div>

      <!-- 第二行：左（严格互斥状态分布 + 独立治理覆盖率），右（快捷筛选 + 主创建按钮） -->
      <div
        class="mt-10px flex flex-wrap items-center justify-between gap-10px border-t border-slate-200/70 pt-10px dark:border-slate-700/70"
      >
        <div class="flex flex-wrap items-center gap-10px text-12px text-slate-500 dark:text-slate-400">
          <!-- 维度一：生命周期分布（各分项严格互斥且之和恒等于总数） -->
          <div class="flex flex-wrap items-center gap-8px">
            <span>
              共
              <b class="mx-2px text-slate-800 tabular-nums dark:text-slate-100">{{ summaryStats.total }}</b>
              项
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

          <!-- 维度二：治理配置覆盖（独立属性占比，不参与状态相加） -->
          <template v-if="summaryStats.total > 0">
            <span class="hidden h-12px w-1px bg-slate-200 sm:inline-block dark:bg-slate-700" />
            <div class="flex flex-wrap items-center gap-8px">
              <span class="text-slate-400 dark:text-slate-500">治理覆盖：</span>
              <span>
                关联码表
                <span class="ml-3px font-medium text-slate-700 tabular-nums dark:text-slate-200">
                  {{ summaryStats.withCodeSet }}/{{ summaryStats.total }}
                </span>
              </span>
              <span class="text-slate-300 dark:text-slate-600">·</span>
              <span>
                安全分级
                <span class="ml-3px font-medium text-slate-700 tabular-nums dark:text-slate-200">
                  {{ summaryStats.withSecurity }}/{{ summaryStats.total }}
                </span>
              </span>
            </div>
          </template>
        </div>

        <div class="flex flex-wrap items-center gap-12px">
          <NCheckbox v-model:checked="onlySecurity" class="whitespace-nowrap" @update:checked="handleSearch">
            仅看已配安全分级
          </NCheckbox>
          <span class="hidden h-14px w-1px bg-slate-200 sm:inline-block dark:bg-slate-700" />
          <NButton size="small" type="primary" @click="openCreate">+ 注册数据元</NButton>
        </div>
      </div>
    </div>

    <!-- 圆角边框数据元清单表 -->
    <NSpin :show="loading">
      <div class="overflow-x-auto rounded-8px border border-slate-200 dark:border-slate-700">
        <NTable size="small" :bordered="false" :single-line="false">
          <thead>
            <tr>
              <th class="w-54px text-center">序号</th>
              <th class="w-136px">内部标识符</th>
              <th>中文名称 / 语义结构</th>
              <th class="w-145px">表示词与类型格式</th>
              <th class="w-265px">可执行治理绑定</th>
              <th class="w-108px">
                <div class="inline-flex items-center gap-4px">
                  <span>版本</span>
                  <NTooltip trigger="hover" :style="{ maxWidth: '300px' }">
                    <template #trigger>
                      <span
                        class="inline-flex h-14px w-14px cursor-help items-center justify-center rounded-full border border-slate-300 font-normal text-10px text-slate-400 dark:border-slate-600"
                      >
                        ?
                      </span>
                    </template>
                    <div class="text-12px leading-relaxed">
                      <div class="mb-4px font-semibold">GA/DSJ 201 版本规范：Vm.n.(x)</div>
                      <div>· m（主版本）：核心必选属性变更时递增</div>
                      <div>· n（次版本）：描述类非必选属性修订时递增</div>
                      <div>· (x)（括号后缀）：仅绑定标准代码集时显示，代表当前引用码表版本，码表升版时自动级联更新</div>
                    </div>
                  </NTooltip>
                </div>
              </th>
              <th class="w-148px">状态与审批</th>
              <th class="w-156px">操作</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="(row, idx) in list" :key="String(row.deId)">
              <td class="text-center font-mono text-12px text-slate-400 tabular-nums">
                {{ (pageNum - 1) * pageSize + idx + 1 }}
              </td>
              <td>
                <div class="font-mono font-semibold text-13px text-primary">{{ row.internalId }}</div>
                <div
                  v-if="row.legacyId && row.legacyId !== row.internalId"
                  class="mt-2px font-mono text-11px text-slate-400"
                >
                  旧 {{ row.legacyId }}
                </div>
                <div v-if="row.normFlag === '1' && row.normCode" class="mt-3px">
                  <NTag size="tiny" type="warning" :bordered="false" class="font-mono">倒序 {{ row.normCode }}</NTag>
                </div>
              </td>
              <td>
                <div class="flex flex-wrap items-center gap-6px">
                  <span class="font-semibold text-13px text-slate-800 dark:text-slate-100">{{ row.cnName }}</span>
                  <span
                    class="rounded bg-slate-100 px-5px py-1px font-mono text-11px text-slate-600 dark:bg-slate-800 dark:text-slate-300"
                  >
                    {{ row.identifier }}
                  </span>
                </div>
                <div class="mt-3px text-11px text-slate-400">
                  <span>{{ row.cnPinyin || '-' }}</span>
                  <span class="mx-4px">·</span>
                  <span>对象：{{ row.objectClass || '-' }}</span>
                  <span class="mx-4px">/</span>
                  <span>特性：{{ row.propertyTerm || '-' }}</span>
                </div>
              </td>
              <td>
                <div class="font-medium text-12px text-slate-700 dark:text-slate-200">{{ row.repTerm }}</div>
                <div class="mt-2px font-mono text-11px text-slate-500">
                  {{ row.dataType }} · {{ row.dataFormat }}{{ row.unit ? ` (${row.unit})` : '' }}
                </div>
              </td>
              <td>
                <div v-if="hasAnyBinding(row)" class="flex flex-wrap gap-4px">
                  <NTag
                    v-if="row.valueDomainType === 'CODE_SET' && row.codeSetId"
                    size="tiny"
                    type="info"
                    :bordered="false"
                  >
                    码表{{ row.dictVer ? ` V${row.dictVer}` : '' }}
                  </NTag>
                  <NTag v-else-if="row.valueDomainType && row.valueDomainType !== 'NONE'" size="tiny" :bordered="false">
                    {{ VALUE_DOMAIN_LABEL_MAP[row.valueDomainType] || row.valueDomainType }}
                  </NTag>
                  <NTag v-if="row.normFlag === '1'" size="tiny" type="warning" :bordered="false">
                    归一化 · {{ row.normRuleType }}
                  </NTag>
                  <NTag
                    v-if="row.classificationRuleId || row.defaultSensitivityCategory"
                    size="tiny"
                    type="error"
                    :bordered="false"
                  >
                    {{ formatSecurityBadge(row) }}
                  </NTag>
                </div>
                <span v-else class="text-11px text-slate-400">未配置绑定</span>
              </td>
              <td class="font-mono text-12px text-slate-600 dark:text-slate-300">
                <NTooltip trigger="hover">
                  <template #trigger>
                    <span class="cursor-help border-b border-dashed border-slate-300 dark:border-slate-600">
                      V{{ formatDeVersion(row) }}
                    </span>
                  </template>
                  <div class="text-12px leading-relaxed">
                    <div>数据元自身版本：V{{ row.majorVer ?? 1 }}.{{ row.minorVer ?? 0 }}</div>
                    <div v-if="row.dictVer">引用标准代码集版本：V{{ row.dictVer }}（码表升版将自动级联更新）</div>
                    <div v-else>未绑定标准代码集，无 (x) 码表版本后缀</div>
                  </div>
                </NTooltip>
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
                      @click="handleSubmitApproval(row)"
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
                    <NPopconfirm v-if="row.status !== '标准'" @positive-click="handleDelete(row.deId)">
                      <template #trigger>
                        <NButton size="tiny" quaternary type="error">删除</NButton>
                      </template>
                      确认删除数据元 {{ row.cnName }}？
                    </NPopconfirm>
                  </template>
                </NSpace>
              </td>
            </tr>
          </tbody>
        </NTable>
        <NEmpty v-if="!loading && list.length === 0" description="暂无符合条件的数据元" class="py-32px" />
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

    <DeFormDrawer v-model:show="drawerShow" :de-id="editingDeId" @saved="handleDrawerSaved" />

    <NModal v-model:show="deprecateShow" preset="card" title="发起 GA/T 541 数据元废止审批" class="w-520px">
      <div class="flex flex-col gap-10px">
        <div class="text-13px">
          目标数据元：
          <b>{{ deprecateTarget?.internalId }} · {{ deprecateTarget?.cnName }}</b>
        </div>
        <NFormItem label="可选替代数据元（自动写入 Replace-of 关系）" :show-feedback="false">
          <NSelect
            v-model:value="replaceTargetId"
            :options="replaceOptions"
            :loading="replaceLoading"
            remote
            clearable
            filterable
            placeholder="输入编号或中文名搜索替代标准数据元..."
            size="small"
            class="w-full"
            @search="searchReplaceOptions"
          />
        </NFormItem>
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
