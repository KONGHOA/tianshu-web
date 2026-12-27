<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue';
import {
  fetchDeleteIntPublicColumnTemplate,
  fetchIntPublicColumnTemplates,
  fetchSaveIntPublicColumnTemplate,
  fetchSetDefaultIntPublicColumnTemplate
} from '@/service/api/integration';
import { DEFAULT_STD_RAW_6_COLUMNS } from './int-constants';
import PublicColumnsEditor from './public-columns-editor.vue';

defineOptions({ name: 'PublicColumnTemplateModal' });

interface Props {
  show: boolean;
  canManage?: boolean;
}

const props = withDefaults(defineProps<Props>(), {
  canManage: false
});

const emit = defineEmits<{
  'update:show': [val: boolean];
  changed: [];
}>();

const loading = ref(false);
const saving = ref(false);
const templates = ref<Api.Integration.PublicColumnTemplate[]>([]);
const activeTemplateId = ref<string | null>(null);
const creatingNew = ref(false);

const editForm = reactive<{
  templateId: CommonType.IdType | null;
  templateCode: string;
  templateName: string;
  templateDesc: string;
  remark: string;
  isBuiltin: '0' | '1';
  isDefault: '0' | '1';
  config: Api.Integration.PublicColumnsConfig;
}>({
  templateId: null,
  templateCode: '',
  templateName: '',
  templateDesc: '',
  remark: '',
  isBuiltin: '0',
  isDefault: '0',
  config: {
    enabled: true,
    templateCode: '',
    defaultConflictPolicy: 'RENAME_MANAGED',
    conflictRenamePrefix: 'ts_',
    columns: []
  }
});

const isReadonlyBuiltin = computed(() => editForm.isBuiltin === '1' && !creatingNew.value);

async function loadTemplates(preferId?: string | null) {
  loading.value = true;
  try {
    const { data, error } = await fetchIntPublicColumnTemplates();
    if (!error && data) {
      templates.value = data;
      const target =
        (preferId && data.find(t => String(t.templateId) === String(preferId))) ||
        (activeTemplateId.value && data.find(t => String(t.templateId) === activeTemplateId.value)) ||
        data.find(t => t.isDefault === '1') ||
        data[0];
      if (target) {
        selectTemplate(target);
      }
    }
  } finally {
    loading.value = false;
  }
}

function selectTemplate(tpl: Api.Integration.PublicColumnTemplate) {
  creatingNew.value = false;
  activeTemplateId.value = String(tpl.templateId);
  editForm.templateId = tpl.templateId;
  editForm.templateCode = tpl.templateCode;
  editForm.templateName = tpl.templateName;
  editForm.templateDesc = tpl.templateDesc || '';
  editForm.remark = tpl.remark || '';
  editForm.isBuiltin = tpl.isBuiltin;
  editForm.isDefault = tpl.isDefault;
  editForm.config = {
    enabled: true,
    templateCode: tpl.templateCode,
    defaultConflictPolicy: tpl.defaultConflictPolicy || 'RENAME_MANAGED',
    conflictRenamePrefix: tpl.conflictRenamePrefix || 'ts_',
    columns: (tpl.columnsJson || []).map(c => ({ ...c, enabled: c.enabled !== false }))
  };
}

function startCreateTemplate(copyFromCurrent = false) {
  creatingNew.value = true;
  activeTemplateId.value = null;
  editForm.templateId = null;
  editForm.templateCode = '';
  editForm.templateName = copyFromCurrent ? `${editForm.templateName}（副本）` : '自定义公共列模板';
  editForm.templateDesc = copyFromCurrent ? editForm.templateDesc : '';
  editForm.remark = copyFromCurrent ? editForm.remark : '';
  editForm.isBuiltin = '0';
  editForm.isDefault = '0';
  editForm.config = {
    enabled: true,
    templateCode: '',
    defaultConflictPolicy: copyFromCurrent ? editForm.config.defaultConflictPolicy : 'RENAME_MANAGED',
    conflictRenamePrefix: copyFromCurrent ? editForm.config.conflictRenamePrefix : 'ts_',
    columns: copyFromCurrent
      ? editForm.config.columns.map(c => ({ ...c }))
      : DEFAULT_STD_RAW_6_COLUMNS.map(c => ({ ...c }))
  };
}

async function handleSave() {
  if (!editForm.templateName.trim()) {
    window.$message?.warning('请输入模板名称');
    return;
  }
  saving.value = true;
  try {
    const { data, error } = await fetchSaveIntPublicColumnTemplate({
      templateId: creatingNew.value ? null : editForm.templateId,
      templateCode: creatingNew.value ? undefined : editForm.templateCode || undefined,
      templateName: editForm.templateName.trim(),
      templateDesc: editForm.templateDesc.trim() || undefined,
      remark: editForm.remark.trim() || undefined,
      defaultConflictPolicy: editForm.config.defaultConflictPolicy,
      conflictRenamePrefix: editForm.config.conflictRenamePrefix,
      columnsJson: editForm.config.columns
    });
    if (!error && data) {
      window.$message?.success(`模板「${data.templateName}」已保存`);
      creatingNew.value = false;
      await loadTemplates(String(data.templateId));
      emit('changed');
    }
  } finally {
    saving.value = false;
  }
}

async function handleSetDefault(tpl: Api.Integration.PublicColumnTemplate) {
  const { error } = await fetchSetDefaultIntPublicColumnTemplate(tpl.templateId);
  if (!error) {
    window.$message?.success(`已将「${tpl.templateName}」设为新建任务默认模板`);
    await loadTemplates(String(tpl.templateId));
    emit('changed');
  }
}

async function handleDelete(tpl: Api.Integration.PublicColumnTemplate) {
  const { error } = await fetchDeleteIntPublicColumnTemplate(tpl.templateId);
  if (!error) {
    window.$message?.success(`已删除模板「${tpl.templateName}」`);
    activeTemplateId.value = null;
    await loadTemplates();
    emit('changed');
  }
}

watch(
  () => props.show,
  visible => {
    if (visible) {
      loadTemplates();
    }
  }
);
</script>

<template>
  <NModal
    :show="show"
    preset="card"
    title="公共管理列模板治理"
    style="width: min(1040px, 95vw)"
    @update:show="val => emit('update:show', val)"
  >
    <template #header-extra>
      <div class="flex items-center gap-6px">
        <NButton v-if="canManage" size="tiny" type="primary" secondary @click="startCreateTemplate(false)">
          <template #icon><icon-carbon-add class="text-13px" /></template>
          新建模板
        </NButton>
      </div>
    </template>

    <NSpin :show="loading">
      <div class="min-h-460px flex flex-col gap-12px lg:flex-row">
        <!-- 左侧模板列表 -->
        <div
          class="w-full shrink-0 overflow-y-auto rd-10px border border-[#0F172A]/[0.08] bg-[#F8FAFC] p-8px lg:max-h-540px lg:w-256px dark:border-white/10 dark:bg-white/[0.025]"
        >
          <div class="mb-6px px-6px text-11.5px text-[#64748B] font-600 dark:text-[#98A2B3]">
            可用模板（{{ templates.length }}）
          </div>
          <div class="flex flex-col gap-5px">
            <button
              v-for="tpl in templates"
              :key="String(tpl.templateId)"
              type="button"
              class="w-full flex flex-col cursor-pointer gap-4px rd-8px border px-10px py-8px text-left transition-colors"
              :class="
                !creatingNew && activeTemplateId === String(tpl.templateId)
                  ? 'border-primary/40 bg-primary/8 dark:bg-primary/18'
                  : 'border-transparent bg-white hover:border-[#0F172A]/10 dark:bg-[#161922] dark:hover:border-white/14'
              "
              @click="selectTemplate(tpl)"
            >
              <div class="flex items-center justify-between gap-6px">
                <span class="truncate text-12.5px text-[#0F172A] font-600 dark:text-[#F1F5F9]">
                  {{ tpl.templateName }}
                </span>
                <span class="shrink-0 font-mono text-11px text-[#64748B] dark:text-[#98A2B3]">
                  {{ tpl.columnsJson?.length ?? 0 }} 列
                </span>
              </div>
              <div class="flex flex-wrap items-center gap-4px">
                <NTag v-if="tpl.isDefault === '1'" size="tiny" type="success" :bordered="false">默认</NTag>
                <NTag v-if="tpl.isBuiltin === '1'" size="tiny" type="info" :bordered="false">内置</NTag>
                <span class="truncate text-11px text-[#64748B] dark:text-[#98A2B3]">
                  {{ tpl.templateDesc || tpl.templateCode }}
                </span>
              </div>
            </button>
          </div>
        </div>

        <!-- 右侧模板详情与列编辑器 -->
        <div class="min-w-0 flex flex-1 flex-col gap-10px">
          <div class="flex flex-wrap items-center justify-between gap-8px">
            <div class="flex items-center gap-8px">
              <span class="text-14px text-[#0F172A] font-600 dark:text-[#F1F5F9]">
                {{ creatingNew ? '新建公共列模板' : editForm.templateName || '模板详情' }}
              </span>
              <NTag v-if="editForm.isDefault === '1'" size="tiny" type="success" :bordered="false">新建默认</NTag>
              <NTag v-if="isReadonlyBuiltin" size="tiny" type="info" :bordered="false">
                系统内置模板（可复制后自由改写）
              </NTag>
            </div>

            <div class="flex flex-wrap items-center gap-6px">
              <NButton
                v-if="canManage && !creatingNew && editForm.templateId"
                size="tiny"
                secondary
                @click="startCreateTemplate(true)"
              >
                <template #icon><icon-carbon-copy class="text-13px" /></template>
                复制为新模板
              </NButton>
              <NButton
                v-if="canManage && !creatingNew && editForm.templateId && editForm.isDefault !== '1'"
                size="tiny"
                secondary
                type="success"
                @click="
                  templates.find(t => String(t.templateId) === activeTemplateId) &&
                  handleSetDefault(templates.find(t => String(t.templateId) === activeTemplateId)!)
                "
              >
                设为默认模板
              </NButton>
              <NPopconfirm
                v-if="canManage && !creatingNew && editForm.templateId && editForm.isBuiltin !== '1'"
                @positive-click="
                  templates.find(t => String(t.templateId) === activeTemplateId) &&
                  handleDelete(templates.find(t => String(t.templateId) === activeTemplateId)!)
                "
              >
                <template #trigger>
                  <NButton size="tiny" quaternary type="error">删除模板</NButton>
                </template>
                确定删除自定义模板「{{ editForm.templateName }}」吗？已保存任务的配置不受影响。
              </NPopconfirm>
            </div>
          </div>

          <NForm label-placement="top" size="small" :disabled="!canManage || isReadonlyBuiltin">
            <NGrid :cols="2" :x-gap="12" :y-gap="2">
              <NFormItemGi label="模板名称" required>
                <NInput v-model:value="editForm.templateName" placeholder="输入清晰业务名称" />
              </NFormItemGi>
              <NFormItemGi label="适用场景说明">
                <NInput v-model:value="editForm.templateDesc" placeholder="适用业务表或库层说明" />
              </NFormItemGi>
            </NGrid>
          </NForm>

          <PublicColumnsEditor
            v-model="editForm.config"
            :disabled="!canManage || isReadonlyBuiltin"
            :hide-enable-switch="true"
            :hide-template-picker="true"
            :can-save-template="false"
          />

          <div v-if="canManage && !isReadonlyBuiltin" class="mt-4px flex justify-end gap-8px">
            <NButton v-if="creatingNew" size="small" @click="loadTemplates()">取消新建</NButton>
            <NButton size="small" type="primary" :loading="saving" @click="handleSave">保存模板配置</NButton>
          </div>
        </div>
      </div>
    </NSpin>
  </NModal>
</template>
