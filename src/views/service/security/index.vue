<script setup lang="ts">
import { computed, h, onMounted, reactive, ref } from 'vue';
import {
  NAlert,
  NButton,
  NDataTable,
  NDatePicker,
  NDrawer,
  NDrawerContent,
  NEmpty,
  NForm,
  NFormItem,
  NGi,
  NGrid,
  NInput,
  NModal,
  NPopconfirm,
  NSelect,
  NSpace,
  NSwitch,
  NTabPane,
  NTabs,
  NTag,
  useMessage
} from 'naive-ui';
import type { DataTableColumns } from 'naive-ui';
import {
  fetchDeleteMaskAlgorithm,
  fetchDeleteSecurityPolicy,
  fetchGetActiveConsumerOptions,
  fetchGetApiServiceList,
  fetchGetMaskAlgorithms,
  fetchGetSecurityPolicies,
  fetchPreviewMaskAlgorithm,
  fetchSaveMaskAlgorithm,
  fetchSaveSecurityPolicy,
  fetchSimulateSecurityPolicy,
  fetchToggleSecurityPolicy
} from '@/service/api/data-service';

defineOptions({ name: 'ServiceSecurity' });

const message = useMessage();

const activeTab = ref<'ACCESS' | 'DATA_MASK' | 'ROW_FILTER' | 'ALGORITHMS'>('DATA_MASK');

// ==================== 数据集 ====================
const policiesLoading = ref(false);
const policies = ref<Api.DataService.SecPolicy[]>([]);
const algorithmsLoading = ref(false);
const algorithms = ref<Api.DataService.MaskAlgorithm[]>([]);
const allServices = ref<Api.DataService.ApiService[]>([]);
const activeConsumers = ref<Api.DataService.AppCredential[]>([]);

const filteredPolicies = computed(() => policies.value.filter(p => p.policyType === activeTab.value));

const maskAlgOptions = computed(() =>
  algorithms.value.map(a => ({
    label: a.algCode === 'PLAINTEXT' ? `${a.algName} [明文白名单]` : `${a.algName} (${a.algCode})`,
    value: a.algCode
  }))
);

const serviceOptions = computed(() =>
  allServices.value.map(s => ({
    label: `${s.serviceName} (${s.serviceBsf})`,
    value: s.serviceId as CommonType.IdType
  }))
);

const consumerOptions = computed(() =>
  activeConsumers.value.map(c => ({
    label: `${c.appName} (${c.appCode})`,
    value: c.appId as CommonType.IdType
  }))
);

const spiTypeOptions = [
  { label: '明文放行 (PLAINTEXT)', value: 'PLAINTEXT' },
  { label: '保留首尾遮罩 (KEEP_FIRST_N_LAST_M)', value: 'KEEP_FIRST_N_LAST_M' },
  { label: '区间位置遮罩 (MASK_FROM_X_TO_Y)', value: 'MASK_FROM_X_TO_Y' },
  { label: '特定字符前遮罩 (MASK_BEFORE_CHAR)', value: 'MASK_BEFORE_CHAR' },
  { label: '特定字符后遮罩 (MASK_AFTER_CHAR)', value: 'MASK_AFTER_CHAR' },
  { label: '正则分组替换 (REGEX_REPLACE)', value: 'REGEX_REPLACE' },
  { label: '国密 SM3 加盐摘要 (SM3_SALTED)', value: 'SM3_SALTED' },
  { label: '国密 SM4 对称加密 (SM4_ENCRYPT)', value: 'SM4_ENCRYPT' },
  { label: '中文姓名遮罩 (CHINESE_NAME)', value: 'CHINESE_NAME' },
  { label: '日期泛化截断 (DATE_TRUNCATE)', value: 'DATE_TRUNCATE' },
  { label: '敏感列置空 (NULLIFY)', value: 'NULLIFY' },
  { label: '固定常量替换 (FIXED_VALUE)', value: 'FIXED_VALUE' }
];

const scopeOptions = [
  { label: '分类分级标签驱动（推荐）', value: 'TAG' },
  { label: '指定物理库表列', value: 'RESOURCE' },
  { label: '指定数据服务', value: 'SERVICE' },
  { label: '全局生效', value: 'GLOBAL' }
];

// ==================== 策略编辑抽屉 ====================
const policyDrawerVisible = ref(false);
const policySaving = ref(false);
const policyForm = ref<Api.DataService.SecPolicy>({
  policyName: '',
  policyType: 'DATA_MASK',
  priority: 0,
  matchScope: 'TAG',
  resourceMatcherJson: '{"fieldCategories":["01","08"]}',
  sceneCodes: 'DATA_SERVICE,ASSET_PREVIEW,BATCH_EXPORT',
  denyAllElse: '0',
  enabled: '1',
  items: []
});

// ==================== 脱敏算子弹窗 & 实时预览 ====================
const algModalVisible = ref(false);
const algSaving = ref(false);
const algPreviewOut = ref('');
const algForm = ref<Api.DataService.MaskAlgorithm>({
  algCode: '',
  algName: '',
  spiType: 'KEEP_FIRST_N_LAST_M',
  paramsJson: '{"firstN":3,"lastM":4,"replaceChar":"*"}',
  sampleInput: '13812345678',
  enabled: '1'
});

// ==================== 标志性交互元素：在线安全裁决追踪沙箱 ====================
const sandboxVisible = ref(false);
const simulating = ref(false);
const simForm = reactive({
  serviceId: null as CommonType.IdType | null,
  appId: null as CommonType.IdType | null,
  deptCode: '430100',
  maxSensitivityLevel: '05',
  whereColsText: 'wx_id',
  sampleRowText:
    '{\n  "wx_id": "wxid_demo_9021",\n  "id_card": "430102199001011234",\n  "mobile": "13812345678",\n  "person_name": "张伟强"\n}'
});
const simResult = ref<Api.DataService.PolicySimulateResult | null>(null);

const simDiffRows = computed(() => {
  if (!simResult.value) return [];
  const before = simResult.value.beforeRow || {};
  const after = simResult.value.afterRow || {};
  const pruned = new Set((simResult.value.decision?.prunedColumns || []).map(c => c.toLowerCase()));
  const masks = simResult.value.decision?.columnMaskAlgorithms || {};
  return Object.keys(before).map(col => {
    const lower = col.toLowerCase();
    const isPruned = pruned.has(lower);
    const alg = masks[lower] || '';
    const status = simResult.value?.rowHiddenBySensitivity
      ? '整行敏感隐藏'
      : isPruned
        ? '推导/权限裁剪'
        : alg === 'PLAINTEXT'
          ? '白名单明文放行'
          : alg
            ? `动态脱敏 (${alg})`
            : '原样放行';
    return {
      column: col,
      beforeVal: before[col] === null || before[col] === undefined ? 'NULL' : String(before[col]),
      afterVal:
        simResult.value?.rowHiddenBySensitivity || isPruned
          ? '—（不输出）'
          : after[col] === null || after[col] === undefined
            ? 'NULL'
            : String(after[col]),
      status
    };
  });
});

async function loadAll() {
  policiesLoading.value = true;
  algorithmsLoading.value = true;
  try {
    const [polRes, algRes, svcRes, consRes] = await Promise.all([
      fetchGetSecurityPolicies(),
      fetchGetMaskAlgorithms(),
      fetchGetApiServiceList({ pageNum: 1, pageSize: 100 }),
      fetchGetActiveConsumerOptions()
    ]);
    if (!polRes.error && polRes.data) policies.value = polRes.data;
    if (!algRes.error && algRes.data) algorithms.value = algRes.data;
    if (!svcRes.error && svcRes.data) allServices.value = svcRes.data.rows || [];
    if (!consRes.error && consRes.data) activeConsumers.value = consRes.data;
  } finally {
    policiesLoading.value = false;
    algorithmsLoading.value = false;
  }
}

function openCreatePolicy() {
  const pType = activeTab.value === 'ALGORITHMS' ? 'DATA_MASK' : activeTab.value;
  const defaultEffect = pType === 'DATA_MASK' ? 'MASK' : pType === 'ROW_FILTER' ? 'ROW_FILTER' : 'ALLOW';
  policyForm.value = {
    policyName: '',
    policyType: pType,
    priority: 0,
    matchScope: 'TAG',
    resourceMatcherJson: pType === 'DATA_MASK' ? '{"fieldCategories":["01","08"]}' : '{"tableNames":["*"]}',
    sceneCodes: 'DATA_SERVICE,ASSET_PREVIEW,BATCH_EXPORT',
    denyAllElse: '0',
    validFrom: null,
    validTo: null,
    enabled: '1',
    items: [
      {
        effect: defaultEffect,
        subjectsJson: '["public"]',
        actionsJson: '["INVOKE","SELECT"]',
        conditionSpel: '',
        maskAlgCode: pType === 'DATA_MASK' ? 'ID_CARD_MASK' : '',
        rowFilterTemplate: pType === 'ROW_FILTER' ? 'dept_code = #{subject.deptCode}' : '',
        sortOrder: 10
      }
    ]
  };
  policyDrawerVisible.value = true;
}

function openEditPolicy(row: Api.DataService.SecPolicy) {
  policyForm.value = {
    ...row,
    items: (row.items || []).map(i => ({ ...i }))
  };
  policyDrawerVisible.value = true;
}

function addPolicyItem() {
  const pType = policyForm.value.policyType;
  const defaultEffect = pType === 'DATA_MASK' ? 'MASK' : pType === 'ROW_FILTER' ? 'ROW_FILTER' : 'ALLOW';
  if (!policyForm.value.items) policyForm.value.items = [];
  policyForm.value.items.push({
    effect: defaultEffect,
    subjectsJson: '["public"]',
    actionsJson: '["INVOKE"]',
    conditionSpel: '',
    maskAlgCode: pType === 'DATA_MASK' ? 'PLAINTEXT' : '',
    rowFilterTemplate: pType === 'ROW_FILTER' ? 'dept_code = #{subject.deptCode}' : '',
    sortOrder: (policyForm.value.items.length + 1) * 10
  });
}

async function handleSavePolicy() {
  if (!policyForm.value.policyName?.trim()) {
    message.warning('请输入安全策略名称');
    return;
  }
  if (policyForm.value.validFrom && policyForm.value.validTo && policyForm.value.validFrom > policyForm.value.validTo) {
    message.warning('策略生效开始时间不能晚于结束时间');
    return;
  }
  policySaving.value = true;
  try {
    const { error } = await fetchSaveSecurityPolicy(policyForm.value);
    if (!error) {
      policyDrawerVisible.value = false;
      message.success('安全策略已保存并即时刷新内存引擎缓存');
      await loadAll();
    }
  } finally {
    policySaving.value = false;
  }
}

async function handleTogglePolicy(row: Api.DataService.SecPolicy, val: boolean) {
  if (!row.policyId) return;
  const { error } = await fetchToggleSecurityPolicy(row.policyId, val ? '1' : '0');
  if (!error) {
    row.enabled = val ? '1' : '0';
    message.success(val ? '策略已启用' : '策略已停用');
  }
}

async function handleDeletePolicy(row: Api.DataService.SecPolicy) {
  if (!row.policyId) return;
  const { error } = await fetchDeleteSecurityPolicy(row.policyId);
  if (!error) {
    message.success('安全策略已删除');
    await loadAll();
  }
}

const policyColumns: DataTableColumns<Api.DataService.SecPolicy> = [
  {
    title: '策略名称 / 优先级',
    key: 'policyName',
    minWidth: 200,
    render: r =>
      h('div', {}, [
        h('div', { class: 'flex items-center gap-6px' }, [
          h('span', { class: 'font-600 text-13.5px text-[#1d1d1f] dark:text-[#f5f5f7]' }, r.policyName),
          r.priority === 1
            ? h(NTag, { size: 'tiny', bordered: false, type: 'warning' }, () => '覆盖优先')
            : h(NTag, { size: 'tiny', bordered: false }, () => '常规')
        ]),
        h('div', { class: 'mt-2px font-mono text-11px text-[#6e6e73]' }, r.policyCode || '')
      ])
  },
  {
    title: '匹配维度与目标范围',
    key: 'resourceMatcherJson',
    minWidth: 230,
    render: r =>
      h('div', {}, [
        h('div', { class: 'flex flex-wrap items-center gap-4px' }, [
          h(NTag, { size: 'tiny', bordered: false, type: 'info' }, () => {
            const s = scopeOptions.find(o => o.value === r.matchScope);
            return s ? s.label : r.matchScope;
          }),
          r.validFrom || r.validTo
            ? h(NTag, { size: 'tiny', bordered: false, type: 'warning' }, () => '限时生效')
            : null
        ]),
        h(
          'div',
          { class: 'mt-3px truncate font-mono text-11.5px text-[#6e6e73] dark:text-[#a1a1a6]' },
          r.resourceMatcherJson
        ),
        r.validFrom || r.validTo
          ? h(
              'div',
              { class: 'mt-2px font-mono text-11px text-amber-700 dark:text-amber-300' },
              `有效期：${r.validFrom || '即时'} ~ ${r.validTo || '长期'}`
            )
          : null
      ])
  },
  {
    title: '规则条目数',
    key: 'items',
    width: 100,
    align: 'right',
    render: r => h('span', { class: 'tabular-nums font-600' }, `${r.items?.length || 0} 条`)
  },
  {
    title: '启用状态',
    key: 'enabled',
    width: 90,
    render: r =>
      h(NSwitch, {
        size: 'small',
        value: r.enabled === '1',
        onUpdateValue: v => handleTogglePolicy(r, v)
      })
  },
  {
    title: '操作',
    key: 'actions',
    width: 140,
    render: r =>
      h(NSpace, { size: 6 }, () => [
        h(NButton, { size: 'tiny', secondary: true, onClick: () => openEditPolicy(r) }, () => '编辑'),
        h(
          NPopconfirm,
          { onPositiveClick: () => handleDeletePolicy(r) },
          {
            trigger: () => h(NButton, { size: 'tiny', quaternary: true, type: 'error' }, () => '删除'),
            default: () => '确认删除该安全策略？'
          }
        )
      ])
  }
];

// ==================== 脱敏算子 ====================
function openCreateAlg() {
  algForm.value = {
    algCode: '',
    algName: '',
    spiType: 'KEEP_FIRST_N_LAST_M',
    paramsJson: '{"firstN":3,"lastM":4,"replaceChar":"*"}',
    sampleInput: '13812345678',
    enabled: '1'
  };
  algPreviewOut.value = '';
  algModalVisible.value = true;
}

async function handlePreviewAlg() {
  const { data, error } = await fetchPreviewMaskAlgorithm({
    spiType: algForm.value.spiType,
    paramsJson: algForm.value.paramsJson || '{}',
    sampleInput: algForm.value.sampleInput || ''
  });
  if (!error && data) {
    algPreviewOut.value = data.output;
  }
}

async function handleSaveAlg() {
  if (!algForm.value.algCode || !algForm.value.algName) {
    message.warning('请填写算法编码与名称');
    return;
  }
  algSaving.value = true;
  try {
    const { error } = await fetchSaveMaskAlgorithm(algForm.value);
    if (!error) {
      algModalVisible.value = false;
      message.success('脱敏算法已保存');
      await loadAll();
    }
  } finally {
    algSaving.value = false;
  }
}

async function handleDeleteAlg(row: Api.DataService.MaskAlgorithm) {
  if (!row.algId) return;
  const { error } = await fetchDeleteMaskAlgorithm(row.algId);
  if (!error) {
    message.success('已删除自定义脱敏算法');
    await loadAll();
  }
}

const algColumns: DataTableColumns<Api.DataService.MaskAlgorithm> = [
  {
    title: '算法名称 / 编码',
    key: 'algName',
    minWidth: 190,
    render: r =>
      h('div', {}, [
        h('div', { class: 'flex items-center gap-6px' }, [
          h('span', { class: 'font-600 text-13px' }, r.algName),
          r.isBuiltin === '1' ? h(NTag, { size: 'tiny', bordered: false, type: 'info' }, () => '内置') : null
        ]),
        h('div', { class: 'font-mono text-11px text-[#6e6e73]' }, r.algCode)
      ])
  },
  {
    title: '底层算子 SPI',
    key: 'spiType',
    width: 170,
    render: r => h('span', { class: 'font-mono text-12px' }, r.spiType)
  },
  {
    title: '明文 → 脱敏样例对照',
    key: 'sampleOutput',
    minWidth: 260,
    render: r =>
      h('div', { class: 'font-mono text-12px' }, [
        h('span', { class: 'text-[#6e6e73]' }, r.sampleInput || '—'),
        h('span', { class: 'mx-6px text-[#0071e3]' }, '→'),
        h('span', { class: 'font-600 text-amber-700 dark:text-amber-300' }, r.sampleOutput || '—')
      ])
  },
  {
    title: '操作',
    key: 'actions',
    width: 120,
    render: r =>
      r.isBuiltin === '1'
        ? h('span', { class: 'text-12px text-[#6e6e73]' }, '系统内置')
        : h(
            NPopconfirm,
            { onPositiveClick: () => handleDeleteAlg(r) },
            {
              trigger: () => h(NButton, { size: 'tiny', quaternary: true, type: 'error' }, () => '删除'),
              default: () => '确认删除该自定义脱敏算法？'
            }
          )
  }
];

// ==================== 在线安全裁决追踪沙箱 ====================
function openSandbox() {
  if (!simForm.serviceId && allServices.value.length) {
    simForm.serviceId = allServices.value[0].serviceId ?? null;
  }
  sandboxVisible.value = true;
}

async function runSimulation() {
  if (!simForm.serviceId) {
    message.warning('请选择目标数据服务');
    return;
  }
  let sampleRow: Record<string, any> = {};
  try {
    sampleRow = simForm.sampleRowText.trim() ? JSON.parse(simForm.sampleRowText) : {};
  } catch {
    message.error('样例数据行必须是合法 JSON');
    return;
  }
  simulating.value = true;
  try {
    const whereCols = simForm.whereColsText
      .split(/[,，\s]+/)
      .map(s => s.trim())
      .filter(Boolean);
    const { data, error } = await fetchSimulateSecurityPolicy({
      serviceId: simForm.serviceId,
      appId: simForm.appId,
      deptCode: simForm.deptCode,
      maxSensitivityLevel: simForm.maxSensitivityLevel,
      whereColumns: whereCols,
      sampleRow
    });
    if (!error && data) {
      simResult.value = data;
    }
  } finally {
    simulating.value = false;
  }
}

onMounted(loadAll);
</script>

<template>
  <div class="flex h-full flex-col gap-12px bg-[#f5f5f7] p-16px dark:bg-[#141416]">
    <!-- 顶部静谧工具栏 -->
    <div
      class="flex flex-wrap items-center justify-between gap-12px rounded-14px border border-black/[0.06] bg-white/85 px-18px py-12px backdrop-blur-md dark:border-white/[0.08] dark:bg-[#1c1c1e]/85"
    >
      <div>
        <div class="text-17px font-600 tracking-[-0.01em] text-[#1d1d1f] dark:text-[#f5f5f7]">安全策略与脱敏</div>
        <div class="text-12px text-[#6e6e73] dark:text-[#a1a1a6]">
          分类分级标签驱动 ABAC · 时效明文白名单 · 参数化行级过滤 · 18 条有向推导阻断
        </div>
      </div>
      <div class="flex gap-8px">
        <NButton size="small" secondary type="info" @click="openSandbox">安全裁决追踪沙箱</NButton>
        <NButton v-if="activeTab === 'ALGORITHMS'" size="small" type="primary" @click="openCreateAlg">
          新建脱敏算子
        </NButton>
        <NButton v-else size="small" type="primary" @click="openCreatePolicy">新建安全策略</NButton>
      </div>
    </div>

    <div
      class="flex min-h-0 flex-1 flex-col rounded-14px border border-black/[0.06] bg-white p-16px dark:border-white/[0.08] dark:bg-[#1c1c1e]"
    >
      <NTabs v-model:value="activeTab" type="segment" size="small">
        <NTabPane name="DATA_MASK" tab="动态脱敏与白名单">
          <div class="my-10px text-12px text-[#6e6e73] dark:text-[#a1a1a6]">
            提示：通过配置「覆盖优先 (priority=1)」+「明文放行
            (PLAINTEXT)」及起止时间窗，即可统一实现专案临时脱敏白名单。
          </div>
          <NDataTable
            size="small"
            :bordered="false"
            :loading="policiesLoading"
            :columns="policyColumns"
            :data="filteredPolicies"
          />
        </NTabPane>
        <NTabPane name="ACCESS" tab="访问控制策略">
          <div class="my-10px text-12px text-[#6e6e73] dark:text-[#a1a1a6]">
            遵循「覆盖优先 &gt; 常规、显式拒绝 &gt; 允许、例外项豁免」裁决序，与消费应用授权台账联合生效。
          </div>
          <NDataTable
            size="small"
            :bordered="false"
            :loading="policiesLoading"
            :columns="policyColumns"
            :data="filteredPolicies"
          />
        </NTabPane>
        <NTabPane name="ROW_FILTER" tab="行级过滤策略">
          <div class="my-10px text-12px text-[#6e6e73] dark:text-[#a1a1a6]">
            参数化谓词模板（如
            <code class="font-mono">dept_code = &#35;{subject.deptCode}</code>
            ）在数据库查询阶段自动下推，严禁字符串拼接。
          </div>
          <NDataTable
            size="small"
            :bordered="false"
            :loading="policiesLoading"
            :columns="policyColumns"
            :data="filteredPolicies"
          />
        </NTabPane>
        <NTabPane name="ALGORITHMS" tab="可插拔脱敏算子库">
          <div class="my-10px text-12px text-[#6e6e73] dark:text-[#a1a1a6]">
            内置 12 种政法高频脱敏算子（含国密 SM3 加盐摘要、SM4 对称加密与短串防明文泄露保护）。
          </div>
          <NDataTable
            size="small"
            :bordered="false"
            :loading="algorithmsLoading"
            :columns="algColumns"
            :data="algorithms"
          />
        </NTabPane>
      </NTabs>
    </div>

    <!-- 安全策略编辑抽屉 -->
    <NDrawer v-model:show="policyDrawerVisible" :width="720" placement="right">
      <NDrawerContent :title="policyForm.policyId ? '编辑安全策略' : '新建安全策略'" closable>
        <NForm :model="policyForm" label-placement="top" size="small">
          <NGrid :cols="24" :x-gap="12">
            <NGi :span="14">
              <NFormItem label="策略名称" required>
                <NInput v-model:value="policyForm.policyName" placeholder="如：专案应用身份证号明文白名单" />
              </NFormItem>
            </NGi>
            <NGi :span="10">
              <NFormItem label="优先级">
                <NSelect
                  v-model:value="policyForm.priority"
                  :options="[
                    { label: '常规优先级 (0)', value: 0 },
                    { label: '覆盖优先 OVERRIDE (1，白名单/特例专用)', value: 1 }
                  ]"
                />
              </NFormItem>
            </NGi>
            <NGi :span="10">
              <NFormItem label="匹配维度">
                <NSelect v-model:value="policyForm.matchScope" :options="scopeOptions" />
              </NFormItem>
            </NGi>
            <NGi :span="14">
              <NFormItem label="目标资产/标签匹配器（JSON）">
                <NInput
                  v-model:value="policyForm.resourceMatcherJson"
                  class="font-mono"
                  placeholder='{"fieldCategories":["01","08"]}'
                />
              </NFormItem>
            </NGi>
            <NGi :span="12">
              <NFormItem label="生效开始时间（可选，专案限时白名单）">
                <NDatePicker
                  v-model:formatted-value="policyForm.validFrom"
                  type="datetime"
                  value-format="yyyy-MM-dd HH:mm:ss"
                  clearable
                  class="w-full"
                  placeholder="留空表示立即生效"
                />
              </NFormItem>
            </NGi>
            <NGi :span="12">
              <NFormItem label="生效结束时间（可选，到期自动恢复默认脱敏）">
                <NDatePicker
                  v-model:formatted-value="policyForm.validTo"
                  type="datetime"
                  value-format="yyyy-MM-dd HH:mm:ss"
                  clearable
                  class="w-full"
                  placeholder="留空表示长期有效"
                />
              </NFormItem>
            </NGi>
          </NGrid>

          <div class="mb-8px mt-6px flex items-center justify-between">
            <span class="text-13px font-600 text-[#1d1d1f] dark:text-[#f5f5f7]">策略执行条目</span>
            <NButton size="tiny" secondary type="primary" @click="addPolicyItem">+ 添加条目</NButton>
          </div>

          <div class="flex flex-col gap-10px">
            <div
              v-for="(item, idx) in policyForm.items"
              :key="idx"
              class="rounded-10px border border-black/[0.08] bg-[#f5f5f7]/60 p-12px dark:border-white/[0.1] dark:bg-white/[0.03]"
            >
              <NGrid :cols="24" :x-gap="10">
                <NGi :span="7">
                  <NFormItem label="效力">
                    <NSelect
                      v-model:value="item.effect"
                      :options="
                        policyForm.policyType === 'DATA_MASK'
                          ? [
                              { label: '动态脱敏 (MASK)', value: 'MASK' },
                              { label: '明文白名单放行 (PLAINTEXT)', value: 'PLAINTEXT' }
                            ]
                          : policyForm.policyType === 'ROW_FILTER'
                            ? [{ label: '行级过滤 (ROW_FILTER)', value: 'ROW_FILTER' }]
                            : [
                                { label: '允许 (ALLOW)', value: 'ALLOW' },
                                { label: '拒绝 (DENY)', value: 'DENY' },
                                { label: '允许例外', value: 'ALLOW_EXCEPTION' },
                                { label: '拒绝例外', value: 'DENY_EXCEPTION' }
                              ]
                      "
                      @update:value="
                        (val: string) => {
                          if (val === 'PLAINTEXT') {
                            item.maskAlgCode = 'PLAINTEXT';
                          }
                        }
                      "
                    />
                  </NFormItem>
                </NGi>
                <NGi :span="17">
                  <NFormItem label='主体列表 JSON（如 ["app:A-01"], ["role:analyst"], ["public"]）'>
                    <NInput v-model:value="item.subjectsJson" class="font-mono" />
                  </NFormItem>
                </NGi>
                <NGi v-if="policyForm.policyType === 'DATA_MASK'" :span="12">
                  <NFormItem label="脱敏算法（选明文放行即为白名单）">
                    <NSelect v-model:value="item.maskAlgCode" filterable :options="maskAlgOptions" />
                  </NFormItem>
                </NGi>
                <NGi v-if="policyForm.policyType === 'ROW_FILTER'" :span="12">
                  <NFormItem label="参数化行过滤谓词（严禁 ${}）">
                    <NInput
                      v-model:value="item.rowFilterTemplate"
                      class="font-mono"
                      placeholder="dept_code = #{subject.deptCode}"
                    />
                  </NFormItem>
                </NGi>
                <NGi :span="12">
                  <NFormItem label="附加只读条件（支持 inDept / hasRole / clearanceLe）">
                    <NInput
                      v-model:value="item.conditionSpel"
                      class="font-mono"
                      placeholder="可选，如 clearanceLe(3)"
                    />
                  </NFormItem>
                </NGi>
              </NGrid>
            </div>
          </div>
        </NForm>
        <template #footer>
          <div class="flex justify-end gap-8px">
            <NButton size="small" @click="policyDrawerVisible = false">取消</NButton>
            <NButton size="small" type="primary" :loading="policySaving" @click="handleSavePolicy">保存策略</NButton>
          </div>
        </template>
      </NDrawerContent>
    </NDrawer>

    <!-- 自定义脱敏算子弹窗（内置实时预览） -->
    <NModal v-model:show="algModalVisible" preset="card" title="新建自定义脱敏算子" class="w-580px max-w-[92vw]">
      <NForm :model="algForm" label-placement="top" size="small">
        <NGrid :cols="24" :x-gap="12">
          <NGi :span="12">
            <NFormItem label="算法编码" required>
              <NInput v-model:value="algForm.algCode" class="font-mono" placeholder="如 POLICE_NO_MASK" />
            </NFormItem>
          </NGi>
          <NGi :span="12">
            <NFormItem label="算法名称" required>
              <NInput v-model:value="algForm.algName" placeholder="如 警号掩码脱敏" />
            </NFormItem>
          </NGi>
          <NGi :span="12">
            <NFormItem label="底层算子 SPI">
              <NSelect v-model:value="algForm.spiType" :options="spiTypeOptions" />
            </NFormItem>
          </NGi>
          <NGi :span="12">
            <NFormItem label="算子参数 JSON">
              <NInput v-model:value="algForm.paramsJson" class="font-mono" />
            </NFormItem>
          </NGi>
          <NGi :span="16">
            <NFormItem label="测试样例明文">
              <NInput v-model:value="algForm.sampleInput" class="font-mono" />
            </NFormItem>
          </NGi>
          <NGi :span="8" class="flex items-end pb-22px">
            <NButton size="small" secondary type="primary" block @click="handlePreviewAlg">实时试算预览</NButton>
          </NGi>
        </NGrid>
        <NAlert v-if="algPreviewOut" type="success" :bordered="false" class="mb-8px">
          实时脱敏输出：
          <span class="font-mono font-600">{{ algPreviewOut }}</span>
        </NAlert>
      </NForm>
      <template #footer>
        <div class="flex justify-end gap-8px">
          <NButton size="small" @click="algModalVisible = false">取消</NButton>
          <NButton size="small" type="primary" :loading="algSaving" @click="handleSaveAlg">保存算子</NButton>
        </div>
      </template>
    </NModal>

    <!-- 签名级交互组件：安全裁决追踪沙箱抽屉 -->
    <NDrawer v-model:show="sandboxVisible" :width="780" placement="right">
      <NDrawerContent title="安全裁决追踪沙箱（五维鉴权 · 18 条推导 · 动态脱敏实时验证）" closable>
        <div class="flex flex-col gap-14px">
          <div class="rounded-12px bg-[#f5f5f7] p-14px dark:bg-white/[0.04]">
            <NGrid :cols="24" :x-gap="10" :y-gap="8">
              <NGi :span="12">
                <div class="mb-4px text-12px text-[#6e6e73]">目标数据服务</div>
                <NSelect v-model:value="simForm.serviceId" size="small" filterable :options="serviceOptions" />
              </NGi>
              <NGi :span="12">
                <div class="mb-4px text-12px text-[#6e6e73]">模拟消费应用（可选）</div>
                <NSelect v-model:value="simForm.appId" size="small" clearable filterable :options="consumerOptions" />
              </NGi>
              <NGi :span="8">
                <div class="mb-4px text-12px text-[#6e6e73]">模拟许可敏感级</div>
                <NInput
                  v-model:value="simForm.maxSensitivityLevel"
                  size="small"
                  class="font-mono"
                  placeholder="01~06"
                />
              </NGi>
              <NGi :span="10">
                <div class="mb-4px text-12px text-[#6e6e73]">模拟 WHERE 查询条件列（逗号分隔，用于测推导裁剪）</div>
                <NInput v-model:value="simForm.whereColsText" size="small" class="font-mono" placeholder="如 wx_id" />
              </NGi>
              <NGi :span="6" class="flex items-end">
                <NButton size="small" type="primary" block :loading="simulating" @click="runSimulation">
                  执行模拟裁决
                </NButton>
              </NGi>
              <NGi :span="24">
                <div class="mb-4px text-12px text-[#6e6e73]">模拟底层查询返回行（JSON）</div>
                <NInput v-model:value="simForm.sampleRowText" type="textarea" :rows="4" class="font-mono text-12px" />
              </NGi>
            </NGrid>
          </div>

          <template v-if="simResult">
            <div class="flex flex-wrap items-center gap-8px">
              <NTag
                size="small"
                :bordered="false"
                :type="
                  !simResult.decision.allowed
                    ? 'error'
                    : simResult.decision.partialAuth || simResult.rowHiddenBySensitivity
                      ? 'warning'
                      : 'success'
                "
              >
                最终裁决：{{
                  simResult.decision.allowed
                    ? simResult.decision.partialAuth
                      ? '部分放行 (0303)'
                      : '允许放行 (000)'
                    : '鉴权拒绝 (302)'
                }}
              </NTag>
              <NTag v-if="simResult.recordGrading" size="small" :bordered="false" type="info">
                行动态定级：{{ simResult.recordGrading.levelName }} ({{ simResult.recordGrading.targetGaLevel }})
              </NTag>
              <NTag v-if="simResult.rowHiddenBySensitivity" size="small" :bordered="false" type="error">
                该记录敏感度超限，已整行隐藏
              </NTag>
            </div>

            <div v-if="simResult.decision.traceSteps?.length" class="flex flex-col gap-6px">
              <div
                v-for="(step, idx) in simResult.decision.traceSteps"
                :key="idx"
                class="flex items-center justify-between rounded-8px border border-black/[0.06] px-10px py-7px text-12px dark:border-white/[0.08]"
              >
                <div class="flex items-center gap-8px">
                  <NTag
                    size="tiny"
                    :bordered="false"
                    :type="step.outcome === 'PASS' ? 'success' : step.outcome === 'DENY' ? 'error' : 'warning'"
                  >
                    {{ step.stage }}
                  </NTag>
                  <span class="text-[#1d1d1f] dark:text-[#f5f5f7]">{{ step.summary }}</span>
                </div>
                <span class="font-mono text-11px text-[#6e6e73]">{{ step.outcome }}</span>
              </div>
            </div>

            <NDataTable
              size="small"
              :bordered="false"
              :columns="[
                { title: '输出字段', key: 'column', width: 140 },
                { title: '原始明文', key: 'beforeVal', ellipsis: { tooltip: true } },
                { title: '安全出口实际值', key: 'afterVal', ellipsis: { tooltip: true } },
                { title: '执行处置', key: 'status', width: 170 }
              ]"
              :data="simDiffRows"
            />
          </template>
          <NEmpty v-else class="py-36px" description="点击「执行模拟裁决」实时检验策略生效结果与字段前后对照" />
        </div>
      </NDrawerContent>
    </NDrawer>
  </div>
</template>
