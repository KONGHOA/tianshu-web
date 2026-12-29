<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue';
import { NButton, NInput, NModal, NSelect, NTooltip } from 'naive-ui';
import { fetchDeleteIntJobGroup, fetchSaveIntJobGroup } from '@/service/api/integration';
import { useThemeStore } from '@/store/modules/theme';

const props = defineProps<{
  tree: Api.Integration.JobGroupNode[];
  selectedGroupId: CommonType.IdType | null;
  totalJobs: number;
  failedJobs: number;
  loading?: boolean;
  canManage?: boolean;
  canHandover?: boolean;
  owners: Api.Integration.JobOwnerOption[];
}>();

const emit = defineEmits<{
  (e: 'select', groupId: CommonType.IdType | null): void;
  (e: 'refresh'): void;
  (e: 'handoverGroup', group: Api.Integration.JobGroupNode): void;
}>();

const themeStore = useThemeStore();
const filterText = ref('');
const expandedIds = ref<Set<string>>(new Set());
const scrollContainerRef = ref<HTMLElement | null>(null);
const scrollTop = ref(0);

const VIRTUAL_THRESHOLD = 150;
const ROW_HEIGHT = 32;
const VIEWPORT_ROWS = 18;

const groupModalShow = ref(false);
const savingGroup = ref(false);
const editingGroup = ref<Api.Integration.JobGroupNode | null>(null);
const groupForm = reactive({
  groupId: null as CommonType.IdType | null,
  parentId: '4010001' as CommonType.IdType | null,
  groupName: '',
  defaultOwnerUserId: null as CommonType.IdType | null,
  remark: ''
});

interface FlatTreeRow {
  node: Api.Integration.JobGroupNode;
  depth: number;
  hasChildren: boolean;
  expanded: boolean;
}

// 默认展开全部有任务的 L1/L2 节点与专题自定义包
watch(
  () => props.tree,
  nodes => {
    if (!nodes.length) return;
    if (expandedIds.value.size === 0) {
      const next = new Set<string>();
      const walk = (list: Api.Integration.JobGroupNode[]) => {
        for (const n of list) {
          if (n.levelDepth <= 2 && (n.subtreeJobCount > 0 || (n.children && n.children.length > 0))) {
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

function filterTreeNodes(nodes: Api.Integration.JobGroupNode[], kw: string): Api.Integration.JobGroupNode[] {
  if (!kw) return nodes;
  const out: Api.Integration.JobGroupNode[] = [];
  for (const n of nodes) {
    const matchedChildren = n.children?.length ? filterTreeNodes(n.children, kw) : [];
    const selfMatch = n.groupName.toLowerCase().includes(kw) || (n.groupCode || '').toLowerCase().includes(kw);
    if (selfMatch || matchedChildren.length > 0) {
      out.push({
        ...n,
        children: matchedChildren
      });
    }
  }
  return out;
}

const flatRows = computed<FlatTreeRow[]>(() => {
  const kw = filterText.value.trim().toLowerCase();
  const source = kw ? filterTreeNodes(props.tree, kw) : props.tree;
  const result: FlatTreeRow[] = [];

  const flatten = (list: Api.Integration.JobGroupNode[], depth: number) => {
    for (const node of list) {
      const hasChildren = Boolean(node.children && node.children.length > 0);
      const isExpanded = Boolean(kw) || expandedIds.value.has(String(node.groupId));
      result.push({ node, depth, hasChildren, expanded: isExpanded });
      if (hasChildren && isExpanded && node.children) {
        flatten(node.children, depth + 1);
      }
    }
  };
  flatten(source, 1);
  return result;
});

const useVirtualScroll = computed(() => flatRows.value.length > VIRTUAL_THRESHOLD);

const virtualSlice = computed(() => {
  if (!useVirtualScroll.value) {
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

const parentOptions = computed(() => {
  const opts: Array<{ label: string; value: string }> = [];
  const walk = (list: Api.Integration.JobGroupNode[], prefix: string) => {
    for (const n of list) {
      if (n.levelDepth <= 2 && n.groupType !== 'DATASOURCE') {
        const pathLabel = prefix ? `${prefix} / ${n.groupName}` : n.groupName;
        opts.push({ label: pathLabel, value: String(n.groupId) });
        if (n.children?.length) {
          walk(n.children, pathLabel);
        }
      }
    }
  };
  walk(props.tree, '');
  return opts;
});

const ownerOptions = computed(() =>
  props.owners.map(o => ({
    label: o.deptName ? `${o.nickName}（${o.deptName}）` : o.nickName,
    value: String(o.userId)
  }))
);

function handleScroll(e: Event) {
  const target = e.target as HTMLElement | null;
  if (target) {
    scrollTop.value = target.scrollTop;
  }
}

function toggleExpand(groupId: CommonType.IdType) {
  const key = String(groupId);
  const next = new Set(expandedIds.value);
  if (next.has(key)) next.delete(key);
  else next.add(key);
  expandedIds.value = next;
}

function selectNode(groupId: CommonType.IdType | null) {
  emit('select', groupId);
}

function openCreateGroup(parentId?: CommonType.IdType) {
  editingGroup.value = null;
  groupForm.groupId = null;
  groupForm.parentId = parentId ? String(parentId) : '4010001';
  groupForm.groupName = '';
  groupForm.defaultOwnerUserId = null;
  groupForm.remark = '';
  groupModalShow.value = true;
}

function openEditGroup(node: Api.Integration.JobGroupNode) {
  editingGroup.value = node;
  groupForm.groupId = node.groupId;
  groupForm.parentId = String(node.parentId);
  groupForm.groupName = node.groupName;
  groupForm.defaultOwnerUserId = node.defaultOwnerUserId ? String(node.defaultOwnerUserId) : null;
  groupForm.remark = node.remark || '';
  groupModalShow.value = true;
}

async function submitGroup() {
  if (!groupForm.groupName.trim()) {
    window.$message?.warning('请输入目录名称');
    return;
  }
  savingGroup.value = true;
  try {
    const owner = props.owners.find(o => String(o.userId) === String(groupForm.defaultOwnerUserId));
    const { error } = await fetchSaveIntJobGroup({
      groupId: groupForm.groupId || undefined,
      parentId: groupForm.parentId || '4010001',
      groupName: groupForm.groupName.trim(),
      defaultOwnerUserId: groupForm.defaultOwnerUserId || undefined,
      defaultOwnerName: owner?.nickName || undefined,
      remark: groupForm.remark.trim() || undefined
    });
    if (!error) {
      window.$message?.success(groupForm.groupId ? '自定义接入包已更新' : '自定义接入包已创建');
      groupModalShow.value = false;
      emit('refresh');
    }
  } finally {
    savingGroup.value = false;
  }
}

function confirmDeleteGroup(node: Api.Integration.JobGroupNode) {
  window.$dialog?.warning({
    title: '删除自定义接入包',
    content: `确定删除「${node.groupName}」吗？若目录下仍有任务或子目录将被安全拦截。`,
    positiveText: '删除',
    negativeText: '取消',
    onPositiveClick: async () => {
      const { error } = await fetchDeleteIntJobGroup(node.groupId);
      if (!error) {
        window.$message?.success('目录已删除');
        if (String(props.selectedGroupId) === String(node.groupId)) {
          emit('select', null);
        }
        emit('refresh');
      }
    }
  });
}

function nodeDotColor(node: Api.Integration.JobGroupNode): string {
  if (node.groupType === 'CUSTOM_PACK') return 'bg-violet-500';
  if (node.groupType === 'ORG_DOMAIN') return 'bg-primary';
  if (node.groupType === 'APPLICATION') return 'bg-sky-500';
  return 'bg-emerald-500';
}

function nodeTypeTip(node: Api.Integration.JobGroupNode): string {
  if (node.groupType === 'ORG_DOMAIN') return 'L1 来源域（镜像数据组织分类）';
  if (node.groupType === 'APPLICATION') return 'L2 来源应用系统';
  if (node.groupType === 'DATASOURCE') return 'L3 源数据源';
  return node.isBuiltin === '1' ? '专题自定义包根目录' : `L${node.levelDepth} 自定义接入包`;
}
</script>

<template>
  <aside
    class="job-tree-panel flex h-full min-h-0 flex-col border-r border-[#0F172A]/[0.07] dark:border-white/8"
    :class="{ 'is-dark': themeStore.darkMode }"
  >
    <!-- 顶部栏 -->
    <div class="flex shrink-0 items-center justify-between gap-6px px-12px pb-8px pt-11px">
      <div class="flex items-center gap-5px">
        <span class="text-12.5px text-[#0F172A] font-600 dark:text-slate-100">资产目录</span>
        <NTooltip trigger="hover">
          <template #trigger>
            <icon-carbon-information class="cursor-help text-13px text-[#64748B] dark:text-[#98A2B3]" />
          </template>
          受控 3 层目录（L1 来源域 → L2 应用系统 → L3 源库），新任务按源库自动归位；可在「专题自定义包」下建跨源专题包。
        </NTooltip>
      </div>
      <NTooltip v-if="canManage" trigger="hover">
        <template #trigger>
          <button
            type="button"
            class="tree-add-btn focus-visible:outline-2 focus-visible:outline-primary"
            aria-label="新建自定义接入包"
            @click="openCreateGroup()"
          >
            <icon-carbon-add class="text-14px" />
          </button>
        </template>
        新建自定义接入包（最多 3 层）
      </NTooltip>
    </div>

    <!-- 本地即时树过滤 -->
    <div class="shrink-0 px-10px pb-8px">
      <NInput v-model:value="filterText" size="tiny" clearable placeholder="筛选域 / 应用 / 源库…">
        <template #prefix>
          <icon-carbon-search class="text-12px text-[#64748B] dark:text-[#98A2B3]" />
        </template>
      </NInput>
    </div>

    <!-- 全部任务汇总入口 -->
    <div class="shrink-0 px-8px pb-4px">
      <button
        type="button"
        class="tree-node-row w-full"
        :class="{ 'is-selected': selectedGroupId === null }"
        @click="selectNode(null)"
      >
        <span class="inline-flex items-center gap-6px min-w-0 flex-1">
          <icon-carbon-folders class="shrink-0 text-14px text-primary" />
          <span class="truncate text-12.5px font-500">全部任务</span>
        </span>
        <span class="flex shrink-0 items-center gap-4px tabular-nums">
          <span
            v-if="failedJobs > 0"
            class="rd-full bg-[#C81E2B]/12 px-5px py-0.5px text-10.5px text-[#C81E2B] font-600 dark:bg-rose-500/22 dark:text-rose-300"
            :title="`${failedJobs} 条任务最近执行失败`"
          >
            {{ failedJobs }}
          </span>
          <span class="font-mono text-11.5px text-[#64748B] dark:text-[#98A2B3]">{{ totalJobs }}</span>
        </span>
      </button>
    </div>

    <!-- 受控 3 层树体（可见节点 > 150 自动切虚拟滚动） -->
    <div
      ref="scrollContainerRef"
      class="tree-scroll-area min-h-0 flex-1 overflow-y-auto px-8px pb-10px"
      @scroll="handleScroll"
    >
      <div
        v-if="flatRows.length === 0 && !loading"
        class="px-8px py-24px text-center text-12px text-[#64748B] dark:text-[#98A2B3]"
      >
        {{ filterText.trim() ? '无匹配目录节点' : '暂无目录节点' }}
      </div>

      <div v-else class="relative" :style="useVirtualScroll ? { height: `${virtualSlice.totalHeight}px` } : undefined">
        <div
          :style="useVirtualScroll ? { transform: `translateY(${virtualSlice.offsetTop}px)` } : undefined"
          class="flex flex-col gap-1px"
        >
          <div
            v-for="item in virtualSlice.items"
            :key="String(item.node.groupId)"
            class="tree-node-row group"
            :class="{
              'is-selected': String(selectedGroupId) === String(item.node.groupId),
              'is-empty-node': item.node.subtreeJobCount === 0 && String(selectedGroupId) !== String(item.node.groupId)
            }"
            :style="{ paddingLeft: `${(item.depth - 1) * 12 + 6}px` }"
            :title="`${item.node.groupName} · ${nodeTypeTip(item.node)}`"
            @click="selectNode(item.node.groupId)"
          >
            <!-- 展开箭头 -->
            <button
              v-if="item.hasChildren"
              type="button"
              class="inline-flex h-16px w-16px shrink-0 items-center justify-center border-0 rd-4px bg-transparent p-0 text-[#64748B] hover:bg-[#0F172A]/[0.06] dark:text-[#98A2B3] dark:hover:bg-white/10"
              :aria-label="item.expanded ? '收起子目录' : '展开子目录'"
              @click.stop="toggleExpand(item.node.groupId)"
            >
              <icon-carbon-chevron-right
                class="text-11px transition-transform duration-150"
                :class="{ 'rotate-90': item.expanded }"
              />
            </button>
            <span v-else class="inline-block h-16px w-16px shrink-0" />

            <!-- 语义类型点 -->
            <span class="h-6px w-6px shrink-0 rd-full" :class="nodeDotColor(item.node)" aria-hidden="true" />

            <!-- 目录名 -->
            <span class="min-w-0 flex-1 truncate text-12.5px">{{ item.node.groupName }}</span>

            <!-- 悬停快捷管理按钮（新建子包 / 整组交接 / 编辑删除） -->
            <span
              v-if="
                (canManage && (item.node.originMode === 'MANUAL' || item.node.isBuiltin === '1')) ||
                (canHandover && item.node.subtreeJobCount > 0)
              "
              class="hidden shrink-0 items-center gap-2px group-hover:inline-flex"
              @click.stop
            >
              <button
                v-if="canHandover && item.node.subtreeJobCount > 0"
                type="button"
                class="tree-mini-act"
                title="整组交接责任人"
                @click="emit('handoverGroup', item.node)"
              >
                <icon-carbon-user-follow class="text-12px" />
              </button>
              <button
                v-if="canManage && item.node.levelDepth < 3 && item.node.groupType !== 'DATASOURCE'"
                type="button"
                class="tree-mini-act"
                title="新建子接入包"
                @click="openCreateGroup(item.node.groupId)"
              >
                <icon-carbon-add class="text-12px" />
              </button>
              <button
                v-if="canManage && item.node.originMode === 'MANUAL' && item.node.isBuiltin !== '1'"
                type="button"
                class="tree-mini-act"
                title="编辑接入包"
                @click="openEditGroup(item.node)"
              >
                <icon-carbon-edit class="text-12px" />
              </button>
              <button
                v-if="canManage && item.node.originMode === 'MANUAL' && item.node.isBuiltin !== '1'"
                type="button"
                class="tree-mini-act hover:!text-[#C81E2B]"
                title="删除接入包"
                @click="confirmDeleteGroup(item.node)"
              >
                <icon-carbon-trash-can class="text-12px" />
              </button>
            </span>

            <!-- 失败红点 + 子树任务数 -->
            <span
              class="flex shrink-0 items-center gap-4px pr-2px tabular-nums"
              :class="
                (canManage && (item.node.originMode === 'MANUAL' || item.node.isBuiltin === '1')) ||
                (canHandover && item.node.subtreeJobCount > 0)
                  ? 'group-hover:hidden'
                  : ''
              "
            >
              <span
                v-if="item.node.failedJobCount > 0"
                class="rd-full bg-[#C81E2B]/12 px-4.5px py-0.5px text-10px text-[#C81E2B] font-600 leading-tight dark:bg-rose-500/22 dark:text-rose-300"
              >
                {{ item.node.failedJobCount }}
              </span>
              <span
                class="font-mono text-11px"
                :class="
                  item.node.subtreeJobCount > 0
                    ? 'text-[#475569] font-500 dark:text-slate-300'
                    : 'text-[#94A3B8] dark:text-slate-500'
                "
              >
                {{ item.node.subtreeJobCount }}
              </span>
            </span>
          </div>
        </div>
      </div>
    </div>

    <!-- 新建/编辑自定义接入包弹窗 -->
    <NModal
      v-model:show="groupModalShow"
      preset="card"
      :title="editingGroup ? '编辑自定义接入包' : '新建自定义接入包'"
      style="width: 440px; max-width: 92vw"
    >
      <div class="flex flex-col gap-12px">
        <div class="flex flex-col gap-4px">
          <span class="text-12px text-[#526074] dark:text-[#98A2B3]">上级目录（最多 3 层）</span>
          <NSelect
            v-model:value="groupForm.parentId"
            :options="parentOptions"
            :disabled="Boolean(editingGroup)"
            size="small"
            placeholder="默认挂入「专题自定义包」"
          />
        </div>

        <div class="flex flex-col gap-4px">
          <span class="text-12px text-[#526074] dark:text-[#98A2B3]">
            目录名称
            <span class="text-[#C81E2B]">*</span>
          </span>
          <NInput
            v-model:value="groupForm.groupName"
            size="small"
            maxlength="128"
            placeholder="例如：反诈合成作战专题包"
          />
        </div>

        <div class="flex flex-col gap-4px">
          <span class="text-12px text-[#526074] dark:text-[#98A2B3]">默认责任人（批量导入自动继承）</span>
          <NSelect
            v-model:value="groupForm.defaultOwnerUserId"
            :options="ownerOptions"
            size="small"
            clearable
            filterable
            placeholder="可选，留空继承操作人"
          />
        </div>

        <div class="flex flex-col gap-4px">
          <span class="text-12px text-[#526074] dark:text-[#98A2B3]">备注说明</span>
          <NInput
            v-model:value="groupForm.remark"
            type="textarea"
            :rows="2"
            size="small"
            maxlength="255"
            placeholder="说明该接入包的业务归属或保障要求"
          />
        </div>
      </div>

      <template #footer>
        <div class="flex items-center justify-end gap-8px">
          <NButton size="small" @click="groupModalShow = false">取消</NButton>
          <NButton size="small" type="primary" :loading="savingGroup" @click="submitGroup">保存</NButton>
        </div>
      </template>
    </NModal>
  </aside>
</template>

<style scoped>
.job-tree-panel {
  background-color: #f8fafc;
}

.job-tree-panel.is-dark {
  background-color: #18181b;
}

.tree-add-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 24px;
  height: 24px;
  border-radius: 6px;
  border: 1px solid rgba(15, 23, 42, 0.1);
  background-color: #ffffff;
  color: #475569;
  cursor: pointer;
  transition:
    background-color 0.15s ease,
    color 0.15s ease;
}

.tree-add-btn:hover {
  background-color: rgba(var(--primary-color), 0.08);
  color: rgb(var(--primary-color));
  border-color: rgba(var(--primary-color), 0.3);
}

.job-tree-panel.is-dark .tree-add-btn {
  border-color: rgba(255, 255, 255, 0.12);
  background-color: rgba(255, 255, 255, 0.06);
  color: #cbd5e1;
}

.tree-node-row {
  display: flex;
  align-items: center;
  gap: 5px;
  height: 30px;
  padding: 0 8px;
  border: 0;
  border-radius: 7px;
  background: transparent;
  color: #334155;
  text-align: left;
  cursor: pointer;
  user-select: none;
  transition:
    background-color 0.14s ease,
    color 0.14s ease,
    opacity 0.14s ease;
}

.tree-node-row.is-empty-node {
  opacity: 0.64;
}

.tree-node-row.is-empty-node:hover {
  opacity: 1;
}

.tree-node-row:hover {
  background-color: rgba(15, 23, 42, 0.045);
  color: #0f172a;
}

.tree-node-row.is-selected {
  background-color: rgba(var(--primary-color), 0.1);
  color: rgb(var(--primary-color));
  font-weight: 600;
}

.job-tree-panel.is-dark .tree-node-row {
  color: #cbd5e1;
}

.job-tree-panel.is-dark .tree-node-row:hover {
  background-color: rgba(255, 255, 255, 0.06);
  color: #f8fafc;
}

.job-tree-panel.is-dark .tree-node-row.is-selected {
  background-color: rgba(var(--primary-color), 0.2);
  color: #93c5fd;
}

.tree-mini-act {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 20px;
  height: 20px;
  border: 0;
  border-radius: 4px;
  background: transparent;
  color: #64748b;
  cursor: pointer;
}

.tree-mini-act:hover {
  background-color: rgba(15, 23, 42, 0.08);
  color: #0f172a;
}

.job-tree-panel.is-dark .tree-mini-act {
  color: #94a3b8;
}

.job-tree-panel.is-dark .tree-mini-act:hover {
  background-color: rgba(255, 255, 255, 0.12);
  color: #f8fafc;
}

.tree-scroll-area {
  scrollbar-width: thin;
  scrollbar-color: transparent transparent;
}

.tree-scroll-area:hover {
  scrollbar-color: rgba(100, 116, 139, 0.28) transparent;
}

.tree-scroll-area::-webkit-scrollbar {
  width: 4px;
}

.tree-scroll-area::-webkit-scrollbar-thumb {
  border-radius: 999px;
  background-color: transparent;
}

.tree-scroll-area:hover::-webkit-scrollbar-thumb {
  background-color: rgba(100, 116, 139, 0.28);
}
</style>
