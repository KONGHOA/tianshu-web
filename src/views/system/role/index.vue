<script setup lang="tsx">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';
import { NButton, NDatePicker, NPopconfirm, NPopover, NTag, NTooltip } from 'naive-ui';
import type { InputInst } from 'naive-ui';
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
import '../shared/rbac-workspace.css';
import RoleOperateDrawer from './modules/role-operate-drawer.vue';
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
const filterPopoverVisible = ref(false);
const searchInputRef = ref<InputInst | null>(null);
const dateRangeCreateTime = ref<[string, string] | null>(null);
let searchTimer: number | null = null;

const searchParams = ref<Api.System.RoleSearchParams>({
  pageNum: 1,
  pageSize: 10,
  roleName: null,
  roleKey: null,
  roleCategory: null,
  status: null,
  params: {}
});

const categorySegmentOptions: Array<{ label: string; value: Api.System.RoleCategory | null }> = [
  { label: '全部', value: null },
  { label: '三员分立', value: 'THREE_ADMIN' },
  { label: '治理审批', value: 'APPROVAL' },
  { label: '工程实施', value: 'ENGINEERING' },
  { label: '一线业务', value: 'BUSINESS' },
  { label: '外协受限', value: 'EXTERNAL' }
];

const statusFacetOptions: Array<{ label: string; value: Api.Common.EnableStatus }> = [
  { label: '正常', value: '0' },
  { label: '停用', value: '1' }
];

const { columns, data, getData, getDataByPage, loading, pagination, scrollX } = useNaivePaginatedTable({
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
                class="hig-action-btn is-primary"
                icon="carbon:edit"
                tooltipContent="配置权限与安全范围"
                onClick={() => openEditRole(row.roleId)}
              />
            )}
            {hasAuth('system:role:edit') && (
              <ButtonIcon
                class="hig-action-btn is-primary"
                icon="carbon:user-multiple"
                tooltipContent="分配用户"
                onClick={() => handleAuthUser(row)}
              />
            )}
            {row.builtinFlag === '1' && hasAuth('system:role:add') && (
              <ButtonIcon
                class="hig-action-btn"
                icon="carbon:copy"
                tooltipContent="复制为新角色"
                onClick={() => openCloneRole(row)}
              />
            )}
            {row.builtinFlag !== '1' && hasAuth('system:role:remove') && (
              <ButtonIcon
                class="hig-action-btn is-danger"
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

const activePopoverFilterCount = computed(() => {
  let count = 0;
  if (searchParams.value.status) count += 1;
  if (searchParams.value.roleKey?.trim()) count += 1;
  if (dateRangeCreateTime.value?.length === 2) count += 1;
  return count;
});

const hasActiveFilterStrip = computed(() => activePopoverFilterCount.value > 0);

const hasAnyFilter = computed(
  () =>
    hasActiveFilterStrip.value ||
    Boolean(searchParams.value.roleName?.trim()) ||
    Boolean(searchParams.value.roleCategory)
);

function handleSelectCategory(category: Api.System.RoleCategory | null) {
  if (searchParams.value.roleCategory === category) return;
  searchParams.value.roleCategory = category;
  checkedRowKeys.value = [];
  getDataByPage();
}

function toggleStatusFilter(status: Api.Common.EnableStatus) {
  searchParams.value.status = searchParams.value.status === status ? null : status;
  getDataByPage();
}

function onDateRangeCreateTimeUpdate(value: [string, string] | null) {
  searchParams.value.params = {
    ...searchParams.value.params,
    beginTime: value?.[0],
    endTime: value?.[1]
  };
  getDataByPage();
}

function handleKeywordInput() {
  if (searchTimer !== null) window.clearTimeout(searchTimer);
  searchTimer = window.setTimeout(() => {
    getDataByPage();
  }, 240);
}

function clearPopoverFilters() {
  searchParams.value.status = null;
  searchParams.value.roleKey = null;
  dateRangeCreateTime.value = null;
  searchParams.value.params = {};
  getDataByPage();
}

function handleResetAll() {
  if (searchTimer !== null) {
    window.clearTimeout(searchTimer);
    searchTimer = null;
  }
  searchParams.value.roleName = null;
  searchParams.value.roleKey = null;
  searchParams.value.roleCategory = null;
  searchParams.value.status = null;
  dateRangeCreateTime.value = null;
  searchParams.value.params = {};
  checkedRowKeys.value = [];
  getDataByPage();
}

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

function handleGlobalKeydown(e: KeyboardEvent) {
  if (e.key !== '/' || e.ctrlKey || e.metaKey || e.altKey) return;
  const target = e.target as HTMLElement | null;
  if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)) {
    return;
  }
  e.preventDefault();
  searchInputRef.value?.focus();
}

onMounted(() => {
  window.addEventListener('keydown', handleGlobalKeydown);
});

onBeforeUnmount(() => {
  window.removeEventListener('keydown', handleGlobalKeydown);
  if (searchTimer !== null) window.clearTimeout(searchTimer);
});
</script>

<template>
  <div
    class="rbac-theme-scope min-h-500px flex-col-stretch overflow-hidden lt-sm:overflow-auto"
    :class="{ 'is-dark': themeStore.darkMode }"
  >
    <!-- 主容器：与数据源/数据标准/用户管理页完全同源的一体化精密工作台 -->
    <section class="rbac-shell">
      <!-- 1. 统一单层精密顶栏 -->
      <header class="rbac-toolbar">
        <!-- Leading：政法职责分类分段控制器 -->
        <div role="group" aria-label="按职责分类筛选角色" class="rbac-segmented">
          <button
            v-for="opt in categorySegmentOptions"
            :key="String(opt.value)"
            type="button"
            :aria-pressed="searchParams.roleCategory === opt.value"
            class="rbac-focus-ring rbac-seg-btn"
            :class="{ 'is-selected': searchParams.roleCategory === opt.value }"
            @click="handleSelectCategory(opt.value)"
          >
            {{ opt.label }}
          </button>
        </div>

        <!-- Center：Spotlight 风格搜索 + 多维筛选 Popover -->
        <div class="flex flex-1 flex-wrap items-center justify-start gap-8px xl:justify-center">
          <NInput
            ref="searchInputRef"
            v-model:value="searchParams.roleName"
            size="small"
            placeholder="搜索角色名称…"
            clearable
            aria-label="搜索角色名称"
            class="rbac-search-input max-w-280px min-w-180px flex-1"
            @update:value="handleKeywordInput"
            @keyup.enter="getDataByPage()"
          >
            <template #prefix>
              <icon-carbon-search class="text-14px text-[var(--rbac-ink-tertiary)]" />
            </template>
            <template v-if="!searchParams.roleName" #suffix>
              <kbd
                class="hidden rd-4px border border-[var(--rbac-border)] bg-[var(--rbac-surface)] px-5px py-1px text-10.5px text-[var(--rbac-ink-tertiary)] font-mono leading-none sm:inline-block"
              >
                /
              </kbd>
            </template>
          </NInput>

          <NPopover
            v-model:show="filterPopoverVisible"
            trigger="click"
            placement="bottom-start"
            :show-arrow="false"
            content-style="padding: 12px 14px;"
          >
            <template #trigger>
              <button
                type="button"
                aria-label="按状态、标识与创建时间筛选角色"
                :aria-expanded="filterPopoverVisible"
                class="rbac-focus-ring rbac-tool-btn"
                :class="{ 'is-active': activePopoverFilterCount > 0 }"
              >
                <icon-carbon-filter class="text-13.5px" />
                <span>筛选</span>
                <span
                  v-if="activePopoverFilterCount > 0"
                  class="inline-flex h-16px min-w-16px items-center justify-center rd-full bg-[var(--rbac-accent)] px-4px text-10.5px text-white font-600 font-mono tabular-nums"
                >
                  {{ activePopoverFilterCount }}
                </span>
              </button>
            </template>

            <div class="rbac-theme-scope w-310px flex flex-col gap-12px" :class="{ 'is-dark': themeStore.darkMode }">
              <div>
                <div class="mb-6px flex items-center justify-between">
                  <span class="text-12px text-[var(--rbac-ink-secondary)] font-600">角色状态</span>
                  <button
                    v-if="searchParams.status"
                    type="button"
                    class="cursor-pointer border-0 bg-transparent p-0 text-12px text-[var(--rbac-accent)] hover:underline"
                    @click="
                      searchParams.status = null;
                      getDataByPage();
                    "
                  >
                    清除
                  </button>
                </div>
                <div class="flex flex-wrap gap-6px">
                  <button
                    v-for="opt in statusFacetOptions"
                    :key="opt.value"
                    type="button"
                    class="rbac-focus-ring rbac-facet-chip"
                    :class="{ 'is-active': searchParams.status === opt.value }"
                    @click="toggleStatusFilter(opt.value)"
                  >
                    {{ opt.label }}
                  </button>
                </div>
              </div>

              <div>
                <div class="mb-6px text-12px text-[var(--rbac-ink-secondary)] font-600">角色标识</div>
                <NInput
                  v-model:value="searchParams.roleKey"
                  size="small"
                  clearable
                  placeholder="例如 data_steward"
                  @update:value="handleKeywordInput"
                  @keyup.enter="getDataByPage()"
                />
              </div>

              <div>
                <div class="mb-6px text-12px text-[var(--rbac-ink-secondary)] font-600">创建时间</div>
                <NDatePicker
                  v-model:formatted-value="dateRangeCreateTime"
                  size="small"
                  type="datetimerange"
                  value-format="yyyy-MM-dd HH:mm:ss"
                  clearable
                  :default-time="['00:00:00', '23:59:59']"
                  class="w-full"
                  @update:formatted-value="onDateRangeCreateTimeUpdate"
                />
              </div>

              <div
                v-if="activePopoverFilterCount > 0"
                class="flex justify-end border-t border-[var(--rbac-border)] pt-8px"
              >
                <NButton size="tiny" quaternary @click="clearPopoverFilters">重置筛选条件</NButton>
              </div>
            </div>
          </NPopover>
        </div>

        <!-- Trailing：轻质次级动作 + 唯一突出主 CTA -->
        <div class="flex shrink-0 items-center gap-7px">
          <NTooltip trigger="hover">
            <template #trigger>
              <button
                type="button"
                aria-label="刷新角色列表"
                :disabled="loading"
                class="rbac-focus-ring rbac-tool-btn is-icon"
                @click="getData()"
              >
                <icon-carbon-renew class="text-14px" :class="{ 'animate-spin': loading }" />
              </button>
            </template>
            刷新角色列表
          </NTooltip>

          <button
            v-if="hasAuth('system:role:export')"
            type="button"
            class="rbac-focus-ring rbac-tool-btn"
            @click="handleExport"
          >
            <icon-carbon-download class="text-13.5px" />
            <span>{{ $t('common.export') }}</span>
          </button>

          <button
            v-if="hasAuth('system:role:add')"
            type="button"
            class="rbac-focus-ring rbac-primary-btn"
            @click="openAddRole"
          >
            <icon-carbon-add class="text-15px" />
            <span>新建角色</span>
          </button>
        </div>
      </header>

      <!-- 2. 按需活跃筛选芯片条（默认零占位） -->
      <div v-if="hasActiveFilterStrip" class="rbac-filter-strip">
        <span class="text-[var(--rbac-ink-tertiary)]">已筛选：</span>

        <span v-if="searchParams.status" class="rbac-filter-chip">
          <span>状态：{{ searchParams.status === '0' ? '正常' : '停用' }}</span>
          <button
            type="button"
            aria-label="清除状态筛选"
            class="rbac-focus-ring inline-flex h-16px w-16px cursor-pointer items-center justify-center rd-full border-0 bg-transparent p-0 text-[var(--rbac-ink-tertiary)] hover:text-[var(--rbac-ink-primary)]"
            @click="
              searchParams.status = null;
              getDataByPage();
            "
          >
            <icon-carbon-close class="text-11px" />
          </button>
        </span>

        <span v-if="searchParams.roleKey?.trim()" class="rbac-filter-chip">
          <span>标识：{{ searchParams.roleKey }}</span>
          <button
            type="button"
            aria-label="清除角色标识筛选"
            class="rbac-focus-ring inline-flex h-16px w-16px cursor-pointer items-center justify-center rd-full border-0 bg-transparent p-0 text-[var(--rbac-ink-tertiary)] hover:text-[var(--rbac-ink-primary)]"
            @click="
              searchParams.roleKey = null;
              getDataByPage();
            "
          >
            <icon-carbon-close class="text-11px" />
          </button>
        </span>

        <span v-if="dateRangeCreateTime?.length === 2" class="rbac-filter-chip">
          <span>创建时间：{{ dateRangeCreateTime[0].slice(0, 10) }} ~ {{ dateRangeCreateTime[1].slice(0, 10) }}</span>
          <button
            type="button"
            aria-label="清除创建时间筛选"
            class="rbac-focus-ring inline-flex h-16px w-16px cursor-pointer items-center justify-center rd-full border-0 bg-transparent p-0 text-[var(--rbac-ink-tertiary)] hover:text-[var(--rbac-ink-primary)]"
            @click="onDateRangeCreateTimeUpdate(null)"
          >
            <icon-carbon-close class="text-11px" />
          </button>
        </span>

        <button
          type="button"
          class="rbac-focus-ring cursor-pointer border-0 bg-transparent px-4px text-12px text-[var(--rbac-accent)] font-500 hover:underline"
          @click="handleResetAll"
        >
          重置全部
        </button>
      </div>

      <!-- 3. 按需批量操作浮条（仅勾选自定义角色时出现） -->
      <div v-if="checkedRowKeys.length > 0" class="rbac-batch-strip">
        <span class="font-600 tabular-nums">已勾选 {{ checkedRowKeys.length }} 个自定义角色</span>
        <div class="flex items-center gap-8px">
          <NPopconfirm v-if="hasAuth('system:role:remove')" @positive-click="handleBatchDelete">
            <template #trigger>
              <NButton size="tiny" type="error" secondary>批量删除</NButton>
            </template>
            确认删除已勾选的 {{ checkedRowKeys.length }} 个自定义角色？此操作不可撤销。
          </NPopconfirm>
          <NButton size="tiny" quaternary @click="checkedRowKeys = []">取消选择</NButton>
        </div>
      </div>

      <!-- 4. 无缝平滑主表格 -->
      <main class="min-h-0 min-w-0 flex flex-1 flex-col overflow-hidden bg-[var(--rbac-surface)]">
        <div
          v-if="!loading && data.length === 0"
          class="flex flex-1 flex-col items-center justify-center gap-10px px-20px py-40px text-center"
        >
          <div
            class="h-44px w-44px flex items-center justify-center rd-12px border border-[var(--rbac-border)] bg-[var(--rbac-surface-subtle)] text-[var(--rbac-ink-tertiary)]"
          >
            <icon-carbon-user-role class="text-22px" />
          </div>
          <div class="text-14px text-[var(--rbac-ink-primary)] font-600">
            {{ hasAnyFilter ? '当前筛选条件下暂无匹配角色' : '暂无岗位角色' }}
          </div>
          <div class="max-w-360px text-12.5px text-[var(--rbac-ink-tertiary)] leading-relaxed">
            {{
              hasAnyFilter
                ? '可切换职责分类或重置筛选条件查看全部岗位角色。'
                : '点击右上角「新建角色」配置 11 域 4 档权限与数据安全许可上限。'
            }}
          </div>
          <div class="mt-4px flex items-center gap-8px">
            <NButton v-if="hasAnyFilter" size="small" secondary @click="handleResetAll">重置筛选</NButton>
            <NButton v-if="hasAuth('system:role:add')" size="small" type="primary" @click="openAddRole">
              新建角色
            </NButton>
          </div>
        </div>

        <div v-else class="rbac-table-box min-h-0 min-w-0 flex flex-1 flex-col overflow-hidden">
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
            :row-key="row => row.roleId"
            class="rbac-data-table h-full"
          />
        </div>

        <!-- 吸底标准分页栏 -->
        <div class="rbac-footer-bar">
          <span class="text-12px text-[var(--rbac-ink-tertiary)] tabular-nums">
            共 {{ (pagination.itemCount ?? 0).toLocaleString('zh-CN') }} 个岗位角色
          </span>
          <NPagination
            size="small"
            :page="pagination.page"
            :page-size="pagination.pageSize"
            :item-count="pagination.itemCount"
            show-size-picker
            :page-sizes="[10, 15, 20, 30]"
            @update:page="pagination.onUpdatePage"
            @update:page-size="pagination.onUpdatePageSize"
          />
        </div>
      </main>
    </section>

    <RoleOperateDrawer
      v-model:visible="drawerVisible"
      :operate-type="operateType"
      :row-data="editingData"
      :clone-source="cloneSourceRole"
      @submitted="getData"
    />
    <RoleAuthUserDrawer v-model:visible="authUserDrawerVisible" :row-data="editingData" @submitted="getData" />
  </div>
</template>

<style scoped></style>
