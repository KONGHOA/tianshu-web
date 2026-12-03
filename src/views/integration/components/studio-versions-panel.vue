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
}>();

const emit = defineEmits<{
  (e: 'rolledBack'): void;
}>();

const loading = ref(false);
const watermarks = ref<Api.Integration.JobWatermark[]>([]);
const versions = ref<Api.Integration.JobVersion[]>([]);

const resetModalShow = ref(false);
const resetTarget = ref<Api.Integration.JobWatermark | null>(null);
const resetForm = reactive({ cursorValue: '', reason: '' });

// 双版本行级 HOCON Diff 对比弹窗
const diffModalShow = ref(false);
const diffLeftVer = ref<number | null>(null);
const diffRightVer = ref<number | null>(null);

const versionSelectOptions = computed(() =>
  versions.value.map(v => ({
    label: `V${v.versionNo} (${v.versionStatus === 'PUBLISHED' ? '已上线' : '草稿'})`,
    value: v.versionNo
  }))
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

function openDiffModal(baseVerNo?: number) {
  if (versions.value.length < 2) {
    window.$message?.info('至少需要 2 个版本快照才可进行差异对比');
    return;
  }
  diffRightVer.value = versions.value[0].versionNo;
  diffLeftVer.value = baseVerNo && baseVerNo !== diffRightVer.value ? baseVerNo : versions.value[1].versionNo;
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
    window.$message?.success('增量高水位已重置并记录审计轨迹');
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

const wmColumns: DataTableColumns<Api.Integration.JobWatermark> = [
  { title: '源表标识', key: 'tableKey', minWidth: 160 },
  {
    title: '增量水位列',
    key: 'cursorColumn',
    width: 160,
    render: r => `${r.cursorColumn} (${r.cursorType === 'NUMERIC_ID' ? '自增数字' : '时间戳'})`
  },
  {
    title: () => h(IntTermHelp, { term: 'watermark', label: '当前增量水位' }),
    key: 'cursorValue',
    minWidth: 170,
    render: r => h('span', { class: 'font-mono font-600 text-[#0e42d2] dark:text-blue-300' }, r.cursorValue)
  },
  { title: '上次增量水位', key: 'prevCursorValue', width: 160 },
  { title: '上次同步行数', key: 'lastSyncRows', width: 110 },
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
  <div class="h-full flex flex-col gap-12px overflow-auto">
    <div
      v-if="!jobId"
      class="flex flex-1 items-center justify-center rd-12px border border-slate-200/90 bg-white p-32px dark:border-white/10 dark:bg-[#181b22]"
    >
      <NEmpty description="请先保存当前同步任务后即可管理本任务的增量水位线与历史版本快照" />
    </div>

    <template v-else>
      <div class="rd-12px border border-slate-200/90 bg-white p-14px shadow-sm dark:border-white/10 dark:bg-[#181b22]">
        <div class="mb-10px flex items-center justify-between">
          <span class="inline-flex items-center gap-4px text-13.5px text-slate-800 font-700 dark:text-slate-100">
            <IntTermHelp term="watermark" label="本任务增量水位" />
            <span class="text-11.5px text-slate-400 font-400">（乐观锁防并发错位）</span>
          </span>
          <NButton size="tiny" secondary :loading="loading" @click="loadAll">刷新</NButton>
        </div>
        <NDataTable
          size="small"
          :loading="loading"
          :columns="wmColumns"
          :data="watermarks"
          :row-key="r => r.watermarkId"
        />
      </div>

      <div
        class="flex-1 rd-12px border border-slate-200/90 bg-white p-14px shadow-sm dark:border-white/10 dark:bg-[#181b22]"
      >
        <div class="mb-10px flex flex-wrap items-center justify-between gap-8px">
          <span class="inline-flex items-center gap-4px text-13.5px text-slate-800 font-700 dark:text-slate-100">
            <IntTermHelp term="hocon" label="版本快照与作业脚本（HOCON）对比" />
            <span class="text-12px text-slate-400 font-400">（共 {{ versions.length }} 个版本）</span>
          </span>
          <NButton size="tiny" type="primary" secondary :disabled="versions.length < 2" @click="openDiffModal()">
            双版本作业脚本对比
          </NButton>
        </div>
        <NEmpty v-if="!versions.length" size="small" description="暂无历史版本快照" />
        <div v-else class="flex flex-col gap-10px">
          <div
            v-for="ver in versions"
            :key="ver.versionId"
            class="rd-10px border border-slate-200/80 p-12px dark:border-white/10"
          >
            <div class="flex flex-wrap items-center justify-between gap-8px">
              <div class="flex items-center gap-8px">
                <NTag :type="ver.versionStatus === 'PUBLISHED' ? 'success' : 'default'" size="small">
                  V{{ ver.versionNo }} · {{ ver.versionStatus === 'PUBLISHED' ? '已上线' : '草稿' }}
                </NTag>
                <span class="text-12px text-slate-600 dark:text-slate-300">
                  {{ ver.changeRemark || '常规配置保存' }}
                </span>
                <span class="text-11px text-slate-400">{{ ver.createTime }}</span>
              </div>
              <NSpace size="small">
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
                    <NButton size="tiny" type="warning" secondary>回滚此版本为新草稿</NButton>
                  </template>
                  确定以 V{{ ver.versionNo }} 的快照生成最新草稿并重新载入工作台吗？
                </NPopconfirm>
              </NSpace>
            </div>
            <NCollapse class="mt-8px">
              <NCollapseItem title="查看该版本作业脚本（HOCON · 脱敏）" name="hocon">
                <pre
                  class="max-h-220px overflow-auto rd-8px bg-[#0f172a] p-10px font-mono text-11.5px text-slate-200"
                  >{{ ver.hoconTemplate || '# 暂无作业脚本（HOCON）内容' }}</pre
                >
              </NCollapseItem>
            </NCollapse>
          </div>
        </div>
      </div>
    </template>

    <NModal
      v-model:show="resetModalShow"
      preset="card"
      title="重置增量水位（强制审计留痕）"
      style="width: min(460px, 92vw)"
    >
      <NForm label-placement="left" :label-width="96" size="small">
        <NFormItem label="新水位值" required>
          <NInput v-model:value="resetForm.cursorValue" placeholder="如 2026-12-01 00:00:00" />
        </NFormItem>
        <NFormItem label="审计原因" required>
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

    <NModal
      v-model:show="diffModalShow"
      preset="card"
      title="双版本作业脚本（HOCON）行级对比"
      style="width: min(860px, 94vw)"
    >
      <div class="mb-10px flex flex-wrap items-center gap-10px">
        <span class="text-12px text-slate-500">基准版本（旧）：</span>
        <NSelect v-model:value="diffLeftVer" size="small" class="!w-180px" :options="versionSelectOptions" />
        <span class="text-12px text-slate-500">对比版本（新）：</span>
        <NSelect v-model:value="diffRightVer" size="small" class="!w-180px" :options="versionSelectOptions" />
      </div>
      <div
        class="max-h-460px overflow-auto rd-8px border border-slate-700 bg-[#0f172a] font-mono text-11.5px leading-5"
      >
        <div
          v-for="(ln, idx) in diffLines"
          :key="idx"
          class="flex px-8px"
          :class="
            ln.type === 'add'
              ? 'bg-emerald-950/70 text-emerald-300'
              : ln.type === 'del'
                ? 'bg-rose-950/70 text-rose-300'
                : 'text-slate-300'
          "
        >
          <span class="w-36px shrink-0 select-none text-right pr-8px text-slate-500">{{ ln.leftNo }}</span>
          <span class="w-36px shrink-0 select-none text-right pr-8px text-slate-500">{{ ln.rightNo }}</span>
          <span class="w-16px shrink-0 select-none font-bold">
            {{ ln.type === 'add' ? '+' : ln.type === 'del' ? '-' : ' ' }}
          </span>
          <span class="whitespace-pre-wrap break-all">{{ ln.text }}</span>
        </div>
      </div>
    </NModal>
  </div>
</template>
