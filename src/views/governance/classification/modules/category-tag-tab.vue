<script setup lang="tsx">
import { computed, h, onMounted, reactive, ref, watch } from 'vue';
import { NButton, NPopconfirm, NTag } from 'naive-ui';
import type { DataTableColumns, TreeOption } from 'naive-ui';
import {
  fetchBindTablesToCategory,
  fetchDeleteAssetTag,
  fetchDeleteDataCategory,
  fetchGetAssetGradingLedger,
  fetchGetDataCategoryTree,
  fetchSaveAssetTag,
  fetchSaveDataCategory
} from '@/service/api/governance';
import { fetchSearchCatalogTables } from '@/service/api/metadata';
import { useAuth } from '@/hooks/business/auth';
import { useDict } from '@/hooks/business/dict';

defineOptions({ name: 'CategoryTagTab' });

interface Props {
  securityLevels: Api.GovernanceClassification.SecurityLevel[];
  tags: Api.GovernanceClassification.AssetTag[];
  refreshTick: number;
}

const props = defineProps<Props>();

const emit = defineEmits<{
  (e: 'changed'): void;
}>();

const { hasAuth } = useAuth();
const { options: maskStrategyOptions } = useDict('meta_mask_strategy');

const canManage = computed(
  () => hasAuth('governance:classification:manage') || hasAuth('metadata:classification:rule:manage')
);

const categoryType = ref<'POLICE_DOMAIN' | 'RESOURCE_LIB' | 'ELEMENT_TAG'>('POLICE_DOMAIN');
const treeLoading = ref(false);
const categoryTree = ref<Api.GovernanceClassification.DataCategoryTreeNode[]>([]);
const selectedCat = ref<Api.GovernanceClassification.DataCategoryTreeNode | null>(null);
const rightTab = ref<'assets' | 'tags'>('assets');

const boundLoading = ref(false);
const boundTables = ref<Api.GovernanceClassification.AssetGradingLedgerItem[]>([]);
const boundPage = ref(1);
const boundPageSize = ref(15);
const boundTotal = ref(0);

// 分类编辑弹窗
const catModalVisible = ref(false);
const catSaving = ref(false);
const catForm = reactive<Api.GovernanceClassification.DataCategory>({
  categoryId: null,
  parentId: '0',
  categoryType: 'POLICE_DOMAIN',
  categoryCode: '',
  categoryName: '',
  defaultLevelId: null,
  defaultMaskStrategy: '',
  sortOrder: 10,
  enabled: '1',
  remark: ''
});

// 挂载表弹窗
const bindModalVisible = ref(false);
const bindSearching = ref(false);
const bindSubmitting = ref(false);
const bindTableOptions = ref<Array<{ label: string; value: string }>>([]);
const bindTableIds = ref<string[]>([]);
const bindInheritLevel = ref(true);

// 标签编辑弹窗
const tagModalVisible = ref(false);
const tagSaving = ref(false);
const tagForm = reactive<Api.GovernanceClassification.AssetTag>({
  tagId: null,
  tagName: '',
  tagCode: '',
  tagGroup: 'SECURITY',
  color: '#0284c7',
  remark: ''
});

const levelOptions = computed(() =>
  props.securityLevels
    .filter(lv => lv.enabled !== '0' && lv.levelId)
    .map(lv => ({ label: `${lv.levelCode} ${lv.levelName}`, value: String(lv.levelId) }))
);

const TAG_GROUP_LABEL: Record<string, string> = {
  SECURITY: '安全属性',
  GOVERNANCE: '合规治理',
  BUSINESS: '业务专题'
};

const tagGroupOptions = [
  { label: '安全属性', value: 'SECURITY' },
  { label: '合规治理', value: 'GOVERNANCE' },
  { label: '业务专题', value: 'BUSINESS' }
];

function toTreeOptions(nodes: Api.GovernanceClassification.DataCategoryTreeNode[]): TreeOption[] {
  return nodes.map(n => ({
    key: String(n.categoryId),
    label: n.categoryName,
    raw: n,
    children: n.children && n.children.length > 0 ? toTreeOptions(n.children) : undefined
  }));
}

const treeData = computed(() => toTreeOptions(categoryTree.value));

function renderTreeSuffix({ option }: { option: TreeOption }) {
  const raw = option.raw as Api.GovernanceClassification.DataCategoryTreeNode | undefined;
  if (!raw) return null;
  return h('div', { class: 'flex items-center gap-4px' }, [
    raw.defaultLevelCode
      ? h(
          'span',
          {
            class: 'rd-3px px-5px py-1px text-10px text-white font-600',
            style: { backgroundColor: raw.defaultLevelColor || '#64748b' }
          },
          raw.defaultLevelCode
        )
      : null,
    raw.boundTableCount > 0
      ? h(NTag, { size: 'tiny', bordered: false, type: 'default' }, { default: () => `${raw.boundTableCount}表` })
      : null
  ]);
}

async function loadTree() {
  treeLoading.value = true;
  try {
    const { data, error } = await fetchGetDataCategoryTree(categoryType.value);
    if (!error && data) {
      categoryTree.value = data;
      if (data.length > 0 && !selectedCat.value) {
        selectedCat.value = data[0];
        await loadBoundTables();
      }
    }
  } finally {
    treeLoading.value = false;
  }
}

async function loadBoundTables(resetPage = false) {
  if (resetPage) boundPage.value = 1;
  if (!selectedCat.value?.categoryId) {
    boundTables.value = [];
    boundTotal.value = 0;
    return;
  }
  boundLoading.value = true;
  try {
    const { data, error } = await fetchGetAssetGradingLedger({
      categoryId: selectedCat.value.categoryId,
      pageNum: boundPage.value,
      pageSize: boundPageSize.value
    });
    if (!error && data) {
      boundTables.value = data.rows || [];
      boundTotal.value = Number(data.total || 0);
    }
  } finally {
    boundLoading.value = false;
  }
}

function handleSelectTree(_keys: Array<string | number>, options: Array<TreeOption | null>) {
  const opt = options[0];
  if (opt?.raw) {
    selectedCat.value = opt.raw as Api.GovernanceClassification.DataCategoryTreeNode;
    loadBoundTables(true);
  }
}

function openAddCategory(parentId: CommonType.IdType = '0') {
  Object.assign(catForm, {
    categoryId: null,
    parentId: String(parentId),
    categoryType: categoryType.value,
    categoryCode: '',
    categoryName: '',
    defaultLevelId: null,
    defaultMaskStrategy: '',
    sortOrder: 10,
    enabled: '1',
    remark: ''
  });
  catModalVisible.value = true;
}

function openEditCategory(node: Api.GovernanceClassification.DataCategoryTreeNode) {
  Object.assign(catForm, {
    categoryId: String(node.categoryId),
    parentId: String(node.parentId ?? '0'),
    categoryType: node.categoryType,
    categoryCode: node.categoryCode,
    categoryName: node.categoryName,
    defaultLevelId: node.defaultLevelId ? String(node.defaultLevelId) : null,
    defaultMaskStrategy: node.defaultMaskStrategy || '',
    sortOrder: node.sortOrder ?? 10,
    enabled: node.enabled || '1',
    remark: node.remark || ''
  });
  catModalVisible.value = true;
}

async function saveCategory() {
  if (!catForm.categoryCode.trim() || !catForm.categoryName.trim()) {
    window.$message?.warning('分类编码与分类名称不能为空');
    return;
  }
  catSaving.value = true;
  try {
    const { error } = await fetchSaveDataCategory({ ...catForm });
    if (!error) {
      window.$message?.success('业务分类目录已保存');
      catModalVisible.value = false;
      await loadTree();
      emit('changed');
    }
  } finally {
    catSaving.value = false;
  }
}

async function deleteSelectedCategory() {
  if (!selectedCat.value?.categoryId) return;
  const { error } = await fetchDeleteDataCategory(selectedCat.value.categoryId);
  if (!error) {
    window.$message?.success('已删除该分类节点');
    selectedCat.value = null;
    await loadTree();
    emit('changed');
  }
}

async function searchBindTables(q: string) {
  if (!q.trim()) {
    bindTableOptions.value = [];
    return;
  }
  bindSearching.value = true;
  try {
    const { data, error } = await fetchSearchCatalogTables(q.trim(), null);
    if (!error && data) {
      bindTableOptions.value = data.map(item => ({
        label: `${item.label}${item.subLabel ? ` (${item.subLabel})` : ''}`,
        value: String(item.id)
      }));
    }
  } finally {
    bindSearching.value = false;
  }
}

async function submitBindTables() {
  if (!selectedCat.value?.categoryId || bindTableIds.value.length === 0) {
    window.$message?.warning('请至少选择一张资产表');
    return;
  }
  bindSubmitting.value = true;
  try {
    const { data, error } = await fetchBindTablesToCategory(
      selectedCat.value.categoryId,
      bindTableIds.value,
      bindInheritLevel.value
    );
    if (!error) {
      window.$message?.success(`已成功挂载 ${data ?? 0} 张资产表`);
      bindModalVisible.value = false;
      bindTableIds.value = [];
      await Promise.all([loadTree(), loadBoundTables()]);
      emit('changed');
    }
  } finally {
    bindSubmitting.value = false;
  }
}

// 标签管理
function openAddTag() {
  Object.assign(tagForm, {
    tagId: null,
    tagName: '',
    tagCode: '',
    tagGroup: 'SECURITY',
    color: '#0284c7',
    remark: ''
  });
  tagModalVisible.value = true;
}

function openEditTag(row: Api.GovernanceClassification.AssetTag) {
  Object.assign(tagForm, {
    tagId: row.tagId ? String(row.tagId) : null,
    tagName: row.tagName,
    tagCode: row.tagCode,
    tagGroup: row.tagGroup || 'SECURITY',
    color: row.color || '#0284c7',
    remark: row.remark || ''
  });
  tagModalVisible.value = true;
}

async function saveTag() {
  if (!tagForm.tagName.trim() || !tagForm.tagCode.trim()) {
    window.$message?.warning('标签名称与编码不能为空');
    return;
  }
  tagSaving.value = true;
  try {
    const { error } = await fetchSaveAssetTag({ ...tagForm });
    if (!error) {
      window.$message?.success('治理标签已保存');
      tagModalVisible.value = false;
      emit('changed');
    }
  } finally {
    tagSaving.value = false;
  }
}

async function handleDeleteTag(row: Api.GovernanceClassification.AssetTag) {
  if (!row.tagId) return;
  const { error } = await fetchDeleteAssetTag(row.tagId);
  if (!error) {
    window.$message?.success(`已删除标签「${row.tagName}」`);
    emit('changed');
  }
}

const boundColumns = computed<DataTableColumns<Api.GovernanceClassification.AssetGradingLedgerItem>>(() => [
  {
    key: 'tableName',
    title: '资产表',
    minWidth: 200,
    render: row => (
      <div>
        <div class="text-13px font-600 font-mono">{row.tableName}</div>
        <div class="text-11px text-slate-400">
          {row.dsName} {row.tableComment ? `· ${row.tableComment}` : ''}
        </div>
      </div>
    )
  },
  {
    key: 'levelName',
    title: '当前安全级别',
    width: 130,
    render: row => (
      <span
        class="inline-flex items-center rd-4px px-7px py-1px text-12px text-white font-600"
        style={{ backgroundColor: row.levelColor || '#94a3b8' }}
      >
        {row.levelCode ? `${row.levelCode} ${row.levelName}` : '未定级'}
      </span>
    )
  },
  {
    key: 'rowCount',
    title: '数据行数',
    width: 110,
    align: 'right',
    render: row => <span class="text-12px tabular-nums">{row.rowCount?.toLocaleString() ?? '-'}</span>
  },
  { key: 'gradingBasis', title: '定级依据', minWidth: 200, ellipsis: { tooltip: true } }
]);

const tagColumns = computed<DataTableColumns<Api.GovernanceClassification.AssetTag>>(() => [
  {
    key: 'tagName',
    title: '标签展示',
    width: 160,
    render: row => (
      <NTag
        size="small"
        bordered={false}
        style={{ backgroundColor: `${row.color || '#0284c7'}18`, color: row.color || '#0284c7' }}
      >
        {row.tagName}
      </NTag>
    )
  },
  { key: 'tagCode', title: '标签编码', width: 150 },
  {
    key: 'tagGroup',
    title: '所属分组',
    width: 110,
    render: row => (
      <NTag size="small" bordered={false}>
        {TAG_GROUP_LABEL[row.tagGroup || ''] || row.tagGroup || '—'}
      </NTag>
    )
  },
  { key: 'remark', title: '业务口径说明', minWidth: 200, ellipsis: { tooltip: true } },
  {
    key: 'operate',
    title: '操作',
    width: 120,
    align: 'center',
    render: row =>
      canManage.value ? (
        <div class="flex items-center justify-center gap-8px">
          <NButton text size="tiny" type="primary" onClick={() => openEditTag(row)}>
            编辑
          </NButton>
          <NPopconfirm onPositiveClick={() => handleDeleteTag(row)}>
            {{
              trigger: () => (
                <NButton text size="tiny" type="error">
                  删除
                </NButton>
              ),
              default: () => `确认删除标签「${row.tagName}」？`
            }}
          </NPopconfirm>
        </div>
      ) : (
        <span class="text-slate-400">-</span>
      )
  }
]);

watch(categoryType, () => {
  selectedCat.value = null;
  boundTables.value = [];
  loadTree();
});

watch(
  () => props.refreshTick,
  () => {
    loadTree();
    loadBoundTables();
  }
);

onMounted(() => {
  loadTree();
});
</script>

<template>
  <NGrid :cols="24" :x-gap="12" :y-gap="12" responsive="screen" item-responsive>
    <!-- 左侧：三视角多级业务分类目录树 -->
    <NGridItem span="24 l:9">
      <div class="flex-col-stretch gap-10px rd-8px border border-slate-200/80 p-12px dark:border-white/10">
        <div class="flex flex-wrap items-center justify-between gap-6px">
          <NRadioGroup v-model:value="categoryType" size="small">
            <NRadioButton value="POLICE_DOMAIN">业务条线</NRadioButton>
            <NRadioButton value="RESOURCE_LIB">资源库</NRadioButton>
            <NRadioButton value="ELEMENT_TAG">基础要素</NRadioButton>
          </NRadioGroup>
          <NButton v-if="canManage" size="tiny" type="primary" @click="openAddCategory('0')">+ 根分类</NButton>
        </div>

        <NSpin :show="treeLoading">
          <NTree
            block-line
            default-expand-all
            :data="treeData"
            :selected-keys="selectedCat ? [String(selectedCat.categoryId)] : []"
            :render-suffix="renderTreeSuffix"
            @update:selected-keys="handleSelectTree"
          />
        </NSpin>
      </div>
    </NGridItem>

    <!-- 右侧：选中类目详情、挂载表清单与治理标签库 -->
    <NGridItem span="24 l:15">
      <div class="flex-col-stretch gap-10px rd-8px border border-slate-200/80 p-12px dark:border-white/10">
        <div class="flex flex-wrap items-center justify-between gap-8px">
          <NRadioGroup v-model:value="rightTab" size="small">
            <NRadioButton value="assets">目录挂载资产</NRadioButton>
            <NRadioButton value="tags">治理标签库 ({{ tags.length }})</NRadioButton>
          </NRadioGroup>

          <div v-if="rightTab === 'assets' && selectedCat && canManage" class="flex items-center gap-6px">
            <NButton size="tiny" type="primary" secondary @click="bindModalVisible = true">挂载资产表</NButton>
            <NButton size="tiny" @click="openAddCategory(selectedCat.categoryId)">+ 子分类</NButton>
            <NButton size="tiny" @click="openEditCategory(selectedCat)">编辑目录</NButton>
            <NPopconfirm @positive-click="deleteSelectedCategory">
              <template #trigger>
                <NButton size="tiny" type="error" secondary>删除</NButton>
              </template>
              确认删除分类「{{ selectedCat.categoryName }}」？
            </NPopconfirm>
          </div>

          <NButton v-if="rightTab === 'tags' && canManage" size="tiny" type="primary" @click="openAddTag">
            + 新建标签
          </NButton>
        </div>

        <template v-if="rightTab === 'assets'">
          <div
            v-if="selectedCat"
            class="flex flex-wrap items-center justify-between gap-8px rd-6px bg-slate-50 px-10px py-8px text-12px dark:bg-white/5"
          >
            <div>
              <span class="font-600">{{ selectedCat.categoryName }}</span>
              <span class="ml-6px text-slate-400 font-mono">{{ selectedCat.categoryCode }}</span>
              <span v-if="selectedCat.remark" class="ml-8px text-slate-500">{{ selectedCat.remark }}</span>
            </div>
            <div class="flex items-center gap-6px">
              <span class="text-slate-400">默认级别：</span>
              <span
                v-if="selectedCat.defaultLevelCode"
                class="rd-4px px-6px py-1px text-11px text-white font-600"
                :style="{ backgroundColor: selectedCat.defaultLevelColor || '#64748b' }"
              >
                {{ selectedCat.defaultLevelCode }} {{ selectedCat.defaultLevelName }}
              </span>
              <span v-else class="text-slate-400">未绑定</span>
            </div>
          </div>

          <NDataTable
            size="small"
            striped
            :loading="boundLoading"
            :columns="boundColumns"
            :data="boundTables"
            :scroll-x="680"
            :row-key="r => String(r.tableId)"
          />
          <div v-if="boundTotal > 0" class="flex justify-end">
            <NPagination
              v-model:page="boundPage"
              v-model:page-size="boundPageSize"
              :item-count="boundTotal"
              :page-sizes="[15, 30, 50]"
              show-size-picker
              size="small"
              @update:page="() => loadBoundTables()"
              @update:page-size="() => loadBoundTables(true)"
            />
          </div>
        </template>

        <template v-else>
          <NDataTable
            size="small"
            striped
            :columns="tagColumns"
            :data="tags"
            :scroll-x="720"
            :row-key="r => String(r.tagId)"
          />
        </template>
      </div>
    </NGridItem>
  </NGrid>

  <!-- 分类节点弹窗 -->
  <NModal
    v-model:show="catModalVisible"
    preset="card"
    :title="catForm.categoryId ? '编辑业务分类' : '新增业务分类'"
    class="w-480px"
  >
    <NForm label-placement="left" :label-width="96" size="small">
      <NFormItem label="分类编码" required>
        <NInput v-model:value="catForm.categoryCode" placeholder="如 DOM_POP_NEW" />
      </NFormItem>
      <NFormItem label="分类名称" required>
        <NInput v-model:value="catForm.categoryName" placeholder="如 重点人员管控专题" />
      </NFormItem>
      <NFormItem label="默认安全级别">
        <NSelect
          v-model:value="catForm.defaultLevelId"
          :options="levelOptions"
          clearable
          placeholder="挂载资产表时自动继承该安全级别"
        />
      </NFormItem>
      <NFormItem label="默认脱敏策略">
        <NSelect
          v-model:value="catForm.defaultMaskStrategy"
          :options="maskStrategyOptions"
          clearable
          placeholder="可选：绑定默认脱敏策略"
        />
      </NFormItem>
      <NFormItem label="排序号">
        <NInputNumber v-model:value="catForm.sortOrder" :min="1" :max="999" class="w-full" />
      </NFormItem>
      <NFormItem label="口径说明">
        <NInput v-model:value="catForm.remark" type="textarea" :rows="2" />
      </NFormItem>
    </NForm>
    <template #footer>
      <div class="flex justify-end gap-8px">
        <NButton size="small" @click="catModalVisible = false">取消</NButton>
        <NButton size="small" type="primary" :loading="catSaving" @click="saveCategory">保存</NButton>
      </div>
    </template>
  </NModal>

  <!-- 挂载资产表弹窗 -->
  <NModal v-model:show="bindModalVisible" preset="card" title="批量挂载资产表至当前分类" class="w-500px">
    <NForm label-placement="left" :label-width="105" size="small">
      <NFormItem label="目标业务分类">
        <span class="font-600">{{ selectedCat?.categoryName }}</span>
      </NFormItem>
      <NFormItem label="搜索选择表">
        <NSelect
          v-model:value="bindTableIds"
          :options="bindTableOptions"
          :loading="bindSearching"
          multiple
          filterable
          remote
          clearable
          placeholder="输入表名关键词搜索并多选..."
          @search="searchBindTables"
        />
      </NFormItem>
      <NFormItem label="继承默认级别">
        <div class="flex items-center gap-8px">
          <NSwitch v-model:value="bindInheritLevel" />
          <span class="text-12px text-slate-400">未定级表自动赋予当前分类默认安全级别</span>
        </div>
      </NFormItem>
    </NForm>
    <template #footer>
      <div class="flex justify-end gap-8px">
        <NButton size="small" @click="bindModalVisible = false">取消</NButton>
        <NButton size="small" type="primary" :loading="bindSubmitting" @click="submitBindTables">确认挂载</NButton>
      </div>
    </template>
  </NModal>

  <!-- 标签弹窗 -->
  <NModal
    v-model:show="tagModalVisible"
    preset="card"
    :title="tagForm.tagId ? '编辑资产治理标签' : '新建资产治理标签'"
    class="w-440px"
  >
    <NForm label-placement="left" :label-width="86" size="small">
      <NFormItem label="标签名称" required>
        <NInput v-model:value="tagForm.tagName" placeholder="如 公民个人隐私" />
      </NFormItem>
      <NFormItem label="标签编码" required>
        <NInput v-model:value="tagForm.tagCode" placeholder="如 PRIVACY_PII" />
      </NFormItem>
      <NFormItem label="标签分组">
        <NSelect v-model:value="tagForm.tagGroup" :options="tagGroupOptions" />
      </NFormItem>
      <NFormItem label="展示颜色">
        <NColorPicker v-model:value="tagForm.color" :show-alpha="false" />
      </NFormItem>
      <NFormItem label="业务说明">
        <NInput v-model:value="tagForm.remark" type="textarea" :rows="2" />
      </NFormItem>
    </NForm>
    <template #footer>
      <div class="flex justify-end gap-8px">
        <NButton size="small" @click="tagModalVisible = false">取消</NButton>
        <NButton size="small" type="primary" :loading="tagSaving" @click="saveTag">保存</NButton>
      </div>
    </template>
  </NModal>
</template>
