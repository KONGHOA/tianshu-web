<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { jsonClone } from '@sa/utils';
import { useLoading } from '@sa/hooks';
import { fetchCreateUser, fetchGetUserInfo, fetchUpdateUser } from '@/service/api/system';
import { fetchGetRoleSodRules } from '@/service/api/system/role';
import { useThemeStore } from '@/store/modules/theme';
import { useFormRules, useNaiveForm } from '@/hooks/common/form';
import { $t } from '@/locales';
import {
  ACQUIRE_MODE_OPTIONS,
  CLEARANCE_LEVEL_OPTIONS,
  ROLE_CATEGORY_META,
  checkVendorConstraintViolations,
  detectSodConflicts,
  formatAcquireModesCsv,
  parseAcquireModesCsv
} from '../../shared/rbac-helpers';

defineOptions({
  name: 'UserOperateDrawer'
});

interface Props {
  operateType: NaiveUI.TableOperateType;
  rowData?: Api.System.User | null;
  deptData?: Api.Common.CommonTreeRecord;
  deptId?: CommonType.IdType | null;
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
const { loading, startLoading, endLoading } = useLoading();
const { loading: submitLoading, startLoading: startSubmitLoading, endLoading: endSubmitLoading } = useLoading();
const { formRef, validate, restoreValidation } = useNaiveForm();
const { createRequiredRule, patternRules } = useFormRules();

const title = computed(() => (props.operateType === 'add' ? '新增政法用户账号' : '编辑用户账号与安全许可'));
const submitLabel = computed(() => (props.operateType === 'add' ? '创建政法账号' : '保存账号变更'));

type Model = Api.System.UserOperateParams;

const model = ref<Model>(createDefaultModel());
const acquireModes = ref<string[]>(['04']);
const allRoles = ref<Api.System.Role[]>([]);
const sodRules = ref<Api.System.RoleSodRule[]>([]);

function createDefaultModel(): Model {
  return {
    deptId: null,
    userName: '',
    nickName: '',
    policeNo: '',
    policeCategory: null,
    clearanceLevel: 'L1',
    allowedAcquireModes: '04',
    validUntil: null,
    email: '',
    phonenumber: '',
    sex: '0',
    password: '',
    status: '0',
    roleIds: [],
    postIds: [],
    remark: ''
  };
}

const roleSelectOptions = computed(() =>
  allRoles.value.map(role => {
    const catMeta = ROLE_CATEGORY_META[role.roleCategory ?? 'BUSINESS'];
    const suffix = catMeta ? ` · ${catMeta.label} / 上限${role.maxClearanceLevel ?? 'L1'}` : '';
    return {
      label: `${role.roleName}${suffix}`,
      value: role.roleId
    };
  })
);

const selectedRoleObjects = computed(() => {
  const idSet = new Set((model.value.roleIds ?? []).map(String));
  return allRoles.value.filter(r => idSet.has(String(r.roleId)));
});

const sodConflicts = computed(() => detectSodConflicts(selectedRoleObjects.value, sodRules.value));

const hardSodConflicts = computed(() => sodConflicts.value.filter(c => c.enforceMode === 'HARD_DENY'));

const vendorViolations = computed(() =>
  checkVendorConstraintViolations(
    selectedRoleObjects.value,
    model.value.clearanceLevel,
    acquireModes.value,
    model.value.validUntil
  )
);

const isVendorSelected = computed(() =>
  selectedRoleObjects.value.some(r => r.roleKey === 'vendor_engineer' || r.roleCategory === 'EXTERNAL')
);

const hasBlockingPolicyViolation = computed(
  () => hardSodConflicts.value.length > 0 || vendorViolations.value.length > 0
);

const rules = computed<Partial<Record<keyof Model, App.Global.FormRule[]>>>(() => ({
  userName: [createRequiredRule($t('page.system.user.form.userName.required'))],
  nickName: [createRequiredRule($t('page.system.user.form.nickName.required'))],
  password: [{ ...patternRules.pwd, required: props.operateType === 'add' }],
  phonenumber: [patternRules.phone],
  status: [createRequiredRule($t('page.system.user.form.status.required'))],
  roleIds: [{ ...createRequiredRule('请至少分配一个岗位角色'), type: 'array' }]
}));

async function loadDrawerData(id: CommonType.IdType = '') {
  startLoading();
  const [infoRes, sodRes] = await Promise.all([fetchGetUserInfo(id), fetchGetRoleSodRules()]);
  if (!infoRes.error && infoRes.data) {
    allRoles.value = infoRes.data.roles ?? [];
    model.value.roleIds = infoRes.data.roleIds ?? [];
    model.value.postIds = infoRes.data.postIds ?? [];
    if (props.operateType === 'edit' && infoRes.data.user) {
      const fresh = jsonClone(infoRes.data.user);
      Object.assign(model.value, fresh);
      model.value.password = '';
      model.value.roleIds = infoRes.data.roleIds ?? [];
      model.value.postIds = infoRes.data.postIds ?? [];
      acquireModes.value = parseAcquireModesCsv(fresh.allowedAcquireModes);
    }
  }
  if (!sodRes.error && sodRes.data) {
    sodRules.value = sodRes.data;
  }
  endLoading();
}

function handleInitDrawer() {
  model.value = createDefaultModel();
  acquireModes.value = ['04'];

  if (props.operateType === 'add') {
    model.value.deptId = props.deptId ?? null;
    loadDrawerData();
    return;
  }

  if (props.operateType === 'edit' && props.rowData) {
    Object.assign(model.value, jsonClone(props.rowData));
    model.value.password = '';
    acquireModes.value = parseAcquireModesCsv(props.rowData.allowedAcquireModes);
    loadDrawerData(props.rowData.userId);
  }
}

function closeDrawer() {
  visible.value = false;
}

async function handleSubmit() {
  await validate();
  if (hasBlockingPolicyViolation.value) {
    window.$message?.error(hardSodConflicts.value[0]?.message || vendorViolations.value[0] || '存在安全合规冲突');
    return;
  }

  startSubmitLoading();
  const payload: Api.System.UserOperateParams = {
    userId: model.value.userId,
    deptId: model.value.deptId,
    userName: model.value.userName,
    nickName: model.value.nickName,
    policeNo: model.value.policeNo || '',
    policeCategory: model.value.policeCategory || '',
    clearanceLevel: model.value.clearanceLevel || 'L1',
    allowedAcquireModes: formatAcquireModesCsv(acquireModes.value),
    validUntil: model.value.validUntil || null,
    email: model.value.email,
    phonenumber: model.value.phonenumber,
    sex: model.value.sex,
    status: model.value.status,
    roleIds: model.value.roleIds,
    postIds: model.value.postIds,
    remark: model.value.remark
  };

  if (props.operateType === 'add') {
    payload.password = model.value.password;
  }

  const res = props.operateType === 'add' ? await fetchCreateUser(payload) : await fetchUpdateUser(payload);
  endSubmitLoading();
  if (res.error) return;

  window.$message?.success(
    props.operateType === 'add' ? $t('common.addSuccess') : '用户信息已更新，权限与安全属性实时生效'
  );
  closeDrawer();
  emit('submitted');
}

watch(visible, val => {
  if (val) {
    handleInitDrawer();
    restoreValidation();
  }
});
</script>

<template>
  <NDrawer v-model:show="visible" display-directive="show" :width="820" class="max-w-94%">
    <NDrawerContent :title="title" :native-scrollbar="false" closable>
      <NSpin :show="loading">
        <div class="user-drawer-root" :class="{ 'is-dark': themeStore.darkMode }">
          <NForm ref="formRef" :model="model" :rules="rules" label-placement="top" size="small">
            <!-- 分段 1：警务身份与基础信息 -->
            <div class="section-card mb-16px">
              <div class="section-title mb-12px">警务身份与基础信息</div>
              <NGrid :cols="24" :x-gap="16" responsive="screen" item-responsive>
                <NFormItemGi span="24 m:8" label="姓名 / 昵称" path="nickName">
                  <NInput v-model:value="model.nickName" placeholder="请输入真实姓名" />
                </NFormItemGi>
                <NFormItemGi v-if="operateType === 'add'" span="24 m:8" label="登录账号" path="userName">
                  <NInput v-model:value="model.userName" placeholder="请输入登录账号" />
                </NFormItemGi>
                <NFormItemGi v-else span="24 m:8" label="登录账号">
                  <NInput :value="model.userName" disabled />
                </NFormItemGi>
                <NFormItemGi span="24 m:8" label="所属机构部门" path="deptId">
                  <NTreeSelect
                    v-model:value="model.deptId"
                    clearable
                    :options="deptData as []"
                    label-field="label"
                    key-field="id"
                    :default-expanded-keys="deptData?.length ? [deptData[0].id] : []"
                    placeholder="请选择所属机构部门"
                  />
                </NFormItemGi>

                <NFormItemGi span="24 m:8" label="警号" path="policeNo">
                  <NInput v-model:value="model.policeNo" placeholder="6位警号（列表页默认脱敏）" />
                </NFormItemGi>
                <NFormItemGi span="24 m:8" label="所属警种" path="policeCategory">
                  <DictSelect
                    v-model:value="model.policeCategory"
                    dict-code="gov_catalog_police_biz"
                    placeholder="请选择所属警种"
                    clearable
                  />
                </NFormItemGi>
                <NFormItemGi span="24 m:8" label="手机号码" path="phonenumber">
                  <NInput v-model:value="model.phonenumber" placeholder="列表页自动脱敏展示" />
                </NFormItemGi>

                <NFormItemGi v-if="operateType === 'add'" span="24 m:8" label="初始密码" path="password">
                  <NInput
                    v-model:value="model.password"
                    type="password"
                    show-password-on="click"
                    :input-props="{ autocomplete: 'off' }"
                    placeholder="请设置强密码"
                  />
                </NFormItemGi>
                <NFormItemGi span="24 m:8" label="邮箱地址" path="email">
                  <NInput v-model:value="model.email" placeholder="选填" />
                </NFormItemGi>
                <NFormItemGi span="12 m:4" label="性别" path="sex">
                  <DictRadio v-model:value="model.sex" dict-code="sys_user_sex" />
                </NFormItemGi>
                <NFormItemGi span="12 m:4" label="账号状态" path="status">
                  <DictRadio v-model:value="model.status" dict-code="sys_normal_disable" />
                </NFormItemGi>
              </NGrid>
            </div>

            <!-- 分段 2：岗位授权与数据安全许可 -->
            <div class="section-card">
              <div class="section-title mb-12px">岗位角色与数据安全许可</div>
              <NGrid :cols="24" :x-gap="16" responsive="screen" item-responsive>
                <NFormItemGi span="24 m:16" label="分配岗位角色" path="roleIds">
                  <NSelect
                    v-model:value="model.roleIds"
                    :options="roleSelectOptions"
                    multiple
                    filterable
                    clearable
                    placeholder="请选择一个或多个岗位角色"
                  />
                </NFormItemGi>
                <NFormItemGi span="24 m:8" label="所属岗位" path="postIds">
                  <PostSelect v-model:value="model.postIds" :dept-id="model.deptId" multiple clearable />
                </NFormItemGi>

                <NFormItemGi span="24 m:8" label="数据安全最高许可级别" path="clearanceLevel">
                  <NSelect v-model:value="model.clearanceLevel" :options="CLEARANCE_LEVEL_OPTIONS" />
                </NFormItemGi>
                <NFormItemGi span="24 m:8" path="validUntil">
                  <template #label>
                    <div class="inline-flex items-center gap-4px">
                      <span>账号有效期截止时间</span>
                      <NTag v-if="isVendorSelected" type="error" size="tiny" :bordered="false">外协必填</NTag>
                    </div>
                  </template>
                  <NDatePicker
                    v-model:formatted-value="model.validUntil"
                    type="datetime"
                    value-format="yyyy-MM-dd HH:mm:ss"
                    clearable
                    placeholder="留空表示长期有效"
                    class="w-full"
                  />
                </NFormItemGi>
                <NFormItemGi span="24 m:8" label="允许的数据获取方式">
                  <NCheckboxGroup v-model:value="acquireModes">
                    <NSpace :size="10">
                      <NCheckbox
                        v-for="opt in ACQUIRE_MODE_OPTIONS"
                        :key="opt.value"
                        :value="opt.value"
                        :label="opt.label"
                      />
                    </NSpace>
                  </NCheckboxGroup>
                </NFormItemGi>

                <NFormItemGi span="24" label="备注说明" path="remark">
                  <NInput v-model:value="model.remark" placeholder="选填：借调周期、专案用途或外协项目说明" />
                </NFormItemGi>
              </NGrid>

              <!-- 实时 SoD 职责互斥阻断提示 -->
              <NAlert
                v-if="sodConflicts.length > 0"
                :type="hardSodConflicts.length > 0 ? 'error' : 'warning'"
                :bordered="false"
                class="mt-8px"
                title="检测到角色职责互斥冲突"
              >
                <ul class="m-0 pl-16px text-12px leading-20px">
                  <li v-for="c in sodConflicts" :key="c.ruleCode">{{ c.message }}</li>
                </ul>
              </NAlert>

              <!-- 实时驻场外协硬限校验提示 -->
              <NAlert
                v-if="vendorViolations.length > 0"
                type="error"
                :bordered="false"
                class="mt-8px"
                title="驻场外协账号安全约束未满足"
              >
                <ul class="m-0 pl-16px text-12px leading-20px">
                  <li v-for="(msg, idx) in vendorViolations" :key="idx">{{ msg }}</li>
                </ul>
              </NAlert>
            </div>
          </NForm>
        </div>
      </NSpin>

      <template #footer>
        <NSpace :size="12">
          <NButton @click="closeDrawer">{{ $t('common.cancel') }}</NButton>
          <NButton type="primary" :loading="submitLoading" :disabled="hasBlockingPolicyViolation" @click="handleSubmit">
            {{ submitLabel }}
          </NButton>
        </NSpace>
      </template>
    </NDrawerContent>
  </NDrawer>
</template>

<style scoped>
.user-drawer-root {
  --ts-label-primary: #1d1d1f;
  --ts-surface: #f8f9fb;
  --ts-hairline: rgba(15, 23, 42, 0.08);
}

.user-drawer-root.is-dark {
  --ts-label-primary: #f5f5f7;
  --ts-surface: rgba(255, 255, 255, 0.035);
  --ts-hairline: rgba(255, 255, 255, 0.1);
}

.section-card {
  padding: 16px 18px;
  border-radius: 10px;
  border: 1px solid var(--ts-hairline);
  background: var(--ts-surface);
}

.section-title {
  padding-bottom: 10px;
  border-bottom: 1px solid var(--ts-hairline);
  font-size: 13px;
  font-weight: 600;
  color: var(--ts-label-primary);
}
</style>
