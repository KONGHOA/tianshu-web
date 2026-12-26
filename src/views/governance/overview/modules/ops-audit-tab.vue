<script setup lang="ts">
import { computed, h, onMounted, ref } from 'vue';
import { NTag, useMessage } from 'naive-ui';
import type { DataTableColumns } from 'naive-ui';
import { downloadOpsAuditFile, fetchGetOpsAudit } from '@/service/api/governance';

defineOptions({
  name: 'OpsAuditTab'
});

const message = useMessage();
const loading = ref(false);
const exporting = ref(false);
const days = ref(30);
const moduleKeyword = ref('');
const operName = ref('');
const businessType = ref<number | null>(null);
const operIp = ref('');
const statusFilter = ref<number | null>(null);
const page = ref(1);
const audit = ref<Api.GovernanceOverview.OpsAuditResp | null>(null);

const businessTypeOptions = [
  { label: '新增', value: 1 },
  { label: '修改', value: 2 },
  { label: '删除', value: 3 },
  { label: '授权', value: 4 },
  { label: '导出', value: 5 },
  { label: '导入', value: 6 },
  { label: '强退', value: 7 },
  { label: '清空数据', value: 9 },
  { label: '其他', value: 0 }
];

const exportOptions = [
  { label: '导出 CSV (.csv)', key: 'CSV' },
  { label: '导出 Excel (.xlsx)', key: 'XLSX' },
  { label: '导出 JSON (.json)', key: 'JSON' }
];

const successRate = computed(() => {
  const st = audit.value?.stats;
  if (!st || !st.totalCount) return '—';
  return `${((Number(st.successCount) * 100) / Number(st.totalCount)).toFixed(1)}%`;
});

const maxModuleCnt = computed(() => {
  const list = audit.value?.moduleDistribution || [];
  return list.reduce((mx, i) => Math.max(mx, Number(i.totalCount || 0)), 1);
});

async function loadAudit() {
  loading.value = true;
  try {
    const { data, error } = await fetchGetOpsAudit({
      moduleKeyword: moduleKeyword.value || undefined,
      operName: operName.value || undefined,
      businessType: businessType.value,
      operIp: operIp.value || undefined,
      status: statusFilter.value,
      days: days.value,
      pageNum: page.value,
      pageSize: 15
    });
    if (!error && data) {
      audit.value = data;
    }
  } finally {
    loading.value = false;
  }
}

async function handleExportAudit(fmt: string) {
  exporting.value = true;
  try {
    await downloadOpsAuditFile(
      {
        moduleKeyword: moduleKeyword.value || undefined,
        operName: operName.value || undefined,
        businessType: businessType.value,
        operIp: operIp.value || undefined,
        status: statusFilter.value,
        days: days.value
      },
      fmt as 'CSV' | 'XLSX' | 'JSON'
    );
    message.success(`已触发 ${fmt} 格式审计日志离线导出`);
  } catch (e: any) {
    message.error(e?.message || '审计日志导出失败');
  } finally {
    exporting.value = false;
  }
}

const columns: DataTableColumns<Api.GovernanceOverview.AuditLogRow> = [
  { title: '① 操作者', key: 'operName', width: 105, render: r => r.operName || '—' },
  { title: '② 操作时间', key: 'operTime', width: 162 },
  { title: '③ 操作模块', key: 'moduleTitle', width: 140, ellipsis: { tooltip: true } },
  {
    title: '④ 操作类型',
    key: 'businessTypeLabel',
    width: 92,
    render: r => h(NTag, { size: 'tiny', bordered: false }, () => r.businessTypeLabel || '其他')
  },
  { title: '⑤ 操作内容/路径', key: 'operUrl', minWidth: 190, ellipsis: { tooltip: true } },
  { title: '⑥ 来源 IP', key: 'operIp', width: 122 },
  { title: '⑦ 来源地域', key: 'operLocation', width: 112, ellipsis: { tooltip: true } },
  {
    title: '⑧ 结果与耗时',
    key: 'status',
    width: 116,
    render: r =>
      h(
        NTag,
        { size: 'tiny', bordered: false, type: r.status === 0 ? 'success' : 'error' },
        () => `${r.resultLabel} · ${r.costTime ?? 0}ms`
      )
  }
];

onMounted(() => {
  loadAudit();
});
</script>

<template>
  <div class="flex flex-col gap-14px">
    <!-- 顶部 4 项审计概览 -->
    <NGrid :x-gap="14" :y-gap="14" responsive="screen" item-responsive>
      <NGi span="24 s:12 m:6">
        <div class="rd-12px border border-slate-200/75 bg-white p-16px dark:border-white/8 dark:bg-[#1c1c1e]">
          <div class="text-12px text-slate-600 dark:text-slate-400">近 {{ days }} 天运维操作总量</div>
          <div class="mt-8px text-26px text-slate-900 font-700 leading-none tabular-nums dark:text-slate-100">
            {{ Number(audit?.stats?.totalCount || 0).toLocaleString() }}
          </div>
          <div class="mt-8px text-11px text-slate-500 dark:text-slate-400">全平台八维行为审计留痕</div>
        </div>
      </NGi>
      <NGi span="24 s:12 m:6">
        <div class="rd-12px border border-slate-200/75 bg-white p-16px dark:border-white/8 dark:bg-[#1c1c1e]">
          <div class="text-12px text-slate-600 dark:text-slate-400">操作成功率</div>
          <div class="mt-8px text-26px text-blue-600 font-700 leading-none tabular-nums dark:text-sky-400">
            {{ successRate }}
          </div>
          <div
            class="mt-8px text-11px tabular-nums"
            :class="
              Number(audit?.stats?.failCount || 0) > 0
                ? 'text-rose-600 font-600 dark:text-rose-400'
                : 'text-slate-500 dark:text-slate-400'
            "
          >
            异常拦截/失败 {{ audit?.stats?.failCount ?? 0 }} 次
          </div>
        </div>
      </NGi>
      <NGi span="24 s:12 m:6">
        <div class="rd-12px border border-slate-200/75 bg-white p-16px dark:border-white/8 dark:bg-[#1c1c1e]">
          <div class="text-12px text-slate-600 dark:text-slate-400">活跃操作者 / 来源 IP</div>
          <div class="mt-8px text-26px text-slate-900 font-700 leading-none tabular-nums dark:text-slate-100">
            {{ audit?.stats?.operatorCount ?? 0 }}
            <span class="text-14px text-slate-500 font-400 dark:text-slate-400">
              / {{ audit?.stats?.ipCount ?? 0 }} IP
            </span>
          </div>
          <div class="mt-8px text-11px text-slate-500 dark:text-slate-400">按账号与终端地址双向审计</div>
        </div>
      </NGi>
      <NGi span="24 s:12 m:6">
        <div class="rd-12px border border-slate-200/75 bg-white p-16px dark:border-white/8 dark:bg-[#1c1c1e]">
          <div class="text-12px text-slate-600 dark:text-slate-400">平均接口响应耗时</div>
          <div class="mt-8px text-26px text-slate-900 font-700 leading-none tabular-nums dark:text-slate-100">
            {{ audit?.stats?.avgCostMs ?? 0 }}
            <span class="text-13px text-slate-500 font-400 dark:text-slate-400">ms</span>
          </div>
          <div class="mt-8px text-11px text-slate-500 dark:text-slate-400">基于平台操作日志真实执行耗时</div>
        </div>
      </NGi>
    </NGrid>

    <!-- 模块热点 + 操作人分布（纤细 3px 占比条） -->
    <NGrid :x-gap="14" :y-gap="14" responsive="screen" item-responsive>
      <NGi span="24 m:12">
        <NCard :bordered="false" class="h-full rd-12px border border-slate-200/75 dark:border-white/8">
          <div class="mb-10px text-14px text-slate-800 font-600 dark:text-slate-100">高频操作模块 TOP10</div>
          <div
            v-if="(audit?.moduleDistribution || []).length === 0"
            class="py-36px text-center text-12px text-slate-500 dark:text-slate-400"
          >
            选定时间范围内暂无模块操作留痕
          </div>
          <div v-else class="flex flex-col gap-8px">
            <div v-for="m in (audit?.moduleDistribution || []).slice(0, 6)" :key="m.moduleTitle">
              <div class="mb-3px flex justify-between text-12px tabular-nums">
                <span class="truncate text-slate-700 dark:text-slate-200">{{ m.moduleTitle }}</span>
                <span class="text-slate-600 dark:text-slate-400">
                  {{ m.totalCount }} 次
                  <span v-if="Number(m.failCount) > 0" class="text-rose-600 dark:text-rose-400">
                    (异常 {{ m.failCount }})
                  </span>
                </span>
              </div>
              <div class="h-3px w-full rd-full bg-slate-100 dark:bg-white/8">
                <div
                  class="h-full rd-full bg-blue-600 dark:bg-sky-400"
                  :style="{ width: `${Math.max(4, (Number(m.totalCount) * 100) / maxModuleCnt)}%` }"
                ></div>
              </div>
            </div>
          </div>
        </NCard>
      </NGi>

      <NGi span="24 m:12">
        <NCard :bordered="false" class="h-full rd-12px border border-slate-200/75 dark:border-white/8">
          <div class="mb-10px text-14px text-slate-800 font-600 dark:text-slate-100">活跃操作者审计榜</div>
          <NDataTable
            size="small"
            :bordered="false"
            :data="(audit?.operatorLeaderboard || []).slice(0, 6)"
            :columns="[
              { title: '操作者', key: 'operName' },
              { title: '操作次数', key: 'totalCount', align: 'right', width: 92 },
              { title: '异常次数', key: 'failCount', align: 'right', width: 92 },
              { title: '平均耗时ms', key: 'avgCostMs', align: 'right', width: 100 }
            ]"
          />
        </NCard>
      </NGi>
    </NGrid>

    <!-- 八维运维审计明细台账 -->
    <NCard :bordered="false" class="rd-12px border border-slate-200/75 dark:border-white/8">
      <div class="mb-12px flex flex-wrap items-center justify-between gap-10px">
        <span class="text-14px text-slate-800 font-600 dark:text-slate-100">八维运维操作审计日志</span>
        <div class="flex flex-wrap items-center gap-8px">
          <NRadioGroup
            v-model:value="days"
            size="small"
            @update:value="
              page = 1;
              loadAudit();
            "
          >
            <NRadioButton :value="7">近7天</NRadioButton>
            <NRadioButton :value="30">近30天</NRadioButton>
            <NRadioButton :value="90">近90天</NRadioButton>
          </NRadioGroup>
          <NInput
            v-model:value="moduleKeyword"
            size="small"
            clearable
            placeholder="模块/接口关键字"
            class="w-136px"
            @keyup.enter="
              page = 1;
              loadAudit();
            "
          />
          <NInput
            v-model:value="operName"
            size="small"
            clearable
            placeholder="操作者账号"
            class="w-112px"
            @keyup.enter="
              page = 1;
              loadAudit();
            "
          />
          <NSelect
            v-model:value="businessType"
            size="small"
            clearable
            placeholder="操作类型"
            class="w-104px"
            :options="businessTypeOptions"
            @update:value="
              page = 1;
              loadAudit();
            "
          />
          <NInput
            v-model:value="operIp"
            size="small"
            clearable
            placeholder="来源 IP"
            class="w-118px"
            @keyup.enter="
              page = 1;
              loadAudit();
            "
          />
          <NSelect
            v-model:value="statusFilter"
            size="small"
            clearable
            placeholder="操作结果"
            class="w-100px"
            :options="[
              { label: '成功', value: 0 },
              { label: '异常', value: 1 }
            ]"
            @update:value="
              page = 1;
              loadAudit();
            "
          />
          <NButton
            size="small"
            type="primary"
            secondary
            @click="
              page = 1;
              loadAudit();
            "
          >
            查询
          </NButton>
          <NDropdown trigger="click" :options="exportOptions" @select="handleExportAudit">
            <NButton size="small" secondary :loading="exporting">导出审计</NButton>
          </NDropdown>
        </div>
      </div>

      <NDataTable
        size="small"
        :loading="loading"
        :bordered="false"
        :columns="columns"
        :data="audit?.rows || []"
        remote
        :scroll-x="1050"
        :pagination="{
          page,
          pageSize: 15,
          itemCount: audit?.total || 0,
          onUpdatePage: p => {
            page = p;
            loadAudit();
          }
        }"
      />
    </NCard>
  </div>
</template>
