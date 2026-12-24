<script setup lang="tsx">
import { computed, ref } from 'vue';
import { NAvatar, NButton, NDropdown, NEllipsis, NTag, NTooltip } from 'naive-ui';
import type { DropdownOption } from 'naive-ui';
import { useBoolean, useLoading } from '@sa/hooks';
import { jsonClone } from '@sa/utils';
import {
  fetchBatchDeleteUser,
  fetchGetDeptTree,
  fetchGetUserList,
  fetchInspectUserOffboardingAssets,
  fetchUpdateUserStatus
} from '@/service/api/system';
import { useAppStore } from '@/store/modules/app';
import { useThemeStore } from '@/store/modules/theme';
import { defaultTransform, useNaivePaginatedTable, useTableOperate } from '@/hooks/common/table';
import { useDict } from '@/hooks/business/dict';
import { useAuth } from '@/hooks/business/auth';
import { useDownload } from '@/hooks/business/download';
import ButtonIcon from '@/components/custom/button-icon.vue';
import SvgIcon from '@/components/custom/svg-icon.vue';
import { $t } from '@/locales';
import StatusSwitch from '@/components/custom/status-switch.vue';
import DictTag from '@/components/custom/dict-tag.vue';
import {
  CLEARANCE_LEVEL_META,
  ROLE_CATEGORY_META,
  maskPhoneNumber,
  maskPoliceNo,
  resolveValidUntilMeta
} from '../shared/rbac-helpers';
import UserOperateDrawer from './modules/user-operate-drawer.vue';
import UserImportModal from './modules/user-import-modal.vue';
import UserPasswordDrawer from './modules/user-password-drawer.vue';
import UserOffboardingModal from './modules/user-offboarding-modal.vue';
import UserSimulateDrawer from './modules/user-simulate-drawer.vue';
import UserSearch from './modules/user-search.vue';

defineOptions({
  name: 'UserList'
});

useDict('sys_user_sex');
useDict('sys_normal_disable');
useDict('gov_catalog_police_biz');

const { hasAuth } = useAuth();
const appStore = useAppStore();
const themeStore = useThemeStore();
const { download } = useDownload();

const { bool: importVisible, setTrue: openImportModal } = useBoolean();
const { bool: passwordVisible, setTrue: openPasswordDrawer } = useBoolean();
const { bool: offboardingVisible, setTrue: openOffboardingModal } = useBoolean();
const { bool: simulateVisible, setTrue: openSimulateDrawer } = useBoolean();

const offboardingTarget = ref<Api.System.User | null>(null);
const offboardingDefaultAction = ref<'HANDOVER_ONLY' | 'DISABLE' | 'DELETE'>('DISABLE');
const simulateTarget = ref<Api.System.User | null>(null);

const searchParams = ref<Api.System.UserSearchParams>({
  pageNum: 1,
  pageSize: 10,
  deptId: null,
  userName: null,
  nickName: null,
  policeNo: null,
  policeCategory: null,
  clearanceLevel: null,
  phonenumber: null,
  status: null,
  params: {}
});

function renderMenuIcon(icon: string, danger = false) {
  const color = danger ? (themeStore.darkMode ? '#ff7b72' : '#cb2634') : undefined;
  return () => <SvgIcon icon={icon} class="text-15px" style={color ? { color } : undefined} />;
}

/** 按 Apple HIG Menus 规范：同组统一图标、打开二级弹窗加省略号、危险操作前加分隔线且双主题对比度达 AA */
function buildMoreMenuOptions(row: Api.System.User): DropdownOption[] {
  const opts: DropdownOption[] = [];
  if (hasAuth('system:user:edit')) {
    opts.push({
      label: '离岗资产交接…',
      key: 'handover',
      icon: renderMenuIcon('carbon:arrows-horizontal')
    });
  }
  if (hasAuth('system:user:resetPwd')) {
    opts.push({
      label: '重置登录密码…',
      key: 'resetPwd',
      icon: renderMenuIcon('carbon:password')
    });
  }
  if (hasAuth('system:user:remove') && String(row.userId) !== '1') {
    if (opts.length > 0) {
      opts.push({ type: 'divider', key: 'd-danger' });
    }
    const dangerColor = themeStore.darkMode ? '#ff7b72' : '#cb2634';
    opts.push({
      label: '交接并删除账号…',
      key: 'delete',
      icon: renderMenuIcon('carbon:trash-can', true),
      props: { style: { color: dangerColor } }
    });
  }
  return opts;
}

function handleMoreAction(key: string | number, row: Api.System.User) {
  if (key === 'handover') {
    openOffboarding(row, 'HANDOVER_ONLY');
  } else if (key === 'resetPwd') {
    handleResetPwd(row.userId);
  } else if (key === 'delete') {
    openOffboarding(row, 'DELETE');
  }
}

const { columns, columnChecks, data, getData, getDataByPage, loading, mobilePagination, scrollX } =
  useNaivePaginatedTable({
    api: () => fetchGetUserList(searchParams.value),
    transform: response => defaultTransform(response),
    onPaginationParamsChange: params => {
      searchParams.value.pageNum = params.page;
      searchParams.value.pageSize = params.pageSize;
    },
    columns: () => [
      {
        type: 'selection',
        align: 'center',
        width: 44,
        disabled: row => String(row.userId) === '1'
      },
      {
        key: 'userName',
        title: '干警与账号',
        align: 'left',
        minWidth: 195,
        render: row => (
          <div class="flex items-center gap-10px">
            <NAvatar src={row.avatar} size="small" round class="bg-primary shrink-0">
              {row.avatar ? undefined : (row.nickName || row.userName || '?').charAt(0)}
            </NAvatar>
            <div class="min-w-0 flex flex-col">
              <div class="flex items-center gap-6px">
                <NEllipsis class="ts-label-primary font-500">{row.nickName}</NEllipsis>
                {row.policeNo && (
                  <NTag size="tiny" bordered={false} class="font-mono">
                    {maskPoliceNo(row.policeNo)}
                  </NTag>
                )}
              </div>
              <NEllipsis class="ts-label-tertiary text-12px font-mono">{row.userName}</NEllipsis>
            </div>
          </div>
        )
      },
      {
        key: 'deptName',
        title: '机构与警种',
        align: 'left',
        minWidth: 155,
        render: row => (
          <div class="flex flex-col gap-2px">
            <NEllipsis class="ts-label-primary">{row.deptName || '-'}</NEllipsis>
            {row.policeCategory ? (
              <div>
                <DictTag value={row.policeCategory} dictCode="gov_catalog_police_biz" />
              </div>
            ) : (
              <span class="ts-label-tertiary text-12px">未设警种</span>
            )}
          </div>
        )
      },
      {
        key: 'roles',
        title: '岗位角色',
        align: 'left',
        minWidth: 175,
        render: row => {
          const roles = row.roles ?? [];
          if (roles.length === 0) {
            return <span class="ts-label-tertiary text-12px">未分配角色</span>;
          }
          const visibleRoles = roles.slice(0, 2);
          const extraRoles = roles.slice(2);
          return (
            <div class="flex flex-wrap items-center gap-4px">
              {visibleRoles.map(role => {
                const catMeta = ROLE_CATEGORY_META[role.roleCategory ?? 'BUSINESS'];
                return (
                  <NTag key={role.roleId} size="small" type={catMeta?.tagType ?? 'default'} bordered={false}>
                    {role.roleName}
                  </NTag>
                );
              })}
              {extraRoles.length > 0 && (
                <NTooltip trigger="hover">
                  {{
                    trigger: () => (
                      <NTag size="small" bordered={false} class="tabular-nums">
                        +{extraRoles.length}
                      </NTag>
                    ),
                    default: () => extraRoles.map(r => r.roleName).join('、')
                  }}
                </NTooltip>
              )}
            </div>
          );
        }
      },
      {
        key: 'clearanceLevel',
        title: '安全许可',
        align: 'center',
        width: 112,
        render: row => {
          const lv = row.clearanceLevel ?? 'L1';
          const meta = CLEARANCE_LEVEL_META[lv] ?? CLEARANCE_LEVEL_META.L1;
          return (
            <NTag type={meta.tagType} size="small" bordered={false}>
              {meta.shortLabel}
            </NTag>
          );
        }
      },
      {
        key: 'phonenumber',
        title: '手机号（脱敏）',
        align: 'center',
        width: 125,
        render: row => (
          <span class="ts-label-secondary tabular-nums font-mono text-12px">
            {maskPhoneNumber(row.phonenumber)}
          </span>
        )
      },
      {
        key: 'validUntil',
        title: '账号有效期',
        align: 'center',
        width: 105,
        render: row => {
          const meta = resolveValidUntilMeta(row.validUntil);
          return (
            <NTag type={meta.tagType} size="small" bordered={false} class="tabular-nums">
              {meta.label}
            </NTag>
          );
        }
      },
      {
        key: 'status',
        title: '状态',
        align: 'center',
        width: 78,
        render(row) {
          return (
            <StatusSwitch
              v-model:value={row.status}
              disabled={String(row.userId) === '1'}
              info={row.nickName || row.userName}
              onSubmitted={(value, callback) => handleStatusChange(row, value, callback)}
            />
          );
        }
      },
      {
        key: 'operate',
        title: $t('common.operate'),
        align: 'center',
        width: 118,
        fixed: 'right',
        render: row => {
          const moreOptions = String(row.userId) !== '1' ? buildMoreMenuOptions(row) : [];
          return (
            <div class="flex-center gap-4px">
              {hasAuth('system:user:query') && (
                <ButtonIcon
                  class="hig-action-btn"
                  type="primary"
                  icon="carbon:security"
                  tooltipContent="权限实效透视沙箱"
                  onClick={() => openSimulate(row)}
                />
              )}
              {String(row.userId) !== '1' && hasAuth('system:user:edit') && (
                <ButtonIcon
                  class="hig-action-btn"
                  type="primary"
                  icon="carbon:edit"
                  tooltipContent="编辑账号与安全许可"
                  onClick={() => edit(row.userId)}
                />
              )}
              {moreOptions.length > 0 && (
                <NDropdown
                  trigger="click"
                  placement="bottom-end"
                  options={moreOptions}
                  onSelect={key => handleMoreAction(key, row)}
                >
                  <span class="inline-flex">
                    <ButtonIcon
                      class="hig-action-btn"
                      type="default"
                      icon="carbon:overflow-menu-horizontal"
                      tooltipContent="更多操作"
                      tooltipPlacement="top"
                    />
                  </span>
                </NDropdown>
              )}
            </div>
          );
        }
      }
    ]
  });

const { drawerVisible, operateType, editingData, handleAdd, handleEdit, checkedRowKeys, onBatchDeleted } =
  useTableOperate(data, 'userId', getData);

async function handleBatchDelete() {
  const { error } = await fetchBatchDeleteUser(checkedRowKeys.value);
  if (error) return;
  onBatchDeleted();
}

async function edit(userId: CommonType.IdType) {
  handleEdit(userId);
}

async function handleResetPwd(userId: CommonType.IdType) {
  const findItem = data.value.find(item => item.userId === userId) || null;
  editingData.value = jsonClone(findItem);
  openPasswordDrawer();
}

function openOffboarding(row: Api.System.User, defaultAction: 'HANDOVER_ONLY' | 'DISABLE' | 'DELETE') {
  offboardingTarget.value = jsonClone(row);
  offboardingDefaultAction.value = defaultAction;
  openOffboardingModal();
}

function openSimulate(row: Api.System.User) {
  simulateTarget.value = jsonClone(row);
  openSimulateDrawer();
}

const { loading: treeLoading, startLoading: startTreeLoading, endLoading: endTreeLoading } = useLoading();
const deptPattern = ref<string>();
const deptData = ref<Api.Common.CommonTreeRecord>([]);
const selectedKeys = ref<string[]>([]);

async function getTreeData() {
  startTreeLoading();
  const { data: tree, error } = await fetchGetDeptTree();
  if (!error) {
    deptData.value = tree;
  }
  endTreeLoading();
}

getTreeData();

function handleClickTree(keys: string[]) {
  searchParams.value.deptId = keys.length ? keys[0] : null;
  checkedRowKeys.value = [];
  getDataByPage();
}

function handleResetTreeData() {
  deptPattern.value = undefined;
  getTreeData();
}

function handleImport() {
  openImportModal();
}

/** 停用前自动检查跨模块在手资产：有阻塞资产则引导进入离岗交接向导，零孤儿任务 */
async function handleStatusChange(
  row: Api.System.User,
  value: Api.Common.EnableStatus,
  callback: (flag: boolean) => void
) {
  if (value === '1') {
    const { data: inspect, error: inspectErr } = await fetchInspectUserOffboardingAssets(row.userId);
    if (!inspectErr && inspect && inspect.blockingAssetCount > 0) {
      callback(false);
      window.$message?.warning(`该用户名下有 ${inspect.blockingAssetCount} 项在手责任资产，请先完成离岗交接`);
      openOffboarding(row, 'DISABLE');
      return;
    }
  }

  const { error } = await fetchUpdateUserStatus({
    userId: row.userId,
    status: value
  });

  callback(!error);

  if (!error) {
    window.$message?.success(
      value === '1' ? '账号已停用，在线会话已即时撤销' : $t('page.system.user.statusChangeSuccess')
    );
    getData();
  }
}

function handleExport() {
  download('/system/user/export', searchParams.value, `${$t('page.system.user.title')}_${new Date().getTime()}.xlsx`);
}

const expandedKeys = ref<CommonType.IdType[]>([100]);

const selectable = computed(() => !loading.value);

function handleResetSearch() {
  selectedKeys.value = [];
  getDataByPage();
}
</script>

<template>
  <TableSiderLayout :sider-title="$t('page.system.dept.title')">
    <template #header-extra>
      <NButton size="small" text class="h-18px" @click.stop="() => handleResetTreeData()">
        <template #icon>
          <SvgIcon icon="ic:round-refresh" />
        </template>
      </NButton>
    </template>
    <template #sider>
      <NInput v-model:value="deptPattern" clearable :placeholder="$t('common.keywordSearch')" />
      <NSpin class="dept-tree" :show="treeLoading">
        <NTree
          v-model:expanded-keys="expandedKeys"
          v-model:selected-keys="selectedKeys"
          block-node
          show-line
          :data="deptData as []"
          :show-irrelevant-nodes="false"
          :pattern="deptPattern"
          class="infinite-scroll h-full min-h-200px py-3"
          key-field="id"
          label-field="label"
          virtual-scroll
          :selectable="selectable"
          @update:selected-keys="handleClickTree"
        >
          <template #empty>
            <NEmpty :description="$t('page.system.dept.empty')" class="h-full min-h-200px justify-center" />
          </template>
        </NTree>
      </NSpin>
    </template>
    <div
      class="rbac-page h-full flex-col-stretch gap-12px overflow-hidden lt-sm:overflow-auto"
      :class="{ 'is-dark': themeStore.darkMode }"
    >
      <UserSearch v-model:model="searchParams" @reset="handleResetSearch" @search="getDataByPage" />
      <TableRowCheckAlert v-model:checked-row-keys="checkedRowKeys" />
      <NCard title="政法用户与授权台账" :bordered="false" size="small" class="card-wrapper sm:flex-1-hidden">
        <template #header-extra>
          <TableHeaderOperation
            v-model:columns="columnChecks"
            :disabled-delete="checkedRowKeys.length === 0"
            :loading="loading"
            :show-add="hasAuth('system:user:add')"
            :show-delete="hasAuth('system:user:remove')"
            :show-export="hasAuth('system:user:export')"
            @add="handleAdd"
            @delete="handleBatchDelete"
            @export="handleExport"
            @refresh="getData"
          >
            <template #after>
              <NButton v-if="hasAuth('system:user:import')" size="small" ghost @click="handleImport">
                <template #icon>
                  <icon-material-symbols-upload-rounded class="text-icon" />
                </template>
                {{ $t('common.import') }}
              </NButton>
            </template>
          </TableHeaderOperation>
        </template>
        <NDataTable
          v-model:checked-row-keys="checkedRowKeys"
          :columns="columns"
          :data="data"
          size="small"
          striped
          :flex-height="!appStore.isMobile"
          :scroll-x="scrollX"
          :loading="loading"
          remote
          :row-key="row => row.userId"
          :pagination="mobilePagination"
          class="h-full"
        />
        <UserImportModal v-model:visible="importVisible" @submitted="getData" />
        <UserOperateDrawer
          v-model:visible="drawerVisible"
          :operate-type="operateType"
          :row-data="editingData"
          :dept-data="deptData"
          :dept-id="searchParams.deptId"
          @submitted="getDataByPage"
        />
        <UserPasswordDrawer v-model:visible="passwordVisible" :row-data="editingData" />
        <UserOffboardingModal
          v-model:visible="offboardingVisible"
          :target-user="offboardingTarget"
          :default-action="offboardingDefaultAction"
          @completed="getData"
        />
        <UserSimulateDrawer v-model:visible="simulateVisible" :target-user="simulateTarget" />
      </NCard>
    </div>
  </TableSiderLayout>
</template>

<style scoped lang="scss">
.rbac-page {
  --ts-label-primary: #1d1d1f;
  --ts-label-secondary: #515154;
  --ts-label-tertiary: #6e6e73;
}

.rbac-page.is-dark {
  --ts-label-primary: #f5f5f7;
  --ts-label-secondary: #b4b4bc;
  --ts-label-tertiary: #9898a0;
}

:deep(.ts-label-primary) {
  color: var(--ts-label-primary);
}

:deep(.ts-label-secondary) {
  color: var(--ts-label-secondary);
}

:deep(.ts-label-tertiary) {
  color: var(--ts-label-tertiary);
}

:deep(.hig-action-btn) {
  width: 28px;
  height: 28px;
  padding: 0;
  border-radius: 6px;
}

.dept-tree {
  .n-button {
    --n-padding: 8px !important;
  }

  :deep(.n-tree__empty) {
    height: 100%;
    justify-content: center;
  }

  :deep(.n-spin-content) {
    height: 100%;
  }

  :deep(.infinite-scroll) {
    height: calc(100vh - 228px - var(--calc-footer-height, 0px)) !important;
    max-height: calc(100vh - 228px - var(--calc-footer-height, 0px)) !important;
  }

  @media screen and (max-width: 1024px) {
    :deep(.infinite-scroll) {
      height: calc(100vh - 227px - var(--calc-footer-height, 0px)) !important;
      max-height: calc(100vh - 227px - var(--calc-footer-height, 0px)) !important;
    }
  }

  :deep(.n-tree-node) {
    height: 30px;
  }

  :deep(.n-tree-node-switcher) {
    height: 30px;
  }

  :deep(.n-tree-node-switcher__icon) {
    font-size: 16px !important;
    height: 16px !important;
    width: 16px !important;
  }
}

:deep(.n-data-table-wrapper),
:deep(.n-data-table-base-table),
:deep(.n-data-table-base-table-body) {
  height: 100%;
}

@media screen and (max-width: 800px) {
  :deep(.n-data-table-base-table-body) {
    max-height: calc(100vh - 400px - var(--calc-footer-height, 0px));
  }
}

@media screen and (max-width: 802px) {
  :deep(.n-data-table-base-table-body) {
    max-height: calc(100vh - 473px - var(--calc-footer-height, 0px));
  }
}

:deep(.n-card-header__main) {
  min-width: 69px !important;
}
</style>
