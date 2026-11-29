<script setup lang="tsx">
import { computed, onMounted, ref, watch } from 'vue';
import { useRouter } from 'vue-router';
import { NButton, NDivider, NPopconfirm, NProgress, NSpace, NSwitch } from 'naive-ui';
import type { DataTableColumns } from 'naive-ui';
import IconCarbonArrowRight from '~icons/carbon/arrow-right';
import IconCarbonCatalog from '~icons/carbon/catalog';
import {
  fetchBatchDeleteDatasource,
  fetchChangeDatasourceStatus,
  fetchGetDatasourceCategoryTree,
  fetchGetDatasourceList,
  fetchGetDatasourceStats,
  fetchGetDatasourceTypes,
  fetchTestDatasourceConnection
} from '@/service/api/metadata';
import { useAuth } from '@/hooks/business/auth';
import { useDict } from '@/hooks/business/dict';
import DictTag from '@/components/custom/dict-tag.vue';
import DatasourceTypeIcon from '../components/datasource-type-icon.vue';
import CategoryTreePanel from './modules/category-tree-panel.vue';
import DatasourceDetailDrawer from './modules/datasource-detail-drawer.vue';
import DatasourceWizardDrawer from './modules/datasource-wizard-drawer.vue';

defineOptions({
  name: 'MetadataDatasource'
});

useDict('meta_connect_status');
useDict('meta_source_category');
useDict('meta_ga_source_type');
useDict('meta_ga_acquire_mode');
useDict('meta_ga_update_cycle');
useDict('sys_normal_disable');

const router = useRouter();
const { hasAuth } = useAuth();
const { options: connectStatusOptions } = useDict('meta_connect_status');
const { options: sourceCategoryOptions } = useDict('meta_source_category');

const loading = ref(false);
const catLoading = ref(false);
const viewMode = ref<'card' | 'table'>('card');
const testingIds = ref<Set<string>>(new Set());

const typeMetas = ref<Api.Metadata.DatasourceTypeMeta[]>([]);
const categories = ref<Api.Metadata.DatasourceCategory[]>([]);
const stats = ref<Api.Metadata.DatasourceStats>({
  totalCount: 0,
  onlineCount: 0,
  offlineCount: 0,
  untestedCount: 0,
  avgGaCompleteness: 0,
  categoryDistribution: {},
  typeDistribution: {}
});
const rows = ref<Api.Metadata.Datasource[]>([]);
const total = ref(0);

const searchParams = ref<Api.Metadata.DatasourceSearchParams>({
  pageNum: 1,
  pageSize: 12,
  categoryId: null,
  sourceCategory: null,
  dsType: null,
  connectStatus: null,
  keyword: ''
});

const wizardVisible = ref(false);
const wizardType = ref<NaiveUI.TableOperateType>('add');
const editingDsId = ref<CommonType.IdType | null>(null);

const detailVisible = ref(false);
const detailDsId = ref<CommonType.IdType | null>(null);

const dsTypeFilterOptions = computed(() =>
  typeMetas.value
    .filter(t => t.supported)
    .map(t => ({
      label: t.displayName,
      value: t.dsType
    }))
);

async function loadMetaContext() {
  catLoading.value = true;
  try {
    const [typeRes, catRes, statsRes] = await Promise.all([
      fetchGetDatasourceTypes(),
      fetchGetDatasourceCategoryTree(),
      fetchGetDatasourceStats()
    ]);
    if (!typeRes.error && typeRes.data) typeMetas.value = typeRes.data;
    if (!catRes.error && catRes.data) categories.value = catRes.data;
    if (!statsRes.error && statsRes.data) stats.value = statsRes.data;
  } finally {
    catLoading.value = false;
  }
}

async function loadList() {
  loading.value = true;
  try {
    const { data, error } = await fetchGetDatasourceList(searchParams.value);
    if (!error && data) {
      rows.value = data.rows || [];
      total.value = data.total || 0;
    }
  } finally {
    loading.value = false;
  }
}

async function refreshAll() {
  await Promise.all([loadMetaContext(), loadList()]);
}

function handleSearch() {
  searchParams.value.pageNum = 1;
  loadList();
}

function handleReset() {
  searchParams.value = {
    pageNum: 1,
    pageSize: searchParams.value.pageSize,
    categoryId: searchParams.value.categoryId,
    sourceCategory: null,
    dsType: null,
    connectStatus: null,
    keyword: ''
  };
  loadList();
}

function handleAdd() {
  wizardType.value = 'add';
  editingDsId.value = null;
  wizardVisible.value = true;
}

function handleEdit(row: Api.Metadata.Datasource) {
  wizardType.value = 'edit';
  editingDsId.value = row.dsId;
  wizardVisible.value = true;
}

function handleDetail(row: Api.Metadata.Datasource) {
  detailDsId.value = row.dsId;
  detailVisible.value = true;
}

function handleOpenExplorer(row: Api.Metadata.Datasource) {
  router.push({
    path: '/metadata/explorer',
    query: { dsId: String(row.dsId) }
  });
}

async function handleQuickTest(row: Api.Metadata.Datasource) {
  const key = String(row.dsId);
  testingIds.value.add(key);
  try {
    const { data, error } = await fetchTestDatasourceConnection({
      dsId: row.dsId,
      dsType: row.dsType
    });
    if (!error && data) {
      window.$message?.[data.passed ? 'success' : 'error'](`[${row.dsName}] ${data.message}`);
      await refreshAll();
    }
  } finally {
    testingIds.value.delete(key);
  }
}

async function handleToggleStatus(row: Api.Metadata.Datasource, enabled: boolean) {
  const nextStatus: Api.Common.EnableStatus = enabled ? '0' : '1';
  const { error } = await fetchChangeDatasourceStatus(row.dsId, nextStatus);
  if (!error) {
    row.status = nextStatus;
    window.$message?.success(enabled ? '数据源已启用' : '数据源已停用并清理连接池');
  }
}

async function handleDelete(dsId: CommonType.IdType) {
  const { error } = await fetchBatchDeleteDatasource([dsId]);
  if (!error) {
    window.$message?.success('删除数据源成功');
    await refreshAll();
  }
}

watch(
  () => searchParams.value.categoryId,
  () => {
    searchParams.value.pageNum = 1;
    loadList();
  }
);

const tableColumns = computed<DataTableColumns<Api.Metadata.Datasource>>(() => [
  {
    key: 'dsName',
    title: '数据源名称',
    minWidth: 220,
    render: row => (
      <div class="flex items-center gap-10px">
        <DatasourceTypeIcon type={row.dsType} size={30} />
        <div class="min-w-0">
          {hasAuth('metadata:catalog:list') ? (
            <button
              type="button"
              title="进入元数据工作台"
              class="group inline-flex max-w-full cursor-pointer items-center gap-4px border-0 bg-transparent p-0 text-left text-slate-800 font-600 transition-colors hover:text-primary dark:text-slate-100"
              onClick={() => handleOpenExplorer(row)}
            >
              <span class="truncate">{row.dsName}</span>
              <IconCarbonArrowRight class="shrink-0 text-13px text-primary opacity-0 transition-opacity group-hover:opacity-100" />
            </button>
          ) : (
            <div class="truncate font-600">{row.dsName}</div>
          )}
          <div class="truncate text-11px text-slate-400 font-mono">{row.connSummary}</div>
        </div>
      </div>
    )
  },
  {
    key: 'dsType',
    title: '类型',
    width: 120,
    render: row => row.dsTypeLabel || row.dsType
  },
  {
    key: 'categoryName',
    title: '分类',
    width: 110,
    render: row => row.categoryName || '未分类'
  },
  {
    key: 'connectStatus',
    title: '连通状态',
    width: 100,
    align: 'center',
    render: row => <DictTag size="small" value={row.connectStatus} dictCode="meta_connect_status" />
  },
  {
    key: 'gaCompletenessScore',
    title: 'GA 合规完整度',
    width: 140,
    render: row => (
      <div class="flex items-center gap-6px">
        <NProgress
          type="line"
          percentage={row.gaCompletenessScore || 0}
          showIndicator={false}
          status={(row.gaCompletenessScore || 0) >= 80 ? 'success' : (row.gaCompletenessScore || 0) >= 50 ? 'warning' : 'default'}
        />
        <span class="w-36px text-right text-12px tabular-nums">{row.gaCompletenessScore || 0}%</span>
      </div>
    )
  },
  {
    key: 'appName',
    title: '来源应用(234)',
    minWidth: 150,
    ellipsis: { tooltip: true },
    render: row => row.appName || '-'
  },
  {
    key: 'status',
    title: '启停',
    width: 80,
    align: 'center',
    render: row => (
      <NSwitch
        size="small"
        value={row.status === '0'}
        disabled={!hasAuth('metadata:datasource:edit')}
        onUpdateValue={val => handleToggleStatus(row, val)}
      />
    )
  },
  {
    key: 'operate',
    title: '操作',
    width: 260,
    align: 'center',
    fixed: 'right',
    render: row => (
      <NSpace justify="center" size={4}>
        {hasAuth('metadata:catalog:list') && (
          <>
            <NButton text size="tiny" type="primary" onClick={() => handleOpenExplorer(row)}>
              {{
                icon: () => <IconCarbonCatalog class="text-12px" />,
                default: () => '元数据'
              }}
            </NButton>
            <NDivider vertical />
          </>
        )}
        <NButton text size="tiny" type="primary" onClick={() => handleDetail(row)}>
          详情
        </NButton>
        {hasAuth('metadata:datasource:test') && (
          <>
            <NDivider vertical />
            <NButton
              text
              size="tiny"
              type="info"
              loading={testingIds.value.has(String(row.dsId))}
              onClick={() => handleQuickTest(row)}
            >
              测试
            </NButton>
          </>
        )}
        {hasAuth('metadata:datasource:edit') && (
          <>
            <NDivider vertical />
            <NButton text size="tiny" type="primary" onClick={() => handleEdit(row)}>
              编辑
            </NButton>
          </>
        )}
        {hasAuth('metadata:datasource:remove') && (
          <>
            <NDivider vertical />
            <NPopconfirm onPositiveClick={() => handleDelete(row.dsId)}>
              {{
                default: () => `确认删除数据源「${row.dsName}」？`,
                trigger: () => (
                  <NButton text size="tiny" type="error">
                    删除
                  </NButton>
                )
              }}
            </NPopconfirm>
          </>
        )}
      </NSpace>
    )
  }
]);

onMounted(() => {
  refreshAll();
});
</script>

<template>
  <div class="min-h-500px flex-col-stretch gap-14px overflow-hidden lt-sm:overflow-auto">
    <!-- 顶部 4 项态势 KPI 卡片 -->
    <NGrid :cols="4" :x-gap="14" :y-gap="12" responsive="screen" item-responsive>
      <NGridItem span="4 m:2 l:1">
        <NCard size="small" :bordered="false" class="card-wrapper">
          <div class="text-12px text-slate-500 dark:text-slate-400">已接入数据源总数</div>
          <div class="mt-6px flex items-baseline justify-between">
            <span class="text-26px text-slate-800 font-700 tabular-nums dark:text-slate-100">
              {{ stats.totalCount }}
            </span>
            <NTag size="small" :bordered="false" type="primary">两级异构 SPI</NTag>
          </div>
        </NCard>
      </NGridItem>
      <NGridItem span="4 m:2 l:1">
        <NCard size="small" :bordered="false" class="card-wrapper">
          <div class="text-12px text-slate-500 dark:text-slate-400">在线健康数据源</div>
          <div class="mt-6px flex items-baseline justify-between">
            <span class="text-26px text-emerald-600 font-700 tabular-nums dark:text-emerald-400">
              {{ stats.onlineCount }}
            </span>
            <span class="text-12px text-slate-400 tabular-nums">
              在线率 {{ stats.totalCount ? Math.round((stats.onlineCount / stats.totalCount) * 100) : 0 }}%
            </span>
          </div>
        </NCard>
      </NGridItem>
      <NGridItem span="4 m:2 l:1">
        <NCard size="small" :bordered="false" class="card-wrapper">
          <div class="text-12px text-slate-500 dark:text-slate-400">离线 / 待检测</div>
          <div class="mt-6px flex items-baseline justify-between">
            <span class="text-26px text-amber-600 font-700 tabular-nums dark:text-amber-400">
              {{ stats.offlineCount + stats.untestedCount }}
            </span>
            <span class="text-12px text-slate-400 tabular-nums">
              离线 {{ stats.offlineCount }} · 未测 {{ stats.untestedCount }}
            </span>
          </div>
        </NCard>
      </NGridItem>
      <NGridItem span="4 m:2 l:1">
        <NCard size="small" :bordered="false" class="card-wrapper">
          <div class="text-12px text-slate-500 dark:text-slate-400">GA 政法治理平均完整度</div>
          <div class="mt-6px flex items-baseline justify-between">
            <span class="text-26px text-primary font-700 tabular-nums">{{ stats.avgGaCompleteness }}%</span>
            <NTag size="small" :bordered="false" type="info">234 · 230 · 231</NTag>
          </div>
        </NCard>
      </NGridItem>
    </NGrid>

    <!-- 主体：左侧分类树 + 右侧卡片/表格工作区 -->
    <div class="flex flex-1 gap-14px overflow-hidden lt-md:flex-col">
      <div class="w-240px shrink-0 lt-md:w-full">
        <CategoryTreePanel
          v-model:selected-id="searchParams.categoryId"
          :categories="categories"
          :total-count="stats.totalCount"
          :loading="catLoading"
          @refresh="refreshAll"
        />
      </div>

      <NCard
        size="small"
        :bordered="false"
        class="min-w-0 flex-1 card-wrapper"
        content-class="flex-col-stretch gap-12px"
      >
        <!-- 顶部筛选与工具栏 -->
        <div class="flex flex-wrap items-center justify-between gap-10px">
          <div class="flex flex-wrap items-center gap-8px">
            <NInput
              v-model:value="searchParams.keyword"
              size="small"
              placeholder="搜索名称 / 连接地址 / 单位..."
              clearable
              class="w-220px"
              @keyup.enter="handleSearch"
            />
            <NSelect
              v-model:value="searchParams.sourceCategory"
              size="small"
              :options="sourceCategoryOptions"
              placeholder="连接大类"
              clearable
              class="w-150px"
              @update:value="handleSearch"
            />
            <NSelect
              v-model:value="searchParams.dsType"
              size="small"
              :options="dsTypeFilterOptions"
              placeholder="数据库类型"
              clearable
              class="w-135px"
              @update:value="handleSearch"
            />
            <NSelect
              v-model:value="searchParams.connectStatus"
              size="small"
              :options="connectStatusOptions"
              placeholder="连通状态"
              clearable
              class="w-110px"
              @update:value="handleSearch"
            />
            <NButton size="small" type="primary" ghost @click="handleSearch">查询</NButton>
            <NButton size="small" @click="handleReset">重置</NButton>
          </div>

          <div class="flex items-center gap-8px">
            <NRadioGroup v-model:value="viewMode" size="small">
              <NRadioButton value="card">卡片</NRadioButton>
              <NRadioButton value="table">列表</NRadioButton>
            </NRadioGroup>
            <NButton v-if="hasAuth('metadata:datasource:add')" size="small" type="primary" @click="handleAdd">
              新建数据源
            </NButton>
          </div>
        </div>

        <!-- 数据内容区：卡片视图 / 表格视图 -->
        <NSpin :show="loading" class="min-h-320px flex-1">
          <template v-if="viewMode === 'card'">
            <NEmpty
              v-if="!loading && rows.length === 0"
              description="暂无符合条件的数据源，点击右上角「新建数据源」开始接入"
              class="py-60px"
            />
            <div v-else class="grid grid-cols-1 gap-12px xl:grid-cols-3 md:grid-cols-2">
              <div
                v-for="item in rows"
                :key="String(item.dsId)"
                class="flex flex-col justify-between rd-10px border border-slate-200/80 bg-white p-14px transition-all hover:border-primary/50 hover:shadow-sm dark:border-white/10 dark:bg-#222"
              >
                <div>
                  <div class="flex items-start justify-between gap-8px">
                    <div class="min-w-0 flex items-center gap-10px">
                      <DatasourceTypeIcon :type="item.dsType" :size="38" />
                      <div class="min-w-0">
                        <div
                          class="group inline-flex max-w-full cursor-pointer items-center gap-4px text-14px text-slate-800 font-600 transition-colors hover:text-primary dark:text-slate-100"
                          :title="hasAuth('metadata:catalog:list') ? '进入元数据工作台' : '查看数据源详情'"
                          @click="hasAuth('metadata:catalog:list') ? handleOpenExplorer(item) : handleDetail(item)"
                        >
                          <span class="truncate">{{ item.dsName }}</span>
                          <icon-carbon-arrow-right
                            v-if="hasAuth('metadata:catalog:list')"
                            class="shrink-0 text-13px text-primary opacity-0 transition-opacity group-hover:opacity-100"
                          />
                        </div>
                        <div class="mt-2px truncate text-12px text-slate-400 font-mono">
                          {{ item.connSummary }}
                        </div>
                      </div>
                    </div>
                    <DictTag size="small" :value="item.connectStatus" dict-code="meta_connect_status" />
                  </div>

                  <div class="mt-12px flex flex-wrap items-center gap-6px">
                    <NTag size="tiny" :bordered="false" type="primary">{{ item.dsTypeLabel || item.dsType }}</NTag>
                    <NTag size="tiny" :bordered="false">{{ item.categoryName || '未分类' }}</NTag>
                    <NTag v-if="item.appName" size="tiny" :bordered="false" type="info">{{ item.appName }}</NTag>
                  </div>

                  <div class="mt-12px">
                    <div class="mb-4px flex justify-between text-11px text-slate-500 tabular-nums dark:text-slate-400">
                      <span>GA 治理完整度</span>
                      <span>{{ item.gaCompletenessScore || 0 }}%</span>
                    </div>
                    <NProgress
                      type="line"
                      :percentage="item.gaCompletenessScore || 0"
                      :show-indicator="false"
                      :height="6"
                      :status="
                        (item.gaCompletenessScore || 0) >= 80
                          ? 'success'
                          : (item.gaCompletenessScore || 0) >= 50
                            ? 'warning'
                            : 'default'
                      "
                    />
                  </div>
                </div>

                <div
                  class="mt-12px flex items-center justify-between border-t border-slate-100 pt-10px dark:border-white/8"
                >
                  <NSwitch
                    size="small"
                    :value="item.status === '0'"
                    :disabled="!hasAuth('metadata:datasource:edit')"
                    @update:value="val => handleToggleStatus(item, val)"
                  />
                  <NSpace :size="6">
                    <NButton
                      v-if="hasAuth('metadata:catalog:list')"
                      text
                      size="tiny"
                      type="primary"
                      @click="handleOpenExplorer(item)"
                    >
                      <template #icon>
                        <icon-carbon-catalog class="text-12px" />
                      </template>
                      元数据
                    </NButton>
                    <NButton text size="tiny" type="primary" @click="handleDetail(item)">详情</NButton>
                    <NButton
                      v-if="hasAuth('metadata:datasource:test')"
                      text
                      size="tiny"
                      type="info"
                      :loading="testingIds.has(String(item.dsId))"
                      @click="handleQuickTest(item)"
                    >
                      测试
                    </NButton>
                    <NButton
                      v-if="hasAuth('metadata:datasource:edit')"
                      text
                      size="tiny"
                      type="primary"
                      @click="handleEdit(item)"
                    >
                      编辑
                    </NButton>
                    <NPopconfirm v-if="hasAuth('metadata:datasource:remove')" @positive-click="handleDelete(item.dsId)">
                      <template #trigger>
                        <NButton text size="tiny" type="error">删除</NButton>
                      </template>
                      确认删除数据源「{{ item.dsName }}」？
                    </NPopconfirm>
                  </NSpace>
                </div>
              </div>
            </div>
          </template>

          <NDataTable
            v-else
            :columns="tableColumns"
            :data="rows"
            :row-key="row => row.dsId"
            :scroll-x="1080"
            size="small"
          />
        </NSpin>

        <div class="flex justify-end pt-4px">
          <NPagination
            v-model:page="searchParams.pageNum"
            v-model:page-size="searchParams.pageSize"
            :item-count="total"
            :page-sizes="[12, 24, 48]"
            show-size-picker
            size="small"
            @update:page="loadList"
            @update:page-size="handleSearch"
          />
        </div>
      </NCard>
    </div>

    <DatasourceWizardDrawer
      v-model:visible="wizardVisible"
      :operate-type="wizardType"
      :ds-id="editingDsId"
      :type-metas="typeMetas"
      :categories="categories"
      @submitted="refreshAll"
    />

    <DatasourceDetailDrawer
      v-model:visible="detailVisible"
      :ds-id="detailDsId"
      :type-metas="typeMetas"
      @tested="refreshAll"
    />
  </div>
</template>
