<script setup lang="ts">
import { computed } from 'vue';
import { isLikelyLobType, resolvePublicColumnConflicts } from './int-constants';

defineOptions({ name: 'StudioFinalSchemaPreview' });

export interface MappingFieldItem {
  sourceField: string;
  sourceType: string;
  targetField: string;
  targetType: string;
  transformExpr: string;
  comment: string;
}

export interface LobPreviewConfig {
  enabled: boolean;
  fields: string[];
  emitSizeCol: boolean;
  emitHashCol: boolean;
  emitMimeCol: boolean;
}

interface Props {
  fieldMappings: MappingFieldItem[];
  publicColumns: Api.Integration.PublicColumnsConfig;
  lobOffload: LobPreviewConfig;
  targetTableName?: string;
}

const props = defineProps<Props>();

export interface FinalPreviewColumn {
  name: string;
  type: string;
  tag: 'SOURCE' | 'RENAMED' | 'OFFLOADED' | 'LOB_META' | 'PUBLIC' | 'PUBLIC_RENAMED' | 'PUBLIC_OVERWRITTEN';
  tagLabel: string;
  tagType: 'default' | 'info' | 'success' | 'warning' | 'error';
  detail: string;
}

const computedModel = computed(() => {
  const cols: FinalPreviewColumn[] = [];
  const activeMappings = props.fieldMappings.filter(m => m.sourceField.trim());
  const lobEnabled = props.lobOffload.enabled;
  const explicitLobSet = new Set((props.lobOffload.fields || []).map(f => f.trim().toLowerCase()));

  const isOffloaded = (srcName: string, srcType: string) => {
    if (!lobEnabled) return false;
    if (explicitLobSet.size > 0) return explicitLobSet.has(srcName.toLowerCase());
    return isLikelyLobType(srcType);
  };

  for (const m of activeMappings) {
    const src = m.sourceField.trim();
    const tgt = (m.targetField || src).trim();
    const offloaded = isOffloaded(src, m.sourceType || '');
    const renamed = tgt.toLowerCase() !== src.toLowerCase();
    cols.push({
      name: tgt,
      type: offloaded ? 'VARCHAR(1024)' : m.targetType || m.sourceType || 'VARCHAR',
      tag: offloaded ? 'OFFLOADED' : renamed ? 'RENAMED' : 'SOURCE',
      tagLabel: offloaded ? '对象存储外链' : renamed ? '映射改名' : '源表透传',
      tagType: offloaded ? 'warning' : renamed ? 'info' : 'default',
      detail: offloaded
        ? `原大字段 ${src} 自动转存对象存储并回写链接`
        : m.transformExpr
          ? `表达式：${m.transformExpr}`
          : renamed
            ? `来自源列 ${src}`
            : m.comment || '源表原样透传'
    });
    if (offloaded) {
      if (props.lobOffload.emitSizeCol) {
        cols.push({
          name: `${tgt}_size`,
          type: 'BIGINT',
          tag: 'LOB_META',
          tagLabel: '伴生元数据',
          tagType: 'success',
          detail: `${tgt} 对象字节大小`
        });
      }
      if (props.lobOffload.emitHashCol) {
        cols.push({
          name: `${tgt}_hash`,
          type: 'VARCHAR(64)',
          tag: 'LOB_META',
          tagLabel: '伴生元数据',
          tagType: 'success',
          detail: `${tgt} SHA-256 内容指纹`
        });
      }
      if (props.lobOffload.emitMimeCol) {
        cols.push({
          name: `${tgt}_mime`,
          type: 'VARCHAR(128)',
          tag: 'LOB_META',
          tagLabel: '伴生元数据',
          tagType: 'success',
          detail: `${tgt} 自动嗅探媒体类型`
        });
      }
    }
  }

  const upstreamNames = cols.map(c => c.name);
  const res = resolvePublicColumnConflicts(upstreamNames, props.publicColumns);
  const ruleMap = new Map<string, Api.Integration.PublicColumnRule>();
  for (const r of props.publicColumns.columns || []) {
    if (r.columnName?.trim()) ruleMap.set(r.columnName.trim().toLowerCase(), r);
  }

  for (const entry of res.entries) {
    if (entry.action === 'DISABLED' || entry.action === 'KEEP_SOURCE' || entry.action === 'FAIL_FAST') continue;
    const rule = ruleMap.get(entry.ruleName.toLowerCase());
    const typeLabel = rule?.dataType || 'VARCHAR(128)';

    if (entry.action === 'OVERWRITE_SOURCE') {
      const idx = cols.findIndex(c => c.name.toLowerCase() === entry.finalName.toLowerCase());
      const item: FinalPreviewColumn = {
        name: entry.finalName,
        type: typeLabel,
        tag: 'PUBLIC_OVERWRITTEN',
        tagLabel: '公共列覆写源列',
        tagType: 'warning',
        detail: entry.message
      };
      if (idx >= 0) cols[idx] = item;
      else cols.push(item);
    } else if (entry.action === 'RENAME_MANAGED') {
      cols.push({
        name: entry.finalName,
        type: typeLabel,
        tag: 'PUBLIC_RENAMED',
        tagLabel: '冲突自动改名',
        tagType: 'warning',
        detail: entry.message
      });
    } else {
      cols.push({
        name: entry.finalName,
        type: typeLabel,
        tag: 'PUBLIC',
        tagLabel: '公共管理列',
        tagType: 'success',
        detail: rule?.displayName || `取值模式：${rule?.valueMode || 'CONST'}`
      });
    }
  }

  return {
    columns: cols,
    resolution: res,
    sourceCount: activeMappings.length
  };
});
</script>

<template>
  <div class="flex flex-col gap-10px">
    <!-- 顶部统计摘要条 -->
    <div
      class="flex flex-wrap items-center justify-between gap-8px rd-9px border border-[#0F172A]/[0.07] bg-[#F8FAFC] px-12px py-8px text-12px dark:border-white/10 dark:bg-white/[0.025]"
    >
      <div class="flex flex-wrap items-center gap-10px tabular-nums">
        <span class="text-[#0F172A] font-600 dark:text-[#F1F5F9]">
          目标表 {{ targetTableName || '待定目标表' }} 预计落库 {{ computedModel.columns.length }} 列
        </span>
        <span class="text-[#64748B] dark:text-[#98A2B3]">
          源表映射 {{ computedModel.sourceCount }} 列 · 公共管理列注入 {{ computedModel.resolution.activeInjectCount }}
          列
        </span>
      </div>
      <div class="flex items-center gap-6px">
        <NTag v-if="computedModel.resolution.errors.length" size="tiny" type="error" :bordered="false">
          {{ computedModel.resolution.errors.length }} 项同名阻断
        </NTag>
        <NTag v-else-if="computedModel.resolution.conflictCount > 0" size="tiny" type="warning" :bordered="false">
          已安全化解 {{ computedModel.resolution.conflictCount }} 处同名冲突
        </NTag>
        <NTag v-else size="tiny" type="success" :bordered="false">零列名冲突</NTag>
      </div>
    </div>

    <NAlert v-if="computedModel.resolution.errors.length" type="error" size="small" title="存在阻断性同名冲突">
      <div v-for="e in computedModel.resolution.errors" :key="e" class="text-12px">{{ e }}</div>
    </NAlert>

    <div
      v-if="!computedModel.columns.length"
      class="rd-8px border border-dashed border-[#0F172A]/[0.12] bg-[#F8FAFC] py-20px text-center text-12.5px text-[#526074] dark:border-white/14 dark:bg-white/[0.02] dark:text-[#98A2B3]"
    >
      请先在「① 来源与目标」选择源表以拉取字段结构，此处将实时合并展示所有最终落库列
    </div>

    <div v-else class="overflow-hidden rd-9px border border-[#0F172A]/[0.08] dark:border-white/10">
      <div
        class="grid grid-cols-12 items-center gap-8px border-b border-[#0F172A]/[0.07] bg-[#F8FAFC] px-12px py-7px text-12px text-[#526074] font-600 dark:border-white/10 dark:bg-white/[0.03] dark:text-[#98A2B3]"
      >
        <span class="col-span-1">#</span>
        <span class="col-span-3">最终落库列名</span>
        <span class="col-span-2">目标类型</span>
        <span class="col-span-2">列来源</span>
        <span class="col-span-4">变换 / 冲突处置说明</span>
      </div>
      <div class="max-h-360px overflow-y-auto divide-y divide-[#0F172A]/[0.05] dark:divide-white/[0.06]">
        <div
          v-for="(col, idx) in computedModel.columns"
          :key="`${col.name}_${idx}`"
          class="grid grid-cols-12 items-center gap-8px px-12px py-6px text-12.5px"
          :class="
            col.tag === 'PUBLIC_RENAMED' || col.tag === 'PUBLIC_OVERWRITTEN'
              ? 'bg-[#FFFBEB]/60 dark:bg-amber-500/[0.07]'
              : ''
          "
        >
          <span class="col-span-1 font-mono text-11.5px text-[#64748B] tabular-nums">{{ idx + 1 }}</span>
          <span class="col-span-3 truncate font-mono text-[#0F172A] font-600 dark:text-[#F1F5F9]" :title="col.name">
            {{ col.name }}
          </span>
          <span class="col-span-2 truncate font-mono text-12px text-[#526074] dark:text-[#98A2B3]">
            {{ col.type }}
          </span>
          <div class="col-span-2">
            <NTag size="tiny" :bordered="false" :type="col.tagType">{{ col.tagLabel }}</NTag>
          </div>
          <span class="col-span-4 truncate text-12px text-[#526074] dark:text-[#98A2B3]" :title="col.detail">
            {{ col.detail }}
          </span>
        </div>
      </div>
    </div>
  </div>
</template>
