<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue';
import {
  NButton,
  NCheckbox,
  NInput,
  NModal,
  NPagination,
  NRadioButton,
  NRadioGroup,
  NSelect,
  NSpin,
  NSwitch,
  NTabPane,
  NTabs
} from 'naive-ui';
import {
  fetchDeleteIntJobTag,
  fetchExecuteIntJobTagLifecycle,
  fetchIntJobTagAuditLogs,
  fetchIntJobTagsGovernance,
  fetchRestoreIntJobTag,
  fetchSaveIntJobTag
} from '@/service/api/integration';
import { useThemeStore } from '@/store/modules/theme';

const props = defineProps<{
  show: boolean;
  canManage: boolean;
}>();

const emit = defineEmits<{
  (e: 'update:show', val: boolean): void;
  (e: 'changed'): void;
}>();

const themeStore = useThemeStore();

const activeTab = ref<'dict' | 'audit'>('dict');
const loadingDict = ref(false);
const loadingAudit = ref(false);
const includeDeprecated = ref(true);
const submittingCreate = ref(false);
const actionBusyId = ref<CommonType.IdType | null>(null);
const restoringAuditId = ref<CommonType.IdType | null>(null);

const tagList = ref<Api.Integration.JobTag[]>([]);
const quota = ref<Api.Integration.JobTagQuotaMeta>({
  globalUsed: 0,
  globalLimit: 16,
  deptUsed: 0,
  deptLimit: 3,
  totalActiveUsed: 0,
  totalActiveLimit: 32,
  isGlobalAdmin: false,
  currentDeptId: null,
  currentDeptName: ''
});

const auditRows = ref<Api.Integration.JobTagAuditLog[]>([]);
const auditTotal = ref(0);
const auditPage = ref(1);

const createForm = reactive({
  tagName: '',
  tagCategory: 'BIZ' as 'SLA' | 'BIZ' | 'OPS',
  colorToken: 'blue',
  tagScope: 'DEPT' as 'GLOBAL' | 'DEPT'
});

// 合并迁移内联确认态
const mergeTargetSource = ref<Api.Integration.JobTag | null>(null);
const mergeToTagId = ref<string | null>(null);
const mergeReason = ref('');
const mergeSubmitting = ref(false);

// 防误删安全删除内联确认态
const deleteTarget = ref<Api.Integration.JobTag | null>(null);
const deleteConfirmCascade = ref(false);
const deleteReason = ref('');
const deleteSubmitting = ref(false);

const CATEGORY_OPTIONS = [
  { label: '业务专项', value: 'BIZ' },
  { label: '核心保障', value: 'SLA' },
  { label: '运维策略', value: 'OPS' }
];

const COLOR_OPTIONS = [
  { label: '警务蓝', value: 'blue' },
  { label: '警戒红', value: 'red' },
  { label: '专项紫', value: 'purple' },
  { label: '琥珀橙', value: 'amber' },
  { label: '翡翠绿', value: 'emerald' },
  { label: '中性灰', value: 'slate' }
];

const TAG_TONE_CLS: Record<string, string> = {
  red: 'bg-[#C81E2B]/10 text-[#C81E2B] dark:bg-rose-500/20 dark:text-rose-300',
  blue: 'bg-primary/10 text-primary dark:bg-primary/22 dark:text-sky-300',
  purple: 'bg-violet-500/12 text-violet-700 dark:bg-violet-500/22 dark:text-violet-300',
  amber: 'bg-[#B45309]/10 text-[#B45309] dark:bg-amber-500/20 dark:text-amber-300',
  emerald: 'bg-[#0F8A43]/10 text-[#0F8A43] dark:bg-emerald-500/20 dark:text-emerald-300',
  slate: 'bg-[#F1F5F9] text-[#475569] dark:bg-white/10 dark:text-slate-300'
};

const AUDIT_ACTION_META: Record<string, { label: string; cls: string }> = {
  CREATE: { label: '新建标签', cls: 'bg-[#0F8A43]/10 text-[#0F8A43] dark:bg-emerald-500/20 dark:text-emerald-300' },
  UPDATE: { label: '编辑属性', cls: 'bg-primary/10 text-primary dark:bg-primary/22 dark:text-sky-300' },
  DEACTIVATE: { label: '停用冻结', cls: 'bg-[#B45309]/10 text-[#B45309] dark:bg-amber-500/20 dark:text-amber-300' },
  REACTIVATE: { label: '重新启用', cls: 'bg-[#0F8A43]/10 text-[#0F8A43] dark:bg-emerald-500/20 dark:text-emerald-300' },
  MERGE: { label: '合并迁移', cls: 'bg-violet-500/12 text-violet-700 dark:bg-violet-500/22 dark:text-violet-300' },
  DELETE: { label: '安全删除', cls: 'bg-[#C81E2B]/10 text-[#C81E2B] dark:bg-rose-500/20 dark:text-rose-300' },
  RESTORE: { label: '误删恢复', cls: 'bg-primary/10 text-primary dark:bg-primary/22 dark:text-sky-300' }
};

const mergeCandidateOptions = computed(() => {
  const srcId = mergeTargetSource.value ? String(mergeTargetSource.value.tagId) : '';
  return tagList.value
    .filter(t => String(t.tagId) !== srcId && (t.status || 'ACTIVE') === 'ACTIVE')
    .map(t => ({
      label: `${t.tagName}（${t.tagScope === 'DEPT' ? t.ownerDeptName || '部门池' : '省厅全局'} · ${t.boundJobCount ?? t.jobCount ?? 0} 条）`,
      value: String(t.tagId)
    }));
});

const deleteBoundCount = computed(() => Number(deleteTarget.value?.boundJobCount ?? deleteTarget.value?.jobCount ?? 0));
const isDeleteHardBlocked = computed(() => deleteBoundCount.value > 50);

function calcPercent(used: number, limit: number): number {
  if (!limit || limit <= 0) return 0;
  return Math.min(100, Math.round((used / limit) * 100));
}

function barTone(used: number, limit: number): string {
  const pct = calcPercent(used, limit);
  if (pct >= 100) return 'bg-[#C81E2B]';
  if (pct >= 75) return 'bg-[#B45309]';
  return 'bg-primary';
}

function isWithinRestoreWindow(createTime?: string): boolean {
  if (!createTime) return true;
  const ts = new Date(createTime.replace(' ', 'T')).getTime();
  if (Number.isNaN(ts)) return true;
  return Date.now() - ts <= 30 * 24 * 60 * 60 * 1000;
}

function formatTime(raw?: string): string {
  if (!raw) return '—';
  const s = String(raw).replace('T', ' ');
  return s.length >= 19 ? s.slice(0, 19) : s;
}

async function loadGovernance() {
  loadingDict.value = true;
  try {
    const { data, error } = await fetchIntJobTagsGovernance(includeDeprecated.value);
    if (!error && data) {
      tagList.value = data.tags || [];
      if (data.quota) {
        quota.value = data.quota;
        createForm.tagScope = data.quota.isGlobalAdmin ? 'GLOBAL' : 'DEPT';
      }
    }
  } finally {
    loadingDict.value = false;
  }
}

async function loadAuditLogs() {
  loadingAudit.value = true;
  try {
    const { data, error } = await fetchIntJobTagAuditLogs({
      pageNum: auditPage.value,
      pageSize: 12
    });
    if (!error && data) {
      auditRows.value = data.rows || [];
      auditTotal.value = data.total || 0;
    }
  } finally {
    loadingAudit.value = false;
  }
}

watch(
  () => props.show,
  visible => {
    if (!visible) return;
    activeTab.value = 'dict';
    mergeTargetSource.value = null;
    deleteTarget.value = null;
    createForm.tagName = '';
    auditPage.value = 1;
    loadGovernance();
  }
);

watch(activeTab, tab => {
  if (props.show && tab === 'audit') {
    loadAuditLogs();
  }
});

async function handleCreateTag() {
  const name = createForm.tagName.trim();
  if (!name) {
    window.$message?.warning('请输入运营标签名称');
    return;
  }
  submittingCreate.value = true;
  try {
    const { error } = await fetchSaveIntJobTag({
      tagName: name,
      tagCategory: createForm.tagCategory,
      colorToken: createForm.colorToken,
      tagScope: quota.value.isGlobalAdmin ? createForm.tagScope : 'DEPT'
    });
    if (!error) {
      window.$message?.success(`已创建运营标签「${name}」`);
      createForm.tagName = '';
      await loadGovernance();
      emit('changed');
    }
  } finally {
    submittingCreate.value = false;
  }
}

async function handleToggleStatus(tag: Api.Integration.JobTag) {
  const isDeprecated = (tag.status || 'ACTIVE') === 'DEPRECATED';
  const action = isDeprecated ? 'REACTIVATE' : 'DEACTIVATE';
  actionBusyId.value = tag.tagId;
  try {
    const { error } = await fetchExecuteIntJobTagLifecycle(tag.tagId, {
      action,
      reason: isDeprecated ? '重新启用运营标签' : '停用冻结运营标签（保留历史任务展示与过滤）'
    });
    if (!error) {
      window.$message?.success(isDeprecated ? `标签「${tag.tagName}」已重新启用` : `标签「${tag.tagName}」已停用冻结`);
      if (deleteTarget.value && String(deleteTarget.value.tagId) === String(tag.tagId)) {
        deleteTarget.value = null;
      }
      await loadGovernance();
      emit('changed');
    }
  } finally {
    actionBusyId.value = null;
  }
}

function openMergePanel(tag: Api.Integration.JobTag) {
  deleteTarget.value = null;
  mergeTargetSource.value = tag;
  mergeToTagId.value = null;
  mergeReason.value = '';
}

async function submitMerge() {
  if (!mergeTargetSource.value || !mergeToTagId.value) {
    window.$message?.warning('请选择合并迁入的目标标签');
    return;
  }
  mergeSubmitting.value = true;
  try {
    const { data, error } = await fetchExecuteIntJobTagLifecycle(mergeTargetSource.value.tagId, {
      action: 'MERGE',
      targetTagId: mergeToTagId.value,
      reason: mergeReason.value.trim() || undefined
    });
    if (!error) {
      window.$message?.success(
        `已完成标签合并：迁移 ${data?.migratedCount ?? 0} 条任务关联至「${data?.targetTagName || '目标标签'}」`
      );
      mergeTargetSource.value = null;
      await loadGovernance();
      emit('changed');
    }
  } finally {
    mergeSubmitting.value = false;
  }
}

function openDeletePanel(tag: Api.Integration.JobTag) {
  mergeTargetSource.value = null;
  deleteTarget.value = tag;
  deleteConfirmCascade.value = false;
  deleteReason.value = '';
}

async function submitDelete() {
  if (!deleteTarget.value || isDeleteHardBlocked.value) return;
  if (deleteBoundCount.value > 0 && !deleteConfirmCascade.value) {
    window.$message?.warning('请先勾选级联解绑确认项');
    return;
  }
  if (deleteBoundCount.value > 0 && !deleteReason.value.trim()) {
    window.$message?.warning('删除已绑定任务的标签必须填写审计事由');
    return;
  }
  deleteSubmitting.value = true;
  try {
    const { error } = await fetchDeleteIntJobTag(deleteTarget.value.tagId, {
      confirmCascade: deleteConfirmCascade.value,
      reason: deleteReason.value.trim() || '删除闲置运营标签'
    });
    if (!error) {
      window.$message?.success(`标签「${deleteTarget.value.tagName}」已安全逻辑删除（30天内可在审计页一键还原）`);
      deleteTarget.value = null;
      await loadGovernance();
      emit('changed');
    }
  } finally {
    deleteSubmitting.value = false;
  }
}

async function handleRestore(logItem: Api.Integration.JobTagAuditLog) {
  restoringAuditId.value = logItem.auditId;
  try {
    const { data, error } = await fetchRestoreIntJobTag(logItem.auditId);
    if (!error && data) {
      const skippedHint = data.skippedQuotaCount > 0 ? `，${data.skippedQuotaCount} 条因超单任务5标上限跳过` : '';
      window.$message?.success(
        `已一键恢复标签「${data.tagName}」（还原 ${data.restoredRelCount} 条关联${skippedHint}）`
      );
      await Promise.all([loadGovernance(), loadAuditLogs()]);
      emit('changed');
    }
  } finally {
    restoringAuditId.value = null;
  }
}
</script>

<template>
  <NModal
    :show="show"
    preset="card"
    title="运营标签分级治理与生命周期审计"
    style="width: 820px; max-width: 95vw"
    @update:show="emit('update:show', $event)"
  >
    <div class="tag-gov-root flex flex-col gap-12px" :class="{ 'is-dark': themeStore.darkMode }">
      <!-- 顶部两级配额池态势条 -->
      <div class="grid grid-cols-1 gap-10px sm:grid-cols-3">
        <div class="quota-card">
          <div class="flex items-center justify-between text-11.5px text-[#526074] dark:text-[#98A2B3]">
            <span>省厅全局标签池</span>
            <span class="font-mono text-12px text-[#0F172A] font-600 tabular-nums dark:text-slate-100">
              {{ quota.globalUsed }} / {{ quota.globalLimit }}
            </span>
          </div>
          <div class="mt-6px h-5px w-full overflow-hidden rd-full bg-[#E2E8F0] dark:bg-white/10">
            <div
              class="h-full rd-full transition-all"
              :class="barTone(quota.globalUsed, quota.globalLimit)"
              :style="{ width: `${calcPercent(quota.globalUsed, quota.globalLimit)}%` }"
            />
          </div>
          <div class="mt-4px text-11px text-[#64748B] dark:text-[#98A2B3]">全租户可见，由全局管理员治理</div>
        </div>

        <div class="quota-card">
          <div class="flex items-center justify-between text-11.5px text-[#526074] dark:text-[#98A2B3]">
            <span class="truncate">{{ quota.currentDeptName || '本部门' }}自助标签池</span>
            <span class="font-mono text-12px text-[#0F172A] font-600 tabular-nums dark:text-slate-100">
              {{ quota.deptUsed }} / {{ quota.deptLimit }}
            </span>
          </div>
          <div class="mt-6px h-5px w-full overflow-hidden rd-full bg-[#E2E8F0] dark:bg-white/10">
            <div
              class="h-full rd-full transition-all"
              :class="barTone(quota.deptUsed, quota.deptLimit)"
              :style="{ width: `${calcPercent(quota.deptUsed, quota.deptLimit)}%` }"
            />
          </div>
          <div class="mt-4px text-11px text-[#64748B] dark:text-[#98A2B3]">本部门及上级可见，停用即释放配额</div>
        </div>

        <div class="quota-card">
          <div class="flex items-center justify-between text-11.5px text-[#526074] dark:text-[#98A2B3]">
            <span>租户活跃标签总量</span>
            <span class="font-mono text-12px text-[#0F172A] font-600 tabular-nums dark:text-slate-100">
              {{ quota.totalActiveUsed }} / {{ quota.totalActiveLimit }}
            </span>
          </div>
          <div class="mt-6px h-5px w-full overflow-hidden rd-full bg-[#E2E8F0] dark:bg-white/10">
            <div
              class="h-full rd-full transition-all"
              :class="barTone(quota.totalActiveUsed, quota.totalActiveLimit)"
              :style="{ width: `${calcPercent(quota.totalActiveUsed, quota.totalActiveLimit)}%` }"
            />
          </div>
          <div class="mt-4px text-11px text-[#64748B] dark:text-[#98A2B3]">已停用标签不占配额，防标签泛滥</div>
        </div>
      </div>

      <NTabs v-model:value="activeTab" type="line" size="small" animated>
        <!-- Tab 1: 标签字典与生命周期治理 -->
        <NTabPane name="dict" tab="标签字典与配额治理">
          <div class="flex flex-col gap-12px pt-4px">
            <!-- 快速新建区（仅持 integration:job:tag:manage 权限可见） -->
            <div
              v-if="canManage"
              class="flex flex-wrap items-center gap-8px rd-9px border border-[#0F172A]/8 bg-[#F8FAFC] p-10px dark:border-white/10 dark:bg-white/[0.03]"
            >
              <NInput
                v-model:value="createForm.tagName"
                size="small"
                maxlength="32"
                placeholder="输入新标签名（如：夏季行动、夜间错峰）"
                class="!w-210px"
                @keyup.enter="handleCreateTag"
              />
              <NSelect
                v-model:value="createForm.tagCategory"
                size="small"
                :options="CATEGORY_OPTIONS"
                class="!w-102px"
              />
              <NSelect v-model:value="createForm.colorToken" size="small" :options="COLOR_OPTIONS" class="!w-94px" />
              <NRadioGroup v-if="quota.isGlobalAdmin" v-model:value="createForm.tagScope" size="small">
                <NRadioButton value="GLOBAL">省厅全局</NRadioButton>
                <NRadioButton value="DEPT">部门自助</NRadioButton>
              </NRadioGroup>
              <span
                v-else
                class="rd-6px bg-primary/10 px-8px py-3px text-11.5px text-primary font-500"
                title="部门管理员仅可在本部门自助配额池内新建标签"
              >
                部门自助池
              </span>
              <NButton
                size="small"
                type="primary"
                :loading="submittingCreate"
                :disabled="!createForm.tagName.trim()"
                @click="handleCreateTag"
              >
                新建标签
              </NButton>
            </div>

            <!-- 列表过滤条 -->
            <div class="flex items-center justify-between text-12px text-[#526074] dark:text-[#98A2B3]">
              <span>共 {{ tagList.length }} 个可见运营标签（停用态保留历史任务展示，禁止新绑定）</span>
              <label class="inline-flex cursor-pointer items-center gap-6px">
                <span>显示已停用</span>
                <NSwitch v-model:value="includeDeprecated" size="small" @update:value="loadGovernance" />
              </label>
            </div>

            <!-- 内联合并迁移确认条 -->
            <div
              v-if="mergeTargetSource"
              class="flex flex-col gap-8px rd-9px border border-violet-500/30 bg-violet-500/[0.06] p-12px dark:border-violet-400/35 dark:bg-violet-500/14"
            >
              <div class="flex items-center justify-between text-12.5px font-600 text-violet-700 dark:text-violet-300">
                <span>
                  合并迁移标签「{{ mergeTargetSource.tagName }}」（当前关联
                  {{ mergeTargetSource.boundJobCount ?? mergeTargetSource.jobCount ?? 0 }} 条任务）
                </span>
                <NButton size="tiny" text @click="mergeTargetSource = null">取消</NButton>
              </div>
              <div class="flex flex-wrap items-center gap-8px">
                <NSelect
                  v-model:value="mergeToTagId"
                  size="small"
                  filterable
                  :options="mergeCandidateOptions"
                  placeholder="选择目标在用标签（任务关联将自动去重迁入）"
                  class="!min-w-250px !flex-1"
                />
                <NInput
                  v-model:value="mergeReason"
                  size="small"
                  placeholder="合并事由（可选，记录进审计台账）"
                  class="!w-210px"
                />
                <NButton
                  size="small"
                  type="primary"
                  :loading="mergeSubmitting"
                  :disabled="!mergeToTagId"
                  @click="submitMerge"
                >
                  确认合并归档
                </NButton>
              </div>
            </div>

            <!-- 内联安全删除防误删拦截条 -->
            <div
              v-if="deleteTarget"
              class="flex flex-col gap-8px rd-9px border p-12px"
              :class="
                isDeleteHardBlocked
                  ? 'border-[#B45309]/40 bg-[#B45309]/[0.08] dark:border-amber-400/40 dark:bg-amber-500/14'
                  : 'border-[#C81E2B]/35 bg-[#C81E2B]/[0.06] dark:border-rose-400/35 dark:bg-rose-500/14'
              "
            >
              <div class="flex items-center justify-between text-12.5px font-600">
                <span
                  :class="
                    isDeleteHardBlocked ? 'text-[#B45309] dark:text-amber-300' : 'text-[#C81E2B] dark:text-rose-300'
                  "
                >
                  {{
                    isDeleteHardBlocked
                      ? `防误删硬拦截：标签「${deleteTarget.tagName}」已关联 ${deleteBoundCount} 条任务（超过 50 条安全阈值）`
                      : `安全删除标签「${deleteTarget.tagName}」（关联 ${deleteBoundCount} 条任务）`
                  }}
                </span>
                <NButton size="tiny" text @click="deleteTarget = null">取消</NButton>
              </div>

              <template v-if="isDeleteHardBlocked">
                <div class="text-12px text-[#526074] dark:text-[#CBD5E1]">
                  为防止误删造成大规模运营视图脱标，平台禁止直接删除绑定超过 50
                  条任务的标签。建议优先「停用冻结」（立即释放配额且保留历史检索）或「合并迁移」至其他标准标签。
                </div>
                <div class="flex items-center gap-8px">
                  <NButton size="small" type="warning" secondary @click="handleToggleStatus(deleteTarget)">
                    改为停用冻结
                  </NButton>
                  <NButton size="small" secondary @click="openMergePanel(deleteTarget)">改为合并迁移</NButton>
                </div>
              </template>

              <template v-else>
                <NCheckbox v-if="deleteBoundCount > 0" v-model:checked="deleteConfirmCascade">
                  我已知晓将级联解绑 {{ deleteBoundCount }} 条历史任务（逻辑删除，30 天内可在审计页一键还原）
                </NCheckbox>
                <div class="flex flex-wrap items-center gap-8px">
                  <NInput
                    v-model:value="deleteReason"
                    size="small"
                    :placeholder="deleteBoundCount > 0 ? '请填写删除审计事由（必填）' : '删除事由（可选）'"
                    class="!min-w-260px !flex-1"
                  />
                  <NButton
                    size="small"
                    type="error"
                    :loading="deleteSubmitting"
                    :disabled="deleteBoundCount > 0 && (!deleteConfirmCascade || !deleteReason.trim())"
                    @click="submitDelete"
                  >
                    确认安全删除
                  </NButton>
                </div>
              </template>
            </div>

            <!-- 标签清单表格 -->
            <div class="max-h-330px overflow-y-auto rd-9px border border-[#0F172A]/8 dark:border-white/10">
              <div v-if="loadingDict" class="flex items-center justify-center py-40px">
                <NSpin size="small" />
              </div>
              <div
                v-else-if="!tagList.length"
                class="py-36px text-center text-12.5px text-[#64748B] dark:text-[#98A2B3]"
              >
                暂无可见运营标签
              </div>
              <table v-else class="w-full border-collapse text-left text-12.5px">
                <thead
                  class="sticky top-0 z-1 bg-[#F8FAFC] text-11.5px text-[#526074] dark:bg-[#232327] dark:text-[#98A2B3]"
                >
                  <tr class="border-b border-[#0F172A]/8 dark:border-white/10">
                    <th class="px-12px py-8px font-500">标签与编码</th>
                    <th class="px-10px py-8px font-500">池域 / 归属</th>
                    <th class="px-10px py-8px font-500">状态</th>
                    <th class="px-10px py-8px text-right font-500">关联任务</th>
                    <th class="px-12px py-8px text-right font-500">生命周期操作</th>
                  </tr>
                </thead>
                <tbody class="divide-y divide-[#0F172A]/6 dark:divide-white/8">
                  <tr
                    v-for="tag in tagList"
                    :key="String(tag.tagId)"
                    class="transition-colors hover:bg-[#F8FAFC] dark:hover:bg-white/[0.03]"
                  >
                    <td class="px-12px py-8px">
                      <div class="flex items-center gap-6px">
                        <span
                          class="rd-5px px-7px py-1px text-11.5px font-500"
                          :class="TAG_TONE_CLS[tag.colorToken] || TAG_TONE_CLS.blue"
                        >
                          {{ tag.tagName }}
                        </span>
                        <span class="font-mono text-11px text-[#64748B] dark:text-[#98A2B3]">{{ tag.tagCode }}</span>
                      </div>
                    </td>
                    <td class="px-10px py-8px text-12px text-[#475569] dark:text-slate-300">
                      <span v-if="tag.tagScope === 'DEPT'">部门池 · {{ tag.ownerDeptName || '本部门' }}</span>
                      <span v-else>省厅全局</span>
                    </td>
                    <td class="px-10px py-8px">
                      <span
                        class="rd-4px px-6px py-1px text-11px font-500"
                        :class="
                          (tag.status || 'ACTIVE') === 'DEPRECATED'
                            ? 'bg-[#B45309]/10 text-[#B45309] dark:bg-amber-500/20 dark:text-amber-300'
                            : 'bg-[#0F8A43]/10 text-[#0F8A43] dark:bg-emerald-500/20 dark:text-emerald-300'
                        "
                      >
                        {{ (tag.status || 'ACTIVE') === 'DEPRECATED' ? '已停用' : '在用' }}
                      </span>
                    </td>
                    <td class="px-10px py-8px text-right font-mono tabular-nums text-[#0F172A] dark:text-slate-100">
                      {{ tag.boundJobCount ?? tag.jobCount ?? 0 }}
                    </td>
                    <td class="px-12px py-8px text-right">
                      <span v-if="tag.isSystem === '1'" class="text-11.5px text-[#94A3B8] dark:text-slate-500">
                        系统预置
                      </span>
                      <span
                        v-else-if="!canManage || tag.canManage === false"
                        class="text-11.5px text-[#94A3B8] dark:text-slate-500"
                      >
                        只读
                      </span>
                      <div v-else class="inline-flex items-center gap-4px">
                        <NButton
                          size="tiny"
                          quaternary
                          :type="(tag.status || 'ACTIVE') === 'DEPRECATED' ? 'primary' : 'warning'"
                          :loading="String(actionBusyId) === String(tag.tagId)"
                          @click="handleToggleStatus(tag)"
                        >
                          {{ (tag.status || 'ACTIVE') === 'DEPRECATED' ? '启用' : '停用' }}
                        </NButton>
                        <NButton size="tiny" quaternary @click="openMergePanel(tag)">合并</NButton>
                        <NButton size="tiny" quaternary type="error" @click="openDeletePanel(tag)">删除</NButton>
                      </div>
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
        </NTabPane>

        <!-- Tab 2: 生命周期审计与 30 天误删恢复 -->
        <NTabPane name="audit" tab="生命周期审计与误删恢复">
          <div class="flex flex-col gap-10px pt-4px">
            <div class="text-12px text-[#526074] dark:text-[#98A2B3]">
              所有标签新建、停用、合并与逻辑删除均自动留痕；30 天内误删的标签可直接基于关联快照一键还原。
            </div>

            <div class="max-h-340px overflow-y-auto rd-9px border border-[#0F172A]/8 dark:border-white/10">
              <div v-if="loadingAudit" class="flex items-center justify-center py-40px">
                <NSpin size="small" />
              </div>
              <div
                v-else-if="!auditRows.length"
                class="py-36px text-center text-12.5px text-[#64748B] dark:text-[#98A2B3]"
              >
                暂无标签治理审计记录
              </div>
              <table v-else class="w-full border-collapse text-left text-12px">
                <thead
                  class="sticky top-0 z-1 bg-[#F8FAFC] text-11.5px text-[#526074] dark:bg-[#232327] dark:text-[#98A2B3]"
                >
                  <tr class="border-b border-[#0F172A]/8 dark:border-white/10">
                    <th class="px-10px py-8px font-500">时间 / 操作人</th>
                    <th class="px-10px py-8px font-500">动作</th>
                    <th class="px-10px py-8px font-500">标签与影响</th>
                    <th class="px-10px py-8px font-500">事由</th>
                    <th class="px-10px py-8px text-right font-500">追溯操作</th>
                  </tr>
                </thead>
                <tbody class="divide-y divide-[#0F172A]/6 dark:divide-white/8">
                  <tr
                    v-for="item in auditRows"
                    :key="String(item.auditId)"
                    class="transition-colors hover:bg-[#F8FAFC] dark:hover:bg-white/[0.03]"
                  >
                    <td class="whitespace-nowrap px-10px py-8px tabular-nums">
                      <div class="font-mono text-11.5px text-[#0F172A] dark:text-slate-100">
                        {{ formatTime(item.createTime) }}
                      </div>
                      <div class="text-11px text-[#64748B] dark:text-[#98A2B3]">
                        {{ item.operatorName || '系统管理员' }}
                      </div>
                    </td>
                    <td class="whitespace-nowrap px-10px py-8px">
                      <span
                        class="rd-4px px-6px py-1px text-11px font-500"
                        :class="AUDIT_ACTION_META[item.actionType]?.cls || TAG_TONE_CLS.slate"
                      >
                        {{ AUDIT_ACTION_META[item.actionType]?.label || item.actionType }}
                      </span>
                    </td>
                    <td class="px-10px py-8px">
                      <div class="font-500 text-[#0F172A] dark:text-slate-100">
                        {{ item.tagName || item.tagCode || `#${item.tagId}` }}
                      </div>
                      <div class="text-11px text-[#64748B] tabular-nums dark:text-[#98A2B3]">
                        影响 {{ item.affectedJobCount || 0 }} 条任务
                      </div>
                    </td>
                    <td
                      class="max-w-220px truncate px-10px py-8px text-[#475569] dark:text-slate-300"
                      :title="item.reason"
                    >
                      {{ item.reason || '—' }}
                    </td>
                    <td class="whitespace-nowrap px-10px py-8px text-right">
                      <NButton
                        v-if="canManage && item.actionType === 'DELETE' && isWithinRestoreWindow(item.createTime)"
                        size="tiny"
                        type="primary"
                        secondary
                        :loading="String(restoringAuditId) === String(item.auditId)"
                        @click="handleRestore(item)"
                      >
                        一键恢复
                      </NButton>
                      <span v-else class="text-11px text-[#94A3B8] dark:text-slate-500">—</span>
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>

            <div v-if="auditTotal > 12" class="flex justify-end">
              <NPagination
                v-model:page="auditPage"
                size="small"
                :page-size="12"
                :item-count="auditTotal"
                @update:page="loadAuditLogs"
              />
            </div>
          </div>
        </NTabPane>
      </NTabs>
    </div>
  </NModal>
</template>

<style scoped>
.quota-card {
  padding: 10px 12px;
  border-radius: 9px;
  border: 1px solid rgba(15, 23, 42, 0.08);
  background-color: #f8fafc;
}

.tag-gov-root.is-dark .quota-card {
  border-color: rgba(255, 255, 255, 0.1);
  background-color: rgba(255, 255, 255, 0.03);
}
</style>
