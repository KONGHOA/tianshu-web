<script setup lang="tsx">
import { computed, ref } from 'vue';
import type { DropdownOption } from 'naive-ui';
import IconCarbonArrowLeft from '~icons/carbon/arrow-left';
import IconCarbonArrowRight from '~icons/carbon/arrow-right';
import IconCarbonFlash from '~icons/carbon/flash';
import IconCarbonPlay from '~icons/carbon/play';
import IconCarbonPower from '~icons/carbon/power';
import IconCarbonSettings from '~icons/carbon/settings';
import IconCarbonTrashCan from '~icons/carbon/trash-can';

defineOptions({ name: 'FusionMatrixGrid' });

interface PublicColDesc {
  name: string;
  comment: string;
  type: string;
  expr: string;
}

interface Props {
  loading: boolean;
  task: Api.Processing.ProcTask;
  visibleBizColumns: Api.Processing.ProcTaskColumn[];
  activeBizCount: number;
  branches: Api.Processing.ProcFusionBranch[];
  isFieldSurvivorship: boolean;
  entityKeyLowerSet: Set<string>;
  typePresets: Array<{ label: string; value: string }>;
  survivorshipPolicyOptions: Array<{ label: string; value: string }>;
  targetColSelectOptions: Array<{ label: string; value: string }>;
  sixPublicCols: PublicColDesc[];
  canEdit: boolean;
  canDryRun: boolean;
  autoMappingBranchCode: string | null;
  dryRunningBranchCode: string | null;
  getCell: (col: Api.Processing.ProcTaskColumn, br: Api.Processing.ProcFusionBranch) => Api.Processing.ProcFusionCell | null;
  getBranchCoverage: (br: Api.Processing.ProcFusionBranch) => { mapped: number; total: number; pct: number };
  isBranchSameWarehouse: (br: Api.Processing.ProcFusionBranch) => boolean;
  hasPreDedupJoin: (br: Api.Processing.ProcFusionBranch) => boolean;
  isOrderAwarePolicy: (policy?: string | null) => boolean;
}

const props = defineProps<Props>();

const emit = defineEmits<{
  (e: 'toggleKeyCol', col: Api.Processing.ProcTaskColumn): void;
  (e: 'moveTargetCol', col: Api.Processing.ProcTaskColumn, delta: number): void;
  (e: 'removeTargetCol', col: Api.Processing.ProcTaskColumn): void;
  (e: 'openCellEditor', col: Api.Processing.ProcTaskColumn, br: Api.Processing.ProcFusionBranch): void;
  (e: 'openFieldPicker', tab: 'table' | 'model' | 'element'): void;
  (e: 'openAddBranch'): void;
  (e: 'moveBranch', idx: number, delta: number): void;
  (e: 'toggleBranchEnabled', br: Api.Processing.ProcFusionBranch): void;
  (e: 'removeBranch', idx: number): void;
  (e: 'openBranchDrawer', br: Api.Processing.ProcFusionBranch, tab: 'join' | 'where' | 'basic'): void;
  (e: 'autoMapBranch', br: Api.Processing.ProcFusionBranch): void;
  (e: 'dryRunBranch', br: Api.Processing.ProcFusionBranch): void;
}>();

const colSearch = ref('');
const showPublicFooter = ref(false);

const displayedColumns = computed(() => {
  const kw = colSearch.value.trim().toLowerCase();
  if (!kw) return props.visibleBizColumns;
  return props.visibleBizColumns.filter(
    c =>
      (c.targetColName || '').toLowerCase().includes(kw) ||
      (c.deCnName || '').toLowerCase().includes(kw) ||
      (c.targetColComment || '').toLowerCase().includes(kw) ||
      (c.deInternalId || '').toLowerCase().includes(kw)
  );
});

function policyShortLabel(policy?: string | null) {
  const hit = props.survivorshipPolicyOptions.find(o => o.value === (policy || 'SOURCE_PRIORITY'));
  return hit ? hit.label : '权威源优先';
}

function getBranchMenuOptions(br: Api.Processing.ProcFusionBranch, idx: number): DropdownOption[] {
  const opts: DropdownOption[] = [];
  if (props.canEdit) {
    opts.push({
      label: props.autoMappingBranchCode === br.branchCode ? '正在智能映射...' : '一键智能映射整列',
      key: 'autoMap',
      disabled: props.autoMappingBranchCode === br.branchCode,
      icon: () => <IconCarbonFlash class="text-14px" />
    });
  }
  if (props.canDryRun) {
    opts.push({
      label: props.dryRunningBranchCode === br.branchCode ? '试运行中...' : '单路分支试运行',
      key: 'dryRun',
      disabled: props.dryRunningBranchCode === br.branchCode,
      icon: () => <IconCarbonPlay class="text-14px" />
    });
  }
  opts.push({
    label: '基础属性与增量水位',
    key: 'basic',
    icon: () => <IconCarbonSettings class="text-14px" />
  });
  opts.push({ type: 'divider', key: 'div-order' });
  opts.push({
    label: '提高优先级（左移）',
    key: 'moveLeft',
    disabled: idx === 0,
    icon: () => <IconCarbonArrowLeft class="text-14px" />
  });
  opts.push({
    label: '降低优先级（右移）',
    key: 'moveRight',
    disabled: idx === props.branches.length - 1,
    icon: () => <IconCarbonArrowRight class="text-14px" />
  });
  opts.push({
    label: br.enabled === '0' ? '重新启用该分支' : '暂时停用该分支',
    key: 'toggleEnabled',
    icon: () => <IconCarbonPower class="text-14px" />
  });
  opts.push({ type: 'divider', key: 'div-del' });
  opts.push({
    label: () => <span class="text-rose-700 dark:text-rose-400">移除此来源分支</span>,
    key: 'remove',
    icon: () => <IconCarbonTrashCan class="text-14px text-rose-700 dark:text-rose-400" />
  });
  return opts;
}

function handleBranchMenuSelect(key: string, br: Api.Processing.ProcFusionBranch, idx: number) {
  if (key === 'autoMap') emit('autoMapBranch', br);
  else if (key === 'dryRun') emit('dryRunBranch', br);
  else if (key === 'basic') emit('openBranchDrawer', br, 'basic');
  else if (key === 'moveLeft') emit('moveBranch', idx, -1);
  else if (key === 'moveRight') emit('moveBranch', idx, 1);
  else if (key === 'toggleEnabled') emit('toggleBranchEnabled', br);
  else if (key === 'remove') {
    if (window.$dialog) {
      window.$dialog.warning({
        title: '确认移除来源分支',
        content: `移除分支「${br.branchName}」后，该分支对应的全部映射格将同步清除。`,
        positiveText: '确认移除',
        negativeText: '取消',
        onPositiveClick: () => emit('removeBranch', idx)
      });
    } else {
      emit('removeBranch', idx);
    }
  }
}
</script>

<template>
  <NSpin
    :show="loading"
    class="min-h-0 flex flex-1 flex-col overflow-hidden"
    content-class="min-h-0 flex flex-1 flex-col overflow-hidden"
  >
    <div class="min-h-0 flex-1 overflow-auto">
      <table class="w-full border-collapse text-[12.5px]">
        <!-- 吸顶 2 行表头（总高 ~72px，向下滚动永不丢失分支名） -->
        <thead class="sticky top-0 z-20">
          <tr class="border-b border-[var(--proc-border-strong)] bg-[var(--proc-bg-recessed)]">
            <!-- 左上角精简冻结表头（固定 304px，彻底告别 608px 挤爆源分支） -->
            <th
              class="sticky left-0 z-30 min-w-[304px] w-[304px] border-r border-[var(--proc-border-strong)] bg-[var(--proc-bg-recessed)] px-3 py-2 text-left align-middle shadow-[4px_0_10px_-6px_rgba(15,23,42,0.12)]"
            >
              <div class="flex items-center justify-between gap-2">
                <div class="flex items-center gap-1.5">
                  <span class="text-xs font-semibold proc-ink-1">目标标准字段</span>
                  <span class="proc-pill proc-pill-ok !px-1.5 !py-0 !text-[10.5px] proc-tabular">
                    {{ activeBizCount }} 列 · 100% 已审
                  </span>
                </div>
              </div>
              <div class="mt-1.5">
                <NInput v-model:value="colSearch" size="tiny" clearable placeholder="快速筛选目标字段名或中文名...">
                  <template #prefix>
                    <icon-carbon-search class="text-12px proc-ink-3" />
                  </template>
                </NInput>
              </div>
            </th>

            <!-- 右侧各来源分支精简 2 行表头（244px 宽，菜单收拢冗余图标） -->
            <th
              v-for="(br, bIdx) in branches"
              :key="br.branchCode"
              class="min-w-[244px] w-[244px] border-r border-[var(--proc-border)] bg-[var(--proc-bg-recessed)] px-3 py-2 text-left align-top transition-opacity"
              :class="br.enabled === '0' ? 'opacity-55' : ''"
            >
              <!-- 第 1 行：优先级 + 分支标题 + 溢出操作菜单 -->
              <div class="flex items-center justify-between gap-1.5">
                <div class="min-w-0 flex items-center gap-1.5">
                  <span
                    class="inline-flex h-4.5 shrink-0 items-center rounded bg-[var(--proc-ink-1)] px-1.5 font-mono text-[10.5px] font-semibold text-[var(--proc-bg-surface)] proc-tabular"
                  >
                    P{{ br.priorityOrder }}
                  </span>
                  <span class="truncate text-[13px] font-semibold proc-ink-1" :title="br.branchName">
                    {{ br.branchName }}
                  </span>
                  <span v-if="br.enabled === '0'" class="proc-pill proc-pill-neutral !px-1 !py-0 !text-[10px]">
                    停用
                  </span>
                </div>

                <div class="flex shrink-0 items-center gap-1">
                  <span
                    class="font-mono text-[11px] font-semibold proc-tabular"
                    :class="
                      getBranchCoverage(br).total > 0 && getBranchCoverage(br).mapped === getBranchCoverage(br).total
                        ? 'text-emerald-700 dark:text-emerald-400'
                        : 'proc-ink-3'
                    "
                    title="已映射字段比例"
                  >
                    {{ getBranchCoverage(br).mapped }}/{{ getBranchCoverage(br).total }}
                  </span>

                  <NDropdown
                    trigger="click"
                    placement="bottom-end"
                    :options="getBranchMenuOptions(br, bIdx)"
                    @select="key => handleBranchMenuSelect(String(key), br, bIdx)"
                  >
                    <button
                      type="button"
                      class="proc-row-icon-btn !h-6 !w-6"
                      :aria-label="`分支 ${br.branchName} 更多操作`"
                    >
                      <icon-carbon-overflow-menu-horizontal class="text-14px" />
                    </button>
                  </NDropdown>
                </div>
              </div>

              <!-- 第 2 行：物理表路径 + 同库/跨源圆点 + 关联/筛选芯片 -->
              <div class="mt-1.5 flex items-center justify-between gap-1.5">
                <div class="min-w-0 flex items-center gap-1.5">
                  <span
                    class="h-1.5 w-1.5 shrink-0 rounded-full"
                    :class="
                      isBranchSameWarehouse(br)
                        ? 'bg-emerald-600 dark:bg-emerald-400'
                        : 'bg-amber-600 dark:bg-amber-400'
                    "
                    :title="isBranchSameWarehouse(br) ? '同数仓直连下推' : '跨源桥接接入'"
                  />
                  <span
                    class="truncate font-mono text-[11.5px] proc-ink-2"
                    :title="`${br.mainDbName ? `${br.mainDbName}.` : ''}${br.mainTableName}`"
                  >
                    {{ br.mainTableName }}
                  </span>
                </div>

                <div class="flex shrink-0 items-center gap-1">
                  <button
                    type="button"
                    class="proc-pill cursor-pointer border-0 !px-1.5 !py-0 !text-[10.5px] transition-opacity hover:opacity-85"
                    :class="br.joinsJson.length > 0 ? 'proc-pill-accent' : 'proc-pill-neutral'"
                    :title="hasPreDedupJoin(br) ? '已配置关联补全且开启关联前去重' : '配置关联补全表'"
                    @click="emit('openBranchDrawer', br, 'join')"
                  >
                    <icon-carbon-security
                      v-if="hasPreDedupJoin(br)"
                      class="text-11px text-emerald-700 dark:text-emerald-400"
                    />
                    <span>{{ br.joinsJson.length > 0 ? `关联 ${br.joinsJson.length}` : '+ 关联' }}</span>
                  </button>

                  <button
                    type="button"
                    class="proc-pill cursor-pointer border-0 !px-1.5 !py-0 !text-[10.5px] transition-opacity hover:opacity-85"
                    :class="
                      br.whereConditionsJson.length > 0 || br.whereClause ? 'proc-pill-warn' : 'proc-pill-neutral'
                    "
                    title="配置分支数据筛选条件"
                    @click="emit('openBranchDrawer', br, 'where')"
                  >
                    筛选{{
                      br.whereConditionsJson.length + (br.whereClause ? 1 : 0) > 0
                        ? ` ${br.whereConditionsJson.length + (br.whereClause ? 1 : 0)}`
                        : ''
                    }}
                  </button>
                </div>
              </div>
            </th>

            <!-- 最右侧紧凑新增分支表头 -->
            <th class="min-w-[136px] w-[136px] bg-[var(--proc-bg-recessed)] px-2.5 py-2 text-center align-middle">
              <button
                type="button"
                class="proc-tool-btn w-full justify-center !h-9 border-dashed !text-xs"
                @click="emit('openAddBranch')"
              >
                <icon-carbon-add class="text-14px" />
                <span>新增分支</span>
              </button>
            </th>
          </tr>
        </thead>

        <tbody>
          <!-- 空状态引导 -->
          <tr v-if="!displayedColumns.length">
            <td :colspan="branches.length + 2" class="py-16 text-center">
              <div class="mb-3 text-[13px] font-medium proc-ink-2">
                {{
                  activeBizCount === 0
                    ? '先从已审批标准表、逻辑模型或数据元库构建左侧目标标准表结构'
                    : '当前筛选条件下无匹配的目标字段'
                }}
              </div>
              <div v-if="activeBizCount === 0" class="flex justify-center gap-2">
                <button type="button" class="proc-primary-btn" @click="emit('openFieldPicker', 'table')">
                  <icon-carbon-add class="text-14px" />
                  <span>从已标准化表选字段</span>
                </button>
                <button type="button" class="proc-tool-btn" @click="emit('openFieldPicker', 'model')">
                  从逻辑模型导入
                </button>
                <button type="button" class="proc-tool-btn" @click="emit('openFieldPicker', 'element')">
                  从已审批数据元库选择
                </button>
              </div>
            </td>
          </tr>

          <!-- 矩阵主体行（统一斑马纹，冻结列与右侧格严丝合缝） -->
          <tr
            v-for="(col, cIdx) in displayedColumns"
            :key="`${col.targetColName}-${cIdx}`"
            class="group border-b border-[var(--proc-border)] transition-colors hover:bg-[var(--proc-bg-hover)]"
            :class="cIdx % 2 === 1 ? 'bg-[var(--proc-bg-recessed)]' : 'bg-[var(--proc-bg-surface)]'"
          >
            <!-- 左侧 304px 精简 2 行目标字段定义（补齐缺失的下移按钮 + 行内点击切换裁决芯片） -->
            <td
              class="sticky left-0 z-10 border-r border-[var(--proc-border-strong)] px-3 py-2 align-middle shadow-[4px_0_10px_-6px_rgba(15,23,42,0.08)]"
              :class="cIdx % 2 === 1 ? 'bg-[var(--proc-bg-recessed)]' : 'bg-[var(--proc-bg-surface)]'"
            >
              <div class="flex flex-col gap-1">
                <!-- 行 1：主键徽标 + 物理名 + 类型 + 上下移动/移除 -->
                <div class="flex items-center gap-1.5">
                  <NTooltip trigger="hover">
                    <template #trigger>
                      <button
                        type="button"
                        :aria-label="col.isKeyCol === '1' ? '取消排序主键' : '设为排序主键'"
                        class="inline-flex h-5 shrink-0 cursor-pointer items-center justify-center rounded px-1 font-mono text-[10px] font-semibold transition-colors"
                        :class="
                          col.isKeyCol === '1'
                            ? 'bg-[var(--proc-warn-soft)] text-[var(--proc-warn)] ring-1 ring-[var(--proc-warn-border)]'
                            : 'border border-[var(--proc-border-strong)] bg-transparent proc-ink-3 hover:text-[var(--proc-ink-1)]'
                        "
                        @click="emit('toggleKeyCol', col)"
                      >
                        主
                      </button>
                    </template>
                    {{ col.isKeyCol === '1' ? '已设为目标表排序主键（点击取消）' : '点击设为目标表排序主键' }}
                  </NTooltip>

                  <NInput
                    v-model:value="col.targetColName"
                    size="tiny"
                    class="fusion-inline-input min-w-0 flex-1 font-mono text-xs"
                    placeholder="字段名"
                  />

                  <NPopover trigger="click" placement="bottom-start">
                    <template #trigger>
                      <button
                        type="button"
                        class="proc-pill proc-pill-neutral shrink-0 cursor-pointer !px-1.5 !py-0 !text-[10.5px] font-mono hover:border-[var(--proc-accent-border)]"
                        title="点击修改目标列数据类型"
                      >
                        {{ col.targetDataType || 'VARCHAR(255)' }}
                      </button>
                    </template>
                    <div class="w-48 space-y-1.5 text-xs">
                      <div class="font-semibold proc-ink-1">目标列数据类型</div>
                      <NSelect v-model:value="col.targetDataType" size="tiny" filterable tag :options="typePresets" />
                    </div>
                  </NPopover>

                  <div class="flex shrink-0 items-center opacity-70 transition-opacity group-hover:opacity-100">
                    <button
                      type="button"
                      class="proc-row-icon-btn !h-5.5 !w-5.5"
                      aria-label="上移字段"
                      :disabled="cIdx === 0"
                      @click="emit('moveTargetCol', col, -1)"
                    >
                      <icon-carbon-arrow-up class="text-12px" />
                    </button>
                    <button
                      type="button"
                      class="proc-row-icon-btn !h-5.5 !w-5.5"
                      aria-label="下移字段"
                      :disabled="cIdx === displayedColumns.length - 1"
                      @click="emit('moveTargetCol', col, 1)"
                    >
                      <icon-carbon-arrow-down class="text-12px" />
                    </button>
                    <button
                      type="button"
                      class="proc-row-icon-btn is-danger !h-5.5 !w-5.5"
                      aria-label="移除字段"
                      @click="emit('removeTargetCol', col)"
                    >
                      <icon-carbon-close class="text-12px" />
                    </button>
                  </div>
                </div>

                <!-- 行 2：中文名 + 已审数据元编码 +（归并融合模式）行内点击取值规则芯片 -->
                <div class="flex items-center justify-between gap-2 pl-6">
                  <div class="min-w-0 flex items-center gap-1.5 text-[11.5px]">
                    <span class="truncate font-medium proc-ink-2" :title="col.deCnName || col.targetColComment">
                      {{ col.deCnName || col.targetColComment || '-' }}
                    </span>
                    <span class="shrink-0 font-mono text-[10.5px] text-emerald-700 dark:text-emerald-400">
                      {{ col.deInternalId || '' }}
                    </span>
                  </div>

                  <!-- 字段级归并融合行内取值规则芯片（替代原 166px 常驻下拉列） -->
                  <template v-if="isFieldSurvivorship">
                    <span
                      v-if="entityKeyLowerSet.has((col.targetColName || '').toLowerCase())"
                      class="proc-pill proc-pill-warn shrink-0 !px-1.5 !py-0 !text-[10.5px]"
                    >
                      归并主键
                    </span>
                    <NPopover v-else trigger="click" placement="bottom-end">
                      <template #trigger>
                        <button
                          type="button"
                          class="proc-pill proc-pill-accent shrink-0 cursor-pointer border-0 !px-1.5 !py-0 !text-[10.5px] hover:opacity-85"
                        >
                          <span>{{ policyShortLabel(col.survivorshipPolicy) }}</span>
                          <icon-carbon-chevron-down class="text-10px" />
                        </button>
                      </template>
                      <div class="w-60 space-y-2.5 text-xs">
                        <div>
                          <div class="mb-1 font-semibold proc-ink-1">多源字段取值规则</div>
                          <NSelect
                            :value="col.survivorshipPolicy || 'SOURCE_PRIORITY'"
                            size="tiny"
                            :options="survivorshipPolicyOptions"
                            @update:value="val => (col.survivorshipPolicy = String(val))"
                          />
                        </div>
                        <div v-if="isOrderAwarePolicy(col.survivorshipPolicy)">
                          <div class="mb-1 proc-ink-2">列级时间排序列（可选）</div>
                          <NSelect
                            :value="col.survivorshipOrderCol || null"
                            size="tiny"
                            clearable
                            filterable
                            :options="targetColSelectOptions"
                            placeholder="默认沿用全局/分支时间列"
                            @update:value="val => (col.survivorshipOrderCol = val ? String(val) : '')"
                          />
                        </div>
                      </div>
                    </NPopover>
                  </template>
                </div>
              </div>
            </td>

            <!-- 右侧各分支交叉映射格（Foundry 风格左 2px 告警语义边，极简清晰） -->
            <td
              v-for="br in branches"
              :key="`${col.targetColName}-${br.branchCode}`"
              class="cursor-pointer border-r border-[var(--proc-border)] px-3 py-2 align-middle transition-colors hover:bg-[var(--proc-accent-soft)]"
              :class="[
                br.enabled === '0' ? 'opacity-45' : '',
                getCell(col, br)?.validationStatus === 'ERROR'
                  ? 'border-l-2 border-l-rose-600 dark:border-l-rose-400'
                  : getCell(col, br)?.validationStatus === 'WARN'
                    ? 'border-l-2 border-l-amber-600 dark:border-l-amber-400'
                    : ''
              ]"
              @click="emit('openCellEditor', col, br)"
            >
              <template v-if="getCell(col, br) && getCell(col, br)?.mappingMode !== 'UNMAPPED'">
                <div class="flex items-center justify-between gap-1.5">
                  <div v-if="getCell(col, br)?.mappingMode === 'MAIN_COL'" class="min-w-0 flex items-center gap-1.5">
                    <span class="h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-600 dark:bg-emerald-400" />
                    <span class="truncate font-mono text-xs font-medium proc-ink-1">
                      {{ getCell(col, br)?.sourceColName }}
                    </span>
                  </div>

                  <div
                    v-else-if="getCell(col, br)?.mappingMode === 'JOIN_COL'"
                    class="min-w-0 flex items-center gap-1.5"
                  >
                    <span class="proc-pill proc-pill-accent shrink-0 !px-1 !py-0 !text-[10px] font-mono">
                      {{ getCell(col, br)?.sourceTableAlias }}
                    </span>
                    <span class="truncate font-mono text-xs font-medium text-[var(--proc-accent)]">
                      {{ getCell(col, br)?.sourceColName }}
                    </span>
                  </div>

                  <div
                    v-else-if="getCell(col, br)?.mappingMode === 'CONSTANT'"
                    class="min-w-0 flex items-center gap-1.5"
                  >
                    <span class="proc-pill proc-pill-neutral shrink-0 !px-1.5 !py-0 !text-[10px]">常量</span>
                    <span class="truncate font-mono text-xs proc-ink-1">'{{ getCell(col, br)?.constantValue }}'</span>
                  </div>

                  <div
                    v-else-if="getCell(col, br)?.mappingMode === 'EXPRESSION'"
                    class="min-w-0 flex items-center gap-1.5"
                  >
                    <span class="proc-pill proc-pill-accent shrink-0 !px-1.5 !py-0 !text-[10px]">公式</span>
                    <span class="truncate font-mono text-[11.5px] proc-ink-1">
                      {{ getCell(col, br)?.expressionSql }}
                    </span>
                  </div>

                  <div v-else-if="getCell(col, br)?.mappingMode === 'NULL_VAL'" class="text-xs proc-ink-3 italic">
                    — 置空
                  </div>

                  <!-- 类型转换与校验微提示 -->
                  <div class="flex shrink-0 items-center gap-1">
                    <NTooltip
                      v-if="['WARN', 'ERROR'].includes(getCell(col, br)?.validationStatus || '')"
                      trigger="hover"
                    >
                      <template #trigger>
                        <span
                          class="proc-pill !px-1.5 !py-0 !text-[10px]"
                          :class="getCell(col, br)?.validationStatus === 'ERROR' ? 'proc-pill-err' : 'proc-pill-warn'"
                        >
                          {{ getCell(col, br)?.validationStatus === 'ERROR' ? '冲突' : '适配' }}
                        </span>
                      </template>
                      {{ getCell(col, br)?.validationMsg }}
                    </NTooltip>
                    <span
                      v-else-if="getCell(col, br)?.castNeeded === '1'"
                      class="proc-pill proc-pill-neutral !px-1 !py-0 !text-[10px]"
                      title="编译时将自动做类型转换适配"
                    >
                      转类型
                    </span>
                  </div>
                </div>
              </template>

              <div
                v-else
                class="rounded-md border border-dashed border-[var(--proc-border-strong)] px-2 py-1 text-center text-[11.5px] proc-ink-3 transition-colors hover:border-[var(--proc-accent)] hover:text-[var(--proc-accent)]"
              >
                + 点击映射
              </div>
            </td>

            <td class="bg-[var(--proc-bg-recessed)]/40" />
          </tr>

          <!-- 可折叠 6 项公共数据项托管底条 -->
          <tr
            v-if="task.includePublicCols !== '0'"
            class="border-t border-[var(--proc-border)] bg-[var(--proc-bg-recessed)]"
          >
            <td
              :colspan="branches.length + 2"
              class="cursor-pointer px-3.5 py-2 text-xs font-medium proc-ink-2 transition-colors hover:text-[var(--proc-ink-1)]"
              @click="showPublicFooter = !showPublicFooter"
            >
              <div class="flex items-center gap-1.5">
                <icon-carbon-chevron-down v-if="showPublicFooter" class="text-13px" />
                <icon-carbon-chevron-right v-else class="text-13px" />
                <span>公共数据项（6 项已自动托管：主记录标识、来源系统、采集地、入库时间、敏感级别、备注）</span>
              </div>
            </td>
          </tr>
          <template v-if="task.includePublicCols !== '0' && showPublicFooter">
            <tr
              v-for="pub in sixPublicCols"
              :key="pub.name"
              class="border-t border-[var(--proc-border)] bg-[var(--proc-bg-recessed)] text-xs proc-ink-2"
            >
              <td
                class="sticky left-0 z-10 border-r border-[var(--proc-border-strong)] bg-[var(--proc-bg-recessed)] px-3.5 py-1.5 font-mono"
              >
                <span class="font-semibold proc-ink-1">{{ pub.name }}</span>
                <span class="ml-1.5 font-sans text-[11.5px] proc-ink-2">{{ pub.comment }}</span>
              </td>
              <td :colspan="branches.length + 1" class="px-3.5 py-1.5 text-[11.5px] proc-ink-3">
                系统自动生成：{{ pub.expr }}（{{ pub.type }}）
              </td>
            </tr>
          </template>
        </tbody>
      </table>
    </div>
  </NSpin>
</template>

<style scoped>
.fusion-inline-input :deep(.n-input__border) {
  border-color: transparent;
}

.fusion-inline-input:hover :deep(.n-input__border) {
  border-color: var(--proc-border-strong);
}

.fusion-inline-input :deep(.n-input-wrapper) {
  padding-left: 4px;
  padding-right: 4px;
}
</style>
