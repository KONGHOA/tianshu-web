<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import {
  fetchFixStdQuarantine,
  fetchStdCodeSetDetail,
  fetchStdCodeSets,
  fetchStdDirtyQuarantines,
  fetchStdQuarantineStats
} from '@/service/api/governance';
import { useAuth } from '@/hooks/business/auth';

defineOptions({ name: 'StdDirtyQuarantinePanel' });

const emit = defineEmits<{ (e: 'changed'): void }>();
const { hasAuth } = useAuth();
const canFixQuarantine = computed(() => hasAuth('governance:standard:mapping'));

const loading = ref(false);
const codeSetFilter = ref<CommonType.IdType | null>(null);
const statusFilter = ref<string>('OPEN');
const typeFilter = ref<string | null>(null);
const keyword = ref('');

const codeSets = ref<Api.GovernanceStandard.StdCodeSet[]>([]);
const stats = ref<Api.GovernanceStandard.StdQuarantineStats | null>(null);
const list = ref<Api.GovernanceStandard.StdDirtyQuarantine[]>([]);

// 闭环处置弹窗
const fixShow = ref(false);
const fixing = ref(false);
const fixTarget = ref<Api.GovernanceStandard.StdDirtyQuarantine | null>(null);
const fixAction = ref<'MAP_FIX' | 'PROMOTE_ITEM' | 'DISMISS'>('MAP_FIX');
const fixTargetCode = ref<string | null>(null);
const fixNewCodeValue = ref('');
const fixNewCodeName = ref('');
const fixOpinion = ref('');
const targetCodeItems = ref<Api.GovernanceStandard.StdCodeItem[]>([]);
const replaySql = ref('');

async function loadAll() {
  loading.value = true;
  try {
    const [csRes, stRes, listRes] = await Promise.all([
      fetchStdCodeSets(),
      fetchStdQuarantineStats({ codeSetId: codeSetFilter.value }),
      fetchStdDirtyQuarantines({
        codeSetId: codeSetFilter.value,
        handleStatus: statusFilter.value || undefined,
        quarantineType: typeFilter.value || undefined,
        keyword: keyword.value || undefined
      })
    ]);
    if (!csRes.error && csRes.data) codeSets.value = csRes.data;
    if (!stRes.error && stRes.data) stats.value = stRes.data;
    if (!listRes.error && listRes.data) list.value = listRes.data;
  } finally {
    loading.value = false;
  }
}

async function openFixModal(
  row: Api.GovernanceStandard.StdDirtyQuarantine,
  action: 'MAP_FIX' | 'PROMOTE_ITEM' | 'DISMISS'
) {
  fixTarget.value = row;
  fixAction.value = action;
  fixTargetCode.value = null;
  fixNewCodeValue.value = row.rawValue;
  fixNewCodeName.value = row.rawValue;
  fixOpinion.value = '';
  replaySql.value = '';
  targetCodeItems.value = [];
  fixShow.value = true;

  if (action === 'MAP_FIX') {
    const { data, error } = await fetchStdCodeSetDetail(row.codeSetId);
    if (!error && data) {
      targetCodeItems.value = data.items.filter(i => i.validFlag === '1');
    }
  }
}

async function handleSubmitFix() {
  if (!fixTarget.value) return;
  if (fixAction.value === 'MAP_FIX' && !fixTargetCode.value) {
    window.$message?.warning('请选择补码目标标准码值');
    return;
  }
  fixing.value = true;
  try {
    const { data, error } = await fetchFixStdQuarantine(fixTarget.value.quarantineId, {
      action: fixAction.value,
      targetCode: fixTargetCode.value || undefined,
      newCodeValue: fixNewCodeValue.value || undefined,
      newCodeName: fixNewCodeName.value || undefined,
      opinion: fixOpinion.value || undefined
    });
    if (!error) {
      window.$message?.success('232 脏码隔离记录已闭环处置并销账');
      replaySql.value = data?.replaySql || '';
      if (!replaySql.value) {
        fixShow.value = false;
      }
      await loadAll();
      emit('changed');
    }
  } finally {
    fixing.value = false;
  }
}

function getCodeSetLabel(id: CommonType.IdType) {
  const f = codeSets.value.find(c => String(c.codeSetId) === String(id));
  return f ? `${f.codeSetCode} (${f.codeSetName})` : String(id);
}

defineExpose({ reload: loadAll });

onMounted(loadAll);
</script>

<template>
  <div class="flex-col-stretch gap-12px">
    <!-- GA/DSJ 213 对账与 232 隔离态势卡 -->
    <div class="grid grid-cols-2 gap-10px md:grid-cols-4">
      <NCard size="small" :bordered="false" class="bg-rose-50/70 dark:bg-rose-950/30">
        <div class="text-12px text-rose-700 dark:text-rose-300">待处置 232 脏码 (DIRTY_ISOLATE)</div>
        <div class="mt-4px font-bold text-20px text-rose-600">
          {{ stats?.openDirtyCount ?? 0 }}
          <span class="text-12px font-normal">项 / {{ stats?.openDirtyRows ?? 0 }} 行</span>
        </div>
      </NCard>
      <NCard size="small" :bordered="false" class="bg-amber-50/70 dark:bg-amber-950/30">
        <div class="text-12px text-amber-700 dark:text-amber-300">待增补原值观察池 (RAW_PENDING)</div>
        <div class="mt-4px font-bold text-20px text-amber-600">
          {{ stats?.openRawPendingCount ?? 0 }}
          <span class="text-12px font-normal">项 / {{ stats?.openRawPendingRows ?? 0 }} 行</span>
        </div>
      </NCard>
      <NCard size="small" :bordered="false" class="bg-emerald-50/70 dark:bg-emerald-950/30">
        <div class="text-12px text-emerald-700 dark:text-emerald-300">已补码回流 / 升格收录</div>
        <div class="mt-4px font-bold text-20px text-emerald-600">
          {{ (stats?.fixedCount ?? 0) + (stats?.promotedCount ?? 0) }}
          <span class="text-12px font-normal">
            （补码 {{ stats?.fixedCount ?? 0 }} · 升格 {{ stats?.promotedCount ?? 0 }}）
          </span>
        </div>
      </NCard>
      <NCard size="small" :bordered="false" class="bg-slate-100 dark:bg-slate-800/70">
        <div class="text-12px text-slate-600 dark:text-slate-300">已确认垃圾滤除 & 213 对账总量</div>
        <div class="mt-4px font-bold text-20px">
          {{ stats?.dismissedCount ?? 0 }}
          <span class="text-12px font-normal text-slate-500">项 · 总样本 {{ stats?.totalInputRows ?? 0 }} 行</span>
        </div>
      </NCard>
    </div>

    <!-- 筛选栏 -->
    <div class="flex flex-wrap items-center gap-8px">
      <NRadioGroup v-model:value="statusFilter" size="small" @update:value="loadAll">
        <NRadioButton value="OPEN">待处置</NRadioButton>
        <NRadioButton value="MAPPED_FIXED">已补码回流</NRadioButton>
        <NRadioButton value="PROMOTED">已升格收录</NRadioButton>
        <NRadioButton value="DISMISSED">已滤除</NRadioButton>
        <NRadioButton value="">全部</NRadioButton>
      </NRadioGroup>
      <NSelect
        v-model:value="codeSetFilter"
        :options="codeSets.map(c => ({ label: `${c.codeSetCode} · ${c.codeSetName}`, value: c.codeSetId }))"
        clearable
        filterable
        placeholder="标准代码集"
        size="small"
        class="w-220px"
        @update:value="loadAll"
      />
      <NSelect
        v-model:value="typeFilter"
        :options="[
          { label: '非法脏码隔离 (DIRTY_ISOLATE)', value: 'DIRTY_ISOLATE' },
          { label: '原值暂留观察 (RAW_PENDING)', value: 'RAW_PENDING' }
        ]"
        clearable
        placeholder="隔离类型"
        size="small"
        class="w-180px"
        @update:value="loadAll"
      />
      <NInput
        v-model:value="keyword"
        placeholder="搜索野码/源表/字段..."
        size="small"
        clearable
        class="w-180px"
        @keyup.enter="loadAll"
      />
      <NButton size="small" @click="loadAll">查询</NButton>
    </div>

    <!-- 按影响行数降序的聚合隔离台账 -->
    <NSpin :show="loading">
      <NTable size="small" :bordered="false" :single-line="false">
        <thead>
          <tr>
            <th class="w-140px">隔离野码原值</th>
            <th class="w-110px">影响行数 / 占比</th>
            <th class="w-120px">隔离类型</th>
            <th>所属代码集与源表字段</th>
            <th class="w-100px">处置状态</th>
            <th class="w-260px">232 闭环处置操作</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="row in list" :key="String(row.quarantineId)">
            <td class="font-mono font-bold text-rose-600 dark:text-rose-400">
              {{ row.rawValue }}
              <div class="text-11px font-normal text-slate-400">系统: {{ row.sourceSystemCode }}</div>
            </td>
            <td class="font-mono text-12px">
              <b>{{ row.occurrenceCount }}</b>
              行
              <div class="text-11px text-slate-400">{{ ((row.occurrenceRatio || 0) * 100).toFixed(2) }}%</div>
            </td>
            <td>
              <NTag size="tiny" :type="row.quarantineType === 'RAW_PENDING' ? 'warning' : 'error'">
                {{ row.quarantineType === 'RAW_PENDING' ? '原值暂留观察' : '232 脏码隔离' }}
              </NTag>
            </td>
            <td class="text-12px">
              <div>{{ getCodeSetLabel(row.codeSetId) }}</div>
              <div class="font-mono text-11px text-slate-400">
                {{ row.tableName || '-' }}{{ row.columnName ? `.${row.columnName}` : '' }}
              </div>
              <div v-if="row.handleOpinion" class="text-11px text-emerald-600">{{ row.handleOpinion }}</div>
            </td>
            <td>
              <NTag
                size="tiny"
                :type="row.handleStatus === 'OPEN' ? 'error' : row.handleStatus === 'DISMISSED' ? 'default' : 'success'"
              >
                {{ row.handleStatus }}
              </NTag>
            </td>
            <td>
              <NSpace v-if="row.handleStatus === 'OPEN' && canFixQuarantine" size="small">
                <NButton size="tiny" type="primary" secondary @click="openFixModal(row, 'MAP_FIX')">
                  一键补码回流
                </NButton>
                <NButton size="tiny" type="warning" secondary @click="openFixModal(row, 'PROMOTE_ITEM')">
                  升格收录新码
                </NButton>
                <NButton size="tiny" quaternary @click="openFixModal(row, 'DISMISS')">确认滤除</NButton>
              </NSpace>
              <span v-else-if="row.handleStatus === 'OPEN'" class="text-11px text-slate-400">待授权治理员处置</span>
              <span v-else class="text-11px text-slate-400">已销账 ({{ row.handledTime || '-' }})</span>
            </td>
          </tr>
        </tbody>
      </NTable>
      <NEmpty
        v-if="!loading && list.length === 0"
        description="当前暂无待处置的 232 脏码隔离或原值暂留记录"
        class="py-24px"
      />
    </NSpin>

    <!-- 232 闭环处置弹窗 -->
    <NModal
      v-model:show="fixShow"
      preset="card"
      :title="`232 隔离处置 · 原值 [${fixTarget?.rawValue}]`"
      class="w-620px"
    >
      <div class="flex-col gap-10px">
        <template v-if="fixAction === 'MAP_FIX'">
          <NAlert type="info" :bordered="false" class="text-12px">
            补码确认后将同步写入 Crosswalk、反哺跨源同义词知识库，并自动生成 232 增量回流复检 SQL。
          </NAlert>
          <NFormItem label="选择落标标准码值" required :show-feedback="false">
            <NSelect
              v-model:value="fixTargetCode"
              :options="targetCodeItems.map(i => ({ label: `${i.codeValue} · ${i.codeName}`, value: i.codeValue }))"
              filterable
              size="small"
            />
          </NFormItem>
        </template>
        <template v-else-if="fixAction === 'PROMOTE_ITEM'">
          <NAlert type="warning" :bordered="false" class="text-12px">
            适用于新业务合法枚举（RAW_PENDING）：直接收录为所属代码集的新增有效码值并销账。
          </NAlert>
          <div class="grid grid-cols-2 gap-8px">
            <NFormItem label="新增标准码值" required :show-feedback="false">
              <NInput v-model:value="fixNewCodeValue" size="small" />
            </NFormItem>
            <NFormItem label="新增标准中文含义" required :show-feedback="false">
              <NInput v-model:value="fixNewCodeName" size="small" />
            </NFormItem>
          </div>
        </template>
        <template v-else>
          <NAlert type="error" :bordered="false" class="text-12px">
            确认该野码为无业务意义的垃圾脏值，执行 232 滤除销账（留痕保留审计）。
          </NAlert>
        </template>

        <NFormItem label="处置说明与复核意见" :show-feedback="false">
          <NInput v-model:value="fixOpinion" type="textarea" :rows="2" size="small" />
        </NFormItem>

        <div v-if="replaySql">
          <div class="mb-4px font-semibold text-12px text-emerald-600">
            已生成 232 增量回流复检 SQL（可直接复制到数仓重跑销账）：
          </div>
          <pre class="max-h-220px overflow-auto rounded bg-slate-900 p-10px font-mono text-11px text-emerald-300">{{
            replaySql
          }}</pre>
        </div>
      </div>
      <template #footer>
        <NSpace justify="end">
          <NButton size="small" @click="fixShow = false">关闭</NButton>
          <NButton v-if="!replaySql" size="small" type="primary" :loading="fixing" @click="handleSubmitFix">
            确认执行处置并销账
          </NButton>
        </NSpace>
      </template>
    </NModal>
  </div>
</template>
