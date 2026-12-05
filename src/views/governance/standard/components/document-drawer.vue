<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { fetchDeleteStdDocument, fetchSaveStdDocument, fetchStdDocuments } from '@/service/api/governance';
import { useAuth } from '@/hooks/business/auth';

defineOptions({ name: 'StdDocumentDrawer' });

const show = defineModel<boolean>('show', { default: false });
const emit = defineEmits<{ (e: 'changed'): void }>();
const { hasAuth } = useAuth();
const canEditDoc = computed(() => hasAuth(['governance:standard:add', 'governance:standard:edit']));
const canRemoveDoc = computed(() => hasAuth('governance:standard:remove'));

const loading = ref(false);
const saving = ref(false);
const keyword = ref('');
const docs = ref<Api.GovernanceStandard.StdDocument[]>([]);
const editing = ref(false);
const form = ref<Partial<Api.GovernanceStandard.StdDocument>>({});

const docTypeOptions = [
  { label: '国家标准 (GB)', value: 'GB' },
  { label: '公安行业标准 (GA)', value: 'GA' },
  { label: '政法专标 (ZFW)', value: 'ZFW' },
  { label: '地方标准 (DB)', value: 'DB' },
  { label: '团体标准 (TB)', value: 'TB' },
  { label: '平台扩展 (EXT)', value: 'EXT' }
];

const statusOptions = [
  { label: '现行有效', value: 'ACTIVE' },
  { label: '编制中', value: 'DRAFT' },
  { label: '已废止', value: 'DEPRECATED' }
];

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
  form.value = {
    docCode: '',
    docName: '',
    docType: 'GA',
    publishOrg: '中华人民共和国公安部',
    publishDate: '',
    effectiveDate: '',
    status: 'ACTIVE',
    summary: '',
    remark: ''
  };
  editing.value = true;
}

function openEdit(row: Api.GovernanceStandard.StdDocument) {
  form.value = { ...row };
  editing.value = true;
}

async function handleSave() {
  if (!form.value.docCode?.trim() || !form.value.docName?.trim()) {
    window.$message?.warning('请填写标准文号编码和文档名称');
    return;
  }
  saving.value = true;
  try {
    const { error } = await fetchSaveStdDocument(form.value);
    if (!error) {
      window.$message?.success('标准依据文档已保存');
      editing.value = false;
      await loadDocs();
      emit('changed');
    }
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

watch(show, val => {
  if (val) {
    editing.value = false;
    loadDocs();
  }
});
</script>

<template>
  <NDrawer v-model:show="show" :width="760" placement="right">
    <NDrawerContent title="标准依据文档库（国标 / 公安行标 / 政法专标）" closable>
      <div class="flex-col-stretch gap-12px">
        <div class="flex items-center justify-between gap-8px">
          <NInput
            v-model:value="keyword"
            placeholder="搜索标准文号或文档名称..."
            clearable
            size="small"
            class="w-280px"
            @keyup.enter="loadDocs"
          />
          <NSpace>
            <NButton size="small" @click="loadDocs">查询</NButton>
            <NButton v-if="canEditDoc" size="small" type="primary" @click="openCreate">新增标准依据</NButton>
          </NSpace>
        </div>

        <NCard v-if="editing" size="small" title="编辑标准依据文档" class="border border-primary/30">
          <div class="grid grid-cols-2 gap-10px">
            <NFormItem label="标准文号编码" required :show-feedback="false">
              <NInput v-model:value="form.docCode" placeholder="如 GA/DSJ 201-2019" size="small" />
            </NFormItem>
            <NFormItem label="标准级别" :show-feedback="false">
              <NSelect v-model:value="form.docType" :options="docTypeOptions" size="small" />
            </NFormItem>
            <NFormItem label="标准文档全称" required class="col-span-2" :show-feedback="false">
              <NInput v-model:value="form.docName" placeholder="请输入权威标准文档名称" size="small" />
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
          <div class="mt-10px flex justify-end gap-8px">
            <NButton size="small" @click="editing = false">取消</NButton>
            <NButton size="small" type="primary" :loading="saving" @click="handleSave">保存</NButton>
          </div>
        </NCard>

        <NSpin :show="loading">
          <div class="flex-col gap-8px">
            <NCard v-for="doc in docs" :key="String(doc.docId)" size="small" hoverable>
              <div class="flex items-start justify-between gap-12px">
                <div class="min-w-0 flex-1">
                  <div class="flex flex-wrap items-center gap-8px">
                    <NTag size="small" type="primary" :bordered="false">{{ doc.docType }}</NTag>
                    <span class="font-mono font-semibold text-13px">{{ doc.docCode }}</span>
                    <span class="font-medium text-13px">{{ doc.docName }}</span>
                    <NTag size="tiny" :type="doc.status === 'ACTIVE' ? 'success' : 'default'">
                      {{ doc.status === 'ACTIVE' ? '现行有效' : doc.status }}
                    </NTag>
                  </div>
                  <div class="mt-4px text-12px text-slate-500">
                    {{ doc.publishOrg || '-' }} · 发布 {{ doc.publishDate || '-' }} · 生效
                    {{ doc.effectiveDate || '-' }}
                  </div>
                  <div v-if="doc.summary" class="mt-4px text-12px text-slate-600 dark:text-slate-300">
                    {{ doc.summary }}
                  </div>
                </div>
                <NSpace v-if="canEditDoc || canRemoveDoc" size="small">
                  <NButton v-if="canEditDoc" size="tiny" quaternary type="primary" @click="openEdit(doc)">编辑</NButton>
                  <NPopconfirm v-if="canRemoveDoc" @positive-click="handleDelete(doc.docId)">
                    <template #trigger>
                      <NButton size="tiny" quaternary type="error">删除</NButton>
                    </template>
                    确认删除该标准依据文档？（已被代码集或数据元引用时系统将自动拦截）
                  </NPopconfirm>
                </NSpace>
              </div>
            </NCard>
          </div>
        </NSpin>
      </div>
    </NDrawerContent>
  </NDrawer>
</template>
