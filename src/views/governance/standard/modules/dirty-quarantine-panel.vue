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

// 处置弹窗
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

const STATUS_META: Record<string, { label: string; dot: string; text: string }> = {
  OPEN: { label: '待处理', dot: 'bg-rose-500', text: 'text-rose-600 dark:text-rose-400' },
  MAPPED_FIXED: { label: '已补充映射', dot: 'bg-emerald-500', text: 'text-emerald-700 dark:text-emerald-400' },
  PROMOTED: { label: '已加为标准码', dot: 'bg-sky-500', text: 'text-sky-700 dark:text-sky-400' },
  DISMISSED: { label: '已忽略', dot: 'bg-slate-400', text: 'text-slate-500 dark:text-slate-400' }
};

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
        keyword: keyword.value.trim() || undefined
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
    window.$message?.warning('请选择对应的标准码值');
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
      window.$message?.success('已保存处理结果');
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
  return f ? `${f.codeSetName}（${f.codeSetCode}）` : String(id);
}

defineExpose({ reload: loadAll });

onMounted(loadAll);
</script>

<template>
  <div class="flex-col-stretch gap-12px">
    <!-- 顶部四格发丝线概览卡（与翻译概览统一视觉节律与对比度） -->
    <section class="dict-panel overflow-hidden">
      <div
        class="grid grid-cols-2 divide-y divide-slate-200/75 md:grid-cols-4 md:divide-x md:divide-y-0 dark:divide-white/8"
      >
        <div class="px-18px py-14px">
          <div class="dict-muted flex items-center gap-6px text-12.5px font-medium">
            <span class="h-7px w-7px rounded-full bg-rose-500" />
            <span>待处理异常码</span>
          </div>
          <div class="mt-6px flex items-baseline gap-6px tabular-nums">
            <span
              class="text-24px font-700 leading-none tracking-[-0.02em]"
              :class="
                (stats?.openDirtyCount ?? 0) > 0
                  ? 'text-rose-600 dark:text-rose-400'
                  : 'text-slate-900 dark:text-slate-100'
              "
            >
              {{ stats?.openDirtyCount ?? 0 }}
            </span>
            <span class="dict-muted text-12px">项 · {{ (stats?.openDirtyRows ?? 0).toLocaleString('zh-CN') }} 行</span>
          </div>
        </div>

        <div class="px-18px py-14px">
          <div class="dict-muted flex items-center gap-6px text-12.5px font-medium">
            <span class="h-7px w-7px rounded-full bg-amber-500" />
            <span>暂留原值待确认</span>
          </div>
          <div class="mt-6px flex items-baseline gap-6px tabular-nums">
            <span class="text-24px font-700 leading-none tracking-[-0.02em] text-slate-900 dark:text-slate-100">
              {{ stats?.openRawPendingCount ?? 0 }}
            </span>
            <span class="dict-muted text-12px">
              项 · {{ (stats?.openRawPendingRows ?? 0).toLocaleString('zh-CN') }} 行
            </span>
          </div>
        </div>

        <div class="px-18px py-14px">
          <div class="dict-muted flex items-center gap-6px text-12.5px font-medium">
            <span class="h-7px w-7px rounded-full bg-emerald-500" />
            <span>已完成补码 / 新增</span>
          </div>
          <div class="mt-6px flex items-baseline gap-6px tabular-nums">
            <span class="text-24px font-700 leading-none tracking-[-0.02em] text-slate-900 dark:text-slate-100">
              {{ (stats?.fixedCount ?? 0) + (stats?.promotedCount ?? 0) }}
            </span>
            <span class="dict-muted text-12px">
              补码 {{ stats?.fixedCount ?? 0 }} · 新增 {{ stats?.promotedCount ?? 0 }}
            </span>
          </div>
        </div>

        <div class="px-18px py-14px">
          <div class="dict-muted flex items-center gap-6px text-12.5px font-medium">
            <span class="h-7px w-7px rounded-full bg-slate-400" />
            <span>已忽略无效值</span>
          </div>
          <div class="mt-6px flex items-baseline gap-6px tabular-nums">
            <span class="text-24px font-700 leading-none tracking-[-0.02em] text-slate-900 dark:text-slate-100">
              {{ stats?.dismissedCount ?? 0 }}
            </span>
            <span class="dict-muted text-12px">项</span>
          </div>
        </div>
      </div>
    </section>

    <!-- 一体化列表面板：顶部平铺筛选条 + 无内嵌边框表格 -->
    <section class="dict-panel overflow-hidden">
      <div class="dict-bar-strip flex flex-wrap items-center gap-10px">
        <div class="dict-segmented" role="group" aria-label="处理状态筛选">
          <button
            v-for="opt in [
              { value: 'OPEN', label: '待处理' },
              { value: 'MAPPED_FIXED', label: '已补充映射' },
              { value: 'PROMOTED', label: '已加为标准码' },
              { value: 'DISMISSED', label: '已忽略' },
              { value: '', label: '全部' }
            ]"
            :key="opt.value"
            type="button"
            :aria-pressed="statusFilter === opt.value"
            class="dict-seg-btn"
            :class="{ 'is-selected': statusFilter === opt.value }"
            @click="
              statusFilter = opt.value;
              loadAll();
            "
          >
            {{ opt.label }}
          </button>
        </div>

        <NSelect
          v-model:value="codeSetFilter"
          :options="codeSets.map(c => ({ label: `${c.codeSetName}（${c.codeSetCode}）`, value: c.codeSetId }))"
          clearable
          filterable
          placeholder="按标准代码集筛选"
          size="small"
          class="!w-215px"
          @update:value="loadAll"
        />
        <NSelect
          v-model:value="typeFilter"
          :options="[
            { label: '未匹配异常', value: 'DIRTY_ISOLATE' },
            { label: '暂留原值', value: 'RAW_PENDING' }
          ]"
          clearable
          placeholder="异常类型"
          size="small"
          class="!w-125px"
          @update:value="loadAll"
        />
        <NInput
          v-model:value="keyword"
          placeholder="搜索原始值、表名或字段..."
          size="small"
          clearable
          class="!w-185px"
          @keyup.enter="loadAll"
        />
        <div class="ml-auto flex items-center gap-8px">
          <span class="dict-count-pill tabular-nums">共 {{ list.length }} 条</span>
          <NButton size="small" type="primary" secondary @click="loadAll">查询</NButton>
        </div>
      </div>

      <!-- 异常码列表 -->
      <NSpin :show="loading">
        <div class="dict-clean-table overflow-x-auto">
          <NTable size="small" :bordered="false" :single-line="false">
            <thead>
              <tr>
                <th class="w-165px">异常原始值</th>
                <th class="w-120px text-right">出现行数</th>
                <th class="w-110px">类型</th>
                <th>所属标准代码集与来源字段</th>
                <th class="w-115px">状态</th>
                <th class="w-245px">处理操作</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="row in list" :key="String(row.quarantineId)">
                <td>
                  <div class="font-mono text-13px font-600 text-rose-700 dark:text-rose-300">{{ row.rawValue }}</div>
                  <div class="dict-muted text-12px">{{ row.sourceSystemCode || '所有系统' }}</div>
                </td>
                <td class="text-right font-mono text-12.5px tabular-nums">
                  <div class="font-600 text-slate-900 dark:text-slate-100">
                    {{ (row.occurrenceCount ?? 0).toLocaleString('zh-CN') }}
                  </div>
                  <div class="dict-muted text-11.5px">{{ ((row.occurrenceRatio || 0) * 100).toFixed(2) }}%</div>
                </td>
                <td>
                  <NTag
                    size="tiny"
                    :bordered="false"
                    :type="row.quarantineType === 'RAW_PENDING' ? 'warning' : 'error'"
                  >
                    {{ row.quarantineType === 'RAW_PENDING' ? '暂留原值' : '未匹配异常' }}
                  </NTag>
                </td>
                <td class="text-12.5px">
                  <div class="font-medium text-slate-900 dark:text-slate-100">{{ getCodeSetLabel(row.codeSetId) }}</div>
                  <div class="dict-muted font-mono text-12px">
                    {{ row.tableName || '—' }}{{ row.columnName ? `.${row.columnName}` : '' }}
                  </div>
                  <div v-if="row.handleOpinion" class="mt-2px text-12px text-emerald-700 dark:text-emerald-400">
                    {{ row.handleOpinion }}
                  </div>
                </td>
                <td>
                  <span
                    class="inline-flex items-center gap-6px text-12.5px font-medium"
                    :class="STATUS_META[row.handleStatus]?.text || 'dict-muted'"
                  >
                    <span
                      class="h-6px w-6px rounded-full"
                      :class="STATUS_META[row.handleStatus]?.dot || 'bg-slate-400'"
                    />
                    {{ STATUS_META[row.handleStatus]?.label || row.handleStatus }}
                  </span>
                </td>
                <td>
                  <NSpace v-if="row.handleStatus === 'OPEN' && canFixQuarantine" size="small">
                    <NButton size="tiny" type="primary" secondary @click="openFixModal(row, 'MAP_FIX')">
                      补充映射
                    </NButton>
                    <NButton size="tiny" secondary @click="openFixModal(row, 'PROMOTE_ITEM')">加为标准码</NButton>
                    <NButton size="tiny" quaternary @click="openFixModal(row, 'DISMISS')">忽略</NButton>
                  </NSpace>
                  <span v-else-if="row.handleStatus === 'OPEN'" class="dict-muted text-12px">待授权处理</span>
                  <span v-else class="dict-muted text-12px tabular-nums">{{ row.handledTime || '已处理' }}</span>
                </td>
              </tr>
            </tbody>
          </NTable>
          <NEmpty v-if="!loading && list.length === 0" description="当前没有需要处理的异常码值" class="py-42px" />
        </div>
      </NSpin>
    </section>

    <!-- 异常码处理弹窗 -->
    <NModal v-model:show="fixShow" preset="card" :title="`处理异常码值 · ${fixTarget?.rawValue}`" class="w-540px">
      <div class="flex flex-col gap-12px">
        <template v-if="fixAction === 'MAP_FIX'">
          <div class="text-12.5px text-slate-700 dark:text-slate-200">
            为该异常值指定对应的标准码值后，将自动保存到映射表并记住该转换关系，后续加工自动转码。
          </div>
          <NFormItem label="选择对应的标准码值" required :show-feedback="false">
            <NSelect
              v-model:value="fixTargetCode"
              :options="targetCodeItems.map(i => ({ label: `${i.codeValue} · ${i.codeName}`, value: i.codeValue }))"
              filterable
              size="small"
              placeholder="搜索并选择标准码值"
            />
          </NFormItem>
        </template>
        <template v-else-if="fixAction === 'PROMOTE_ITEM'">
          <div class="text-12.5px text-slate-700 dark:text-slate-200">
            如果该值属于新增的合法业务代码，可直接将其收录为标准代码集的新码项。
          </div>
          <div class="grid grid-cols-2 gap-10px">
            <NFormItem label="标准码值" required :show-feedback="false">
              <NInput v-model:value="fixNewCodeValue" size="small" class="font-mono" />
            </NFormItem>
            <NFormItem label="中文含义" required :show-feedback="false">
              <NInput v-model:value="fixNewCodeName" size="small" />
            </NFormItem>
          </div>
        </template>
        <template v-else>
          <div class="text-12.5px text-slate-700 dark:text-slate-200">
            确认该原始值为无效脏数据并忽略，后续不再提示待处理。
          </div>
        </template>

        <NFormItem label="备注说明（选填）" :show-feedback="false">
          <NInput v-model:value="fixOpinion" type="textarea" :rows="2" size="small" placeholder="可选填写处理说明" />
        </NFormItem>

        <div v-if="replaySql">
          <div class="mb-6px text-12.5px font-medium text-emerald-700 dark:text-emerald-400">
            已生成历史异常数据回刷 SQL（可按需复制到数仓执行）：
          </div>
          <pre class="dict-code-block dict-slim-scroll max-h-200px">{{ replaySql }}</pre>
        </div>
      </div>
      <template #footer>
        <NSpace justify="end">
          <NButton size="small" @click="fixShow = false">{{ replaySql ? '完成' : '取消' }}</NButton>
          <NButton v-if="!replaySql" size="small" type="primary" :loading="fixing" @click="handleSubmitFix">
            确认处理
          </NButton>
        </NSpace>
      </template>
    </NModal>
  </div>
</template>
