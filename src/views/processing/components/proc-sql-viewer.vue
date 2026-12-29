<script setup lang="ts">
import { ref } from 'vue';
import SqlCodeEditor from '@/components/custom/sql-code-editor.vue';

defineOptions({ name: 'ProcSqlViewer' });

interface Props {
  modelValue: string;
  title?: string;
  badge?: string;
  dialect?: string;
  readonly?: boolean;
  tone?: 'default' | 'warn' | 'override';
  minHeight?: string;
  maxHeight?: string;
  placeholder?: string;
  showCopy?: boolean;
}

const props = withDefaults(defineProps<Props>(), {
  title: 'SQL 脚本',
  badge: '',
  dialect: 'mysql',
  readonly: true,
  tone: 'default',
  minHeight: '220px',
  maxHeight: '460px',
  placeholder: '暂无可预览脚本',
  showCopy: true
});

const emit = defineEmits<{
  (e: 'update:modelValue', value: string): void;
}>();

const copied = ref(false);

async function copySql() {
  if (!props.modelValue?.trim()) return;
  try {
    await navigator.clipboard.writeText(props.modelValue);
    copied.value = true;
    window.$message?.success('已复制到剪贴板');
    window.setTimeout(() => {
      copied.value = false;
    }, 1800);
  } catch {
    window.$message?.warning('当前浏览器环境不支持自动复制，请手动选中复制');
  }
}
</script>

<template>
  <div class="proc-code-frame" :class="tone === 'override' ? 'is-override' : ''">
    <div class="proc-code-head">
      <div class="min-w-0 flex flex-wrap items-center gap-2">
        <slot name="header-left">
          <span
            class="h-2 w-2 shrink-0 rounded-full"
            :class="tone === 'warn' || tone === 'override' ? 'bg-amber-500' : 'bg-emerald-600 dark:bg-emerald-400'"
          />
          <span class="truncate text-xs font-semibold proc-ink-1">{{ title }}</span>
          <span v-if="badge" class="proc-pill proc-pill-neutral !py-0 !text-[11px] font-mono proc-tabular">
            {{ badge }}
          </span>
        </slot>
      </div>

      <div class="flex shrink-0 items-center gap-2">
        <slot name="header-right" />
        <button
          v-if="showCopy"
          type="button"
          class="proc-tool-btn !h-6.5 !rounded-md !px-2 !text-[11.5px]"
          :disabled="!modelValue?.trim()"
          @click="copySql"
        >
          <icon-carbon-checkmark v-if="copied" class="text-12px text-emerald-700 dark:text-emerald-400" />
          <icon-carbon-copy v-else class="text-12px" />
          <span>{{ copied ? '已复制' : '复制' }}</span>
        </button>
      </div>
    </div>

    <div class="min-h-0 flex-1 overflow-hidden">
      <SqlCodeEditor
        :model-value="modelValue"
        :dialect="dialect"
        theme="catppuccin"
        :readonly="readonly"
        :borderless="true"
        :min-height="minHeight"
        :max-height="maxHeight"
        :placeholder="placeholder"
        @update:model-value="val => emit('update:modelValue', val)"
      />
    </div>
  </div>
</template>
