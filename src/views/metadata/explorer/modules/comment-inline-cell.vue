<script setup lang="ts">
import { computed, nextTick, ref } from 'vue';
import type { InputInst } from 'naive-ui';

defineOptions({ name: 'CommentInlineCell' });

interface Props {
  /** 当前展示的统一注释（业务修订优先，否则物理原注释） */
  displayComment?: string;
  /** 数据库物理原注释 */
  sourceComment?: string;
  /** 是否已被业务人员修订（与物理原注释不同） */
  commentModified?: boolean;
  /** 源库物理注释是否已变动 */
  sourceCommentChanged?: '0' | '1';
  /** 修订人昵称 */
  updatedByName?: string;
  /** 修订时间 */
  updatedTime?: string;
  /** 是否允许就地编辑 */
  editable?: boolean;
  /** 多行阅读/行内块级编辑模式（用于表概览） */
  multiline?: boolean;
  /** 空注释占位文案 */
  placeholder?: string;
  /** 保存中状态 */
  saving?: boolean;
}

const props = withDefaults(defineProps<Props>(), {
  displayComment: '',
  sourceComment: '',
  commentModified: false,
  sourceCommentChanged: '0',
  updatedByName: '',
  updatedTime: '',
  editable: false,
  multiline: false,
  placeholder: '暂无注释',
  saving: false
});

const emit = defineEmits<{
  (e: 'save', comment: string): void;
  (e: 'reset'): void;
  (e: 'ackSourceChange'): void;
}>();

const editing = ref(false);
const draft = ref('');
const inputRef = ref<InputInst | null>(null);

const isModified = computed(() => Boolean(props.commentModified));
const isDrift = computed(() => props.sourceCommentChanged === '1');
const hasDisplay = computed(() => Boolean(props.displayComment && props.displayComment.trim()));
const hasHoverCard = computed(() => isModified.value || isDrift.value || (!props.multiline && hasDisplay.value));

const editorMetaText = computed(() => {
  const parts: string[] = [];
  if (props.updatedByName) parts.push(props.updatedByName);
  if (props.updatedTime) parts.push(props.updatedTime);
  return parts.join(' · ');
});

function openEditor() {
  if (!props.editable) return;
  draft.value = props.displayComment || '';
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
  const prevVal = (props.displayComment || '').trim();
  editing.value = false;
  if (nextVal === prevVal && !isDrift.value) {
    return;
  }
  emit('save', nextVal);
}

function handleReset() {
  editing.value = false;
  emit('reset');
}

function handleAckSource() {
  editing.value = false;
  emit('ackSourceChange');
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
  <!-- 多行块级模式（用于表概览统一表注释区） -->
  <div v-if="multiline" class="w-full">
    <div v-if="editing" class="flex flex-col gap-8px">
      <NInput
        ref="inputRef"
        v-model:value="draft"
        type="textarea"
        size="small"
        :autosize="{ minRows: 3, maxRows: 7 }"
        :maxlength="2000"
        show-count
        placeholder="输入简短表注释（用于表头与列表展示，Ctrl+Enter 快速保存）"
        @keydown="handleKeydown"
      />
      <div
        class="flex flex-wrap items-center justify-between gap-8px rd-6px bg-slate-50 px-10px py-6px text-12px dark:bg-white/5"
      >
        <div class="min-w-0 flex-1 truncate text-slate-500 dark:text-slate-400">
          <span>物理原注释：</span>
          <span class="text-slate-700 dark:text-slate-200">{{ sourceComment || '（源库未定义）' }}</span>
        </div>
        <div class="flex shrink-0 items-center gap-8px">
          <NButton v-if="isModified || isDrift" size="tiny" quaternary type="warning" @click="handleReset">
            还原为物理注释
          </NButton>
          <NButton size="tiny" @click="cancelEdit">取消</NButton>
          <NButton size="tiny" type="primary" :loading="saving" @click="submitSave">保存</NButton>
        </div>
      </div>
    </div>

    <div
      v-else
      class="group relative min-h-36px flex items-start justify-between gap-10px rd-6px px-10px py-8px transition-colors"
      :class="[
        isModified || isDrift
          ? 'bg-amber-50/55 border border-amber-200/70 dark:bg-amber-500/8 dark:border-amber-500/25'
          : 'bg-slate-50/70 border border-slate-200/60 dark:bg-white/4 dark:border-white/8',
        editable ? 'cursor-pointer hover:border-primary/40' : ''
      ]"
      @dblclick="openEditor"
    >
      <NPopover
        trigger="hover"
        placement="top-start"
        :delay="180"
        :disabled="!hasHoverCard"
        content-class="max-w-420px"
      >
        <template #trigger>
          <div class="min-w-0 flex flex-1 items-start gap-8px">
            <span
              v-if="isModified || isDrift"
              class="mt-6px h-7px w-7px shrink-0 rd-full bg-amber-500"
              aria-hidden="true"
            />
            <div class="min-w-0 flex-1">
              <div
                v-if="hasDisplay"
                class="whitespace-pre-wrap break-words text-13px leading-relaxed"
                :class="
                  isModified || isDrift
                    ? 'text-amber-800 dark:text-amber-200 font-500'
                    : 'text-slate-700 dark:text-slate-200'
                "
              >
                {{ displayComment }}
              </div>
              <div v-else class="text-12px text-slate-400 italic dark:text-slate-500">
                {{ placeholder }}
              </div>
              <div
                v-if="isModified || isDrift"
                class="mt-4px flex flex-wrap items-center gap-8px text-11px text-slate-400"
              >
                <span class="text-amber-600 dark:text-amber-400">已由业务修订（悬停查看物理原注释）</span>
                <span v-if="editorMetaText">{{ editorMetaText }}</span>
                <NTag v-if="isDrift" size="tiny" :bordered="false" type="warning">源库注释已变</NTag>
              </div>
            </div>
          </div>
        </template>

        <!-- 悬停溯源浮层（多行模式） -->
        <div class="w-360px flex flex-col gap-10px text-12px">
          <div class="flex items-center justify-between gap-8px">
            <div class="flex items-center gap-6px font-600">
              <span class="h-6px w-6px rd-full bg-amber-500" />
              <span class="text-amber-700 dark:text-amber-300">
                {{ isDrift ? '源库物理注释已发生变动' : '业务已修订表注释' }}
              </span>
            </div>
            <span v-if="editorMetaText" class="text-11px text-slate-400">{{ editorMetaText }}</span>
          </div>
          <div>
            <div class="mb-3px text-11px text-slate-400">当前业务注释</div>
            <div class="whitespace-pre-wrap break-words text-slate-700 dark:text-slate-200">
              {{ displayComment || '（空）' }}
            </div>
          </div>
          <div
            class="rd-6px border p-8px"
            :class="
              isDrift
                ? 'border-amber-300/80 bg-amber-50/60 dark:border-amber-500/35 dark:bg-amber-950/25'
                : 'border-slate-200/80 bg-slate-50 dark:border-white/10 dark:bg-white/5'
            "
          >
            <div
              class="mb-3px text-11px"
              :class="isDrift ? 'text-amber-700 font-600 dark:text-amber-300' : 'text-slate-400'"
            >
              {{ isDrift ? '源库最新物理注释' : '数据库物理原注释' }}
            </div>
            <div class="whitespace-pre-wrap break-words text-slate-600 dark:text-slate-300">
              {{ sourceComment || '（源库未定义物理注释）' }}
            </div>
          </div>
          <div v-if="editable" class="flex items-center justify-end gap-8px pt-2px">
            <template v-if="isDrift">
              <NButton size="tiny" secondary @click="handleAckSource">保留当前注释</NButton>
              <NButton size="tiny" type="warning" @click="handleReset">同步为最新物理注释</NButton>
            </template>
            <template v-else>
              <NButton size="tiny" quaternary type="warning" @click="handleReset">还原为物理注释</NButton>
              <NButton size="tiny" type="primary" ghost @click="openEditor">编辑</NButton>
            </template>
          </div>
        </div>
      </NPopover>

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
        {{ hasDisplay ? '编辑' : '补充' }}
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
        <NPopover
          trigger="hover"
          placement="top-start"
          :delay="180"
          :disabled="editing || !hasHoverCard"
          content-class="max-w-420px"
        >
          <template #trigger>
            <div class="min-w-0 flex flex-1 items-center gap-6px">
              <span v-if="isModified || isDrift" class="h-6px w-6px shrink-0 rd-full bg-amber-500" aria-hidden="true" />
              <span
                v-if="hasDisplay"
                class="truncate text-12px"
                :class="
                  isModified || isDrift
                    ? 'text-amber-700 dark:text-amber-300 font-500 underline decoration-amber-400/60 decoration-dashed underline-offset-3'
                    : 'text-slate-700 dark:text-slate-200'
                "
              >
                {{ displayComment }}
              </span>
              <span v-else class="text-12px text-slate-400 italic dark:text-slate-500">
                {{ placeholder }}
              </span>
              <NTag v-if="isDrift" size="tiny" :bordered="false" type="warning" class="shrink-0">源已变</NTag>
            </div>
          </template>

          <!-- 悬停浮层：已修订/变动展示结构化溯源卡，原生注释展示全文 -->
          <div v-if="isModified || isDrift" class="w-340px flex flex-col gap-10px text-12px">
            <div class="flex items-center justify-between gap-8px">
              <div class="flex items-center gap-6px font-600">
                <span class="h-6px w-6px rd-full bg-amber-500" />
                <span class="text-amber-700 dark:text-amber-300">
                  {{ isDrift ? '源库物理注释已变动' : '业务已修订注释' }}
                </span>
              </div>
              <span v-if="editorMetaText" class="text-11px text-slate-400">{{ editorMetaText }}</span>
            </div>

            <div>
              <div class="mb-3px text-11px text-slate-400">当前注释</div>
              <div class="whitespace-pre-wrap break-words text-slate-700 dark:text-slate-200">
                {{ displayComment || '（空）' }}
              </div>
            </div>

            <div
              class="rd-6px border p-8px"
              :class="
                isDrift
                  ? 'border-amber-300/80 bg-amber-50/60 dark:border-amber-500/35 dark:bg-amber-950/25'
                  : 'border-slate-200/80 bg-slate-50 dark:border-white/10 dark:bg-white/5'
              "
            >
              <div
                class="mb-3px text-11px"
                :class="isDrift ? 'text-amber-700 font-600 dark:text-amber-300' : 'text-slate-400'"
              >
                {{ isDrift ? '源库最新物理注释' : '数据库物理原注释' }}
              </div>
              <div class="whitespace-pre-wrap break-words text-slate-600 dark:text-slate-300">
                {{ sourceComment || '（源库未定义物理注释）' }}
              </div>
            </div>

            <div v-if="editable" class="flex items-center justify-end gap-8px pt-2px">
              <template v-if="isDrift">
                <NButton size="tiny" secondary @click.stop="handleAckSource">保留当前</NButton>
                <NButton size="tiny" type="warning" @click.stop="handleReset">同步物理注释</NButton>
              </template>
              <template v-else>
                <NButton size="tiny" quaternary type="warning" @click.stop="handleReset">还原物理注释</NButton>
                <NButton size="tiny" type="primary" ghost @click.stop="openEditor">编辑</NButton>
              </template>
            </div>
          </div>

          <div v-else class="max-w-320px flex flex-col gap-4px text-12px">
            <div class="whitespace-pre-wrap break-words text-slate-700 dark:text-slate-200">
              {{ displayComment }}
            </div>
            <div class="text-11px text-slate-400">来源：数据库物理注释</div>
          </div>
        </NPopover>

        <NButton
          v-if="editable"
          size="tiny"
          quaternary
          type="primary"
          class="shrink-0 opacity-0 transition-opacity group-hover:opacity-100"
          title="编辑注释（支持双击单元格）"
          @click.stop="openEditor"
        >
          <template #icon>
            <span class="i-carbon-edit text-13px" />
          </template>
        </NButton>
      </div>
    </template>

    <!-- 锚定式就地编辑浮层 -->
    <div class="w-400px max-w-88vw flex flex-col gap-8px p-2px">
      <div class="flex items-center justify-between text-12px">
        <span class="text-slate-700 font-600 dark:text-slate-200">编辑注释</span>
        <span class="text-11px text-slate-400">Ctrl+Enter 保存 · Esc 取消</span>
      </div>
      <NInput
        ref="inputRef"
        v-model:value="draft"
        type="textarea"
        size="small"
        :autosize="{ minRows: 2, maxRows: 5 }"
        :maxlength="2000"
        show-count
        placeholder="输入简洁准确的中文注释；清空可还原为物理原注释"
        @keydown="handleKeydown"
      />
      <div class="rd-6px bg-slate-50 px-8px py-6px text-11px text-slate-500 dark:bg-white/5 dark:text-slate-400">
        <span>物理原注释：</span>
        <span class="text-slate-700 dark:text-slate-200">{{ sourceComment || '（源库未定义）' }}</span>
      </div>
      <div class="flex items-center justify-between gap-8px pt-2px">
        <div>
          <NButton v-if="isModified || isDrift" size="tiny" quaternary type="warning" @click="handleReset">
            还原为物理注释
          </NButton>
        </div>
        <div class="flex items-center gap-6px">
          <NButton size="tiny" @click="cancelEdit">取消</NButton>
          <NButton size="tiny" type="primary" :loading="saving" @click="submitSave">保存</NButton>
        </div>
      </div>
    </div>
  </NPopover>
</template>
