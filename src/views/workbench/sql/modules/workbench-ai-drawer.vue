<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { useMessage } from 'naive-ui';
import hljs from 'highlight.js/lib/core';
import sqlLang from 'highlight.js/lib/languages/sql';
import {
  fetchDeleteWorkbenchAiModel,
  fetchSaveWorkbenchAiModel,
  fetchTestWorkbenchAiModel,
  fetchWorkbenchAiChat,
  fetchWorkbenchAiModels
} from '@/service/api/workbench';
import { useAuth } from '@/hooks/business/auth';

defineOptions({
  name: 'WorkbenchAiDrawer'
});

hljs.registerLanguage('sql', sqlLang);

const props = defineProps<{
  show: boolean;
  dsId: CommonType.IdType | null;
  dsName?: string;
  dbName?: string;
  schemaName?: string;
  dialect?: string;
  currentSql?: string;
  lastError?: string;
}>();

const emit = defineEmits<{
  (e: 'update:show', value: boolean): void;
  (e: 'applySql', sql: string): void;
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

// 5 种交互模式
const taskMode = ref<Api.Workbench.AiTaskMode>('NL2SQL');
const targetDialect = ref<string>('postgresql');
const promptText = ref('');
const errorText = ref('');
const chatting = ref(false);
const latestResult = ref<Api.Workbench.AiChatResp | null>(null);
const sessionHistory = ref<Api.Workbench.AiChatResp[]>([]);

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

const taskModeOptions: { value: Api.Workbench.AiTaskMode; label: string; tip: string }[] = [
  { value: 'NL2SQL', label: '自然语言生成', tip: '基于授权治理元数据中文注释生成只读 SQL' },
  { value: 'EXPLAIN', label: '解释 SQL', tip: '逐段解读当前编辑器 SQL 的数据来源、筛选与密级影响' },
  { value: 'OPTIMIZE', label: '性能优化', tip: '诊断全表扫描、前导通配符、缺限行并输出改写版 SQL' },
  { value: 'FIX', label: '报错修复', tip: '结合报错原文与授权表结构排查语法与列名错误' },
  { value: 'CONVERT', label: '方言互转', tip: '跨 PostgreSQL / MySQL / Doris / Oracle / 达梦语法互转' }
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

async function handleRunAi() {
  if (!canChat.value) {
    message.warning('当前账号未授予内网 AI 副驾对话权限');
    return;
  }
  if (taskMode.value === 'NL2SQL' && !promptText.value.trim()) {
    message.warning('请输入自然语言查询需求');
    return;
  }
  if (needsCurrentSql.value && !(props.currentSql || '').trim()) {
    message.warning('请先在左侧 SQL 编辑器输入需要分析或处理的 SQL 语句');
    return;
  }
  chatting.value = true;
  try {
    const { data, error } = await fetchWorkbenchAiChat({
      modelId: selectedModelId.value,
      dsId: props.dsId,
      dbName: props.dbName || undefined,
      schemaName: props.schemaName || undefined,
      taskMode: taskMode.value,
      targetDialect: taskMode.value === 'CONVERT' ? targetDialect.value : props.dialect || 'postgresql',
      prompt: promptText.value.trim() || undefined,
      currentSql: (props.currentSql || '').trim() || undefined,
      errorMessage: taskMode.value === 'FIX' ? errorText.value.trim() || props.lastError || undefined : undefined
    });
    if (!error && data) {
      latestResult.value = data;
      sessionHistory.value = [data, ...sessionHistory.value].slice(0, 12);
      if (!data.sqlReadonlyPassed && data.generatedSql) {
        message.warning('候选 SQL 未通过只读静态安检，请勿直接执行');
      } else if (data.piiMaskedInPrompt) {
        message.info('已自动脱敏提问中误贴的敏感字面量，并完成零样本推理');
      }
    }
  } finally {
    chatting.value = false;
  }
}

function handleApplySql(sql: string) {
  if (!sql.trim()) return;
  emit('applySql', sql);
}

function copySql(sql: string) {
  if (!sql.trim()) return;
  window.navigator?.clipboard?.writeText(sql);
  message.success('已复制候选 SQL');
}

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
  }
);
</script>

<template>
  <NDrawer v-model:show="drawerShow" width="min(580px, 94vw)" placement="right">
    <NDrawerContent closable :native-scrollbar="false">
      <template #header>
        <div class="flex items-center justify-between gap-8px pr-16px">
          <div class="flex items-center gap-8px">
            <span class="text-15px font-600">纯内网 AI SQL 副驾</span>
            <NTag size="tiny" :bordered="false" type="success">零公网 · 0样本行</NTag>
          </div>
          <NButton v-if="canManageModels" size="tiny" secondary type="primary" @click="openModelModal">
            内网模型管理
          </NButton>
        </div>
      </template>

      <div class="flex flex-col gap-12px">
        <!-- 合规与上下文安全告知条 -->
        <div
          class="rd-10px border border-emerald-200/80 bg-emerald-50/70 px-12px py-8px text-12px text-emerald-900 dark:border-emerald-500/25 dark:bg-emerald-500/10 dark:text-emerald-200"
        >
          <div class="font-600">纯内网安全闭环保障</div>
          <div class="mt-2px text-11px leading-relaxed opacity-90">
            仅按当前账号密级注入授权治理元数据（表/列中文业务含义与数据元），0
            字节真实业务行离库；提问中误贴的身份证/手机号自动脱敏；候选 SQL 强制只读静态安检且绝不自动执行。
          </div>
        </div>

        <!-- 模型选择与当前数据源绑定状态 -->
        <div class="flex flex-wrap items-center justify-between gap-8px">
          <div class="flex items-center gap-6px">
            <span class="text-12px text-slate-600 dark:text-slate-400">内网模型</span>
            <NSelect
              v-model:value="selectedModelId"
              size="small"
              class="!w-235px"
              :loading="modelsLoading"
              :options="enabledModelOptions"
              placeholder="选择内网启用模型"
            />
          </div>
          <NTag size="small" :bordered="false" :type="dsId ? 'info' : 'warning'">
            {{ dsId ? `数据源：${dsName || dsId}${schemaName ? ` / ${schemaName}` : ''}` : '未绑定数据源' }}
          </NTag>
        </div>

        <!-- 5 种模式切换 -->
        <div class="flex flex-wrap gap-6px">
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
        <div class="text-11px text-slate-500 dark:text-slate-400">
          {{ activeModeMeta.tip }}
        </div>

        <!-- 方言互转目标选择 -->
        <div v-if="taskMode === 'CONVERT'" class="flex items-center gap-8px">
          <span class="text-12px text-slate-600 dark:text-slate-400">目标数据库方言</span>
          <NSelect v-model:value="targetDialect" size="small" class="!w-180px" :options="dialectOptions" />
        </div>

        <!-- 当前编辑器 SQL 预览（非 NL2SQL 模式） -->
        <div
          v-if="needsCurrentSql"
          class="rd-8px border border-slate-200/80 bg-slate-50/70 p-8px dark:border-white/10 dark:bg-white/4"
        >
          <div class="mb-4px flex items-center justify-between text-11px text-slate-500 dark:text-slate-400">
            <span>将基于当前编辑器 SQL 进行{{ activeModeMeta.label }}</span>
            <span class="tabular-nums">{{ (currentSql || '').trim().length }} 字符</span>
          </div>
          <div class="line-clamp-3 break-all text-11px text-slate-700 font-mono dark:text-slate-300">
            {{ (currentSql || '').trim() || '（当前编辑器为空，请先输入 SQL）' }}
          </div>
        </div>

        <!-- 报错原文输入（FIX 模式） -->
        <NInput
          v-if="taskMode === 'FIX'"
          v-model:value="errorText"
          type="textarea"
          :rows="2"
          size="small"
          placeholder="可选：粘贴数据库报错原文（系统会自动脱敏其中的敏感字面量）"
        />

        <!-- 自然语言输入 / 附加要求 -->
        <div class="flex flex-col gap-6px">
          <NInput
            v-model:value="promptText"
            type="textarea"
            :rows="taskMode === 'NL2SQL' ? 3 : 2"
            size="small"
            :placeholder="
              taskMode === 'NL2SQL'
                ? '用业务中文描述查询诉求，例如：按请求单位统计核查请求数量前10'
                : '可选：补充约束条件或关注重点'
            "
            @keydown.ctrl.enter="handleRunAi"
          />
          <div v-if="taskMode === 'NL2SQL'" class="flex flex-wrap items-center gap-6px">
            <span class="text-11px text-slate-500 dark:text-slate-400">快捷示例：</span>
            <NTag v-for="q in quickPrompts" :key="q" size="tiny" class="cursor-pointer" @click="promptText = q">
              {{ q }}
            </NTag>
          </div>
        </div>

        <div class="flex items-center justify-between">
          <span class="text-11px text-slate-500 dark:text-slate-400">Ctrl+Enter 快速发起 · 全程留痕审计</span>
          <NButton v-if="canChat" size="small" type="primary" :loading="chatting" @click="handleRunAi">
            生成分析建议
          </NButton>
        </div>

        <!-- 推理结果卡片 -->
        <div
          v-if="latestResult"
          class="flex flex-col gap-10px rd-10px border border-slate-200/80 bg-white p-12px dark:border-white/10 dark:bg-[#23252a]"
        >
          <div class="flex flex-wrap items-center justify-between gap-6px">
            <div class="flex flex-wrap items-center gap-6px">
              <NTag size="tiny" :bordered="false" :type="latestResult.execMode === 'REMOTE_LLM' ? 'primary' : 'info'">
                {{ latestResult.execMode === 'REMOTE_LLM' ? '内网大模型' : '离线治理语义引擎' }}
              </NTag>
              <NTag size="tiny" :bordered="false" type="success">
                授权元数据 {{ latestResult.authorizedTableCount }} 表 · 0 样本行
              </NTag>
              <NTag v-if="latestResult.piiMaskedInPrompt" size="tiny" :bordered="false" type="warning">
                已自动脱敏敏感字面量
              </NTag>
            </div>
            <span class="text-11px text-slate-500 tabular-nums dark:text-slate-400">
              {{ latestResult.durationMs }}ms
              <template v-if="latestResult.promptTokens > 0 || latestResult.completionTokens > 0">
                · {{ latestResult.promptTokens }}/{{ latestResult.completionTokens }} tok
              </template>
            </span>
          </div>

          <div v-if="latestResult.authorizedTableNames?.length" class="flex flex-wrap items-center gap-4px text-11px">
            <span class="text-slate-500 dark:text-slate-400">注入表：</span>
            <NTag v-for="t in latestResult.authorizedTableNames.slice(0, 6)" :key="t" size="tiny" :bordered="false">
              {{ t }}
            </NTag>
            <span v-if="latestResult.authorizedTableNames.length > 6" class="text-slate-500 dark:text-slate-400">
              等 {{ latestResult.authorizedTableNames.length }} 张
            </span>
          </div>

          <!-- 候选 SQL 与安全状态 -->
          <div v-if="latestResult.generatedSql" class="flex flex-col gap-6px">
            <div class="flex flex-wrap items-center justify-between gap-6px">
              <NTag size="tiny" :bordered="false" :type="latestResult.sqlReadonlyPassed ? 'success' : 'error'">
                {{ latestResult.sqlReadonlyPassed ? '只读 AST 安检通过' : '安全告警：含非只读语句' }}
              </NTag>
              <div class="flex items-center gap-6px">
                <NButton size="tiny" quaternary @click="copySql(latestResult.generatedSql)">复制 SQL</NButton>
                <NButton
                  size="tiny"
                  type="primary"
                  :disabled="!latestResult.sqlReadonlyPassed"
                  @click="handleApplySql(latestResult.generatedSql)"
                >
                  回填至编辑器
                </NButton>
              </div>
            </div>
            <div class="rd-8px border border-slate-200/80 bg-slate-50/70 p-8px dark:border-white/10 dark:bg-black/20">
              <NCode :code="latestResult.generatedSql" language="sql" :hljs="hljs" word-wrap />
            </div>
            <div
              class="text-11px"
              :class="
                latestResult.sqlReadonlyPassed
                  ? 'text-emerald-700 dark:text-emerald-400'
                  : 'text-rose-600 dark:text-rose-400'
              "
            >
              {{ latestResult.sqlSecurityMessage }}
            </div>
          </div>

          <!-- 中文解释与优化建议 -->
          <div class="whitespace-pre-wrap text-12px text-slate-700 leading-relaxed dark:text-slate-200">
            {{ latestResult.explanation }}
          </div>

          <div
            v-if="latestResult.optimizationHints?.length"
            class="rd-8px bg-slate-50 p-8px text-11px text-slate-600 dark:bg-white/4 dark:text-slate-300"
          >
            <div class="mb-4px font-600">安全与性能提示</div>
            <ul class="m-0 list-disc pl-16px">
              <li v-for="(hItem, idx) in latestResult.optimizationHints" :key="idx" class="mb-2px">
                {{ hItem }}
              </li>
            </ul>
          </div>
        </div>

        <!-- 本次会话历史回看 -->
        <div v-if="sessionHistory.length > 1" class="flex flex-col gap-6px">
          <div class="text-11px text-slate-500 font-600 dark:text-slate-400">
            本次会话记录（{{ sessionHistory.length }}）
          </div>
          <div class="flex flex-col gap-4px">
            <div
              v-for="(item, idx) in sessionHistory"
              :key="String(item.aiAuditId || idx)"
              class="cursor-pointer rd-6px border border-slate-200/70 px-8px py-5px text-11px hover:border-blue-400/60 dark:border-white/8"
              @click="latestResult = item"
            >
              <div class="flex items-center justify-between gap-6px">
                <span class="truncate font-500">
                  [{{ item.taskMode }}] {{ item.promptMasked || item.explanation.slice(0, 40) }}
                </span>
                <span class="shrink-0 text-slate-500 tabular-nums dark:text-slate-400">{{ item.durationMs }}ms</span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </NDrawerContent>
  </NDrawer>

  <!-- 内网本地 AI 模型管理弹窗（仅 workbench:ai:model:manage 角色可见） -->
  <NModal v-model:show="modelModalVisible" preset="card" title="纯内网本地 AI 模型纳管" class="w-760px max-w-[94vw]">
    <div class="flex flex-col gap-12px">
      <div
        class="rd-8px border border-amber-200/80 bg-amber-50/70 px-12px py-8px text-12px text-amber-900 dark:border-amber-500/25 dark:bg-amber-500/10 dark:text-amber-200"
      >
        内网红线：仅允许登记公安内网私有地址（10.x / 172.16-31.x / 192.168.x / 100.64-127.x /
        内网域名），后端自动拦截公网云端模型域名与云元数据地址；接口密钥全程国密 SM4 密文保存。
      </div>

      <!-- 已登记模型列表 -->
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

      <!-- 新增 / 编辑表单 -->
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
                <div class="flex w-full items-center gap-6px">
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
