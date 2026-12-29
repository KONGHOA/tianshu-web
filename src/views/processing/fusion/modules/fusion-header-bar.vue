<script setup lang="tsx">
import { computed } from 'vue';
import type { DropdownOption } from 'naive-ui';
import IconCarbonActivity from '~icons/carbon/activity';
import IconCarbonCode from '~icons/carbon/code';
import IconCarbonPlay from '~icons/carbon/play';
import IconCarbonTableSplit from '~icons/carbon/table-split';
import { formatSensitivityLevel } from '../../utils/proc-copy';

defineOptions({ name: 'FusionHeaderBar' });

interface Props {
  task: Api.Processing.ProcTask;
  fusionTaskOptions: Array<{ label: string; value: string }>;
  compliance: Api.Processing.FusionCompliance | null;
  canAdd: boolean;
  canEdit: boolean;
  canSave: boolean;
  canDryRun: boolean;
  canPublish: boolean;
  canRun: boolean;
  saving: boolean;
  loadingDryRun: boolean;
  runningNow: boolean;
}

const props = defineProps<Props>();

const emit = defineEmits<{
  (e: 'back'): void;
  (e: 'switchTask', taskId: string): void;
  (e: 'newTask'): void;
  (e: 'updateTaskName', name: string): void;
  (e: 'openTargetMeta'): void;
  (e: 'openCompliance'): void;
  (e: 'dryRun'): void;
  (e: 'compileSql'): void;
  (e: 'openDdl'): void;
  (e: 'save'): void;
  (e: 'publish'): void;
  (e: 'runNow'): void;
  (e: 'openOps'): void;
}>();

const statusLabelMap: Record<string, string> = {
  PUBLISHED: '已发布',
  ONLINE: '调度中',
  OFFLINE: '已下线',
  DRAFT: '草稿',
  DRAFT_WAITING_STD: '待审批'
};

const statusLabel = computed(() => statusLabelMap[props.task.status || ''] || '');

const complianceSeal = computed(() => {
  if (!props.compliance) {
    return { cls: '', dot: 'bg-slate-400', label: '安全待检' };
  }
  const lvLabel = formatSensitivityLevel(props.compliance.recommendedSensitivityLevel).split(' ')[0];
  if (props.compliance.hasBlockingRisk) {
    return {
      cls: 'is-warn',
      dot: 'bg-amber-600 dark:bg-amber-400',
      label: `安全提醒 (${props.compliance.findings.length}) · ${lvLabel}`
    };
  }
  return {
    cls: 'is-ok',
    dot: 'bg-emerald-600 dark:bg-emerald-400',
    label: `安全合规 · ${lvLabel}`
  };
});

const overflowOptions = computed<DropdownOption[]>(() => {
  const opts: DropdownOption[] = [];
  if (props.canEdit) {
    opts.push({
      label: '预览治理脚本',
      key: 'sql',
      icon: () => <IconCarbonCode class="text-14px" />
    });
  }
  if (props.canPublish) {
    opts.push({
      label: '创建 / 演进标准表',
      key: 'ddl',
      icon: () => <IconCarbonTableSplit class="text-14px" />
    });
  }
  if (props.canRun && props.task.currentVersion && props.task.currentVersion > 0) {
    opts.push({
      label: props.runningNow ? '正在执行...' : '立即运行一次',
      key: 'run',
      disabled: props.runningNow,
      icon: () => <IconCarbonPlay class="text-14px" />
    });
  }
  if (props.task.taskId) {
    opts.push({
      label: '查看运行记录',
      key: 'ops',
      icon: () => <IconCarbonActivity class="text-14px" />
    });
  }
  return opts;
});

function handleOverflowSelect(key: string) {
  if (key === 'sql') emit('compileSql');
  else if (key === 'ddl') emit('openDdl');
  else if (key === 'run') emit('runNow');
  else if (key === 'ops') emit('openOps');
}
</script>

<template>
  <header class="proc-topbar">
    <!-- 左侧：返回、切换、新建、行内文档标题与目标表胶囊 -->
    <div class="min-w-0 flex items-center gap-1.5">
      <NTooltip trigger="hover">
        <template #trigger>
          <button type="button" class="proc-tool-btn is-icon" aria-label="返回数据处理任务清单" @click="emit('back')">
            <icon-carbon-arrow-left class="text-15px" />
          </button>
        </template>
        返回数据处理任务清单
      </NTooltip>

      <NPopover v-if="fusionTaskOptions.length" trigger="click" placement="bottom-start">
        <template #trigger>
          <button type="button" class="proc-tool-btn is-icon" aria-label="切换已有融合任务" title="切换已有融合任务">
            <icon-carbon-list class="text-15px" />
          </button>
        </template>
        <div class="w-68 space-y-2 text-xs">
          <div class="font-semibold proc-ink-1">切换多表融合任务</div>
          <NSelect
            :value="task.taskId ? String(task.taskId) : null"
            size="small"
            filterable
            :options="fusionTaskOptions"
            placeholder="搜索或选择融合任务"
            @update:value="val => emit('switchTask', String(val))"
          />
        </div>
      </NPopover>

      <NTooltip v-if="canAdd" trigger="hover">
        <template #trigger>
          <button
            type="button"
            class="proc-tool-btn is-icon"
            aria-label="新建空白多表融合任务"
            @click="emit('newTask')"
          >
            <icon-carbon-add class="text-15px" />
          </button>
        </template>
        新建空白多表融合任务
      </NTooltip>

      <span class="mx-0.5 h-4 w-px shrink-0 bg-[var(--proc-border-strong)]" />

      <NInput
        :value="task.taskName"
        size="small"
        placeholder="输入融合建模任务名称"
        class="fusion-doc-title shrink-0"
        :style="{ width: '188px' }"
        @update:value="val => emit('updateTaskName', val)"
      />

      <NTooltip trigger="hover">
        <template #trigger>
          <button
            type="button"
            class="proc-tool-btn !h-7 max-w-[196px] !px-2 font-mono !text-xs"
            @click="emit('openTargetMeta')"
          >
            <icon-carbon-data-base class="shrink-0 text-13px proc-ink-3" />
            <span class="truncate">
              {{ task.targetDbName ? `${task.targetDbName}.` : '' }}{{ task.targetTableName || '待配置目标表' }}
            </span>
          </button>
        </template>
        点击配置目标标准表位置、组织分类、安全密级与写入策略
      </NTooltip>

      <span
        v-if="task.currentVersion && task.currentVersion > 0"
        class="proc-pill proc-pill-ok hidden shrink-0 !py-0 !text-[11px] font-mono proc-tabular xl:inline-flex"
      >
        v{{ task.currentVersion }}{{ statusLabel ? ` · ${statusLabel}` : '' }}
      </span>
    </div>

    <!-- 右侧：实时合规印章 + 试跑 + 保存 + 唯一主按钮发布 + 更多溢出菜单 -->
    <div class="flex shrink-0 items-center gap-1.5">
      <button
        type="button"
        class="proc-seal hidden md:inline-flex"
        :class="complianceSeal.cls"
        @click="emit('openCompliance')"
      >
        <span class="h-1.5 w-1.5 shrink-0 rounded-full" :class="complianceSeal.dot" />
        <span>{{ complianceSeal.label }}</span>
      </button>

      <span class="mx-0.5 hidden h-4 w-px bg-[var(--proc-border-strong)] md:inline-block" />

      <button v-if="canDryRun" type="button" class="proc-tool-btn" :disabled="loadingDryRun" @click="emit('dryRun')">
        <icon-carbon-play class="text-14px" />
        <span>{{ loadingDryRun ? '试运行中...' : '抽样试运行' }}</span>
      </button>

      <button
        v-if="canSave"
        type="button"
        class="proc-tool-btn"
        :disabled="saving"
        title="保存草稿 (Ctrl+S)"
        @click="emit('save')"
      >
        <icon-carbon-save class="text-14px" />
        <span>{{ saving ? '保存中...' : '保存' }}</span>
      </button>

      <button v-if="canPublish" type="button" class="proc-primary-btn" @click="emit('publish')">
        <span>发布上线</span>
      </button>

      <NDropdown
        v-if="overflowOptions.length"
        trigger="click"
        placement="bottom-end"
        :options="overflowOptions"
        @select="key => handleOverflowSelect(String(key))"
      >
        <button type="button" class="proc-tool-btn is-icon" aria-label="更多操作">
          <icon-carbon-overflow-menu-horizontal class="text-15px" />
        </button>
      </NDropdown>
    </div>
  </header>
</template>

<style scoped>
.fusion-doc-title :deep(.n-input__input-el) {
  font-size: 13.5px;
  font-weight: 600;
}

.fusion-doc-title :deep(.n-input__border) {
  border-color: transparent;
}

.fusion-doc-title:hover :deep(.n-input__border) {
  border-color: var(--proc-border-strong);
}

.fusion-doc-title :deep(.n-input-wrapper) {
  padding-left: 6px;
  padding-right: 6px;
}
</style>
