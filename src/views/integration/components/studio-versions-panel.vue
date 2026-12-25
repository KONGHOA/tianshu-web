<script setup lang="ts">
import { computed, h, onMounted, reactive, ref, watch } from 'vue';
import { type DataTableColumns, NButton, NPopconfirm, NTag } from 'naive-ui';
import {
  fetchIntJobVersions,
  fetchIntWatermarks,
  fetchResetIntWatermark,
  fetchRollbackIntJob
} from '@/service/api/integration';
import IntTermHelp from './int-term-help.vue';

defineOptions({ name: 'StudioVersionsPanel' });

const props = defineProps<{
  jobId: CommonType.IdType | null;
  syncType?: string;
}>();

const emit = defineEmits<{
  (e: 'rolledBack'): void;
}>();

const loading = ref(false);
const watermarks = ref<Api.Integration.JobWatermark[]>([]);
const versions = ref<Api.Integration.JobVersion[]>([]);
const expandedVersionId = ref<CommonType.IdType | null>(null);

const resetModalShow = ref(false);
const resetTarget = ref<Api.Integration.JobWatermark | null>(null);
const resetForm = reactive({ cursorValue: '', reason: '' });

// 双版本行级作业脚本 Diff 对比弹窗
const diffModalShow = ref(false);
const diffLeftVer = ref<number | null>(null);
const diffRightVer = ref<number | null>(null);
const diffChangedOnly = ref(false);

const versionSelectOptions = computed(() =>
  versions.value.map(v => ({
    label: `V${v.versionNo} (${v.versionStatus === 'PUBLISHED' ? '已上线' : '草稿'})`,
    value: v.versionNo
  }))
);

const latestPublishedVersionId = computed(() => {
  const hit = versions.value.find(v => v.versionStatus === 'PUBLISHED');
  return hit ? hit.versionId : null;
});

const isNonIncrementEmpty = computed(
  () => !watermarks.value.length && Boolean(props.syncType) && props.syncType !== 'INCREMENT'
);

interface DiffLine {
  type: 'same' | 'add' | 'del';
  leftNo: string;
  rightNo: string;
  text: string;
}

function computeLcsDiff(left: string, right: string): DiffLine[] {
  const a = left.split('\n');
  const b = right.split('\n');
  const m = a.length;
  const n = b.length;
  const dp: number[][] = Array.from({ length: m + 1 }, () => Array.from({ length: n + 1 }, () => 0));
  for (let i = m - 1; i >= 0; i--) {
    for (let j = n - 1; j >= 0; j--) {
      dp[i][j] = a[i] === b[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
    }
  }
  const out: DiffLine[] = [];
  let i = 0;
  let j = 0;
  while (i < m && j < n) {
    if (a[i] === b[j]) {
      out.push({ type: 'same', leftNo: String(i + 1), rightNo: String(j + 1), text: a[i] });
      i++;
      j++;
    } else if (dp[i + 1][j] >= dp[i][j + 1]) {
      out.push({ type: 'del', leftNo: String(i + 1), rightNo: '', text: a[i] });
      i++;
    } else {
      out.push({ type: 'add', leftNo: '', rightNo: String(j + 1), text: b[j] });
      j++;
    }
  }
  while (i < m) {
    out.push({ type: 'del', leftNo: String(i + 1), rightNo: '', text: a[i++] });
  }
  while (j < n) {
    out.push({ type: 'add', leftNo: '', rightNo: String(j + 1), text: b[j++] });
  }
  return out;
}

const diffLines = computed<DiffLine[]>(() => {
  const left = versions.value.find(v => v.versionNo === diffLeftVer.value)?.hoconTemplate || '';
  const right = versions.value.find(v => v.versionNo === diffRightVer.value)?.hoconTemplate || '';
  return computeLcsDiff(left, right);
});

const diffStats = computed(() => {
  let add = 0;
  let del = 0;
  for (const ln of diffLines.value) {
    if (ln.type === 'add') add += 1;
    else if (ln.type === 'del') del += 1;
  }
  return { add, del };
});

const visibleDiffLines = computed(() =>
  diffChangedOnly.value ? diffLines.value.filter(ln => ln.type !== 'same') : diffLines.value
);

function openDiffModal(baseVerNo?: number) {
  if (versions.value.length < 2) {
    window.$message?.info('至少需要 2 个版本快照才可进行差异对比');
    return;
  }
  diffRightVer.value = versions.value[0].versionNo;
  diffLeftVer.value = baseVerNo && baseVerNo !== diffRightVer.value ? baseVerNo : versions.value[1].versionNo;
  diffChangedOnly.value = false;
  diffModalShow.value = true;
}

async function loadAll() {
  if (!props.jobId) {
    watermarks.value = [];
    versions.value = [];
    return;
  }
  loading.value = true;
  try {
    const [wRes, vRes] = await Promise.all([fetchIntWatermarks(props.jobId), fetchIntJobVersions(props.jobId)]);
    if (!wRes.error && wRes.data) watermarks.value = wRes.data;
    if (!vRes.error && vRes.data) versions.value = vRes.data;
  } finally {
    loading.value = false;
  }
}

function openReset(wm: Api.Integration.JobWatermark) {
  resetTarget.value = wm;
  resetForm.cursorValue = wm.cursorValue;
  resetForm.reason = '';
  resetModalShow.value = true;
}

async function confirmReset() {
  if (!resetTarget.value || !resetForm.cursorValue.trim() || !resetForm.reason.trim()) {
    window.$message?.warning('请填写新水位值及审计变更原因');
    return;
  }
  const { error } = await fetchResetIntWatermark(
    resetTarget.value.watermarkId,
    resetForm.cursorValue.trim(),
    resetForm.reason.trim()
  );
  if (!error) {
    window.$message?.success('增量水位已重置并记录审计轨迹');
    resetModalShow.value = false;
    loadAll();
  }
}

async function handleRollback(verNo: number) {
  if (!props.jobId) return;
  const { error } = await fetchRollbackIntJob(props.jobId, verNo);
  if (!error) {
    window.$message?.success(`已回滚至 V${verNo} 生成新草稿`);
    loadAll();
    emit('rolledBack');
  }
}

function toggleVersionScript(verId: CommonType.IdType) {
  expandedVersionId.value = expandedVersionId.value === verId ? null : verId;
}

const wmColumns: DataTableColumns<Api.Integration.JobWatermark> = [
  { title: '源表标识', key: 'tableKey', minWidth: 160 },
  {
    title: '增量水位列',
    key: 'cursorColumn',
    width: 160,
    render: r => `${r.cursorColumn}（${r.cursorType === 'NUMERIC_ID' ? '自增数字' : '时间戳'}）`
  },
  {
    title: () => h(IntTermHelp, { term: 'watermark', label: '当前增量水位' }),
    key: 'cursorValue',
    minWidth: 170,
    render: r => h('span', { class: 'font-mono font-600 text-[#2563EB] dark:text-blue-400' }, r.cursorValue)
  },
  { title: '上次增量水位', key: 'prevCursorValue', width: 160 },
  { title: '上次同步行数', key: 'lastSyncRows', width: 110, align: 'right' },
  { title: '重置审计原因', key: 'resetReason', minWidth: 150 },
  {
    title: '操作',
    key: 'act',
    width: 96,
    render: r =>
      h(NButton, { size: 'tiny', type: 'warning', secondary: true, onClick: () => openReset(r) }, () => '重置水位')
  }
];

watch(() => props.jobId, loadAll);
onMounted(loadAll);

defineExpose({ reload: loadAll });
</script>

<template>
  <div class="ts-thin-scroll h-full flex flex-col gap-12px overflow-y-auto pr-2px">
    <div
      v-if="!jobId"
      class="flex flex-1 items-center justify-center rd-12px border border-[#0F172A]/[0.08] bg-white p-32px dark:border-white/10 dark:bg-[#161922]"
    >
      <NEmpty description="请先保存当前同步任务后即可管理本任务的增量水位线与历史版本快照" />
    </div>

    <template v-else>
      <!-- 增量水位区：场景感知（全量任务收成 38px 轻量提示；单表增量展示醒目水位状态卡） -->
      <div
        v-if="isNonIncrementEmpty"
        class="flex shrink-0 items-center justify-between gap-10px rd-10px border border-[#0F172A]/[0.07] bg-white px-14px py-9px text-12.5px text-[#526074] dark:border-white/10 dark:bg-[#161922] dark:text-[#98A2B3]"
      >
        <span class="inline-flex items-center gap-6px">
          <icon-carbon-information class="text-15px text-[#2563EB] dark:text-blue-400" />
          当前任务为{{ syncType === 'CDC' ? '实时 CDC' : '全量同步' }}模式，不维护离线增量水位游标。
        </span>
        <NButton size="tiny" quaternary :loading="loading" @click="loadAll">
          <template #icon><icon-carbon-renew class="text-13px" /></template>
          刷新
        </NButton>
      </div>

      <section
        v-else-if="watermarks.length === 1"
        class="shrink-0 rd-12px border border-[#0F172A]/[0.08] bg-white p-16px shadow-[0_1px_2px_rgba(15,23,42,0.03)] dark:border-white/10 dark:bg-[#161922]"
      >
        <div class="flex flex-wrap items-center justify-between gap-10px">
          <div class="flex items-center gap-8px">
            <span class="text-14px text-[#0F172A] font-600 dark:text-[#F1F5F9]">
              <IntTermHelp term="watermark" label="当前增量水位" />
            </span>
            <span
              class="rd-full bg-[#F1F5F9] px-8px py-1.5px font-mono text-11.5px text-[#526074] dark:bg-white/10 dark:text-[#98A2B3]"
            >
              {{ watermarks[0].tableKey }} · {{ watermarks[0].cursorColumn }}
            </span>
          </div>
          <div class="flex items-center gap-6px">
            <NButton size="tiny" quaternary :loading="loading" @click="loadAll">
              <template #icon><icon-carbon-renew class="text-13px" /></template>
              刷新
            </NButton>
            <NButton size="small" type="warning" secondary @click="openReset(watermarks[0])">重置水位</NButton>
          </div>
        </div>

        <div class="mt-12px grid grid-cols-1 gap-10px sm:grid-cols-3">
          <div
            class="rd-9px border border-[#2563EB]/20 bg-[#EFF6FF]/60 px-12px py-9px dark:border-blue-400/25 dark:bg-blue-500/10"
          >
            <div class="text-11.5px text-[#526074] dark:text-[#98A2B3]">最新已同步游标（乐观锁保护）</div>
            <div class="mt-3px font-mono text-16px text-[#1D4ED8] font-600 tabular-nums dark:text-blue-300">
              {{ watermarks[0].cursorValue || '-' }}
            </div>
          </div>
          <div
            class="rd-9px border border-[#0F172A]/[0.06] bg-[#F8FAFC] px-12px py-9px dark:border-white/8 dark:bg-white/[0.03]"
          >
            <div class="text-11.5px text-[#526074] dark:text-[#98A2B3]">上一次水位游标</div>
            <div class="mt-3px font-mono text-14px text-[#0F172A] font-500 tabular-nums dark:text-[#F1F5F9]">
              {{ watermarks[0].prevCursorValue || '首次初始化' }}
            </div>
          </div>
          <div
            class="rd-9px border border-[#0F172A]/[0.06] bg-[#F8FAFC] px-12px py-9px dark:border-white/8 dark:bg-white/[0.03]"
          >
            <div class="text-11.5px text-[#526074] dark:text-[#98A2B3]">最近推进同步行数</div>
            <div class="mt-3px font-mono text-14px text-[#0F172A] font-500 tabular-nums dark:text-[#F1F5F9]">
              {{ Number(watermarks[0].lastSyncRows || 0).toLocaleString('zh-CN') }} 行
            </div>
          </div>
        </div>
        <div v-if="watermarks[0].resetReason" class="mt-8px text-12px text-[#526074] dark:text-[#98A2B3]">
          最近重置审计说明：{{ watermarks[0].resetReason }}
        </div>
      </section>

      <section
        v-else
        class="shrink-0 rd-12px border border-[#0F172A]/[0.08] bg-white p-14px shadow-[0_1px_2px_rgba(15,23,42,0.03)] dark:border-white/10 dark:bg-[#161922]"
      >
        <div class="mb-10px flex items-center justify-between">
          <span class="inline-flex items-center gap-6px text-14px text-[#0F172A] font-600 dark:text-[#F1F5F9]">
            <IntTermHelp term="watermark" label="本任务增量水位" />
            <span class="text-12px text-[#526074] font-400 dark:text-[#98A2B3]">乐观锁防并发错位</span>
          </span>
          <NButton size="tiny" quaternary :loading="loading" @click="loadAll">
            <template #icon><icon-carbon-renew class="text-13px" /></template>
            刷新
          </NButton>
        </div>
        <NDataTable
          size="small"
          :loading="loading"
          :columns="wmColumns"
          :data="watermarks"
          :row-key="r => r.watermarkId"
        />
      </section>

      <!-- 版本快照与作业脚本时间轴列表 -->
      <section
        class="flex-1 rd-12px border border-[#0F172A]/[0.08] bg-white shadow-[0_1px_2px_rgba(15,23,42,0.03)] dark:border-white/10 dark:bg-[#161922]"
      >
        <div
          class="flex flex-wrap items-center justify-between gap-8px border-b border-[#0F172A]/[0.06] px-16px py-11px dark:border-white/8"
        >
          <div class="flex items-center gap-8px">
            <span class="text-14px text-[#0F172A] font-600 dark:text-[#F1F5F9]">
              <IntTermHelp term="hocon" label="版本快照与作业脚本对比" />
            </span>
            <span
              class="rd-full bg-[#F1F5F9] px-7px py-1px font-mono text-11.5px text-[#526074] font-600 tabular-nums dark:bg-white/10 dark:text-[#98A2B3]"
            >
              共 {{ versions.length }} 版
            </span>
          </div>
          <NButton size="small" type="primary" secondary :disabled="versions.length < 2" @click="openDiffModal()">
            <template #icon><icon-carbon-compare class="text-14px" /></template>
            双版本脚本对比
          </NButton>
        </div>

        <div class="p-14px">
          <NEmpty v-if="!versions.length" size="small" description="暂无历史版本快照" class="py-24px" />
          <div v-else class="flex flex-col divide-y divide-[#0F172A]/[0.06] dark:divide-white/[0.06]">
            <div v-for="ver in versions" :key="ver.versionId" class="relative py-11px pl-12px first:pt-2px last:pb-2px">
              <!-- 当前线上生效版左翠绿竖标 -->
              <span
                v-if="ver.versionId === latestPublishedVersionId"
                class="absolute bottom-8px left-0 top-8px w-3px rd-full bg-[#047857] dark:bg-emerald-400"
              />

              <div class="flex flex-wrap items-center justify-between gap-10px">
                <div class="min-w-0 flex flex-wrap items-center gap-8px">
                  <span class="font-mono text-13px text-[#0F172A] font-600 dark:text-[#F1F5F9]">
                    V{{ ver.versionNo }}
                  </span>
                  <NTag size="tiny" :bordered="false" :type="ver.versionStatus === 'PUBLISHED' ? 'success' : 'default'">
                    {{
                      ver.versionId === latestPublishedVersionId
                        ? '当前线上'
                        : ver.versionStatus === 'PUBLISHED'
                          ? '历史已上线'
                          : '草稿快照'
                    }}
                  </NTag>
                  <span class="text-12.5px text-[#0F172A] dark:text-[#F1F5F9]">
                    {{ ver.changeRemark || '常规配置保存' }}
                  </span>
                  <span class="font-mono text-11.5px text-[#526074] dark:text-[#98A2B3]">
                    {{ ver.createTime }}
                  </span>
                </div>

                <div class="flex shrink-0 items-center gap-6px">
                  <NButton size="tiny" quaternary @click="toggleVersionScript(ver.versionId)">
                    <template #icon><icon-carbon-code class="text-13px" /></template>
                    {{ expandedVersionId === ver.versionId ? '收起脚本' : '查看脚本' }}
                  </NButton>
                  <NButton
                    v-if="versions.length >= 2"
                    size="tiny"
                    quaternary
                    type="primary"
                    @click="openDiffModal(ver.versionNo)"
                  >
                    与最新版对比
                  </NButton>
                  <NPopconfirm @positive-click="handleRollback(ver.versionNo)">
                    <template #trigger>
                      <NButton size="tiny" type="warning" secondary>回滚为新草稿</NButton>
                    </template>
                    确定以 V{{ ver.versionNo }} 的快照生成最新草稿并重新载入工作台吗？
                  </NPopconfirm>
                </div>
              </div>

              <div
                v-if="expandedVersionId === ver.versionId"
                class="mt-10px overflow-hidden rd-8px border border-slate-700/70 bg-[#0F172A]"
              >
                <div class="flex items-center justify-between border-b border-white/10 bg-[#1E293B] px-10px py-5px">
                  <span class="text-11.5px text-slate-200 font-500">V{{ ver.versionNo }} 作业脚本快照（SM4 脱敏）</span>
                </div>
                <pre
                  class="ts-thin-scroll m-0 max-h-240px overflow-auto p-10px font-mono text-12px text-[#E2E8F0] leading-5"
                  >{{ ver.hoconTemplate || '# 暂无作业脚本内容' }}</pre
                >
              </div>
            </div>
          </div>
        </div>
      </section>
    </template>

    <NModal
      v-model:show="resetModalShow"
      preset="card"
      title="重置增量水位（强制审计留痕）"
      style="width: min(460px, 92vw)"
    >
      <NForm label-placement="top" size="small">
        <NFormItem label="新水位值" required>
          <NInput v-model:value="resetForm.cursorValue" class="font-mono" placeholder="如 2026-12-01 00:00:00" />
        </NFormItem>
        <NFormItem label="审计变更原因" required>
          <NInput v-model:value="resetForm.reason" type="textarea" :rows="2" placeholder="说明回溯或重置水位原因" />
        </NFormItem>
      </NForm>
      <template #footer>
        <NSpace justify="end">
          <NButton @click="resetModalShow = false">取消</NButton>
          <NButton type="warning" @click="confirmReset">确认重置</NButton>
        </NSpace>
      </template>
    </NModal>

    <NModal v-model:show="diffModalShow" preset="card" title="双版本作业脚本行级对比" style="width: min(920px, 94vw)">
      <div class="mb-10px flex flex-wrap items-center justify-between gap-10px">
        <div class="flex flex-wrap items-center gap-8px">
          <span class="text-12px text-[#526074] dark:text-[#98A2B3]">基准版本：</span>
          <NSelect v-model:value="diffLeftVer" size="small" class="!w-170px" :options="versionSelectOptions" />
          <icon-carbon-arrow-right class="text-13px text-[#526074]" />
          <span class="text-12px text-[#526074] dark:text-[#98A2B3]">对比版本：</span>
          <NSelect v-model:value="diffRightVer" size="small" class="!w-170px" :options="versionSelectOptions" />
        </div>
        <div class="flex items-center gap-10px">
          <span
            class="rd-full bg-[#ECFDF5] px-8px py-1px font-mono text-11.5px text-[#047857] font-600 dark:bg-emerald-500/18 dark:text-emerald-300"
          >
            +{{ diffStats.add }} 行
          </span>
          <span
            class="rd-full bg-[#FEF2F2] px-8px py-1px font-mono text-11.5px text-[#C81E2B] font-600 dark:bg-rose-500/18 dark:text-rose-300"
          >
            -{{ diffStats.del }} 行
          </span>
          <NCheckbox v-model:checked="diffChangedOnly" size="small">仅看变更行</NCheckbox>
        </div>
      </div>

      <div
        class="ts-thin-scroll max-h-480px overflow-auto rd-8px border border-slate-700 bg-[#0F172A] font-mono text-12px leading-5.5"
      >
        <div v-if="!visibleDiffLines.length" class="py-32px text-center text-12.5px text-slate-300">
          两个版本的作业脚本内容完全一致
        </div>
        <div
          v-for="(ln, idx) in visibleDiffLines"
          :key="idx"
          class="flex px-10px"
          :class="
            ln.type === 'add'
              ? 'bg-emerald-950/70 text-emerald-300'
              : ln.type === 'del'
                ? 'bg-rose-950/70 text-rose-300'
                : 'text-slate-300'
          "
        >
          <span class="w-36px shrink-0 select-none pr-8px text-right text-slate-400">{{ ln.leftNo }}</span>
          <span class="w-36px shrink-0 select-none pr-8px text-right text-slate-400">{{ ln.rightNo }}</span>
          <span class="w-16px shrink-0 select-none font-bold">
            {{ ln.type === 'add' ? '+' : ln.type === 'del' ? '-' : ' ' }}
          </span>
          <span class="whitespace-pre-wrap break-all">{{ ln.text }}</span>
        </div>
      </div>
    </NModal>
  </div>
</template>

<style scoped>
.ts-thin-scroll {
  scrollbar-width: thin;
  scrollbar-color: rgba(100, 116, 139, 0.28) transparent;
}
.ts-thin-scroll::-webkit-scrollbar {
  width: 6px;
  height: 6px;
}
.ts-thin-scroll::-webkit-scrollbar-thumb {
  border-radius: 999px;
  background-color: rgba(100, 116, 139, 0.28);
}
</style>
