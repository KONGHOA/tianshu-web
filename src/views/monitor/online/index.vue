<script setup lang="tsx">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';
import type { InputInst } from 'naive-ui';
import { NButton } from 'naive-ui';
import dayjs from 'dayjs';
import { fetchForceLogout, fetchGetOnlineUserList } from '@/service/api/monitor/online';
import { useAppStore } from '@/store/modules/app';
import { useAuth } from '@/hooks/business/auth';
import { defaultTransform, useNaivePaginatedTable } from '@/hooks/common/table';
import { useDict } from '@/hooks/business/dict';
import { getBrowserIcon, getOsIcon } from '@/utils/icon-tag-format';
import ButtonIcon from '@/components/custom/button-icon.vue';
import DictTag from '@/components/custom/dict-tag.vue';
import SvgIcon from '@/components/custom/svg-icon.vue';
import WorkspaceShell from '@/components/custom/workspace-shell.vue';
import { $t } from '@/locales';

defineOptions({
  name: 'OnlineList'
});

const appStore = useAppStore();
const { hasAuth } = useAuth();
const searchInputRef = ref<InputInst | null>(null);
let searchTimer: number | null = null;

useDict('sys_common_status');
useDict('sys_device_type');

const searchParams = ref<Api.Monitor.OnlineUserSearchParams>({
  userName: null,
  ipaddr: null,
  params: {}
});

const { columns, data, getData, loading, scrollX } = useNaivePaginatedTable({
  api: () => fetchGetOnlineUserList(searchParams.value),
  transform: response => defaultTransform(response),
  columns: () => [
    {
      key: 'userName',
      title: '用户账号',
      align: 'left',
      minWidth: 130,
      render: row => <span class="ts-label-primary font-500 font-mono">{row.userName}</span>
    },
    {
      key: 'deviceType',
      title: '设备类型',
      align: 'center',
      width: 108,
      render: row => <DictTag size="small" value={row.deviceType} dict-code="sys_device_type" />
    },
    {
      key: 'ipaddr',
      title: '登录 IP 地址',
      align: 'center',
      width: 136,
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
      key: 'loginTime',
      title: '登录时间',
      align: 'center',
      width: 164,
      render: row => (
        <span class="ts-label-secondary text-12px tabular-nums">
          {dayjs(row.loginTime).format('YYYY-MM-DD HH:mm:ss')}
        </span>
      )
    },
    {
      key: 'operate',
      title: $t('common.operate'),
      align: 'center',
      width: 84,
      fixed: 'right',
      render: row =>
        hasAuth('monitor:online:forceLogout') ? (
          <div class="flex-center">
            <ButtonIcon
              class="hig-action-btn is-danger"
              icon="carbon:logout"
              tooltipContent="强制下线"
              popconfirmContent={`确认强制下线账号「${row.userName}」的当前会话？`}
              onPositiveClick={() => handleForceLogout(row.tokenId)}
            />
          </div>
        ) : null
    }
  ]
});

const hasAnyFilter = computed(() => Boolean(searchParams.value.userName?.trim()) || Boolean(searchParams.value.ipaddr?.trim()));

function handleKeywordInput() {
  if (searchTimer !== null) window.clearTimeout(searchTimer);
  searchTimer = window.setTimeout(() => {
    getData();
  }, 240);
}

function handleResetAll() {
  if (searchTimer !== null) {
    window.clearTimeout(searchTimer);
    searchTimer = null;
  }
  searchParams.value.userName = null;
  searchParams.value.ipaddr = null;
  getData();
}

async function handleForceLogout(tokenId: string) {
  const { error } = await fetchForceLogout(tokenId);
  if (error) return;
  window.$message?.success('已强制下线该会话');
  getData();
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
      <div
        class="inline-flex h-30px items-center gap-6px rd-8px border border-[var(--rbac-border)] bg-[var(--rbac-surface-subtle)] px-10px text-12.5px"
      >
        <span class="h-6px w-6px shrink-0 rd-full bg-[var(--rbac-ok-bar)]" />
        <span class="text-[var(--rbac-ink-secondary)] font-500">当前在线</span>
        <span class="text-[var(--rbac-ink-primary)] font-600 font-mono tabular-nums">{{ data.length }}</span>
      </div>
    </template>

    <template #search>
      <NInput
        ref="searchInputRef"
        v-model:value="searchParams.userName"
        size="small"
        clearable
        placeholder="搜索在线用户账号…"
        aria-label="搜索在线用户账号"
        class="rbac-search-input max-w-240px min-w-160px flex-1"
        @update:value="handleKeywordInput"
        @keyup.enter="getData()"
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

      <div class="w-170px">
        <NInput
          v-model:value="searchParams.ipaddr"
          size="small"
          clearable
          placeholder="筛选登录 IP…"
          aria-label="筛选登录 IP"
          class="rbac-search-input"
          @update:value="handleKeywordInput"
          @keyup.enter="getData()"
        />
      </div>
    </template>

    <template #actions>
      <button v-if="hasAnyFilter" type="button" class="rbac-focus-ring rbac-tool-btn" @click="handleResetAll">
        <icon-carbon-reset class="text-13.5px" />
        <span>重置</span>
      </button>

      <NTooltip trigger="hover">
        <template #trigger>
          <button
            type="button"
            aria-label="刷新在线用户列表"
            :disabled="loading"
            class="rbac-focus-ring rbac-tool-btn is-icon"
            @click="getData()"
          >
            <icon-carbon-renew class="text-14px" :class="{ 'animate-spin': loading }" />
          </button>
        </template>
        刷新在线用户列表
      </NTooltip>
    </template>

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
        {{ hasAnyFilter ? '当前筛选条件下暂无在线会话' : '暂无在线会话' }}
      </div>
      <NButton v-if="hasAnyFilter" size="small" secondary @click="handleResetAll">重置筛选</NButton>
    </div>

    <div v-else class="rbac-table-box min-h-0 min-w-0 flex flex-1 flex-col overflow-hidden">
      <NDataTable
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
        :row-key="row => row.tokenId"
        class="rbac-data-table h-full"
      />
    </div>

    <template #footer>
      <span class="text-12px text-[var(--rbac-ink-tertiary)] tabular-nums">
        共 {{ data.length.toLocaleString('zh-CN') }} 个活跃在线会话
      </span>
    </template>
  </WorkspaceShell>
</template>

<style scoped></style>
