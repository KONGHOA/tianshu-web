<script setup lang="ts">
import { computed, onMounted, reactive, ref, watch } from 'vue';
import type { SelectOption } from 'naive-ui';
import { fetchTreeDatasources } from '@/service/api/metadata';
import { fetchParseLineageSql } from '@/service/api/governance';
import DictTag from '@/components/custom/dict-tag.vue';

defineOptions({ name: 'LineageSqlParseModal' });

interface Props {
  show: boolean;
  defaultDsId?: CommonType.IdType | null;
  defaultDsType?: string;
  defaultDbName?: string;
  defaultSchemaName?: string;
}

const props = defineProps<Props>();
const emit = defineEmits<{
  (e: 'update:show', value: boolean): void;
  (e: 'committed'): void;
}>();

const visible = computed({
  get: () => props.show,
  set: val => emit('update:show', val)
});

const dialectOptions: SelectOption[] = [
  { label: 'PostgreSQL / 人大金仓', value: 'postgresql' },
  { label: 'MySQL / Doris / StarRocks', value: 'mysql' },
  { label: 'Oracle', value: 'oracle' },
  { label: '达梦 DM8', value: 'dm' },
  { label: 'Hive / Spark SQL', value: 'hive' }
];

const SAMPLE_SQL = `-- 支持 DolphinScheduler 参数占位符 ($[yyyyMMdd]、\${biz_date}) 与跨语句临时表穿透
CREATE TEMP TABLE tmp_person_clean AS
SELECT
  t1.gmsfhm AS sfzh,
  TRIM(t1.xm) AS xm,
  t2.hjdz AS xzz
FROM ods_rk_jbxx t1
LEFT JOIN ods_rk_hjdz t2 ON t1.gmsfhm = t2.gmsfhm
WHERE t1.stat_dt = '$[yyyyMMdd-1]';

INSERT INTO dwd_syrk_wide (sfzh, xm, xzz, stat_date)
SELECT
  sfzh,
  xm,
  xzz,
  '\${biz_date}' AS stat_date
FROM tmp_person_clean;`;

const dsOptions = ref<SelectOption[]>([]);
const dsTypeById = ref<Map<string, string>>(new Map());
const userPickedDialect = ref(false);
const parsing = ref(false);
const committing = ref(false);
const preview = ref<Api.Governance.LineageSqlPreview | null>(null);

const form = reactive({
  dialect: 'postgresql',
  dsId: null as CommonType.IdType | null,
  defaultDbName: '',
  defaultSchemaName: '',
  pipelineName: '',
  sqlScript: ''
});

function resolveDialectFromDsType(rawType?: string): string {
  const normalized = (rawType || '').trim().toLowerCase();
  if (!normalized) return 'postgresql';
  if (['doris', 'mysql', 'starrocks', 'mariadb', 'tidb', 'oceanbase'].some(k => normalized.includes(k))) {
    return 'mysql';
  }
  if (normalized.includes('oracle')) {
    return 'oracle';
  }
  if (normalized === 'dm' || normalized === 'dm8' || normalized.includes('dameng')) {
    return 'dm';
  }
  if (normalized.includes('hive') || normalized.includes('spark')) {
    return 'hive';
  }
  return 'postgresql';
}

function syncDialectByContext() {
  if (userPickedDialect.value) return;
  const byId = form.dsId ? dsTypeById.value.get(String(form.dsId)) : '';
  const effectiveType = byId || props.defaultDsType || '';
  form.dialect = resolveDialectFromDsType(effectiveType);
}

function handleDsChange(val: CommonType.IdType | null) {
  form.dsId = val;
  if (!userPickedDialect.value && val) {
    const mappedType = dsTypeById.value.get(String(val));
    if (mappedType) {
      form.dialect = resolveDialectFromDsType(mappedType);
    }
  }
}

function handleDialectManualChange(val: string) {
  form.dialect = val;
  userPickedDialect.value = true;
}

async function loadDatasources() {
  const { data, error } = await fetchTreeDatasources();
  if (!error && data) {
    const typeMap = new Map<string, string>();
    dsOptions.value = data.map(d => {
      const dsType = d.dsType || d.subLabel || '';
      if (dsType) {
        typeMap.set(String(d.id), dsType);
      }
      return {
        label: d.subLabel ? `${d.label} (${d.subLabel})` : d.label,
        value: d.id
      };
    });
    dsTypeById.value = typeMap;
    if (props.show) {
      syncDialectByContext();
    }
  }
}

watch(
  () => props.show,
  opened => {
    if (!opened) return;
    userPickedDialect.value = false;
    form.dsId = props.defaultDsId || null;
    form.defaultDbName = props.defaultDbName || '';
    form.defaultSchemaName = props.defaultSchemaName || '';
    preview.value = null;
    syncDialectByContext();
  }
);

onMounted(() => {
  loadDatasources();
});

function loadSampleSql() {
  form.sqlScript = SAMPLE_SQL;
  if (!form.pipelineName) {
    form.pipelineName = 'ETL_实有人口宽表加工示例';
  }
}

async function runParse(commitToGraph: boolean) {
  if (!form.sqlScript.trim()) {
    window.$message?.warning('请先粘贴或输入待解析的 SQL 脚本');
    return;
  }
  if (commitToGraph) {
    committing.value = true;
  } else {
    parsing.value = true;
  }
  try {
    const { data, error } = await fetchParseLineageSql({
      sqlScript: form.sqlScript,
      dialect: form.dialect,
      dsId: form.dsId || undefined,
      defaultDbName: form.defaultDbName.trim() || undefined,
      defaultSchemaName: form.defaultSchemaName.trim() || undefined,
      pipelineName: form.pipelineName.trim() || undefined,
      commitToGraph
    });
    if (!error && data) {
      preview.value = data;
      if (commitToGraph) {
        window.$message?.success(
          `解析并写入完成：表级边 ${data.tableEdgeCount} 条，字段级映射 ${data.columnEdgeCount} 条`
        );
        emit('committed');
        visible.value = false;
      } else {
        window.$message?.info(
          `预览解析完成：识别 ${data.tableEdgeCount} 条表级血缘、${data.columnEdgeCount} 条字段映射`
        );
      }
    }
  } finally {
    parsing.value = false;
    committing.value = false;
  }
}
</script>

<template>
  <NModal
    v-model:show="visible"
    preset="card"
    title="SQL 血缘在线解析工作台（支持 CTE / 临时表穿透 / DolphinScheduler 变量）"
    class="w-920px max-w-94vw"
    :bordered="false"
  >
    <div class="flex flex-col gap-12px">
      <div class="grid grid-cols-4 gap-10px">
        <div>
          <div class="mb-4px text-11.5px text-slate-500">SQL 方言</div>
          <NSelect
            :value="form.dialect"
            size="small"
            :options="dialectOptions"
            @update:value="handleDialectManualChange"
          />
        </div>
        <div>
          <div class="mb-4px text-11.5px text-slate-500">默认归属数据源（用于自动匹配元数据表）</div>
          <NSelect
            :value="form.dsId"
            size="small"
            clearable
            filterable
            :options="dsOptions"
            placeholder="不限定则按全局表名反查"
            @update:value="handleDsChange"
          />
        </div>
        <div>
          <div class="mb-4px text-11.5px text-slate-500">默认 Schema（可选）</div>
          <NInput v-model:value="form.defaultSchemaName" size="small" placeholder="如 public" />
        </div>
        <div>
          <div class="mb-4px text-11.5px text-slate-500">关联作业名称（可选）</div>
          <NInput v-model:value="form.pipelineName" size="small" placeholder="如 DS_人口汇总加工" />
        </div>
      </div>

      <div>
        <div class="mb-4px flex items-center justify-between">
          <span class="text-12px text-slate-600 font-600 dark:text-slate-300">
            输入 INSERT / CREATE VIEW / CTAS / MERGE 多语句 SQL 脚本
          </span>
          <NButton size="tiny" quaternary type="primary" @click="loadSampleSql">载入示例 SQL</NButton>
        </div>
        <NInput
          v-model:value="form.sqlScript"
          type="textarea"
          :rows="8"
          class="font-mono text-12px"
          placeholder="粘贴 ETL SQL、视图 DDL 或 DolphinScheduler SQL 节点脚本..."
        />
      </div>

      <!-- 解析预览结果面板 -->
      <div
        v-if="preview"
        class="flex flex-col gap-10px rd-8px border border-slate-200/80 bg-slate-50/70 p-12px dark:border-white/10 dark:bg-white/4"
      >
        <div class="flex flex-wrap items-center justify-between gap-8px">
          <div class="flex flex-wrap items-center gap-8px text-12px">
            <NTag size="small" :bordered="false" type="info">
              语句 {{ preview.parsedStatements }}/{{ preview.totalStatements }}
            </NTag>
            <NTag size="small" :bordered="false" type="success">表级边 {{ preview.tableEdgeCount }}</NTag>
            <NTag size="small" :bordered="false" type="primary">字段映射 {{ preview.columnEdgeCount }}</NTag>
            <NTag v-if="preview.failedStatements > 0" size="small" :bordered="false" type="warning">
              失败 {{ preview.failedStatements }}
            </NTag>
          </div>
          <span v-if="preview.unresolvedEntities?.length" class="text-11px text-amber-600">
            未在元数据目录命中 {{ preview.unresolvedEntities.length }} 张表（将以 EXTERNAL_ASSET 占位入图）
          </span>
        </div>

        <NAlert v-if="preview.errors?.length" type="warning" :bordered="false" size="small">
          {{ preview.errors.join('；') }}
        </NAlert>

        <div v-if="preview.edges.length === 0" class="py-12px text-center text-12px text-slate-400">
          未从脚本中提取到写入类表级血缘（请检查是否包含 INSERT / CREATE VIEW / CTAS / MERGE 语句）
        </div>

        <div v-else class="max-h-240px flex flex-col gap-8px overflow-y-auto">
          <div
            v-for="(edge, idx) in preview.edges"
            :key="idx"
            class="rd-6px border border-slate-200/80 bg-white p-10px text-12px dark:border-white/10 dark:bg-#1e2128"
          >
            <div class="flex flex-wrap items-center justify-between gap-8px">
              <div class="flex flex-wrap items-center gap-6px font-mono">
                <span class="font-600 text-emerald-700 dark:text-emerald-300">{{ edge.fromRawName }}</span>
                <NTag size="tiny" :bordered="false" :type="edge.fromMatched ? 'success' : 'warning'">
                  {{ edge.fromMatched ? '已命中目录' : '外部占位' }}
                </NTag>
                <span class="text-slate-400">→</span>
                <span class="font-600 text-amber-700 dark:text-amber-300">{{ edge.toRawName }}</span>
                <NTag size="tiny" :bordered="false" :type="edge.toMatched ? 'success' : 'warning'">
                  {{ edge.toMatched ? '已命中目录' : '外部占位' }}
                </NTag>
              </div>
              <div class="flex items-center gap-6px">
                <DictTag size="tiny" :value="edge.transformType || 'DIRECT'" dict-code="gov_lineage_transform" />
                <NTag v-if="edge.usedFallbackParser" size="tiny" :bordered="false" type="warning">Druid 兜底</NTag>
                <span class="text-11px text-slate-400">置信度 {{ edge.confidenceScore }}%</span>
              </div>
            </div>

            <div v-if="edge.tempTables?.length" class="mt-5px text-11px text-sky-600 dark:text-sky-400">
              临时表穿透：{{ edge.tempTables.map(t => `${t.fromEntity} → ${t.toEntity}`).join(' | ') }}
            </div>

            <div v-if="edge.columnsLineage?.length" class="mt-6px flex flex-wrap gap-5px">
              <span
                v-for="(c, cIdx) in edge.columnsLineage.slice(0, 14)"
                :key="cIdx"
                class="rd-4px bg-slate-100 px-6px py-2px text-11px font-mono dark:bg-white/8"
              >
                {{ (c.fromColumns || []).map(x => x.columnName).join(',') }} → {{ c.toColumn?.columnName }}
              </span>
              <span v-if="edge.columnsLineage.length > 14" class="text-11px text-slate-400">
                +{{ edge.columnsLineage.length - 14 }} 列
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>

    <template #footer>
      <div class="flex items-center justify-between">
        <span class="text-11.5px text-slate-400">
          预览不会修改数据库；确认写入后将自动更新血缘图谱并触发 GADSJ 231 合规校验
        </span>
        <div class="flex items-center gap-8px">
          <NButton size="small" @click="visible = false">取消</NButton>
          <NButton size="small" secondary type="primary" :loading="parsing" @click="runParse(false)">
            <template #icon>
              <icon-carbon-play class="text-14px" />
            </template>
            解析预览
          </NButton>
          <NButton size="small" type="primary" :loading="committing" @click="runParse(true)">
            <template #icon>
              <icon-carbon-checkmark class="text-14px" />
            </template>
            确认写入血缘图谱
          </NButton>
        </div>
      </div>
    </template>
  </NModal>
</template>
