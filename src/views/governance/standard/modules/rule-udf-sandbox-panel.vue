<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';
import {
  fetchDeleteStdUdfRule,
  fetchRunStdRuleSandbox,
  fetchSaveStdUdfRule,
  fetchStdDataElements,
  fetchStdUdfRules
} from '@/service/api/governance';
import { useAuth } from '@/hooks/business/auth';
import {
  DIALECT_OPTIONS,
  IMPL_TYPE_OPTIONS,
  NORM_RULE_OPTIONS,
  RULE_CATEGORY_OPTIONS
} from '../components/std-constants';

defineOptions({ name: 'StdRuleUdfSandboxPanel' });

const emit = defineEmits<{ (e: 'changed'): void }>();
const { hasAuth } = useAuth();
const canEditRule = computed(() => hasAuth(['governance:standard:rule', 'governance:standard:edit']));
const canRemoveRule = computed(() => hasAuth(['governance:standard:rule', 'governance:standard:remove']));

const loading = ref(false);
const saving = ref(false);
const categoryFilter = ref<string | null>(null);
const keyword = ref('');
const rules = ref<Api.GovernanceStandard.StdUdfRule[]>([]);
const dataElements = ref<Api.GovernanceStandard.StdDataElement[]>([]);

// 注册/编辑 UDF 弹窗
const modalShow = ref(false);
const form = ref<Record<string, any>>({});

// 右侧实时沙盒状态
const sandboxRunning = ref(false);
const sandboxForm = ref({
  normRuleType: 'ID18_TO_15',
  internalId: 'DE00000215',
  rawValue: '  11010519491231002x ',
  deId: null as CommonType.IdType | null,
  dialect: 'doris',
  tableName: 'ods_person',
  columnName: 'id_card_no'
});
const sandboxResp = ref<Api.GovernanceStandard.RuleSandboxResponse | null>(null);

async function loadAll() {
  loading.value = true;
  try {
    const [rRes, deRes] = await Promise.all([
      fetchStdUdfRules({
        ruleCategory: categoryFilter.value || undefined,
        keyword: keyword.value || undefined
      }),
      fetchStdDataElements()
    ]);
    if (!rRes.error && rRes.data) rules.value = rRes.data;
    if (!deRes.error && deRes.data) {
      dataElements.value = deRes.data;
      if (!sandboxForm.value.deId && deRes.data.length > 0) {
        sandboxForm.value.deId = deRes.data[0].deId;
      }
    }
  } finally {
    loading.value = false;
  }
}

function openCreateRule() {
  form.value = {
    ruleId: null,
    ruleCode: '',
    ruleName: '',
    ruleCategory: 'CUSTOM_UDF',
    implType: 'ENGINE_UDF',
    validatorCode: '',
    dorisExpr: 'ga_udf.my_func(${col})',
    postgresExpr: 'ga_my_func(${col})',
    dm8Expr: 'GA_MY_FUNC(${col})',
    sparkExpr: 'ga_my_func(${col})',
    jarUri: '',
    className: '',
    funcSignature: 'my_func(VARCHAR) -> VARCHAR',
    sampleInput: '',
    sampleOutput: '',
    enabled: '1',
    description: '',
    remark: ''
  };
  modalShow.value = true;
}

function openEditRule(row: Api.GovernanceStandard.StdUdfRule) {
  const map = row.dialectImplJson || {};
  form.value = {
    ...row,
    dorisExpr: map.doris || '',
    postgresExpr: map.postgres || '',
    dm8Expr: map.dm8 || '',
    sparkExpr: map.spark || ''
  };
  modalShow.value = true;
}

async function handleSaveRule() {
  if (!form.value.ruleCode?.trim() || !form.value.ruleName?.trim()) {
    window.$message?.warning('请填写规则唯一编码和展示名称');
    return;
  }
  saving.value = true;
  try {
    const dialectImplJson: Record<string, string> = {};
    if (form.value.dorisExpr) dialectImplJson.doris = form.value.dorisExpr;
    if (form.value.postgresExpr) dialectImplJson.postgres = form.value.postgresExpr;
    if (form.value.dm8Expr) dialectImplJson.dm8 = form.value.dm8Expr;
    if (form.value.sparkExpr) dialectImplJson.spark = form.value.sparkExpr;

    const { error } = await fetchSaveStdUdfRule({
      ...form.value,
      dialectImplJson
    });
    if (!error) {
      window.$message?.success('规则/多引擎 UDF 已保存');
      modalShow.value = false;
      await loadAll();
      emit('changed');
    }
  } finally {
    saving.value = false;
  }
}

async function handleDeleteRule(ruleId: CommonType.IdType) {
  const { error } = await fetchDeleteStdUdfRule(ruleId);
  if (!error) {
    window.$message?.success('自定义规则/UDF 已删除');
    await loadAll();
    emit('changed');
  }
}

function applyNormPreset(val: string) {
  const preset = NORM_RULE_OPTIONS.find(o => o.value === val);
  if (preset) {
    sandboxForm.value.rawValue = preset.sample;
  }
}

async function handleRunSandbox() {
  sandboxRunning.value = true;
  try {
    const { data, error } = await fetchRunStdRuleSandbox({
      normRuleType: sandboxForm.value.normRuleType,
      internalId: sandboxForm.value.internalId,
      rawValue: sandboxForm.value.rawValue,
      deId: sandboxForm.value.deId,
      dialect: sandboxForm.value.dialect,
      tableName: sandboxForm.value.tableName,
      columnName: sandboxForm.value.columnName
    });
    if (!error && data) {
      sandboxResp.value = data;
    }
  } finally {
    sandboxRunning.value = false;
  }
}

let keywordTimer: ReturnType<typeof setTimeout> | null = null;
function handleKeywordInput() {
  if (keywordTimer) clearTimeout(keywordTimer);
  keywordTimer = setTimeout(loadAll, 280);
}
onBeforeUnmount(() => {
  if (keywordTimer) clearTimeout(keywordTimer);
});

/** 去掉选项文案末尾的英文编码括号，如「清洗与归一化 (CLEAN)」→「清洗与归一化」 */
function plainLabel(options: Array<{ label: string; value: string }>, value?: string) {
  const hit = options.find(o => o.value === value);
  return hit ? hit.label.replace(/\s*\([A-Z0-9_]+\)$/, '') : value || '-';
}
const ruleCategoryOptions = RULE_CATEGORY_OPTIONS.map(o => ({
  ...o,
  label: plainLabel(RULE_CATEGORY_OPTIONS, o.value)
}));
const implTypeOptions = IMPL_TYPE_OPTIONS.map(o => ({ ...o, label: plainLabel(IMPL_TYPE_OPTIONS, o.value) }));
const dialectLabel = (d: string) => DIALECT_OPTIONS.find(o => o.value === d)?.label || d;
const deSelectOptions = computed(() =>
  dataElements.value.map(d => ({ label: `${d.internalId} · ${d.cnName}`, value: d.deId }))
);

defineExpose({ reload: loadAll, openCreateRule });

onMounted(async () => {
  await loadAll();
  await handleRunSandbox();
});
</script>

<template>
  <div class="grid grid-cols-1 gap-12px lg:grid-cols-12">
    <!-- 左侧：清洗规则与自定义函数目录 -->
    <section class="dict-subpanel min-w-0 overflow-hidden lg:col-span-7">
      <div class="dict-subpanel-head">
        <div class="flex items-center gap-6px">
          <span class="text-13px text-slate-800 font-600 dark:text-slate-100">规则目录</span>
          <span class="dict-count-pill tabular-nums">{{ rules.length }}</span>
        </div>
      </div>

      <div class="flex flex-wrap items-center gap-8px px-12px pt-10px">
        <NInput
          v-model:value="keyword"
          size="small"
          clearable
          placeholder="搜索规则编码 / 名称"
          class="min-w-160px flex-1"
          @input="handleKeywordInput"
          @clear="loadAll"
        >
          <template #prefix>
            <icon-carbon-search class="dict-muted text-14px" />
          </template>
        </NInput>
        <NSelect
          v-model:value="categoryFilter"
          size="small"
          clearable
          placeholder="全部分类"
          :options="ruleCategoryOptions"
          class="!w-160px"
          @update:value="loadAll"
        />
      </div>

      <NSpin :show="loading">
        <NScrollbar style="max-height: 600px">
          <ul class="m-0 flex-col-stretch gap-0 p-8px">
            <li
              v-for="r in rules"
              :key="String(r.ruleId)"
              class="group flex items-start justify-between gap-8px border-b border-slate-100 rounded-8px px-10px py-10px last:border-b-0 dark:border-white/6 hover:bg-slate-50/80 dark:hover:bg-white/4"
            >
              <div class="min-w-0">
                <div class="flex flex-wrap items-center gap-6px">
                  <span class="text-13px text-slate-900 font-600 dark:text-slate-100">{{ r.ruleName }}</span>
                  <span class="text-12px text-primary font-mono">{{ r.ruleCode }}</span>
                  <span v-if="r.isBuiltin === '1'" class="dict-count-pill">系统预置</span>
                </div>
                <div class="dict-muted mt-4px flex flex-wrap items-center gap-x-6px text-12px">
                  <span>{{ plainLabel(RULE_CATEGORY_OPTIONS, r.ruleCategory) }}</span>
                  <span>· {{ plainLabel(IMPL_TYPE_OPTIONS, r.implType) }}</span>
                  <template v-if="r.dialectImplJson && Object.keys(r.dialectImplJson).length">
                    <span>· {{ Object.keys(r.dialectImplJson).map(dialectLabel).join(' / ') }}</span>
                  </template>
                </div>
                <p v-if="r.description" class="m-0 mt-4px text-12px text-slate-700 leading-18px dark:text-slate-300">
                  {{ r.description }}
                </p>
                <div v-if="r.funcSignature" class="dict-muted mt-2px truncate text-12px font-mono">
                  {{ r.funcSignature }}
                </div>
              </div>
              <div
                v-if="canEditRule || (r.isBuiltin !== '1' && canRemoveRule)"
                class="flex shrink-0 items-center gap-2px"
              >
                <NButton v-if="canEditRule" size="tiny" quaternary type="primary" @click="openEditRule(r)">
                  编辑
                </NButton>
                <NPopconfirm v-if="r.isBuiltin !== '1' && canRemoveRule" @positive-click="handleDeleteRule(r.ruleId)">
                  <template #trigger>
                    <NButton size="tiny" quaternary type="error">删除</NButton>
                  </template>
                  确认删除规则 {{ r.ruleCode }}？
                </NPopconfirm>
              </div>
            </li>
            <NEmpty v-if="!loading && rules.length === 0" description="暂无匹配的规则" class="py-40px" />
          </ul>
        </NScrollbar>
      </NSpin>
    </section>

    <!-- 右侧：规则试运行 -->
    <section class="dict-subpanel min-w-0 overflow-hidden lg:col-span-5">
      <div class="dict-subpanel-head">
        <span class="text-13px text-slate-800 font-600 dark:text-slate-100">规则试运行</span>
        <span class="dict-muted text-12px">输入样例值，查看归一化结果与生成的加工语句</span>
      </div>

      <div class="flex-col-stretch gap-12px p-14px">
        <NForm label-placement="top" size="small" :show-feedback="false">
          <div class="grid grid-cols-2 gap-x-10px gap-y-10px">
            <NFormItem label="归一化方式">
              <NSelect
                v-model:value="sandboxForm.normRuleType"
                :options="NORM_RULE_OPTIONS"
                @update:value="applyNormPreset"
              />
            </NFormItem>
            <NFormItem label="目标数据库">
              <NSelect v-model:value="sandboxForm.dialect" :options="DIALECT_OPTIONS" />
            </NFormItem>
            <NFormItem label="关联数据元">
              <NSelect v-model:value="sandboxForm.deId" :options="deSelectOptions" clearable filterable />
            </NFormItem>
            <NFormItem label="数据元内部标识">
              <NInput v-model:value="sandboxForm.internalId" class="font-mono" />
            </NFormItem>
            <NFormItem label="样例原值" class="col-span-2">
              <NInputGroup>
                <NInput v-model:value="sandboxForm.rawValue" class="font-mono" @keyup.enter="handleRunSandbox" />
                <NButton type="primary" :loading="sandboxRunning" @click="handleRunSandbox">
                  <template #icon>
                    <icon-carbon-play />
                  </template>
                  试运行
                </NButton>
              </NInputGroup>
            </NFormItem>
          </div>
        </NForm>

        <template v-if="sandboxResp">
          <div class="dict-modal-group grid grid-cols-2 gap-10px !pb-12px">
            <div class="min-w-0">
              <div class="dict-muted text-12px">归一化结果</div>
              <div class="mt-2px break-all text-13px text-emerald-700 font-600 font-mono dark:text-emerald-400">
                {{ sandboxResp.normalizedValue || '-' }}
              </div>
            </div>
            <div class="min-w-0">
              <div class="dict-muted text-12px">归一化倒序编码</div>
              <div class="mt-2px break-all text-13px text-amber-700 font-600 font-mono dark:text-amber-400">
                {{ sandboxResp.reversedNormCode || '-' }}
              </div>
            </div>
          </div>

          <div v-if="sandboxResp.sandboxResult">
            <div class="mb-6px flex flex-wrap items-center justify-between gap-6px text-12px">
              <span class="text-slate-800 font-600 dark:text-slate-100">执行步骤</span>
              <span class="dict-muted inline-flex items-center gap-4px">
                <span
                  class="h-6px w-6px rounded-full"
                  :class="sandboxResp.sandboxResult.validatePassed ? 'bg-emerald-500' : 'bg-red-500'"
                />
                {{ sandboxResp.sandboxResult.validatePassed ? '校验通过' : '校验未通过' }}
                · 脱敏后 {{ sandboxResp.sandboxResult.maskedValue }}
              </span>
            </div>
            <ol class="m-0 flex-col-stretch gap-4px p-0">
              <li
                v-for="t in sandboxResp.sandboxResult.traces"
                :key="t.stepIndex"
                class="list-none border border-slate-200 rounded-8px px-10px py-6px text-12px dark:border-white/10"
              >
                <div class="flex flex-wrap items-center gap-6px">
                  <span class="dict-muted tabular-nums">{{ t.stepIndex }}</span>
                  <span class="text-slate-800 font-mono dark:text-slate-100">{{ t.ruleCode }}</span>
                  <span class="dict-muted">→</span>
                  <span class="break-all text-primary font-mono">{{ t.outputValue }}</span>
                </div>
                <div v-if="t.note" class="dict-muted mt-2px">{{ t.note }}</div>
              </li>
            </ol>
          </div>

          <div v-if="sandboxResp.compiledChain">
            <div class="mb-6px text-12px text-slate-800 font-600 dark:text-slate-100">
              生成的加工语句 · {{ dialectLabel(sandboxResp.compiledChain.dialect) }}
            </div>
            <pre class="dict-code-block max-h-280px">{{ sandboxResp.compiledChain.compiledSelectSql }}</pre>
          </div>
        </template>
      </div>
    </section>

    <!-- 注册/编辑规则弹窗 -->
    <NModal
      v-model:show="modalShow"
      preset="card"
      :title="form.ruleId ? '编辑清洗规则' : '注册清洗规则'"
      class="!w-720px"
    >
      <NForm label-placement="top" size="small" :show-feedback="false">
        <div class="flex-col-stretch gap-12px">
          <div class="grid grid-cols-2 gap-10px">
            <NFormItem label="规则编码" required>
              <NInput v-model:value="form.ruleCode" placeholder="如 UDF_GA_STD_ADDRESS" class="font-mono" />
            </NFormItem>
            <NFormItem label="规则名称" required>
              <NInput v-model:value="form.ruleName" />
            </NFormItem>
            <NFormItem label="规则分类">
              <NSelect v-model:value="form.ruleCategory" :options="ruleCategoryOptions" />
            </NFormItem>
            <NFormItem label="实现方式">
              <NSelect v-model:value="form.implType" :options="implTypeOptions" />
            </NFormItem>
          </div>

          <div class="dict-modal-group">
            <div class="mb-8px text-12px text-slate-800 font-600 dark:text-slate-100">各数据库调用表达式</div>
            <div class="dict-muted mb-10px text-12px">用 ${col} 代表待处理的列，未填写的数据库不可使用该规则。</div>
            <div class="grid grid-cols-2 gap-10px pb-6px">
              <NFormItem label="Apache Doris">
                <NInput v-model:value="form.dorisExpr" placeholder="如 ga_udf.std_addr(${col})" class="font-mono" />
              </NFormItem>
              <NFormItem label="PostgreSQL 16">
                <NInput v-model:value="form.postgresExpr" placeholder="如 ga_std_addr(${col})" class="font-mono" />
              </NFormItem>
              <NFormItem label="达梦 DM8">
                <NInput v-model:value="form.dm8Expr" class="font-mono" />
              </NFormItem>
              <NFormItem label="Spark SQL">
                <NInput v-model:value="form.sparkExpr" class="font-mono" />
              </NFormItem>
            </div>
          </div>

          <div class="grid grid-cols-2 gap-10px">
            <NFormItem label="函数签名">
              <NInput v-model:value="form.funcSignature" class="font-mono" />
            </NFormItem>
            <NFormItem label="函数包地址">
              <NInput v-model:value="form.jarUri" placeholder="如 hdfs:///tianshu/udf/xxx.jar" />
            </NFormItem>
            <NFormItem label="示例输入">
              <NInput v-model:value="form.sampleInput" />
            </NFormItem>
            <NFormItem label="预期输出">
              <NInput v-model:value="form.sampleOutput" />
            </NFormItem>
            <NFormItem label="规则说明" class="col-span-2">
              <NInput v-model:value="form.description" type="textarea" :rows="2" />
            </NFormItem>
          </div>
        </div>
      </NForm>
      <template #footer>
        <div class="flex justify-end gap-8px">
          <NButton size="small" @click="modalShow = false">取消</NButton>
          <NButton size="small" type="primary" :loading="saving" @click="handleSaveRule">保存</NButton>
        </div>
      </template>
    </NModal>
  </div>
</template>
