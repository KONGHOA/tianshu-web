<script setup lang="tsx">
import { computed, ref } from 'vue';
import type { DataTableColumns, TreeInst, TreeOption } from 'naive-ui';
import { NPopconfirm, NTag } from 'naive-ui';
import { useBoolean, useLoading } from '@sa/hooks';
import { menuIsFrameRecord, menuTypeRecord } from '@/constants/business';
import { fetchDeleteMenu, fetchGetMenuList } from '@/service/api/system';
import { useAppStore } from '@/store/modules/app';
import { useDict } from '@/hooks/business/dict';
import { useAuth } from '@/hooks/business/auth';
import { handleTree } from '@/utils/common';
import { hasOfflineIcon } from '@/plugins/iconify';
import { $t } from '@/locales';
import SvgIcon from '@/components/custom/svg-icon.vue';
import DictTag from '@/components/custom/dict-tag.vue';
import ButtonIcon from '@/components/custom/button-icon.vue';
import WorkspaceShell from '@/components/custom/workspace-shell.vue';
import MenuOperateDrawer from './modules/menu-operate-drawer.vue';
import MenuCascadeDeleteModal from './modules/menu-cascade-delete-modal.vue';

defineOptions({
  name: 'MenuList'
});

useDict('sys_show_hide');
useDict('sys_normal_disable');

const defaultIcon = import.meta.env.VITE_MENU_ICON;

const { hasAuth } = useAuth();
const appStore = useAppStore();
const shellRef = ref<InstanceType<typeof WorkspaceShell> | null>(null);
const editingData = ref<Api.System.Menu>();
const operateType = ref<NaiveUI.TableOperateType>('add');
const { loading, startLoading, endLoading } = useLoading();
const { bool: drawerVisible, setTrue: openDrawer } = useBoolean();
const { bool: cascadeDeleteVisible, setTrue: openCascadeDeleteDrawer } = useBoolean();
const { loading: btnLoading, startLoading: startBtnLoading, endLoading: endBtnLoading } = useLoading();

const name = ref<string>('');
const createType = ref<Api.System.MenuType>();
const createPid = ref<CommonType.IdType>(0);
const currentMenu = ref<Api.System.Menu>();
const treeData = ref<Api.System.Menu[]>([]);
const checkedKeys = ref<CommonType.IdType[]>([0]);
const expandedKeys = ref<CommonType.IdType[]>([0]);

const isCatalog = computed(() => currentMenu.value?.menuType === 'M');
const isMenu = computed(() => currentMenu.value?.menuType === 'C');
const isExternalType = computed(() => currentMenu.value?.isFrame === '0');
const isIframeType = computed(() => currentMenu.value?.isFrame === '2');

const menuTreeRef = ref<TreeInst>();
const btnData = ref<Api.System.MenuList>([]);

const getMenuTree = async () => {
  startLoading();
  const { data, error } = await fetchGetMenuList();
  if (!error) {
    const { tree } = handleTree(data, { idField: 'menuId', filterFn: item => item.menuType !== 'F' });
    treeData.value = [
      {
        menuId: 0,
        menuName: $t('page.system.menu.rootName'),
        icon: 'carbon:home',
        children: tree
      }
    ] as Api.System.Menu[];
  }
  endLoading();
};

getMenuTree();

async function handleSubmitted(menuType?: Api.System.MenuType) {
  if (menuType === 'F') {
    await getBtnMenuList();
    return;
  }
  await getMenuTree();
  if (operateType.value === 'edit') {
    currentMenu.value = menuTreeRef.value?.getCheckedData().options[0] as Api.System.Menu;
  }
}

function handleAddMenu(pid: CommonType.IdType) {
  createPid.value = pid;
  createType.value = pid === 0 ? 'M' : 'C';
  operateType.value = 'add';
  openDrawer();
}

function handleUpdateMenu() {
  operateType.value = 'edit';
  editingData.value = currentMenu.value;
  openDrawer();
}

async function handleDeleteMenu(id?: CommonType.IdType) {
  const { error } = await fetchDeleteMenu(id || checkedKeys.value[0]);
  if (error) return;
  window.$message?.success($t('common.deleteSuccess'));
  if (id) {
    getBtnMenuList();
    return;
  }
  expandedKeys.value = expandedKeys.value.filter(item => !checkedKeys.value.includes(item));
  currentMenu.value = undefined;
  checkedKeys.value = [];
  getMenuTree();
}

function getMenuLabel(option: TreeOption) {
  const raw = String(option.menuName);
  if (raw.startsWith('route.') || raw.startsWith('menu.')) {
    return $t(raw as App.I18n.I18nKey);
  }
  return raw;
}

function customFilterTree(pattern: string, node: TreeOption) {
  if (!pattern) return true;
  return getMenuLabel(node).toLowerCase().includes(pattern.toLowerCase());
}

function renderLabel({ option }: { option: TreeOption }) {
  const label = getMenuLabel(option);
  if (option.status === '1') {
    return (
      <div class="flex items-center gap-4px text-[var(--rbac-err)]">
        <span class="truncate">{label}</span>
        <SvgIcon icon="carbon:misuse-outline" class="shrink-0 text-13px" />
      </div>
    );
  }
  if (option.visible === '1') {
    return (
      <div class="flex items-center gap-4px text-[var(--rbac-ink-tertiary)]">
        <span class="truncate">{label}</span>
        <SvgIcon icon="carbon:view-off" class="shrink-0 text-13px" />
      </div>
    );
  }
  return <div class="truncate text-[var(--rbac-ink-primary)]">{label}</div>;
}

function renderPrefix({ option }: { option: TreeOption }) {
  const rawIcon = String(option.icon || '').trim();
  const renderLocalIcon = rawIcon.startsWith('local-icon-');
  // 历史 sys_menu 节点可能含无前缀旧图标名（如 guide / #），未命中离线图标包时回退默认菜单图标
  const resolvedIcon = rawIcon && rawIcon !== '#' && hasOfflineIcon(rawIcon) ? rawIcon : defaultIcon;
  const icon = renderLocalIcon ? undefined : resolvedIcon;
  const localIcon = renderLocalIcon ? rawIcon.replace('local-icon-', 'menu-') : undefined;
  return <SvgIcon icon={icon} localIcon={localIcon} class="text-14px text-[var(--rbac-ink-secondary)]" />;
}

function renderSuffix({ option }: { option: TreeOption }) {
  if (!['M'].includes(String(option.menuType)) || !hasAuth('system:menu:add')) {
    return null;
  }
  return (
    <ButtonIcon
      class="hig-action-btn is-primary !h-22px !w-22px"
      icon="carbon:add"
      tooltipContent={$t('page.system.menu.addChildMenu')}
      onClick={(event: Event) => {
        event.stopPropagation();
        handleAddMenu(option.menuId as CommonType.IdType);
      }}
    />
  );
}

function reset() {
  name.value = '';
  getMenuTree();
}

function handleClickTree(option: Array<TreeOption | null>) {
  checkedKeys.value = option?.map(item => item?.menuId as CommonType.IdType);
  const menu = option[0] as Api.System.Menu;
  if (!menu || menu.menuId === 0) {
    return;
  }
  currentMenu.value = menu;
  shellRef.value?.closeMobileSider();
  getBtnMenuList();
}

const tagMap: Record<'0' | '1' | '2', NaiveUI.ThemeColor> = {
  '0': 'success',
  '1': 'warning',
  '2': 'primary'
};

let controller = new AbortController();

async function getBtnMenuList() {
  if (!currentMenu.value?.menuId) return;
  controller.abort();
  controller = new AbortController();
  startBtnLoading();
  btnData.value = [];
  const { data, error } = await fetchGetMenuList(
    { parentId: currentMenu.value.menuId, menuType: 'F' },
    controller.signal
  );
  if (!error) {
    btnData.value = data || [];
  }
  endBtnLoading();
}

function addBtnMenu() {
  operateType.value = 'add';
  createType.value = 'F';
  createPid.value = currentMenu.value?.menuId || 0;
  openDrawer();
}

function handleDeleteBtnMenu(id: CommonType.IdType) {
  handleDeleteMenu(id);
}

function handleUpdateBtnMenu(row: Api.System.Menu) {
  operateType.value = 'edit';
  editingData.value = row;
  openDrawer();
}

const btnColumns: DataTableColumns<Api.System.Menu> = [
  {
    key: 'index',
    title: '#',
    width: 56,
    align: 'center',
    render: (_, index) => <span class="ts-label-tertiary tabular-nums text-12px">{index + 1}</span>
  },
  {
    title: $t('page.system.menu.menuName'),
    key: 'menuName',
    minWidth: 150,
    render: row => <span class="ts-label-primary font-500">{row.menuName}</span>
  },
  {
    title: $t('page.system.menu.perms'),
    key: 'perms',
    align: 'left',
    minWidth: 180,
    render: row => <span class="ts-label-secondary font-mono text-12px">{row.perms || '-'}</span>
  },
  {
    title: $t('page.system.menu.status'),
    key: 'status',
    width: 90,
    align: 'center',
    render(row) {
      return <DictTag size="small" value={row.status} dictCode="sys_normal_disable" />;
    }
  },
  {
    title: $t('page.system.menu.createTime'),
    key: 'createTime',
    align: 'center',
    width: 164,
    render: row => <span class="ts-label-secondary tabular-nums text-12px">{row.createTime}</span>
  },
  {
    title: $t('common.operate'),
    key: 'actions',
    width: 96,
    align: 'center',
    fixed: 'right',
    render(row) {
      return (
        <div class="flex-center gap-4px">
          {hasAuth('system:menu:edit') && (
            <ButtonIcon
              class="hig-action-btn is-primary"
              icon="carbon:edit"
              tooltipContent={$t('common.edit')}
              onClick={() => handleUpdateBtnMenu(row)}
            />
          )}
          {hasAuth('system:menu:remove') && (
            <ButtonIcon
              class="hig-action-btn is-danger"
              icon="carbon:trash-can"
              tooltipContent={$t('common.delete')}
              popconfirmContent={$t('common.confirmDelete')}
              onPositiveClick={() => handleDeleteBtnMenu(row.menuId!)}
            />
          )}
        </div>
      );
    }
  }
];

function renderMenuName(menuName: string) {
  return menuName?.startsWith('route.') || menuName?.startsWith('menu.') ? $t(menuName as App.I18n.I18nKey) : menuName;
}

const renderIframeQuery = (queryParam: string) => {
  try {
    return JSON.parse(queryParam || '{}')?.url;
  } catch {
    return queryParam;
  }
};
</script>

<template>
  <WorkspaceShell ref="shellRef" has-sider sider-title="菜单目录" :sider-width="268" mobile-sider-label="菜单">
    <template #leading>
      <div class="flex items-center gap-8px">
        <span class="text-14px text-[var(--rbac-ink-primary)] font-600">
          {{ currentMenu ? renderMenuName(currentMenu.menuName) : $t('page.system.menu.title') }}
        </span>
        <NTag v-if="currentMenu?.menuType" size="small" :bordered="false" type="primary">
          {{ menuTypeRecord[currentMenu.menuType] }}
        </NTag>
        <DictTag v-if="currentMenu?.status" size="small" :value="currentMenu.status" dict-code="sys_normal_disable" />
      </div>
    </template>

    <template #actions>
      <template v-if="currentMenu">
        <button
          v-if="isCatalog && hasAuth('system:menu:add')"
          type="button"
          class="rbac-focus-ring rbac-tool-btn"
          @click="handleAddMenu(currentMenu.menuId!)"
        >
          <icon-carbon-add class="text-14px" />
          <span>{{ $t('page.system.menu.addChildMenu') }}</span>
        </button>

        <button
          v-if="hasAuth('system:menu:edit')"
          type="button"
          class="rbac-focus-ring rbac-tool-btn"
          @click="handleUpdateMenu"
        >
          <icon-carbon-edit class="text-13.5px" />
          <span>{{ $t('common.edit') }}</span>
        </button>

        <NPopconfirm v-if="hasAuth('system:menu:remove')" @positive-click="() => handleDeleteMenu()">
          <template #trigger>
            <button
              type="button"
              :disabled="btnData.length > 0 || btnLoading"
              class="rbac-focus-ring rbac-tool-btn is-danger"
            >
              <icon-carbon-trash-can class="text-13.5px" />
              <span>{{ $t('common.delete') }}</span>
            </button>
          </template>
          {{ $t('common.confirmDelete') }}
        </NPopconfirm>
      </template>

      <NTooltip v-if="hasAuth('system:menu:remove')" trigger="hover">
        <template #trigger>
          <button
            type="button"
            aria-label="级联删除菜单"
            class="rbac-focus-ring rbac-tool-btn is-danger"
            @click="openCascadeDeleteDrawer"
          >
            <icon-carbon-trash-can class="text-13.5px" />
            <span>{{ $t('page.system.menu.cascadeDelete') }}</span>
          </button>
        </template>
        按树级联删除菜单及子节点
      </NTooltip>

      <button
        v-if="hasAuth('system:menu:add')"
        type="button"
        class="rbac-focus-ring rbac-primary-btn"
        @click="handleAddMenu(0)"
      >
        <icon-carbon-add class="text-15px" />
        <span>{{ $t('page.system.menu.addMenu') }}</span>
      </button>
    </template>

    <template #sider-extra>
      <NTooltip trigger="hover">
        <template #trigger>
          <button
            type="button"
            aria-label="刷新菜单树"
            class="rbac-focus-ring inline-flex h-24px w-24px cursor-pointer items-center justify-center rd-6px border-0 bg-transparent text-[var(--rbac-ink-tertiary)] hover:bg-[var(--rbac-surface-hover)] hover:text-[var(--rbac-ink-primary)]"
            @click="reset"
          >
            <icon-carbon-renew class="text-13px" :class="{ 'animate-spin': loading }" />
          </button>
        </template>
        {{ $t('common.refresh') }}
      </NTooltip>
    </template>

    <template #sider>
      <div class="px-10px pt-10px">
        <NInput v-model:value="name" size="small" clearable placeholder="筛选菜单名称…" class="rbac-search-input">
          <template #prefix>
            <icon-carbon-search class="text-13px text-[var(--rbac-ink-tertiary)]" />
          </template>
        </NInput>
      </div>

      <NSpin :show="loading" class="min-h-0 flex-1 overflow-hidden" content-class="h-full overflow-hidden">
        <NScrollbar class="h-full" content-class="px-8px py-8px">
          <NTree
            ref="menuTreeRef"
            v-model:checked-keys="checkedKeys"
            v-model:expanded-keys="expandedKeys"
            :cancelable="false"
            block-node
            :filter="customFilterTree"
            :data="treeData as []"
            :default-expanded-keys="[0]"
            :show-irrelevant-nodes="false"
            :pattern="name"
            class="rbac-tree-clean menu-tree"
            key-field="menuId"
            label-field="menuName"
            checkable
            :render-label="renderLabel"
            :render-prefix="renderPrefix"
            :render-suffix="renderSuffix"
            @update:selected-keys="(_: Array<string & number>, option: Array<TreeOption | null>) => handleClickTree(option)"
          >
            <template #empty>
              <NEmpty :description="$t('page.system.menu.emptyMenu')" class="py-24px" />
            </template>
          </NTree>
        </NScrollbar>
      </NSpin>
    </template>

    <!-- 右侧主从详情画布 -->
    <template v-if="currentMenu">
      <div class="shrink-0 border-b border-[var(--rbac-border)] bg-[var(--rbac-surface-subtle)] px-16px py-12px">
        <div class="mb-8px text-12px text-[var(--rbac-ink-tertiary)] font-600">
          {{ $t('page.system.menu.menuDetail') }}
        </div>
        <NDescriptions
          label-placement="left"
          size="small"
          bordered
          :column="appStore.isMobile ? 1 : 2"
          label-class="w-18% min-w-92px"
        >
          <NDescriptionsItem :label="$t('page.system.menu.menuName')">
            <span class="ts-label-primary font-500">{{ renderMenuName(currentMenu.menuName) }}</span>
          </NDescriptionsItem>
          <NDescriptionsItem :label="$t('page.system.menu.visible')">
            <DictTag size="small" :value="currentMenu.visible" dict-code="sys_show_hide" />
          </NDescriptionsItem>
          <NDescriptionsItem v-if="isMenu" :label="$t('page.system.menu.component')">
            <span class="font-mono text-12px">
              {{
                currentMenu.component?.startsWith('layout.blank$view.')
                  ? `${currentMenu.component.slice(18).replaceAll('_', '/')}/index`
                  : currentMenu.component || '-'
              }}
            </span>
          </NDescriptionsItem>
          <NDescriptionsItem
            :label="!isExternalType ? $t('page.system.menu.path') : $t('page.system.menu.externalPath')"
          >
            <span class="font-mono text-12px">{{ currentMenu.path || '-' }}</span>
          </NDescriptionsItem>
          <NDescriptionsItem v-if="isMenu && !isExternalType && !isIframeType" :label="$t('page.system.menu.query')">
            <span class="font-mono text-12px">{{ currentMenu.queryParam || '-' }}</span>
          </NDescriptionsItem>
          <NDescriptionsItem
            v-if="isMenu && !isExternalType && isIframeType"
            :label="$t('page.system.menu.iframeQuery')"
          >
            <span class="font-mono text-12px">{{ renderIframeQuery(currentMenu.queryParam) || '-' }}</span>
          </NDescriptionsItem>
          <NDescriptionsItem v-if="!isCatalog" :label="$t('page.system.menu.perms')">
            <span class="font-mono text-12px">{{ currentMenu.perms || '-' }}</span>
          </NDescriptionsItem>
          <NDescriptionsItem :label="$t('page.system.menu.isFrame')">
            <NTag v-if="currentMenu.isFrame" size="small" :bordered="false" :type="tagMap[currentMenu.isFrame]">
              {{ menuIsFrameRecord[currentMenu.isFrame] }}
            </NTag>
          </NDescriptionsItem>
          <NDescriptionsItem v-if="isMenu" :label="$t('page.system.menu.isCache')">
            <NTag v-if="currentMenu.isCache" size="small" :bordered="false" :type="tagMap[currentMenu.isCache]">
              {{ currentMenu.isCache === '0' ? $t('page.system.menu.cache') : $t('page.system.menu.noCache') }}
            </NTag>
          </NDescriptionsItem>
        </NDescriptions>
      </div>

      <!-- 按钮权限列表 -->
      <div class="flex shrink-0 items-center justify-between border-b border-[var(--rbac-border)] px-16px py-9px">
        <div class="flex items-center gap-8px">
          <span class="text-13px text-[var(--rbac-ink-primary)] font-600">
            {{ $t('page.system.menu.buttonPermissionList') }}
          </span>
          <span class="text-12px text-[var(--rbac-ink-tertiary)] tabular-nums">共 {{ btnData.length }} 项</span>
        </div>
        <div class="flex items-center gap-6px">
          <NTooltip trigger="hover">
            <template #trigger>
              <button
                type="button"
                aria-label="刷新按钮权限列表"
                :disabled="btnLoading"
                class="rbac-focus-ring rbac-tool-btn is-icon"
                @click="getBtnMenuList"
              >
                <icon-carbon-renew class="text-13.5px" :class="{ 'animate-spin': btnLoading }" />
              </button>
            </template>
            {{ $t('common.refresh') }}
          </NTooltip>
          <button
            v-if="hasAuth('system:menu:add')"
            type="button"
            class="rbac-focus-ring rbac-tool-btn"
            @click="addBtnMenu"
          >
            <icon-carbon-add class="text-14px" />
            <span>新增按钮权限</span>
          </button>
        </div>
      </div>

      <div class="rbac-table-box min-h-0 flex flex-1 flex-col overflow-hidden">
        <NDataTable
          size="small"
          :bordered="false"
          :single-line="true"
          striped
          :flex-height="!appStore.isMobile"
          :loading="btnLoading"
          :columns="btnColumns"
          :data="btnData"
          :row-key="row => row.menuId"
          class="rbac-data-table h-full"
        />
      </div>
    </template>

    <div v-else class="flex flex-1 flex-col items-center justify-center gap-10px px-20px py-40px text-center">
      <div
        class="h-44px w-44px flex items-center justify-center rd-12px border border-[var(--rbac-border)] bg-[var(--rbac-surface-subtle)] text-[var(--rbac-ink-tertiary)]"
      >
        <icon-carbon-list-boxes class="text-22px" />
      </div>
      <div class="text-14px text-[var(--rbac-ink-primary)] font-600">请从左侧菜单目录选择节点</div>
      <div class="max-w-360px text-12.5px text-[var(--rbac-ink-tertiary)] leading-relaxed">
        点击任意目录或菜单节点即可查看路由属性、维护权限标识并管理下属按钮级权限。
      </div>
    </div>

    <template #modals>
      <MenuOperateDrawer
        v-model:visible="drawerVisible"
        :operate-type="operateType"
        :row-data="editingData"
        :tree-data="treeData"
        :pid="createPid"
        :menu-type="createType"
        @submitted="handleSubmitted"
      />
      <MenuCascadeDeleteModal v-model:visible="cascadeDeleteVisible" @submitted="handleSubmitted" />
    </template>
  </WorkspaceShell>
</template>

<style scoped>
.menu-tree :deep(.n-tree-node-checkbox) {
  display: none;
}
</style>
