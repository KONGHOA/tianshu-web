<script setup lang="tsx">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';
import { NAvatar, NButton, NDropdown, NEllipsis, NPopconfirm, NPopover, NTag, NTooltip } from 'naive-ui';
import type { DropdownOption, InputInst } from 'naive-ui';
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
  CLEARANCE_LEVEL_OPTIONS,
  ROLE_CATEGORY_META,
  maskPhoneNumber,
  maskPoliceNo,
  resolveValidUntilMeta
} from '../shared/rbac-helpers';
import '../shared/rbac-workspace.css';
import UserOperateDrawer from './modules/user-operate-drawer.vue';
import UserImportModal from './modules/user-import-modal.vue';
import UserPasswordDrawer from './modules/user-password-drawer.vue';
import UserOffboardingModal from './modules/user-offboarding-modal.vue';
import UserSimulateDrawer from './modules/user-simulate-drawer.vue';

defineOptions({
  name: 'UserList'
});

useDict('sys_user_sex');
useDict('sys_normal_disable');
const { options: policeBizOptions } = useDict('gov_catalog_police_biz');

const { hasAuth } = useAuth();
const appStore = useAppStore();
const themeStore = useThemeStore();
const { download } = useDownload();

const { bool: importVisible, setTrue: openImportModal } = useBoolean();
const { bool: passwordVisible, setTrue: openPasswordDrawer } = useBoolean();
const { bool: offboardingVisible, setTrue: openOffboardingModal } = useBoolean();
const { bool: simulateVisible, setTrue: openSimulateDrawer } = useBoolean();

const sidebarCollapsed = ref(false);
const mobileSidebarVisible = ref(false);
const filterPopoverVisible = ref(false);
const searchInputRef = ref<InputInst | null>(null);
let searchTimer: number | null = null;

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

const statusSegmentOptions: Array<{ label: string; value: Api.Common.EnableStatus | null; tone: string }> = [
  { label: '全部', value: null, tone: 'all' },
  { label: '正常', value: '0', tone: 'ok' },
  { label: '停用', value: '1', tone: 'muted' }
];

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

const { columns, data, getData, getDataByPage, loading, pagination, scrollX } = useNaivePaginatedTable({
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
        <span class="ts-label-secondary tabular-nums font-mono text-12px">{maskPhoneNumber(row.phonenumber)}</span>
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
                class="hig-action-btn is-primary"
                icon="carbon:security"
                tooltipContent="权限实效透视沙箱"
                onClick={() => openSimulate(row)}
              />
            )}
            {String(row.userId) !== '1' && hasAuth('system:user:edit') && (
              <ButtonIcon
                class="hig-action-btn is-primary"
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

// ==================== 组织机构目录树 ====================
const { loading: treeLoading, startLoading: startTreeLoading, endLoading: endTreeLoading } = useLoading();
const deptPattern = ref<string>('');
const deptData = ref<Api.Common.CommonTreeRecord>([]);
const selectedKeys = ref<string[]>([]);
const expandedKeys = ref<CommonType.IdType[]>([100]);

async function getTreeData() {
  startTreeLoading();
  const { data: tree, error } = await fetchGetDeptTree();
  if (!error) {
    deptData.value = tree;
  }
  endTreeLoading();
}

getTreeData();

interface DeptNodeLike {
  id: CommonType.IdType;
  label: string;
  children?: unknown;
}

function findDeptLabel(nodes: ReadonlyArray<DeptNodeLike>, targetId: CommonType.IdType): string {
  for (const node of nodes) {
    if (String(node.id) === String(targetId)) return node.label;
    if (Array.isArray(node.children) && node.children.length > 0) {
      const found = findDeptLabel(node.children as ReadonlyArray<DeptNodeLike>, targetId);
      if (found) return found;
    }
  }
  return '';
}

const selectedDeptLabel = computed(() =>
  searchParams.value.deptId ? findDeptLabel(deptData.value, searchParams.value.deptId) : ''
);

const selectedPoliceBizLabel = computed(() => {
  if (!searchParams.value.policeCategory) return '';
  return (
    policeBizOptions.value.find(o => String(o.value) === String(searchParams.value.policeCategory))?.label ||
    searchParams.value.policeCategory
  );
});

const selectedClearanceLabel = computed(() => {
  if (!searchParams.value.clearanceLevel) return '';
  return CLEARANCE_LEVEL_META[searchParams.value.clearanceLevel]?.shortLabel || searchParams.value.clearanceLevel;
});

const activePopoverFilterCount = computed(() => {
  let count = 0;
  if (searchParams.value.clearanceLevel) count += 1;
  if (searchParams.value.policeCategory) count += 1;
  if (searchParams.value.userName?.trim()) count += 1;
  if (searchParams.value.policeNo?.trim()) count += 1;
  return count;
});

const hasActiveFilterStrip = computed(
  () =>
    Boolean(selectedDeptLabel.value) ||
    Boolean(selectedClearanceLabel.value) ||
    Boolean(selectedPoliceBizLabel.value) ||
    Boolean(searchParams.value.userName?.trim()) ||
    Boolean(searchParams.value.policeNo?.trim())
);

const hasAnyFilter = computed(
  () =>
    hasActiveFilterStrip.value || Boolean(searchParams.value.nickName?.trim()) || Boolean(searchParams.value.status)
);

function handleClickTree(keys: string[]) {
  searchParams.value.deptId = keys.length ? keys[0] : null;
  checkedRowKeys.value = [];
  mobileSidebarVisible.value = false;
  getDataByPage();
}

function clearDeptSelection() {
  selectedKeys.value = [];
  searchParams.value.deptId = null;
  checkedRowKeys.value = [];
  getDataByPage();
}

function handleResetTreeData() {
  deptPattern.value = '';
  getTreeData();
}

function handleSelectStatus(status: Api.Common.EnableStatus | null) {
  if (searchParams.value.status === status) return;
  searchParams.value.status = status;
  checkedRowKeys.value = [];
  getDataByPage();
}

function toggleClearanceFilter(level: Api.System.ClearanceLevel) {
  searchParams.value.clearanceLevel = searchParams.value.clearanceLevel === level ? null : level;
  getDataByPage();
}

function handleKeywordInput() {
  if (searchTimer !== null) window.clearTimeout(searchTimer);
  searchTimer = window.setTimeout(() => {
    getDataByPage();
  }, 240);
}

function clearPopoverFilters() {
  searchParams.value.clearanceLevel = null;
  searchParams.value.policeCategory = null;
  searchParams.value.userName = null;
  searchParams.value.policeNo = null;
  getDataByPage();
}

function handleResetAll() {
  if (searchTimer !== null) {
    window.clearTimeout(searchTimer);
    searchTimer = null;
  }
  selectedKeys.value = [];
  searchParams.value.deptId = null;
  searchParams.value.nickName = null;
  searchParams.value.userName = null;
  searchParams.value.policeNo = null;
  searchParams.value.policeCategory = null;
  searchParams.value.clearanceLevel = null;
  searchParams.value.phonenumber = null;
  searchParams.value.status = null;
  checkedRowKeys.value = [];
  getDataByPage();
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

function handleGlobalKeydown(e: KeyboardEvent) {
  if (e.key !== '/' || e.ctrlKey || e.metaKey || e.altKey) return;
  const target = e.target as HTMLElement | null;
  if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)) {
    return;
  }
  e.preventDefault();
  searchInputRef.value?.focus();
}

const selectable = computed(() => !loading.value);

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
    <!-- 主容器：与数据源/数据标准页同源的一体化 macOS 双栏工作台 -->
    <section class="rbac-shell">
      <!-- 1. 统一单层精密顶栏 -->
      <header class="rbac-toolbar">
        <!-- Leading：机构侧栏切换 + 账号状态分段筛选 -->
        <div class="min-w-0 flex flex-wrap items-center gap-8px">
          <NTooltip trigger="hover">
            <template #trigger>
              <button
                type="button"
                :aria-label="sidebarCollapsed ? '展开组织机构目录' : '收起组织机构目录'"
                :aria-expanded="!sidebarCollapsed"
                class="rbac-focus-ring rbac-tool-btn is-icon rbac-desktop-only"
                @click="sidebarCollapsed = !sidebarCollapsed"
              >
                <icon-carbon-side-panel-open v-if="sidebarCollapsed" class="text-15px" />
                <icon-carbon-side-panel-close v-else class="text-15px" />
              </button>
            </template>
            {{ sidebarCollapsed ? '展开组织机构目录' : '收起组织机构目录' }}
          </NTooltip>

          <button
            type="button"
            aria-label="打开组织机构目录"
            class="rbac-focus-ring rbac-tool-btn rbac-mobile-only"
            @click="mobileSidebarVisible = true"
          >
            <icon-carbon-side-panel-open class="text-14px" />
            <span>机构</span>
          </button>

          <div role="group" aria-label="按账号状态筛选" class="rbac-segmented">
            <button
              v-for="opt in statusSegmentOptions"
              :key="String(opt.value)"
              type="button"
              :aria-pressed="searchParams.status === opt.value"
              class="rbac-focus-ring rbac-seg-btn"
              :class="{ 'is-selected': searchParams.status === opt.value }"
              @click="handleSelectStatus(opt.value)"
            >
              <span v-if="opt.tone === 'ok'" class="h-6px w-6px shrink-0 rd-full bg-[var(--rbac-ok-bar)]" />
              <span v-else-if="opt.tone === 'muted'" class="h-6px w-6px shrink-0 rd-full bg-[var(--rbac-muted-bar)]" />
              <span>{{ opt.label }}</span>
            </button>
          </div>
        </div>

        <!-- Center：Spotlight 风格搜索 + 多维筛选 Popover -->
        <div class="flex flex-1 flex-wrap items-center justify-start gap-8px xl:justify-center">
          <NInput
            ref="searchInputRef"
            v-model:value="searchParams.nickName"
            size="small"
            placeholder="搜索干警姓名或昵称…"
            clearable
            aria-label="搜索干警姓名或昵称"
            class="rbac-search-input max-w-280px min-w-180px flex-1"
            @update:value="handleKeywordInput"
            @keyup.enter="getDataByPage()"
          >
            <template #prefix>
              <icon-carbon-search class="text-14px text-[var(--rbac-ink-tertiary)]" />
            </template>
            <template v-if="!searchParams.nickName" #suffix>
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
                aria-label="按安全许可、警种与警号筛选"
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

            <div class="rbac-theme-scope w-304px flex flex-col gap-12px" :class="{ 'is-dark': themeStore.darkMode }">
              <div>
                <div class="mb-6px flex items-center justify-between">
                  <span class="text-12px text-[var(--rbac-ink-secondary)] font-600">数据安全许可级别</span>
                  <button
                    v-if="searchParams.clearanceLevel"
                    type="button"
                    class="cursor-pointer border-0 bg-transparent p-0 text-12px text-[var(--rbac-accent)] hover:underline"
                    @click="
                      searchParams.clearanceLevel = null;
                      getDataByPage();
                    "
                  >
                    清除
                  </button>
                </div>
                <div class="flex flex-wrap gap-6px">
                  <button
                    v-for="opt in CLEARANCE_LEVEL_OPTIONS"
                    :key="opt.value"
                    type="button"
                    class="rbac-focus-ring rbac-facet-chip"
                    :class="{ 'is-active': searchParams.clearanceLevel === opt.value }"
                    @click="toggleClearanceFilter(opt.value)"
                  >
                    {{ CLEARANCE_LEVEL_META[opt.value]?.shortLabel || opt.value }}
                  </button>
                </div>
              </div>

              <div>
                <div class="mb-6px text-12px text-[var(--rbac-ink-secondary)] font-600">所属警种</div>
                <DictSelect
                  v-model:value="searchParams.policeCategory"
                  size="small"
                  dict-code="gov_catalog_police_biz"
                  placeholder="全部警种"
                  clearable
                  @update:value="getDataByPage()"
                />
              </div>

              <div class="grid grid-cols-2 gap-8px">
                <div>
                  <div class="mb-6px text-12px text-[var(--rbac-ink-secondary)] font-600">登录账号</div>
                  <NInput
                    v-model:value="searchParams.userName"
                    size="small"
                    clearable
                    placeholder="输入登录账号"
                    @update:value="handleKeywordInput"
                    @keyup.enter="getDataByPage()"
                  />
                </div>
                <div>
                  <div class="mb-6px text-12px text-[var(--rbac-ink-secondary)] font-600">警号</div>
                  <NInput
                    v-model:value="searchParams.policeNo"
                    size="small"
                    clearable
                    placeholder="输入警号"
                    @update:value="handleKeywordInput"
                    @keyup.enter="getDataByPage()"
                  />
                </div>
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
                aria-label="刷新用户列表"
                :disabled="loading"
                class="rbac-focus-ring rbac-tool-btn is-icon"
                @click="getData()"
              >
                <icon-carbon-renew class="text-14px" :class="{ 'animate-spin': loading }" />
              </button>
            </template>
            刷新用户列表
          </NTooltip>

          <button
            v-if="hasAuth('system:user:import')"
            type="button"
            class="rbac-focus-ring rbac-tool-btn"
            @click="handleImport"
          >
            <icon-carbon-upload class="text-13.5px" />
            <span>{{ $t('common.import') }}</span>
          </button>

          <button
            v-if="hasAuth('system:user:export')"
            type="button"
            class="rbac-focus-ring rbac-tool-btn"
            @click="handleExport"
          >
            <icon-carbon-download class="text-13.5px" />
            <span>{{ $t('common.export') }}</span>
          </button>

          <button
            v-if="hasAuth('system:user:add')"
            type="button"
            class="rbac-focus-ring rbac-primary-btn"
            @click="handleAdd"
          >
            <icon-carbon-add class="text-15px" />
            <span>新增用户</span>
          </button>
        </div>
      </header>

      <!-- 2. 按需活跃筛选芯片条（默认零占位） -->
      <div v-if="hasActiveFilterStrip" class="rbac-filter-strip">
        <span class="text-[var(--rbac-ink-tertiary)]">已筛选：</span>

        <span v-if="selectedDeptLabel" class="rbac-filter-chip">
          <span>机构：{{ selectedDeptLabel }}</span>
          <button
            type="button"
            aria-label="清除机构筛选"
            class="rbac-focus-ring inline-flex h-16px w-16px cursor-pointer items-center justify-center rd-full border-0 bg-transparent p-0 text-[var(--rbac-ink-tertiary)] hover:text-[var(--rbac-ink-primary)]"
            @click="clearDeptSelection"
          >
            <icon-carbon-close class="text-11px" />
          </button>
        </span>

        <span v-if="selectedClearanceLabel" class="rbac-filter-chip">
          <span>安全许可：{{ selectedClearanceLabel }}</span>
          <button
            type="button"
            aria-label="清除安全许可筛选"
            class="rbac-focus-ring inline-flex h-16px w-16px cursor-pointer items-center justify-center rd-full border-0 bg-transparent p-0 text-[var(--rbac-ink-tertiary)] hover:text-[var(--rbac-ink-primary)]"
            @click="
              searchParams.clearanceLevel = null;
              getDataByPage();
            "
          >
            <icon-carbon-close class="text-11px" />
          </button>
        </span>

        <span v-if="selectedPoliceBizLabel" class="rbac-filter-chip">
          <span>警种：{{ selectedPoliceBizLabel }}</span>
          <button
            type="button"
            aria-label="清除警种筛选"
            class="rbac-focus-ring inline-flex h-16px w-16px cursor-pointer items-center justify-center rd-full border-0 bg-transparent p-0 text-[var(--rbac-ink-tertiary)] hover:text-[var(--rbac-ink-primary)]"
            @click="
              searchParams.policeCategory = null;
              getDataByPage();
            "
          >
            <icon-carbon-close class="text-11px" />
          </button>
        </span>

        <span v-if="searchParams.userName?.trim()" class="rbac-filter-chip">
          <span>账号：{{ searchParams.userName }}</span>
          <button
            type="button"
            aria-label="清除登录账号筛选"
            class="rbac-focus-ring inline-flex h-16px w-16px cursor-pointer items-center justify-center rd-full border-0 bg-transparent p-0 text-[var(--rbac-ink-tertiary)] hover:text-[var(--rbac-ink-primary)]"
            @click="
              searchParams.userName = null;
              getDataByPage();
            "
          >
            <icon-carbon-close class="text-11px" />
          </button>
        </span>

        <span v-if="searchParams.policeNo?.trim()" class="rbac-filter-chip">
          <span>警号：{{ searchParams.policeNo }}</span>
          <button
            type="button"
            aria-label="清除警号筛选"
            class="rbac-focus-ring inline-flex h-16px w-16px cursor-pointer items-center justify-center rd-full border-0 bg-transparent p-0 text-[var(--rbac-ink-tertiary)] hover:text-[var(--rbac-ink-primary)]"
            @click="
              searchParams.policeNo = null;
              getDataByPage();
            "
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

      <!-- 3. 按需批量操作浮条（仅勾选时出现，取代常驻空选蓝条） -->
      <div v-if="checkedRowKeys.length > 0" class="rbac-batch-strip">
        <span class="font-600 tabular-nums">已勾选 {{ checkedRowKeys.length }} 名用户</span>
        <div class="flex items-center gap-8px">
          <NPopconfirm v-if="hasAuth('system:user:remove')" @positive-click="handleBatchDelete">
            <template #trigger>
              <NButton size="tiny" type="error" secondary>批量删除</NButton>
            </template>
            确认删除已勾选的 {{ checkedRowKeys.length }} 名用户？此操作不可撤销。
          </NPopconfirm>
          <NButton size="tiny" quaternary @click="checkedRowKeys = []">取消选择</NButton>
        </div>
      </div>

      <!-- 4. 无缝发丝线双栏主体：左侧可折叠组织机构 + 右侧全宽台账 -->
      <div class="min-h-0 flex flex-1 overflow-hidden">
        <!-- 左侧可折叠机构目录（桌面端） -->
        <aside v-show="!sidebarCollapsed" class="rbac-split-aside hidden lg:flex">
          <div class="rbac-aside-head">
            <span class="text-12.5px text-[var(--rbac-ink-primary)] font-600">组织机构</span>
            <div class="flex items-center gap-4px">
              <button
                v-if="searchParams.deptId"
                type="button"
                class="rbac-focus-ring cursor-pointer border-0 bg-transparent px-4px text-11.5px text-[var(--rbac-accent)] font-500 hover:underline"
                @click="clearDeptSelection"
              >
                全部
              </button>
              <NTooltip trigger="hover">
                <template #trigger>
                  <button
                    type="button"
                    aria-label="刷新组织机构树"
                    class="rbac-focus-ring inline-flex h-24px w-24px cursor-pointer items-center justify-center rd-6px border-0 bg-transparent text-[var(--rbac-ink-tertiary)] hover:bg-[var(--rbac-surface-hover)] hover:text-[var(--rbac-ink-primary)]"
                    @click="handleResetTreeData"
                  >
                    <icon-carbon-renew class="text-13px" :class="{ 'animate-spin': treeLoading }" />
                  </button>
                </template>
                刷新组织机构树
              </NTooltip>
            </div>
          </div>

          <div class="px-10px pt-10px">
            <NInput
              v-model:value="deptPattern"
              size="small"
              clearable
              placeholder="筛选机构名称…"
              class="rbac-search-input"
            >
              <template #prefix>
                <icon-carbon-search class="text-13px text-[var(--rbac-ink-tertiary)]" />
              </template>
            </NInput>
          </div>

          <NSpin :show="treeLoading" class="min-h-0 flex-1 overflow-hidden" content-class="h-full overflow-hidden">
            <NScrollbar class="h-full" content-class="px-8px py-8px">
              <NTree
                v-model:expanded-keys="expandedKeys"
                v-model:selected-keys="selectedKeys"
                block-node
                :data="deptData as []"
                :show-irrelevant-nodes="false"
                :pattern="deptPattern"
                key-field="id"
                label-field="label"
                :selectable="selectable"
                class="rbac-dept-tree"
                @update:selected-keys="handleClickTree"
              >
                <template #empty>
                  <NEmpty :description="$t('page.system.dept.empty')" class="py-24px" />
                </template>
              </NTree>
            </NScrollbar>
          </NSpin>
        </aside>

        <!-- 右侧台账主画布 -->
        <main class="min-h-0 min-w-0 flex flex-1 flex-col overflow-hidden bg-[var(--rbac-surface)]">
          <div
            v-if="!loading && data.length === 0"
            class="flex flex-1 flex-col items-center justify-center gap-10px px-20px py-40px text-center"
          >
            <div
              class="h-44px w-44px flex items-center justify-center rd-12px border border-[var(--rbac-border)] bg-[var(--rbac-surface-subtle)] text-[var(--rbac-ink-tertiary)]"
            >
              <icon-carbon-user-multiple class="text-22px" />
            </div>
            <div class="text-14px text-[var(--rbac-ink-primary)] font-600">
              {{ hasAnyFilter ? '当前筛选条件下暂无匹配用户' : '暂无用户记录' }}
            </div>
            <div class="max-w-360px text-12.5px text-[var(--rbac-ink-tertiary)] leading-relaxed">
              {{
                hasAnyFilter
                  ? '可尝试放宽搜索关键词、切换所属机构或清除筛选条件。'
                  : '点击右上角「新增用户」，分配岗位角色与数据安全许可级别。'
              }}
            </div>
            <div class="mt-4px flex items-center gap-8px">
              <NButton v-if="hasAnyFilter" size="small" secondary @click="handleResetAll">重置筛选</NButton>
              <NButton v-if="hasAuth('system:user:add')" size="small" type="primary" @click="handleAdd">
                新增用户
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
              :row-key="row => row.userId"
              class="rbac-data-table h-full"
            />
          </div>

          <!-- 吸底标准分页栏 -->
          <div class="rbac-footer-bar">
            <span class="text-12px text-[var(--rbac-ink-tertiary)] tabular-nums">
              共 {{ (pagination.itemCount ?? 0).toLocaleString('zh-CN') }} 名用户
            </span>
            <NPagination
              size="small"
              :page="pagination.page"
              :page-size="pagination.pageSize"
              :item-count="pagination.itemCount"
              show-size-picker
              :page-sizes="[10, 15, 20, 30, 50]"
              @update:page="pagination.onUpdatePage"
              @update:page-size="pagination.onUpdatePageSize"
            />
          </div>
        </main>
      </div>
    </section>

    <!-- 窄屏组织机构抽屉 -->
    <NDrawer v-model:show="mobileSidebarVisible" placement="left" :width="276">
      <NDrawerContent title="组织机构" closable body-content-style="padding: 12px">
        <div class="flex flex-col gap-10px">
          <NInput v-model:value="deptPattern" size="small" clearable placeholder="筛选机构名称…" />
          <NSpin :show="treeLoading">
            <NTree
              v-model:expanded-keys="expandedKeys"
              v-model:selected-keys="selectedKeys"
              block-node
              :data="deptData as []"
              :show-irrelevant-nodes="false"
              :pattern="deptPattern"
              key-field="id"
              label-field="label"
              :selectable="selectable"
              @update:selected-keys="handleClickTree"
            />
          </NSpin>
        </div>
      </NDrawerContent>
    </NDrawer>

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
  </div>
</template>

<style scoped>
.rbac-dept-tree :deep(.n-tree-node) {
  min-height: 30px;
  border-radius: 6px;
}

.rbac-dept-tree :deep(.n-tree-node-content) {
  font-size: 12.5px;
}
</style>
