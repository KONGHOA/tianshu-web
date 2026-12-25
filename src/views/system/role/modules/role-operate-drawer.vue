<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { jsonClone } from '@sa/utils';
import { useLoading } from '@sa/hooks';
import { dataScopeOptions } from '@/constants/business';
import {
  fetchCreateRole,
  fetchGetRoleDeptTreeSelect,
  fetchGetRolePermissionMatrix,
  fetchPreviewRoleImpact,
  fetchUpdateRole
} from '@/service/api/system/role';
import { useThemeStore } from '@/store/modules/theme';
import { useFormRules, useNaiveForm } from '@/hooks/common/form';
import { useDict } from '@/hooks/business/dict';
import { $t } from '@/locales';
import DeptTree from '@/components/custom/dept-tree.vue';
import {
  ACQUIRE_MODE_OPTIONS,
  CLEARANCE_LEVEL_OPTIONS,
  ROLE_CATEGORY_META,
  ROLE_CATEGORY_OPTIONS,
  formatAcquireModesCsv,
  inferMatrixDomainTier,
  parseAcquireModesCsv
} from '../../shared/rbac-helpers';

defineOptions({
  name: 'RoleOperateDrawer'
});

interface Props {
  operateType: NaiveUI.TableOperateType;
  rowData?: Api.System.Role | null;
  cloneSource?: Api.System.Role | null;
}

const props = defineProps<Props>();

interface Emits {
  (e: 'submitted'): void;
}

const emit = defineEmits<Emits>();

const visible = defineModel<boolean>('visible', {
  default: false
});

const themeStore = useThemeStore();
const { options: sysNormalDisableOptions } = useDict('sys_normal_disable', false);
const { formRef, validate, restoreValidation } = useNaiveForm();
const { createRequiredRule } = useFormRules();

const { loading: matrixLoading, startLoading: startMatrixLoading, endLoading: endMatrixLoading } = useLoading();
const { loading: deptLoading, startLoading: startDeptLoading, endLoading: endDeptLoading } = useLoading();
const { loading: previewLoading, startLoading: startPreviewLoading, endLoading: endPreviewLoading } = useLoading();
const { loading: submitLoading, startLoading: startSubmitLoading, endLoading: endSubmitLoading } = useLoading();

const title = computed(() => {
  if (props.operateType === 'add' && props.cloneSource) {
    return `复制角色（基于 ${props.cloneSource.roleName}）`;
  }
  return props.operateType === 'add' ? '新增角色' : '配置角色权限与安全范围';
});

const submitLabel = computed(() => (props.operateType === 'add' ? '创建角色' : '保存角色配置'));

type Model = Api.System.RoleOperateParams;

const model = ref<Model>(createDefaultModel());
const acquireModes = ref<string[]>(['04']);
const selectedTemplateId = ref<CommonType.IdType | null>(null);
const matrixSearch = ref('');
const expandedDomains = ref<string[]>([]);

const matrixData = ref<Api.System.RolePermissionMatrix | null>(null);
const checkedMenuSet = ref<Set<string>>(new Set());
const deptOptions = ref<Api.System.Dept[]>([]);
const impactPreview = ref<Api.System.RoleImpactPreview | null>(null);

const TIER_OPTIONS: Array<{ value: 'NONE' | 'VIEW' | 'OPERATE' | 'MANAGE'; label: string }> = [
  { value: 'NONE', label: '无权限' },
  { value: 'VIEW', label: '仅查看' },
  { value: 'OPERATE', label: '业务操作' },
  { value: 'MANAGE', label: '全量管理' }
];

function createDefaultModel(): Model {
  return {
    roleName: '',
    roleKey: '',
    roleSort: 10,
    roleCategory: 'BUSINESS',
    dataScope: '4',
    maxClearanceLevel: 'L2',
    allowedAcquireModes: '04',
    menuCheckStrictly: true,
    deptCheckStrictly: true,
    status: '0',
    menuIds: [],
    deptIds: [],
    remark: ''
  };
}

type RuleKey = Extract<keyof Model, 'roleName' | 'roleKey' | 'status' | 'dataScope'>;

const rules: Record<RuleKey, App.Global.FormRule> = {
  roleName: createRequiredRule('角色名称不能为空'),
  roleKey: createRequiredRule('角色标识不能为空'),
  status: createRequiredRule('角色状态不能为空'),
  dataScope: createRequiredRule('组织数据范围不能为空')
};

const isBuiltinRole = computed(() => props.operateType === 'edit' && model.value.builtinFlag === '1');

const templateOptions = computed(() =>
  (matrixData.value?.templates ?? []).map(tpl => ({
    label: `${tpl.roleName}（${ROLE_CATEGORY_META[tpl.roleCategory]?.label ?? tpl.roleCategory} · 上限 ${tpl.maxClearanceLevel}）`,
    value: tpl.roleId
  }))
);

const relatedSodRules = computed(() => {
  const key = (model.value.roleKey ?? '').trim().toLowerCase();
  if (!key || !matrixData.value?.sodRules?.length) return [];
  return matrixData.value.sodRules.filter(r => r.roleKeyA.toLowerCase() === key || r.roleKeyB.toLowerCase() === key);
});

const totalAvailableMenuCount = computed(() => {
  const ids = new Set<string>();
  for (const d of matrixData.value?.domains ?? []) {
    for (const id of d.manageMenuIds) ids.add(String(id));
  }
  return ids.size;
});

function formatMenuTitle(raw: string): string {
  if (!raw) return '';
  if (raw.startsWith('route.') || raw.startsWith('menu.')) {
    const translated = $t(raw as App.I18n.I18nKey);
    if (translated && translated !== raw) return translated;
  }
  return raw;
}

const filteredDomains = computed(() => {
  const domains = matrixData.value?.domains ?? [];
  const kw = matrixSearch.value.trim().toLowerCase();
  if (!kw) return domains;
  return domains
    .map(d => {
      if (d.domainName.toLowerCase().includes(kw)) return d;
      const pages = d.pages.filter(p => {
        const pageLabel = formatMenuTitle(p.menuName).toLowerCase();
        if (pageLabel.includes(kw) || p.perms.toLowerCase().includes(kw)) return true;
        return p.actions.some(a => a.actionName.toLowerCase().includes(kw) || a.perms.toLowerCase().includes(kw));
      });
      if (pages.length === 0) return null;
      return { ...d, pages };
    })
    .filter((d): d is Api.System.RoleMatrixDomainGroup => d !== null);
});

function getDomainTier(domain: Api.System.RoleMatrixDomainGroup) {
  return inferMatrixDomainTier(checkedMenuSet.value, domain.viewMenuIds, domain.operateMenuIds, domain.manageMenuIds);
}

function getDomainCheckedCount(domain: Api.System.RoleMatrixDomainGroup) {
  let count = 0;
  for (const id of domain.manageMenuIds) {
    if (checkedMenuSet.value.has(String(id))) count += 1;
  }
  return count;
}

function applyDomainTier(domain: Api.System.RoleMatrixDomainGroup, tier: 'NONE' | 'VIEW' | 'OPERATE' | 'MANAGE') {
  const next = new Set(checkedMenuSet.value);
  for (const id of domain.manageMenuIds) {
    next.delete(String(id));
  }
  const toAdd =
    tier === 'VIEW'
      ? domain.viewMenuIds
      : tier === 'OPERATE'
        ? domain.operateMenuIds
        : tier === 'MANAGE'
          ? domain.manageMenuIds
          : [];
  for (const id of toAdd) {
    next.add(String(id));
  }
  checkedMenuSet.value = next;
  scheduleImpactPreview();
}

function isPageChecked(page: Api.System.RoleMatrixPageModule): boolean {
  return checkedMenuSet.value.has(String(page.menuId));
}

function togglePage(page: Api.System.RoleMatrixPageModule, checked: boolean) {
  const next = new Set(checkedMenuSet.value);
  if (checked) {
    for (const anc of page.ancestorMenuIds) next.add(String(anc));
    next.add(String(page.menuId));
  } else {
    next.delete(String(page.menuId));
    for (const act of page.actions) next.delete(String(act.menuId));
  }
  checkedMenuSet.value = next;
  scheduleImpactPreview();
}

function isActionChecked(actionId: CommonType.IdType): boolean {
  return checkedMenuSet.value.has(String(actionId));
}

function toggleAction(page: Api.System.RoleMatrixPageModule, actionId: CommonType.IdType, checked: boolean) {
  const next = new Set(checkedMenuSet.value);
  if (checked) {
    for (const anc of page.ancestorMenuIds) next.add(String(anc));
    next.add(String(page.menuId));
    next.add(String(actionId));
  } else {
    next.delete(String(actionId));
  }
  checkedMenuSet.value = next;
  scheduleImpactPreview();
}

function toggleDomainExpand(domainId: CommonType.IdType) {
  const key = String(domainId);
  if (expandedDomains.value.includes(key)) {
    expandedDomains.value = expandedDomains.value.filter(k => k !== key);
  } else {
    expandedDomains.value = [...expandedDomains.value, key];
  }
}

function selectAllMenus() {
  const next = new Set<string>();
  for (const d of matrixData.value?.domains ?? []) {
    for (const id of d.manageMenuIds) next.add(String(id));
  }
  checkedMenuSet.value = next;
  scheduleImpactPreview();
}

function clearAllMenus() {
  checkedMenuSet.value = new Set();
  scheduleImpactPreview();
}

function applyTemplate(templateId: CommonType.IdType | null) {
  selectedTemplateId.value = templateId;
  if (!templateId) return;
  const tpl = matrixData.value?.templates.find(t => String(t.roleId) === String(templateId));
  if (!tpl) return;
  model.value.roleCategory = tpl.roleCategory;
  model.value.dataScope = tpl.dataScope;
  model.value.maxClearanceLevel = tpl.maxClearanceLevel;
  acquireModes.value = parseAcquireModesCsv(tpl.allowedAcquireModes);
  checkedMenuSet.value = new Set(tpl.menuIds.map(String));
  if (!model.value.roleName) {
    model.value.roleName = `${tpl.roleName}（副本）`;
  }
  if (!model.value.roleKey) {
    model.value.roleKey = `${tpl.roleKey}_custom`;
  }
  window.$message?.success(`已套用模板「${tpl.roleName}」，可继续按需微调`);
}

let previewTimer: ReturnType<typeof setTimeout> | null = null;

function scheduleImpactPreview() {
  if (props.operateType !== 'edit' || !model.value.roleId) return;
  if (previewTimer) clearTimeout(previewTimer);
  previewTimer = setTimeout(() => {
    refreshImpactPreview();
  }, 320);
}

async function refreshImpactPreview() {
  if (props.operateType !== 'edit' || !model.value.roleId) return;
  startPreviewLoading();
  const { data, error } = await fetchPreviewRoleImpact({
    roleId: model.value.roleId,
    roleKey: model.value.roleKey,
    roleCategory: model.value.roleCategory,
    dataScope: model.value.dataScope,
    maxClearanceLevel: model.value.maxClearanceLevel,
    allowedAcquireModes: formatAcquireModesCsv(acquireModes.value),
    menuIds: Array.from(checkedMenuSet.value)
  });
  if (!error && data) {
    impactPreview.value = data;
  }
  endPreviewLoading();
}

async function loadDeptTree(roleId?: CommonType.IdType | null) {
  if (!roleId) return;
  startDeptLoading();
  const { data, error } = await fetchGetRoleDeptTreeSelect(roleId);
  if (!error && data) {
    deptOptions.value = data.depts;
    model.value.deptIds = data.checkedKeys;
  }
  endDeptLoading();
}

async function handleInitDrawer() {
  model.value = createDefaultModel();
  acquireModes.value = ['04'];
  selectedTemplateId.value = null;
  matrixSearch.value = '';
  expandedDomains.value = [];
  impactPreview.value = null;
  deptOptions.value = [];
  checkedMenuSet.value = new Set();

  const sourceRole = props.operateType === 'edit' ? props.rowData : props.cloneSource;
  if (sourceRole) {
    const cloned = jsonClone(sourceRole);
    Object.assign(model.value, cloned);
    acquireModes.value = parseAcquireModesCsv(cloned.allowedAcquireModes);
    if (props.operateType === 'add' && props.cloneSource) {
      model.value.roleId = undefined;
      model.value.builtinFlag = '0';
      model.value.roleName = `${cloned.roleName}（副本）`;
      model.value.roleKey = `${cloned.roleKey}_copy`;
    }
  }

  startMatrixLoading();
  const { data, error } = await fetchGetRolePermissionMatrix(sourceRole?.roleId ?? null);
  if (!error && data) {
    matrixData.value = data;
    checkedMenuSet.value = new Set((data.checkedMenuIds ?? []).map(String));
  }
  endMatrixLoading();

  if (props.operateType === 'edit' && props.rowData?.roleId) {
    await Promise.all([loadDeptTree(props.rowData.roleId), refreshImpactPreview()]);
  }
}

watch(
  () => [model.value.dataScope, model.value.maxClearanceLevel],
  () => {
    if (visible.value && props.operateType === 'edit') {
      scheduleImpactPreview();
    }
  }
);

watch(visible, val => {
  if (val) {
    handleInitDrawer();
    restoreValidation();
  }
});

function closeDrawer() {
  visible.value = false;
}

async function handleSubmit() {
  await validate();
  startSubmitLoading();
  const payload: Api.System.RoleOperateParams = {
    roleId: model.value.roleId,
    roleName: model.value.roleName,
    roleKey: model.value.roleKey,
    roleSort: model.value.roleSort ?? 10,
    roleCategory: model.value.roleCategory ?? 'BUSINESS',
    dataScope: model.value.dataScope ?? '4',
    maxClearanceLevel: model.value.maxClearanceLevel ?? 'L2',
    allowedAcquireModes: formatAcquireModesCsv(acquireModes.value),
    menuCheckStrictly: true,
    deptCheckStrictly: model.value.deptCheckStrictly ?? true,
    status: model.value.status ?? '0',
    remark: model.value.remark ?? '',
    menuIds: Array.from(checkedMenuSet.value),
    deptIds: model.value.dataScope === '2' ? (model.value.deptIds ?? []) : []
  };

  const res = props.operateType === 'add' ? await fetchCreateRole(payload) : await fetchUpdateRole(payload);
  endSubmitLoading();

  if (res.error) return;
  window.$message?.success(props.operateType === 'add' ? $t('common.addSuccess') : '角色配置已保存并毫秒级热生效');
  closeDrawer();
  emit('submitted');
}
</script>

<template>
  <NDrawer v-model:show="visible" display-directive="show" :width="960" class="max-w-95%">
    <NDrawerContent :title="title" :native-scrollbar="false" closable>
      <div class="role-drawer-root" :class="{ 'is-dark': themeStore.darkMode }">
        <!-- 模板一键套用条（新建角色模式） -->
        <div v-if="operateType === 'add' && templateOptions.length > 0" class="template-banner mb-16px">
          <div class="flex flex-wrap items-center justify-between gap-12px">
            <div>
              <div class="ts-label-primary text-13px font-600">从公安实战角色模板快速起草</div>
              <div class="ts-label-secondary mt-2px text-12px">
                一键预填职责分类、数据范围、安全许可上限与 11 域功能权限，再按需微调
              </div>
            </div>
            <NSelect
              :value="selectedTemplateId"
              :options="templateOptions"
              clearable
              filterable
              placeholder="选择内置角色模板..."
              class="w-340px max-w-full"
              @update:value="applyTemplate"
            />
          </div>
        </div>

        <NForm ref="formRef" :model="model" :rules="rules" label-placement="top" size="small">
          <!-- 分段 1：基础信息与安全边界 -->
          <div class="section-card mb-16px">
            <div class="section-header">
              <span class="section-title">基础信息与安全边界</span>
              <NTag v-if="isBuiltinRole" type="warning" size="small" :bordered="false">内置受保护角色</NTag>
            </div>
            <NGrid :cols="24" :x-gap="16" responsive="screen" item-responsive>
              <NFormItemGi span="24 m:8" label="角色名称" path="roleName">
                <NInput v-model:value="model.roleName" placeholder="如：刑侦数据联络员" />
              </NFormItemGi>
              <NFormItemGi span="24 m:8" path="roleKey">
                <template #label>
                  <div class="inline-flex items-center gap-4px">
                    <span>角色标识</span>
                    <FormTip content="系统内部唯一英文标识（如 unit_liaison），用于授权与职责互斥判定" />
                  </div>
                </template>
                <NInput
                  v-model:value="model.roleKey"
                  :disabled="isBuiltinRole"
                  placeholder="小写英文与下划线，如 unit_liaison"
                />
              </NFormItemGi>
              <NFormItemGi span="24 m:8" label="职责分类" path="roleCategory">
                <NSelect v-model:value="model.roleCategory" :options="ROLE_CATEGORY_OPTIONS" />
              </NFormItemGi>

              <NFormItemGi span="24 m:8" label="组织数据范围" path="dataScope">
                <NSelect v-model:value="model.dataScope" :options="dataScopeOptions" />
              </NFormItemGi>
              <NFormItemGi span="24 m:8" label="最高数据安全许可上限" path="maxClearanceLevel">
                <NSelect v-model:value="model.maxClearanceLevel" :options="CLEARANCE_LEVEL_OPTIONS" />
              </NFormItemGi>
              <NFormItemGi span="12 m:4" label="显示顺序" path="roleSort">
                <NInputNumber v-model:value="model.roleSort" :min="0" class="w-full" />
              </NFormItemGi>
              <NFormItemGi span="12 m:4" label="角色状态" path="status">
                <NRadioGroup v-model:value="model.status">
                  <NRadio
                    v-for="item in sysNormalDisableOptions"
                    :key="item.value"
                    :value="item.value"
                    :label="item.label"
                  />
                </NRadioGroup>
              </NFormItemGi>

              <NFormItemGi span="24 m:12" label="允许的数据获取方式上限">
                <NCheckboxGroup v-model:value="acquireModes">
                  <NSpace>
                    <NCheckbox
                      v-for="opt in ACQUIRE_MODE_OPTIONS"
                      :key="opt.value"
                      :value="opt.value"
                      :label="opt.label"
                    />
                  </NSpace>
                </NCheckboxGroup>
              </NFormItemGi>
              <NFormItemGi span="24 m:12" label="职责说明与备注" path="remark">
                <NInput v-model:value="model.remark" placeholder="简要说明适用岗位、权限边界与审批要求" />
              </NFormItemGi>
            </NGrid>

            <!-- 内联自定义机构范围树（仅当选择自定数据权限时呈现） -->
            <div v-if="model.dataScope === '2'" class="custom-dept-box mt-8px pt-12px">
              <div class="ts-label-primary mb-8px text-12px font-600">自定义可见机构范围</div>
              <DeptTree
                v-if="visible"
                v-model:value="model.deptIds"
                v-model:options="deptOptions"
                v-model:loading="deptLoading"
                v-model:cascade="model.deptCheckStrictly"
                :immediate="operateType === 'add'"
              />
            </div>

            <!-- 关联职责互斥规则提示 -->
            <NAlert
              v-if="relatedSodRules.length > 0"
              type="warning"
              :bordered="false"
              class="mt-8px"
              title="已生效职责互斥约束"
            >
              <ul class="m-0 pl-16px text-12px leading-20px">
                <li v-for="rule in relatedSodRules" :key="rule.ruleId">
                  {{ rule.ruleName }}（{{ rule.scopeDesc || `${rule.roleKeyA} 与 ${rule.roleKeyB} 互斥` }}）
                </li>
              </ul>
            </NAlert>
          </div>

          <!-- 分段 2：11 大业务域 4 档功能权限矩阵 -->
          <div class="section-card mb-16px">
            <div class="section-header flex-wrap gap-8px">
              <div class="flex items-center gap-8px">
                <span class="section-title">业务域功能权限矩阵</span>
                <NTag type="primary" size="small" :bordered="false" class="tabular-nums">
                  已选 {{ checkedMenuSet.size }} / {{ totalAvailableMenuCount }} 项
                </NTag>
              </div>
              <div class="flex flex-wrap items-center gap-8px">
                <NInput
                  v-model:value="matrixSearch"
                  size="small"
                  clearable
                  placeholder="搜索业务中心、页面或操作..."
                  class="w-220px"
                />
                <NButton size="tiny" quaternary type="primary" @click="selectAllMenus">全选</NButton>
                <NButton size="tiny" quaternary @click="clearAllMenus">清空</NButton>
              </div>
            </div>

            <NSpin :show="matrixLoading">
              <div v-if="filteredDomains.length === 0" class="py-24px">
                <NEmpty description="未匹配到相关业务域或操作权限" />
              </div>
              <div v-else class="flex flex-col gap-8px">
                <div v-for="domain in filteredDomains" :key="domain.domainMenuId" class="domain-row">
                  <div class="domain-row-header">
                    <button
                      type="button"
                      class="domain-toggle-btn"
                      :aria-expanded="expandedDomains.includes(String(domain.domainMenuId))"
                      @click="toggleDomainExpand(domain.domainMenuId)"
                    >
                      <SvgIcon
                        :icon="
                          expandedDomains.includes(String(domain.domainMenuId))
                            ? 'carbon:chevron-down'
                            : 'carbon:chevron-right'
                        "
                        class="ts-label-secondary text-15px shrink-0"
                      />
                      <span class="ts-label-primary text-13px font-600">{{ domain.domainName }}</span>
                      <span class="ts-label-tertiary text-12px tabular-nums">
                        {{ getDomainCheckedCount(domain) }} / {{ domain.manageMenuIds.length }}
                      </span>
                      <NTag v-if="getDomainTier(domain) === 'CUSTOM'" size="tiny" type="info" :bordered="false">
                        细粒度自定义
                      </NTag>
                    </button>

                    <!-- Apple macOS 分段控制器（无权限 / 仅查看 / 业务操作 / 全量管理） -->
                    <div class="hig-segmented" role="radiogroup" :aria-label="`${domain.domainName}权限档位`">
                      <button
                        v-for="tierOpt in TIER_OPTIONS"
                        :key="tierOpt.value"
                        type="button"
                        role="radio"
                        :aria-checked="getDomainTier(domain) === tierOpt.value"
                        class="hig-seg-btn"
                        :class="{ 'is-active': getDomainTier(domain) === tierOpt.value }"
                        @click="applyDomainTier(domain, tierOpt.value)"
                      >
                        {{ tierOpt.label }}
                      </button>
                    </div>
                  </div>

                  <!-- 展开后的页面与细粒度操作微调 -->
                  <div
                    v-if="expandedDomains.includes(String(domain.domainMenuId)) || matrixSearch.trim().length > 0"
                    class="domain-row-body"
                  >
                    <div v-for="page in domain.pages" :key="page.menuId" class="page-item">
                      <div class="page-item-left">
                        <NCheckbox
                          :checked="isPageChecked(page)"
                          @update:checked="(val: boolean) => togglePage(page, val)"
                        >
                          <span class="ts-label-primary text-12px font-500">{{ formatMenuTitle(page.menuName) }}</span>
                        </NCheckbox>
                      </div>
                      <div class="page-item-actions">
                        <NCheckbox
                          v-for="act in page.actions"
                          :key="act.menuId"
                          size="small"
                          :checked="isActionChecked(act.menuId)"
                          @update:checked="(val: boolean) => toggleAction(page, act.menuId, val)"
                        >
                          <span class="ts-label-secondary text-12px">{{ act.actionName }}</span>
                        </NCheckbox>
                        <span v-if="page.actions.length === 0" class="ts-label-tertiary text-12px">仅页面访问</span>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </NSpin>
          </div>

          <!-- 分段 3：保存前影响面实时预览（编辑模式） -->
          <div v-if="operateType === 'edit'" class="section-card">
            <div class="section-header">
              <span class="section-title">保存前变更影响面预览</span>
              <NButton size="tiny" quaternary type="primary" :loading="previewLoading" @click="refreshImpactPreview">
                刷新测算
              </NButton>
            </div>
            <NSpin :show="previewLoading">
              <div v-if="impactPreview" class="flex flex-col gap-8px text-12px">
                <NAlert type="info" :bordered="false">
                  {{ impactPreview.hotReloadSummary }}
                </NAlert>
                <div class="ts-label-secondary flex flex-wrap gap-16px tabular-nums">
                  <span>
                    在岗受影响人员：
                    <strong class="ts-label-primary">{{ impactPreview.affectedUserCount }}</strong>
                    人
                  </span>
                  <span>
                    新增权限项：
                    <strong class="text-success">+{{ impactPreview.addedMenuCount }}</strong>
                  </span>
                  <span>
                    收回权限项：
                    <strong class="text-error">-{{ impactPreview.removedMenuCount }}</strong>
                  </span>
                </div>
                <div v-if="impactPreview.sampleUsers.length > 0" class="flex flex-wrap items-center gap-6px">
                  <span class="ts-label-tertiary">受影响人员示例：</span>
                  <NTag v-for="u in impactPreview.sampleUsers" :key="u.userId" size="small" :bordered="false">
                    {{ u.nickName }}（{{ u.deptName || u.userName }}）
                  </NTag>
                </div>
                <div v-if="impactPreview.warnings.length > 0" class="flex flex-col gap-4px">
                  <div v-for="(w, idx) in impactPreview.warnings" :key="idx" class="text-warning">• {{ w }}</div>
                </div>
              </div>
            </NSpin>
          </div>
        </NForm>
      </div>

      <template #footer>
        <div class="w-full flex items-center justify-between gap-12px">
          <span class="footer-hint text-12px" :class="{ 'is-dark': themeStore.darkMode }">
            变更采用集群纪元广播热生效，无需踢出在线干警
          </span>
          <NSpace :size="12">
            <NButton @click="closeDrawer">{{ $t('common.cancel') }}</NButton>
            <NButton type="primary" :loading="submitLoading" @click="handleSubmit">{{ submitLabel }}</NButton>
          </NSpace>
        </div>
      </template>
    </NDrawerContent>
  </NDrawer>
</template>

<style scoped>
.role-drawer-root {
  --ts-label-primary: #1d1d1f;
  --ts-label-secondary: #515154;
  --ts-label-tertiary: #6e6e73;
  --ts-surface: #f8f9fb;
  --ts-surface-header: rgba(15, 23, 42, 0.03);
  --ts-hairline: rgba(15, 23, 42, 0.09);
  --ts-seg-track: rgba(15, 23, 42, 0.06);
  --ts-seg-thumb: #ffffff;
  --ts-seg-active-text: #0e42d2;
}

.role-drawer-root.is-dark {
  --ts-label-primary: #f5f5f7;
  --ts-label-secondary: #b4b4bc;
  --ts-label-tertiary: #9898a0;
  --ts-surface: rgba(255, 255, 255, 0.035);
  --ts-surface-header: rgba(255, 255, 255, 0.04);
  --ts-hairline: rgba(255, 255, 255, 0.11);
  --ts-seg-track: rgba(255, 255, 255, 0.07);
  --ts-seg-thumb: rgba(107, 158, 255, 0.22);
  --ts-seg-active-text: #8ab4ff;
}

.ts-label-primary {
  color: var(--ts-label-primary);
}

.ts-label-secondary {
  color: var(--ts-label-secondary);
}

.ts-label-tertiary {
  color: var(--ts-label-tertiary);
}

.footer-hint {
  color: #6e6e73;
}

.footer-hint.is-dark {
  color: #9898a0;
}

.template-banner {
  padding: 12px 16px;
  border-radius: 10px;
  border: 1px solid rgba(14, 66, 210, 0.16);
  background: rgba(14, 66, 210, 0.04);
}

.role-drawer-root.is-dark .template-banner {
  border-color: rgba(107, 158, 255, 0.24);
  background: rgba(107, 158, 255, 0.08);
}

.section-card {
  padding: 16px;
  border-radius: 10px;
  border: 1px solid var(--ts-hairline);
  background: var(--ts-surface);
}

.section-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding-bottom: 10px;
  margin-bottom: 12px;
  border-bottom: 1px solid var(--ts-hairline);
}

.section-title {
  font-size: 13px;
  font-weight: 600;
  letter-spacing: -0.01em;
  color: var(--ts-label-primary);
}

.custom-dept-box {
  border-top: 1px dashed var(--ts-hairline);
}

.domain-row {
  border-radius: 8px;
  border: 1px solid var(--ts-hairline);
  overflow: hidden;
  background: transparent;
}

.domain-row-header {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 8px 12px;
  background: var(--ts-surface-header);
}

.domain-toggle-btn {
  display: inline-flex;
  flex: 1;
  min-width: 180px;
  align-items: center;
  gap: 8px;
  padding: 2px 0;
  border: none;
  background: transparent;
  cursor: pointer;
  text-align: left;
}

.hig-segmented {
  display: inline-flex;
  align-items: center;
  gap: 2px;
  padding: 2px;
  border-radius: 7px;
  background: var(--ts-seg-track);
}

.hig-seg-btn {
  height: 24px;
  padding: 0 10px;
  border: none;
  border-radius: 5px;
  background: transparent;
  color: var(--ts-label-secondary);
  font-size: 12px;
  font-weight: 500;
  cursor: pointer;
  transition:
    background-color 0.15s ease,
    color 0.15s ease,
    box-shadow 0.15s ease;
}

.hig-seg-btn:hover {
  color: var(--ts-label-primary);
}

.hig-seg-btn.is-active {
  background: var(--ts-seg-thumb);
  color: var(--ts-seg-active-text);
  font-weight: 600;
  box-shadow: 0 1px 2px rgba(0, 0, 0, 0.08);
}

.domain-row-body {
  padding: 10px 12px 10px 28px;
  border-top: 1px solid var(--ts-hairline);
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.page-item {
  display: flex;
  align-items: flex-start;
  gap: 12px;
  padding: 4px 0;
}

.page-item-left {
  width: 170px;
  flex-shrink: 0;
}

.page-item-actions {
  flex: 1;
  display: flex;
  flex-wrap: wrap;
  gap: 8px 14px;
}
</style>
