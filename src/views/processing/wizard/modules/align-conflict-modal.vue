<script setup lang="ts">
import { computed, ref, watch } from 'vue';

defineOptions({ name: 'ProcAlignConflictModal' });

interface Props {
  conflict: Api.Processing.ConflictCheckResult | null;
}

const props = defineProps<Props>();
const show = defineModel<boolean>('show', { default: false });

const emit = defineEmits<{
  (e: 'adoptConsensus', consensus: Api.Processing.PriorConsensusItem): void;
  (e: 'confirmException', reason: string): void;
  (e: 'ignore'): void;
}>();

const exceptionReason = ref('');
const showReasonInput = ref(false);

const topConsensus = computed(() => props.conflict?.priorConsensuses?.[0] || null);

const fingerprintRows = computed(() => {
  const prior = topConsensus.value?.priorProfileFingerprint || {};
  const curr = props.conflict?.currentProfileFingerprint || {};
  const keys: Array<{ key: string; label: string; suffix?: string }> = [
    { key: 'dataType', label: '数据类型' },
    { key: 'minLen', label: '最小长度' },
    { key: 'maxLen', label: '最大长度' },
    { key: 'nullRate', label: '空值率', suffix: '%' },
    { key: 'distinctRate', label: '唯一率', suffix: '%' },
    { key: 'pattern', label: '值域正则特征' }
  ];
  return keys.map(k => ({
    label: k.label,
    priorVal: prior[k.key] !== undefined && prior[k.key] !== null ? `${prior[k.key]}${k.suffix || ''}` : '-',
    currVal: curr[k.key] !== undefined && curr[k.key] !== null ? `${curr[k.key]}${k.suffix || ''}` : '-'
  }));
});

function handleAdopt() {
  if (!topConsensus.value) return;
  emit('adoptConsensus', topConsensus.value);
  show.value = false;
}

function handleConfirmException() {
  if (!showReasonInput.value) {
    showReasonInput.value = true;
    return;
  }
  if (!exceptionReason.value.trim()) {
    window.$message?.warning('请填写业务特例差异理由（该记录将标注为表级特例，不污染全局对标共识）');
    return;
  }
  emit('confirmException', exceptionReason.value.trim());
  show.value = false;
}

function handleIgnore() {
  emit('ignore');
  show.value = false;
}

watch(show, val => {
  if (val) {
    exceptionReason.value = '';
    showReasonInput.value = false;
  }
});
</script>

<template>
  <NModal v-model:show="show" preset="card" title="群体对标共识一致性提醒" class="w-[680px]">
    <template v-if="conflict && topConsensus">
      <NAlert type="warning" title="检测到跨表同义字段对标口径差异" class="mb-4">
        <div class="text-xs leading-relaxed">{{ conflict.warningMessage }}</div>
      </NAlert>

      <!-- 对比卡片：历史共识 vs 当前选择 -->
      <div class="mb-4 grid grid-cols-2 gap-3">
        <NCard size="small" title="历史群体共识（推荐）" class="border-emerald-300 dark:border-emerald-800">
          <div class="text-sm font-semibold text-emerald-700 dark:text-emerald-400">
            {{ topConsensus.priorDeName }}
            <span v-if="topConsensus.priorDeCode" class="ml-1 font-mono text-xs text-neutral-400">
              ({{ topConsensus.priorDeCode }})
            </span>
          </div>
          <div v-if="topConsensus.priorDqNames?.length" class="mt-1 flex flex-wrap gap-1">
            <NTag v-for="dq in topConsensus.priorDqNames" :key="dq" size="tiny" type="info" :bordered="false">
              限定词：{{ dq }}
            </NTag>
          </div>
          <div class="mt-2 space-y-0.5 text-xs text-neutral-500">
            <div>历史确认：{{ topConsensus.confirmCount }} 次（{{ topConsensus.distinctUserCount }} 位成员）</div>
            <div>最近确认人：{{ topConsensus.lastConfirmUserName || '-' }}</div>
            <div>
              涉及数据表：{{
                (topConsensus.confirmedTableNames || []).slice(0, 3).join('、') ||
                topConsensus.lastConfirmTableName ||
                '-'
              }}
            </div>
            <div v-if="topConsensus.lastConfirmTime">确认时间：{{ topConsensus.lastConfirmTime }}</div>
          </div>
        </NCard>

        <NCard size="small" title="您当前准备选择">
          <div class="text-sm font-semibold text-amber-700 dark:text-amber-400">
            {{ conflict.chosenDeName }}
          </div>
          <div class="mt-2 space-y-0.5 text-xs text-neutral-500">
            <div>
              源字段名：
              <span class="font-mono">{{ conflict.sourceColName }}</span>
            </div>
            <div>源字段注释：{{ conflict.sourceColComment || '-' }}</div>
            <div>
              触发维度：{{
                topConsensus.matchDimension === 'EXACT_COL' || topConsensus.matchDimension === 'COL_NAME'
                  ? '同名字段历史共识'
                  : topConsensus.matchDimension === 'EXACT_COMMENT'
                    ? '同义注释历史共识'
                    : '同义词簇历史共识'
              }}
            </div>
          </div>
        </NCard>
      </div>

      <!-- 历史画像 vs 当前画像 并排比对 -->
      <NCard size="small" title="历史字段数据画像 vs 当前字段数据画像（辅助判断是否为同类含义）" class="mb-4">
        <div class="grid grid-cols-3 border-b border-neutral-200 pb-1.5 text-xs font-semibold dark:border-neutral-700">
          <div>画像维度</div>
          <div class="text-emerald-700 dark:text-emerald-400">历史共识字段特征</div>
          <div class="text-amber-700 dark:text-amber-400">当前表字段特征</div>
        </div>
        <div
          v-for="row in fingerprintRows"
          :key="row.label"
          class="grid grid-cols-3 border-b border-neutral-100 py-1.5 text-xs last:border-none dark:border-neutral-800"
        >
          <div class="text-neutral-500">{{ row.label }}</div>
          <div class="font-mono">{{ row.priorVal }}</div>
          <div class="font-mono">{{ row.currVal }}</div>
        </div>
      </NCard>

      <!-- 业务特例差异理由输入框 -->
      <div v-if="showReasonInput" class="mb-2">
        <div class="mb-1 text-xs font-medium text-amber-700">请填写业务特例差异说明（不污染全局群体共识权重）：</div>
        <NInput
          v-model:value="exceptionReason"
          type="textarea"
          :rows="2"
          placeholder="例如：本表中 lxdh 实际登记的是单位固定座机号而非个人手机号"
        />
      </div>
    </template>

    <template #footer>
      <div class="flex flex-wrap items-center justify-between gap-2">
        <NButton size="small" quaternary @click="handleIgnore">仅忽略本次提醒</NButton>
        <NSpace>
          <NButton size="small" type="warning" secondary @click="handleConfirmException">
            {{ showReasonInput ? '提交业务特例并保留当前选择' : '确认为业务特例（保留当前选择）' }}
          </NButton>
          <NButton size="small" type="primary" @click="handleAdopt">
            采纳历史共识（切换为 {{ topConsensus?.priorDeName || '推荐项' }}）
          </NButton>
        </NSpace>
      </div>
    </template>
  </NModal>
</template>
