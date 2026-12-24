<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { useLoading } from '@sa/hooks';
import {
  fetchExecuteUserOffboarding,
  fetchGetUserSelect,
  fetchInspectUserOffboardingAssets
} from '@/service/api/system/user';
import { useThemeStore } from '@/store/modules/theme';

defineOptions({
  name: 'UserOffboardingModal'
});

interface Props {
  targetUser?: Api.System.User | null;
  defaultAction?: 'HANDOVER_ONLY' | 'DISABLE' | 'DELETE';
}

const props = withDefaults(defineProps<Props>(), {
  targetUser: null,
  defaultAction: 'DISABLE'
});

interface Emits {
  (e: 'completed'): void;
}

const emit = defineEmits<Emits>();

const visible = defineModel<boolean>('visible', {
  default: false
});

const themeStore = useThemeStore();
const { loading, startLoading, endLoading } = useLoading();
const { loading: submitting, startLoading: startSubmitting, endLoading: endSubmitting } = useLoading();

const inspectData = ref<Api.System.UserOffboardingInspect | null>(null);
const candidateUsers = ref<Api.System.User[]>([]);
const toOwnerUserId = ref<CommonType.IdType | null>(null);
const action = ref<'HANDOVER_ONLY' | 'DISABLE' | 'DELETE'>('DISABLE');
const reason = ref('');

const actionOptions = [
  { label: '移交在手资产并停用账号（推荐）', value: 'DISABLE' },
  { label: '仅移交在手资产（保留账号正常）', value: 'HANDOVER_ONLY' },
  { label: '移交在手资产并删除账号', value: 'DELETE' }
];

const candidateOptions = computed(() =>
  candidateUsers.value
    .filter(u => String(u.userId) !== String(props.targetUser?.userId))
    .map(u => ({
      label: `${u.nickName}（${u.userName}）`,
      value: u.userId
    }))
);

const needTargetOwner = computed(() => (inspectData.value?.totalAssetCount ?? 0) > 0);

const canSubmit = computed(() => {
  if (!inspectData.value) return false;
  if (needTargetOwner.value && !toOwnerUserId.value) return false;
  return true;
});

const submitLabel = computed(() => {
  if (action.value === 'DELETE') {
    return needTargetOwner.value ? '交接并删除账号' : '确认删除账号';
  }
  if (action.value === 'HANDOVER_ONLY') {
    return '确认移交资产';
  }
  return needTargetOwner.value ? '交接并停用账号' : '确认停用账号';
});

async function loadInspectData() {
  if (!props.targetUser?.userId) return;
  action.value = props.defaultAction;
  toOwnerUserId.value = null;
  reason.value = '';
  inspectData.value = null;

  startLoading();
  const [inspectRes, userRes] = await Promise.all([
    fetchInspectUserOffboardingAssets(props.targetUser.userId),
    fetchGetUserSelect()
  ]);
  if (!inspectRes.error && inspectRes.data) {
    inspectData.value = inspectRes.data;
  }
  if (!userRes.error && userRes.data) {
    candidateUsers.value = userRes.data;
  }
  endLoading();
}

async function handleConfirm() {
  if (!props.targetUser?.userId || !canSubmit.value) return;
  startSubmitting();
  const { data, error } = await fetchExecuteUserOffboarding({
    userId: props.targetUser.userId,
    toOwnerUserId: toOwnerUserId.value,
    action: action.value,
    reason: reason.value.trim() || undefined
  });
  endSubmitting();
  if (error) return;

  const actionText =
    action.value === 'DISABLE'
      ? '已完成交接并停用账号（在线会话已即时撤销）'
      : action.value === 'DELETE'
        ? '已完成交接并删除账号'
        : '已完成跨模块责任资产移交';
  window.$message?.success(`${actionText}（移交 ${data?.totalHandedOver ?? 0} 项资产）`);
  visible.value = false;
  emit('completed');
}

watch(visible, val => {
  if (val) {
    loadInspectData();
  }
});
</script>

<template>
  <NModal
    v-model:show="visible"
    preset="card"
    :title="`离岗与资产交接向导 — ${targetUser?.nickName ?? ''}`"
    class="w-640px max-w-94%"
    :bordered="false"
  >
    <NSpin :show="loading">
      <div class="offboarding-root flex flex-col gap-14px" :class="{ 'is-dark': themeStore.darkMode }">
        <NAlert
          v-if="inspectData && inspectData.totalAssetCount > 0"
          :type="inspectData.blockingAssetCount > 0 ? 'warning' : 'info'"
          :bordered="false"
        >
          该用户当前名下共有
          <strong class="tabular-nums">{{ inspectData.totalAssetCount }}</strong>
          项责任资产（其中
          <strong class="tabular-nums">{{ inspectData.blockingAssetCount }}</strong>
          项为在运行任务或待办工单）。请指定在岗接任人完成原子移交，避免产生无主孤儿任务。
        </NAlert>

        <NAlert v-else-if="inspectData" type="success" :bordered="false">
          该用户当前名下无未交接的跨模块责任资产，可安全执行账号状态变更。
        </NAlert>

        <!-- 跨模块在手资产清单 -->
        <div v-if="inspectData && inspectData.domains.some(d => d.count > 0)" class="flex flex-col gap-8px">
          <div
            v-for="domain in inspectData.domains.filter(d => d.count > 0)"
            :key="domain.domainCode"
            class="asset-domain-card"
          >
            <div class="flex items-center justify-between">
              <div class="flex items-center gap-8px">
                <span class="text-13px font-600">{{ domain.domainLabel }}</span>
                <NTag v-if="domain.blocking" type="error" size="tiny" :bordered="false">阻塞直停</NTag>
                <NTag v-else type="default" size="tiny" :bordered="false">随同移交</NTag>
              </div>
              <NTag type="primary" size="small" :bordered="false" class="tabular-nums">{{ domain.count }} 项</NTag>
            </div>
            <div v-if="domain.samples.length > 0" class="mt-6px flex flex-wrap gap-6px">
              <NTag v-for="item in domain.samples.slice(0, 5)" :key="item.id" size="tiny" :bordered="false">
                {{ item.name || item.code }}
              </NTag>
              <span v-if="domain.count > 5" class="ts-meta-text text-12px tabular-nums">
                等共 {{ domain.count }} 项…
              </span>
            </div>
          </div>
        </div>

        <!-- 交接参数 -->
        <NForm label-placement="top" size="small">
          <NFormItem label="执行动作">
            <NSelect v-model:value="action" :options="actionOptions" />
          </NFormItem>
          <NFormItem v-if="needTargetOwner" label="指定资产接任人（必填）">
            <NSelect
              v-model:value="toOwnerUserId"
              :options="candidateOptions"
              filterable
              clearable
              placeholder="请选择在岗接任人..."
            />
          </NFormItem>
          <NFormItem label="交接事由说明">
            <NInput
              v-model:value="reason"
              type="textarea"
              :rows="2"
              placeholder="如：岗位轮换、借调到期或外协项目结项交接"
            />
          </NFormItem>
        </NForm>
      </div>
    </NSpin>

    <template #footer>
      <NSpace justify="end" :size="12">
        <NButton @click="visible = false">取消</NButton>
        <NButton
          :type="action === 'DELETE' ? 'error' : 'primary'"
          :loading="submitting"
          :disabled="!canSubmit"
          @click="handleConfirm"
        >
          {{ submitLabel }}
        </NButton>
      </NSpace>
    </template>
  </NModal>
</template>

<style scoped>
.offboarding-root {
  --ts-label-primary: #1d1d1f;
  --ts-label-tertiary: #6e6e73;
  --ts-surface: #f8f9fb;
  --ts-hairline: rgba(15, 23, 42, 0.08);
}

.offboarding-root.is-dark {
  --ts-label-primary: #f5f5f7;
  --ts-label-tertiary: #9898a0;
  --ts-surface: rgba(255, 255, 255, 0.035);
  --ts-hairline: rgba(255, 255, 255, 0.1);
}

.ts-meta-text {
  color: var(--ts-label-tertiary);
}

.asset-domain-card {
  padding: 12px 14px;
  border-radius: 10px;
  border: 1px solid var(--ts-hairline);
  background: var(--ts-surface);
  color: var(--ts-label-primary);
}
</style>
