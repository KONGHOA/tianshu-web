<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { useLoading } from '@sa/hooks';
import { fetchSimulateUserAccess } from '@/service/api/system/user';
import { useThemeStore } from '@/store/modules/theme';
import {
  ACQUIRE_MODE_LABELS,
  CLEARANCE_LEVEL_META,
  ROLE_CATEGORY_META,
  resolveValidUntilMeta
} from '../../shared/rbac-helpers';

defineOptions({
  name: 'UserSimulateDrawer'
});

interface Props {
  targetUser?: Api.System.User | null;
}

const props = defineProps<Props>();

const visible = defineModel<boolean>('visible', {
  default: false
});

const themeStore = useThemeStore();
const { loading, startLoading, endLoading } = useLoading();

const simData = ref<Api.System.AuthSimulation | null>(null);
const probePermission = ref('');
const expandedDomainIds = ref<string[]>([]);

const viewScopeLabels: Record<string, string> = {
  ALL: '全平台视角',
  DEPT: '本部门及下级视角',
  MINE: '仅本人视角'
};

const validUntilMeta = computed(() => resolveValidUntilMeta(simData.value?.subject.validUntil));

async function loadSimulation(probe?: string) {
  if (!props.targetUser?.userId) return;
  startLoading();
  const { data, error } = await fetchSimulateUserAccess(props.targetUser.userId, probe?.trim() || undefined);
  if (!error && data) {
    simData.value = data;
  }
  endLoading();
}

function handleProbe() {
  loadSimulation(probePermission.value);
}

function toggleDomain(domainId: CommonType.IdType) {
  const key = String(domainId);
  if (expandedDomainIds.value.includes(key)) {
    expandedDomainIds.value = expandedDomainIds.value.filter(k => k !== key);
  } else {
    expandedDomainIds.value = [...expandedDomainIds.value, key];
  }
}

watch(visible, val => {
  if (val) {
    probePermission.value = '';
    expandedDomainIds.value = [];
    loadSimulation();
  }
});
</script>

<template>
  <NDrawer v-model:show="visible" display-directive="show" :width="840" class="max-w-95%">
    <NDrawerContent :title="`权限实效透视沙箱 — ${targetUser?.nickName ?? ''}`" :native-scrollbar="false" closable>
      <NSpin :show="loading">
        <div v-if="simData" class="sim-root flex flex-col gap-14px" :class="{ 'is-dark': themeStore.darkMode }">
          <!-- 1. 主体实效状态条 -->
          <div class="sim-card">
            <div class="flex flex-wrap items-center justify-between gap-8px">
              <div class="flex flex-wrap items-center gap-8px">
                <span class="text-15px font-600">{{ simData.subject.nickName }}</span>
                <span class="text-12px opacity-65 font-mono">{{ simData.subject.userName }}</span>
                <NTag :type="simData.subject.effectiveNow ? 'success' : 'error'" size="small" :bordered="false">
                  {{ simData.subject.effectiveNow ? '鉴权实效正常' : simData.subject.inactiveReason || '当前失活' }}
                </NTag>
                <NTag :type="validUntilMeta.tagType" size="small" :bordered="false">
                  有效期：{{ validUntilMeta.label }}
                </NTag>
              </div>
              <NButton size="tiny" quaternary type="primary" @click="loadSimulation(probePermission)">
                刷新实时编译态
              </NButton>
            </div>
            <div class="mt-8px flex flex-wrap gap-16px text-12px opacity-80">
              <span>所属机构：{{ simData.subject.deptName || '-' }}</span>
              <span v-if="simData.subject.deptGaOrgCode" class="font-mono">
                机构码：{{ simData.subject.deptGaOrgCode }}
              </span>
              <span>警号：{{ simData.subject.maskedPoliceNo || '-' }}</span>
              <span class="tabular-nums">
                合并生效权限：
                <strong>{{ simData.totalPermissionCount }}</strong>
                项
              </span>
            </div>
          </div>

          <!-- 2. 单权限码快速探针 -->
          <div class="sim-card">
            <div class="mb-8px text-13px font-600">单权限码实时裁决探针</div>
            <div class="flex gap-8px">
              <NInput
                v-model:value="probePermission"
                size="small"
                clearable
                placeholder="输入权限码快速核验（如 governance:catalog:review 或 monitor:operlog:list）"
                @keyup.enter="handleProbe"
              />
              <NButton type="primary" size="small" @click="handleProbe">测试裁决</NButton>
            </div>
            <NAlert
              v-if="simData.probeTrace"
              :type="simData.probeTrace.granted ? 'success' : 'error'"
              :bordered="false"
              class="mt-10px"
              :title="`${simData.probeTrace.permission} → ${simData.probeTrace.granted ? '放行' : '拒绝'}`"
            >
              <div class="text-12px">{{ simData.probeTrace.reason }}</div>
            </NAlert>
          </div>

          <!-- 3. 组织数据范围 × 数据安全许可画像（双列） -->
          <NGrid :cols="24" :x-gap="12" :y-gap="12" responsive="screen" item-responsive>
            <NGi span="24 m:12">
              <div class="sim-card h-full">
                <div class="mb-8px text-13px font-600">组织数据可见范围</div>
                <div class="flex flex-wrap items-center gap-6px mb-8px">
                  <NTag type="info" size="small" :bordered="false">{{ simData.dataScope.summary }}</NTag>
                  <NTag type="primary" size="small" :bordered="false">
                    运维视角上限：{{
                      viewScopeLabels[simData.dataScope.taskOpsMaxViewScope] || simData.dataScope.taskOpsMaxViewScope
                    }}
                  </NTag>
                </div>
                <div v-if="simData.dataScope.visibleDeptNames.length > 0" class="flex flex-wrap gap-6px">
                  <NTag
                    v-for="dept in simData.dataScope.visibleDeptNames.slice(0, 12)"
                    :key="dept"
                    size="tiny"
                    :bordered="false"
                  >
                    {{ dept }}
                  </NTag>
                  <span v-if="simData.dataScope.visibleDeptNames.length > 12" class="text-12px opacity-60">
                    共 {{ simData.dataScope.visibleDeptIds.length }} 个机构
                  </span>
                </div>
                <div v-else class="text-12px opacity-65">
                  {{ simData.dataScope.allDataVisible ? '覆盖全租户全部机构数据' : '仅限本人创建或负责的数据记录' }}
                </div>
              </div>
            </NGi>

            <NGi span="24 m:12">
              <div class="sim-card h-full">
                <div class="mb-8px text-13px font-600">数据安全许可画像</div>
                <div class="flex flex-wrap items-center gap-6px mb-8px">
                  <NTag
                    :type="CLEARANCE_LEVEL_META[simData.securityProfile.effectiveClearanceLevel]?.tagType ?? 'default'"
                    size="small"
                    :bordered="false"
                  >
                    生效许可：{{
                      CLEARANCE_LEVEL_META[simData.securityProfile.effectiveClearanceLevel]?.label ??
                      simData.securityProfile.effectiveClearanceLevel
                    }}
                  </NTag>
                  <NTag v-if="simData.securityProfile.cappedByRoleCeiling" type="warning" size="tiny" :bordered="false">
                    已按角色上限收敛（申报 {{ simData.securityProfile.declaredClearanceLevel }}）
                  </NTag>
                </div>
                <div class="flex flex-col gap-6px text-12px">
                  <div>
                    允许获取方式：
                    <NTag
                      v-for="m in simData.securityProfile.effectiveAcquireModes"
                      :key="m"
                      size="tiny"
                      :bordered="false"
                      class="mr-4px"
                    >
                      {{ ACQUIRE_MODE_LABELS[m] || m }} ({{ m }})
                    </NTag>
                    <span v-if="simData.securityProfile.effectiveAcquireModes.length === 0" class="opacity-60">无</span>
                  </div>
                  <div class="flex flex-wrap gap-8px opacity-85">
                    <span>三员分立强控：{{ simData.securityProfile.threeAdminModeEnabled ? '已开启' : '未开启' }}</span>
                    <span>审计日志查阅：{{ simData.securityProfile.auditLogReadable ? '允许' : '禁止' }}</span>
                    <span>
                      审计日志删除：{{ simData.securityProfile.auditLogDeletable ? '允许' : '禁止（防篡改）' }}
                    </span>
                  </div>
                </div>
              </div>
            </NGi>
          </NGrid>

          <!-- 4. 角色绑定清单（生效 vs 过期/停用） -->
          <div class="sim-card">
            <div class="mb-8px text-13px font-600">
              角色绑定解析（生效 {{ simData.activeRoles.length }} 个 · 失效/过期 {{ simData.inactiveRoles.length }} 个）
            </div>
            <div v-if="simData.activeRoles.length > 0" class="flex flex-col gap-6px">
              <div v-for="r in simData.activeRoles" :key="r.roleId" class="role-pill-row">
                <div class="flex flex-wrap items-center gap-6px">
                  <NTag type="success" size="tiny" :bordered="false">生效中</NTag>
                  <span class="text-13px font-500">{{ r.roleName }}</span>
                  <span class="text-12px opacity-60 font-mono">{{ r.roleKey }}</span>
                  <NTag :type="ROLE_CATEGORY_META[r.roleCategory]?.tagType ?? 'default'" size="tiny" :bordered="false">
                    {{ ROLE_CATEGORY_META[r.roleCategory]?.label ?? r.roleCategory }}
                  </NTag>
                </div>
                <div class="text-12px opacity-75 tabular-nums">
                  上限 {{ r.maxClearanceLevel }} ·
                  {{ r.permissionCount < 0 ? '全部权限' : `${r.permissionCount} 项权限` }}
                  <span v-if="r.expiresAt">· 临时截止 {{ r.expiresAt }}</span>
                </div>
              </div>
            </div>
            <div v-if="simData.inactiveRoles.length > 0" class="mt-8px flex flex-col gap-6px">
              <div v-for="r in simData.inactiveRoles" :key="r.roleId" class="role-pill-row opacity-70">
                <div class="flex flex-wrap items-center gap-6px">
                  <NTag type="error" size="tiny" :bordered="false">{{ r.inactiveReason || '未生效' }}</NTag>
                  <span class="text-13px">{{ r.roleName }}</span>
                  <span class="text-12px font-mono">{{ r.roleKey }}</span>
                </div>
                <div class="text-12px tabular-nums">
                  <span v-if="r.expiresAt">截止 {{ r.expiresAt }}</span>
                  <span v-if="r.grantReason">· {{ r.grantReason }}</span>
                </div>
              </div>
            </div>
            <NEmpty
              v-if="simData.activeRoles.length === 0 && simData.inactiveRoles.length === 0"
              description="该账号尚未绑定任何角色"
            />
          </div>

          <!-- 5. 11 大业务域权限覆盖度与角色来源溯源 -->
          <div class="sim-card">
            <div class="mb-8px text-13px font-600">各业务中心生效权限分布（点击展开查看权限角色归属）</div>
            <div class="flex flex-col gap-8px">
              <div v-for="d in simData.domainSummaries" :key="d.domainMenuId" class="domain-bar-item">
                <div
                  class="flex cursor-pointer items-center justify-between gap-12px select-none"
                  @click="toggleDomain(d.domainMenuId)"
                >
                  <span class="w-130px text-12px font-500">{{ d.domainName }}</span>
                  <div class="flex-1">
                    <NProgress
                      type="line"
                      :percentage="d.totalCount > 0 ? Math.round((d.grantedCount / d.totalCount) * 100) : 0"
                      :show-indicator="false"
                      :height="6"
                      :status="d.grantedCount > 0 ? 'success' : 'default'"
                    />
                  </div>
                  <span class="w-64px text-right text-12px opacity-75 tabular-nums">
                    {{ d.grantedCount }} / {{ d.totalCount }}
                  </span>
                </div>
                <div
                  v-if="expandedDomainIds.includes(String(d.domainMenuId)) && d.grantedPermissions.length > 0"
                  class="mt-8px flex flex-wrap gap-6px pl-8px"
                >
                  <NTooltip v-for="perm in d.grantedPermissions" :key="perm" trigger="hover">
                    <template #trigger>
                      <NTag size="tiny" :bordered="false" class="font-mono">{{ perm }}</NTag>
                    </template>
                    授予来源：{{ (simData.permissionSources[perm] || ['超级管理员']).join('、') }}
                  </NTooltip>
                </div>
              </div>
            </div>
          </div>
        </div>
      </NSpin>
    </NDrawerContent>
  </NDrawer>
</template>

<style scoped>
.sim-card {
  padding: 12px 14px;
  border-radius: 8px;
  border: 1px solid rgba(15, 23, 42, 0.1);
  background: rgba(15, 23, 42, 0.015);
}

.sim-root.is-dark .sim-card {
  border-color: rgba(255, 255, 255, 0.12);
  background: rgba(255, 255, 255, 0.03);
}

.role-pill-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 6px 10px;
  border-radius: 6px;
  background: rgba(15, 23, 42, 0.04);
}

.sim-root.is-dark .role-pill-row {
  background: rgba(255, 255, 255, 0.05);
}

.domain-bar-item {
  padding: 6px 8px;
  border-radius: 6px;
  border: 1px solid rgba(15, 23, 42, 0.08);
}

.sim-root.is-dark .domain-bar-item {
  border-color: rgba(255, 255, 255, 0.1);
}
</style>
