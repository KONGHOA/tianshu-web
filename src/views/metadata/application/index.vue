<script setup lang="tsx">
import { ref } from 'vue';
import { NButton, NDivider, NPopconfirm, NSpace, NTag } from 'naive-ui';
import { fetchBatchDeleteApplication, fetchGetApplicationList } from '@/service/api/metadata';
import { useAppStore } from '@/store/modules/app';
import { useAuth } from '@/hooks/business/auth';
import { useDict } from '@/hooks/business/dict';
import { useDownload } from '@/hooks/business/download';
import { defaultTransform, useNaivePaginatedTable, useTableOperate } from '@/hooks/common/table';
import DictTag from '@/components/custom/dict-tag.vue';
import ApplicationOperateDrawer from './modules/application-operate-drawer.vue';
import ApplicationSearch from './modules/application-search.vue';

defineOptions({
  name: 'MetadataApplication'
});

useDict('meta_ga_app_category');
useDict('meta_ga_arch_type');
useDict('meta_ga_auth_level');
useDict('meta_ga_usage_scene');
useDict('meta_ga_privacy_category');

const appStore = useAppStore();
const { hasAuth } = useAuth();
const { download } = useDownload();

const searchParams = ref<Api.Metadata.ApplicationSearchParams>({
  pageNum: 1,
  pageSize: 10,
  appCode: null,
  appName: null,
  ownerOrgCode: null,
  appCategoryCode: null,
  inUseFlag: null,
  archType: null,
  params: {}
});

const { columns, columnChecks, data, getData, getDataByPage, loading, mobilePagination, scrollX } =
  useNaivePaginatedTable({
    api: () => fetchGetApplicationList(searchParams.value),
    transform: response => defaultTransform(response),
    onPaginationParamsChange: params => {
      searchParams.value.pageNum = params.page ?? 1;
      searchParams.value.pageSize = params.pageSize ?? 10;
    },
    columns: () => [
      { type: 'selection', align: 'center', width: 48 },
      {
        key: 'appCode',
        title: '应用编号(YYXTBH)',
        minWidth: 190,
        render: row => <span class="font-mono text-12px">{row.appCode}</span>
      },
      {
        key: 'appName',
        title: '应用系统名称',
        minWidth: 180,
        ellipsis: { tooltip: true }
      },
      {
        key: 'appCategoryCode',
        title: '应用分类',
        width: 100,
        align: 'center',
        render: row => <DictTag size="small" value={row.appCategoryCode} dictCode="meta_ga_app_category" />
      },
      {
        key: 'ownerOrgName',
        title: '事权单位',
        minWidth: 160,
        ellipsis: { tooltip: true },
        render: row => row.ownerOrgName || row.ownerOrgCode
      },
      {
        key: 'archType',
        title: '架构类型',
        width: 100,
        align: 'center',
        render: row => <DictTag size="small" value={row.archType} dictCode="meta_ga_arch_type" />
      },
      {
        key: 'inUseFlag',
        title: '在用状态',
        width: 90,
        align: 'center',
        render: row => (
          <NTag size="small" bordered={false} type={row.inUseFlag === '1' ? 'success' : 'default'}>
            {row.inUseFlag === '1' ? '在用' : '未用'}
          </NTag>
        )
      },
      {
        key: 'datasourceCount',
        title: '关联数据源',
        width: 100,
        align: 'center',
        render: row => <span class="font-600 tabular-nums">{row.datasourceCount || 0}</span>
      },
      {
        key: 'onlineDate',
        title: '上线日期',
        width: 115,
        align: 'center',
        render: row => row.onlineDate || '-'
      },
      {
        key: 'operate',
        title: '操作',
        width: 130,
        align: 'center',
        fixed: 'right',
        render: row => (
          <NSpace justify="center" size={4}>
            {hasAuth('metadata:application:edit') && (
              <NButton text size="tiny" type="primary" onClick={() => edit(row.appId)}>
                编辑
              </NButton>
            )}
            {hasAuth('metadata:application:edit') && hasAuth('metadata:application:remove') && <NDivider vertical />}
            {hasAuth('metadata:application:remove') && (
              <NPopconfirm onPositiveClick={() => handleDelete(row.appId)}>
                {{
                  default: () => `确认删除应用系统「${row.appName}」？`,
                  trigger: () => (
                    <NButton text size="tiny" type="error">
                      删除
                    </NButton>
                  )
                }}
              </NPopconfirm>
            )}
          </NSpace>
        )
      }
    ]
  });

const { drawerVisible, operateType, editingData, handleAdd, handleEdit, checkedRowKeys, onBatchDeleted, onDeleted } =
  useTableOperate(data, 'appId', getData);

async function handleBatchDelete() {
  const { error } = await fetchBatchDeleteApplication(checkedRowKeys.value);
  if (!error) {
    onBatchDeleted();
  }
}

async function handleDelete(appId: CommonType.IdType) {
  const { error } = await fetchBatchDeleteApplication([appId]);
  if (!error) {
    onDeleted();
  }
}

function edit(appId: CommonType.IdType) {
  handleEdit(appId);
}

function handleExport() {
  download('/metadata/application/export', searchParams.value, `来源应用系统_${Date.now()}.xlsx`);
}

function handleReset() {
  searchParams.value = {
    pageNum: 1,
    pageSize: 10,
    appCode: null,
    appName: null,
    ownerOrgCode: null,
    appCategoryCode: null,
    inUseFlag: null,
    archType: null,
    params: {}
  };
  getDataByPage();
}
</script>

<template>
  <div class="min-h-500px flex-col-stretch gap-16px overflow-hidden lt-sm:overflow-auto">
    <ApplicationSearch v-model:model="searchParams" @reset="handleReset" @search="getDataByPage" />

    <NCard title="来源应用系统主档（GADSJ 234）" :bordered="false" size="small" class="card-wrapper sm:flex-1-hidden">
      <template #header-extra>
        <TableHeaderOperation
          v-model:columns="columnChecks"
          :disabled-delete="checkedRowKeys.length === 0"
          :loading="loading"
          :show-add="hasAuth('metadata:application:add')"
          :show-delete="hasAuth('metadata:application:remove')"
          :show-export="hasAuth('metadata:application:export')"
          @add="handleAdd"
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
        :flex-height="!appStore.isMobile"
        :scroll-x="scrollX"
        :loading="loading"
        remote
        :row-key="row => row.appId"
        :pagination="mobilePagination"
        class="sm:h-full"
      />

      <ApplicationOperateDrawer
        v-model:visible="drawerVisible"
        :operate-type="operateType"
        :row-data="editingData"
        @submitted="getData"
      />
    </NCard>
  </div>
</template>
