<script setup lang="tsx">
import { computed, ref, watch } from 'vue';
import { NButton, NPopover, NTag } from 'naive-ui';
import type { DataTableColumns } from 'naive-ui';
import { fetchCancelProfileExecution, fetchGetProfileExecutions } from '@/service/api/metadata';
import { useAuth } from '@/hooks/business/auth';
import DictTag from '@/components/custom/dict-tag.vue';
import { formatCount } from '../utils';

defineOptions({ name: 'ProfileHistoryDrawer' });

interface Props {
  tableId: CommonType.IdType;
  tableName: string;
}

const props = defineProps<Props>();

const emit = defineEmits<{
  (e: 'cancelled'): void;
}>();

const visible = defineModel<boolean>('visible', { default: false });

const { hasAuth } = useAuth();

const loading = ref(false);
const rows = ref<Api.Metadata.ProfileExecution[]>([]);
const total = ref(0);
const pageNum = ref(1);
const pageSize = ref(15);

async function loadHistory(resetPage = false) {
  if (!props.tableId) return;
  if (resetPage) pageNum.value = 1;
  loading.value = true;
  try {
    const { data, error } = await fetchGetProfileExecutions({
      tableId: props.tableId,
      pageNum: pageNum.value,
      pageSize: pageSize.value
    });
    if (!error && data) {
      rows.value = data.rows || [];
      total.value = Number(data.total || 0);
    }
  } finally {
    loading.value = false;
  }
}

async function handleCancel(execId: CommonType.IdType) {
  const { error } = await fetchCancelProfileExecution(execId);
  if (!error) {
    window.$message?.warning('已请求中止该探查任务');
    await loadHistory(false);
    emit('cancelled');
  }
}

const columns = computed<DataTableColumns<Api.Metadata.ProfileExecution>>(() => [
  {
    key: 'triggerType',
    title: '触发方式',
    width: 84,
    align: 'center',
    render: row => (
      <NTag size="small" bordered={false} type={row.triggerType === 'SCHEDULE' ? 'info' : 'default'}>
        {row.triggerType === 'SCHEDULE' ? '定时' : '手动'}
      </NTag>
    )
  },
  {
    key: 'scope',
    title: '探查范围',
    width: 112,
    align: 'center',
    render: row => (
      <NTag size="small" bordered={false} type={row.samplePolicy === 'PARTITION' ? 'info' : 'primary'}>
        {row.samplePolicy === 'PARTITION' ? '分区裁剪' : '全表扫描'}
      </NTag>
    )
  },
  {
    key: 'status',
    title: '状态',
    width: 92,
    align: 'center',
    render: row => <DictTag size="small" value={row.status} dictCode="meta_profile_status" />
  },
  {
    key: 'scannedRows',
    title: '探查行数 / 列数',
    width: 130,
    align: 'right',
    render: row => (
      <span class="text-12px font-mono tabular-nums">
        {formatCount(row.scannedRows)} 行 · {row.totalColumns} 列
      </span>
    )
  },
  {
    key: 'qualityScore',
    title: '平均填充率',
    width: 96,
    align: 'right',
    render: row => (
      <span class="text-12.5px text-primary font-600 font-mono tabular-nums">
        {row.status === 'SUCCESS' && row.scannedRows > 0 && row.qualityScore !== undefined && row.qualityScore !== null
          ? `${row.qualityScore}%`
          : '-'}
      </span>
    )
  },
  {
    key: 'durationMs',
    title: '耗时',
    width: 88,
    align: 'right',
    render: row => (
      <span class="text-12px text-slate-500 font-mono tabular-nums">
        {row.durationMs !== undefined && row.durationMs !== null ? `${row.durationMs} ms` : '-'}
      </span>
    )
  },
  {
    key: 'startTime',
    title: '开始时间',
    width: 162,
    render: row => <span class="text-12px text-slate-500 tabular-nums">{row.startTime || row.createTime || '-'}</span>
  },
  {
    key: 'operate',
    title: '操作 / 说明',
    width: 110,
    align: 'center',
    fixed: 'right',
    render: row => {
      if ((row.status === 'QUEUED' || row.status === 'RUNNING') && hasAuth('metadata:profile:execute')) {
        return (
          <NButton text size="tiny" type="error" onClick={() => handleCancel(row.execId)}>
            中止
          </NButton>
        );
      }
      if (row.errorMessage) {
        return (
          <NPopover trigger="hover" placement="left">
            {{
              trigger: () => (
                <NButton text size="tiny" type={row.status === 'FAILED' ? 'error' : 'warning'}>
                  查看详情
                </NButton>
              ),
              default: () => <div class="max-w-320px break-all text-12px">{row.errorMessage}</div>
            }}
          </NPopover>
        );
      }
      return <span class="text-slate-400">-</span>;
    }
  }
]);

watch(visible, show => {
  if (show) {
    loadHistory(true);
  }
});
</script>

<template>
  <NDrawer v-model:show="visible" :width="860" display-directive="show">
    <NDrawerContent :title="`探查执行历史 — ${tableName}`" closable body-content-class="flex-col-stretch gap-12px">
      <div class="flex items-center justify-between">
        <span class="text-12px text-slate-500">共 {{ total }} 条历史执行记录</span>
        <NButton size="tiny" quaternary :loading="loading" @click="loadHistory(false)">刷新</NButton>
      </div>

      <NDataTable
        size="small"
        striped
        :loading="loading"
        :columns="columns"
        :data="rows"
        :row-key="r => r.execId"
        :scroll-x="820"
      />

      <div class="flex justify-end">
        <NPagination
          v-model:page="pageNum"
          v-model:page-size="pageSize"
          :item-count="total"
          size="small"
          show-size-picker
          :page-sizes="[15, 30, 50]"
          @update:page="loadHistory(false)"
          @update:page-size="loadHistory(true)"
        />
      </div>
    </NDrawerContent>
  </NDrawer>
</template>
