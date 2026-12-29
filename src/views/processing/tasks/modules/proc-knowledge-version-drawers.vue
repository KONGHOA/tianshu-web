<script setup lang="tsx">
import { computed, ref, watch } from 'vue';
import { NButton, NDataTable, NDrawer, NDrawerContent, NInput, NSelect, NSpin, NTabPane, NTabs } from 'naive-ui';
import type { DataTableColumns } from 'naive-ui';
import {
  fetchApproveProcSynonym,
  fetchGetProcTaskDetail,
  fetchListProcConsensus,
  fetchListProcSynonyms,
  fetchRebuildProcConsensus
} from '@/service/api/processing';
import { useThemeStore } from '@/store/modules/theme';
import ProcSqlViewer from '../../components/proc-sql-viewer.vue';

defineOptions({ name: 'ProcKnowledgeVersionDrawers', inheritAttrs: false });

const props = defineProps<{
  kbShow: boolean;
  kbInitialTab?: 'consensus' | 'synonyms';
  kbOnlyCandidates?: boolean;
  alignMetrics?: Record<string, any>;
  versionShow: boolean;
  versionTaskId: CommonType.IdType | null;
  versionTaskName: string;
}>();

const emit = defineEmits<{
  (e: 'update:kbShow', val: boolean): void;
  (e: 'update:versionShow', val: boolean): void;
  (e: 'kbUpdated'): void;
}>();

const themeStore = useThemeStore();

// 对标知识库状态
const knowledgeTab = ref<'consensus' | 'synonyms'>('consensus');
const consensusLoading = ref(false);
const consensusRebuilding = ref(false);
const consensusKeyword = ref('');
const consensusTypeFilter = ref<string | null>(null);
const consensusList = ref<Api.Processing.AlignConsensusItem[]>([]);

const synonymLoading = ref(false);
const synonymKeyword = ref('');
const synonymStatus = ref<string | null>(null);
const synonymList = ref<Array<Record<string, any>>>([]);

// 版本快照状态
const versionLoading = ref(false);
const versionList = ref<Api.Processing.ProcTaskVersion[]>([]);
const activeVersionId = ref<CommonType.IdType | null>(null);
const activeSqlTab = ref<'main' | 'reconcile' | 'quarantine'>('main');

const candidateSynonymCount = computed(() => Number(props.alignMetrics?.autoLearnedCandidateCount ?? 0));

const activeVersion = computed<Api.Processing.ProcTaskVersion | null>(() => {
  if (!versionList.value.length) return null;
  if (activeVersionId.value != null) {
    const m = versionList.value.find(v => String(v.versionId) === String(activeVersionId.value));
    if (m) return m;
  }
  return versionList.value[0];
});

const activeVersionSql = computed(() => {
  const v = activeVersion.value;
  if (!v) return '';
  if (activeSqlTab.value === 'reconcile') return v.reconcileSql || '-- 当前版本未生成数据对账脚本';
  if (activeSqlTab.value === 'quarantine') return v.quarantineSql || '-- 当前版本未生成问题库分流脚本';
  return v.mainSql || '-- 当前版本暂无主处理脚本';
});

async function loadConsensus() {
  consensusLoading.value = true;
  try {
    const res = await fetchListProcConsensus({
      keyword: consensusKeyword.value.trim() || undefined,
      isContextException: consensusTypeFilter.value || undefined
    });
    if (!res.error && res.data) consensusList.value = res.data;
  } finally {
    consensusLoading.value = false;
  }
}

async function handleRebuildConsensus() {
  consensusRebuilding.value = true;
  try {
    const res = await fetchRebuildProcConsensus();
    if (!res.error && res.data) {
      window.$message?.success(
        `经验库校准完成：已基于 ${res.data.activePublishedTaskCount} 个生效任务更新 ${res.data.upsertedCount} 条映射，清理失效记录 ${res.data.removedCount} 条`
      );
      await loadConsensus();
      emit('kbUpdated');
    }
  } finally {
    consensusRebuilding.value = false;
  }
}

async function loadSynonyms() {
  synonymLoading.value = true;
  try {
    const res = await fetchListProcSynonyms({
      status: synonymStatus.value || undefined,
      keyword: synonymKeyword.value.trim() || undefined
    });
    if (!res.error && res.data) synonymList.value = res.data;
  } finally {
    synonymLoading.value = false;
  }
}

async function handleApproveSynonym(synonymId: CommonType.IdType) {
  const res = await fetchApproveProcSynonym(synonymId);
  if (!res.error) {
    window.$message?.success('候选同义词已审核加入业务同义词库');
    await loadSynonyms();
    emit('kbUpdated');
  }
}

async function loadVersions() {
  if (!props.versionTaskId) return;
  versionLoading.value = true;
  versionList.value = [];
  activeVersionId.value = null;
  activeSqlTab.value = 'main';
  try {
    const res = await fetchGetProcTaskDetail(props.versionTaskId);
    if (!res.error && res.data) {
      versionList.value = res.data.versions || [];
      activeVersionId.value = versionList.value[0]?.versionId ?? null;
    }
  } finally {
    versionLoading.value = false;
  }
}

watch(
  () => props.kbShow,
  val => {
    if (val) {
      knowledgeTab.value = props.kbInitialTab || 'consensus';
      if (props.kbOnlyCandidates) synonymStatus.value = 'CANDIDATE';
      loadConsensus();
      loadSynonyms();
    }
  }
);

watch(
  () => [props.versionShow, props.versionTaskId],
  ([show, id]) => {
    if (show && id) loadVersions();
  }
);

const consensusColumns: DataTableColumns<Api.Processing.AlignConsensusItem> = [
  {
    title: '源字段名 / 注释',
    key: 'sourceColNorm',
    width: 190,
    render: row => (
      <div class="flex flex-col gap-0.5">
        <span class="font-mono text-xs font-semibold proc-ink-1">{row.sourceColNorm}</span>
        {row.sourceCommentNorm && <span class="truncate text-[11px] proc-ink-3">{row.sourceCommentNorm}</span>}
      </div>
    )
  },
  {
    title: '映射标准数据元',
    key: 'targetDeName',
    width: 210,
    render: row => (
      <div class="flex flex-col gap-0.5">
        <span class="text-xs font-medium proc-ink-1">{row.targetDeName || '—'}</span>
        {row.targetDqNamesJson && row.targetDqNamesJson.length > 0 && (
          <span class="text-[11px] proc-ink-3">限定词：{row.targetDqNamesJson.join(' / ')}</span>
        )}
      </div>
    )
  },
  {
    title: '采用次数',
    key: 'confirmCount',
    width: 90,
    align: 'right',
    render: row => <span class="font-mono text-xs proc-tabular">{row.confirmCount ?? 0}</span>
  },
  {
    title: '支撑表 / 来源',
    key: 'confirmedTableNamesJson',
    ellipsis: { tooltip: true },
    render: row => (
      <span class="font-mono text-[11px] proc-ink-2">
        {row.confirmedTableNamesJson?.length ? row.confirmedTableNamesJson.join(', ') : row.lastConfirmTableName || '—'}
      </span>
    )
  }
];

const synonymColumns: DataTableColumns<Record<string, any>> = [
  { title: '源业务词汇', key: 'sourceTerm', width: 180 },
  { title: '映射标准词', key: 'targetTerm', width: 180 },
  { title: '出现次数', key: 'hitCount', width: 88, align: 'right' },
  {
    title: '状态',
    key: 'status',
    width: 96,
    render: row => (
      <span class={`proc-pill ${row.status === 'ACTIVE' ? 'proc-pill-ok' : 'proc-pill-warn'}`}>
        {row.status === 'ACTIVE' ? '已生效' : '待审核'}
      </span>
    )
  },
  {
    title: '操作',
    key: 'op',
    width: 96,
    align: 'right',
    render: row =>
      row.status !== 'ACTIVE' ? (
        <NButton size="tiny" type="primary" secondary onClick={() => handleApproveSynonym(row.synonymId)}>
          通过
        </NButton>
      ) : (
        <span class="text-xs proc-ink-3">—</span>
      )
  }
];
</script>

<template>
  <!-- 对标知识库与同义词抽屉 -->
  <NDrawer :show="kbShow" width="min(880px, 94vw)" placement="right" @update:show="v => emit('update:kbShow', v)">
    <NDrawerContent title="对标知识库与业务同义词" closable :native-scrollbar="false">
      <div class="proc-studio-scope flex flex-col gap-3.5" :class="{ 'is-dark': themeStore.darkMode }">
        <div class="grid grid-cols-3 gap-2.5">
          <div class="proc-recessed px-3.5 py-2.5">
            <div class="text-xs proc-ink-2">历史对标经验</div>
            <div class="mt-0.5 text-lg font-semibold proc-ink-1 proc-tabular">
              {{ alignMetrics?.globalKbCount ?? consensusList.length }}
            </div>
          </div>
          <div class="proc-recessed px-3.5 py-2.5">
            <div class="text-xs proc-ink-2">业务同义词库</div>
            <div class="mt-0.5 text-lg font-semibold proc-ink-1 proc-tabular">
              {{ alignMetrics?.activeSynonymCount ?? synonymList.length }}
            </div>
          </div>
          <div class="proc-recessed px-3.5 py-2.5">
            <div class="text-xs proc-ink-2">待审候选同义词</div>
            <div class="mt-0.5 text-lg font-semibold text-amber-700 proc-tabular dark:text-amber-400">
              {{ candidateSynonymCount }}
            </div>
          </div>
        </div>

        <NTabs v-model:value="knowledgeTab" type="line" size="small">
          <NTabPane name="consensus" :tab="`历史对标经验 (${consensusList.length})`">
            <div class="mb-2.5 flex flex-wrap items-center justify-between gap-2 pt-1">
              <div class="flex items-center gap-2">
                <NInput
                  v-model:value="consensusKeyword"
                  size="small"
                  clearable
                  placeholder="搜索字段名、数据元或支撑表"
                  style="width: 240px"
                  @keyup.enter="loadConsensus"
                  @clear="loadConsensus"
                />
                <NButton size="small" secondary @click="loadConsensus">检索</NButton>
              </div>
              <NButton size="small" secondary :loading="consensusRebuilding" @click="handleRebuildConsensus">
                校准经验库
              </NButton>
            </div>
            <NDataTable
              :loading="consensusLoading"
              :columns="consensusColumns"
              :data="consensusList"
              :row-key="r => r.kbId"
              size="small"
              :bordered="false"
              :max-height="460"
            />
          </NTabPane>

          <NTabPane name="synonyms" :tab="`业务同义词 (${synonymList.length})`">
            <div class="mb-2.5 flex flex-wrap items-center gap-2 pt-1">
              <NInput
                v-model:value="synonymKeyword"
                size="small"
                clearable
                placeholder="搜索同义词..."
                style="width: 220px"
                @keyup.enter="loadSynonyms"
                @clear="loadSynonyms"
              />
              <NSelect
                v-model:value="synonymStatus"
                size="small"
                clearable
                placeholder="全部状态"
                style="width: 120px"
                :options="[
                  { label: '已生效', value: 'ACTIVE' },
                  { label: '待审核', value: 'CANDIDATE' }
                ]"
                @update:value="loadSynonyms"
              />
              <NButton size="small" secondary @click="loadSynonyms">检索</NButton>
            </div>
            <NDataTable
              :loading="synonymLoading"
              :columns="synonymColumns"
              :data="synonymList"
              :row-key="r => r.synonymId"
              size="small"
              :bordered="false"
              :max-height="460"
            />
          </NTabPane>
        </NTabs>
      </div>
    </NDrawerContent>
  </NDrawer>

  <!-- 版本历史多脚本快照抽屉 -->
  <NDrawer
    :show="versionShow"
    width="min(860px, 94vw)"
    placement="right"
    @update:show="v => emit('update:versionShow', v)"
  >
    <NDrawerContent :title="`版本快照 · ${versionTaskName}`" closable :native-scrollbar="false">
      <div class="proc-studio-scope flex flex-col gap-3" :class="{ 'is-dark': themeStore.darkMode }">
        <NSpin :show="versionLoading">
          <div v-if="!versionList.length && !versionLoading" class="py-12 text-center text-xs proc-ink-3">
            该任务尚未发布过固化版本
          </div>
          <div v-else class="flex flex-col gap-3">
            <div class="flex flex-wrap items-center gap-1.5">
              <button
                v-for="v in versionList"
                :key="String(v.versionId)"
                type="button"
                class="proc-step-pill !h-[28px] !px-3 !text-xs"
                :class="{ 'is-active': String(activeVersion?.versionId) === String(v.versionId) }"
                @click="
                  activeVersionId = v.versionId;
                  activeSqlTab = 'main';
                "
              >
                <span class="font-mono font-semibold">v{{ v.versionNo }}</span>
                <span v-if="v.createTime" class="text-[11px] opacity-80">{{ v.createTime.slice(5, 16) }}</span>
              </button>
            </div>

            <div v-if="activeVersion?.publishRemark" class="proc-recessed px-3 py-2 text-xs proc-ink-2">
              发布说明：{{ activeVersion.publishRemark }}
            </div>

            <NTabs v-model:value="activeSqlTab" type="line" size="small">
              <NTabPane name="main" tab="主处理脚本" />
              <NTabPane name="reconcile" tab="对账核验脚本" />
              <NTabPane name="quarantine" tab="问题库分流脚本" />
            </NTabs>

            <ProcSqlViewer :model-value="activeVersionSql" min-height="380px" readonly />
          </div>
        </NSpin>
      </div>
    </NDrawerContent>
  </NDrawer>
</template>
