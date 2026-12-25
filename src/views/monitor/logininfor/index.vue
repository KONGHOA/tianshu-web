<script setup lang="tsx">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';
import { NButton, NDatePicker, NDropdown, NPopconfirm, NPopover } from 'naive-ui';
import type { DropdownOption, InputInst } from 'naive-ui';
import {
  fetchBatchDeleteLoginInfor,
  fetchCleanLoginInfor,
  fetchGetLoginInforList,
  fetchUnlockLoginInfor
} from '@/service/api/monitor/login-infor';
import { useAppStore } from '@/store/modules/app';
import { useThemeStore } from '@/store/modules/theme';
import { useAuth } from '@/hooks/business/auth';
import { useDownload } from '@/hooks/business/download';
import { defaultTransform, useNaivePaginatedTable, useTableOperate } from '@/hooks/common/table';
import { useDict } from '@/hooks/business/dict';
import { getBrowserIcon, getOsIcon } from '@/utils/icon-tag-format';
import DictTag from '@/components/custom/dict-tag.vue';
import SvgIcon from '@/components/custom/svg-icon.vue';
import WorkspaceShell from '@/components/custom/workspace-shell.vue';
import { $t } from '@/locales';
import ButtonIcon from '@/components/custom/button-icon.vue';
import LoginInforViewDrawer from './modules/login-infor-view-drawer.vue';

defineOptions({
  name: 'LoginInforList'
});

const appStore = useAppStore();
const themeStore = useThemeStore();
const { download } = useDownload();
const { hasAuth } = useAuth();

useDict('sys_common_status');
useDict('sys_device_type');

const filterPopoverVisible = ref(false);
const searchInputRef = ref<InputInst | null>(null);
const dateRangeLoginTime = ref<[string, string] | null>(null);
let searchTimer: number | null = null;

const searchParams = ref<Api.Monitor.LoginInforSearchParams>({
  pageNum: 1,
  pageSize: 10,
  userName: null,
  ipaddr: null,
  status: null,
  params: {}
});

const statusSegmentOptions: Array<{ label: string; value: '0' | '1' | null; tone: string }> = [
  { label: '全部', value: null, tone: 'all' },
  { label: '登录成功', value: '0', tone: 'ok' },
  { label: '登录失败', value: '1', tone: 'err' }
];

const overflowActionOptions = computed<DropdownOption[]>(() => {
  if (!hasAuth('monitor:logininfor:remove')) return [];
  const dangerColor = themeStore.darkMode ? '#ff7b72' : '#cb2634';
  return [
    {
      label: '清空全部登录日志…',
      key: 'clean',
      icon: () => <SvgIcon icon="carbon:trash-can" class="text-15px" style={{ color: dangerColor }} />,
      props: { style: { color: dangerColor } }
    }
  ];
});

const { columns, data, getData, getDataByPage, loading, pagination, scrollX } = useNaivePaginatedTable({
  api: () => fetchGetLoginInforList(searchParams.value),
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
      title: '用户账号',
      align: 'left',
      minWidth: 120,
      render: row => <span class="ts-label-primary font-500 font-mono">{row.userName}</span>
    },
    {
      key: 'deviceType',
      title: '设备类型',
      align: 'center',
      width: 104,
      render: row => <DictTag size="small" value={row.deviceType} dict-code="sys_device_type" />
    },
    {
      key: 'ipaddr',
      title: '登录 IP 地址',
      align: 'center',
      width: 132,
      render: row => <span class="ts-label-secondary font-mono text-12px tabular-nums">{row.ipaddr || '-'}</span>
    },
    {
      key: 'loginLocation',
      title: '登录地点',
      align: 'left',
      minWidth: 120,
      ellipsis: { tooltip: true },
      render: row => <span class="ts-label-secondary text-12px">{row.loginLocation || '-'}</span>
    },
    {
      key: 'browser',
      title: '浏览器',
      align: 'center',
      minWidth: 120,
      render: row => (
        <div class="flex items-center justify-center gap-6px text-12px">
          <SvgIcon icon={getBrowserIcon(row.browser)} class="text-14px" />
          <span class="ts-label-secondary">{row.browser}</span>
        </div>
      )
    },
    {
      key: 'os',
      title: '操作系统',
      align: 'center',
      ellipsis: { tooltip: true },
      minWidth: 120,
      render: row => {
        const osName = row.os?.split(' or ')[0] ?? '';
        return (
          <div class="flex items-center justify-center gap-6px text-12px">
            <SvgIcon icon={getOsIcon(osName)} class="text-14px" />
            <span class="ts-label-secondary">{osName}</span>
          </div>
        );
      }
    },
    {
      key: 'status',
      title: '登录状态',
      align: 'center',
      width: 96,
      render: row => <DictTag size="small" value={row.status} dict-code="sys_common_status" />
    },
    {
      key: 'loginTime',
      title: '访问时间',
      align: 'center',
      width: 164,
      render: row => <span class="ts-label-secondary text-12px tabular-nums">{row.loginTime}</span>
    },
    {
      key: 'operate',
      title: $t('common.operate'),
      align: 'center',
      width: 96,
      fixed: 'right',
      render: row => (
        <div class="flex-center gap-4px">
          <ButtonIcon
            class="hig-action-btn is-primary"
            icon="carbon:view"
            tooltipContent="查看登录详情"
            onClick={() => view(row.infoId!)}
          />
          {hasAuth('monitor:logininfor:unlock') && (
            <ButtonIcon
              class="hig-action-btn is-primary"
              icon="carbon:unlocked"
              tooltipContent="解锁账号"
              popconfirmContent={`确认解锁用户「${row.userName}」的登录锁定状态？`}
              onPositiveClick={() => handleUnlockLoginInfor(row.userName!)}
            />
          )}
        </div>
      )
    }
  ]
});

const { drawerVisible, editingData, handleEdit, checkedRowKeys, onBatchDeleted } = useTableOperate(
  data,
  'infoId',
  getData
);

const activePopoverFilterCount = computed(() => {
  let count = 0;
  if (searchParams.value.ipaddr?.trim()) count += 1;
  if (dateRangeLoginTime.value?.length === 2) count += 1;
  return count;
});

const hasAnyFilter = computed(
  () =>
    activePopoverFilterCount.value > 0 ||
    Boolean(searchParams.value.userName?.trim()) ||
    Boolean(searchParams.value.status)
);

function handleSelectStatus(status: '0' | '1' | null) {
  if (searchParams.value.status === status) return;
  searchParams.value.status = status;
  checkedRowKeys.value = [];
  getDataByPage();
}

function onDateRangeLoginTimeUpdate(value: [string, string] | null) {
  dateRangeLoginTime.value = value;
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
  searchParams.value.ipaddr = null;
  dateRangeLoginTime.value = null;
  searchParams.value.params = {};
  getDataByPage();
}

function handleResetAll() {
  if (searchTimer !== null) {
    window.clearTimeout(searchTimer);
    searchTimer = null;
  }
  searchParams.value.userName = null;
  searchParams.value.status = null;
  clearPopoverFilters();
}

async function handleBatchDelete() {
  const { error } = await fetchBatchDeleteLoginInfor(checkedRowKeys.value);
  if (error) return;
  onBatchDeleted();
}

function view(infoId: CommonType.IdType) {
  handleEdit(infoId);
}

async function handleExport() {
  download('/monitor/logininfor/export', searchParams.value, `登录日志记录_${new Date().getTime()}.xlsx`);
}

function handleOverflowSelect(key: string | number) {
  if (key === 'clean') {
    handleCleanLoginInfor();
  }
}

function handleCleanLoginInfor() {
  window.$dialog?.error({
    title: '高危审计操作确认',
    content: '确认清空全部登录审计日志？该操作不可撤销，请确保已完成合规归档导出。',
    positiveText: '确认清空',
    negativeText: '取消',
    onPositiveClick: async () => {
      const { error } = await fetchCleanLoginInfor();
      if (error) return;
      window.$message?.success('已清空登录日志');
      await getData();
    }
  });
}

async function handleUnlockLoginInfor(username: string) {
  const { error } = await fetchUnlockLoginInfor(username);
  if (error) return;
  window.$message?.success('解锁成功');
  await getDataByPage();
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
  <WorkspaceShell>
    <template #leading>
      <div role="group" aria-label="按登录状态筛选" class="rbac-segmented">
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
          <span v-else-if="opt.tone === 'err'" class="h-6px w-6px shrink-0 rd-full bg-[var(--rbac-err)]" />
          <span>{{ opt.label }}</span>
        </button>
      </div>
    </template>

    <template #search>
      <NInput
        ref="searchInputRef"
        v-model:value="searchParams.userName"
        size="small"
        clearable
        placeholder="搜索用户账号…"
        aria-label="搜索用户账号"
        class="rbac-search-input max-w-260px min-w-170px flex-1"
        @update:value="handleKeywordInput"
        @keyup.enter="getDataByPage()"
      >
        <template #prefix>
          <icon-carbon-search class="text-14px text-[var(--rbac-ink-tertiary)]" />
        </template>
        <template v-if="!searchParams.userName" #suffix>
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
            aria-label="按 IP 地址与登录时间筛选"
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
            <div class="mb-6px text-12px text-[var(--rbac-ink-secondary)] font-600">登录 IP 地址</div>
            <NInput
              v-model:value="searchParams.ipaddr"
              size="small"
              clearable
              placeholder="输入登录 IP 地址"
              @update:value="handleKeywordInput"
              @keyup.enter="getDataByPage()"
            />
          </div>
          <div>
            <div class="mb-6px text-12px text-[var(--rbac-ink-secondary)] font-600">登录时间范围</div>
            <NDatePicker
              v-model:formatted-value="dateRangeLoginTime"
              size="small"
              type="datetimerange"
              value-format="yyyy-MM-dd HH:mm:ss"
              clearable
              :default-time="['00:00:00', '23:59:59']"
              class="w-full"
              @update:formatted-value="onDateRangeLoginTimeUpdate"
            />
          </div>
          <div v-if="activePopoverFilterCount > 0" class="flex justify-end border-t border-[var(--rbac-border)] pt-8px">
            <NButton size="tiny" quaternary @click="clearPopoverFilters">重置筛选条件</NButton>
          </div>
        </div>
      </NPopover>
    </template>

    <template #actions>
      <NTooltip trigger="hover">
        <template #trigger>
          <button
            type="button"
            aria-label="刷新登录日志"
            :disabled="loading"
            class="rbac-focus-ring rbac-tool-btn is-icon"
            @click="getData()"
          >
            <icon-carbon-renew class="text-14px" :class="{ 'animate-spin': loading }" />
          </button>
        </template>
        刷新登录日志
      </NTooltip>

      <button
        v-if="hasAuth('monitor:logininfor:export')"
        type="button"
        class="rbac-focus-ring rbac-tool-btn"
        @click="handleExport"
      >
        <icon-carbon-download class="text-13.5px" />
        <span>导出日志</span>
      </button>

      <NDropdown
        v-if="overflowActionOptions.length > 0"
        trigger="click"
        placement="bottom-end"
        :options="overflowActionOptions"
        @select="handleOverflowSelect"
      >
        <button type="button" aria-label="更多登录日志操作" class="rbac-focus-ring rbac-tool-btn is-icon">
          <icon-carbon-overflow-menu-horizontal class="text-15px" />
        </button>
      </NDropdown>
    </template>

    <template #filters>
      <div v-if="activePopoverFilterCount > 0" class="rbac-filter-strip">
        <span class="text-[var(--rbac-ink-tertiary)]">已筛选：</span>

        <span v-if="searchParams.ipaddr?.trim()" class="rbac-filter-chip">
          <span>IP：{{ searchParams.ipaddr }}</span>
          <button
            type="button"
            aria-label="清除 IP 筛选"
            class="rbac-focus-ring inline-flex h-16px w-16px cursor-pointer items-center justify-center rd-full border-0 bg-transparent p-0 text-[var(--rbac-ink-tertiary)] hover:text-[var(--rbac-ink-primary)]"
            @click="
              searchParams.ipaddr = null;
              getDataByPage();
            "
          >
            <icon-carbon-close class="text-11px" />
          </button>
        </span>

        <span v-if="dateRangeLoginTime?.length === 2" class="rbac-filter-chip">
          <span>时间：{{ dateRangeLoginTime[0].slice(0, 10) }} ~ {{ dateRangeLoginTime[1].slice(0, 10) }}</span>
          <button
            type="button"
            aria-label="清除时间筛选"
            class="rbac-focus-ring inline-flex h-16px w-16px cursor-pointer items-center justify-center rd-full border-0 bg-transparent p-0 text-[var(--rbac-ink-tertiary)] hover:text-[var(--rbac-ink-primary)]"
            @click="onDateRangeLoginTimeUpdate(null)"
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
    </template>

    <template #batch>
      <div v-if="checkedRowKeys.length > 0" class="rbac-batch-strip">
        <span class="font-600 tabular-nums">已勾选 {{ checkedRowKeys.length }} 条登录日志</span>
        <div class="flex items-center gap-8px">
          <NPopconfirm v-if="hasAuth('monitor:logininfor:remove')" @positive-click="handleBatchDelete">
            <template #trigger>
              <NButton size="tiny" type="error" secondary>批量删除</NButton>
            </template>
            确认删除已勾选的 {{ checkedRowKeys.length }} 条登录日志？
          </NPopconfirm>
          <NButton size="tiny" quaternary @click="checkedRowKeys = []">取消选择</NButton>
        </div>
      </div>
    </template>

    <div
      v-if="!loading && data.length === 0"
      class="flex flex-1 flex-col items-center justify-center gap-10px px-20px py-40px text-center"
    >
      <div
        class="h-44px w-44px flex items-center justify-center rd-12px border border-[var(--rbac-border)] bg-[var(--rbac-surface-subtle)] text-[var(--rbac-ink-tertiary)]"
      >
        <icon-carbon-events class="text-22px" />
      </div>
      <div class="text-14px text-[var(--rbac-ink-primary)] font-600">
        {{ hasAnyFilter ? '当前筛选条件下暂无登录日志' : '暂无登录日志记录' }}
      </div>
      <NButton v-if="hasAnyFilter" size="small" secondary @click="handleResetAll">重置筛选</NButton>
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
        :row-key="row => row.infoId"
        class="rbac-data-table h-full"
      />
    </div>

    <template #footer>
      <span class="text-12px text-[var(--rbac-ink-tertiary)] tabular-nums">
        共 {{ (pagination.itemCount ?? 0).toLocaleString('zh-CN') }} 条登录记录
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
    </template>

    <template #modals>
      <LoginInforViewDrawer v-model:visible="drawerVisible" :row-data="editingData" />
    </template>
  </WorkspaceShell>
</template>

<style scoped></style>
