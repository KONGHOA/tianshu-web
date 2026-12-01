<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue';
import {
  fetchCompileTranscodeSql,
  fetchDeleteStdCrosswalk,
  fetchDeleteStdSourceCodeSet,
  fetchDeleteStdSynonymKb,
  fetchMaterializeCrosswalk,
  fetchPromoteStdSourceCodeSet,
  fetchSaveStdSourceCodeSet,
  fetchStdCodeSets,
  fetchStdCrosswalkMappings,
  fetchStdDataElements,
  fetchStdSourceCodeSets,
  fetchStdSynonymKb
} from '@/service/api/governance';
import { fetchGetApplicationOptions } from '@/service/api/metadata/application';
import { fetchGetDatasourceList } from '@/service/api/metadata/datasource';
import { useAuth } from '@/hooks/business/auth';
import CodeMappingWorkbenchDrawer from '../components/code-mapping-workbench-drawer.vue';
import { DIALECT_OPTIONS } from '../components/std-constants';

defineOptions({ name: 'StdMappingTranscodePanel' });

const emit = defineEmits<{ (e: 'changed'): void }>();
const { hasAuth } = useAuth();
const canSniff = computed(() => hasAuth(['governance:standard:sniff', 'governance:standard:mapping']));
const canMapping = computed(() => hasAuth('governance:standard:mapping'));
const canSaveSource = computed(() => hasAuth(['governance:standard:mapping', 'governance:standard:add']));
const canPromoteSource = computed(() => hasAuth(['governance:standard:publish', 'governance:standard:mapping']));
const canRemoveSource = computed(() => hasAuth('governance:standard:remove'));

const subTab = ref<'crosswalk' | 'sourcePool' | 'compiler' | 'synonymKb'>('crosswalk');
const loading = ref(false);

// 公共下拉
const codeSets = ref<Api.GovernanceStandard.StdCodeSet[]>([]);
const dataElements = ref<Api.GovernanceStandard.StdDataElement[]>([]);
const datasources = ref<Array<{ dsId: CommonType.IdType; dsName: string; dsType: string }>>([]);
const applications = ref<Api.Metadata.Application[]>([]);

// 1. Crosswalk 映射列表
const filterCodeSetId = ref<CommonType.IdType | null>(null);
const filterSysCode = ref<string | null>(null);
const filterAction = ref<string | null>(null);
const crosswalks = ref<Api.GovernanceStandard.StdCodeMapping[]>([]);

// 三桶嗅探抽屉
const workbenchShow = ref(false);
const workbenchCodeSetId = ref<CommonType.IdType | null>(null);
const workbenchSourceSetId = ref<CommonType.IdType | null>(null);

// 2. 客户非标码表池
const sourceSets = ref<Api.GovernanceStandard.StdSourceCodeSet[]>([]);
const srcModalShow = ref(false);
const srcSaving = ref(false);
const srcSubmitAttempted = ref(false);
const srcFormError = ref('');
const srcSetNameInputRef = ref<{ focus?: () => void } | null>(null);
const srcForm = ref({
  sourceSystemCode: 'SYS_EXT_01',
  sourceSystemName: '外单位业务库',
  setName: '',
  rawTableName: '',
  itemsText: 'M,男性,1200\nF,女性,1100\nU,未知,80',
  remark: ''
});

// 3. 双引擎转码 SQL 编译 + 一键物化维表
const compileForm = ref({
  codeSetId: null as CommonType.IdType | null,
  sourceSystemCode: '*',
  dialect: 'doris',
  tableName: 'ods_case_person',
  columnName: 'gender_code',
  pkColumn: 'zjlid',
  overrideMode: 'AUTO',
  deId: null as CommonType.IdType | null
});
const compiling = ref(false);
const compiled = ref<Api.GovernanceStandard.TranscodeCompileResult | null>(null);
const sqlTab = ref<'transcode' | 'crosswalkDdl' | 'quarantine' | 'recon' | 'replay'>('transcode');

// 物化维表弹窗
const matShow = ref(false);
const matLoading = ref(false);
const matForm = ref({
  targetDsId: null as CommonType.IdType | null,
  schemaName: ''
});
const matResult = ref<Api.GovernanceStandard.MaterializeResult | null>(null);

// 4. 同义词知识库
const synonyms = ref<Api.GovernanceStandard.StdCodeSynonymKb[]>([]);
const synFilterCodeSetId = ref<CommonType.IdType | null>(null);
const synKeyword = ref('');

const ACTION_META_MAP: Record<string, { label: string; type: 'success' | 'error' | 'warning' }> = {
  MAP: { label: '落码映射 (MAP)', type: 'success' },
  DIRTY_ISOLATE: { label: '232 脏码隔离', type: 'error' },
  KEEP_RAW: { label: '原值暂留', type: 'warning' }
};

const SOURCE_STATUS_MAP: Record<string, { label: string; type: 'success' | 'info' | 'warning' }> = {
  PROMOTED: { label: '已升格标准', type: 'success' },
  MAPPED: { label: '已对标', type: 'info' },
  PENDING: { label: '待对标', type: 'warning' }
};

const SYN_ORIGIN_MAP: Record<string, { label: string; type: 'info' | 'success' | 'warning' }> = {
  SEED: { label: '预置种子', type: 'info' },
  MANUAL_CONFIRM: { label: '审签自学习', type: 'success' },
  QUARANTINE_FIX: { label: '232 补码反哺', type: 'warning' }
};

const appNameByCode = computed(() => {
  const map = new Map<string, string>();
  for (const app of applications.value) {
    if (app.appCode) map.set(app.appCode, app.appName);
  }
  return map;
});

const sourceSystemOptions = computed(() => {
  const seen = new Set<string>(['*']);
  const opts: Array<{ label: string; value: string }> = [{ label: '* · 全局通用（所有系统默认继承）', value: '*' }];
  for (const app of applications.value) {
    if (app.appCode && !seen.has(app.appCode)) {
      seen.add(app.appCode);
      opts.push({ label: `${app.appCode} · ${app.appName}`, value: app.appCode });
    }
  }
  for (const row of crosswalks.value) {
    const code = row.sourceSystemCode?.trim();
    if (code && !seen.has(code)) {
      seen.add(code);
      opts.push({ label: code, value: code });
    }
  }
  for (const s of sourceSets.value) {
    const code = s.sourceSystemCode?.trim();
    if (code && !seen.has(code)) {
      seen.add(code);
      opts.push({ label: s.sourceSystemName ? `${code} · ${s.sourceSystemName}` : code, value: code });
    }
  }
  return opts;
});

const crosswalkStats = computed(() => {
  let map = 0;
  let dirty = 0;
  let keepRaw = 0;
  for (const r of crosswalks.value) {
    if (r.mappingAction === 'MAP') map += 1;
    else if (r.mappingAction === 'DIRTY_ISOLATE') dirty += 1;
    else keepRaw += 1;
  }
  return { map, dirty, keepRaw };
});

function getCodeSetName(id?: CommonType.IdType | null) {
  if (!id) return '-';
  const f = codeSets.value.find(c => String(c.codeSetId) === String(id));
  return f ? `${f.codeSetCode} · ${f.codeSetName}` : String(id);
}

const filteredSynonyms = computed(() => {
  const kw = synKeyword.value.trim().toLowerCase();
  return synonyms.value.filter(kb => {
    if (synFilterCodeSetId.value && String(kb.codeSetId) !== String(synFilterCodeSetId.value)) {
      return false;
    }
    if (!kw) return true;
    return (
      String(kb.sourceTokenNorm ?? '')
        .toLowerCase()
        .includes(kw) ||
      String(kb.targetCode ?? '')
        .toLowerCase()
        .includes(kw) ||
      getCodeSetName(kb.codeSetId).toLowerCase().includes(kw)
    );
  });
});

const activeCompiledSql = computed(() => {
  if (!compiled.value) return '';
  if (sqlTab.value === 'transcode') return compiled.value.transcodeSelectSql || '';
  if (sqlTab.value === 'crosswalkDdl') return compiled.value.crosswalkTableDdl || '';
  if (sqlTab.value === 'quarantine') {
    return `${compiled.value.quarantineTableDdl || ''}\n${compiled.value.quarantineInsertSql || ''}`.trim();
  }
  if (sqlTab.value === 'recon') return compiled.value.reconciliationSql || '';
  return compiled.value.replayFixSql || '';
});

watch(
  () => srcForm.value.sourceSystemCode,
  code => {
    const matched = appNameByCode.value.get(String(code ?? '').trim());
    if (matched) {
      srcForm.value.sourceSystemName = matched;
    }
  }
);

watch(
  () => [srcForm.value.setName, srcForm.value.sourceSystemCode],
  () => {
    srcFormError.value = '';
  }
);

async function loadMeta() {
  const [csRes, deRes, dsRes, appRes] = await Promise.all([
    fetchStdCodeSets(),
    fetchStdDataElements(),
    fetchGetDatasourceList({ pageNum: 1, pageSize: 100 } as any),
    fetchGetApplicationOptions()
  ]);
  if (!csRes.error && csRes.data) {
    codeSets.value = csRes.data;
    if (!compileForm.value.codeSetId && csRes.data.length > 0) {
      compileForm.value.codeSetId = csRes.data[0].codeSetId;
    }
  }
  if (!deRes.error && deRes.data) dataElements.value = deRes.data;
  if (!dsRes.error && dsRes.data?.rows) datasources.value = dsRes.data.rows;
  if (!appRes.error && appRes.data) applications.value = appRes.data;
}

async function loadAll() {
  loading.value = true;
  try {
    const [cwRes, srcRes, synRes] = await Promise.all([
      fetchStdCrosswalkMappings({
        codeSetId: filterCodeSetId.value,
        sourceSystemCode: filterSysCode.value || undefined,
        mappingAction: filterAction.value || undefined
      }),
      fetchStdSourceCodeSets(),
      fetchStdSynonymKb({})
    ]);
    if (!cwRes.error && cwRes.data) crosswalks.value = cwRes.data;
    if (!srcRes.error && srcRes.data) sourceSets.value = srcRes.data;
    if (!synRes.error && synRes.data) synonyms.value = synRes.data;
  } finally {
    loading.value = false;
  }
}

function resetCrosswalkFilters() {
  filterCodeSetId.value = null;
  filterSysCode.value = null;
  filterAction.value = null;
  loadAll();
}

function openWorkbench(csId?: CommonType.IdType | null, srcId?: CommonType.IdType | null) {
  workbenchCodeSetId.value = csId || filterCodeSetId.value || codeSets.value[0]?.codeSetId || null;
  workbenchSourceSetId.value = srcId || null;
  workbenchShow.value = true;
}

function openCreateSourceModal() {
  srcSubmitAttempted.value = false;
  srcFormError.value = '';
  srcModalShow.value = true;
}

async function handleDeleteCrosswalk(id: CommonType.IdType) {
  const { error } = await fetchDeleteStdCrosswalk(id);
  if (!error) {
    window.$message?.success('已删除落码映射');
    loadAll();
  }
}

async function handleSaveSourceSet() {
  srcSubmitAttempted.value = true;
  srcFormError.value = '';
  if (!srcForm.value.sourceSystemCode?.trim() || !srcForm.value.setName.trim()) {
    srcFormError.value = '请填写源系统编码与非标码表名称';
    window.$message?.warning(srcFormError.value);
    srcSetNameInputRef.value?.focus?.();
    return;
  }
  const itemsJson = srcForm.value.itemsText
    .split(/\r?\n/)
    .map(l => l.trim())
    .filter(Boolean)
    .map(l => {
      const p = l.split(/[,，\t]/).map(s => s.trim());
      return { code: p[0], name: p[1] || p[0], count: Number(p[2]) || 1 };
    });
  srcSaving.value = true;
  try {
    const { error } = await fetchSaveStdSourceCodeSet({
      sourceSystemCode: srcForm.value.sourceSystemCode.trim(),
      sourceSystemName: srcForm.value.sourceSystemName,
      setName: srcForm.value.setName.trim(),
      rawTableName: srcForm.value.rawTableName,
      itemsJson,
      remark: srcForm.value.remark
    });
    if (!error) {
      window.$message?.success('已导入客户非标码表池并自动匹配推荐标准代码集');
      srcModalShow.value = false;
      loadAll();
    }
  } finally {
    srcSaving.value = false;
  }
}

async function handlePromote(src: Api.GovernanceStandard.StdSourceCodeSet) {
  const { data, error } = await fetchPromoteStdSourceCodeSet(src.sourceSetId, {
    codeSetName: src.setName,
    stdLevel: 'EXT',
    submitForApproval: true
  });
  if (!error) {
    const code = data?.codeSet?.codeSetCode || 'EXT_*';
    window.$message?.success(`已一键升格为扩展标准代码集 [${code}] 并提交 GA/T 541 审批`);
    loadAll();
    emit('changed');
  }
}

async function handleDeleteSourceSet(id: CommonType.IdType) {
  const { error } = await fetchDeleteStdSourceCodeSet(id);
  if (!error) {
    window.$message?.success('已删除非标码表');
    loadAll();
  }
}

async function handleCompile() {
  const csId = compileForm.value.codeSetId;
  if (!csId) {
    window.$message?.warning('请选择标准代码集');
    return;
  }
  compiling.value = true;
  try {
    const { data, error } = await fetchCompileTranscodeSql({
      ...compileForm.value,
      codeSetId: csId,
      overrideMode: compileForm.value.overrideMode === 'AUTO' ? undefined : compileForm.value.overrideMode
    });
    if (!error && data) {
      compiled.value = data;
    }
  } finally {
    compiling.value = false;
  }
}

async function copyActiveSql() {
  if (!activeCompiledSql.value) return;
  try {
    await navigator.clipboard.writeText(activeCompiledSql.value);
    window.$message?.success('已复制当前 SQL 至剪贴板');
  } catch {
    window.$message?.warning('当前浏览器环境不支持自动复制，请手动全选复制');
  }
}

async function handleMaterialize() {
  if (!compileForm.value.codeSetId) return;
  matLoading.value = true;
  try {
    const { data, error } = await fetchMaterializeCrosswalk({
      codeSetId: compileForm.value.codeSetId,
      sourceSystemCode: compileForm.value.sourceSystemCode || '*',
      targetDsId: matForm.value.targetDsId,
      schemaName: matForm.value.schemaName || undefined
    });
    if (!error && data) {
      matResult.value = data;
      window.$message?.success(`已物化 ${data.rowCount} 条预展平映射至 ${data.targetLabel} (${data.tableName})`);
    }
  } finally {
    matLoading.value = false;
  }
}

async function handleDeleteSynonym(id: CommonType.IdType) {
  const { error } = await fetchDeleteStdSynonymKb(id);
  if (!error) {
    window.$message?.success('已移除同义词条目');
    loadAll();
  }
}

defineExpose({ reload: loadAll, openWorkbench });

onMounted(async () => {
  await loadMeta();
  await loadAll();
  if (compileForm.value.codeSetId) {
    await handleCompile();
  }
});
</script>

<template>
  <div class="flex flex-col gap-12px">
    <!-- 顶部二级功能切换条与主操作入口（单行清爽对齐） -->
    <div class="flex flex-wrap items-center justify-between gap-10px">
      <NRadioGroup v-model:value="subTab" size="small">
        <NRadioButton value="crosswalk">跨系统落码映射 ({{ crosswalks.length }})</NRadioButton>
        <NRadioButton value="sourcePool">客户非标码表池 ({{ sourceSets.length }})</NRadioButton>
        <NRadioButton value="compiler">双引擎 SQL 编译与物化</NRadioButton>
        <NRadioButton value="synonymKb">跨源同义词知识库 ({{ synonyms.length }})</NRadioButton>
      </NRadioGroup>

      <NSpace size="small">
        <NButton
          v-if="subTab === 'sourcePool' && canSaveSource"
          size="small"
          type="primary"
          secondary
          @click="openCreateSourceModal"
        >
          + 导入客户非标码表
        </NButton>
        <NButton
          v-if="subTab === 'compiler' && canMapping"
          size="small"
          type="success"
          secondary
          @click="matShow = true"
        >
          一键物化维表
        </NButton>
        <NButton v-if="canSniff" size="small" type="primary" @click="openWorkbench()">启动零扫库智能落码台</NButton>
      </NSpace>
    </div>

    <!-- 子视图 1：跨系统落码映射表 Crosswalk -->
    <template v-if="subTab === 'crosswalk'">
      <!-- 严格 12 栅格单行筛选栏（彻底杜绝控件撑满换行） -->
      <div
        class="rounded-8px border border-slate-200/80 bg-slate-50/70 px-12px py-10px dark:border-slate-700/70 dark:bg-slate-800/40"
      >
        <div class="grid grid-cols-1 items-center gap-10px md:grid-cols-12">
          <div class="md:col-span-4">
            <NSelect
              v-model:value="filterCodeSetId"
              :options="codeSets.map(c => ({ label: `${c.codeSetCode} · ${c.codeSetName}`, value: c.codeSetId }))"
              clearable
              filterable
              placeholder="按目标标准代码集筛选"
              size="small"
              class="w-full"
              @update:value="loadAll"
            />
          </div>
          <div class="md:col-span-3">
            <NSelect
              v-model:value="filterSysCode"
              :options="sourceSystemOptions"
              clearable
              filterable
              tag
              placeholder="源业务系统（* 为全局）"
              size="small"
              class="w-full"
              @update:value="loadAll"
            />
          </div>
          <div class="md:col-span-2">
            <NSelect
              v-model:value="filterAction"
              :options="[
                { label: '落码映射 (MAP)', value: 'MAP' },
                { label: '232 脏码隔离', value: 'DIRTY_ISOLATE' },
                { label: '原值暂留', value: 'KEEP_RAW' }
              ]"
              clearable
              placeholder="按三态动作筛选"
              size="small"
              class="w-full"
              @update:value="loadAll"
            />
          </div>
          <div class="flex flex-wrap items-center justify-between gap-8px md:col-span-3 md:justify-end">
            <div class="hidden items-center gap-4px text-11px xl:flex">
              <NTag size="tiny" type="success" :bordered="false">落码 {{ crosswalkStats.map }}</NTag>
              <NTag size="tiny" type="error" :bordered="false">隔离 {{ crosswalkStats.dirty }}</NTag>
              <NTag v-if="crosswalkStats.keepRaw > 0" size="tiny" type="warning" :bordered="false">
                暂留 {{ crosswalkStats.keepRaw }}
              </NTag>
            </div>
            <NSpace size="small">
              <NButton size="small" quaternary @click="resetCrosswalkFilters">重置</NButton>
              <NButton size="small" type="primary" secondary @click="loadAll">查询</NButton>
            </NSpace>
          </div>
        </div>
      </div>

      <NSpin :show="loading">
        <div class="overflow-x-auto rounded-8px border border-slate-200 dark:border-slate-700">
          <NTable size="small" :bordered="false" :single-line="false">
            <thead>
              <tr>
                <th>目标标准代码集</th>
                <th class="w-160px">源业务系统</th>
                <th class="w-160px">源原始码值</th>
                <th class="w-135px">三态处置动作</th>
                <th class="w-115px">标准目标码</th>
                <th class="w-170px">匹配层级 / 置信度</th>
                <th class="w-90px text-right">影响行数</th>
                <th v-if="canMapping" class="w-76px text-center">操作</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="row in crosswalks" :key="String(row.mappingId)">
                <td class="text-12px font-medium text-slate-700 dark:text-slate-200">
                  {{ getCodeSetName(row.codeSetId) }}
                </td>
                <td>
                  <NTag v-if="row.sourceSystemCode === '*'" size="tiny" type="info" :bordered="false">
                    全局通用 (*)
                  </NTag>
                  <template v-else>
                    <span class="font-mono text-12px">{{ row.sourceSystemCode }}</span>
                    <div v-if="appNameByCode.get(row.sourceSystemCode)" class="text-11px text-slate-400">
                      {{ appNameByCode.get(row.sourceSystemCode) }}
                    </div>
                  </template>
                </td>
                <td>
                  <span class="font-mono font-semibold text-13px">{{ row.sourceCode }}</span>
                  <span v-if="row.sourceName" class="ml-4px text-11px text-slate-400">({{ row.sourceName }})</span>
                </td>
                <td>
                  <NTag size="tiny" :bordered="false" :type="ACTION_META_MAP[row.mappingAction]?.type || 'default'">
                    {{ ACTION_META_MAP[row.mappingAction]?.label || row.mappingAction }}
                  </NTag>
                </td>
                <td class="font-mono font-semibold text-13px text-primary">{{ row.targetCode || '-' }}</td>
                <td class="font-mono text-11px text-slate-500">{{ row.matchLevel }} · {{ row.confidenceScore }}%</td>
                <td class="text-right font-mono text-12px">{{ row.sampleCount ?? 0 }}</td>
                <td v-if="canMapping" class="text-center">
                  <NPopconfirm @positive-click="handleDeleteCrosswalk(row.mappingId)">
                    <template #trigger>
                      <NButton size="tiny" quaternary type="error">删除</NButton>
                    </template>
                    确认移除该映射规则？
                  </NPopconfirm>
                </td>
              </tr>
            </tbody>
          </NTable>
          <NEmpty
            v-if="!loading && crosswalks.length === 0"
            description="暂无跨系统落码映射，点击右上角「启动零扫库智能落码台」快速生成"
            class="py-32px"
          />
        </div>
      </NSpin>
    </template>

    <!-- 子视图 2：客户非标码表池 -->
    <template v-else-if="subTab === 'sourcePool'">
      <div
        class="flex flex-wrap items-center justify-between gap-8px rounded-8px border border-slate-200/80 bg-slate-50/70 px-12px py-10px text-12px text-slate-600 dark:border-slate-700/70 dark:bg-slate-800/40 dark:text-slate-300"
      >
        <span>
          源系统自带字典表可整表导入一次对标复用；若无现行国标/行标，支持一键升格为扩展标准代码集 (EXT_*) 并走 GA/T 541
          审批。
        </span>
        <NTag size="tiny" type="info" :bordered="false">共 {{ sourceSets.length }} 张非标码表</NTag>
      </div>

      <div class="overflow-x-auto rounded-8px border border-slate-200 dark:border-slate-700">
        <NTable size="small" :bordered="false" :single-line="false">
          <thead>
            <tr>
              <th class="w-160px">源业务系统</th>
              <th>非标码表名称 / 源物理表</th>
              <th class="w-80px text-right">码值数</th>
              <th>智能推荐标准代码集</th>
              <th class="w-100px">状态</th>
              <th v-if="canSniff || canPromoteSource || canRemoveSource" class="w-230px">操作</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="s in sourceSets" :key="String(s.sourceSetId)">
              <td>
                <div class="font-mono text-12px">{{ s.sourceSystemCode }}</div>
                <div class="text-11px text-slate-400">{{ s.sourceSystemName || '-' }}</div>
              </td>
              <td>
                <div class="font-semibold text-13px">{{ s.setName }}</div>
                <div class="font-mono text-11px text-slate-400">{{ s.rawTableName || '-' }}</div>
              </td>
              <td class="text-right font-mono text-12px">{{ s.itemCount }}</td>
              <td class="text-12px">{{ getCodeSetName(s.suggestedCodeSetId) }}</td>
              <td>
                <NTag size="tiny" :bordered="false" :type="SOURCE_STATUS_MAP[s.status]?.type || 'warning'">
                  {{ SOURCE_STATUS_MAP[s.status]?.label || s.status }}
                </NTag>
              </td>
              <td v-if="canSniff || canPromoteSource || canRemoveSource">
                <NSpace size="small">
                  <NButton
                    v-if="canSniff"
                    size="tiny"
                    type="primary"
                    secondary
                    @click="openWorkbench(s.suggestedCodeSetId, s.sourceSetId)"
                  >
                    整表智能对标
                  </NButton>
                  <NButton
                    v-if="canPromoteSource && s.status !== 'PROMOTED'"
                    size="tiny"
                    type="warning"
                    secondary
                    @click="handlePromote(s)"
                  >
                    升格 EXT_*
                  </NButton>
                  <NPopconfirm v-if="canRemoveSource" @positive-click="handleDeleteSourceSet(s.sourceSetId)">
                    <template #trigger>
                      <NButton size="tiny" quaternary type="error">删除</NButton>
                    </template>
                    确认删除该非标码表？
                  </NPopconfirm>
                </NSpace>
              </td>
            </tr>
          </tbody>
        </NTable>
        <NEmpty
          v-if="sourceSets.length === 0"
          description="暂无客户非标码表，点击右上角「+ 导入客户非标码表」"
          class="py-32px"
        />
      </div>
    </template>

    <!-- 子视图 3：双引擎转码 SQL 编译 & 维表一键物化 -->
    <template v-else-if="subTab === 'compiler'">
      <div
        class="rounded-8px border border-slate-200/80 bg-slate-50/70 p-14px dark:border-slate-700/70 dark:bg-slate-800/40"
      >
        <!-- 第一段：标准与引擎配置 -->
        <div class="grid grid-cols-1 gap-12px md:grid-cols-12">
          <NFormItem label="标准代码集" required class="md:col-span-4" :show-feedback="false">
            <NSelect
              v-model:value="compileForm.codeSetId"
              :options="codeSets.map(c => ({ label: `${c.codeSetCode} · ${c.codeSetName}`, value: c.codeSetId }))"
              filterable
              size="small"
              class="w-full"
            />
          </NFormItem>
          <NFormItem label="串联数据元规则链（含 UDF）" class="md:col-span-4" :show-feedback="false">
            <NSelect
              v-model:value="compileForm.deId"
              :options="dataElements.map(d => ({ label: `${d.internalId} · ${d.cnName}`, value: d.deId }))"
              clearable
              filterable
              placeholder="可选：自动串联 PRE_TRANSCODE / UDF"
              size="small"
              class="w-full"
            />
          </NFormItem>
          <NFormItem label="目标数仓方言" class="md:col-span-2" :show-feedback="false">
            <NSelect v-model:value="compileForm.dialect" :options="DIALECT_OPTIONS" size="small" class="w-full" />
          </NFormItem>
          <NFormItem label="转码引擎模式" class="md:col-span-2" :show-feedback="false">
            <NSelect
              v-model:value="compileForm.overrideMode"
              :options="[
                { label: 'AUTO 自适应', value: 'AUTO' },
                { label: '强制 CASE WHEN', value: 'INLINE_CASE' },
                { label: '强制 LEFT JOIN', value: 'LOOKUP_JOIN' }
              ]"
              size="small"
              class="w-full"
            />
          </NFormItem>
        </div>

        <!-- 第二段：物理表上下文与编译动作 -->
        <div
          class="mt-12px grid grid-cols-1 items-end gap-12px border-t border-slate-200/70 pt-12px md:grid-cols-12 dark:border-slate-700/70"
        >
          <NFormItem label="源业务系统（* 为全局）" class="md:col-span-3" :show-feedback="false">
            <NSelect
              v-model:value="compileForm.sourceSystemCode"
              :options="sourceSystemOptions"
              filterable
              tag
              size="small"
              class="w-full"
            />
          </NFormItem>
          <NFormItem label="源物理表名" class="md:col-span-3" :show-feedback="false">
            <NInput v-model:value="compileForm.tableName" size="small" class="w-full font-mono" />
          </NFormItem>
          <NFormItem label="源物理列名" class="md:col-span-2" :show-feedback="false">
            <NInput v-model:value="compileForm.columnName" size="small" class="w-full font-mono" />
          </NFormItem>
          <NFormItem label="主记录溯源列 (240)" class="md:col-span-2" :show-feedback="false">
            <NInput v-model:value="compileForm.pkColumn" size="small" class="w-full font-mono" />
          </NFormItem>
          <div class="flex justify-end md:col-span-2">
            <NButton size="small" type="primary" :loading="compiling" class="w-full" @click="handleCompile">
              编译 5 套 SQL
            </NButton>
          </div>
        </div>
      </div>

      <template v-if="compiled">
        <div class="overflow-hidden rounded-8px border border-slate-200 dark:border-slate-700">
          <!-- 路由决策摘要与复制条 -->
          <div
            class="flex flex-wrap items-center justify-between gap-8px border-b border-slate-200 bg-slate-50/90 px-12px py-8px text-12px dark:border-slate-700 dark:bg-slate-800/60"
          >
            <div class="flex flex-wrap items-center gap-8px">
              <NTag size="small" :bordered="false" :type="compiled.resolvedMode === 'LOOKUP_JOIN' ? 'info' : 'success'">
                路由决策：{{ compiled.resolvedMode }}
              </NTag>
              <span class="text-slate-600 dark:text-slate-300">{{ compiled.routingReason }}</span>
              <NTag v-if="compiled.ruleChainAttached" size="tiny" type="primary" :bordered="false">
                已串联清洗与 UDF 规则链
              </NTag>
            </div>
            <NButton size="tiny" secondary @click="copyActiveSql">复制当前 SQL</NButton>
          </div>

          <div class="p-12px">
            <NTabs v-model:value="sqlTab" type="segment" size="small">
              <NTabPane name="transcode" tab="1. 双轨转码 SQL (UDF + 240)">
                <pre
                  class="max-h-400px overflow-auto rounded-6px bg-slate-900 p-12px font-mono text-12px text-emerald-300"
                  >{{ compiled.transcodeSelectSql }}</pre
                >
              </NTabPane>
              <NTabPane name="crosswalkDdl" tab="2. 集中维表 DDL">
                <pre
                  class="max-h-400px overflow-auto rounded-6px bg-slate-900 p-12px font-mono text-12px text-sky-300"
                  >{{ compiled.crosswalkTableDdl }}</pre
                >
              </NTabPane>
              <NTabPane name="quarantine" tab="3. 232 隔离 DDL + 分流">
                <pre
                  class="max-h-400px overflow-auto rounded-6px bg-slate-900 p-12px font-mono text-12px text-amber-300"
                  >{{ `${compiled.quarantineTableDdl}\n${compiled.quarantineInsertSql}` }}</pre
                >
              </NTabPane>
              <NTabPane name="recon" tab="4. 213 对账守恒核验">
                <pre
                  class="max-h-400px overflow-auto rounded-6px bg-slate-900 p-12px font-mono text-12px text-purple-300"
                  >{{ compiled.reconciliationSql }}</pre
                >
              </NTabPane>
              <NTabPane name="replay" tab="5. 232 补码回流复检">
                <pre
                  class="max-h-400px overflow-auto rounded-6px bg-slate-900 p-12px font-mono text-12px text-cyan-300"
                  >{{ compiled.replayFixSql }}</pre
                >
              </NTabPane>
            </NTabs>
          </div>
        </div>
      </template>
    </template>

    <!-- 子视图 4：跨源同义词自学习知识库 -->
    <template v-else>
      <div
        class="rounded-8px border border-slate-200/80 bg-slate-50/70 px-12px py-10px dark:border-slate-700/70 dark:bg-slate-800/40"
      >
        <div class="grid grid-cols-1 items-center gap-10px md:grid-cols-12">
          <div class="md:col-span-4">
            <NSelect
              v-model:value="synFilterCodeSetId"
              :options="codeSets.map(c => ({ label: `${c.codeSetCode} · ${c.codeSetName}`, value: c.codeSetId }))"
              clearable
              filterable
              placeholder="按关联标准代码集筛选"
              size="small"
              class="w-full"
            />
          </div>
          <div class="md:col-span-4">
            <NInput
              v-model:value="synKeyword"
              clearable
              placeholder="搜索同义词、异码或目标标准码..."
              size="small"
              class="w-full"
            />
          </div>
          <div class="flex items-center justify-between gap-8px text-12px text-slate-500 md:col-span-4 md:justify-end">
            <span>共 {{ filteredSynonyms.length }} 条知识沉淀（接入新系统时自动 L2 秒配）</span>
            <NButton size="small" quaternary @click="loadAll">刷新</NButton>
          </div>
        </div>
      </div>

      <div class="overflow-x-auto rounded-8px border border-slate-200 dark:border-slate-700">
        <NTable size="small" :bordered="false" :single-line="false">
          <thead>
            <tr>
              <th>关联代码集</th>
              <th class="w-180px">源同义词 / 异码</th>
              <th class="w-120px">目标标准码</th>
              <th class="w-110px text-right">复用命中数</th>
              <th class="w-130px">沉淀来源</th>
              <th v-if="canMapping" class="w-76px text-center">操作</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="kb in filteredSynonyms" :key="String(kb.kbId)">
              <td class="text-12px font-medium text-slate-700 dark:text-slate-200">
                {{ getCodeSetName(kb.codeSetId) }}
              </td>
              <td class="font-mono font-semibold text-13px">{{ kb.sourceTokenNorm }}</td>
              <td class="font-mono font-semibold text-13px text-primary">{{ kb.targetCode }}</td>
              <td class="text-right font-mono text-12px">{{ kb.hitCount }}</td>
              <td>
                <NTag size="tiny" :bordered="false" :type="SYN_ORIGIN_MAP[kb.sourceOrigin]?.type || 'success'">
                  {{ SYN_ORIGIN_MAP[kb.sourceOrigin]?.label || kb.sourceOrigin }}
                </NTag>
              </td>
              <td v-if="canMapping" class="text-center">
                <NPopconfirm @positive-click="handleDeleteSynonym(kb.kbId)">
                  <template #trigger>
                    <NButton size="tiny" quaternary type="error">删除</NButton>
                  </template>
                  确认删除该同义词沉淀记录？
                </NPopconfirm>
              </td>
            </tr>
          </tbody>
        </NTable>
        <NEmpty v-if="filteredSynonyms.length === 0" description="暂无匹配的同义词沉淀记录" class="py-32px" />
      </div>
    </template>

    <!-- 导入非标码表弹窗 -->
    <NModal v-model:show="srcModalShow" preset="card" title="导入客户非标码表" class="w-620px">
      <div class="flex flex-col gap-10px">
        <div
          v-if="srcFormError"
          role="alert"
          aria-live="assertive"
          class="rounded-6px border border-rose-300 bg-rose-50 px-12px py-8px text-12px font-medium text-rose-700 dark:border-rose-700 dark:bg-rose-950/40 dark:text-rose-300"
        >
          {{ srcFormError }}
        </div>
        <div class="grid grid-cols-2 gap-10px">
          <NFormItem label="源业务系统编码" required :show-feedback="false">
            <NSelect
              v-model:value="srcForm.sourceSystemCode"
              :options="sourceSystemOptions.filter(o => o.value !== '*')"
              filterable
              tag
              placeholder="选择已登记系统或输入自定义编码"
              size="small"
              class="w-full"
            />
          </NFormItem>
          <NFormItem label="源系统名称" :show-feedback="false">
            <NInput v-model:value="srcForm.sourceSystemName" placeholder="如 户政业务库" size="small" />
          </NFormItem>
          <NFormItem
            label="非标码表名称"
            required
            :validation-status="srcSubmitAttempted && !srcForm.setName.trim() ? 'error' : undefined"
            :feedback="srcSubmitAttempted && !srcForm.setName.trim() ? '请填写非标码表名称' : undefined"
            :show-feedback="srcSubmitAttempted && !srcForm.setName.trim()"
          >
            <NInput
              ref="srcSetNameInputRef"
              v-model:value="srcForm.setName"
              :status="srcSubmitAttempted && !srcForm.setName.trim() ? 'error' : undefined"
              placeholder="如 外单位性别代码表"
              size="small"
            />
          </NFormItem>
          <NFormItem label="源物理字典表名" :show-feedback="false">
            <NInput v-model:value="srcForm.rawTableName" placeholder="如 dict_gender" size="small" />
          </NFormItem>
          <NFormItem label="非标码值清单（每行格式：码值,含义,频次）" class="col-span-2" :show-feedback="false">
            <NInput v-model:value="srcForm.itemsText" type="textarea" :rows="5" class="font-mono" size="small" />
          </NFormItem>
        </div>
      </div>
      <template #footer>
        <NSpace justify="end">
          <NButton size="small" @click="srcModalShow = false">取消</NButton>
          <NButton size="small" type="primary" :loading="srcSaving" @click="handleSaveSourceSet">
            导入并自动匹配推荐
          </NButton>
        </NSpace>
      </template>
    </NModal>

    <!-- 一键物化维表弹窗 -->
    <NModal
      v-model:show="matShow"
      preset="card"
      title="一键物化预展平集中转码维表 dim_std_code_crosswalk"
      class="w-580px"
    >
      <div class="flex flex-col gap-10px">
        <NAlert type="info" :bordered="false" class="text-12px">
          系统将自动按优先级预合并「本系统专属 Crosswalk &gt; 全局 * Crosswalk &gt; 历史废止继任码 &gt;
          标准有效码」，使业务 SQL 仅需 1 次 LEFT JOIN。
        </NAlert>
        <NFormItem label="目标数仓数据源（留空默认物化到本地天枢 PG16）" :show-feedback="false">
          <NSelect
            v-model:value="matForm.targetDsId"
            :options="datasources.map(d => ({ label: `${d.dsName} (${d.dsType})`, value: d.dsId }))"
            clearable
            filterable
            placeholder="默认：本地天枢治理库 (PostgreSQL 16)"
            size="small"
            class="w-full"
          />
        </NFormItem>
        <NFormItem label="目标 Schema / 库名（可选）" :show-feedback="false">
          <NInput v-model:value="matForm.schemaName" placeholder="留空使用数据源默认库/public" size="small" />
        </NFormItem>
        <NAlert v-if="matResult" type="success" :bordered="false" class="text-12px">
          物化成功！目标：{{ matResult.targetLabel }} · 表：
          <b>{{ matResult.tableName }}</b>
          · 写入
          <b>{{ matResult.rowCount }}</b>
          条预展平映射（耗时 {{ matResult.durationMs }} ms）。
        </NAlert>
      </div>
      <template #footer>
        <NSpace justify="end">
          <NButton size="small" @click="matShow = false">关闭</NButton>
          <NButton size="small" type="primary" :loading="matLoading" @click="handleMaterialize">立即物化同步</NButton>
        </NSpace>
      </template>
    </NModal>

    <CodeMappingWorkbenchDrawer
      v-model:show="workbenchShow"
      :default-code-set-id="workbenchCodeSetId"
      :default-source-set-id="workbenchSourceSetId"
      @saved="
        loadAll();
        emit('changed');
      "
    />
  </div>
</template>
