<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { fetchDeleteStdDocument, fetchSaveStdDocument, fetchStdDocuments } from '@/service/api/governance';
import { useAuth } from '@/hooks/business/auth';

defineOptions({ name: 'StdDocumentPanel' });

const emit = defineEmits<{ (e: 'changed'): void }>();

const { hasAuth } = useAuth();
const canEditDoc = computed(() => hasAuth(['governance:standard:add', 'governance:standard:edit']));
const canRemoveDoc = computed(() => hasAuth('governance:standard:remove'));

const loading = ref(false);
const saving = ref(false);
const keyword = ref('');
const searchFocused = ref(false);
const docTypeFilter = ref<string>('');
const pageNum = ref(1);
const pageSize = ref(15);
const docs = ref<Api.GovernanceStandard.StdDocument[]>([]);
let searchTimer: ReturnType<typeof setTimeout> | null = null;

const modalShow = ref(false);
const form = ref<Partial<Api.GovernanceStandard.StdDocument>>({});
const submitAttempted = ref(false);
const serverError = ref('');
const docCodeInputRef = ref<{ focus?: () => void } | null>(null);
const docNameInputRef = ref<{ focus?: () => void } | null>(null);

const docTypeOptions = [
  { label: '国家标准 (GB)', value: 'GB' },
  { label: '公安行业标准 (GA)', value: 'GA' },
  { label: '政法专标 (ZFW)', value: 'ZFW' },
  { label: '地方标准 (DB)', value: 'DB' },
  { label: '团体标准 (TB)', value: 'TB' },
  { label: '平台扩展 (EXT)', value: 'EXT' }
];

const docTypeTabs = [
  { label: '全部', value: '' },
  { label: '国标 GB', value: 'GB' },
  { label: '公安行标 GA', value: 'GA' },
  { label: '政法专标 ZFW', value: 'ZFW' },
  { label: '地方标准 DB', value: 'DB' },
  { label: '团体标准 TB', value: 'TB' },
  { label: '平台扩展 EXT', value: 'EXT' }
];

const statusOptions = [
  { label: '现行有效', value: 'ACTIVE' },
  { label: '编制中', value: 'DRAFT' },
  { label: '已废止', value: 'DEPRECATED' }
];

const docTypeLabelMap: Record<string, string> = {
  GB: '国标',
  GA: '行标',
  ZFW: '政法',
  DB: '地标',
  TB: '团标',
  EXT: '扩展'
};

const docTypeCounts = computed<Record<string, number>>(() => {
  const map: Record<string, number> = { '': docs.value.length };
  for (const d of docs.value) {
    const t = d.docType || '';
    map[t] = (map[t] || 0) + 1;
  }
  return map;
});

const filteredDocs = computed(() => {
  if (!docTypeFilter.value) return docs.value;
  return docs.value.filter(d => d.docType === docTypeFilter.value);
});

const pagedDocs = computed(() => {
  const start = (pageNum.value - 1) * pageSize.value;
  return filteredDocs.value.slice(start, start + pageSize.value);
});

const isEditMode = computed(() => Boolean(form.value.docId));

const publishDateValue = computed<string | null>({
  get: () => (form.value.publishDate ? String(form.value.publishDate) : null),
  set: val => {
    form.value.publishDate = val || '';
  }
});

const effectiveDateValue = computed<string | null>({
  get: () => (form.value.effectiveDate ? String(form.value.effectiveDate) : null),
  set: val => {
    form.value.effectiveDate = val || '';
  }
});

watch(docTypeFilter, () => {
  pageNum.value = 1;
});

const liveDupDoc = computed(() => {
  const code = String(form.value.docCode ?? '').trim();
  if (!code) return null;
  return (
    docs.value.find(
      d => String(d.docCode ?? '').trim() === code && String(d.docId ?? '') !== String(form.value.docId ?? '')
    ) || null
  );
});

const docCodeError = computed(() => {
  const code = String(form.value.docCode ?? '').trim();
  if (liveDupDoc.value) {
    return `标准文号「${code}」已存在（${liveDupDoc.value.docName}），请勿重复登记`;
  }
  if (submitAttempted.value && !code) return '请填写标准文号编码';
  return '';
});

const docNameError = computed(() => {
  if (submitAttempted.value && !String(form.value.docName ?? '').trim()) {
    return '请填写标准文档全称';
  }
  return '';
});

const formBannerError = computed(() => docCodeError.value || docNameError.value || serverError.value);

watch(
  () => [form.value.docCode, form.value.docName],
  () => {
    serverError.value = '';
  }
);

function handleKeywordInput() {
  if (searchTimer) clearTimeout(searchTimer);
  searchTimer = setTimeout(() => {
    pageNum.value = 1;
    loadDocs();
  }, 260);
}

function handleClearKeyword() {
  if (searchTimer) clearTimeout(searchTimer);
  keyword.value = '';
  pageNum.value = 1;
  loadDocs();
}

async function loadDocs() {
  if (searchTimer) clearTimeout(searchTimer);
  loading.value = true;
  try {
    const { data, error } = await fetchStdDocuments({ keyword: keyword.value.trim() || undefined });
    if (!error && data) {
      docs.value = data;
    }
  } finally {
    loading.value = false;
  }
}

function openCreate() {
  submitAttempted.value = false;
  serverError.value = '';
  form.value = {
    docCode: '',
    docName: '',
    docType: docTypeFilter.value || 'GA',
    publishOrg: '中华人民共和国公安部',
    publishDate: '',
    effectiveDate: '',
    status: 'ACTIVE',
    summary: '',
    remark: ''
  };
  modalShow.value = true;
}

function openEdit(row: Api.GovernanceStandard.StdDocument) {
  submitAttempted.value = false;
  serverError.value = '';
  form.value = { ...row };
  modalShow.value = true;
}

async function handleSave() {
  submitAttempted.value = true;
  serverError.value = '';
  if (docCodeError.value) {
    window.$message?.error(docCodeError.value, { duration: 4500, closable: true });
    docCodeInputRef.value?.focus?.();
    return;
  }
  if (docNameError.value) {
    window.$message?.warning(docNameError.value, { duration: 4000, closable: true });
    docNameInputRef.value?.focus?.();
    return;
  }
  saving.value = true;
  try {
    const { error } = await fetchSaveStdDocument(form.value);
    if (error) {
      serverError.value = (error as any)?.response?.data?.msg || (error as any)?.message || '保存标准文档失败';
      return;
    }
    window.$message?.success(isEditMode.value ? '标准文档已更新' : '标准文档已登记');
    modalShow.value = false;
    await loadDocs();
    emit('changed');
  } finally {
    saving.value = false;
  }
}

async function handleDelete(docId: CommonType.IdType) {
  const { error } = await fetchDeleteStdDocument(docId);
  if (!error) {
    window.$message?.success('已删除标准文档');
    await loadDocs();
    emit('changed');
  }
}

defineExpose({ reload: loadDocs, openCreate });

onMounted(loadDocs);

onBeforeUnmount(() => {
  if (searchTimer) clearTimeout(searchTimer);
});
</script>

<template>
  <section class="doc-panel shrink-0 overflow-hidden">
    <!-- 顶部标题 + 内嵌即时搜索 + 克制新增按钮 -->
    <header class="doc-header flex flex-wrap items-center justify-between gap-10px px-16px py-11px">
      <div class="flex flex-wrap items-center gap-8px">
        <h2 class="m-0 text-15px text-slate-900 font-600 leading-22px dark:text-slate-100">权威标准文档库</h2>
        <span class="doc-count-pill tabular-nums">{{ filteredDocs.length }} 份</span>
      </div>

      <div class="flex flex-wrap items-center gap-8px">
        <div class="doc-search-field" :class="{ 'is-focused': searchFocused }">
          <icon-carbon-search class="doc-muted shrink-0 text-14px" />
          <input
            v-model="keyword"
            type="text"
            class="doc-search-input"
            placeholder="搜索标准文号或文档名称…"
            aria-label="搜索标准文号或文档名称"
            @focus="searchFocused = true"
            @blur="searchFocused = false"
            @input="handleKeywordInput"
            @keyup.enter="loadDocs"
          />
          <button
            v-if="keyword"
            type="button"
            class="doc-focusable doc-muted inline-flex shrink-0 cursor-pointer items-center justify-center rd-full border-0 bg-transparent p-2px transition-colors hover:bg-slate-200/80 hover:text-slate-800 dark:hover:bg-white/12 dark:hover:text-slate-100"
            aria-label="清空搜索"
            @click="handleClearKeyword"
          >
            <icon-carbon-close class="text-12px" />
          </button>
        </div>

        <button v-if="canEditDoc" type="button" class="doc-action-btn doc-focusable" @click="openCreate">
          <icon-carbon-add class="text-15px text-primary" />
          <span>新增标准文档</span>
        </button>
      </div>
    </header>

    <!-- 标准级别范围筛选条（带实时分类计数，键盘可达） -->
    <div
      class="doc-scope-bar flex flex-wrap items-center gap-6px px-16px py-9px"
      role="group"
      aria-label="标准级别筛选"
    >
      <button
        v-for="tab in docTypeTabs"
        :key="tab.value"
        type="button"
        class="doc-scope-btn doc-focusable"
        :class="{ 'is-selected': docTypeFilter === tab.value }"
        :aria-pressed="docTypeFilter === tab.value"
        @click="docTypeFilter = tab.value"
      >
        <span>{{ tab.label }}</span>
        <span class="doc-scope-count tabular-nums">{{ docTypeCounts[tab.value] ?? 0 }}</span>
      </button>
    </div>

    <!-- 主表格与分页区 -->
    <div class="p-14px">
      <NSpin :show="loading">
        <div v-if="filteredDocs.length > 0" class="doc-table-wrap overflow-x-auto">
          <NTable size="small" striped :bordered="false" :single-line="false">
            <thead>
              <tr>
                <th class="w-54px text-center">#</th>
                <th class="w-190px">标准文号</th>
                <th>标准文档名称与适用范围</th>
                <th class="w-180px">发布机构</th>
                <th class="w-170px">发布 / 生效日期</th>
                <th class="w-102px text-center">状态</th>
                <th v-if="canEditDoc || canRemoveDoc" class="w-112px text-center">操作</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="(doc, idx) in pagedDocs" :key="String(doc.docId)">
                <td class="doc-muted text-center text-12px font-mono tabular-nums">
                  {{ (pageNum - 1) * pageSize + idx + 1 }}
                </td>
                <td>
                  <div class="flex items-center gap-6px">
                    <NTag size="tiny" type="primary" :bordered="false" class="shrink-0">
                      {{ docTypeLabelMap[doc.docType] || doc.docType }}
                    </NTag>
                    <span class="text-12.5px text-slate-900 font-600 font-mono tabular-nums dark:text-slate-100">
                      {{ doc.docCode }}
                    </span>
                  </div>
                </td>
                <td>
                  <div class="text-13px text-slate-900 font-500 dark:text-slate-100">{{ doc.docName }}</div>
                  <div v-if="doc.summary" class="doc-muted mt-3px text-12px leading-relaxed">
                    {{ doc.summary }}
                  </div>
                </td>
                <td class="text-12.5px text-slate-700 dark:text-slate-300">{{ doc.publishOrg || '—' }}</td>
                <td class="doc-muted text-12px font-mono tabular-nums">
                  <div>发布 {{ doc.publishDate || '—' }}</div>
                  <div class="mt-2px">生效 {{ doc.effectiveDate || '—' }}</div>
                </td>
                <td class="text-center">
                  <span
                    class="inline-flex items-center gap-5px rd-full px-8px py-2px text-12px font-500"
                    :class="
                      doc.status === 'ACTIVE'
                        ? 'bg-emerald-500/12 text-emerald-700 dark:bg-emerald-400/15 dark:text-emerald-300'
                        : doc.status === 'DRAFT'
                          ? 'bg-amber-500/12 text-amber-700 dark:bg-amber-400/15 dark:text-amber-300'
                          : 'bg-slate-200/75 text-[#5a6577] dark:bg-white/10 dark:text-slate-300'
                    "
                  >
                    <span
                      class="h-6px w-6px rd-full"
                      :class="
                        doc.status === 'ACTIVE'
                          ? 'bg-emerald-500'
                          : doc.status === 'DRAFT'
                            ? 'bg-amber-500'
                            : 'bg-slate-400'
                      "
                    />
                    <span>
                      {{ doc.status === 'ACTIVE' ? '现行有效' : doc.status === 'DRAFT' ? '编制中' : '已废止' }}
                    </span>
                  </span>
                </td>
                <td v-if="canEditDoc || canRemoveDoc" class="text-center">
                  <NSpace justify="center" :size="4">
                    <NButton v-if="canEditDoc" text size="tiny" type="primary" @click="openEdit(doc)">编辑</NButton>
                    <NDivider v-if="canEditDoc && canRemoveDoc" vertical />
                    <NPopconfirm v-if="canRemoveDoc" @positive-click="handleDelete(doc.docId)">
                      <template #trigger>
                        <NButton text size="tiny" type="error">删除</NButton>
                      </template>
                      确认删除标准文档「{{ doc.docCode }}」？（已被代码集或数据元引用时系统将自动拦截）
                    </NPopconfirm>
                  </NSpace>
                </td>
              </tr>
            </tbody>
          </NTable>
        </div>

        <div
          v-if="filteredDocs.length > 0"
          class="doc-muted mt-12px flex flex-wrap items-center justify-between gap-8px text-12px tabular-nums"
        >
          <span>
            显示第 {{ (pageNum - 1) * pageSize + 1 }}–{{ Math.min(pageNum * pageSize, filteredDocs.length) }} 份，共
            {{ filteredDocs.length }} 份
          </span>
          <NPagination
            v-model:page="pageNum"
            v-model:page-size="pageSize"
            :item-count="filteredDocs.length"
            :page-sizes="[15, 30, 50]"
            show-size-picker
            show-quick-jumper
            size="small"
            @update:page-size="pageNum = 1"
          />
        </div>

        <NEmpty v-else description="暂无匹配的标准文档" class="py-40px">
          <template v-if="canEditDoc" #extra>
            <NButton size="small" secondary @click="openCreate">+ 新增标准文档</NButton>
          </template>
        </NEmpty>
      </NSpin>
    </div>

    <!-- 标准文档登记 / 编辑弹窗 -->
    <NModal
      v-model:show="modalShow"
      preset="card"
      :title="isEditMode ? '编辑标准文档' : '新增标准文档'"
      class="w-640px"
    >
      <div class="flex flex-col gap-12px">
        <div
          v-if="formBannerError"
          role="alert"
          aria-live="assertive"
          class="rd-8px border border-rose-300 bg-rose-50 px-12px py-8px text-12px text-rose-700 font-medium dark:border-rose-700 dark:bg-rose-950/40 dark:text-rose-300"
        >
          {{ formBannerError }}
        </div>

        <div class="doc-modal-group grid grid-cols-2 gap-x-14px gap-y-4px">
          <NFormItem
            label="标准文号编码"
            required
            :validation-status="docCodeError ? 'error' : undefined"
            :feedback="docCodeError || undefined"
            :show-feedback="Boolean(docCodeError)"
          >
            <NInput
              ref="docCodeInputRef"
              v-model:value="form.docCode"
              :status="docCodeError ? 'error' : undefined"
              placeholder="如 GA/DSJ 201-2019"
              size="small"
            />
          </NFormItem>

          <NFormItem label="标准级别" :show-feedback="false">
            <NSelect v-model:value="form.docType" :options="docTypeOptions" size="small" />
          </NFormItem>

          <NFormItem
            label="标准文档全称"
            required
            class="col-span-2"
            :validation-status="docNameError ? 'error' : undefined"
            :feedback="docNameError || undefined"
            :show-feedback="Boolean(docNameError)"
          >
            <NInput
              ref="docNameInputRef"
              v-model:value="form.docName"
              :status="docNameError ? 'error' : undefined"
              placeholder="请输入权威标准文档名称"
              size="small"
            />
          </NFormItem>

          <NFormItem label="发布机构" :show-feedback="false">
            <NInput v-model:value="form.publishOrg" placeholder="如 中华人民共和国公安部" size="small" />
          </NFormItem>

          <NFormItem label="实施状态" :show-feedback="false">
            <NSelect v-model:value="form.status" :options="statusOptions" size="small" />
          </NFormItem>

          <NFormItem label="发布日期" :show-feedback="false">
            <NDatePicker
              v-model:formatted-value="publishDateValue"
              type="date"
              value-format="yyyy-MM-dd"
              clearable
              placeholder="选择发布日期"
              size="small"
              class="w-full"
            />
          </NFormItem>

          <NFormItem label="生效日期" :show-feedback="false">
            <NDatePicker
              v-model:formatted-value="effectiveDateValue"
              type="date"
              value-format="yyyy-MM-dd"
              clearable
              placeholder="选择生效日期"
              size="small"
              class="w-full"
            />
          </NFormItem>

          <NFormItem label="适用范围摘要" class="col-span-2" :show-feedback="false">
            <NInput
              v-model:value="form.summary"
              type="textarea"
              :rows="2"
              size="small"
              placeholder="简要说明该标准适用的业务领域与核心规范内容"
            />
          </NFormItem>
        </div>
      </div>

      <template #footer>
        <div class="w-full flex justify-end gap-8px">
          <NButton size="small" @click="modalShow = false">取消</NButton>
          <NButton size="small" type="primary" :loading="saving" @click="handleSave">
            {{ isEditMode ? '保存修改' : '确认新增' }}
          </NButton>
        </div>
      </template>
    </NModal>
  </section>
</template>

<style scoped>
.doc-panel {
  background-color: #ffffff;
  border: 1px solid rgba(15, 23, 42, 0.09);
  border-radius: 12px;
  box-shadow: 0 1px 3px rgba(15, 23, 42, 0.04);
}

.dark .doc-panel {
  background-color: #1c1c1e;
  border-color: rgba(255, 255, 255, 0.1);
  box-shadow: 0 2px 8px rgba(0, 0, 0, 0.28);
}

.doc-header {
  border-bottom: 1px solid rgba(15, 23, 42, 0.08);
}

.dark .doc-header {
  border-bottom-color: rgba(255, 255, 255, 0.09);
}

.doc-scope-bar {
  background-color: #fafbfd;
  border-bottom: 1px solid rgba(15, 23, 42, 0.07);
}

.dark .doc-scope-bar {
  background-color: #18181b;
  border-bottom-color: rgba(255, 255, 255, 0.08);
}

.doc-muted {
  color: #5a6577;
}

.dark .doc-muted {
  color: #94a3b8;
}

.doc-count-pill {
  display: inline-flex;
  align-items: center;
  padding: 2px 9px;
  border-radius: 999px;
  background-color: #f1f5f9;
  color: #475569;
  font-size: 12px;
  font-weight: 500;
}

.dark .doc-count-pill {
  background-color: rgba(255, 255, 255, 0.08);
  color: #cbd5e1;
}

.doc-search-field {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 30px;
  width: 236px;
  padding: 0 9px;
  border-radius: 8px;
  background-color: #f1f5f9;
  border: 1px solid transparent;
  transition:
    width 0.18s ease,
    background-color 0.16s ease,
    border-color 0.16s ease,
    box-shadow 0.16s ease;
}

.dark .doc-search-field {
  background-color: rgba(255, 255, 255, 0.075);
}

.doc-search-field.is-focused {
  width: 264px;
  background-color: #ffffff;
  border-color: rgb(var(--primary-color));
  box-shadow: 0 0 0 3px rgb(var(--primary-color) / 0.14);
}

.dark .doc-search-field.is-focused {
  background-color: #242428;
  border-color: rgb(var(--primary-color));
  box-shadow: 0 0 0 3px rgb(var(--primary-color) / 0.24);
}

.doc-search-input {
  flex: 1;
  min-width: 0;
  height: 28px;
  border: 0;
  outline: none;
  background: transparent;
  color: #0f172a;
  font-size: 12.5px;
}

.doc-search-input::placeholder {
  color: #5a6577;
}

.dark .doc-search-input {
  color: #f1f5f9;
}

.dark .doc-search-input::placeholder {
  color: #94a3b8;
}

.doc-action-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 5px;
  height: 30px;
  padding: 0 11px;
  border-radius: 8px;
  border: 1px solid rgba(15, 23, 42, 0.11);
  background-color: #ffffff;
  color: #334155;
  font-size: 12.5px;
  font-weight: 500;
  white-space: nowrap;
  cursor: pointer;
  box-shadow: 0 1px 1.5px rgba(15, 23, 42, 0.04);
  transition:
    background-color 0.15s ease,
    border-color 0.15s ease,
    color 0.15s ease;
}

.doc-action-btn:hover {
  background-color: #f8fafc;
  border-color: rgba(15, 23, 42, 0.18);
  color: #0f172a;
}

.dark .doc-action-btn {
  border-color: rgba(255, 255, 255, 0.12);
  background-color: rgba(255, 255, 255, 0.06);
  color: #cbd5e1;
  box-shadow: none;
}

.dark .doc-action-btn:hover {
  background-color: rgba(255, 255, 255, 0.11);
  border-color: rgba(255, 255, 255, 0.2);
  color: #ffffff;
}

.doc-scope-btn {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  height: 28px;
  padding: 0 10px;
  border-radius: 7px;
  border: 1px solid transparent;
  background: transparent;
  color: #475569;
  font-size: 12.5px;
  font-weight: 500;
  cursor: pointer;
  transition:
    background-color 0.15s ease,
    border-color 0.15s ease,
    color 0.15s ease,
    box-shadow 0.15s ease;
}

.dark .doc-scope-btn {
  color: #b0bac9;
}

.doc-scope-btn:hover:not(.is-selected) {
  background-color: rgba(15, 23, 42, 0.05);
  color: #0f172a;
}

.dark .doc-scope-btn:hover:not(.is-selected) {
  background-color: rgba(255, 255, 255, 0.07);
  color: #f8fafc;
}

.doc-scope-btn.is-selected {
  background-color: #ffffff;
  border-color: rgba(15, 23, 42, 0.1);
  color: rgb(var(--primary-color));
  font-weight: 600;
  box-shadow: 0 1px 2px rgba(15, 23, 42, 0.07);
}

.dark .doc-scope-btn.is-selected {
  background-color: #2c2c30;
  border-color: rgba(255, 255, 255, 0.12);
  color: #93c5fd;
  box-shadow: 0 1px 2px rgba(0, 0, 0, 0.3);
}

.doc-scope-count {
  font-size: 11.5px;
  color: #5a6577;
  font-weight: 400;
}

.dark .doc-scope-count {
  color: #94a3b8;
}

.doc-scope-btn.is-selected .doc-scope-count {
  color: inherit;
  opacity: 0.85;
}

.doc-table-wrap {
  border-radius: 8px;
  border: 1px solid rgba(15, 23, 42, 0.09);
}

.dark .doc-table-wrap {
  border-color: rgba(255, 255, 255, 0.1);
}

.doc-modal-group {
  padding: 14px 16px 8px;
  border-radius: 10px;
  background-color: #fafbfd;
  border: 1px solid rgba(15, 23, 42, 0.08);
}

.dark .doc-modal-group {
  background-color: rgba(255, 255, 255, 0.03);
  border-color: rgba(255, 255, 255, 0.08);
}

.doc-focusable:focus-visible {
  outline: 2px solid rgb(var(--primary-color));
  outline-offset: 2px;
}

@media (prefers-reduced-motion: reduce) {
  .doc-search-field,
  .doc-action-btn,
  .doc-scope-btn {
    transition: none !important;
  }
}
</style>
