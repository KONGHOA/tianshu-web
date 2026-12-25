<script setup lang="ts">
import { computed, h, onBeforeUnmount, onMounted, reactive, ref } from 'vue';
import { NButton, NPopconfirm, NSpace, NTag } from 'naive-ui';
import type { DataTableColumns } from 'naive-ui';
import {
  fetchDeleteStdPublicItem,
  fetchSaveStdPublicItem,
  fetchStdDataElements,
  fetchStdPublicItemPage,
  fetchStdQualifiers
} from '@/service/api/governance';
import { useAuth } from '@/hooks/business/auth';
import { MATCH_MODE_OPTIONS, SENSITIVITY_CATEGORY_LABEL_MAP } from '../components/std-constants';

defineOptions({ name: 'PublicItemPanel' });

const emit = defineEmits<{ (e: 'changed'): void }>();
const { hasAuth } = useAuth();
const canEditItem = computed(() => hasAuth(['governance:standard:add', 'governance:standard:edit']));
const canRemoveItem = computed(() => hasAuth('governance:standard:remove'));

const loading = ref(false);
const saving = ref(false);
const keyword = ref('');
const filterDeId = ref<CommonType.IdType | null>(null);
const pageNum = ref(1);
const pageSize = ref(20);
const total = ref(0);
const rows = ref<Api.GovernanceStandard.StdPublicItemVo[]>([]);
const dictsLoaded = ref(false);
const deList = ref<Api.GovernanceStandard.StdDataElement[]>([]);
const dqList = ref<Api.GovernanceStandard.StdQualifier[]>([]);

const modalShow = ref(false);
const form = reactive<{
  itemId: CommonType.IdType | null;
  deId: CommonType.IdType | null;
  dqIdsJson: CommonType.IdType[];
  synonymUsed: string;
  defaultNotNull: '0' | '1';
  defaultMulti: '0' | '1';
  multiSep: string;
  multiMaxLen: number | null;
  defaultQuery: '0' | '1';
  defaultSubscribe: '0' | '1';
  matchModesJson: string[];
  fieldCategoryCode: string;
  sensitivityCategoryCode: string;
  description: string;
  remark: string;
}>({
  itemId: null,
  deId: null,
  dqIdsJson: [],
  synonymUsed: '',
  defaultNotNull: '0',
  defaultMulti: '0',
  multiSep: ';',
  multiMaxLen: null,
  defaultQuery: '0',
  defaultSubscribe: '0',
  matchModesJson: ['01'],
  fieldCategoryCode: '',
  sensitivityCategoryCode: '',
  description: '',
  remark: ''
});

const deOptions = computed(() =>
  deList.value.map(de => ({
    label: `${de.internalId} · ${de.cnName} (${de.identifier})`,
    value: de.deId
  }))
);

const dqOptions = computed(() =>
  dqList.value.map(dq => ({
    label: `${dq.internalId} · ${dq.cnName} (${dq.identifier})`,
    value: dq.dqId
  }))
);

const selectedDe = computed(() => deList.value.find(d => String(d.deId) === String(form.deId)) || null);

const composedPreview = computed(() => {
  const de = selectedDe.value;
  if (!de) {
    return { itemName: '-', itemIdent: '-', signature: '-' };
  }
  const dqMap = new Map(dqList.value.map(q => [String(q.dqId), q]));
  const orderedDqs = form.dqIdsJson
    .map(id => dqMap.get(String(id)))
    .filter((q): q is Api.GovernanceStandard.StdQualifier => Boolean(q));
  const baseName = form.synonymUsed.trim() || de.cnName;
  const baseIdent = (de.identifier || '').toUpperCase();
  if (orderedDqs.length === 0) {
    return { itemName: baseName, itemIdent: baseIdent, signature: '(无限定词)' };
  }
  return {
    itemName: `${orderedDqs.map(q => q.cnName).join('_')}_${baseName}`,
    itemIdent: `${orderedDqs.map(q => q.identifier).join('_')}_${baseIdent}`,
    signature: orderedDqs.map(q => q.internalId).join('_')
  };
});

async function loadDicts() {
  if (dictsLoaded.value) return;
  const [deRes, dqRes] = await Promise.all([fetchStdDataElements(), fetchStdQualifiers()]);
  if (!deRes.error && deRes.data) deList.value = deRes.data;
  if (!dqRes.error && dqRes.data) dqList.value = dqRes.data;
  dictsLoaded.value = true;
}

async function reload() {
  loading.value = true;
  try {
    const res = await fetchStdPublicItemPage({
      keyword: keyword.value.trim() || undefined,
      deId: filterDeId.value || undefined,
      pageNum: pageNum.value,
      pageSize: pageSize.value
    });
    if (!res.error && res.data) {
      rows.value = res.data.rows || [];
      total.value = Number(res.data.total || 0);
    }
  } finally {
    loading.value = false;
  }
}

function handleSearch() {
  pageNum.value = 1;
  reload();
}

let keywordTimer: ReturnType<typeof setTimeout> | null = null;
function handleKeywordInput() {
  if (keywordTimer) clearTimeout(keywordTimer);
  keywordTimer = setTimeout(handleSearch, 280);
}
onBeforeUnmount(() => {
  if (keywordTimer) clearTimeout(keywordTimer);
});

function handlePageSizeChange(size: number) {
  pageSize.value = size;
  pageNum.value = 1;
  reload();
}

function resetForm() {
  form.itemId = null;
  form.deId = deList.value[0]?.deId ?? null;
  form.dqIdsJson = [];
  form.synonymUsed = '';
  form.defaultNotNull = '0';
  form.defaultMulti = '0';
  form.multiSep = ';';
  form.multiMaxLen = null;
  form.defaultQuery = '0';
  form.defaultSubscribe = '0';
  form.matchModesJson = ['01'];
  form.fieldCategoryCode = '';
  form.sensitivityCategoryCode = '';
  form.description = '';
  form.remark = '';
}

async function openCreate() {
  await loadDicts();
  resetForm();
  modalShow.value = true;
}

async function openEdit(vo: Api.GovernanceStandard.StdPublicItemVo) {
  await loadDicts();
  const it = vo.item;
  form.itemId = it.itemId;
  form.deId = it.deId;
  form.dqIdsJson = [...(it.dqIdsJson || [])];
  form.synonymUsed = it.synonymUsed || '';
  form.defaultNotNull = it.defaultNotNull || '0';
  form.defaultMulti = it.defaultMulti || '0';
  form.multiSep = it.multiSep || ';';
  form.multiMaxLen = it.multiMaxLen ?? null;
  form.defaultQuery = it.defaultQuery || '0';
  form.defaultSubscribe = it.defaultSubscribe || '0';
  form.matchModesJson = it.matchModesJson?.length ? [...it.matchModesJson] : ['01'];
  form.fieldCategoryCode = it.fieldCategoryCode || '';
  form.sensitivityCategoryCode = it.sensitivityCategoryCode || '';
  form.description = it.description || '';
  form.remark = it.remark || '';
  modalShow.value = true;
}

async function handleSave() {
  if (!form.deId) {
    window.$message?.warning('请选择基准标准数据元');
    return;
  }
  saving.value = true;
  try {
    const res = await fetchSaveStdPublicItem({
      itemId: form.itemId,
      deId: form.deId,
      dqIdsJson: form.dqIdsJson,
      synonymUsed: form.synonymUsed,
      defaultNotNull: form.defaultNotNull,
      defaultMulti: form.defaultMulti,
      multiSep: form.multiSep,
      multiMaxLen: form.multiMaxLen,
      defaultQuery: form.defaultQuery,
      defaultSubscribe: form.defaultSubscribe,
      matchModesJson: form.matchModesJson,
      fieldCategoryCode: form.fieldCategoryCode,
      sensitivityCategoryCode: form.sensitivityCategoryCode,
      description: form.description,
      remark: form.remark
    });
    if (!res.error) {
      window.$message?.success(form.itemId ? '公共数据项已更新' : '公共数据项已创建并自动编号');
      modalShow.value = false;
      await reload();
      emit('changed');
    }
  } finally {
    saving.value = false;
  }
}

async function handleDelete(itemId: CommonType.IdType) {
  const res = await fetchDeleteStdPublicItem(itemId);
  if (!res.error) {
    window.$message?.success('已删除公共数据项');
    await reload();
    emit('changed');
  }
}

const columns = computed<DataTableColumns<Api.GovernanceStandard.StdPublicItemVo>>(() => [
  {
    title: '序号',
    key: 'index',
    width: 56,
    align: 'center',
    render: (_r, rowIndex) =>
      h(
        'span',
        { class: 'dict-muted font-mono text-12px tabular-nums' },
        (pageNum.value - 1) * pageSize.value + rowIndex + 1
      )
  },
  {
    title: '项编码',
    key: 'itemCode',
    width: 112,
    render: r => h('span', { class: 'font-mono font-semibold text-primary' }, r.item.itemCode)
  },
  {
    title: '组成（限定词 + 数据元）',
    key: 'capsule',
    minWidth: 260,
    render: r =>
      h('div', { class: 'flex flex-col gap-4px' }, [
        h('div', { class: 'flex flex-wrap items-center gap-4px' }, [
          ...r.dqNames.map((n, idx) =>
            h(
              NTag,
              { size: 'tiny', type: 'info', bordered: false, key: idx },
              { default: () => `${r.dqInternalIds[idx] || ''} ${n}` }
            )
          ),
          h(
            NTag,
            { size: 'tiny', type: 'primary', bordered: false },
            { default: () => `${r.deInternalId || ''} ${r.deCnName || ''}` }
          )
        ]),
        h('div', { class: 'flex items-center gap-8px text-12px' }, [
          h('span', { class: 'font-semibold' }, r.item.itemName),
          h('span', { class: 'dict-muted font-mono' }, r.item.itemIdent)
        ])
      ])
  },
  {
    title: '类型 / 码表',
    key: 'type',
    width: 160,
    render: r =>
      h('div', { class: 'flex flex-col gap-2px text-12px' }, [
        h('span', { class: 'font-mono' }, `${r.dataType || '-'} / ${r.dataFormat || '-'}`),
        r.codeSetCode
          ? h(NTag, { size: 'tiny', type: 'success', bordered: false }, { default: () => r.codeSetCode })
          : null
      ])
  },
  {
    title: '检索与安全属性',
    key: 'attrs',
    width: 210,
    render: r =>
      h('div', { class: 'flex flex-wrap gap-4px' }, [
        r.item.defaultNotNull === '1'
          ? h(NTag, { size: 'tiny', type: 'warning', bordered: false }, { default: () => '非空' })
          : null,
        r.item.defaultMulti === '1'
          ? h(
              NTag,
              { size: 'tiny', type: 'info', bordered: false },
              { default: () => `多值(${r.item.multiSep || ';'})` }
            )
          : null,
        r.item.defaultQuery === '1'
          ? h(NTag, { size: 'tiny', type: 'primary', bordered: false }, { default: () => '可查' })
          : null,
        r.item.defaultSubscribe === '1'
          ? h(NTag, { size: 'tiny', type: 'primary', bordered: false }, { default: () => '可布控' })
          : null,
        r.item.sensitivityCategoryCode
          ? h(
              NTag,
              { size: 'tiny', type: 'error', bordered: false },
              {
                default: () =>
                  SENSITIVITY_CATEGORY_LABEL_MAP[r.item.sensitivityCategoryCode || ''] ||
                  `敏感:${r.item.sensitivityCategoryCode}`
              }
            )
          : null
      ])
  },
  {
    title: '模型引用',
    key: 'modelRefCount',
    width: 90,
    align: 'center',
    render: r => h('span', { class: 'tabular-nums text-12px' }, `${r.modelRefCount ?? 0} 次`)
  },
  ...(canEditItem.value || canRemoveItem.value
    ? [
        {
          title: '操作',
          key: 'actions',
          width: 140,
          render: (r: Api.GovernanceStandard.StdPublicItemVo) =>
            h(NSpace, { size: 6 }, () => [
              canEditItem.value
                ? h(
                    NButton,
                    { size: 'tiny', quaternary: true, type: 'primary', onClick: () => openEdit(r) },
                    { default: () => '编辑' }
                  )
                : null,
              canRemoveItem.value
                ? h(
                    NPopconfirm,
                    { onPositiveClick: () => handleDelete(r.item.itemId) },
                    {
                      trigger: () =>
                        h(NButton, { size: 'tiny', quaternary: true, type: 'error' }, { default: () => '删除' }),
                      default: () => '确认删除该公共数据项？已被逻辑模型引用的项将无法删除。'
                    }
                  )
                : null
            ])
        }
      ]
    : [])
]);

onMounted(async () => {
  await reload();
});

defineExpose({ reload, openCreate });
</script>

<template>
  <div class="flex-col-stretch gap-12px">
    <div class="dict-filter-bar flex flex-wrap items-center gap-8px">
      <NInput
        v-model:value="keyword"
        size="small"
        clearable
        placeholder="搜索项编码 / 中文名 / 标识符"
        class="!w-260px"
        @input="handleKeywordInput"
        @clear="handleSearch"
      >
        <template #prefix>
          <icon-carbon-search class="dict-muted text-14px" />
        </template>
      </NInput>
      <NSelect
        v-model:value="filterDeId"
        size="small"
        clearable
        filterable
        placeholder="按基准数据元筛选"
        :options="deOptions"
        class="!w-260px"
        @focus="loadDicts"
        @update:value="handleSearch"
      />
      <span class="dict-muted ml-auto text-12px tabular-nums">共 {{ total }} 项</span>
    </div>

    <div class="dict-table-wrap">
      <NDataTable
        size="small"
        striped
        :bordered="false"
        :loading="loading"
        :columns="columns"
        :data="rows"
        :row-key="r => r.item.itemId"
        :scroll-x="960"
      />
    </div>

    <div v-if="total > 0" class="dict-muted flex flex-wrap items-center justify-between gap-8px text-12px">
      <span>
        显示第
        <b class="mx-2px text-slate-700 tabular-nums dark:text-slate-200">{{ (pageNum - 1) * pageSize + 1 }}</b>
        -
        <b class="mx-2px text-slate-700 tabular-nums dark:text-slate-200">{{ Math.min(pageNum * pageSize, total) }}</b>
        条，共
        <b class="mx-2px text-slate-700 tabular-nums dark:text-slate-200">{{ total }}</b>
        条公共数据项
      </span>
      <NPagination
        v-model:page="pageNum"
        v-model:page-size="pageSize"
        :item-count="total"
        :page-sizes="[20, 50, 100]"
        show-size-picker
        show-quick-jumper
        size="small"
        @update:page="reload"
        @update:page-size="handlePageSizeChange"
      />
    </div>

    <NModal
      v-model:show="modalShow"
      preset="card"
      :title="form.itemId ? '编辑公共数据项' : '新建公共数据项'"
      class="!w-720px"
    >
      <div class="dict-modal-group mb-14px !pb-12px">
        <div class="dict-muted text-12px">组装预览</div>
        <div class="mt-6px flex flex-wrap items-center gap-10px">
          <span class="text-15px text-primary font-semibold">{{ composedPreview.itemName }}</span>
          <span class="dict-count-pill font-mono">{{ composedPreview.itemIdent }}</span>
          <span class="dict-muted font-mono text-12px">签名 {{ composedPreview.signature }}</span>
        </div>
      </div>

      <NForm label-placement="top" size="small">
        <div class="grid grid-cols-1 gap-x-12px md:grid-cols-2">
          <NFormItem label="基准数据元" required>
            <NSelect v-model:value="form.deId" filterable :options="deOptions" placeholder="选择基准数据元" />
          </NFormItem>
          <NFormItem label="限定词（按选择顺序拼接）">
            <NSelect
              v-model:value="form.dqIdsJson"
              multiple
              filterable
              clearable
              :options="dqOptions"
              placeholder="可选：如 户籍 / 居住 / 嫌疑人"
            />
          </NFormItem>
          <NFormItem label="选用同义词（留空使用正式中文名）">
            <NInput v-model:value="form.synonymUsed" placeholder="如：身份证号" />
          </NFormItem>
          <NFormItem label="匹配方式">
            <NSelect v-model:value="form.matchModesJson" multiple :options="MATCH_MODE_OPTIONS" />
          </NFormItem>
          <NFormItem label="字段安全分类代码（留空继承数据元）">
            <NInput v-model:value="form.fieldCategoryCode" placeholder="01~16, 99（留空自动继承）" />
          </NFormItem>
          <NFormItem label="字段敏感度级别代码（留空继承数据元）">
            <NInput v-model:value="form.sensitivityCategoryCode" placeholder="01~08（留空自动继承）" />
          </NFormItem>
        </div>

        <div class="mb-10px flex flex-wrap items-center gap-16px">
          <NCheckbox
            :checked="form.defaultNotNull === '1'"
            @update:checked="v => (form.defaultNotNull = v ? '1' : '0')"
          >
            默认非空
          </NCheckbox>
          <NCheckbox :checked="form.defaultMulti === '1'" @update:checked="v => (form.defaultMulti = v ? '1' : '0')">
            默认多值项
          </NCheckbox>
          <NCheckbox :checked="form.defaultQuery === '1'" @update:checked="v => (form.defaultQuery = v ? '1' : '0')">
            默认作为查询条件
          </NCheckbox>
          <NCheckbox
            :checked="form.defaultSubscribe === '1'"
            @update:checked="v => (form.defaultSubscribe = v ? '1' : '0')"
          >
            默认支持布控订阅
          </NCheckbox>
        </div>

        <div v-if="form.defaultMulti === '1'" class="grid grid-cols-2 gap-12px">
          <NFormItem label="多值分隔符">
            <NInput v-model:value="form.multiSep" placeholder="默认 ;" />
          </NFormItem>
          <NFormItem label="多值组合最大长度">
            <NInputNumber v-model:value="form.multiMaxLen" :min="1" class="w-full" />
          </NFormItem>
        </div>

        <NFormItem label="业务口径说明">
          <NInput
            v-model:value="form.description"
            type="textarea"
            :rows="2"
            placeholder="说明该公共数据项的业务使用口径"
          />
        </NFormItem>
      </NForm>

      <template #footer>
        <div class="flex justify-end gap-8px">
          <NButton size="small" @click="modalShow = false">取消</NButton>
          <NButton size="small" type="primary" :loading="saving" @click="handleSave">保存</NButton>
        </div>
      </template>
    </NModal>
  </div>
</template>
