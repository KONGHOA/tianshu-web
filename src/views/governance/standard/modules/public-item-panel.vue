<script setup lang="ts">
import { computed, h, onMounted, reactive, ref } from 'vue';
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
        { class: 'font-mono text-12px text-slate-400 tabular-nums' },
        (pageNum.value - 1) * pageSize.value + rowIndex + 1
      )
  },
  {
    title: '项编码 (DI)',
    key: 'itemCode',
    width: 112,
    render: r => h('span', { class: 'font-mono font-semibold text-primary' }, r.item.itemCode)
  },
  {
    title: 'GA/T 1053 胶囊组合（限定词链 + 数据元）',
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
          h('span', { class: 'font-mono text-slate-500' }, r.item.itemIdent)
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
    title: '230 / 231 属性',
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
    render: r => h(NTag, { size: 'small', bordered: false }, { default: () => `${r.modelRefCount ?? 0} 次` })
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
                    { size: 'tiny', secondary: true, type: 'primary', onClick: () => openEdit(r) },
                    { default: () => '编辑' }
                  )
                : null,
              canRemoveItem.value
                ? h(
                    NPopconfirm,
                    { onPositiveClick: () => handleDelete(r.item.itemId) },
                    {
                      trigger: () =>
                        h(NButton, { size: 'tiny', secondary: true, type: 'error' }, { default: () => '删除' }),
                      default: () => '确认删除该公共数据项？（若已被逻辑模型引用将自动安全阻断）'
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
    <div class="flex flex-wrap items-center justify-between gap-8px">
      <div class="flex flex-wrap items-center gap-8px">
        <NInput
          v-model:value="keyword"
          size="small"
          clearable
          placeholder="搜索项编码 / 中文名 / 标识符..."
          class="!w-240px"
          @keyup.enter="handleSearch"
          @clear="handleSearch"
        />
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
        <NButton size="small" secondary @click="handleSearch">查询</NButton>
      </div>
      <NButton v-if="canEditItem" size="small" type="primary" @click="openCreate">+ 胶囊组装公共数据项</NButton>
    </div>

    <NDataTable
      size="small"
      striped
      :loading="loading"
      :columns="columns"
      :data="rows"
      :row-key="r => r.item.itemId"
      :scroll-x="960"
    />

    <div v-if="total > 0" class="flex flex-wrap items-center justify-between gap-8px text-12px text-slate-500">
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
      :title="form.itemId ? '编辑公共数据项' : '胶囊组装公共数据项'"
      class="!w-720px"
    >
      <div class="mb-12px rounded-8px bg-slate-50 p-10px dark:bg-slate-800/60">
        <div class="text-11px text-slate-500">GA/T 1053 实时拼装预览（防重签名自动校验）：</div>
        <div class="mt-4px flex flex-wrap items-center gap-10px">
          <span class="font-semibold text-14px text-primary">{{ composedPreview.itemName }}</span>
          <NTag size="small" type="info" bordered>{{ composedPreview.itemIdent }}</NTag>
          <span class="font-mono text-11px text-slate-400">签名: {{ composedPreview.signature }}</span>
        </div>
      </div>

      <NForm label-placement="top" size="small">
        <div class="grid grid-cols-1 gap-x-12px md:grid-cols-2">
          <NFormItem label="基准标准数据元 (DE)" required>
            <NSelect v-model:value="form.deId" filterable :options="deOptions" placeholder="选择基准标准数据元" />
          </NFormItem>
          <NFormItem label="有序限定词链 (DQ，按选择先后顺序拼接)">
            <NSelect
              v-model:value="form.dqIdsJson"
              multiple
              filterable
              clearable
              :options="dqOptions"
              placeholder="可选：如 户籍 / 居住 / 嫌疑人"
            />
          </NFormItem>
          <NFormItem label="选用数据元同义词（可选，留空用正式中文名）">
            <NInput v-model:value="form.synonymUsed" placeholder="如：身份证号" />
          </NFormItem>
          <NFormItem label="GA/DSJ 230 匹配方式 (PPFS)">
            <NSelect v-model:value="form.matchModesJson" multiple :options="MATCH_MODE_OPTIONS" />
          </NFormItem>
          <NFormItem label="GA/DSJ 231 字段分类代码（留空继承 DE）">
            <NInput v-model:value="form.fieldCategoryCode" placeholder="01~16, 99（留空自动继承DE）" />
          </NFormItem>
          <NFormItem label="GA/DSJ 231 敏感度分类代码（留空继承 DE）">
            <NInput v-model:value="form.sensitivityCategoryCode" placeholder="01~08（留空自动继承DE）" />
          </NFormItem>
        </div>

        <div class="mb-10px flex flex-wrap items-center gap-16px">
          <NCheckbox
            :checked="form.defaultNotNull === '1'"
            @update:checked="v => (form.defaultNotNull = v ? '1' : '0')"
          >
            默认非空 (NOT NULL)
          </NCheckbox>
          <NCheckbox :checked="form.defaultMulti === '1'" @update:checked="v => (form.defaultMulti = v ? '1' : '0')">
            默认多值项
          </NCheckbox>
          <NCheckbox :checked="form.defaultQuery === '1'" @update:checked="v => (form.defaultQuery = v ? '1' : '0')">
            默认查询条件 (SFCXTJ)
          </NCheckbox>
          <NCheckbox
            :checked="form.defaultSubscribe === '1'"
            @update:checked="v => (form.defaultSubscribe = v ? '1' : '0')"
          >
            默认布控订阅 (SFDYTJ)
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
          <NButton size="small" type="primary" :loading="saving" @click="handleSave">保存公共数据项</NButton>
        </div>
      </template>
    </NModal>
  </div>
</template>
