<script setup lang="tsx">
import { ref } from 'vue';
import { NTag } from 'naive-ui';
import { jsonClone } from '@sa/utils';
import { useBoolean } from '@sa/hooks';
import { dataScopeRecord } from '@/constants/business';
import { fetchBatchDeleteRole, fetchGetRoleList, fetchUpdateRoleStatus } from '@/service/api/system/role';
import { useAppStore } from '@/store/modules/app';
import { useThemeStore } from '@/store/modules/theme';
import { useAuth } from '@/hooks/business/auth';
import { useDownload } from '@/hooks/business/download';
import { defaultTransform, useNaivePaginatedTable, useTableOperate } from '@/hooks/common/table';
import { useDict } from '@/hooks/business/dict';
import { $t } from '@/locales';
import ButtonIcon from '@/components/custom/button-icon.vue';
import StatusSwitch from '@/components/custom/status-switch.vue';
import {
  ACQUIRE_MODE_LABELS,
  CLEARANCE_LEVEL_META,
  ROLE_CATEGORY_META,
  parseAcquireModesCsv
} from '../shared/rbac-helpers';
import RoleOperateDrawer from './modules/role-operate-drawer.vue';
import RoleSearch from './modules/role-search.vue';
import RoleAuthUserDrawer from './modules/role-auth-user-drawer.vue';

defineOptions({
  name: 'RoleList'
});

const appStore = useAppStore();
const themeStore = useThemeStore();
const { download } = useDownload();
const { hasAuth } = useAuth();

useDict('sys_normal_disable');

const { bool: authUserDrawerVisible, setTrue: openAuthUserDrawer } = useBoolean(false);
const cloneSourceRole = ref<Api.System.Role | null>(null);

const searchParams = ref<Api.System.RoleSearchParams>({
  pageNum: 1,
  pageSize: 10,
  roleName: null,
  roleKey: null,
  roleCategory: null,
  status: null,
  params: {}
});

const { columns, columnChecks, data, getData, getDataByPage, loading, mobilePagination, scrollX } =
  useNaivePaginatedTable({
    api: () => fetchGetRoleList(searchParams.value),
    transform: response => defaultTransform(response),
    onPaginationParamsChange: params => {
      searchParams.value.pageNum = params.page;
      searchParams.value.pageSize = params.pageSize;
    },
    columns: () => [
      {
        type: 'selection',
        align: 'center',
        width: 48,
        disabled: row => String(row.roleId) === '1' || row.builtinFlag === '1'
      },
      {
        key: 'roleName',
        title: '角色名称与标识',
        align: 'left',
        minWidth: 205,
        render: row => (
          <div class="flex flex-col gap-2px">
            <div class="flex items-center gap-6px">
              <span class="ts-label-primary font-500">{row.roleName}</span>
              {row.builtinFlag === '1' && (
                <NTag size="tiny" type="warning" bordered={false}>
                  内置
                </NTag>
              )}
            </div>
            <span class="ts-label-tertiary text-12px font-mono">{row.roleKey}</span>
          </div>
        )
      },
      {
        key: 'roleCategory',
        title: '职责分类',
        align: 'center',
        width: 108,
        render: row => {
          const meta = ROLE_CATEGORY_META[row.roleCategory ?? 'BUSINESS'] ?? ROLE_CATEGORY_META.BUSINESS;
          return (
            <NTag type={meta.tagType} size="small" bordered={false}>
              {meta.label}
            </NTag>
          );
        }
      },
      {
        key: 'dataScope',
        title: '组织数据范围',
        align: 'center',
        minWidth: 148,
        render: row => (
          <NTag type="info" size="small" bordered={false}>
            {dataScopeRecord[row.dataScope]}
          </NTag>
        )
      },
      {
        key: 'maxClearanceLevel',
        title: '数据安全许可上限',
        align: 'center',
        minWidth: 200,
        render: row => {
          const lv = row.maxClearanceLevel ?? 'L1';
          const lvMeta = CLEARANCE_LEVEL_META[lv] ?? CLEARANCE_LEVEL_META.L1;
          const modes = parseAcquireModesCsv(row.allowedAcquireModes)
            .map(m => ACQUIRE_MODE_LABELS[m] || m)
            .join('/');
          return (
            <div class="flex-center flex-wrap gap-6px">
              <NTag type={lvMeta.tagType} size="small" bordered={false}>
                {lvMeta.shortLabel}
              </NTag>
              <span class="ts-label-secondary whitespace-nowrap text-12px">{modes}</span>
            </div>
          );
        }
      },
      {
        key: 'status',
        title: '状态',
        align: 'center',
        width: 86,
        render(row) {
          return (
            <StatusSwitch
              v-model:value={row.status}
              disabled={String(row.roleId) === '1'}
              info={row.roleName}
              onSubmitted={(value, callback) => handleStatusChange(row, value, callback)}
            />
          );
        }
      },
      {
        key: 'createTime',
        title: '创建时间',
        align: 'center',
        width: 162,
        render: row => <span class="ts-label-secondary tabular-nums text-12px">{row.createTime}</span>
      },
      {
        key: 'operate',
        title: $t('common.operate'),
        align: 'center',
        width: 124,
        fixed: 'right',
        render: row => {
          if (String(row.roleId) === '1') {
            return <span class="ts-label-tertiary text-12px">内置保护</span>;
          }

          return (
            <div class="flex-center gap-4px">
              {hasAuth('system:role:edit') && (
                <ButtonIcon
                  class="hig-action-btn"
                  type="primary"
                  icon="carbon:edit"
                  tooltipContent="配置权限与安全范围"
                  onClick={() => openEditRole(row.roleId)}
                />
              )}
              {hasAuth('system:role:edit') && (
                <ButtonIcon
                  class="hig-action-btn"
                  type="primary"
                  icon="carbon:user-multiple"
                  tooltipContent="分配用户"
                  onClick={() => handleAuthUser(row)}
                />
              )}
              {row.builtinFlag === '1' && hasAuth('system:role:add') && (
                <ButtonIcon
                  class="hig-action-btn"
                  type="default"
                  icon="carbon:copy"
                  tooltipContent="复制为新角色"
                  onClick={() => openCloneRole(row)}
                />
              )}
              {row.builtinFlag !== '1' && hasAuth('system:role:remove') && (
                <ButtonIcon
                  class="hig-action-btn"
                  type="error"
                  icon="carbon:trash-can"
                  tooltipContent={$t('common.delete')}
                  popconfirmContent={`确认删除自定义角色「${row.roleName}」？此操作不可撤销。`}
                  onPositiveClick={() => handleDelete(row.roleId)}
                />
              )}
            </div>
          );
        }
      }
    ]
  });

const { drawerVisible, operateType, editingData, handleAdd, handleEdit, checkedRowKeys, onBatchDeleted, onDeleted } =
  useTableOperate(data, 'roleId', getData);

function openAddRole() {
  cloneSourceRole.value = null;
  handleAdd();
}

function openEditRole(roleId: CommonType.IdType) {
  cloneSourceRole.value = null;
  handleEdit(roleId);
}

function openCloneRole(row: Api.System.Role) {
  cloneSourceRole.value = jsonClone(row);
  handleAdd();
}

async function handleBatchDelete() {
  const { error } = await fetchBatchDeleteRole(checkedRowKeys.value);
  if (error) return;
  onBatchDeleted();
}

async function handleDelete(roleId: CommonType.IdType) {
  const { error } = await fetchBatchDeleteRole([roleId]);
  if (error) return;
  onDeleted();
}

async function handleExport() {
  download('/system/role/export', searchParams.value, `角色_${new Date().getTime()}.xlsx`);
}

async function handleStatusChange(
  row: Api.System.Role,
  value: Api.Common.EnableStatus,
  callback: (flag: boolean) => void
) {
  const { error } = await fetchUpdateRoleStatus({
    roleId: row.roleId,
    status: value
  });
  callback(!error);
  if (!error) {
    window.$message?.success('状态修改成功，权限变更已实时生效');
    getData();
  }
}

function handleAuthUser(row: Api.System.Role) {
  const findItem = data.value.find(item => item.roleId === row.roleId) || null;
  editingData.value = jsonClone(findItem);
  openAuthUserDrawer();
}
</script>

<template>
  <div
    class="rbac-page min-h-500px flex-col-stretch gap-16px overflow-hidden lt-sm:overflow-auto"
    :class="{ 'is-dark': themeStore.darkMode }"
  >
    <RoleSearch v-model:model="searchParams" @search="getDataByPage" />
    <NCard title="角色与权限治理" :bordered="false" size="small" class="card-wrapper sm:flex-1-hidden">
      <template #header-extra>
        <TableHeaderOperation
          v-model:columns="columnChecks"
          :disabled-delete="checkedRowKeys.length === 0"
          :loading="loading"
          :show-add="hasAuth('system:role:add')"
          :show-delete="hasAuth('system:role:remove')"
          :show-export="hasAuth('system:role:export')"
          @add="openAddRole"
          @delete="handleBatchDelete"
          @export="handleExport"
          @refresh="getData"
        />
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
        :row-key="row => row.roleId"
        :pagination="mobilePagination"
        class="sm:h-full"
      />
      <RoleOperateDrawer
        v-model:visible="drawerVisible"
        :operate-type="operateType"
        :row-data="editingData"
        :clone-source="cloneSourceRole"
        @submitted="getData"
      />
      <RoleAuthUserDrawer v-model:visible="authUserDrawerVisible" :row-data="editingData" @submitted="getData" />
    </NCard>
  </div>
</template>

<style scoped>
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
</style>
