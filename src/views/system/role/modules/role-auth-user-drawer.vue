<script setup lang="tsx">
import { computed, ref, toRaw, watch } from 'vue';
import { NEllipsis, NTag } from 'naive-ui';
import { jsonClone } from '@sa/utils';
import {
  fetchGetRoleUserList,
  fetchGetUserList,
  fetchUpdateRoleAuthUser,
  fetchUpdateRoleAuthUserCancel
} from '@/service/api/system';
import { useAppStore } from '@/store/modules/app';
import { useThemeStore } from '@/store/modules/theme';
import { useDict } from '@/hooks/business/dict';
import { defaultTransform, useNaivePaginatedTable, useTableOperate } from '@/hooks/common/table';
import { arraysEqualSet } from '@/utils/common';
import { $t } from '@/locales';
import DictTag from '@/components/custom/dict-tag.vue';
import { maskPhoneNumber, maskPoliceNo } from '../../shared/rbac-helpers';
import '../../shared/rbac-workspace.css';

defineOptions({
  name: 'RoleAuthUserDrawer'
});

interface Props {
  rowData?: Api.System.Role | null;
}

const props = defineProps<Props>();

interface Emits {
  (e: 'submitted'): void;
}

const emit = defineEmits<Emits>();

const visible = defineModel<boolean>('visible', {
  default: false
});

const appStore = useAppStore();
const themeStore = useThemeStore();

const title = computed(() => (props.rowData?.roleName ? `分配用户权限 — ${props.rowData.roleName}` : '分配用户权限'));

useDict('sys_normal_disable', false);

const searchParams = ref<Api.System.UserSearchParams>({
  pageNum: 1,
  pageSize: 20,
  deptId: null,
  userName: null,
  nickName: null,
  phonenumber: null,
  status: null,
  params: {}
});

const defaultModel = jsonClone(toRaw(searchParams.value));

const { columns, data, getData, getDataByPage, loading, pagination, scrollX } = useNaivePaginatedTable({
  immediate: false,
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
      width: 44
    },
    {
      key: 'userName',
      title: '干警与账号',
      align: 'left',
      minWidth: 180,
      render: row => (
        <div class="flex flex-col gap-2px">
          <div class="flex items-center gap-6px">
            <NEllipsis class="ts-label-primary font-500">{row.nickName || row.userName}</NEllipsis>
            {row.policeNo && (
              <NTag size="tiny" bordered={false} class="font-mono">
                {maskPoliceNo(row.policeNo)}
              </NTag>
            )}
          </div>
          <span class="ts-label-tertiary text-12px font-mono">{row.userName}</span>
        </div>
      )
    },
    {
      key: 'deptName',
      title: '所属机构',
      align: 'left',
      minWidth: 135,
      ellipsis: { tooltip: true }
    },
    {
      key: 'phonenumber',
      title: '手机号（脱敏）',
      align: 'center',
      width: 128,
      render: row => (
        <span class="ts-label-secondary tabular-nums font-mono text-12px">{maskPhoneNumber(row.phonenumber)}</span>
      )
    },
    {
      key: 'status',
      title: '状态',
      align: 'center',
      width: 82,
      render(row) {
        return <DictTag size="small" value={row.status} dictCode="sys_normal_disable" />;
      }
    },
    {
      key: 'createTime',
      title: '创建时间',
      align: 'center',
      width: 156,
      render: row => <span class="ts-label-secondary tabular-nums text-12px">{row.createTime}</span>
    }
  ]
});

const { checkedRowKeys } = useTableOperate(data, 'userId', getData);

const checkedUserIds = ref<CommonType.IdType[]>([]);

async function handleUpdateModelWhenEdit() {
  checkedRowKeys.value = [];
  getDataByPage();
  const { data: roleUserList } = await fetchGetRoleUserList({
    roleId: props.rowData?.roleId
  });
  checkedUserIds.value = roleUserList?.rows.map(item => item.userId) || [];
  checkedRowKeys.value = [...checkedUserIds.value];
}

function closeDrawer() {
  visible.value = false;
}

async function handleSubmit() {
  if (arraysEqualSet(checkedUserIds.value, checkedRowKeys.value)) {
    window.$message?.warning($t('common.noChange'));
    return;
  }

  const cancelUserIds = checkedUserIds.value.filter(item => !checkedRowKeys.value.includes(item));
  if (cancelUserIds.length > 0) {
    const { error: cancelError } = await fetchUpdateRoleAuthUserCancel(props.rowData!.roleId, cancelUserIds);
    if (cancelError) return;
  }

  const addUserIds = checkedRowKeys.value.filter(item => !checkedUserIds.value.includes(item));
  if (addUserIds.length > 0) {
    const { error: addError } = await fetchUpdateRoleAuthUser(props.rowData!.roleId, addUserIds);
    if (addError) return;
  }

  window.$message?.success($t('common.updateSuccess'));
  closeDrawer();
  emit('submitted');
}

function reset() {
  Object.assign(searchParams.value, jsonClone(defaultModel));
}

function handleResetAndSearch() {
  reset();
  getDataByPage();
}

watch(visible, val => {
  if (val) {
    reset();
    handleUpdateModelWhenEdit();
  }
});
</script>

<template>
  <NDrawer
    v-model:show="visible"
    display-directive="show"
    :width="920"
    class="max-w-94%"
    content-class="h-full"
    wrapper-class="h-full"
  >
    <NDrawerContent :title="title" :native-scrollbar="false" closable body-class="h-full" body-content-class="h-full">
      <div
        class="rbac-theme-scope h-full flex-col-stretch gap-12px overflow-hidden"
        :class="{ 'is-dark': themeStore.darkMode }"
      >
        <!-- 单层集成筛选与台账面板 -->
        <section class="rbac-shell">
          <div class="rbac-toolbar">
            <div class="flex flex-1 flex-wrap items-center gap-8px">
              <div class="w-190px">
                <NInput
                  v-model:value="searchParams.nickName"
                  size="small"
                  clearable
                  placeholder="搜索姓名或昵称…"
                  class="rbac-search-input"
                  @keyup.enter="getDataByPage()"
                >
                  <template #prefix>
                    <icon-carbon-search class="text-14px text-[var(--rbac-ink-tertiary)]" />
                  </template>
                </NInput>
              </div>
              <div class="w-150px">
                <NInput
                  v-model:value="searchParams.userName"
                  size="small"
                  clearable
                  placeholder="登录账号"
                  class="rbac-search-input"
                  @keyup.enter="getDataByPage()"
                />
              </div>
              <div class="w-190px">
                <DeptTreeSelect
                  v-model:value="searchParams.deptId"
                  size="small"
                  placeholder="按所属机构筛选"
                  @update:value="getDataByPage()"
                />
              </div>
            </div>
            <div class="flex items-center gap-6px">
              <button type="button" class="rbac-focus-ring rbac-tool-btn" @click="handleResetAndSearch">重置</button>
              <button type="button" class="rbac-focus-ring rbac-primary-btn" @click="getDataByPage()">查询</button>
            </div>
          </div>

          <div class="rbac-table-box min-h-0 flex-1 overflow-hidden">
            <NDataTable
              v-model:checked-row-keys="checkedRowKeys"
              :columns="columns"
              :data="data"
              size="small"
              :bordered="false"
              :single-line="true"
              striped
              :flex-height="!appStore.isMobile"
              :scroll-x="scrollX"
              :loading="loading"
              remote
              :row-key="row => row.userId"
              class="rbac-data-table h-full"
            />
          </div>

          <div class="rbac-footer-bar">
            <span class="text-12px text-[var(--rbac-ink-tertiary)] tabular-nums">
              已勾选 {{ checkedRowKeys.length }} 人 · 共 {{ pagination.itemCount ?? 0 }} 名用户
            </span>
            <NPagination
              size="small"
              :page="pagination.page"
              :page-size="pagination.pageSize"
              :item-count="pagination.itemCount"
              show-size-picker
              :page-sizes="[10, 20, 30]"
              @update:page="pagination.onUpdatePage"
              @update:page-size="pagination.onUpdatePageSize"
            />
          </div>
        </section>
      </div>
      <template #footer>
        <NSpace :size="12">
          <NButton @click="closeDrawer">{{ $t('common.cancel') }}</NButton>
          <NButton type="primary" @click="handleSubmit">保存授权（已选 {{ checkedRowKeys.length }} 人）</NButton>
        </NSpace>
      </template>
    </NDrawerContent>
  </NDrawer>
</template>

<style scoped></style>
