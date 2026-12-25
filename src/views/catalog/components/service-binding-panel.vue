<script setup lang="tsx">
import { computed, onMounted, reactive, ref } from 'vue';
import { NButton, NPopconfirm, NSwitch, NTag } from 'naive-ui';
import type { DataTableColumns, SelectOption } from 'naive-ui';
import {
  fetchDeleteCatalogServiceBinding,
  fetchGetCatalogServiceBindings,
  fetchGetCatalogWorkbenchList,
  fetchSaveCatalogServiceBinding,
  fetchToggleCatalogServiceStatus
} from '@/service/api/governance';
import { useAuth } from '@/hooks/business/auth';

defineOptions({ name: 'CatalogServiceBindingPanel' });

const { hasAuth } = useAuth();

const loading = ref(false);
const saving = ref(false);
const modalVisible = ref(false);
const rows = ref<Api.GovernanceCatalog.CatalogServiceBindItem[]>([]);
const total = ref(0);
const resourceOptions = ref<SelectOption[]>([]);

const query = reactive({
  serviceStatus: null as string | null,
  keyword: '',
  pageNum: 1,
  pageSize: 15
});

const form = reactive<Api.GovernanceCatalog.CatalogServiceBindParams>({
  relId: null,
  resourceId: null,
  serviceBsf: '',
  serviceSpecBsf: '',
  serviceName: '',
  serviceTypeCode: 'QUERY',
  serviceStatus: '1',
  endpointUrl: '',
  registerOrgCode: '430000000000',
  remark: ''
});

const canManage = computed(() => hasAuth(['governance:catalog:service', 'governance:catalog:review']));

const serviceTypeOptions = [
  { label: '查询服务 (QUERY)', value: 'QUERY' },
  { label: '比对订阅 (COMPARE_SUB)', value: 'COMPARE_SUB' },
  { label: '推送服务 (PUSH)', value: 'PUSH' },
  { label: '业务操作 (OPERATE)', value: 'OPERATE' }
];

const statusOptions = [
  { label: '已启用', value: '1' },
  { label: '已停用', value: '0' }
];

function serviceTypeLabel(code?: string) {
  const hit = serviceTypeOptions.find(o => o.value === code);
  return hit ? hit.label.split(' ')[0] : code || '查询服务';
}

async function loadResourceOptions() {
  const { data, error } = await fetchGetCatalogWorkbenchList({ pageNum: 1, pageSize: 200 });
  if (!error && data?.rows) {
    resourceOptions.value = data.rows
      .filter(r => r.lifecycleStatus !== 'REVOKED')
      .map(r => ({
        label: `${r.resourceName} (${r.resourceBsf})`,
        value: String(r.resourceId)
      }));
  }
}

async function loadBindings() {
  loading.value = true;
  try {
    const { data, error } = await fetchGetCatalogServiceBindings({
      serviceStatus: query.serviceStatus || undefined,
      keyword: query.keyword.trim() || undefined,
      pageNum: query.pageNum,
      pageSize: query.pageSize
    });
    if (!error && data) {
      rows.value = data.rows || [];
      total.value = data.total || 0;
    }
  } finally {
    loading.value = false;
  }
}

function openCreate() {
  Object.assign(form, {
    relId: null,
    resourceId: null,
    serviceBsf: '',
    serviceSpecBsf: '',
    serviceName: '',
    serviceTypeCode: 'QUERY',
    serviceStatus: '1',
    endpointUrl: '',
    registerOrgCode: '430000000000',
    remark: ''
  });
  modalVisible.value = true;
  if (!resourceOptions.value.length) {
    loadResourceOptions();
  }
}

function openEdit(row: Api.GovernanceCatalog.CatalogServiceBindItem) {
  Object.assign(form, {
    relId: String(row.relId),
    resourceId: String(row.resourceId),
    serviceBsf: row.serviceBsf,
    serviceSpecBsf: row.serviceSpecBsf || '',
    serviceName: row.serviceName,
    serviceTypeCode: row.serviceTypeCode || 'QUERY',
    serviceStatus: row.serviceStatus || '1',
    endpointUrl: row.endpointUrl || '',
    registerOrgCode: row.registerOrgCode || '430000000000',
    remark: row.remark || ''
  });
  modalVisible.value = true;
  if (!resourceOptions.value.length) {
    loadResourceOptions();
  }
}

async function handleSave() {
  if (!form.resourceId) {
    window.$message?.warning('请选择要绑定的数据资源目录');
    return;
  }
  if (!form.serviceBsf.trim() || !form.serviceName.trim()) {
    window.$message?.warning('请填写服务唯一标识符与服务名称');
    return;
  }
  saving.value = true;
  try {
    const { error } = await fetchSaveCatalogServiceBinding(form);
    if (!error) {
      window.$message?.success(form.relId ? '服务绑定已更新' : '已新增服务资源绑定');
      modalVisible.value = false;
      await loadBindings();
    }
  } finally {
    saving.value = false;
  }
}

async function handleToggle(row: Api.GovernanceCatalog.CatalogServiceBindItem, checked: boolean) {
  const nextStatus: '0' | '1' = checked ? '1' : '0';
  const { error } = await fetchToggleCatalogServiceStatus(row.relId, nextStatus);
  if (!error) {
    row.serviceStatus = nextStatus;
    window.$message?.success(checked ? '已启用该服务绑定' : '已停用该服务绑定');
  }
}

async function handleDelete(relId: CommonType.IdType) {
  const { error } = await fetchDeleteCatalogServiceBinding(relId);
  if (!error) {
    window.$message?.success('已删除服务绑定记录');
    await loadBindings();
  }
}

const columns = computed<DataTableColumns<Api.GovernanceCatalog.CatalogServiceBindItem>>(() => [
  {
    key: 'serviceName',
    title: '数据服务资源',
    minWidth: 240,
    render: row => (
      <div class="min-w-0">
        <div class="flex items-center gap-6px">
          <span class="truncate text-13px font-600 text-slate-900 dark:text-slate-100">{row.serviceName}</span>
          <NTag size="tiny" bordered={false} type="info">
            {serviceTypeLabel(row.serviceTypeCode)}
          </NTag>
        </div>
        <div class="mt-2px truncate text-12px font-mono text-slate-500 dark:text-slate-400">{row.serviceBsf}</div>
      </div>
    )
  },
  {
    key: 'resourceName',
    title: '绑定数据资源目录',
    minWidth: 230,
    render: row => (
      <div class="min-w-0">
        <div class="truncate text-13px font-500 text-slate-800 dark:text-slate-200">{row.resourceName || '-'}</div>
        <div class="mt-2px truncate text-12px font-mono text-slate-500 dark:text-slate-400">{row.resourceBsf}</div>
      </div>
    )
  },
  {
    key: 'endpointUrl',
    title: '服务访问地址',
    minWidth: 200,
    ellipsis: { tooltip: true },
    render: row => <span class="text-12px font-mono text-slate-600 dark:text-slate-300">{row.endpointUrl || '-'}</span>
  },
  {
    key: 'serviceStatus',
    title: '绑定状态',
    width: 95,
    render: row =>
      canManage.value ? (
        <NSwitch
          size="small"
          value={row.serviceStatus === '1'}
          onUpdateValue={val => handleToggle(row, val)}
        />
      ) : (
        <NTag size="small" bordered={false} type={row.serviceStatus === '1' ? 'success' : 'default'}>
          {row.serviceStatus === '1' ? '启用' : '停用'}
        </NTag>
      )
  },
  {
    key: 'actions',
    title: '操作',
    width: 120,
    fixed: 'right',
    render: row =>
      canManage.value ? (
        <div class="flex items-center gap-6px">
          <NButton size="tiny" quaternary type="primary" onClick={() => openEdit(row)}>
            编辑
          </NButton>
          <NPopconfirm onPositiveClick={() => handleDelete(row.relId)}>
            {{
              trigger: () => (
                <NButton size="tiny" quaternary type="error">
                  删除
                </NButton>
              ),
              default: () => '确认删除该数据服务绑定记录？'
            }}
          </NPopconfirm>
        </div>
      ) : (
        <span class="text-12px text-slate-400">-</span>
      )
  }
]);

onMounted(() => {
  loadBindings();
});
</script>

<template>
  <div class="flex flex-col gap-14px">
    <div class="flex flex-wrap items-center justify-between gap-10px">
      <div class="flex flex-wrap items-center gap-8px">
        <NSelect
          v-model:value="query.serviceStatus"
          clearable
          size="small"
          class="w-120px"
          placeholder="绑定状态"
          :options="statusOptions"
          @update:value="
            query.pageNum = 1;
            loadBindings();
          "
        />
        <NInput
          v-model:value="query.keyword"
          clearable
          size="small"
          class="w-240px"
          placeholder="服务名称 / 服务标识符 / 资源标识符"
          @keyup.enter="
            query.pageNum = 1;
            loadBindings();
          "
          @clear="
            query.pageNum = 1;
            loadBindings();
          "
        />
        <NButton
          size="small"
          type="primary"
          @click="
            query.pageNum = 1;
            loadBindings();
          "
        >
          查询
        </NButton>
      </div>

      <NButton v-if="canManage" size="small" type="primary" round @click="openCreate">新增服务资源绑定</NButton>
    </div>

    <NDataTable
      :loading="loading"
      :columns="columns"
      :data="rows"
      :row-key="row => String(row.relId)"
      :bordered="false"
      :scroll-x="1040"
      size="small"
    />

    <div class="flex items-center justify-between pt-2px">
      <span class="text-12px text-slate-500 tabular-nums dark:text-slate-400">共 {{ total }} 条服务绑定关系</span>
      <NPagination
        v-model:page="query.pageNum"
        v-model:page-size="query.pageSize"
        :item-count="total"
        :page-sizes="[15, 30, 50]"
        show-size-picker
        @update:page="loadBindings"
        @update:page-size="
          query.pageNum = 1;
          loadBindings();
        "
      />
    </div>

    <NModal
      v-model:show="modalVisible"
      preset="card"
      :title="form.relId ? '编辑数据服务绑定' : '新增数据服务绑定'"
      class="max-w-92vw w-580px"
      :bordered="false"
      :mask-closable="false"
    >
      <NForm label-placement="top" size="small" class="grid grid-cols-1 gap-x-12px sm:grid-cols-2">
        <NFormItem label="关联数据资源目录 *" class="sm:col-span-2">
          <NSelect
            v-model:value="form.resourceId"
            filterable
            placeholder="请选择数据资源目录"
            :options="resourceOptions"
          />
        </NFormItem>
        <NFormItem label="服务唯一标识符 *">
          <NInput v-model:value="form.serviceBsf" placeholder="如 S-430000000000-00000001" />
        </NFormItem>
        <NFormItem label="服务中文名称 *">
          <NInput v-model:value="form.serviceName" placeholder="如 常住人口核验查询接口" />
        </NFormItem>
        <NFormItem label="服务类型">
          <NSelect v-model:value="form.serviceTypeCode" :options="serviceTypeOptions" />
        </NFormItem>
        <NFormItem label="服务规约标识符">
          <NInput v-model:value="form.serviceSpecBsf" placeholder="选填：服务接口规约编码" />
        </NFormItem>
        <NFormItem label="服务访问地址" class="sm:col-span-2">
          <NInput v-model:value="form.endpointUrl" placeholder="如 https://api.ga.local/v1/rkxx/query" />
        </NFormItem>
        <NFormItem label="登记单位机构代码">
          <NInput v-model:value="form.registerOrgCode" placeholder="12位公安机构代码" />
        </NFormItem>
        <NFormItem label="启用状态">
          <NSwitch v-model:value="form.serviceStatus" checked-value="1" unchecked-value="0" />
        </NFormItem>
        <NFormItem label="备注说明" class="sm:col-span-2">
          <NInput
            v-model:value="form.remark"
            type="textarea"
            :rows="2"
            placeholder="可选填写鉴权方式、限流阈值等说明"
          />
        </NFormItem>
      </NForm>
      <template #footer>
        <div class="flex justify-end gap-8px">
          <NButton @click="modalVisible = false">取消</NButton>
          <NButton type="primary" :loading="saving" @click="handleSave">保存绑定</NButton>
        </div>
      </template>
    </NModal>
  </div>
</template>
