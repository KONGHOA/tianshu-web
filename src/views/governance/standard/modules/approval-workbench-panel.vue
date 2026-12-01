<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue';
import { fetchStdApprovalDecision, fetchStdApprovalOrders, fetchStdWithdrawOrder } from '@/service/api/governance';
import DeFormDrawer from '../components/de-form-drawer.vue';
import DqFormDrawer from '../components/dq-form-drawer.vue';
import {
  ACTION_TYPE_LABEL_MAP,
  GA_ROLE_FULL_NAME_MAP,
  ORDER_STATUS_LABEL_MAP,
  ORDER_STATUS_TAG_MAP,
  QUICK_APPROVAL_OPINIONS,
  TARGET_TYPE_LABEL_MAP,
  formatPendingReviewLabel
} from '../components/std-constants';

defineOptions({ name: 'StdApprovalWorkbenchPanel' });

interface Props {
  userAuth?: Api.GovernanceStandard.StdUserApprovalAuth | null;
}

const props = withDefaults(defineProps<Props>(), {
  userAuth: null
});
const emit = defineEmits<{ (e: 'changed'): void }>();

type QueueViewMode = 'MY_TODO' | 'MY_SUBMITTED' | 'MY_RETURNED' | 'ALL';

const loading = ref(false);
const acting = ref(false);
const viewMode = ref<QueueViewMode>('MY_SUBMITTED');
const allStatusFilter = ref<string>('PENDING');
const targetTypeFilter = ref<string | null>(null);
const keyword = ref('');
const orders = ref<Api.GovernanceStandard.StdChangeOrder[]>([]);
const selectedOrder = ref<Api.GovernanceStandard.StdChangeOrder | null>(null);
const opinion = ref('');
const opinionError = ref('');
const opinionInputRef = ref<{ focus?: () => void } | null>(null);
const initializedScope = ref(false);

// 退回单再次编辑抽屉
const resubmitDeShow = ref(false);
const resubmitDqShow = ref(false);
const resubmitOrder = ref<Api.GovernanceStandard.StdChangeOrder | null>(null);

const hasApprovalPower = computed(() => Boolean(props.userAuth && props.userAuth.approvalRoles.length > 0));

const isSelectedOrderOwner = computed(() => {
  if (!selectedOrder.value || !props.userAuth) return false;
  if (props.userAuth.superAdmin) return true;
  if (!props.userAuth.userId || !selectedOrder.value.createBy) return false;
  return String(selectedOrder.value.createBy) === String(props.userAuth.userId);
});

const hasNodeApprovalPerm = computed(() => {
  if (!selectedOrder.value || !props.userAuth) return false;
  if (props.userAuth.superAdmin) return true;
  return props.userAuth.approvalRoles.includes(selectedOrder.value.requiredRole);
});

const isSelfReviewBlocked = computed(() => {
  if (!selectedOrder.value || !props.userAuth) return false;
  if (props.userAuth.superAdmin) return false;
  if (!props.userAuth.userId || !selectedOrder.value.createBy) return false;
  return String(selectedOrder.value.createBy) === String(props.userAuth.userId);
});

const canReviewSelected = computed(() => {
  if (!selectedOrder.value || selectedOrder.value.orderStatus !== 'PENDING') return false;
  return hasNodeApprovalPerm.value && !isSelfReviewBlocked.value;
});

async function loadOrders() {
  loading.value = true;
  try {
    let scope: 'MY_TODO' | 'MY_SUBMITTED' | 'ALL' = 'ALL';
    let orderStatus: string | undefined;

    if (viewMode.value === 'MY_TODO') {
      scope = 'MY_TODO';
    } else if (viewMode.value === 'MY_SUBMITTED') {
      scope = 'MY_SUBMITTED';
    } else if (viewMode.value === 'MY_RETURNED') {
      scope = props.userAuth?.superAdmin ? 'ALL' : 'MY_SUBMITTED';
      orderStatus = 'RETURNED';
    } else {
      scope = 'ALL';
      orderStatus = allStatusFilter.value || undefined;
    }

    const { data, error } = await fetchStdApprovalOrders({
      scope,
      orderStatus,
      targetType: targetTypeFilter.value || undefined,
      keyword: keyword.value || undefined
    });
    if (!error && data) {
      orders.value = data;
      if (selectedOrder.value) {
        const refreshed = data.find(o => String(o.orderId) === String(selectedOrder.value?.orderId));
        selectedOrder.value = refreshed || data[0] || null;
      } else {
        selectedOrder.value = data[0] || null;
      }
    }
  } finally {
    loading.value = false;
  }
}

async function handleDecision(action: 'APPROVE' | 'RETURN' | 'REJECT') {
  if (!selectedOrder.value) return;
  opinionError.value = '';
  if ((action === 'RETURN' || action === 'REJECT') && !opinion.value.trim()) {
    opinionError.value =
      action === 'RETURN'
        ? '退回修改时必须填写明确的审批修改意见，请填写后重试'
        : '否决并归档时必须填写明确的否决理由，请填写后重试';
    window.$message?.warning(opinionError.value);
    opinionInputRef.value?.focus?.();
    return;
  }
  acting.value = true;
  try {
    const { error } = await fetchStdApprovalDecision(selectedOrder.value.orderId, {
      action,
      opinion: opinion.value.trim() || undefined
    });
    if (!error) {
      window.$message?.success(
        action === 'APPROVE'
          ? '审批通过，已流转至下一节点或原子生效'
          : action === 'RETURN'
            ? '已退回原提交人修改（提交人可直接编辑重提）'
            : '已否决并永久归档至未批准库'
      );
      opinion.value = '';
      opinionError.value = '';
      await loadOrders();
      emit('changed');
    }
  } finally {
    acting.value = false;
  }
}

async function handleWithdraw(order: Api.GovernanceStandard.StdChangeOrder) {
  const { error } = await fetchStdWithdrawOrder(order.orderId, '提交人主动撤回');
  if (!error) {
    window.$message?.success('审批单已撤回');
    await loadOrders();
    emit('changed');
  }
}

function handleOpenResubmit(order: Api.GovernanceStandard.StdChangeOrder) {
  resubmitOrder.value = order;
  if (order.targetType === 'DE') {
    resubmitDeShow.value = true;
  } else if (order.targetType === 'DQ') {
    resubmitDqShow.value = true;
  } else {
    window.$message?.info('请前往「标准代码集」页签修改该代码集并重新提交审批');
  }
}

async function focusOrder(orderId?: CommonType.IdType | null) {
  if (!orderId) return;
  viewMode.value = 'ALL';
  allStatusFilter.value = '';
  initializedScope.value = true;
  await loadOrders();
  const found = orders.value.find(o => String(o.orderId) === String(orderId));
  if (found) {
    selectedOrder.value = found;
  }
}

watch(
  () => [opinion.value, selectedOrder.value?.orderId],
  () => {
    if (opinionError.value && opinion.value.trim()) {
      opinionError.value = '';
    }
  }
);

watch(
  () => selectedOrder.value?.orderId,
  () => {
    opinionError.value = '';
  }
);

watch(
  () => props.userAuth,
  auth => {
    if (auth && !initializedScope.value) {
      initializedScope.value = true;
      viewMode.value = auth.approvalRoles.length > 0 ? 'MY_TODO' : 'MY_SUBMITTED';
      loadOrders();
    }
  },
  { immediate: true }
);

defineExpose({ reload: loadOrders, focusOrder });

onMounted(() => {
  if (!initializedScope.value) {
    loadOrders();
  }
});
</script>

<template>
  <div class="grid grid-cols-1 gap-12px lg:grid-cols-12">
    <!-- 左侧队列：按真实账户权限动态呈现视角 -->
    <NCard size="small" class="lg:col-span-5" content-class="!p-12px">
      <div class="mb-10px flex flex-wrap items-center gap-6px">
        <NRadioGroup v-model:value="viewMode" size="small" @update:value="loadOrders">
          <NRadioButton v-if="hasApprovalPower" value="MY_TODO">我的待审</NRadioButton>
          <NRadioButton value="MY_SUBMITTED">我提交的</NRadioButton>
          <NRadioButton value="MY_RETURNED">退回待改</NRadioButton>
          <NRadioButton value="ALL">全部进度</NRadioButton>
        </NRadioGroup>
        <NSelect
          v-if="viewMode === 'ALL'"
          v-model:value="allStatusFilter"
          size="small"
          class="w-100px"
          :options="[
            { label: '审批中', value: 'PENDING' },
            { label: '退回修改', value: 'RETURNED' },
            { label: '已批准', value: 'APPROVED' },
            { label: '全部状态', value: '' }
          ]"
          @update:value="loadOrders"
        />
      </div>

      <div class="mb-10px flex gap-6px">
        <NInput
          v-model:value="keyword"
          size="small"
          clearable
          placeholder="搜索单号/编码/名称..."
          @keyup.enter="loadOrders"
        />
        <NSelect
          v-model:value="targetTypeFilter"
          size="small"
          clearable
          class="w-120px"
          placeholder="类型"
          :options="[
            { label: '数据元 DE', value: 'DE' },
            { label: '限定词 DQ', value: 'DQ' },
            { label: '代码集 CS', value: 'CODE_SET' }
          ]"
          @update:value="loadOrders"
        />
        <NButton size="small" @click="loadOrders">刷新</NButton>
      </div>

      <NSpin :show="loading">
        <div class="max-h-560px overflow-y-auto flex-col gap-6px">
          <div
            v-for="order in orders"
            :key="String(order.orderId)"
            class="cursor-pointer rounded-6px border p-10px transition-all"
            :class="
              String(selectedOrder?.orderId) === String(order.orderId)
                ? 'border-primary bg-primary/5'
                : 'border-slate-200 hover:border-primary/40 dark:border-slate-700'
            "
            @click="selectedOrder = order"
          >
            <div class="flex items-center justify-between gap-6px">
              <div class="flex items-center gap-6px truncate">
                <NTag size="tiny" type="info">{{ TARGET_TYPE_LABEL_MAP[order.targetType] || order.targetType }}</NTag>
                <span class="truncate font-semibold text-13px">{{ order.targetName }}</span>
              </div>
              <NTag size="tiny" :type="ORDER_STATUS_TAG_MAP[order.orderStatus] || 'default'">
                {{ ORDER_STATUS_LABEL_MAP[order.orderStatus] || order.orderStatus }}
              </NTag>
            </div>
            <div class="mt-4px flex flex-wrap items-center justify-between text-11px text-slate-500">
              <span class="font-mono">{{ order.orderNo }} · {{ order.targetInternalId }}</span>
              <span>
                {{ ACTION_TYPE_LABEL_MAP[order.actionType] }} ·
                <b>{{ formatPendingReviewLabel(order.requiredRole, order.stage) }}</b>
              </span>
            </div>
          </div>
          <NEmpty
            v-if="!loading && orders.length === 0"
            :description="viewMode === 'MY_TODO' ? '当前暂无需要您审批的待办单据' : '当前队列暂无审批记录'"
            class="py-24px"
          />
        </div>
      </NSpin>
    </NCard>

    <!-- 右侧 Diff 与权限驱动审签区 -->
    <NCard size="small" class="lg:col-span-7" content-class="!p-14px">
      <template v-if="selectedOrder">
        <div class="border-b border-slate-200 pb-10px dark:border-slate-700">
          <div class="flex flex-wrap items-center justify-between gap-8px">
            <div class="flex flex-wrap items-center gap-6px">
              <span class="font-semibold text-15px">{{ selectedOrder.targetName }}</span>
              <NTag size="small" type="primary" class="font-mono">{{ selectedOrder.targetInternalId }}</NTag>
              <NTag size="small" type="info">{{ ACTION_TYPE_LABEL_MAP[selectedOrder.actionType] }}</NTag>
              <NTag size="small" :type="ORDER_STATUS_TAG_MAP[selectedOrder.orderStatus]">
                {{ selectedOrder.stage }} · {{ formatPendingReviewLabel(selectedOrder.requiredRole) }}
              </NTag>
            </div>
            <div class="font-mono text-12px text-slate-500">
              版本演进：V{{ selectedOrder.baseVersion || '1.0' }} →
              <b class="text-primary">V{{ selectedOrder.proposedVersion }}</b>
            </div>
          </div>
          <div class="mt-6px text-12px text-slate-500">
            单号：{{ selectedOrder.orderNo }} · 提交人：{{ selectedOrder.submitterName || '-' }}（{{
              selectedOrder.submitOrg || '-'
            }}）· 理由：{{ selectedOrder.changeReason || '无补充说明' }}
          </div>
        </div>

        <!-- 变更字段级红绿 Diff -->
        <div class="mt-12px">
          <div class="mb-6px font-semibold text-13px">
            字段级变更对比 Diff（涵盖全部标准属性与可执行治理绑定，共 {{ selectedOrder.diffOps?.length || 0 }} 处变化）
          </div>
          <NTable v-if="selectedOrder.diffOps && selectedOrder.diffOps.length > 0" size="small" :bordered="false">
            <thead>
              <tr>
                <th class="w-150px">属性项（分类）</th>
                <th class="w-60px">级别</th>
                <th>变更前 (Before)</th>
                <th>拟生效 (After)</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="d in selectedOrder.diffOps" :key="d.field">
                <td>
                  <div class="font-medium text-12px">{{ d.label }}</div>
                  <div class="text-11px text-slate-400">{{ d.category }}</div>
                </td>
                <td>
                  <NTag size="tiny" :type="d.mandatory ? 'error' : 'info'">{{ d.mandatory ? '必选' : '非必选' }}</NTag>
                </td>
                <td class="bg-rose-50/60 font-mono text-11px text-rose-700 dark:bg-rose-950/30 dark:text-rose-300">
                  {{ d.before || '(空)' }}
                </td>
                <td
                  class="bg-emerald-50/60 font-mono text-11px text-emerald-700 dark:bg-emerald-950/30 dark:text-emerald-300"
                >
                  {{ d.after || '(空)' }}
                </td>
              </tr>
            </tbody>
          </NTable>
          <NAlert v-else type="info" :bordered="false" class="text-12px">
            本单为首次新增注册或整单废止，无字段级变更差异。
          </NAlert>
        </div>

        <!-- 权限驱动审签区：无权或触发审提分离时彻底隐藏裁决操作，只展示只读进度 -->
        <div
          v-if="selectedOrder.orderStatus === 'PENDING' || selectedOrder.orderStatus === 'RETURNED'"
          class="mt-14px rounded-6px border border-slate-200 p-12px dark:border-slate-700"
        >
          <!-- 场景 1：被退回修改（仅原提交人或超管可修改重提 / 撤回） -->
          <template v-if="selectedOrder.orderStatus === 'RETURNED'">
            <div class="flex flex-wrap items-center justify-between gap-8px">
              <span class="text-12px text-rose-600">
                {{
                  isSelectedOrderOwner
                    ? '本单已被退回修改，您可基于原提案二次编辑并重新提审：'
                    : '本单已被退回原提交人修改中（只读查看进度）。'
                }}
              </span>
              <NSpace v-if="isSelectedOrderOwner" size="small">
                <NButton size="small" type="primary" @click="handleOpenResubmit(selectedOrder)">
                  编辑退回提案并重提
                </NButton>
                <NButton size="small" quaternary type="error" @click="handleWithdraw(selectedOrder)">撤回</NButton>
              </NSpace>
            </div>
          </template>

          <!-- 场景 2：在途待审且当前账户具备本节点真实审批权限（且非自审） -->
          <template v-else-if="canReviewSelected">
            <div class="mb-6px flex flex-wrap items-center justify-between gap-6px text-12px">
              <span class="font-semibold">
                GA/T 541 节点审签裁决（以您已获授权的 [{{ selectedOrder.requiredRole }}] 角色执行）
              </span>
              <NTag
                v-if="userAuth?.superAdmin && String(selectedOrder.createBy) === String(userAuth?.userId)"
                size="tiny"
                type="info"
              >
                超级管理员单人联调豁免
              </NTag>
            </div>
            <div class="mb-6px flex flex-wrap gap-4px">
              <NTag
                v-for="(tpl, i) in QUICK_APPROVAL_OPINIONS"
                :key="i"
                size="tiny"
                class="cursor-pointer"
                @click="opinion = tpl"
              >
                快捷意见 {{ i + 1 }}
              </NTag>
            </div>
            <NInput
              ref="opinionInputRef"
              v-model:value="opinion"
              type="textarea"
              :rows="2"
              :status="opinionError ? 'error' : undefined"
              placeholder="输入审批意见（退回/否决必填）..."
            />
            <div
              v-if="opinionError"
              role="alert"
              aria-live="assertive"
              class="mt-4px text-12px font-medium text-rose-600 dark:text-rose-400"
            >
              {{ opinionError }}
            </div>
            <div class="mt-8px flex items-center justify-between">
              <NButton v-if="isSelectedOrderOwner" size="small" quaternary @click="handleWithdraw(selectedOrder)">
                撤回申请
              </NButton>
              <span v-else />
              <NSpace>
                <NButton size="small" type="warning" :loading="acting" @click="handleDecision('RETURN')">
                  退回修改
                </NButton>
                <NButton size="small" type="error" :loading="acting" @click="handleDecision('REJECT')">
                  否决并永久归档
                </NButton>
                <NButton size="small" type="primary" :loading="acting" @click="handleDecision('APPROVE')">
                  审查通过
                </NButton>
              </NSpace>
            </div>
          </template>

          <!-- 场景 3：在途待审但当前账户无该节点审批权 / 触发审提分离回避（只读展示进度） -->
          <template v-else>
            <div class="flex flex-wrap items-center justify-between gap-8px">
              <div class="text-12px text-slate-600 dark:text-slate-300">
                <template v-if="hasNodeApprovalPerm && isSelfReviewBlocked">
                  <b>审提分离回避：</b>
                  本单由您本人提交，当前处于「{{
                    GA_ROLE_FULL_NAME_MAP[selectedOrder.requiredRole] || selectedOrder.requiredRole
                  }}」环节，请由其他具备审批权限的审核员处理。
                </template>
                <template v-else>
                  当前处于
                  <b>「{{ GA_ROLE_FULL_NAME_MAP[selectedOrder.requiredRole] || selectedOrder.requiredRole }}」</b>
                  环节（阶段：{{ selectedOrder.stage }}）；您当前账户未获该节点审批授权，仅可只读跟踪进度。
                </template>
              </div>
              <NButton
                v-if="isSelectedOrderOwner"
                size="small"
                secondary
                type="warning"
                @click="handleWithdraw(selectedOrder)"
              >
                撤回本人申请
              </NButton>
            </div>
          </template>
        </div>

        <!-- 完整审计流转链 -->
        <div class="mt-14px">
          <div class="mb-6px font-semibold text-13px">审批审计流转记录</div>
          <NTimeline>
            <NTimelineItem
              v-for="(log, idx) in selectedOrder.auditLogs || []"
              :key="idx"
              :type="log.action.includes('REJECT') ? 'error' : log.action.includes('RETURN') ? 'warning' : 'success'"
              :title="`[${log.role}] ${log.operator} · ${log.action} (${log.fromStage} → ${log.toStage})`"
              :content="log.opinion"
              :time="log.time"
            />
          </NTimeline>
        </div>
      </template>
      <NEmpty v-else description="请从左侧选择一张 GA/T 541 审批单查看详情" class="py-48px" />
    </NCard>

    <DeFormDrawer
      v-model:show="resubmitDeShow"
      :resubmit-order="resubmitOrder"
      @saved="
        loadOrders();
        emit('changed');
      "
    />
    <DqFormDrawer
      v-model:show="resubmitDqShow"
      :resubmit-order="resubmitOrder"
      @saved="
        loadOrders();
        emit('changed');
      "
    />
  </div>
</template>
