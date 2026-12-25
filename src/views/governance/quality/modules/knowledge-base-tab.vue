<script setup lang="ts">
import { onMounted, ref } from 'vue';
import { fetchDeleteDqcKb, fetchGetDqcKbPage, fetchSaveDqcKb } from '@/service/api/governance';

defineOptions({ name: 'KnowledgeBaseTab' });

const props = defineProps<{
  canManage: boolean;
}>();

const dimLabels: Record<string, string> = {
  COMPLETENESS: '完整性',
  VALIDITY: '有效性',
  ACCURACY: '正确性',
  UNIQUENESS: '唯一性',
  TIMELINESS: '及时性',
  BUSINESS_LOGIC: '业务合理性'
};

const loading = ref(false);
const dimFilter = ref<string | null>(null);
const keyword = ref('');
const rows = ref<Api.GovernanceQuality.KnowledgeItem[]>([]);
const page = ref(1);
const total = ref(0);

const modalVisible = ref(false);
const saving = ref(false);
const form = ref<Api.GovernanceQuality.KnowledgeItem>({
  title: '',
  dimensionCode: 'VALIDITY',
  checkItemCode: 'FORMAT_VALIDITY',
  templateCode: '',
  problemDesc: '',
  rootCause: '',
  solutionGuide: ''
});

async function loadKb() {
  loading.value = true;
  try {
    const { data, error } = await fetchGetDqcKbPage({
      dimensionCode: dimFilter.value || undefined,
      keyword: keyword.value || undefined,
      pageNum: page.value,
      pageSize: 8
    });
    if (!error && data) {
      rows.value = data.rows || [];
      total.value = Number(data.total || 0);
    }
  } finally {
    loading.value = false;
  }
}

function openEdit(item?: Api.GovernanceQuality.KnowledgeItem) {
  if (item) {
    form.value = { ...item };
  } else {
    form.value = {
      title: '',
      dimensionCode: 'VALIDITY',
      checkItemCode: 'FORMAT_VALIDITY',
      templateCode: '',
      problemDesc: '',
      rootCause: '',
      solutionGuide: ''
    };
  }
  modalVisible.value = true;
}

async function handleSave() {
  if (!form.value.title?.trim() || !form.value.problemDesc?.trim() || !form.value.solutionGuide?.trim()) {
    window.$message?.warning('请完整填写标题、问题描述和解决方案');
    return;
  }
  saving.value = true;
  try {
    const { error } = await fetchSaveDqcKb(form.value);
    if (!error) {
      window.$message?.success('质量知识库条目保存成功');
      modalVisible.value = false;
      loadKb();
    }
  } finally {
    saving.value = false;
  }
}

async function handleDelete(kbId: CommonType.IdType) {
  const { error } = await fetchDeleteDqcKb(kbId);
  if (!error) {
    window.$message?.success('已删除知识条目');
    loadKb();
  }
}

onMounted(() => {
  loadKb();
});
</script>

<template>
  <NCard :bordered="false" class="rd-12px border border-slate-200/75 dark:border-white/8">
    <div class="mb-14px flex flex-wrap items-center justify-between gap-10px">
      <div class="flex items-center gap-8px">
        <NSelect
          v-model:value="dimFilter"
          size="small"
          clearable
          placeholder="筛选质量维度"
          :options="Object.entries(dimLabels).map(([value, label]) => ({ label, value }))"
          class="w-145px"
          @update:value="
            page = 1;
            loadKb();
          "
        />
        <NInput
          v-model:value="keyword"
          size="small"
          clearable
          placeholder="搜索问题现象/解决方案..."
          class="w-240px"
          @keyup.enter="
            page = 1;
            loadKb();
          "
        />
      </div>
      <NButton v-if="props.canManage" size="small" type="primary" @click="openEdit()">沉淀新案例</NButton>
    </div>

    <NSpin :show="loading">
      <NEmpty v-if="!rows.length" description="暂无匹配的质量知识案例" class="py-40px" />
      <NGrid v-else :x-gap="14" :y-gap="14" responsive="screen" item-responsive>
        <NGi v-for="item in rows" :key="String(item.kbId)" span="24 m:12">
          <div
            class="h-full flex flex-col justify-between gap-10px rd-10px border border-slate-200/80 p-14px dark:border-white/10"
          >
            <div>
              <div class="mb-6px flex items-start justify-between gap-8px">
                <div class="text-14px text-slate-800 font-600 dark:text-slate-100">{{ item.title }}</div>
                <NTag size="small" :bordered="false" type="info">
                  {{ dimLabels[item.dimensionCode] || item.dimensionCode }}
                </NTag>
              </div>
              <div class="mb-6px text-12px text-slate-500">
                <strong class="text-slate-700 dark:text-slate-300">问题现象：</strong>
                {{ item.problemDesc }}
              </div>
              <div v-if="item.rootCause" class="mb-6px text-12px text-slate-500">
                <strong class="text-slate-700 dark:text-slate-300">常见根因：</strong>
                {{ item.rootCause }}
              </div>
              <div
                class="rd-6px bg-slate-50 px-10px py-8px text-12px text-slate-700 dark:bg-white/4 dark:text-slate-200"
              >
                <strong>治理方案：</strong>
                {{ item.solutionGuide }}
              </div>
            </div>

            <div class="flex items-center justify-between text-11px text-slate-400">
              <span>
                {{ item.kbCode }} · 关联模板 {{ item.templateCode || '通用' }} · 引用 {{ item.referenceCount ?? 0 }} 次
              </span>
              <NSpace v-if="props.canManage" :size="6">
                <NButton size="tiny" quaternary @click="openEdit(item)">编辑</NButton>
                <NPopconfirm @positive-click="item.kbId && handleDelete(item.kbId)">
                  <template #trigger>
                    <NButton size="tiny" quaternary type="error">删除</NButton>
                  </template>
                  确认删除该知识库条目？
                </NPopconfirm>
              </NSpace>
            </div>
          </div>
        </NGi>
      </NGrid>
    </NSpin>

    <div class="mt-14px flex justify-end">
      <NPagination v-model:page="page" :item-count="total" :page-size="8" size="small" @update:page="loadKb" />
    </div>

    <NModal
      v-model:show="modalVisible"
      preset="card"
      :title="form.kbId ? '编辑质量知识案例' : '新增质量知识案例'"
      class="w-620px"
    >
      <NForm label-placement="left" label-width="95" size="small">
        <NFormItem label="案例标题" required>
          <NInput v-model:value="form.title" />
        </NFormItem>
        <NFormItem label="所属维度">
          <NSelect
            v-model:value="form.dimensionCode"
            :options="Object.entries(dimLabels).map(([value, label]) => ({ label, value }))"
          />
        </NFormItem>
        <NFormItem label="关联模板编码">
          <NInput v-model:value="form.templateCode" placeholder="如 COL_ID_CARD_18 / COL_ENUM_VALUES" />
        </NFormItem>
        <NFormItem label="问题描述" required>
          <NInput v-model:value="form.problemDesc" type="textarea" :rows="2" />
        </NFormItem>
        <NFormItem label="根因分析">
          <NInput v-model:value="form.rootCause" type="textarea" :rows="2" />
        </NFormItem>
        <NFormItem label="整改解决方案" required>
          <NInput v-model:value="form.solutionGuide" type="textarea" :rows="3" />
        </NFormItem>
      </NForm>
      <template #footer>
        <div class="flex justify-end gap-8px">
          <NButton size="small" @click="modalVisible = false">取消</NButton>
          <NButton size="small" type="primary" :loading="saving" @click="handleSave">保存案例</NButton>
        </div>
      </template>
    </NModal>
  </NCard>
</template>
