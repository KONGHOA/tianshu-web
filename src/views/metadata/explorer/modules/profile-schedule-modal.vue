<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue';
import { fetchGetTableProfileTask, fetchSaveTableProfileTask } from '@/service/api/metadata';

defineOptions({ name: 'ProfileScheduleModal' });

interface Props {
  tableDetail: Api.Metadata.MetaTableDetail;
}

const props = defineProps<Props>();

const emit = defineEmits<{
  (e: 'saved'): void;
}>();

const visible = defineModel<boolean>('visible', { default: false });

const loading = ref(false);
const saving = ref(false);
const taskMeta = ref<Api.Metadata.ProfileTask | null>(null);

const form = reactive({
  taskName: '',
  cronExpr: '0 0 2 * * ?',
  enabled: '0' as '0' | '1',
  includeColumnIds: [] as string[],
  enablePartition: false,
  filterCol: null as string | null,
  filterOp: 'EQ' as Api.Metadata.FilterOperator,
  filterVal: '',
  filterValEnd: '',
  remark: ''
});

const cronPresets = [
  { label: '每日凌晨 2 点', expr: '0 0 2 * * ?' },
  { label: '每日凌晨 4 点', expr: '0 0 4 * * ?' },
  { label: '每周一凌晨 2 点', expr: '0 0 2 ? * MON' },
  { label: '每 6 小时', expr: '0 0 0/6 * * ?' }
];

const operatorOptions = [
  { label: '等于 (=)', value: 'EQ' },
  { label: '大于等于 (>=)', value: 'GTE' },
  { label: '小于等于 (<=)', value: 'LTE' },
  { label: '区间 (BETWEEN)', value: 'BETWEEN' },
  { label: '模糊 (LIKE)', value: 'LIKE' },
  { label: '多值 (IN)', value: 'IN' }
];

const colIdOptions = computed(() =>
  (props.tableDetail.columns || []).map(c => ({
    label: c.displayComment ? `${c.displayComment} (${c.columnName})` : c.columnName,
    value: String(c.columnId)
  }))
);

const colNameOptions = computed(() =>
  (props.tableDetail.columns || []).map(c => ({
    label: c.displayComment ? `${c.displayComment} (${c.columnName})` : `${c.columnName} (${c.dataType})`,
    value: c.columnName
  }))
);

async function loadTask() {
  if (!props.tableDetail?.tableId) return;
  loading.value = true;
  try {
    const { data, error } = await fetchGetTableProfileTask(props.tableDetail.tableId);
    if (!error && data) {
      taskMeta.value = data;
      form.taskName = data.taskName || `${props.tableDetail.tableName}_定时全表探查`;
      form.cronExpr = data.cronExpr || '0 0 2 * * ?';
      form.enabled = data.enabled === '1' ? '1' : '0';
      form.includeColumnIds = (data.includeColumnIds || []).map(id => String(id));
      form.remark = data.remark || '';

      if (data.partitionFilter?.columnName) {
        form.enablePartition = true;
        form.filterCol = data.partitionFilter.columnName;
        form.filterOp = data.partitionFilter.operator || 'EQ';
        form.filterVal = data.partitionFilter.value || '';
        form.filterValEnd = data.partitionFilter.valueEnd || '';
      } else {
        form.enablePartition = false;
        form.filterCol = null;
        form.filterOp = 'EQ';
        form.filterVal = '';
        form.filterValEnd = '';
      }
    }
  } finally {
    loading.value = false;
  }
}

async function handleSave() {
  if (form.enabled === '1' && !form.cronExpr.trim()) {
    window.$message?.warning('启用定时探查时 Cron 表达式不能为空');
    return;
  }
  saving.value = true;
  try {
    const partitionFilter: Api.Metadata.PartitionFilterParams | null =
      form.enablePartition && form.filterCol && form.filterVal.trim()
        ? {
            columnName: form.filterCol,
            operator: form.filterOp,
            value: form.filterVal.trim(),
            valueEnd: form.filterOp === 'BETWEEN' ? form.filterValEnd.trim() : null
          }
        : null;

    const { data, error } = await fetchSaveTableProfileTask({
      tableId: props.tableDetail.tableId,
      taskName: form.taskName.trim(),
      cronExpr: form.cronExpr.trim(),
      enabled: form.enabled,
      includeColumnIds: form.includeColumnIds.length > 0 ? form.includeColumnIds : null,
      partitionFilter,
      remark: form.remark.trim()
    });
    if (!error && data) {
      taskMeta.value = data;
      window.$message?.success(form.enabled === '1' ? '定时全表探查已启用并刷新调度' : '定时探查配置已保存');
      visible.value = false;
      emit('saved');
    }
  } finally {
    saving.value = false;
  }
}

watch(visible, show => {
  if (show) {
    loadTask();
  }
});
</script>

<template>
  <NModal v-model:show="visible" preset="card" :title="`定时全表探查配置 — ${tableDetail.tableName}`" class="w-600px">
    <NSpin :show="loading">
      <div class="flex-col-stretch gap-12px">
        <NForm label-placement="left" :label-width="96" size="small">
          <NFormItem label="启用定时调度">
            <div class="flex items-center gap-10px">
              <NSwitch v-model:value="form.enabled" checked-value="1" unchecked-value="0" />
              <span class="text-12px text-slate-400">
                调度器模式：{{ taskMeta?.schedulerMode === 'SNAILJOB' ? '分布式集群调度' : '内置单机调度' }}
                <template v-if="taskMeta?.nextRunTime">· 下次触发 {{ taskMeta.nextRunTime }}</template>
              </span>
            </div>
          </NFormItem>

          <NFormItem label="任务名称">
            <NInput v-model:value="form.taskName" placeholder="如 t_ry_jbxx_定时全表探查" />
          </NFormItem>

          <NFormItem label="Cron 表达式">
            <div class="w-full flex flex-col gap-6px">
              <NInput v-model:value="form.cronExpr" placeholder="Spring 6 位 Cron，如 0 0 2 * * ?" class="font-mono" />
              <div class="flex flex-wrap items-center gap-6px">
                <NButton
                  v-for="preset in cronPresets"
                  :key="preset.expr"
                  size="tiny"
                  secondary
                  @click="form.cronExpr = preset.expr"
                >
                  {{ preset.label }}
                </NButton>
              </div>
            </div>
          </NFormItem>

          <NFormItem label="指定探查列">
            <NSelect
              v-model:value="form.includeColumnIds"
              multiple
              filterable
              clearable
              max-tag-count="responsive"
              :options="colIdOptions"
              placeholder="留空默认探查全部活跃列"
            />
          </NFormItem>

          <NFormItem label="分区裁剪条件">
            <div class="w-full flex flex-col gap-8px">
              <NSwitch v-model:value="form.enablePartition" />
              <div
                v-if="form.enablePartition"
                class="flex flex-wrap items-center gap-6px rd-8px border border-slate-200/80 bg-slate-50/80 p-8px dark:border-white/10 dark:bg-white/4"
              >
                <NSelect
                  v-model:value="form.filterCol"
                  size="small"
                  clearable
                  filterable
                  :options="colNameOptions"
                  placeholder="选择分区列"
                  class="w-170px"
                />
                <NSelect v-model:value="form.filterOp" size="small" :options="operatorOptions" class="w-125px" />
                <NInput v-model:value="form.filterVal" size="small" placeholder="条件值" class="w-135px" />
                <NInput
                  v-if="form.filterOp === 'BETWEEN'"
                  v-model:value="form.filterValEnd"
                  size="small"
                  placeholder="结束值"
                  class="w-135px"
                />
              </div>
            </div>
          </NFormItem>

          <NFormItem label="备注说明">
            <NInput v-model:value="form.remark" type="textarea" :rows="2" placeholder="可选填写调度业务说明" />
          </NFormItem>
        </NForm>

        <div class="flex items-center justify-end gap-8px">
          <NButton size="small" @click="visible = false">取消</NButton>
          <NButton size="small" type="primary" :loading="saving" @click="handleSave">保存配置</NButton>
        </div>
      </div>
    </NSpin>
  </NModal>
</template>
