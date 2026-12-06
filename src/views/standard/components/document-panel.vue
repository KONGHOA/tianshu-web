<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue';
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
const docTypeFilter = ref<string>('');
const pageNum = ref(1);
const pageSize = ref(15);
const docs = ref<Api.GovernanceStandard.StdDocument[]>([]);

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
  { label: '全部依据', value: '' },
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

const filteredDocs = computed(() => {
  if (!docTypeFilter.value) return docs.value;
  return docs.value.filter(d => d.docType === docTypeFilter.value);
});

const pagedDocs = computed(() => {
  const start = (pageNum.value - 1) * pageSize.value;
  return filteredDocs.value.slice(start, start + pageSize.value);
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

async function loadDocs() {
  loading.value = true;
  try {
    const { data, error } = await fetchStdDocuments({ keyword: keyword.value || undefined });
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
      serverError.value = (error as any)?.response?.data?.msg || (error as any)?.message || '保存标准依据文档失败';
      return;
    }
    window.$message?.success('标准依据文档已保存');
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
    window.$message?.success('已删除标准依据文档');
    await loadDocs();
    emit('changed');
  }
}

defineExpose({ reload: loadDocs, openCreate });

onMounted(loadDocs);
</script>

<template>
  <NCard size="small" :bordered="false" class="card-wrapper" content-class="!p-14px">
    <div class="mb-12px flex flex-wrap items-center justify-between gap-10px">
      <div class="flex flex-wrap items-center gap-8px">
        <span class="font-semibold text-14px">标准依据文档库（国标 / 公安行标 / 政法专标）</span>
        <NTag size="small" type="info" :bordered="false">共 {{ filteredDocs.length }} 份</NTag>
      </div>
      <div class="flex flex-wrap items-center gap-8px">
        <NInput
          v-model:value="keyword"
          placeholder="搜索标准文号或文档名称..."
          clearable
          size="small"
          class="w-240px"
          @keyup.enter="loadDocs"
          @clear="loadDocs"
        />
        <NButton size="small" @click="loadDocs">查询</NButton>
        <NButton v-if="canEditDoc" size="small" type="primary" @click="openCreate">+ 新增标准依据</NButton>
      </div>
    </div>

    <div class="mb-12px flex flex-wrap items-center gap-6px">
      <NTag
        v-for="tab in docTypeTabs"
        :key="tab.value"
        size="small"
        class="cursor-pointer"
        :type="docTypeFilter === tab.value ? 'primary' : 'default'"
        :bordered="docTypeFilter !== tab.value"
        @click="docTypeFilter = tab.value"
      >
        {{ tab.label }}
      </NTag>
    </div>

    <NSpin :show="loading">
      <div
        v-if="filteredDocs.length > 0"
        class="overflow-x-auto rounded-8px border border-slate-200 dark:border-slate-700"
      >
        <NTable size="small" :bordered="false" :single-line="false">
          <thead>
            <tr>
              <th class="w-54px text-center">序号</th>
              <th class="w-80px">级别</th>
              <th class="w-180px">标准文号</th>
              <th>标准文档名称与适用范围</th>
              <th class="w-170px">发布机构</th>
              <th class="w-165px">发布 / 生效日期</th>
              <th class="w-80px">状态</th>
              <th v-if="canEditDoc || canRemoveDoc" class="w-110px">操作</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="(doc, idx) in pagedDocs" :key="String(doc.docId)">
              <td class="text-center font-mono text-12px text-slate-400 tabular-nums">
                {{ (pageNum - 1) * pageSize + idx + 1 }}
              </td>
              <td>
                <NTag size="small" type="primary" :bordered="false">{{ doc.docType }}</NTag>
              </td>
              <td class="font-mono font-semibold text-12px">{{ doc.docCode }}</td>
              <td>
                <div class="font-medium text-13px">{{ doc.docName }}</div>
                <div v-if="doc.summary" class="mt-2px text-11px text-slate-500 dark:text-slate-400">
                  {{ doc.summary }}
                </div>
              </td>
              <td class="text-12px text-slate-600 dark:text-slate-300">{{ doc.publishOrg || '-' }}</td>
              <td class="font-mono text-11px text-slate-500">
                <div>发布：{{ doc.publishDate || '-' }}</div>
                <div>生效：{{ doc.effectiveDate || '-' }}</div>
              </td>
              <td>
                <NTag size="tiny" :type="doc.status === 'ACTIVE' ? 'success' : 'default'">
                  {{ doc.status === 'ACTIVE' ? '现行有效' : doc.status === 'DRAFT' ? '编制中' : '已废止' }}
                </NTag>
              </td>
              <td v-if="canEditDoc || canRemoveDoc">
                <NSpace size="small">
                  <NButton v-if="canEditDoc" size="tiny" quaternary type="primary" @click="openEdit(doc)">编辑</NButton>
                  <NPopconfirm v-if="canRemoveDoc" @positive-click="handleDelete(doc.docId)">
                    <template #trigger>
                      <NButton size="tiny" quaternary type="error">删除</NButton>
                    </template>
                    确认删除该标准依据文档？（已被代码集或数据元引用时系统将自动拦截）
                  </NPopconfirm>
                </NSpace>
              </td>
            </tr>
          </tbody>
        </NTable>
      </div>
      <div
        v-if="filteredDocs.length > 0"
        class="mt-12px flex flex-wrap items-center justify-between gap-8px text-12px text-slate-500"
      >
        <span>
          显示第
          <b class="mx-2px text-slate-700 tabular-nums dark:text-slate-200">{{ (pageNum - 1) * pageSize + 1 }}</b>
          -
          <b class="mx-2px text-slate-700 tabular-nums dark:text-slate-200">
            {{ Math.min(pageNum * pageSize, filteredDocs.length) }}
          </b>
          份，共
          <b class="mx-2px text-slate-700 tabular-nums dark:text-slate-200">{{ filteredDocs.length }}</b>
          份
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
      <NEmpty v-else description="暂无匹配的标准依据文档" class="py-32px" />
    </NSpin>

    <!-- 标准依据文档维护弹窗 -->
    <NModal v-model:show="modalShow" preset="card" title="维护标准依据文档" class="w-640px">
      <div class="flex-col gap-10px">
        <div
          v-if="formBannerError"
          role="alert"
          aria-live="assertive"
          class="rounded-6px border border-rose-300 bg-rose-50 px-12px py-8px text-12px font-medium text-rose-700 dark:border-rose-700 dark:bg-rose-950/40 dark:text-rose-300"
        >
          {{ formBannerError }}
        </div>
        <div class="grid grid-cols-2 gap-10px">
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
          <NFormItem label="状态" :show-feedback="false">
            <NSelect v-model:value="form.status" :options="statusOptions" size="small" />
          </NFormItem>
          <NFormItem label="发布日期" :show-feedback="false">
            <NInput v-model:value="form.publishDate" placeholder="YYYY-MM-DD" size="small" />
          </NFormItem>
          <NFormItem label="生效日期" :show-feedback="false">
            <NInput v-model:value="form.effectiveDate" placeholder="YYYY-MM-DD" size="small" />
          </NFormItem>
          <NFormItem label="适用范围摘要" class="col-span-2" :show-feedback="false">
            <NInput v-model:value="form.summary" type="textarea" :rows="2" size="small" />
          </NFormItem>
        </div>
      </div>
      <template #footer>
        <NSpace justify="end">
          <NButton size="small" @click="modalShow = false">取消</NButton>
          <NButton size="small" type="primary" :loading="saving" @click="handleSave">保存</NButton>
        </NSpace>
      </template>
    </NModal>
  </NCard>
</template>
