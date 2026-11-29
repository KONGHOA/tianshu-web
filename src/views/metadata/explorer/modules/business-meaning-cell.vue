<script setup lang="ts">
import { computed, nextTick, ref } from 'vue';
import type { InputInst } from 'naive-ui';

defineOptions({ name: 'BusinessMeaningCell' });

interface Props {
  /** 独立的业务含义说明（口径、码值解释、注意事项等） */
  value?: string;
  /** 是否允许就地编辑 */
  editable?: boolean;
  /** 多行块级模式（用于表概览） */
  multiline?: boolean;
  /** 空态占位文案 */
  placeholder?: string;
  /** 编辑框占位文案 */
  inputPlaceholder?: string;
  /** 保存中状态 */
  saving?: boolean;
}

const props = withDefaults(defineProps<Props>(), {
  value: '',
  editable: false,
  multiline: false,
  placeholder: '点击补充业务理解...',
  inputPlaceholder: '自由补充业务理解、口径说明、枚举码值（如 1-已受理 2-已办结）或注意事项',
  saving: false
});

const emit = defineEmits<{
  (e: 'save', meaning: string): void;
}>();

const editing = ref(false);
const draft = ref('');
const inputRef = ref<InputInst | null>(null);

const hasValue = computed(() => Boolean(props.value && props.value.trim()));

function openEditor() {
  if (!props.editable) return;
  draft.value = props.value || '';
  editing.value = true;
  nextTick(() => {
    inputRef.value?.focus();
  });
}

function cancelEdit() {
  editing.value = false;
}

function submitSave() {
  const nextVal = draft.value.trim();
  const prevVal = (props.value || '').trim();
  editing.value = false;
  if (nextVal === prevVal) {
    return;
  }
  emit('save', nextVal);
}

function handleClear() {
  editing.value = false;
  if ((props.value || '').trim()) {
    emit('save', '');
  }
}

function handleKeydown(e: KeyboardEvent) {
  if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
    e.preventDefault();
    submitSave();
  } else if (e.key === 'Escape') {
    e.preventDefault();
    cancelEdit();
  }
}

defineExpose({ openEditor, cancelEdit });
</script>

<template>
  <!-- 多行块级模式（表概览独立业务含义区） -->
  <div v-if="multiline" class="w-full">
    <div v-if="editing" class="flex flex-col gap-8px">
      <NInput
        ref="inputRef"
        v-model:value="draft"
        type="textarea"
        size="small"
        :autosize="{ minRows: 3, maxRows: 8 }"
        :maxlength="4000"
        show-count
        :placeholder="inputPlaceholder"
        @keydown="handleKeydown"
      />
      <div class="flex items-center justify-between gap-8px text-11px text-slate-400">
        <span>Ctrl+Enter 快速保存 · Esc 取消</span>
        <div class="flex items-center gap-8px">
          <NButton v-if="hasValue" size="tiny" quaternary type="error" @click="handleClear">清空</NButton>
          <NButton size="tiny" @click="cancelEdit">取消</NButton>
          <NButton size="tiny" type="primary" :loading="saving" @click="submitSave">保存</NButton>
        </div>
      </div>
    </div>

    <div
      v-else
      class="group min-h-42px flex items-start justify-between gap-10px rd-6px border border-slate-200/70 bg-slate-50/70 px-10px py-8px transition-colors dark:border-white/8 dark:bg-white/4"
      :class="editable ? 'cursor-pointer hover:border-primary/40' : ''"
      @dblclick="openEditor"
    >
      <div class="min-w-0 flex-1">
        <div
          v-if="hasValue"
          class="whitespace-pre-wrap break-words text-13px text-slate-700 leading-relaxed dark:text-slate-200"
        >
          {{ value }}
        </div>
        <div v-else class="text-12px text-slate-400 italic dark:text-slate-500">
          {{ placeholder }}
        </div>
      </div>
      <NButton
        v-if="editable"
        size="tiny"
        quaternary
        type="primary"
        class="shrink-0 opacity-75 group-hover:opacity-100"
        @click.stop="openEditor"
      >
        <template #icon>
          <span class="i-carbon-edit text-13px" />
        </template>
        {{ hasValue ? '编辑' : '补充' }}
      </NButton>
    </div>
  </div>

  <!-- 表格单元格行内模式（字段结构 / 表列表） -->
  <NPopover
    v-else
    trigger="manual"
    placement="bottom-start"
    :show="editing"
    :show-arrow="false"
    @clickoutside="cancelEdit"
  >
    <template #trigger>
      <div
        class="group min-w-0 w-full flex items-center justify-between gap-6px"
        :class="editable ? 'cursor-pointer' : ''"
        @dblclick.stop="openEditor"
      >
        <NPopover trigger="hover" placement="top-start" :delay="180" :disabled="editing || !hasValue">
          <template #trigger>
            <div class="min-w-0 flex-1 truncate text-12px">
              <span v-if="hasValue" class="text-slate-700 dark:text-slate-200">{{ value }}</span>
              <span
                v-else
                class="text-slate-400 italic dark:text-slate-500"
                :class="editable ? 'group-hover:text-primary/80 transition-colors' : ''"
                @click.stop="openEditor"
              >
                {{ editable ? placeholder : '-' }}
              </span>
            </div>
          </template>
          <div class="max-w-360px flex flex-col gap-4px text-12px">
            <div class="text-11px text-slate-400">业务含义与口径说明</div>
            <div class="whitespace-pre-wrap break-words text-slate-700 leading-relaxed dark:text-slate-200">
              {{ value }}
            </div>
          </div>
        </NPopover>

        <NButton
          v-if="editable"
          size="tiny"
          quaternary
          type="primary"
          class="shrink-0 opacity-0 transition-opacity group-hover:opacity-100"
          title="补充或编辑业务含义（支持双击单元格）"
          @click.stop="openEditor"
        >
          <template #icon>
            <span class="i-carbon-edit text-13px" />
          </template>
        </NButton>
      </div>
    </template>

    <div class="w-420px max-w-88vw flex flex-col gap-8px p-2px">
      <div class="flex items-center justify-between text-12px">
        <span class="text-slate-700 font-600 dark:text-slate-200">补充业务含义</span>
        <span class="text-11px text-slate-400">Ctrl+Enter 保存 · Esc 取消</span>
      </div>
      <NInput
        ref="inputRef"
        v-model:value="draft"
        type="textarea"
        size="small"
        :autosize="{ minRows: 3, maxRows: 7 }"
        :maxlength="4000"
        show-count
        :placeholder="inputPlaceholder"
        @keydown="handleKeydown"
      />
      <div class="flex items-center justify-between gap-8px pt-2px">
        <div>
          <NButton v-if="hasValue" size="tiny" quaternary type="error" @click="handleClear">清空</NButton>
        </div>
        <div class="flex items-center gap-6px">
          <NButton size="tiny" @click="cancelEdit">取消</NButton>
          <NButton size="tiny" type="primary" :loading="saving" @click="submitSave">保存</NButton>
        </div>
      </div>
    </div>
  </NPopover>
</template>
