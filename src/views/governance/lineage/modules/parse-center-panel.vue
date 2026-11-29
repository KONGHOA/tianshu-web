<script setup lang="ts">
import { computed, h, onMounted, reactive, ref } from 'vue';
import { type DataTableColumns, NTag, type SelectOption } from 'naive-ui';
import { fetchTreeDatasources } from '@/service/api/metadata';
import { fetchPageLineageParseJobs, fetchParseLineageViews } from '@/service/api/governance';
import { useAuth } from '@/hooks/business/auth';
import LineageSqlParseModal from '../components/lineage-sql-parse-modal.vue';

defineOptions({ name: 'ParseCenterPanel' });

const emit = defineEmits<{
  (e: 'parsed'): void;
}>();

const { hasAuth } = useAuth();
const canParse = computed(() => hasAuth('governance:lineage:parse'));

const dsOptions = ref<SelectOption[]>([]);
const selectedViewDsId = ref<CommonType.IdType | null>(null);
const parsingViews = ref(false);
const sqlModalShow = ref(false);
const openLineageGuideShow = ref(false);

const jobsLoading = ref(false);
const jobs = ref<Api.Governance.LineageParseJob[]>([]);
const total = ref(0);
const page = reactive({ pageNum: 1, pageSize: 12 });

const OPENLINEAGE_SAMPLE = `{
  "eventType": "COMPLETE",
  "eventTime": "2026-11-29T12:00:00Z",
  "job": {
    "namespace": "dolphinscheduler-prod",
    "name": "dwd_syrk_wide_daily",
    "facets": {
      "sql": { "query": "INSERT INTO dwd_syrk_wide SELECT gmsfhm, xm FROM ods_rk_jbxx" }
    }
  },
  "inputs": [
    { "namespace": "postgresql://10.0.0.10:5432/tianshu", "name": "public.ods_rk_jbxx" }
  ],
  "outputs": [
    {
      "namespace": "postgresql://10.0.0.10:5432/tianshu",
      "name": "public.dwd_syrk_wide",
      "facets": {
        "columnLineage": {
          "fields": {
            "sfzh": {
              "inputFields": [
                { "namespace": "postgresql://10.0.0.10:5432/tianshu", "name": "public.ods_rk_jbxx", "field": "gmsfhm" }
              ]
            }
          }
        }
      }
    }
  ]
}`;

async function loadDatasources() {
  const { data, error } = await fetchTreeDatasources();
  if (!error && data) {
    dsOptions.value = data.map(d => ({ label: d.label, value: d.id }));
  }
}

async function loadJobs() {
  jobsLoading.value = true;
  try {
    const { data, error } = await fetchPageLineageParseJobs({
      pageNum: page.pageNum,
      pageSize: page.pageSize
    });
    if (!error && data) {
      jobs.value = data.rows || [];
      total.value = Number(data.total || 0);
    }
  } finally {
    jobsLoading.value = false;
  }
}

async function handleBatchParseViews() {
  parsingViews.value = true;
  try {
    const { data, error } = await fetchParseLineageViews({
      dsId: selectedViewDsId.value || undefined
    });
    if (!error && data) {
      window.$message?.success(
        `批量视图解析完成：成功 ${data.parsedStatements}/${data.totalStatements} 个视图，写入表边 ${data.tableEdgesCreated} 条、列映射 ${data.columnEdgesCreated} 条`
      );
      await loadJobs();
      emit('parsed');
    }
  } finally {
    parsingViews.value = false;
  }
}

async function copyOpenLineagePayload() {
  try {
    await navigator.clipboard.writeText(OPENLINEAGE_SAMPLE);
    window.$message?.success('已复制 OpenLineage 标准 JSON 报文模板');
  } catch {
    window.$message?.warning('浏览器剪贴板受限，请手动选中复制');
  }
}

function jobTypeLabel(type: string) {
  const map: Record<string, string> = {
    VIEW_DDL_BATCH: '批量视图 DDL 解析',
    SQL_ADHOC: '在线 SQL 解析',
    OPENLINEAGE_PUSH: 'OpenLineage 推送',
    DS_SYNC: 'DolphinScheduler 同步'
  };
  return map[type] || type;
}

function jobStatusTag(status: string) {
  if (status === 'SUCCESS') return { label: '成功', type: 'success' as const };
  if (status === 'PARTIAL') return { label: '部分成功', type: 'warning' as const };
  if (status === 'RUNNING') return { label: '执行中', type: 'info' as const };
  return { label: '失败', type: 'error' as const };
}

const columns = computed<DataTableColumns<Api.Governance.LineageParseJob>>(() => [
  {
    title: '解析任务类型',
    key: 'jobType',
    width: 165,
    render: row =>
      h(NTag, { size: 'small', bordered: false, type: 'info' }, { default: () => jobTypeLabel(row.jobType) })
  },
  {
    title: '数据源 / 方言',
    key: 'dsName',
    width: 170,
    ellipsis: { tooltip: true },
    render: row =>
      h('div', { class: 'flex flex-col text-12px' }, [
        h('span', {}, row.dsName || '全域 / 未限定'),
        row.dialect ? h('span', { class: 'text-11px text-slate-400 font-mono' }, row.dialect) : null
      ])
  },
  {
    title: '语句统计 (成功/总数)',
    key: 'parsedStatements',
    width: 145,
    render: row =>
      h(
        'span',
        { class: 'font-mono text-12px' },
        `${row.parsedStatements} / ${row.totalStatements}（失败 ${row.failedStatements}）`
      )
  },
  {
    title: '产出规模',
    key: 'tableEdgesCreated',
    width: 155,
    render: row =>
      h('div', { class: 'flex items-center gap-6px font-mono text-12px' }, [
        h(NTag, { size: 'tiny', bordered: false, type: 'success' }, { default: () => `表边 ${row.tableEdgesCreated}` }),
        h(NTag, { size: 'tiny', bordered: false, type: 'primary' }, { default: () => `列 ${row.columnEdgesCreated}` })
      ])
  },
  {
    title: '耗时',
    key: 'durationMs',
    width: 90,
    render: row =>
      h('span', { class: 'font-mono text-12px text-slate-500' }, row.durationMs != null ? `${row.durationMs} ms` : '-')
  },
  {
    title: '执行状态',
    key: 'status',
    width: 96,
    render: row => {
      const s = jobStatusTag(row.status);
      return h(NTag, { size: 'small', bordered: false, type: s.type }, { default: () => s.label });
    }
  },
  {
    title: '执行时间 / 备注',
    key: 'startTime',
    minWidth: 210,
    ellipsis: { tooltip: true },
    render: row =>
      h('div', { class: 'flex flex-col gap-2px text-11.5px' }, [
        h('span', { class: 'font-mono text-slate-500' }, row.startTime || row.createTime || '-'),
        row.errorMessage ? h('span', { class: 'truncate text-rose-500' }, row.errorMessage) : null
      ])
  }
]);

onMounted(() => {
  loadDatasources();
  loadJobs();
});

defineExpose({ reload: loadJobs });
</script>

<template>
  <div class="flex flex-col gap-14px">
    <!-- 三大自动化血缘采集入口卡片 -->
    <div class="grid grid-cols-1 gap-12px lg:grid-cols-3">
      <!-- 卡片 1：批量视图 DDL 自动解析 -->
      <div
        class="flex flex-col justify-between gap-10px rd-10px border border-slate-200/80 bg-slate-50/70 p-14px dark:border-white/10 dark:bg-white/4"
      >
        <div>
          <div class="flex items-center gap-8px text-14px font-700">
            <icon-carbon-flash class="text-18px text-sky-500" />
            <span>视图 DDL 自动血缘解析</span>
          </div>
          <p class="mt-6px text-12px text-slate-500 leading-relaxed dark:text-slate-400">
            自动读取元数据目录中已纳管的视图定义语句，结合列目录展开
            <code>SELECT *</code>
            ，批量构建视图与上游物理表的表级及字段级血缘。
          </p>
        </div>
        <div class="flex items-center gap-8px">
          <NSelect
            v-model:value="selectedViewDsId"
            size="small"
            clearable
            filterable
            :options="dsOptions"
            placeholder="全部数据源（可限定）"
            class="flex-1"
          />
          <NButton
            size="small"
            type="primary"
            :disabled="!canParse"
            :loading="parsingViews"
            @click="handleBatchParseViews"
          >
            立即解析
          </NButton>
        </div>
      </div>

      <!-- 卡片 2：在线 SQL 脚本解析工作台 -->
      <div
        class="flex flex-col justify-between gap-10px rd-10px border border-slate-200/80 bg-slate-50/70 p-14px dark:border-white/10 dark:bg-white/4"
      >
        <div>
          <div class="flex items-center gap-8px text-14px font-700">
            <icon-carbon-code class="text-18px text-primary" />
            <span>SQL 脚本在线解析工作台</span>
          </div>
          <p class="mt-6px text-12px text-slate-500 leading-relaxed dark:text-slate-400">
            双引擎（JSqlParser 5.2 AST + Druid 兜底）解析多语句 ETL SQL，支持 CTE、JOIN、临时表穿透折叠及
            DolphinScheduler
            <code>!{}</code>
            /
            <code>$[]</code>
            /
            <code>${}</code>
            变量。
          </p>
        </div>
        <div class="flex justify-end">
          <NButton size="small" type="primary" secondary :disabled="!canParse" @click="sqlModalShow = true">
            打开 SQL 解析工作台
          </NButton>
        </div>
      </div>

      <!-- 卡片 3：OpenLineage / DolphinScheduler 开放接入 -->
      <div
        class="flex flex-col justify-between gap-10px rd-10px border border-slate-200/80 bg-slate-50/70 p-14px dark:border-white/10 dark:bg-white/4"
      >
        <div>
          <div class="flex items-center gap-8px text-14px font-700">
            <icon-carbon-network-4 class="text-18px text-emerald-500" />
            <span>OpenLineage & 调度引擎接入</span>
          </div>
          <p class="mt-6px text-12px text-slate-500 leading-relaxed dark:text-slate-400">
            内置标准
            <code>POST /governance/lineage/openlineage</code>
            接收端点，无缝承接 Spark / Flink / SeaTunnel 与 DolphinScheduler 调度任务血缘推送。
          </p>
        </div>
        <div class="flex justify-end">
          <NButton size="small" secondary @click="openLineageGuideShow = true">查看接口规范与报文模板</NButton>
        </div>
      </div>
    </div>

    <!-- 解析作业执行历史流水 -->
    <div class="flex items-center justify-between">
      <div class="text-13.5px font-700">血缘解析流水记录</div>
      <NButton size="tiny" secondary :loading="jobsLoading" @click="loadJobs">
        <template #icon>
          <icon-carbon-renew class="text-13px" />
        </template>
        刷新流水
      </NButton>
    </div>

    <NDataTable
      remote
      :columns="columns"
      :data="jobs"
      :loading="jobsLoading"
      :bordered="false"
      size="small"
      :scroll-x="1040"
      :pagination="{
        page: page.pageNum,
        pageSize: page.pageSize,
        itemCount: total,
        onUpdatePage: p => {
          page.pageNum = p;
          loadJobs();
        }
      }"
    />

    <LineageSqlParseModal
      v-model:show="sqlModalShow"
      @committed="
        loadJobs();
        emit('parsed');
      "
    />

    <NModal
      v-model:show="openLineageGuideShow"
      preset="card"
      title="OpenLineage / DolphinScheduler 血缘推送接入指南"
      class="w-700px"
    >
      <div class="flex flex-col gap-10px text-12.5px">
        <NDescriptions :column="1" size="small" bordered label-placement="left">
          <NDescriptionsItem label="推送端点">
            <code class="font-mono text-primary">POST /governance/lineage/openlineage</code>
          </NDescriptionsItem>
          <NDescriptionsItem label="适用引擎">
            Spark OpenLineage Listener / Flink / SeaTunnel / Apache DolphinScheduler 调度作业
          </NDescriptionsItem>
          <NDescriptionsItem label="双轨保护策略">
            自动采集写入
            <code>OPENLINEAGE</code>
            /
            <code>DS_SQL_AST</code>
            轨道，绝不覆盖人工维护 (
            <code>MANUAL</code>
            ) 血缘
          </NDescriptionsItem>
        </NDescriptions>

        <div class="flex items-center justify-between">
          <span class="font-600">标准 JSON 请求体示例</span>
          <NButton size="tiny" type="primary" secondary @click="copyOpenLineagePayload">复制模板</NButton>
        </div>
        <pre
          class="max-h-320px overflow-auto rd-8px bg-slate-900 p-12px text-11.5px text-slate-100 leading-relaxed font-mono"
        ><code>{{ OPENLINEAGE_SAMPLE }}</code></pre>
      </div>
    </NModal>
  </div>
</template>
