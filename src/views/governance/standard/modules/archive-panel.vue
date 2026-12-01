<script setup lang="ts">
import { onMounted, ref } from 'vue';
import { fetchStdArchives } from '@/service/api/governance';
import { TARGET_TYPE_LABEL_MAP } from '../components/std-constants';

defineOptions({ name: 'StdArchivePanel' });

const loading = ref(false);
const targetType = ref<string | null>(null);
const finalStatus = ref<string | null>(null);
const keyword = ref('');
const archives = ref<Api.GovernanceStandard.StdArchive[]>([]);
const inspectItem = ref<Api.GovernanceStandard.StdArchive | null>(null);
const inspectShow = ref(false);

async function loadArchives() {
  loading.value = true;
  try {
    const { data, error } = await fetchStdArchives({
      targetType: targetType.value || undefined,
      finalStatus: finalStatus.value || undefined,
      keyword: keyword.value || undefined
    });
    if (!error && data) {
      archives.value = data;
    }
  } finally {
    loading.value = false;
  }
}

function openInspect(row: Api.GovernanceStandard.StdArchive) {
  inspectItem.value = row;
  inspectShow.value = true;
}

defineExpose({ reload: loadArchives });

onMounted(loadArchives);
</script>

<template>
  <div class="flex-col-stretch gap-10px">
    <NAlert type="info" :bordered="false" class="text-12px">
      依据
      <b>GA/T 541-2011 §7.3</b>
      ，本库为
      <b>Append-Only 不可变永久归档库</b>
      （无物理删除入口），永久留存所有已废止标准、升版替代旧版、未批准提案及其完整属性、绑定规则链、码值明细与审批日志；已归档内部标识符永不复用。
    </NAlert>

    <div class="flex flex-wrap items-center gap-8px">
      <NInput
        v-model:value="keyword"
        placeholder="搜索内部标识符 / 名称 / 归档原因..."
        size="small"
        clearable
        class="w-260px"
        @keyup.enter="loadArchives"
      />
      <NSelect
        v-model:value="targetType"
        size="small"
        clearable
        class="w-130px"
        placeholder="对象类型"
        :options="[
          { label: '数据元 DE', value: 'DE' },
          { label: '限定词 DQ', value: 'DQ' },
          { label: '代码集 CS', value: 'CODE_SET' }
        ]"
        @update:value="loadArchives"
      />
      <NSelect
        v-model:value="finalStatus"
        size="small"
        clearable
        class="w-130px"
        placeholder="归档终态"
        :options="[
          { label: '历史替代', value: '历史替代' },
          { label: '废止', value: '废止' },
          { label: '未批准', value: '未批准' }
        ]"
        @update:value="loadArchives"
      />
      <NButton size="small" @click="loadArchives">查询</NButton>
    </div>

    <NSpin :show="loading">
      <NTable size="small" :bordered="false" :single-line="false">
        <thead>
          <tr>
            <th class="w-100px">类型</th>
            <th class="w-130px">内部标识符</th>
            <th>中文名称</th>
            <th class="w-90px">归档版本</th>
            <th class="w-100px">归档终态</th>
            <th class="w-130px">替代关系 (Replace-of)</th>
            <th>归档原因</th>
            <th class="w-150px">归档时间</th>
            <th class="w-90px">快照</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="row in archives" :key="String(row.archiveId)">
            <td>
              <NTag size="tiny" type="info">{{ TARGET_TYPE_LABEL_MAP[row.targetType] || row.targetType }}</NTag>
            </td>
            <td class="font-mono font-semibold">{{ row.internalId }}</td>
            <td class="font-medium">{{ row.cnName }}</td>
            <td class="font-mono text-12px">V{{ row.versionLabel }}</td>
            <td>
              <NTag
                size="small"
                :type="row.finalStatus === '未批准' ? 'error' : row.finalStatus === '历史替代' ? 'warning' : 'default'"
              >
                {{ row.finalStatus }}
              </NTag>
            </td>
            <td class="font-mono text-12px text-primary">{{ row.replacedBy || '-' }}</td>
            <td class="text-12px text-slate-600 dark:text-slate-300">{{ row.reason || '-' }}</td>
            <td class="font-mono text-11px text-slate-500">{{ row.archivedTime }}</td>
            <td>
              <NButton size="tiny" secondary type="primary" @click="openInspect(row)">查验快照</NButton>
            </td>
          </tr>
        </tbody>
      </NTable>
      <NEmpty v-if="!loading && archives.length === 0" description="暂无永久历史归档记录" class="py-24px" />
    </NSpin>

    <NDrawer v-model:show="inspectShow" :width="720" placement="right">
      <NDrawerContent
        v-if="inspectItem"
        :title="`永久归档快照 · ${inspectItem.internalId} (${inspectItem.cnName})`"
        closable
      >
        <div class="flex-col gap-12px">
          <NDescriptions bordered size="small" :column="2">
            <NDescriptionsItem label="归档终态">{{ inspectItem.finalStatus }}</NDescriptionsItem>
            <NDescriptionsItem label="归档版本">V{{ inspectItem.versionLabel }}</NDescriptionsItem>
            <NDescriptionsItem label="替代对象">{{ inspectItem.replacedBy || '-' }}</NDescriptionsItem>
            <NDescriptionsItem label="归档操作人">{{ inspectItem.archivedByName || '-' }}</NDescriptionsItem>
            <NDescriptionsItem label="归档原因" :span="2">{{ inspectItem.reason || '-' }}</NDescriptionsItem>
          </NDescriptions>

          <NCard size="small" title="完整属性与三大绑定只读 JSON 快照">
            <pre class="max-h-340px overflow-auto rounded bg-slate-900 p-10px font-mono text-11px text-sky-300">{{
              JSON.stringify(inspectItem.snapshotJson, null, 2)
            }}</pre>
          </NCard>

          <NCard v-if="inspectItem.auditLogs?.length" size="small" title="关联 GA/T 541 完整审批链">
            <NTimeline>
              <NTimelineItem
                v-for="(log, i) in inspectItem.auditLogs"
                :key="i"
                :title="`[${log.role}] ${log.operator} · ${log.action}`"
                :content="log.opinion"
                :time="log.time"
              />
            </NTimeline>
          </NCard>
        </div>
      </NDrawerContent>
    </NDrawer>
  </div>
</template>
