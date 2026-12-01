<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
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

defineExpose({ reload: loadAll });

onMounted(async () => {
  await loadAll();
  await handleRunSandbox();
});
</script>

<template>
  <div class="grid grid-cols-1 gap-12px lg:grid-cols-12">
    <!-- 左侧：规则与多引擎 UDF 注册中心 -->
    <NCard size="small" title="治理算子与多引擎 UDF 注册中心（支持数据元绑定2引用）" class="lg:col-span-7">
      <template v-if="canEditRule" #header-extra>
        <NButton size="small" type="primary" @click="openCreateRule">注册自定义清洗规则 / UDF</NButton>
      </template>

      <div class="mb-10px flex gap-8px">
        <NInput
          v-model:value="keyword"
          size="small"
          clearable
          placeholder="搜索规则编码/名称..."
          class="w-220px"
          @keyup.enter="loadAll"
        />
        <NSelect
          v-model:value="categoryFilter"
          size="small"
          clearable
          placeholder="规则分类"
          :options="RULE_CATEGORY_OPTIONS"
          class="w-180px"
          @update:value="loadAll"
        />
        <NButton size="small" @click="loadAll">查询</NButton>
      </div>

      <NSpin :show="loading">
        <div class="max-h-560px overflow-y-auto flex-col gap-8px">
          <div
            v-for="r in rules"
            :key="String(r.ruleId)"
            class="rounded-6px border border-slate-200 p-10px dark:border-slate-700"
          >
            <div class="flex items-start justify-between gap-8px">
              <div>
                <div class="flex flex-wrap items-center gap-6px">
                  <span class="font-mono font-semibold text-primary text-13px">{{ r.ruleCode }}</span>
                  <span class="font-semibold text-13px">{{ r.ruleName }}</span>
                  <NTag size="tiny" type="info">{{ r.ruleCategory }}</NTag>
                  <NTag size="tiny" :type="r.implType === 'ENGINE_UDF' ? 'warning' : 'success'">{{ r.implType }}</NTag>
                  <NTag v-if="r.isBuiltin === '1'" size="tiny" :bordered="false">系统预置</NTag>
                </div>
                <div class="mt-4px text-12px text-slate-500">{{ r.description || '-' }}</div>
                <div v-if="r.funcSignature" class="mt-2px font-mono text-11px text-slate-400">
                  签名：{{ r.funcSignature }}
                  <span v-if="r.jarUri">· JAR: {{ r.jarUri }}</span>
                </div>
                <div v-if="r.dialectImplJson" class="mt-4px flex flex-wrap gap-4px">
                  <NTag
                    v-for="d in Object.keys(r.dialectImplJson)"
                    :key="d"
                    size="tiny"
                    :bordered="false"
                    class="font-mono"
                  >
                    {{ d }}
                  </NTag>
                </div>
              </div>
              <NSpace v-if="canEditRule || (r.isBuiltin !== '1' && canRemoveRule)" size="small">
                <NButton v-if="canEditRule" size="tiny" quaternary type="primary" @click="openEditRule(r)">
                  编辑
                </NButton>
                <NPopconfirm v-if="r.isBuiltin !== '1' && canRemoveRule" @positive-click="handleDeleteRule(r.ruleId)">
                  <template #trigger>
                    <NButton size="tiny" quaternary type="error">删</NButton>
                  </template>
                  确认删除自定义规则/UDF {{ r.ruleCode }}？
                </NPopconfirm>
              </NSpace>
            </div>
          </div>
        </div>
      </NSpin>
    </NCard>

    <!-- 右侧：GA/DSJ 201 归一化 & 数据元规则链多方言编译沙盒 -->
    <NCard size="small" title="GA/DSJ 201 归一化与规则链多方言实时沙盒" class="lg:col-span-5">
      <div class="flex-col gap-10px">
        <div class="grid grid-cols-2 gap-8px">
          <NFormItem label="201 归一化算子" :show-feedback="false">
            <NSelect
              v-model:value="sandboxForm.normRuleType"
              :options="NORM_RULE_OPTIONS"
              size="small"
              @update:value="applyNormPreset"
            />
          </NFormItem>
          <NFormItem label="倒序编码测试 (DE内部标识)" :show-feedback="false">
            <NInput v-model:value="sandboxForm.internalId" size="small" class="font-mono" />
          </NFormItem>
          <NFormItem label="测试关联数据元规则链" :show-feedback="false">
            <NSelect
              v-model:value="sandboxForm.deId"
              :options="dataElements.map(d => ({ label: `${d.internalId} · ${d.cnName}`, value: d.deId }))"
              clearable
              filterable
              size="small"
            />
          </NFormItem>
          <NFormItem label="目标编译方言" :show-feedback="false">
            <NSelect v-model:value="sandboxForm.dialect" :options="DIALECT_OPTIONS" size="small" />
          </NFormItem>
          <NFormItem label="测试输入原值" class="col-span-2" :show-feedback="false">
            <NInputGroup>
              <NInput v-model:value="sandboxForm.rawValue" size="small" />
              <NButton size="small" type="primary" :loading="sandboxRunning" @click="handleRunSandbox">
                立即试跑编译
              </NButton>
            </NInputGroup>
          </NFormItem>
        </div>

        <template v-if="sandboxResp">
          <div class="grid grid-cols-2 gap-8px rounded bg-slate-50 p-10px text-12px dark:bg-slate-800/70">
            <div>
              <div class="text-slate-400">201 归一化输出（原值须同步保留）</div>
              <div class="mt-2px font-mono font-semibold text-emerald-600">
                {{ sandboxResp.normalizedValue || '-' }}
              </div>
            </div>
            <div>
              <div class="text-slate-400">201 归一化倒序编码</div>
              <div class="mt-2px font-mono font-semibold text-amber-600">{{ sandboxResp.reversedNormCode || '-' }}</div>
            </div>
          </div>

          <div v-if="sandboxResp.sandboxResult">
            <div class="mb-4px flex items-center justify-between text-12px">
              <span class="font-semibold">数据元规则链逐步骤执行轨迹</span>
              <NTag size="tiny" :type="sandboxResp.sandboxResult.validatePassed ? 'success' : 'error'">
                终态: {{ sandboxResp.sandboxResult.finalFlag }} · 脱敏: {{ sandboxResp.sandboxResult.maskedValue }}
              </NTag>
            </div>
            <div class="flex-col gap-4px">
              <div
                v-for="t in sandboxResp.sandboxResult.traces"
                :key="t.stepIndex"
                class="rounded border border-slate-200 px-8px py-4px text-11px dark:border-slate-700"
              >
                <span class="font-mono font-semibold">#{{ t.stepIndex }} [{{ t.stage }}] {{ t.ruleCode }}</span>
                <span class="mx-6px text-slate-400">→</span>
                <span class="font-mono text-primary">{{ t.outputValue }}</span>
                <div class="text-slate-400">{{ t.note }}</div>
              </div>
            </div>
          </div>

          <div v-if="sandboxResp.compiledChain">
            <div class="mb-4px font-semibold text-12px">
              多方言加工 SQL 编译输出（{{ sandboxResp.compiledChain.dialect.toUpperCase() }}）
            </div>
            <pre class="max-h-260px overflow-auto rounded bg-slate-900 p-10px font-mono text-11px text-emerald-300">{{
              sandboxResp.compiledChain.compiledSelectSql
            }}</pre>
          </div>
        </template>
      </div>
    </NCard>

    <!-- 注册/编辑 UDF 弹窗 -->
    <NModal v-model:show="modalShow" preset="card" title="注册清洗规则 / 多引擎自定义 UDF" class="w-720px">
      <div class="grid grid-cols-2 gap-10px">
        <NFormItem label="规则唯一编码" required :show-feedback="false">
          <NInput v-model:value="form.ruleCode" placeholder="如 UDF_GA_STD_ADDRESS" size="small" />
        </NFormItem>
        <NFormItem label="展示名称" required :show-feedback="false">
          <NInput v-model:value="form.ruleName" size="small" />
        </NFormItem>
        <NFormItem label="规则分类" :show-feedback="false">
          <NSelect v-model:value="form.ruleCategory" :options="RULE_CATEGORY_OPTIONS" size="small" />
        </NFormItem>
        <NFormItem label="实现形态" :show-feedback="false">
          <NSelect v-model:value="form.implType" :options="IMPL_TYPE_OPTIONS" size="small" />
        </NFormItem>
        <NFormItem label="Apache Doris 表达式/UDF 调用" class="col-span-2" :show-feedback="false">
          <NInput
            v-model:value="form.dorisExpr"
            placeholder="使用 ${col} 占位，如 ga_udf.std_addr(${col})"
            size="small"
            class="font-mono"
          />
        </NFormItem>
        <NFormItem label="PostgreSQL 16 表达式/UDF 调用" class="col-span-2" :show-feedback="false">
          <NInput
            v-model:value="form.postgresExpr"
            placeholder="如 ga_std_addr(${col})"
            size="small"
            class="font-mono"
          />
        </NFormItem>
        <NFormItem label="达梦 DM8 表达式/UDF 调用" :show-feedback="false">
          <NInput v-model:value="form.dm8Expr" size="small" class="font-mono" />
        </NFormItem>
        <NFormItem label="Spark SQL 表达式/UDF 调用" :show-feedback="false">
          <NInput v-model:value="form.sparkExpr" size="small" class="font-mono" />
        </NFormItem>
        <NFormItem label="UDF 函数签名" :show-feedback="false">
          <NInput v-model:value="form.funcSignature" size="small" class="font-mono" />
        </NFormItem>
        <NFormItem label="UDF JAR / 插件地址" :show-feedback="false">
          <NInput v-model:value="form.jarUri" placeholder="如 hdfs:///tianshu/udf/xxx.jar" size="small" />
        </NFormItem>
        <NFormItem label="沙盒示例输入" :show-feedback="false">
          <NInput v-model:value="form.sampleInput" size="small" />
        </NFormItem>
        <NFormItem label="沙盒预期输出" :show-feedback="false">
          <NInput v-model:value="form.sampleOutput" size="small" />
        </NFormItem>
        <NFormItem label="规则说明" class="col-span-2" :show-feedback="false">
          <NInput v-model:value="form.description" type="textarea" :rows="2" size="small" />
        </NFormItem>
      </div>
      <template #footer>
        <NSpace justify="end">
          <NButton size="small" @click="modalShow = false">取消</NButton>
          <NButton size="small" type="primary" :loading="saving" @click="handleSaveRule">保存规则/UDF</NButton>
        </NSpace>
      </template>
    </NModal>
  </div>
</template>
