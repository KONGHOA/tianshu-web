<script setup lang="tsx">
import { computed } from 'vue';
import type { DropdownOption } from 'naive-ui';
import IconCarbonArrowUpRight from '~icons/carbon/arrow-up-right';
import IconCarbonCatalog from '~icons/carbon/catalog';
import IconCarbonDataStructured from '~icons/carbon/data-structured';
import IconCarbonTableSplit from '~icons/carbon/table-split';

defineOptions({ name: 'FusionCanvasToolbar' });

interface Props {
  fusionStrategy: string;
  dedupKeyCols: string[];
  dedupOrderCol: string | null;
  dedupOrderDir: string;
  filterNullEntityKeys: boolean;
  includePublicCols: '0' | '1';
  filterMode: 'ALL' | 'UNMAPPED' | 'WARN';
  totalColCount: number;
  unmappedRowCount: number;
  warnCellCount: number;
  warnRowCount: number;
  targetColSelectOptions: Array<{ label: string; value: string }>;
  survivorshipPolicyOptions: Array<{ label: string; value: string }>;
}

const props = defineProps<Props>();

const emit = defineEmits<{
  (e: 'update:fusionStrategy', val: string): void;
  (e: 'update:dedupKeyCols', val: string[]): void;
  (e: 'update:dedupOrderCol', val: string | null): void;
  (e: 'update:dedupOrderDir', val: string): void;
  (e: 'update:filterNullEntityKeys', val: boolean): void;
  (e: 'update:includePublicCols', val: '0' | '1'): void;
  (e: 'update:filterMode', val: 'ALL' | 'UNMAPPED' | 'WARN'): void;
  (e: 'applyBatchPolicy', policy: string): void;
  (e: 'openFieldPicker', tab: 'table' | 'model' | 'element'): void;
  (e: 'openStandardCenter'): void;
  (e: 'openAddBranch'): void;
}>();

const isFieldSurvivorship = computed(() => props.fusionStrategy === 'FIELD_SURVIVORSHIP');
const needsStrategyConfig = computed(
  () => props.fusionStrategy === 'ROW_PRIORITY_DEDUP' || props.fusionStrategy === 'FIELD_SURVIVORSHIP'
);

const strategySummary = computed(() => {
  const keyCnt = props.dedupKeyCols.length;
  if (isFieldSurvivorship.value) {
    return keyCnt > 0 ? `归并主键 ${keyCnt} 列 · ${props.filterNullEntityKeys ? '过滤空主键' : '保留空主键'}` : '未设归并主键';
  }
  return keyCnt > 0 ? `去重主键 ${keyCnt} 列 · ${props.dedupOrderDir === 'ASC' ? '最早优先' : '最新优先'}` : '未设去重主键';
});

const addTargetColOptions: DropdownOption[] = [
  {
    label: '从已标准化表选字段',
    key: 'table',
    icon: () => <IconCarbonTableSplit class="text-14px" />
  },
  {
    label: '从标准逻辑模型导入',
    key: 'model',
    icon: () => <IconCarbonDataStructured class="text-14px" />
  },
  {
    label: '从已审批数据元库选择',
    key: 'element',
    icon: () => <IconCarbonCatalog class="text-14px" />
  },
  { type: 'divider', key: 'div-std' },
  {
    label: '前往数据标准中心注册新数据元',
    key: 'stdCenter',
    icon: () => <IconCarbonArrowUpRight class="text-14px" />
  }
];

function handleAddColSelect(key: string) {
  if (key === 'stdCenter') {
    emit('openStandardCenter');
  } else if (key === 'table' || key === 'model' || key === 'element') {
    emit('openFieldPicker', key);
  }
}
</script>

<template>
  <div class="proc-subbar">
    <!-- 左侧：收敛模式分段控件 + 按需收敛策略弹层（彻底消除第 3 行常驻工具条） -->
    <div class="flex flex-wrap items-center gap-2">
      <div class="proc-segmented" role="tablist" aria-label="多源融合策略">
        <button
          type="button"
          role="tab"
          :aria-selected="fusionStrategy === 'UNION_ALL_ONLY'"
          class="proc-seg-btn"
          :class="{ 'is-selected': fusionStrategy === 'UNION_ALL_ONLY' }"
          @click="emit('update:fusionStrategy', 'UNION_ALL_ONLY')"
        >
          多源明细汇聚
        </button>
        <button
          type="button"
          role="tab"
          :aria-selected="fusionStrategy === 'ROW_PRIORITY_DEDUP'"
          class="proc-seg-btn"
          :class="{ 'is-selected': fusionStrategy === 'ROW_PRIORITY_DEDUP' }"
          @click="emit('update:fusionStrategy', 'ROW_PRIORITY_DEDUP')"
        >
          行级去重
        </button>
        <button
          type="button"
          role="tab"
          :aria-selected="fusionStrategy === 'FIELD_SURVIVORSHIP'"
          class="proc-seg-btn"
          :class="{ 'is-selected': fusionStrategy === 'FIELD_SURVIVORSHIP' }"
          @click="emit('update:fusionStrategy', 'FIELD_SURVIVORSHIP')"
        >
          字段级归并融合
        </button>
      </div>

      <!-- 策略配置弹层（仅去重或归并融合模式显示） -->
      <NPopover v-if="needsStrategyConfig" trigger="click" placement="bottom-start">
        <template #trigger>
          <button
            type="button"
            class="proc-tool-btn !h-7.5 !text-xs"
            :class="
              dedupKeyCols.length === 0
                ? '!border-[var(--proc-warn-border)] !bg-[var(--proc-warn-soft)] !text-[var(--proc-warn)]'
                : ''
            "
          >
            <icon-carbon-settings class="text-13px" />
            <span>{{ strategySummary }}</span>
            <icon-carbon-chevron-down class="text-12px" />
          </button>
        </template>

        <div class="w-[340px] space-y-3 text-xs">
          <div class="font-semibold proc-ink-1">
            {{ isFieldSurvivorship ? '字段级归并融合策略' : '行级优先去重策略' }}
          </div>

          <div>
            <div class="mb-1 proc-ink-2">{{ isFieldSurvivorship ? '主记录归并主键列' : '去重分组主键列' }}</div>
            <NSelect
              :value="dedupKeyCols"
              size="small"
              multiple
              filterable
              :options="targetColSelectOptions"
              placeholder="选择实体主键列"
              @update:value="val => emit('update:dedupKeyCols', val)"
            />
          </div>

          <div class="grid grid-cols-1 gap-2" :class="fusionStrategy === 'ROW_PRIORITY_DEDUP' ? 'grid-cols-2' : ''">
            <div>
              <div class="mb-1 proc-ink-2">{{ isFieldSurvivorship ? '默认时间排序列' : '同级排序列' }}</div>
              <NSelect
                :value="dedupOrderCol"
                size="small"
                clearable
                :options="targetColSelectOptions"
                placeholder="默认分支事件时间"
                @update:value="val => emit('update:dedupOrderCol', val)"
              />
            </div>

            <div v-if="fusionStrategy === 'ROW_PRIORITY_DEDUP'">
              <div class="mb-1 proc-ink-2">保留方向</div>
              <NSelect
                :value="dedupOrderDir"
                size="small"
                :options="[
                  { label: '最新优先', value: 'DESC' },
                  { label: '最早优先', value: 'ASC' }
                ]"
                @update:value="val => emit('update:dedupOrderDir', val)"
              />
            </div>
          </div>

          <div
            v-if="isFieldSurvivorship"
            class="flex items-center justify-between gap-2 rounded-lg border border-[var(--proc-border)] p-2"
          >
            <div>
              <div class="font-medium proc-ink-1">自动过滤空主键记录</div>
              <div class="text-[11px] proc-ink-3">防止空主键记录被错误归并为同一主体</div>
            </div>
            <NSwitch
              :value="filterNullEntityKeys"
              size="small"
              @update:value="val => emit('update:filterNullEntityKeys', val)"
            />
          </div>

          <div v-if="isFieldSurvivorship">
            <div class="mb-1 proc-ink-2">批量套用多源字段取值规则（非主键列）</div>
            <NSelect
              :value="null"
              size="small"
              :options="survivorshipPolicyOptions"
              placeholder="一键套用至全部非主键列"
              @update:value="val => emit('applyBatchPolicy', String(val))"
            />
          </div>
        </div>
      </NPopover>
    </div>

    <!-- 右侧：统一添加目标列下拉 + 公共列开关 + 视图筛选 + 添加分支 -->
    <div class="flex flex-wrap items-center gap-2">
      <NDropdown
        trigger="click"
        placement="bottom-end"
        :options="addTargetColOptions"
        @select="key => handleAddColSelect(String(key))"
      >
        <button type="button" class="proc-tool-btn !h-7.5 !text-xs">
          <icon-carbon-add class="text-13px" />
          <span>添加目标列</span>
          <icon-carbon-chevron-down class="text-12px" />
        </button>
      </NDropdown>

      <div class="flex items-center gap-1.5 text-xs proc-ink-2">
        <span>公共列</span>
        <NSwitch
          :value="includePublicCols"
          size="small"
          checked-value="1"
          unchecked-value="0"
          @update:value="val => emit('update:includePublicCols', val === '1' ? '1' : '0')"
        />
      </div>

      <span class="h-4 w-px bg-[var(--proc-border-strong)]" />

      <div class="proc-segmented">
        <button
          type="button"
          class="proc-seg-btn"
          :class="{ 'is-selected': filterMode === 'ALL' }"
          @click="emit('update:filterMode', 'ALL')"
        >
          全部 {{ totalColCount }}
        </button>
        <button
          type="button"
          class="proc-seg-btn"
          :class="{ 'is-selected': filterMode === 'UNMAPPED' }"
          @click="emit('update:filterMode', 'UNMAPPED')"
        >
          未映射 {{ unmappedRowCount }}
        </button>
        <NTooltip trigger="hover">
          <template #trigger>
            <button
              type="button"
              class="proc-seg-btn"
              :class="{ 'is-selected': filterMode === 'WARN' }"
              @click="emit('update:filterMode', 'WARN')"
            >
              告警 {{ warnCellCount }}
            </button>
          </template>
          共 {{ warnCellCount }} 处分支级告警（涉及 {{ warnRowCount }} 个目标列），点击仅看含告警的目标行
        </NTooltip>
      </div>

      <button type="button" class="proc-tool-btn is-active !h-7.5 !text-xs" @click="emit('openAddBranch')">
        <icon-carbon-add class="text-13px" />
        <span>添加分支</span>
      </button>
    </div>
  </div>
</template>
