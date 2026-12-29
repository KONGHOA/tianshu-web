<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { NInput, NTooltip } from 'naive-ui';
import { useThemeStore } from '@/store/modules/theme';

defineOptions({ name: 'StdMirrorTreePanel' });

const props = defineProps<{
  tree: Api.Processing.MirrorTreeNode[];
  selectedGroupId: CommonType.IdType | null;
  totalStdCount: number;
  totalUnstandardizedCount: number;
  loading?: boolean;
}>();

const emit = defineEmits<{
  (e: 'select', groupId: CommonType.IdType | null): void;
  (e: 'openUnstandardized', groupId: CommonType.IdType | null): void;
}>();

const themeStore = useThemeStore();
const filterText = ref('');
const expandedIds = ref<Set<string>>(new Set());
const scrollTop = ref(0);

const VIRTUAL_THRESHOLD = 150;
const ROW_HEIGHT = 31;
const VIEWPORT_ROWS = 18;

interface FlatRow {
  node: Api.Processing.MirrorTreeNode;
  depth: number;
  hasChildren: boolean;
  expanded: boolean;
}

watch(
  () => props.tree,
  nodes => {
    if (!nodes.length) return;
    if (expandedIds.value.size === 0) {
      const next = new Set<string>();
      const walk = (list: Api.Processing.MirrorTreeNode[]) => {
        for (const n of list) {
          if (
            n.levelDepth <= 2 &&
            (n.stdCount > 0 || n.unstandardizedCount > 0 || (n.children && n.children.length > 0))
          ) {
            next.add(String(n.groupId));
          }
          if (n.children?.length) walk(n.children);
        }
      };
      walk(nodes);
      expandedIds.value = next;
    }
  },
  { immediate: true }
);

function filterNodes(nodes: Api.Processing.MirrorTreeNode[], kw: string): Api.Processing.MirrorTreeNode[] {
  if (!kw) return nodes;
  const out: Api.Processing.MirrorTreeNode[] = [];
  for (const n of nodes) {
    const ch = n.children?.length ? filterNodes(n.children, kw) : [];
    if (n.groupName.toLowerCase().includes(kw) || ch.length > 0) {
      out.push({ ...n, children: ch });
    }
  }
  return out;
}

const flatRows = computed<FlatRow[]>(() => {
  const kw = filterText.value.trim().toLowerCase();
  const source = kw ? filterNodes(props.tree, kw) : props.tree;
  const res: FlatRow[] = [];
  const walk = (list: Api.Processing.MirrorTreeNode[], depth: number) => {
    for (const node of list) {
      const hasChildren = Boolean(node.children && node.children.length > 0);
      const isExpanded = Boolean(kw) || expandedIds.value.has(String(node.groupId));
      res.push({ node, depth, hasChildren, expanded: isExpanded });
      if (hasChildren && isExpanded && node.children) {
        walk(node.children, depth + 1);
      }
    }
  };
  walk(source, 1);
  return res;
});

const useVirtual = computed(() => flatRows.value.length > VIRTUAL_THRESHOLD);

const virtualSlice = computed(() => {
  if (!useVirtual.value) {
    return { items: flatRows.value, offsetTop: 0, totalHeight: flatRows.value.length * ROW_HEIGHT };
  }
  const start = Math.max(0, Math.floor(scrollTop.value / ROW_HEIGHT) - 6);
  const end = Math.min(flatRows.value.length, start + VIEWPORT_ROWS + 12);
  return {
    items: flatRows.value.slice(start, end),
    offsetTop: start * ROW_HEIGHT,
    totalHeight: flatRows.value.length * ROW_HEIGHT
  };
});

function handleScroll(e: Event) {
  const el = e.target as HTMLElement | null;
  if (el) scrollTop.value = el.scrollTop;
}

function toggleExpand(groupId: CommonType.IdType) {
  const key = String(groupId);
  const next = new Set(expandedIds.value);
  if (next.has(key)) next.delete(key);
  else next.add(key);
  expandedIds.value = next;
}

function isSelected(groupId: CommonType.IdType | null) {
  if (groupId === null) return props.selectedGroupId === null;
  return props.selectedGroupId !== null && String(props.selectedGroupId) === String(groupId);
}

const totalAbnormalCount = computed(() => props.tree.reduce((sum, n) => sum + Number(n.abnormalCount || 0), 0));

function nodeDotColor(node: Api.Processing.MirrorTreeNode): string {
  if (node.groupType === 'CUSTOM_PACK') return 'bg-violet-500';
  if (node.groupType === 'ORG_DOMAIN') return 'bg-primary';
  if (node.groupType === 'APPLICATION') return 'bg-sky-500';
  if (node.groupType === 'UNBOUND') return 'bg-slate-400';
  return 'bg-emerald-500';
}

function nodeTypeTip(node: Api.Processing.MirrorTreeNode): string {
  if (node.groupType === 'ORG_DOMAIN') return 'L1 来源域（镜像数据接入目录）';
  if (node.groupType === 'APPLICATION') return 'L2 来源应用系统';
  if (node.groupType === 'DATASOURCE') return 'L3 源数据源';
  if (node.groupType === 'UNBOUND') return '独立/未归类来源';
  return '专题自定义包';
}
</script>

<template>
  <aside
    class="proc-tree-panel flex h-full min-h-0 w-full flex-col overflow-hidden border-r border-[#0F172A]/[0.07] dark:border-white/8"
    :class="{ 'is-dark': themeStore.darkMode }"
  >
    <!-- 顶部栏（与同步任务「资产目录」100% 同构） -->
    <div class="flex shrink-0 items-center justify-between gap-6px px-12px pb-8px pt-11px">
      <div class="flex items-center gap-5px">
        <span class="text-12.5px text-[#0F172A] font-600 dark:text-slate-100">同步来源目录</span>
        <NTooltip trigger="hover">
          <template #trigger>
            <icon-carbon-information class="cursor-help text-13px text-[#64748B] dark:text-[#98A2B3]" />
          </template>
          自动镜像数据接入同步任务的 3 层资产目录（来源域 → 应用系统 →
          源库），无需重复维护分组；琥珀角标代表待建标贴源表数。
        </NTooltip>
      </div>
    </div>

    <!-- 本地即时树过滤 -->
    <div class="shrink-0 px-10px pb-8px">
      <NInput v-model:value="filterText" size="tiny" clearable placeholder="筛选域 / 应用 / 源库…">
        <template #prefix>
          <icon-carbon-search class="text-12px text-[#64748B] dark:text-[#98A2B3]" />
        </template>
      </NInput>
    </div>

    <!-- 全部来源域汇总节点 -->
    <div class="shrink-0 px-8px pb-4px">
      <button
        type="button"
        class="proc-tree-row w-full"
        :class="{ 'is-selected': isSelected(null) }"
        @click="emit('select', null)"
      >
        <span class="min-w-0 flex flex-1 items-center gap-6px">
          <icon-carbon-folders class="shrink-0 text-14px text-primary" />
          <span class="truncate text-12.5px font-500">全部来源域</span>
        </span>
        <span class="flex shrink-0 items-center gap-4px tabular-nums">
          <NTooltip v-if="totalUnstandardizedCount > 0" trigger="hover">
            <template #trigger>
              <span
                class="rd-full bg-amber-500/15 px-5px py-0.5px font-mono text-10px text-amber-700 font-600 leading-tight hover:bg-amber-500/25 dark:text-amber-300"
                @click.stop="emit('openUnstandardized', null)"
              >
                +{{ totalUnstandardizedCount }}
              </span>
            </template>
            {{ totalUnstandardizedCount }} 张贴源表待标准化（点击查看）
          </NTooltip>
          <span
            v-if="totalAbnormalCount > 0"
            class="rd-full bg-[#C81E2B]/12 px-5px py-0.5px font-mono text-10.5px text-[#C81E2B] font-600 leading-tight dark:bg-rose-500/22 dark:text-rose-300"
            :title="`${totalAbnormalCount} 个标准化任务异常或阻断`"
          >
            {{ totalAbnormalCount }}
          </span>
          <span class="font-mono text-11.5px text-[#64748B] dark:text-[#98A2B3]">{{ totalStdCount }}</span>
        </span>
      </button>
    </div>

    <!-- 目录树主体（>150 节点自动切虚拟滚动） -->
    <div class="proc-tree-scroll min-h-0 flex-1 overflow-y-auto px-8px pb-10px" @scroll="handleScroll">
      <div
        v-if="!loading && flatRows.length === 0"
        class="px-8px py-24px text-center text-12px text-[#64748B] dark:text-[#98A2B3]"
      >
        {{ filterText ? '无匹配目录节点' : '暂无已归类同步目录' }}
      </div>

      <div v-else class="relative" :style="useVirtual ? { height: `${virtualSlice.totalHeight}px` } : undefined">
        <div
          :style="useVirtual ? { transform: `translateY(${virtualSlice.offsetTop}px)` } : undefined"
          class="flex flex-col gap-1px"
        >
          <div
            v-for="row in virtualSlice.items"
            :key="String(row.node.groupId)"
            class="proc-tree-row group"
            :class="{
              'is-selected': isSelected(row.node.groupId),
              'is-empty-node':
                row.node.stdCount === 0 && row.node.unstandardizedCount === 0 && !isSelected(row.node.groupId)
            }"
            :style="{ paddingLeft: `${(row.depth - 1) * 12 + 6}px` }"
            :title="`${row.node.groupName} · ${nodeTypeTip(row.node)}`"
            @click="emit('select', row.node.groupId)"
          >
            <!-- 展开箭头 -->
            <button
              v-if="row.hasChildren"
              type="button"
              class="inline-flex h-16px w-16px shrink-0 items-center justify-center border-0 rd-4px bg-transparent p-0 text-[#64748B] hover:bg-[#0F172A]/[0.06] dark:text-[#98A2B3] dark:hover:bg-white/10"
              :aria-label="row.expanded ? '收起子目录' : '展开子目录'"
              @click.stop="toggleExpand(row.node.groupId)"
            >
              <icon-carbon-chevron-right
                class="text-11px transition-transform duration-150"
                :class="{ 'rotate-90': row.expanded }"
              />
            </button>
            <span v-else class="inline-block h-16px w-16px shrink-0" />

            <!-- 语义分层色点 -->
            <span class="h-6px w-6px shrink-0 rd-full" :class="nodeDotColor(row.node)" aria-hidden="true" />

            <!-- 目录名 -->
            <span class="min-w-0 flex-1 truncate text-12.5px">{{ row.node.groupName }}</span>

            <!-- 异常计数 + 待建标角标 + 已建标数 -->
            <span class="flex shrink-0 items-center gap-4px pr-2px tabular-nums">
              <NTooltip v-if="row.node.unstandardizedCount > 0" trigger="hover">
                <template #trigger>
                  <span
                    class="rd-full bg-amber-500/15 px-4.5px py-0.5px font-mono text-10px text-amber-700 font-600 leading-tight hover:bg-amber-500/25 dark:text-amber-300"
                    @click.stop="emit('openUnstandardized', row.node.groupId)"
                  >
                    +{{ row.node.unstandardizedCount }}
                  </span>
                </template>
                该目录下有 {{ row.node.unstandardizedCount }} 张同步表待标准化
              </NTooltip>
              <span
                v-if="row.node.abnormalCount > 0"
                class="rd-full bg-[#C81E2B]/12 px-4.5px py-0.5px font-mono text-10px text-[#C81E2B] font-600 leading-tight dark:bg-rose-500/22 dark:text-rose-300"
                :title="`含 ${row.node.abnormalCount} 个异常或阻断任务`"
              >
                {{ row.node.abnormalCount }}
              </span>
              <span
                class="font-mono text-11px"
                :class="
                  row.node.stdCount > 0
                    ? 'text-[#475569] font-500 dark:text-slate-300'
                    : 'text-[#94A3B8] dark:text-slate-500'
                "
              >
                {{ row.node.stdCount }}
              </span>
            </span>
          </div>
        </div>
      </div>
    </div>
  </aside>
</template>
