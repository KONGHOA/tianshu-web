<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue';
import { useMessage } from 'naive-ui';
import hljs from 'highlight.js/lib/core';
import sqlLang from 'highlight.js/lib/languages/sql';
import IconCarbonAdd from '~icons/carbon/add';
import IconCarbonAiLaunch from '~icons/carbon/ai-launch';
import IconCarbonArrowUp from '~icons/carbon/arrow-up';
import IconCarbonClose from '~icons/carbon/close';
import IconCarbonCopy from '~icons/carbon/copy';
import IconCarbonSettings from '~icons/carbon/settings';
import {
  fetchDeleteWorkbenchAiModel,
  fetchSaveWorkbenchAiModel,
  fetchTestWorkbenchAiModel,
  fetchWorkbenchAiChat,
  fetchWorkbenchAiModels
} from '@/service/api/workbench';
import { useAuth } from '@/hooks/business/auth';
import DbBrandIcon from '../components/db-brand-icon.vue';

defineOptions({
  name: 'WorkbenchAiDrawer'
});

hljs.registerLanguage('sql', sqlLang);

interface ChatTurn {
  id: string;
  taskMode: Api.Workbench.AiTaskMode;
  userText: string;
  targetDialect?: string;
  response?: Api.Workbench.AiChatResp;
  errorText?: string;
  loading?: boolean;
}

const props = withDefaults(
  defineProps<{
    show: boolean;
    embedded?: boolean;
    dsId: CommonType.IdType | null;
    dsName?: string;
    dbName?: string;
    schemaName?: string;
    dialect?: string;
    currentSql?: string;
    lastError?: string;
  }>(),
  {
    embedded: false,
    dsName: '',
    dbName: '',
    schemaName: '',
    dialect: 'postgresql',
    currentSql: '',
    lastError: ''
  }
);

const emit = defineEmits<{
  (e: 'update:show', value: boolean): void;
  (e: 'applySql', sql: string): void;
  (e: 'openSqlTab', sql: string, title?: string): void;
  (e: 'openTable', tableName: string): void;
}>();

const message = useMessage();
const { hasAuth } = useAuth();

const canChat = computed(() => hasAuth('workbench:ai:chat'));
const canManageModels = computed(() => hasAuth('workbench:ai:model:manage'));

const BUILTIN_MODEL_ID = '2590000000000000001';

const drawerShow = computed({
  get: () => props.show,
  set: val => emit('update:show', val)
});

// 模型列表与选中模型
const models = ref<Api.Workbench.AiModelCfg[]>([]);
const modelsLoading = ref(false);
const selectedModelId = ref<CommonType.IdType | null>(null);

// 5 种交互模式与对话流
const taskMode = ref<Api.Workbench.AiTaskMode>('NL2SQL');
const targetDialect = ref<string>('postgresql');
const promptText = ref('');
const errorText = ref('');
const chatting = ref(false);
const turns = ref<ChatTurn[]>([]);
const messageListRef = ref<HTMLElement | null>(null);

// 模型管理弹窗
const modelModalVisible = ref(false);
const savingModel = ref(false);
const testingModelId = ref<string>('');
const modelForm = ref<{
  modelId: CommonType.IdType | null;
  modelName: string;
  providerType: Api.Workbench.AiProviderType;
  endpointUrl: string;
  modelCode: string;
  apiKey: string;
  temperature: number;
  maxTokens: number;
  timeoutMs: number;
  isDefault: '0' | '1';
  status: '0' | '1';
  remark: string;
}>({
  modelId: null,
  modelName: '',
  providerType: 'VLLM',
  endpointUrl: '',
  modelCode: '',
  apiKey: '',
  temperature: 0.1,
  maxTokens: 2048,
  timeoutMs: 30000,
  isDefault: '0',
  status: '0',
  remark: ''
});

const taskModeOptions: { value: Api.Workbench.AiTaskMode; label: string; shortLabel: string; tip: string }[] = [
  { value: 'NL2SQL', label: '自然语言生成', shortLabel: '生成', tip: '基于授权治理元数据中文注释生成只读 SQL' },
  { value: 'EXPLAIN', label: '解释 SQL', shortLabel: '解释', tip: '逐段解读当前编辑器 SQL 的数据来源、筛选与密级' },
  { value: 'OPTIMIZE', label: '性能优化', shortLabel: '优化', tip: '诊断全表扫描、前导通配符、缺限行并输出改写版 SQL' },
  { value: 'FIX', label: '报错修复', shortLabel: '修错', tip: '结合报错原文与授权表结构排查语法与列名错误' },
  { value: 'CONVERT', label: '方言互转', shortLabel: '互转', tip: '跨 PostgreSQL / MySQL / Doris / Oracle / 达梦互转' }
];

const dialectOptions = [
  { label: 'PostgreSQL', value: 'postgresql' },
  { label: 'MySQL', value: 'mysql' },
  { label: 'Apache Doris', value: 'doris' },
  { label: 'Oracle', value: 'oracle' },
  { label: '达梦 (DM8)', value: 'dm' }
];

const providerOptions = [
  { label: 'vLLM (OpenAI 兼容内网服务)', value: 'VLLM' },
  { label: 'Ollama (本地内网服务)', value: 'OLLAMA' },
  { label: '通用内网 OpenAI 兼容网关', value: 'OPENAI_COMPAT' },
  { label: '内网离线治理语义引擎（零 GPU）', value: 'LOCAL_RULE' }
];

const quickPrompts = ['按请求单位统计核查请求数量前10', '查询最近50条记录明细', '按状态分组统计记录分布前20'];

const enabledModelOptions = computed(() =>
  models.value
    .filter(m => m.status === '0')
    .map(m => ({
      label: `${m.modelName}${m.isDefault === '1' ? ' (默认)' : ''}`,
      value: m.modelId
    }))
);

const activeModeMeta = computed(() => taskModeOptions.find(o => o.value === taskMode.value) || taskModeOptions[0]);
const needsCurrentSql = computed(() => taskMode.value !== 'NL2SQL');

async function scrollToBottom() {
  await nextTick();
  if (messageListRef.value) {
    messageListRef.value.scrollTop = messageListRef.value.scrollHeight;
  }
}

async function loadModels() {
  modelsLoading.value = true;
  try {
    const { data, error } = await fetchWorkbenchAiModels(false);
    if (!error && data) {
      models.value = data;
      const enabled = data.filter(m => m.status === '0');
      if (!selectedModelId.value || !enabled.some(m => String(m.modelId) === String(selectedModelId.value))) {
        const def = enabled.find(m => m.isDefault === '1') || enabled[0] || null;
        selectedModelId.value = def ? def.modelId : null;
      }
    }
  } finally {
    modelsLoading.value = false;
  }
}

async function handleRunAi(override?: {
  mode?: Api.Workbench.AiTaskMode;
  prompt?: string;
  sql?: string;
  errMsg?: string;
}) {
  if (!canChat.value) {
    message.warning('当前账号未授予内网 AI 副驾对话权限');
    return;
  }
  const mode = override?.mode || taskMode.value;
  const userPrompt = (override?.prompt ?? promptText.value).trim();
  const activeSql = (override?.sql ?? props.currentSql ?? '').trim();
  const activeErr = (
    override?.errMsg ?? (mode === 'FIX' ? errorText.value.trim() || props.lastError || '' : '')
  ).trim();

  if (mode === 'NL2SQL' && !userPrompt) {
    message.warning('请输入自然语言查询需求');
    return;
  }
  if (mode !== 'NL2SQL' && !activeSql) {
    message.warning('请先在左侧 SQL 编辑器输入需要分析或处理的 SQL 语句');
    return;
  }

  const modeLabel = taskModeOptions.find(o => o.value === mode)?.label || mode;
  const displayUserText =
    userPrompt ||
    (mode === 'CONVERT'
      ? `将当前 SQL 转换为 ${targetDialect.value.toUpperCase()} 方言`
      : mode === 'FIX' && activeErr
        ? `修复当前 SQL 报错：${activeErr.slice(0, 120)}`
        : `对当前编辑器 SQL 执行「${modeLabel}」`);

  const turn: ChatTurn = {
    id: `turn_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    taskMode: mode,
    userText: displayUserText,
    targetDialect: mode === 'CONVERT' ? targetDialect.value : undefined,
    loading: true
  };
  turns.value = [...turns.value, turn];
  if (!override) promptText.value = '';
  scrollToBottom();

  chatting.value = true;
  try {
    const { data, error } = await fetchWorkbenchAiChat({
      modelId: selectedModelId.value,
      dsId: props.dsId,
      dbName: props.dbName || undefined,
      schemaName: props.schemaName || undefined,
      taskMode: mode,
      targetDialect: mode === 'CONVERT' ? targetDialect.value : props.dialect || 'postgresql',
      prompt: userPrompt || undefined,
      currentSql: activeSql || undefined,
      errorMessage: activeErr || undefined
    });
    if (!error && data) {
      turn.response = data;
      turn.loading = false;
      if (data.piiMaskedInPrompt && data.promptMasked) {
        turn.userText = data.promptMasked;
        message.info('已自动脱敏提问中误贴的敏感字面量，并完成零样本推理');
      }
      if (!data.sqlReadonlyPassed && data.generatedSql) {
        message.warning('候选 SQL 未通过只读静态安检，请勿直接执行');
      }
    } else {
      turn.loading = false;
      turn.errorText = '请求未能完成，请检查数据源选择或内网模型配置。';
    }
  } finally {
    turn.loading = false;
    chatting.value = false;
    scrollToBottom();
  }
}

function handleApplySql(sql: string) {
  if (!sql.trim()) return;
  emit('applySql', sql);
}

function handleOpenNewSqlTab(sql: string, label?: string) {
  if (!sql.trim()) return;
  emit('openSqlTab', sql, label);
}

function copySql(sql: string) {
  if (!sql.trim()) return;
  window.navigator?.clipboard?.writeText(sql);
  message.success('已复制候选 SQL');
}

function clearConversation() {
  turns.value = [];
}

function triggerQuickAction(mode: Api.Workbench.AiTaskMode, sql: string, errMsg = '') {
  taskMode.value = mode;
  if (errMsg) errorText.value = errMsg;
  if (!models.value.length) {
    loadModels().then(() => handleRunAi({ mode, sql, errMsg }));
  } else {
    handleRunAi({ mode, sql, errMsg });
  }
}

defineExpose({
  triggerQuickAction
});

// ==================== 内网模型纳管弹窗 ====================

function resetModelForm() {
  modelForm.value = {
    modelId: null,
    modelName: '',
    providerType: 'VLLM',
    endpointUrl: '',
    modelCode: '',
    apiKey: '',
    temperature: 0.1,
    maxTokens: 2048,
    timeoutMs: 30000,
    isDefault: '0',
    status: '0',
    remark: ''
  };
}

function openModelModal() {
  resetModelForm();
  modelModalVisible.value = true;
  loadModels();
}

function editModelRow(row: Api.Workbench.AiModelCfg) {
  modelForm.value = {
    modelId: row.modelId,
    modelName: row.modelName,
    providerType: (row.providerType as Api.Workbench.AiProviderType) || 'VLLM',
    endpointUrl: row.endpointUrl || '',
    modelCode: row.modelCode || '',
    apiKey: row.hasApiKey ? row.apiKeyMasked || '********' : '',
    temperature: Number(row.temperature ?? 0.1),
    maxTokens: Number(row.maxTokens ?? 2048),
    timeoutMs: Number(row.timeoutMs ?? 30000),
    isDefault: row.isDefault === '1' ? '1' : '0',
    status: row.status === '1' ? '1' : '0',
    remark: row.remark || ''
  };
}

async function submitSaveModel() {
  if (!modelForm.value.modelName.trim()) {
    message.warning('请输入模型显示名称');
    return;
  }
  if (modelForm.value.providerType !== 'LOCAL_RULE' && !modelForm.value.endpointUrl.trim()) {
    message.warning('请输入公安内网模型服务地址（如 http://10.12.8.20:8000/v1）');
    return;
  }
  savingModel.value = true;
  try {
    const { data, error } = await fetchSaveWorkbenchAiModel({
      modelId: modelForm.value.modelId,
      modelName: modelForm.value.modelName.trim(),
      providerType: modelForm.value.providerType,
      endpointUrl: modelForm.value.endpointUrl.trim(),
      modelCode: modelForm.value.modelCode.trim(),
      apiKey: modelForm.value.apiKey.trim(),
      temperature: modelForm.value.temperature,
      maxTokens: modelForm.value.maxTokens,
      timeoutMs: modelForm.value.timeoutMs,
      isDefault: modelForm.value.isDefault,
      status: modelForm.value.status,
      remark: modelForm.value.remark.trim()
    });
    if (!error && data) {
      message.success(`已保存内网模型「${data.modelName}」`);
      resetModelForm();
      await loadModels();
    }
  } finally {
    savingModel.value = false;
  }
}

async function handleDeleteModel(row: Api.Workbench.AiModelCfg) {
  const { error } = await fetchDeleteWorkbenchAiModel(row.modelId);
  if (!error) {
    message.success(`已删除模型「${row.modelName}」`);
    await loadModels();
  }
}

async function handleTestModel(row: Api.Workbench.AiModelCfg) {
  testingModelId.value = String(row.modelId);
  try {
    const { data, error } = await fetchTestWorkbenchAiModel(row.modelId);
    if (!error && data) {
      if (data.reachable) {
        message.success(`${row.modelName}：${data.message}（${data.latencyMs}ms）`);
      } else {
        message.warning(`${row.modelName}：${data.message}`);
      }
    }
  } finally {
    testingModelId.value = '';
  }
}

watch(
  () => props.show,
  visible => {
    if (visible) {
      loadModels();
      if (props.lastError && !errorText.value) {
        errorText.value = props.lastError;
      }
    }
  },
  { immediate: true }
);
</script>

<template>
  <!-- A. 内嵌停靠式右侧面板（Apple HIG 克制顶栏 + 气泡流 + 统一 Carbon 线性图标） -->
  <div v-if="embedded && show" class="h-full min-w-0 flex flex-col overflow-hidden bg-white dark:bg-[#1c1c1e]">
    <!-- 40px 水平齐平面板顶栏（320px 宽亦完整显示标题，绝不截断为“内网…”） -->
    <div
      class="h-40px flex shrink-0 items-center justify-between gap-6px border-b border-slate-200/75 bg-slate-50/70 px-12px dark:border-white/8 dark:bg-[#18191d]"
    >
      <div class="min-w-0 flex items-center gap-6px">
        <IconCarbonAiLaunch class="h-15px w-15px shrink-0 text-blue-600 dark:text-sky-400" />
        <span class="truncate text-13px text-slate-800 font-600 dark:text-slate-100">内网 AI 副驾</span>
        <NTooltip trigger="hover">
          <template #trigger>
            <NTag size="tiny" :bordered="false" type="success" class="shrink-0">0样本</NTag>
          </template>
          纯内网闭环：仅按当前账号密级注入授权治理元数据（0 字节真实业务行离库）；敏感字面量自动脱敏；候选 SQL
          强制只读静态安检且绝不自动执行。
        </NTooltip>
      </div>
      <div class="flex shrink-0 items-center gap-2px">
        <NTooltip v-if="canManageModels" trigger="hover">
          <template #trigger>
            <button type="button" class="ai-header-btn" aria-label="内网模型管理" @click="openModelModal">
              <IconCarbonSettings class="h-15px w-15px" />
            </button>
          </template>
          内网模型纳管与连通测试
        </NTooltip>
        <NTooltip v-if="turns.length > 0" trigger="hover">
          <template #trigger>
            <button type="button" class="ai-header-btn" aria-label="开启新对话" @click="clearConversation">
              <IconCarbonAdd class="h-15px w-15px" />
            </button>
          </template>
          清空当前会话并开启新对话
        </NTooltip>
        <NTooltip trigger="hover">
          <template #trigger>
            <button type="button" class="ai-header-btn" aria-label="收起 AI 副驾" @click="drawerShow = false">
              <IconCarbonClose class="h-15px w-15px" />
            </button>
          </template>
          收起面板
        </NTooltip>
      </div>
    </div>

    <!-- 中段：气泡对话流 -->
    <div ref="messageListRef" class="wb-ide-scroll min-h-0 flex-1 overflow-y-auto px-14px py-12px">
      <div v-if="turns.length === 0" class="flex flex-col gap-12px py-6px">
        <div
          class="rd-10px border border-emerald-200/70 bg-emerald-50/60 px-12px py-10px text-12px text-emerald-900 leading-relaxed dark:border-emerald-500/20 dark:bg-emerald-500/10 dark:text-emerald-200"
        >
          <div class="font-600">纯内网零样本安全保障</div>
          <div class="mt-3px text-11.5px opacity-90">
            仅注入当前账号密级内的授权表/列业务语义，
            <strong>0 字节真实业务行离库</strong>
            ；误贴敏感字面量自动脱敏；候选 SQL 仅人工确认回填。
          </div>
        </div>

        <div class="text-11.5px text-slate-500 font-500 dark:text-slate-400">快捷提问</div>
        <div class="flex flex-col gap-6px">
          <button
            v-for="q in quickPrompts"
            :key="q"
            type="button"
            class="cursor-pointer rd-8px border border-slate-200/80 bg-slate-50/70 px-10px py-8px text-left text-12px text-slate-700 transition-colors hover:border-blue-500/45 hover:bg-blue-50/50 dark:border-white/8 dark:bg-white/4 dark:text-slate-200 dark:hover:border-sky-400/40 dark:hover:bg-sky-500/10"
            @click="
              taskMode = 'NL2SQL';
              promptText = q;
            "
          >
            {{ q }}
          </button>
        </div>
      </div>

      <div v-else class="flex flex-col gap-16px">
        <div v-for="turn in turns" :key="turn.id" class="flex flex-col gap-10px">
          <!-- 用户消息实心主色气泡 -->
          <div class="flex justify-end">
            <div
              class="max-w-[88%] break-words rd-bl-14px rd-br-4px rd-tl-14px rd-tr-14px bg-[#0e42d2] px-12px py-8px text-12.5px text-white leading-relaxed shadow-xs dark:bg-[#2563eb]"
            >
              <div class="mb-2px text-10.5px opacity-80">
                {{ taskModeOptions.find(o => o.value === turn.taskMode)?.label || turn.taskMode }}
              </div>
              <div class="whitespace-pre-wrap">{{ turn.userText }}</div>
            </div>
          </div>

          <!-- 助手无外框响应流 -->
          <div class="flex items-start gap-8px">
            <div
              class="mt-2px h-24px w-24px flex shrink-0 items-center justify-center rd-full border border-blue-200/80 bg-blue-50 text-blue-600 dark:border-sky-500/25 dark:bg-sky-500/15 dark:text-sky-300"
              :class="turn.loading ? 'animate-pulse' : ''"
            >
              <IconCarbonAiLaunch class="h-13px w-13px" />
            </div>

            <div class="min-w-0 flex-1 flex flex-col gap-8px">
              <div v-if="turn.loading" class="py-4px text-12px text-slate-500 dark:text-slate-400">
                正在基于授权治理元数据零样本推理...
              </div>
              <div v-else-if="turn.errorText" class="text-12px text-rose-600 dark:text-rose-400">
                {{ turn.errorText }}
              </div>
              <template v-else-if="turn.response">
                <div class="flex flex-wrap items-center gap-4px text-11px">
                  <NTag
                    size="tiny"
                    :bordered="false"
                    :type="turn.response.execMode === 'REMOTE_LLM' ? 'primary' : 'info'"
                  >
                    {{ turn.response.execMode === 'REMOTE_LLM' ? '内网大模型' : '离线语义引擎' }}
                  </NTag>
                  <NTag size="tiny" :bordered="false" type="success">
                    {{ turn.response.authorizedTableCount }}表 · 0样本
                  </NTag>
                  <NTag v-if="turn.response.piiMaskedInPrompt" size="tiny" :bordered="false" type="warning">
                    已脱敏
                  </NTag>
                  <span class="ml-auto text-10.5px text-slate-400 tabular-nums">{{ turn.response.durationMs }}ms</span>
                </div>

                <!-- 可点击授权表名芯片 -->
                <div v-if="turn.response.authorizedTableNames?.length" class="flex flex-wrap items-center gap-4px">
                  <button
                    v-for="t in turn.response.authorizedTableNames.slice(0, 6)"
                    :key="t"
                    type="button"
                    class="inline-flex cursor-pointer items-center gap-4px rd-5px border border-slate-200/80 bg-slate-50 px-6px py-2px text-11px text-slate-700 transition-colors hover:border-blue-400/60 hover:text-blue-700 dark:border-white/10 dark:bg-white/5 dark:text-slate-200 dark:hover:border-sky-400/40 dark:hover:text-sky-300"
                    title="点击直开表数据标签页"
                    @click="emit('openTable', t)"
                  >
                    <DbBrandIcon kind="table" :size="12" />
                    <span>{{ t }}</span>
                  </button>
                </div>

                <div class="whitespace-pre-wrap text-12.5px text-slate-700 leading-relaxed dark:text-slate-200">
                  {{ turn.response.explanation }}
                </div>

                <!-- SQL 候选代码块 -->
                <div
                  v-if="turn.response.generatedSql"
                  class="overflow-hidden rd-8px border border-slate-200/85 bg-slate-50/70 dark:border-white/10 dark:bg-[#18191d]"
                >
                  <div
                    class="flex flex-wrap items-center justify-between gap-4px border-b border-slate-200/75 bg-slate-100/70 px-8px py-5px dark:border-white/8 dark:bg-white/4"
                  >
                    <NTag size="tiny" :bordered="false" :type="turn.response.sqlReadonlyPassed ? 'success' : 'error'">
                      {{ turn.response.sqlReadonlyPassed ? '只读安检通过' : '非只读拦截' }}
                    </NTag>
                    <div class="flex items-center gap-4px">
                      <NButton size="tiny" quaternary @click="copySql(turn.response.generatedSql)">
                        <template #icon>
                          <IconCarbonCopy class="h-12px w-12px" />
                        </template>
                        复制
                      </NButton>
                      <NButton
                        size="tiny"
                        quaternary
                        :disabled="!turn.response.sqlReadonlyPassed"
                        @click="handleOpenNewSqlTab(turn.response.generatedSql, `AI_${turn.taskMode}`)"
                      >
                        新标签
                      </NButton>
                      <NButton
                        size="tiny"
                        type="primary"
                        :disabled="!turn.response.sqlReadonlyPassed"
                        @click="handleApplySql(turn.response.generatedSql)"
                      >
                        回填编辑器
                      </NButton>
                    </div>
                  </div>
                  <div class="overflow-x-auto p-10px text-12px">
                    <NCode :code="turn.response.generatedSql" language="sql" :hljs="hljs" word-wrap />
                  </div>
                  <div
                    class="border-t border-slate-200/60 px-10px py-4px text-10.5px dark:border-white/6"
                    :class="
                      turn.response.sqlReadonlyPassed
                        ? 'text-emerald-700 dark:text-emerald-400'
                        : 'text-rose-600 dark:text-rose-400'
                    "
                  >
                    {{ turn.response.sqlSecurityMessage }}
                  </div>
                </div>

                <ul
                  v-if="turn.response.optimizationHints?.length"
                  class="m-0 list-disc rd-8px bg-slate-50/90 py-8px pl-20px pr-10px text-11.5px text-slate-600 dark:bg-white/4 dark:text-slate-300"
                >
                  <li v-for="(hItem, idx) in turn.response.optimizationHints" :key="idx" class="mb-2px">
                    {{ hItem }}
                  </li>
                </ul>
              </template>
            </div>
          </div>
        </div>
      </div>
    </div>

    <!-- 底部悬浮圆角输入胶囊 -->
    <div class="shrink-0 border-t border-slate-200/75 bg-slate-50/60 p-10px dark:border-white/8 dark:bg-[#18191d]">
      <div class="mb-6px flex flex-wrap items-center gap-4px">
        <button
          v-for="opt in taskModeOptions"
          :key="opt.value"
          type="button"
          class="cursor-pointer rd-6px border px-8px py-2px text-11px transition-colors"
          :class="
            taskMode === opt.value
              ? 'border-blue-600/70 bg-[#0e42d2] text-white font-500 dark:border-sky-400/50 dark:bg-sky-500/25 dark:text-sky-200'
              : 'border-slate-200/80 bg-white text-slate-600 hover:border-blue-400/50 dark:border-white/10 dark:bg-white/5 dark:text-slate-300'
          "
          :title="opt.tip"
          @click="taskMode = opt.value"
        >
          {{ opt.shortLabel }}
        </button>

        <NSelect
          v-if="taskMode === 'CONVERT'"
          v-model:value="targetDialect"
          size="tiny"
          class="ml-auto !w-106px"
          :options="dialectOptions"
        />
      </div>

      <NInput
        v-if="taskMode === 'FIX'"
        v-model:value="errorText"
        type="textarea"
        :rows="2"
        size="tiny"
        class="mb-6px"
        placeholder="粘贴数据库报错原文（自动脱敏敏感字面量）"
      />

      <div
        class="rd-12px border border-slate-300/80 bg-white px-10px pb-6px pt-8px transition-colors focus-within:border-blue-500 dark:border-white/12 dark:bg-[#232428] dark:focus-within:border-sky-400"
      >
        <div
          v-if="needsCurrentSql || dsName"
          class="mb-4px flex items-center justify-between gap-6px truncate text-10.5px text-slate-400 font-mono"
          :title="currentSql || dsName"
        >
          <span v-if="dsName" class="truncate">库：{{ dsName }}{{ schemaName ? ` / ${schemaName}` : '' }}</span>
          <span v-if="needsCurrentSql" class="shrink-0">SQL {{ (currentSql || '').trim().length }} 字</span>
        </div>
        <NInput
          v-model:value="promptText"
          type="textarea"
          :autosize="{ minRows: 2, maxRows: 4 }"
          :bordered="false"
          size="small"
          class="!bg-transparent !p-0"
          :placeholder="
            taskMode === 'NL2SQL' ? '用中文描述查询诉求（Ctrl+Enter 发送）...' : `${activeModeMeta.tip}（可选补充要求）`
          "
          @keydown.ctrl.enter.prevent="handleRunAi()"
        />
        <div class="mt-4px flex items-center justify-between gap-6px">
          <NSelect
            v-model:value="selectedModelId"
            size="tiny"
            :bordered="false"
            :consistent-menu-width="false"
            class="min-w-0 flex-1"
            :loading="modelsLoading"
            :options="enabledModelOptions"
            placeholder="选择内网模型"
          />
          <NButton
            v-if="canChat"
            circle
            size="small"
            type="primary"
            :loading="chatting"
            title="发送分析请求 (Ctrl+Enter)"
            @click="handleRunAi()"
          >
            <template #icon>
              <IconCarbonArrowUp class="h-14px w-14px" />
            </template>
          </NButton>
        </div>
      </div>
    </div>
  </div>

  <!-- B. 窄屏兜底抽屉模式 -->
  <NDrawer v-else v-model:show="drawerShow" width="min(520px, 94vw)" placement="right">
    <NDrawerContent
      :native-scrollbar="false"
      body-content-style="padding: 0; height: 100%; display: flex; flex-direction: column;"
    >
      <template #header>
        <div class="flex items-center justify-between gap-8px pr-12px">
          <div class="flex items-center gap-6px">
            <IconCarbonAiLaunch class="h-16px w-16px text-blue-600 dark:text-sky-400" />
            <span class="text-14px font-600">纯内网 AI SQL 副驾</span>
            <NTag size="tiny" :bordered="false" type="success">零公网 · 0样本</NTag>
          </div>
          <NButton v-if="canManageModels" size="tiny" secondary type="primary" @click="openModelModal">
            内网模型管理
          </NButton>
        </div>
      </template>
      <div class="min-h-0 flex-1 flex flex-col">
        <div ref="messageListRef" class="min-h-0 flex-1 overflow-y-auto p-12px">
          <div v-if="turns.length === 0" class="flex flex-col gap-8px text-12px text-slate-500">
            <div class="rd-8px bg-emerald-50/70 p-10px text-emerald-900 dark:bg-emerald-500/10 dark:text-emerald-200">
              仅按当前账号密级注入授权治理元数据（0 样本行），候选 SQL 强制只读安检且绝不自动执行。
            </div>
            <button
              v-for="q in quickPrompts"
              :key="q"
              type="button"
              class="cursor-pointer rd-8px border border-slate-200/80 px-10px py-7px text-left dark:border-white/10"
              @click="
                taskMode = 'NL2SQL';
                promptText = q;
              "
            >
              {{ q }}
            </button>
          </div>
          <div v-else class="flex flex-col gap-12px">
            <div v-for="turn in turns" :key="turn.id" class="flex flex-col gap-8px">
              <div class="flex justify-end">
                <div class="max-w-[86%] rd-12px bg-[#0e42d2] px-10px py-7px text-12px text-white">
                  {{ turn.userText }}
                </div>
              </div>
              <div v-if="turn.response" class="flex flex-col gap-6px">
                <div class="whitespace-pre-wrap text-12px">{{ turn.response.explanation }}</div>
                <div
                  v-if="turn.response.generatedSql"
                  class="rd-8px border border-slate-200/80 p-8px dark:border-white/10"
                >
                  <div class="mb-4px flex items-center justify-between">
                    <NTag size="tiny" :bordered="false" :type="turn.response.sqlReadonlyPassed ? 'success' : 'error'">
                      {{ turn.response.sqlReadonlyPassed ? '只读 AST 安检通过' : '安全告警' }}
                    </NTag>
                    <NButton
                      size="tiny"
                      type="primary"
                      :disabled="!turn.response.sqlReadonlyPassed"
                      @click="handleApplySql(turn.response.generatedSql)"
                    >
                      回填至编辑器
                    </NButton>
                  </div>
                  <NCode :code="turn.response.generatedSql" language="sql" :hljs="hljs" word-wrap />
                </div>
              </div>
            </div>
          </div>
        </div>
        <div class="border-t border-slate-200/80 p-10px dark:border-white/10">
          <div class="mb-6px flex flex-wrap gap-4px">
            <NButton
              v-for="opt in taskModeOptions"
              :key="opt.value"
              size="tiny"
              :type="taskMode === opt.value ? 'primary' : 'default'"
              :secondary="taskMode !== opt.value"
              @click="taskMode = opt.value"
            >
              {{ opt.label }}
            </NButton>
          </div>
          <div class="flex items-end gap-6px">
            <NInput
              v-model:value="promptText"
              type="textarea"
              :rows="2"
              size="small"
              placeholder="输入查询需求..."
              @keydown.ctrl.enter.prevent="handleRunAi()"
            />
            <NButton v-if="canChat" size="small" type="primary" :loading="chatting" @click="handleRunAi()">
              发送
            </NButton>
          </div>
        </div>
      </div>
    </NDrawerContent>
  </NDrawer>

  <!-- 内网本地 AI 模型管理弹窗 -->
  <NModal v-model:show="modelModalVisible" preset="card" title="纯内网本地 AI 模型纳管" class="w-760px max-w-[94vw]">
    <div class="flex flex-col gap-12px">
      <div
        class="rd-8px border border-amber-200/80 bg-amber-50/70 px-12px py-8px text-12px text-amber-900 dark:border-amber-500/25 dark:bg-amber-500/10 dark:text-amber-200"
      >
        内网红线：仅允许登记公安内网私有地址（10.x / 172.16-31.x / 192.168.x / 100.64-127.x /
        内网域名），后端自动拦截公网云端模型域名与云元数据地址；接口密钥全程国密 SM4 密文保存。
      </div>

      <div class="flex flex-col gap-6px">
        <div
          v-for="m in models"
          :key="String(m.modelId)"
          class="flex flex-wrap items-center justify-between gap-8px rd-8px border border-slate-200/80 px-10px py-8px dark:border-white/10"
        >
          <div class="min-w-0 flex-1">
            <div class="flex flex-wrap items-center gap-6px">
              <span class="text-13px font-600">{{ m.modelName }}</span>
              <NTag size="tiny" :bordered="false" type="info">{{ m.providerType }}</NTag>
              <NTag v-if="m.isDefault === '1'" size="tiny" :bordered="false" type="success">默认</NTag>
              <NTag size="tiny" :bordered="false" :type="m.status === '0' ? 'success' : 'warning'">
                {{ m.status === '0' ? '启用' : '停用' }}
              </NTag>
              <NTag v-if="m.hasApiKey" size="tiny" :bordered="false">SM4 密钥已存</NTag>
            </div>
            <div class="mt-2px truncate text-11px text-slate-500 font-mono dark:text-slate-400">
              {{ m.endpointUrl || '内置离线语义引擎' }} · {{ m.modelCode || '—' }}
            </div>
          </div>
          <div class="flex items-center gap-6px">
            <NButton size="tiny" secondary :loading="testingModelId === String(m.modelId)" @click="handleTestModel(m)">
              连通测试
            </NButton>
            <NButton size="tiny" quaternary type="primary" @click="editModelRow(m)">编辑</NButton>
            <NPopconfirm v-if="String(m.modelId) !== BUILTIN_MODEL_ID" @positive-click="handleDeleteModel(m)">
              <template #trigger>
                <NButton size="tiny" quaternary type="error">删除</NButton>
              </template>
              确认删除内网模型「{{ m.modelName }}」？
            </NPopconfirm>
          </div>
        </div>
      </div>

      <div class="rd-10px border border-slate-200/80 p-12px dark:border-white/10">
        <div class="mb-8px flex items-center justify-between">
          <span class="text-13px font-600">{{ modelForm.modelId ? '编辑内网模型' : '登记新内网本地模型' }}</span>
          <NButton v-if="modelForm.modelId" size="tiny" quaternary @click="resetModelForm">切换为新增</NButton>
        </div>
        <NForm label-placement="left" label-width="92" size="small">
          <NGrid :cols="2" :x-gap="12">
            <NGi>
              <NFormItem label="显示名称" required>
                <NInput v-model:value="modelForm.modelName" placeholder="如：机房A-Qwen2.5-Coder-32B" />
              </NFormItem>
            </NGi>
            <NGi>
              <NFormItem label="接入协议" required>
                <NSelect
                  v-model:value="modelForm.providerType"
                  :disabled="String(modelForm.modelId) === BUILTIN_MODEL_ID"
                  :options="providerOptions"
                />
              </NFormItem>
            </NGi>
            <NGi :span="2">
              <NFormItem label="内网地址" :required="modelForm.providerType !== 'LOCAL_RULE'">
                <NInput
                  v-model:value="modelForm.endpointUrl"
                  :disabled="modelForm.providerType === 'LOCAL_RULE'"
                  placeholder="仅限内网地址，例如 http://10.12.8.20:8000/v1 或 http://192.168.1.50:11434"
                />
              </NFormItem>
            </NGi>
            <NGi>
              <NFormItem label="模型标识">
                <NInput v-model:value="modelForm.modelCode" placeholder="如：Qwen2.5-Coder-32B-Instruct" />
              </NFormItem>
            </NGi>
            <NGi>
              <NFormItem label="接口密钥">
                <NInput
                  v-model:value="modelForm.apiKey"
                  type="password"
                  show-password-on="click"
                  :disabled="modelForm.providerType === 'LOCAL_RULE'"
                  placeholder="可选；变更地址时须重输密钥"
                />
              </NFormItem>
            </NGi>
            <NGi>
              <NFormItem label="温度 / Token">
                <div class="w-full flex items-center gap-6px">
                  <NInputNumber
                    v-model:value="modelForm.temperature"
                    :min="0"
                    :max="1"
                    :step="0.05"
                    :show-button="false"
                    class="w-72px"
                  />
                  <NInputNumber
                    v-model:value="modelForm.maxTokens"
                    :min="256"
                    :max="16384"
                    :step="256"
                    :show-button="false"
                    class="flex-1"
                  />
                </div>
              </NFormItem>
            </NGi>
            <NGi>
              <NFormItem label="默认 / 状态">
                <div class="flex items-center gap-12px">
                  <NCheckbox
                    :checked="modelForm.isDefault === '1'"
                    @update:checked="v => (modelForm.isDefault = v ? '1' : '0')"
                  >
                    设为默认
                  </NCheckbox>
                  <NCheckbox
                    :checked="modelForm.status === '0'"
                    @update:checked="v => (modelForm.status = v ? '0' : '1')"
                  >
                    启用
                  </NCheckbox>
                </div>
              </NFormItem>
            </NGi>
            <NGi :span="2">
              <NFormItem label="部署备注">
                <NInput v-model:value="modelForm.remark" placeholder="可选：记录部署机房、GPU 节点或适用业务场景" />
              </NFormItem>
            </NGi>
          </NGrid>
        </NForm>
        <div class="flex justify-end gap-8px">
          <NButton size="small" @click="modelModalVisible = false">关闭</NButton>
          <NButton size="small" type="primary" :loading="savingModel" @click="submitSaveModel">保存模型配置</NButton>
        </div>
      </div>
    </div>
  </NModal>
</template>

<style scoped>
.ai-header-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 26px;
  height: 26px;
  border-radius: 6px;
  border: none;
  background: transparent;
  color: #64748b;
  cursor: pointer;
  transition: all 0.15s ease;
}

.ai-header-btn:hover {
  background-color: rgba(148, 163, 184, 0.16);
  color: #0e42d2;
}

.wb-ide-scroll {
  scrollbar-width: thin;
  scrollbar-color: transparent transparent;
}

.wb-ide-scroll:hover {
  scrollbar-color: rgba(100, 116, 139, 0.28) transparent;
}
</style>
