<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import hljs from 'highlight.js/lib/core';
import sqlLang from 'highlight.js/lib/languages/sql';
import { fetchDeleteLineageEdge } from '@/service/api/governance';
import { useAuth } from '@/hooks/business/auth';
import DictTag from '@/components/custom/dict-tag.vue';

hljs.registerLanguage('sql', sqlLang);

defineOptions({ name: 'LineageEdgeDrawer' });

interface Props {
  show: boolean;
  edge: Api.Governance.LineageEdge | null;
  fromNode?: Api.Governance.LineageNode | null;
  toNode?: Api.Governance.LineageNode | null;
}

const props = defineProps<Props>();
const emit = defineEmits<{
  (e: 'update:show', value: boolean): void;
  (e: 'deleted'): void;
}>();

const { hasAuth } = useAuth();
const deleting = ref(false);
const showRawSql = ref(false);

const visible = computed({
  get: () => props.show,
  set: val => emit('update:show', val)
});

/**
 * 清洗展示态默认内置 Catalog 前缀（如 Apache Doris 的 `internal`. 或 internal.），
 * 严格跳过单引号字符串字面量与 SQL 注释，不影响后端入库的原始 SQL。
 */
function stripDefaultCatalogPrefix(sql: string): string {
  if (!sql) return '';
  let out = '';
  let i = 0;
  const n = sql.length;

  const isIdentChar = (ch: string) => /[A-Za-z0-9_$]/.test(ch);
  const isIdentStart = (ch: string) => /[`"A-Za-z_]/.test(ch);

  while (i < n) {
    const ch = sql[i];

    // 1. 跳过单引号字符串字面量（兼容 '' 与 \' 转义）
    if (ch === "'") {
      out += ch;
      i += 1;
      while (i < n) {
        const cur = sql[i];
        out += cur;
        i += 1;
        if (cur === '\\' && i < n) {
          out += sql[i];
          i += 1;
        } else if (cur === "'") {
          if (i < n && sql[i] === "'") {
            out += sql[i];
            i += 1;
          } else {
            break;
          }
        }
      }
      continue;
    }

    // 2. 跳过单行注释 -- ...
    if (ch === '-' && i + 1 < n && sql[i + 1] === '-') {
      while (i < n && sql[i] !== '\n') {
        out += sql[i];
        i += 1;
      }
      continue;
    }

    // 3. 跳过块注释 /* ... */
    if (ch === '/' && i + 1 < n && sql[i + 1] === '*') {
      out += '/*';
      i += 2;
      while (i < n) {
        if (sql[i] === '*' && i + 1 < n && sql[i + 1] === '/') {
          out += '*/';
          i += 2;
          break;
        }
        out += sql[i];
        i += 1;
      }
      continue;
    }

    // 4. 剥离带反引号/双引号的 `internal`. 或 "internal".
    if (ch === '`' || ch === '"') {
      const quotedToken = `${ch}internal${ch}.`;
      const tokenLen = quotedToken.length;
      if (i + tokenLen <= n && sql.slice(i, i + tokenLen).toLowerCase() === quotedToken) {
        const prev = out.length > 0 ? out[out.length - 1] : '';
        const next = i + tokenLen < n ? sql[i + tokenLen] : '';
        if (prev !== '.' && isIdentStart(next)) {
          i += tokenLen;
          continue;
        }
      }
    }

    // 5. 剥离裸词边界的 internal.
    if (ch === 'i' || ch === 'I') {
      const bareToken = 'internal.';
      const tokenLen = bareToken.length;
      if (i + tokenLen <= n && sql.slice(i, i + tokenLen).toLowerCase() === bareToken) {
        const prev = out.length > 0 ? out[out.length - 1] : '';
        const next = i + tokenLen < n ? sql[i + tokenLen] : '';
        if (prev !== '.' && !isIdentChar(prev) && isIdentStart(next)) {
          i += tokenLen;
          continue;
        }
      }
    }

    out += ch;
    i += 1;
  }

  return out;
}

const isUpstreamOffline = computed(() => props.fromNode?.entityStatus === 'OFFLINE');
const sqlText = computed(() => props.edge?.sqlQuery?.trim() || '');
const cleanedSqlText = computed(() => stripDefaultCatalogPrefix(sqlText.value));
const hasCleanedSqlDiff = computed(() => cleanedSqlText.value !== sqlText.value);
const hasCleanedColExprDiff = computed(() =>
  (props.edge?.columnsLineage || []).some(
    item => Boolean(item.transformExpr) && stripDefaultCatalogPrefix(item.transformExpr || '') !== item.transformExpr
  )
);
const hasAnyCatalogNoise = computed(() => hasCleanedSqlDiff.value || hasCleanedColExprDiff.value);
const displaySqlText = computed(() => (showRawSql.value ? sqlText.value : cleanedSqlText.value));

function formatExpr(expr?: string) {
  if (!expr) return '';
  return showRawSql.value ? expr : stripDefaultCatalogPrefix(expr);
}

watch(
  () => props.edge?.edgeId,
  () => {
    showRawSql.value = false;
  }
);

async function handleDelete() {
  if (!props.edge?.edgeId) return;
  deleting.value = true;
  try {
    const { error } = await fetchDeleteLineageEdge(props.edge.edgeId);
    if (!error) {
      window.$message?.success('已删除该条血缘关系');
      visible.value = false;
      emit('deleted');
    }
  } finally {
    deleting.value = false;
  }
}
</script>

<template>
  <NDrawer v-model:show="visible" :width="560" placement="right">
    <NDrawerContent title="血缘链路与字段转换详情" closable :native-scrollbar="false">
      <div v-if="edge" class="flex flex-col gap-14px">
        <!-- 上下游端点卡片 -->
        <div class="flex items-center gap-10px rd-8px bg-slate-50 p-12px dark:bg-white/5">
          <div class="min-w-0 flex-1">
            <div class="text-11px text-emerald-600 font-600 dark:text-emerald-400">上游来源</div>
            <div class="mt-2px truncate text-13px font-700 font-mono">
              {{ fromNode?.name || edge.fromFqn }}
            </div>
            <div v-if="fromNode?.orgLayerLabel" class="mt-2px text-11px text-slate-400">
              {{ fromNode.orgLayerLabel }}
            </div>
          </div>
          <icon-carbon-arrow-right class="shrink-0 text-18px text-slate-400" />
          <div class="min-w-0 flex-1 text-right">
            <div class="text-11px text-amber-600 font-600 dark:text-amber-400">下游目标</div>
            <div class="mt-2px truncate text-13px font-700 font-mono">
              {{ toNode?.name || edge.toFqn }}
            </div>
            <div v-if="toNode?.orgLayerLabel" class="mt-2px text-11px text-slate-400">
              {{ toNode.orgLayerLabel }}
            </div>
          </div>
        </div>

        <!-- 上游物理表已下线（悬空引用告警） -->
        <NAlert v-if="isUpstreamOffline" type="warning" title="上游物理表已下线（悬空引用风险）">
          上游资产「{{ fromNode?.name || edge.fromFqn }}」已在元数据同步中标记为下线（OFFLINE），但下游视图 DDL
          仍保留对其引用，可能导致查询或物化刷新异常，请及时核实并处理。
        </NAlert>

        <!-- 231 安全预警提示 -->
        <NAlert
          v-if="edge.securityRisks && edge.securityRisks.length > 0"
          type="error"
          title="存在 GADSJ 231 安全传播风险"
        >
          <div class="flex flex-wrap gap-6px">
            <DictTag
              v-for="r in edge.securityRisks"
              :key="r"
              size="small"
              :value="r"
              dict-code="gov_lineage_risk_type"
            />
          </div>
        </NAlert>

        <!-- 属性摘要 -->
        <NDescriptions :column="2" label-placement="left" size="small" bordered>
          <NDescriptionsItem label="采集来源">
            <div class="flex flex-wrap gap-4px">
              <DictTag
                v-for="s in edge.sourceTypes?.length ? edge.sourceTypes : [edge.sourceType]"
                :key="s"
                size="small"
                :value="s"
                dict-code="gov_lineage_source"
              />
            </div>
          </NDescriptionsItem>
          <NDescriptionsItem label="转换语义">
            <DictTag size="small" :value="edge.transformType || 'DIRECT'" dict-code="gov_lineage_transform" />
          </NDescriptionsItem>
          <NDescriptionsItem label="关联作业/视图">
            {{ edge.pipelineName || '-' }}
          </NDescriptionsItem>
          <NDescriptionsItem label="写入任务数 / 置信度">
            {{ edge.processCount || 1 }} 个 · {{ edge.confidenceScore ?? 100 }}%
          </NDescriptionsItem>
          <NDescriptionsItem v-if="edge.edgeDesc" label="业务口径说明" :span="2">
            {{ edge.edgeDesc }}
          </NDescriptionsItem>
        </NDescriptions>

        <!-- 穿透临时表跳点 -->
        <div v-if="edge.tempTables && edge.tempTables.length > 0">
          <div class="mb-6px text-13px font-600">临时表穿透路径</div>
          <div class="flex flex-wrap items-center gap-6px">
            <NTag v-for="(hop, idx) in edge.tempTables" :key="idx" size="small" :bordered="false" type="info">
              {{ hop.fromEntity }} → {{ hop.toEntity }}
            </NTag>
          </div>
        </div>

        <!-- 列级血缘映射明细 -->
        <div>
          <div class="mb-6px flex items-center justify-between">
            <span class="text-13px font-600">字段级血缘映射 ({{ edge.columnsLineage?.length || 0 }})</span>
          </div>
          <NEmpty
            v-if="!edge.columnsLineage || edge.columnsLineage.length === 0"
            size="small"
            description="该边暂未记录字段级映射（表级血缘）"
            class="py-16px"
          />
          <div v-else class="max-h-260px flex flex-col gap-6px overflow-y-auto">
            <div
              v-for="(item, idx) in edge.columnsLineage"
              :key="idx"
              class="rd-6px border border-slate-200/80 px-10px py-7px text-12px dark:border-white/10"
            >
              <div class="flex items-center justify-between gap-8px">
                <span class="font-mono text-emerald-700 dark:text-emerald-300">
                  {{ (item.fromColumns || []).map(c => c.columnName).join(', ') }}
                </span>
                <span class="text-slate-400">→</span>
                <span class="font-600 font-mono text-amber-700 dark:text-amber-300">
                  {{ item.toColumn?.columnName || '-' }}
                </span>
                <DictTag size="tiny" :value="item.transformType || 'DIRECT'" dict-code="gov_lineage_transform" />
              </div>
              <div
                v-if="item.transformExpr"
                class="mt-4px truncate text-11px text-slate-400 font-mono"
                :title="item.transformExpr"
              >
                表达式：{{ formatExpr(item.transformExpr) }}
              </div>
            </div>
          </div>
        </div>

        <!-- 转换 SQL 源码（使用 NCode + hljs 离线高亮，规避 v-html 风险且适配亮暗主题） -->
        <div v-if="sqlText">
          <div class="mb-6px flex items-center justify-between gap-8px">
            <div class="flex items-center gap-6px">
              <span class="text-13px font-600">关联转换 SQL</span>
              <NTag v-if="hasAnyCatalogNoise && !showRawSql" size="tiny" :bordered="false" type="info">
                已隐藏内置 Catalog 前缀
              </NTag>
            </div>
            <NButton v-if="hasAnyCatalogNoise" size="tiny" quaternary type="primary" @click="showRawSql = !showRawSql">
              {{ showRawSql ? '切换精简展示' : '查看原始 SQL' }}
            </NButton>
          </div>
          <div
            class="max-h-240px overflow-auto rd-8px border border-slate-200/80 bg-slate-50/80 p-10px dark:border-white/10 dark:bg-white/4"
          >
            <NCode :code="displaySqlText" :hljs="hljs" language="sql" show-line-numbers word-wrap class="text-12px" />
          </div>
        </div>
      </div>

      <template #footer>
        <div class="w-full flex items-center justify-between">
          <NPopconfirm v-if="edge && hasAuth('governance:lineage:edit')" @positive-click="handleDelete">
            <template #trigger>
              <NButton size="small" type="error" secondary :loading="deleting">
                <template #icon>
                  <icon-carbon-trash-can class="text-14px" />
                </template>
                删除此血缘边
              </NButton>
            </template>
            确认删除该血缘边？删除后将自动重新检测 231 安全传播状态。
          </NPopconfirm>
          <span v-else />
          <NButton size="small" @click="visible = false">关闭</NButton>
        </div>
      </template>
    </NDrawerContent>
  </NDrawer>
</template>
