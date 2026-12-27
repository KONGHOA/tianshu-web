<script setup lang="ts">
import { computed, reactive, ref } from 'vue';
import { fetchSaveIntPublicColumnTemplate } from '@/service/api/integration';
import {
  DEFAULT_STD_RAW_6_COLUMNS,
  PUBLIC_COL_CONFLICT_POLICY_OPTIONS,
  PUBLIC_COL_DATA_TYPE_OPTIONS,
  PUBLIC_COL_ROW_CONFLICT_OPTIONS,
  PUBLIC_COL_SYSTEM_VAR_OPTIONS,
  PUBLIC_COL_VALUE_MODE_OPTIONS,
  resolvePublicColumnConflicts
} from './int-constants';

defineOptions({ name: 'PublicColumnsEditor' });

interface Props {
  modelValue: Api.Integration.PublicColumnsConfig;
  upstreamColumns?: string[];
  templates?: Api.Integration.PublicColumnTemplate[];
  disabled?: boolean;
  compact?: boolean;
  canSaveTemplate?: boolean;
  hideEnableSwitch?: boolean;
  hideTemplatePicker?: boolean;
}

const props = withDefaults(defineProps<Props>(), {
  upstreamColumns: () => [],
  templates: () => [],
  disabled: false,
  compact: false,
  canSaveTemplate: true,
  hideEnableSwitch: false,
  hideTemplatePicker: false
});

const emit = defineEmits<{
  'update:modelValue': [val: Api.Integration.PublicColumnsConfig];
  templatesChanged: [];
}>();

const saveTplModalShow = ref(false);
const savingTpl = ref(false);
const tplForm = reactive({
  templateName: '',
  templateDesc: ''
});

function cloneConfig(src: Api.Integration.PublicColumnsConfig): Api.Integration.PublicColumnsConfig {
  return {
    enabled: src.enabled !== false,
    templateCode: src.templateCode || '',
    defaultConflictPolicy: src.defaultConflictPolicy || 'RENAME_MANAGED',
    conflictRenamePrefix: src.conflictRenamePrefix || 'ts_',
    columns: Array.isArray(src.columns) ? src.columns.map(c => ({ ...c })) : [],
    runtimeVars: src.runtimeVars ? { ...src.runtimeVars } : undefined
  };
}

function patchConfig(mutator: (draft: Api.Integration.PublicColumnsConfig) => void) {
  const next = cloneConfig(props.modelValue);
  mutator(next);
  emit('update:modelValue', next);
}

const resolution = computed(() => resolvePublicColumnConflicts(props.upstreamColumns, props.modelValue));

const entryByName = computed(() => {
  const map = new Map<string, (typeof resolution.value.entries)[number]>();
  for (const item of resolution.value.entries) {
    map.set(item.ruleName.toLowerCase(), item);
  }
  return map;
});

const templateOptions = computed(() => {
  const list = props.templates.map(t => ({
    label: `${t.templateName}${t.isDefault === '1' ? '（默认）' : ''}${t.columnsJson?.length ? ` · ${t.columnsJson.length}列` : ' · 0列'}`,
    value: t.templateCode
  }));
  if (!list.length) {
    return [
      { label: '原始库标准管理列（6 列）（默认）', value: 'STD_RAW_6' },
      { label: '不注入公共管理列（0 列）', value: 'NONE' }
    ];
  }
  return list;
});

const showPrefixInput = computed(() => {
  if ((props.modelValue.defaultConflictPolicy || 'RENAME_MANAGED') === 'RENAME_MANAGED') return true;
  return (props.modelValue.columns || []).some(c => c.conflictPolicy === 'RENAME_MANAGED');
});

function handleApplyTemplate(templateCode: string | null) {
  if (!templateCode) return;
  const hit = props.templates.find(t => t.templateCode === templateCode);
  if (hit) {
    patchConfig(draft => {
      draft.templateCode = hit.templateCode;
      draft.defaultConflictPolicy = hit.defaultConflictPolicy || 'RENAME_MANAGED';
      draft.conflictRenamePrefix = hit.conflictRenamePrefix || 'ts_';
      draft.columns = (hit.columnsJson || []).map(c => ({ ...c, enabled: c.enabled !== false }));
      draft.enabled = draft.columns.length > 0;
    });
    return;
  }
  if (templateCode === 'NONE') {
    patchConfig(draft => {
      draft.templateCode = 'NONE';
      draft.enabled = false;
      draft.columns = [];
    });
  } else if (templateCode === 'STD_RAW_6') {
    patchConfig(draft => {
      draft.templateCode = 'STD_RAW_6';
      draft.enabled = true;
      draft.columns = DEFAULT_STD_RAW_6_COLUMNS.map(c => ({ ...c }));
    });
  }
}

function handleAddColumn() {
  patchConfig(draft => {
    draft.enabled = true;
    const base = 'etl_col';
    const existing = new Set(draft.columns.map(c => (c.columnName || '').toLowerCase()));
    let columnName = base;
    let seq = 1;
    while (existing.has(columnName)) {
      seq += 1;
      columnName = `${base}_${seq}`;
    }
    draft.columns.push({
      colKey: columnName,
      columnName,
      displayName: '自定义管理列',
      enabled: true,
      dataType: 'VARCHAR(64)',
      valueMode: 'CONST',
      constValue: '',
      conflictPolicy: 'INHERIT',
      conflictAlias: ''
    });
  });
}

function handleRemoveColumn(idx: number) {
  patchConfig(draft => {
    draft.columns.splice(idx, 1);
  });
}

function updateColumnField<K extends keyof Api.Integration.PublicColumnRule>(
  idx: number,
  key: K,
  value: Api.Integration.PublicColumnRule[K]
) {
  patchConfig(draft => {
    if (!draft.columns[idx]) return;
    const updated = { ...draft.columns[idx], [key]: value };
    if (key === 'columnName') {
      updated.colKey = String(value || '').trim();
    }
    if (key === 'valueMode') {
      if (value === 'UNIX_SECONDS') updated.dataType = 'BIGINT';
      else if (value === 'NOW_TIMESTAMP') updated.dataType = 'TIMESTAMP';
      else if (value === 'UUID' || value === 'PK_HASH' || value === 'NOW_DATETIME14') {
        updated.dataType = 'VARCHAR(128)';
      }
    }
    draft.columns[idx] = updated;
  });
}

function openSaveAsTemplate() {
  tplForm.templateName = '';
  tplForm.templateDesc = '';
  saveTplModalShow.value = true;
}

async function submitSaveAsTemplate() {
  if (!tplForm.templateName.trim()) {
    window.$message?.warning('请输入模板名称');
    return;
  }
  savingTpl.value = true;
  try {
    const { data, error } = await fetchSaveIntPublicColumnTemplate({
      templateName: tplForm.templateName.trim(),
      templateDesc: tplForm.templateDesc.trim() || undefined,
      defaultConflictPolicy: props.modelValue.defaultConflictPolicy || 'RENAME_MANAGED',
      conflictRenamePrefix: props.modelValue.conflictRenamePrefix || 'ts_',
      columnsJson: props.modelValue.columns || []
    });
    if (!error && data) {
      window.$message?.success(`已另存为公共列模板「${data.templateName}」`);
      patchConfig(draft => {
        draft.templateCode = data.templateCode;
      });
      saveTplModalShow.value = false;
      emit('templatesChanged');
    }
  } finally {
    savingTpl.value = false;
  }
}

function conflictBadgeMeta(columnName: string) {
  const entry = entryByName.value.get((columnName || '').trim().toLowerCase());
  if (!entry || !entry.collided) return null;
  if (entry.action === 'RENAME_MANAGED') {
    return {
      type: 'warning' as const,
      text: `同名 → ${entry.finalName}`,
      title: entry.message
    };
  }
  if (entry.action === 'KEEP_SOURCE') {
    return {
      type: 'info' as const,
      text: '同名 · 保留源列跳过',
      title: entry.message
    };
  }
  if (entry.action === 'OVERWRITE_SOURCE') {
    return {
      type: 'warning' as const,
      text: '同名 · 覆写源列',
      title: entry.message
    };
  }
  if (entry.action === 'FAIL_FAST') {
    return {
      type: 'error' as const,
      text: '同名阻断 · 需改名',
      title: entry.message
    };
  }
  return null;
}
</script>

<template>
  <div class="flex flex-col gap-10px">
    <!-- 顶部策略与模板工具栏 -->
    <div
      class="flex flex-wrap items-center justify-between gap-8px rd-9px border border-[#0F172A]/[0.07] bg-[#F8FAFC] px-12px py-9px dark:border-white/10 dark:bg-white/[0.025]"
    >
      <div class="flex min-w-0 flex-wrap items-center gap-10px">
        <div v-if="!hideEnableSwitch" class="flex items-center gap-6px">
          <NSwitch
            :value="modelValue.enabled !== false"
            size="small"
            :disabled="disabled"
            @update:value="
              val =>
                patchConfig(d => {
                  d.enabled = val;
                  if (val && !d.columns.length) {
                    d.columns = DEFAULT_STD_RAW_6_COLUMNS.map(c => ({ ...c }));
                    d.templateCode = 'STD_RAW_6';
                  }
                })
            "
          />
          <span class="text-12.5px text-[#0F172A] font-600 dark:text-[#F1F5F9]">注入公共管理列</span>
        </div>

        <template v-if="modelValue.enabled !== false || hideEnableSwitch">
          <div v-if="!hideTemplatePicker" class="flex items-center gap-6px">
            <span class="shrink-0 text-12px text-[#526074] dark:text-[#98A2B3]">套用模板</span>
            <NSelect
              :value="modelValue.templateCode || null"
              :options="templateOptions"
              size="small"
              :disabled="disabled"
              placeholder="选择公共列模板"
              class="!w-226px"
              @update:value="handleApplyTemplate"
            />
          </div>

          <div class="flex items-center gap-6px">
            <span class="shrink-0 text-12px text-[#526074] dark:text-[#98A2B3]">同名冲突处置</span>
            <NSelect
              :value="modelValue.defaultConflictPolicy || 'RENAME_MANAGED'"
              :options="PUBLIC_COL_CONFLICT_POLICY_OPTIONS"
              size="small"
              :disabled="disabled"
              :class="compact ? '!w-220px' : '!w-268px'"
              @update:value="
                val =>
                  patchConfig(d => {
                    d.defaultConflictPolicy = val;
                  })
              "
            />
          </div>

          <div v-if="showPrefixInput" class="flex items-center gap-5px">
            <span class="shrink-0 text-12px text-[#526074] dark:text-[#98A2B3]">改名前缀</span>
            <NInput
              :value="modelValue.conflictRenamePrefix || 'ts_'"
              size="small"
              :disabled="disabled"
              placeholder="ts_"
              class="!w-72px font-mono"
              @update:value="
                val =>
                  patchConfig(d => {
                    d.conflictRenamePrefix = val;
                  })
              "
            />
          </div>
        </template>
      </div>

      <div v-if="modelValue.enabled !== false || hideEnableSwitch" class="flex items-center gap-6px">
        <NButton
          v-if="canSaveTemplate && !hideTemplatePicker"
          size="tiny"
          quaternary
          :disabled="disabled"
          @click="openSaveAsTemplate"
        >
          <template #icon><icon-carbon-save class="text-13px" /></template>
          另存为模板
        </NButton>
        <NButton size="tiny" secondary type="primary" :disabled="disabled" @click="handleAddColumn">
          <template #icon><icon-carbon-add class="text-13px" /></template>
          新增管理列
        </NButton>
      </div>
    </div>

    <!-- 实时同名冲突告警横幅（与源表字段 0ms 碰撞比对） -->
    <NAlert
      v-if="(modelValue.enabled !== false || hideEnableSwitch) && resolution.errors.length"
      type="error"
      size="small"
      :title="`检测到 ${resolution.errors.length} 项公共列同名阻断冲突`"
    >
      <div class="flex flex-col gap-3px text-12px">
        <div v-for="err in resolution.errors" :key="err">{{ err }}</div>
      </div>
    </NAlert>
    <NAlert
      v-else-if="(modelValue.enabled !== false || hideEnableSwitch) && resolution.warnings.length"
      type="warning"
      size="small"
      :title="`已自动处置 ${resolution.conflictCount} 处源表同名列冲突（源业务字段零破坏）`"
    >
      <div class="flex flex-col gap-3px text-12px">
        <div v-for="w in resolution.warnings" :key="w">{{ w }}</div>
      </div>
    </NAlert>

    <!-- 关闭态静默提示 -->
    <div
      v-if="modelValue.enabled === false && !hideEnableSwitch"
      class="rd-8px border border-dashed border-[#0F172A]/[0.12] bg-[#F8FAFC] px-14px py-16px text-center text-12.5px text-[#526074] dark:border-white/14 dark:bg-white/[0.02] dark:text-[#98A2B3]"
    >
      已关闭公共管理列注入，目标表将严格保持与源表映射一致（零额外列）
    </div>

    <!-- 紧凑堆叠卡片态（用于画布右侧 368px 算子检视器） -->
    <div v-else-if="compact" class="flex flex-col gap-8px">
      <div
        v-for="(col, idx) in modelValue.columns"
        :key="`cmp_${idx}`"
        class="rd-8px border border-[#0F172A]/[0.08] bg-[#F8FAFC] p-9px dark:border-white/10 dark:bg-white/[0.03]"
        :class="{ 'opacity-60': col.enabled === false }"
      >
        <div class="mb-6px flex items-center justify-between gap-6px">
          <div class="min-w-0 flex flex-1 items-center gap-6px">
            <NCheckbox
              :checked="col.enabled !== false"
              :disabled="disabled"
              @update:checked="val => updateColumnField(idx, 'enabled', val)"
            />
            <NInput
              :value="col.columnName"
              size="tiny"
              class="w-116px font-mono font-600"
              placeholder="物理列名"
              :disabled="disabled"
              @update:value="val => updateColumnField(idx, 'columnName', val)"
            />
            <NTag
              v-if="conflictBadgeMeta(col.columnName)"
              size="tiny"
              :bordered="false"
              :type="conflictBadgeMeta(col.columnName)!.type"
              :title="conflictBadgeMeta(col.columnName)!.title"
            >
              {{ conflictBadgeMeta(col.columnName)!.text }}
            </NTag>
          </div>
          <button
            type="button"
            aria-label="删除管理列"
            :disabled="disabled"
            class="inline-flex h-22px w-22px shrink-0 cursor-pointer items-center justify-center rd-4px border-0 bg-transparent text-[#526074] hover:text-[#C81E2B]"
            @click="handleRemoveColumn(idx)"
          >
            <icon-carbon-trash-can class="text-13px" />
          </button>
        </div>

        <div class="grid grid-cols-2 gap-6px">
          <NSelect
            :value="col.dataType || 'VARCHAR(128)'"
            :options="PUBLIC_COL_DATA_TYPE_OPTIONS"
            size="tiny"
            filterable
            tag
            :disabled="disabled"
            @update:value="val => updateColumnField(idx, 'dataType', val)"
          />
          <NSelect
            :value="col.valueMode || 'CONST'"
            :options="PUBLIC_COL_VALUE_MODE_OPTIONS"
            size="tiny"
            :disabled="disabled"
            @update:value="val => updateColumnField(idx, 'valueMode', val)"
          />
        </div>

        <div v-if="col.valueMode === 'SYSTEM_VAR'" class="mt-6px grid grid-cols-2 gap-5px">
          <NSelect
            :value="col.varName || ''"
            :options="PUBLIC_COL_SYSTEM_VAR_OPTIONS"
            size="tiny"
            filterable
            tag
            :disabled="disabled"
            placeholder="上下文变量"
            @update:value="val => updateColumnField(idx, 'varName', val)"
          />
          <NInput
            :value="col.fallbackValue || ''"
            size="tiny"
            class="font-mono"
            :disabled="disabled"
            placeholder="兜底默认值"
            @update:value="val => updateColumnField(idx, 'fallbackValue', val)"
          />
        </div>
        <div v-else-if="col.valueMode === 'CONST'" class="mt-6px">
          <NInput
            :value="col.constValue || ''"
            size="tiny"
            class="font-mono"
            :disabled="disabled"
            placeholder="固定常量值，如 01"
            @update:value="val => updateColumnField(idx, 'constValue', val)"
          />
        </div>
        <div v-else-if="col.valueMode === 'PK_HASH'" class="mt-6px">
          <NInput
            :value="col.pkColumns || ''"
            size="tiny"
            class="font-mono"
            :disabled="disabled"
            placeholder="主键列名（留空自动取首列/全行）"
            @update:value="val => updateColumnField(idx, 'pkColumns', val)"
          />
        </div>
        <div v-else-if="col.valueMode === 'SQL_EXPR'" class="mt-6px">
          <NInput
            :value="col.sqlExpr || ''"
            size="tiny"
            class="font-mono"
            :disabled="disabled"
            placeholder="SQL 表达式，如 UPPER(id)"
            @update:value="val => updateColumnField(idx, 'sqlExpr', val)"
          />
        </div>

        <div class="mt-6px flex items-center gap-6px">
          <NSelect
            :value="col.conflictPolicy || 'INHERIT'"
            :options="PUBLIC_COL_ROW_CONFLICT_OPTIONS"
            size="tiny"
            :disabled="disabled"
            class="flex-1"
            @update:value="val => updateColumnField(idx, 'conflictPolicy', val)"
          />
          <NInput
            v-if="
              col.conflictPolicy === 'RENAME_MANAGED' ||
              (col.conflictPolicy === 'INHERIT' &&
                (modelValue.defaultConflictPolicy || 'RENAME_MANAGED') === 'RENAME_MANAGED')
            "
            :value="col.conflictAlias || ''"
            size="tiny"
            class="w-108px font-mono"
            :disabled="disabled"
            placeholder="冲突别名(选填)"
            @update:value="val => updateColumnField(idx, 'conflictAlias', val)"
          />
        </div>
      </div>
    </div>

    <!-- 全宽表格编辑器（用于工作台向导 Step ② 与模板管理弹窗） -->
    <div v-else class="overflow-hidden rd-9px border border-[#0F172A]/[0.08] dark:border-white/10">
      <div
        class="grid grid-cols-12 items-center gap-8px border-b border-[#0F172A]/[0.07] bg-[#F8FAFC] px-12px py-7px text-12px text-[#526074] font-600 dark:border-white/10 dark:bg-white/[0.03] dark:text-[#98A2B3]"
      >
        <span class="col-span-3">列名与实时冲突状态</span>
        <span class="col-span-2">字段类型</span>
        <span class="col-span-2">取值方式</span>
        <span class="col-span-2">值 / 变量 / 表达式</span>
        <span class="col-span-2">单列冲突策略</span>
        <span class="col-span-1 text-right">操作</span>
      </div>

      <div v-if="!modelValue.columns.length" class="py-20px text-center text-12.5px text-[#526074] dark:text-[#98A2B3]">
        当前未配置任何公共管理列，点击右上角「新增管理列」或切换上方模板快速载入
      </div>

      <div v-else class="divide-y divide-[#0F172A]/[0.05] dark:divide-white/[0.06]">
        <div
          v-for="(col, idx) in modelValue.columns"
          :key="`full_${idx}`"
          class="grid grid-cols-12 items-center gap-8px px-12px py-6px transition-colors hover:bg-[#F8FAFC]/80 dark:hover:bg-white/[0.025]"
          :class="{ 'opacity-55': col.enabled === false }"
        >
          <!-- 列名 + 开关 + 实时冲突徽标 -->
          <div class="col-span-3 flex flex-col gap-3px">
            <div class="flex items-center gap-6px">
              <NCheckbox
                :checked="col.enabled !== false"
                :disabled="disabled"
                @update:checked="val => updateColumnField(idx, 'enabled', val)"
              />
              <NInput
                :value="col.columnName"
                size="small"
                class="flex-1 font-mono font-500"
                placeholder="如 zjlid"
                :disabled="disabled"
                @update:value="val => updateColumnField(idx, 'columnName', val)"
              />
            </div>
            <div v-if="conflictBadgeMeta(col.columnName)" class="pl-22px">
              <NTag
                size="tiny"
                :bordered="false"
                :type="conflictBadgeMeta(col.columnName)!.type"
                :title="conflictBadgeMeta(col.columnName)!.title"
              >
                {{ conflictBadgeMeta(col.columnName)!.text }}
              </NTag>
            </div>
            <span v-else-if="col.displayName" class="truncate pl-22px text-11px text-[#64748B] dark:text-[#98A2B3]">
              {{ col.displayName }}
            </span>
          </div>

          <!-- 类型（支持自由输入如 VARCHAR(128)） -->
          <div class="col-span-2">
            <NSelect
              :value="col.dataType || 'VARCHAR(128)'"
              :options="PUBLIC_COL_DATA_TYPE_OPTIONS"
              size="small"
              filterable
              tag
              :disabled="disabled"
              @update:value="val => updateColumnField(idx, 'dataType', val)"
            />
          </div>

          <!-- 取值方式 -->
          <div class="col-span-2">
            <NSelect
              :value="col.valueMode || 'CONST'"
              :options="PUBLIC_COL_VALUE_MODE_OPTIONS"
              size="small"
              :disabled="disabled"
              @update:value="val => updateColumnField(idx, 'valueMode', val)"
            />
          </div>

          <!-- 动态值输入 -->
          <div class="col-span-2 flex flex-col gap-3px">
            <template v-if="col.valueMode === 'SYSTEM_VAR'">
              <NSelect
                :value="col.varName || ''"
                :options="PUBLIC_COL_SYSTEM_VAR_OPTIONS"
                size="small"
                filterable
                tag
                :disabled="disabled"
                placeholder="选择上下文变量"
                @update:value="val => updateColumnField(idx, 'varName', val)"
              />
              <NInput
                :value="col.fallbackValue || ''"
                size="tiny"
                class="font-mono"
                :disabled="disabled"
                placeholder="兜底值（选填）"
                @update:value="val => updateColumnField(idx, 'fallbackValue', val)"
              />
            </template>
            <NInput
              v-else-if="col.valueMode === 'CONST'"
              :value="col.constValue || ''"
              size="small"
              class="font-mono"
              :disabled="disabled"
              placeholder="固定常量值"
              @update:value="val => updateColumnField(idx, 'constValue', val)"
            />
            <NInput
              v-else-if="col.valueMode === 'PK_HASH'"
              :value="col.pkColumns || ''"
              size="small"
              class="font-mono"
              :disabled="disabled"
              placeholder="主键列（留空自动）"
              @update:value="val => updateColumnField(idx, 'pkColumns', val)"
            />
            <NInput
              v-else-if="col.valueMode === 'SQL_EXPR'"
              :value="col.sqlExpr || ''"
              size="small"
              class="font-mono"
              :disabled="disabled"
              placeholder="SQL 表达式"
              @update:value="val => updateColumnField(idx, 'sqlExpr', val)"
            />
            <span v-else class="px-4px text-12px text-[#64748B] dark:text-[#98A2B3]">引擎运行时自动生成</span>
          </div>

          <!-- 单列冲突覆写策略 -->
          <div class="col-span-2 flex flex-col gap-3px">
            <NSelect
              :value="col.conflictPolicy || 'INHERIT'"
              :options="PUBLIC_COL_ROW_CONFLICT_OPTIONS"
              size="small"
              :disabled="disabled"
              @update:value="val => updateColumnField(idx, 'conflictPolicy', val)"
            />
            <NInput
              v-if="
                conflictBadgeMeta(col.columnName) &&
                (col.conflictPolicy === 'RENAME_MANAGED' ||
                  (col.conflictPolicy === 'INHERIT' &&
                    (modelValue.defaultConflictPolicy || 'RENAME_MANAGED') === 'RENAME_MANAGED'))
              "
              :value="col.conflictAlias || ''"
              size="tiny"
              class="font-mono"
              :disabled="disabled"
              placeholder="自定义别名（默认前缀）"
              @update:value="val => updateColumnField(idx, 'conflictAlias', val)"
            />
          </div>

          <!-- 删除按钮 -->
          <div class="col-span-1 flex justify-end">
            <button
              type="button"
              aria-label="删除管理列"
              title="移除该公共管理列"
              :disabled="disabled"
              class="inline-flex h-26px w-26px cursor-pointer items-center justify-center rd-6px border-0 bg-transparent text-[#526074] transition-colors disabled:cursor-not-allowed hover:bg-[#FEF2F2] hover:text-[#C81E2B] disabled:opacity-40 dark:text-[#98A2B3] dark:hover:bg-rose-500/18 dark:hover:text-rose-300"
              @click="handleRemoveColumn(idx)"
            >
              <icon-carbon-trash-can class="text-14px" />
            </button>
          </div>
        </div>
      </div>
    </div>

    <!-- 另存为模板轻量弹窗 -->
    <NModal v-model:show="saveTplModalShow" preset="card" title="另存为公共管理列模板" style="width: 440px">
      <NForm label-placement="top" size="small">
        <NFormItem label="模板名称" required>
          <NInput v-model:value="tplForm.templateName" placeholder="如：交管卡口贴源 5 列规范" />
        </NFormItem>
        <NFormItem label="适用场景说明">
          <NInput v-model:value="tplForm.templateDesc" type="textarea" :rows="2" placeholder="选填，说明适用表范围" />
        </NFormItem>
      </NForm>
      <template #footer>
        <div class="flex justify-end gap-8px">
          <NButton size="small" @click="saveTplModalShow = false">取消</NButton>
          <NButton size="small" type="primary" :loading="savingTpl" @click="submitSaveAsTemplate">保存模板</NButton>
        </div>
      </template>
    </NModal>
  </div>
</template>
