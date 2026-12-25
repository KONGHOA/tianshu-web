<script setup lang="ts">
import { onMounted, ref, watch } from 'vue';
import { fetchIntJobTemplates } from '@/service/api/integration';
import { type IntTermKey, JOB_MODE_LABEL } from './int-constants';
import IntTermHelp from './int-term-help.vue';

defineOptions({ name: 'IntCreateSceneModal' });

export interface CreateScenePayload {
  scene: 'BATCH_SINGLE' | 'STREAM_CDC' | 'MULTI_TABLE' | 'VIRTUAL_SOURCE' | 'TEMPLATE';
  jobName: string;
  templateCode?: string;
}

const props = defineProps<{
  show: boolean;
}>();

const emit = defineEmits<{
  (e: 'update:show', val: boolean): void;
  (e: 'launch', payload: CreateScenePayload): void;
}>();

const selectedScene = ref<CreateScenePayload['scene']>('BATCH_SINGLE');
const jobName = ref('');
const selectedTplCode = ref<string>('');
const templates = ref<Api.Integration.JobTemplate[]>([]);
const tplLoading = ref(false);

const CORE_SCENES: Array<{
  key: Exclude<CreateScenePayload['scene'], 'TEMPLATE'>;
  title: string;
  term?: IntTermKey;
  badge: string;
  desc: string;
  defaultView: string;
}> = [
  {
    key: 'BATCH_SINGLE',
    title: '单表离线批同步',
    term: 'watermark',
    badge: '集群定时',
    desc: '经典全量 / 增量水位定时同步，支持基于逻辑模型一键建标准目标表并自动发起数据对账。',
    defaultView: '进入「表单向导」'
  },
  {
    key: 'STREAM_CDC',
    title: '变更数据捕获（CDC）实时同步',
    term: 'cdc',
    badge: '实时常驻',
    desc: '秒级捕获 MySQL / PG / Oracle 数据库变更日志，支持断点存档暂停与断点续跑恢复。',
    defaultView: '表单 / 画布自由切换'
  },
  {
    key: 'MULTI_TABLE',
    title: '整库多表一体化同步',
    badge: '防物理删留痕',
    desc: '单作业捕获整库多张业务表并按表名动态路由，默认拦截源端物理删除操作满足合规留痕。',
    defaultView: '进入「拓扑画布」'
  },
  {
    key: 'VIRTUAL_SOURCE',
    title: '非关系源接入（Kafka / SFTP / HTTP）',
    term: 'virtual_table',
    badge: '虚拟表',
    desc: '基于虚拟表字段定义接入 Kafka 消息流、SFTP/FTP 传输包（自动过滤 .tmp）及内网 REST 接口。',
    defaultView: '进入「表单向导」'
  }
];

async function ensureTemplates() {
  if (templates.value.length > 0) return;
  tplLoading.value = true;
  try {
    const { data, error } = await fetchIntJobTemplates();
    if (!error && data) {
      templates.value = data;
      if (!selectedTplCode.value && data.length) {
        selectedTplCode.value = data[0].templateCode;
      }
    }
  } finally {
    tplLoading.value = false;
  }
}

watch(
  () => props.show,
  visible => {
    if (visible) {
      jobName.value = '';
      ensureTemplates();
    }
  }
);

onMounted(() => {
  ensureTemplates();
});

function handleConfirm() {
  emit('launch', {
    scene: selectedScene.value,
    jobName: jobName.value.trim(),
    templateCode: selectedScene.value === 'TEMPLATE' ? selectedTplCode.value : undefined
  });
  emit('update:show', false);
}
</script>

<template>
  <NModal
    :show="show"
    preset="card"
    title="新建同步任务"
    style="width: 760px; max-width: 94vw"
    @update:show="val => emit('update:show', val)"
  >
    <div class="flex flex-col gap-16px">
      <div class="text-13px text-[#526074] leading-relaxed dark:text-[#98A2B3]">
        选择接入场景后将直接进入全屏「同步任务工作台」，可在顶栏随时切换
        <span class="text-[#0F172A] font-600 dark:text-slate-100">表单向导 · 拓扑画布 · 作业脚本</span>
        <IntTermHelp term="hocon" class="ml-3px" />
        。
      </div>

      <!-- 2×2 核心场景矩阵（克制单色秩序 + 统一矢量图标） -->
      <div class="grid grid-cols-1 gap-10px sm:grid-cols-2" role="radiogroup" aria-label="选择同步接入场景">
        <button
          v-for="sc in CORE_SCENES"
          :key="sc.key"
          type="button"
          role="radio"
          :aria-checked="selectedScene === sc.key"
          class="scene-card group relative flex flex-col gap-8px rd-12px border p-14px text-left transition-all focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
          :class="selectedScene === sc.key ? 'is-selected' : ''"
          @click="selectedScene = sc.key"
        >
          <div class="flex items-start justify-between gap-8px">
            <div class="min-w-0 flex items-center gap-8px">
              <span class="scene-icon-tile shrink-0" :class="selectedScene === sc.key ? 'is-selected' : ''">
                <icon-carbon-data-base v-if="sc.key === 'BATCH_SINGLE'" class="text-15px" />
                <icon-carbon-flash v-else-if="sc.key === 'STREAM_CDC'" class="text-15px" />
                <icon-carbon-layers v-else-if="sc.key === 'MULTI_TABLE'" class="text-15px" />
                <icon-carbon-plug v-else class="text-15px" />
              </span>
              <span
                class="inline-flex min-w-0 items-center gap-4px text-13.5px text-[#0F172A] font-600 leading-snug dark:text-slate-100"
              >
                <span class="truncate">{{ sc.title }}</span>
                <IntTermHelp v-if="sc.term" :term="sc.term" />
              </span>
            </div>
            <span
              class="shrink-0 rd-full px-7px py-2px text-11px font-500"
              :class="
                selectedScene === sc.key
                  ? 'bg-primary/12 text-primary'
                  : 'bg-[#F1F5F9] text-[#526074] dark:bg-white/[0.08] dark:text-[#98A2B3]'
              "
            >
              {{ sc.badge }}
            </span>
          </div>

          <p class="m-0 text-12.5px text-[#526074] leading-relaxed dark:text-[#98A2B3]">
            {{ sc.desc }}
          </p>

          <div class="mt-auto flex items-center justify-between pt-2px text-11.5px">
            <span class="text-[#526074] dark:text-[#98A2B3]">{{ sc.defaultView }}</span>
            <span v-if="selectedScene === sc.key" class="inline-flex items-center gap-3px text-primary font-600">
              <icon-carbon-checkmark-filled class="text-13px" />
              已选择
            </span>
          </div>
        </button>
      </div>

      <!-- 全宽第 5 场景：从标准场景模板库创建（均衡收口，零空白洞） -->
      <div class="scene-card rd-12px border transition-all" :class="selectedScene === 'TEMPLATE' ? 'is-selected' : ''">
        <button
          type="button"
          role="radio"
          :aria-checked="selectedScene === 'TEMPLATE'"
          class="w-full flex cursor-pointer items-start justify-between gap-12px border-0 bg-transparent p-14px text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
          @click="selectedScene = 'TEMPLATE'"
        >
          <div class="min-w-0 flex items-start gap-10px">
            <span class="scene-icon-tile mt-1px shrink-0" :class="selectedScene === 'TEMPLATE' ? 'is-selected' : ''">
              <icon-carbon-document-add class="text-15px" />
            </span>
            <div class="min-w-0 flex flex-col gap-3px">
              <div class="flex flex-wrap items-center gap-6px">
                <span class="text-13.5px text-[#0F172A] font-600 dark:text-slate-100">从标准场景模板库创建</span>
                <IntTermHelp term="ga240_cols" />
                <span
                  class="rd-full px-7px py-1px text-11px font-500"
                  :class="
                    selectedScene === 'TEMPLATE'
                      ? 'bg-primary/12 text-primary'
                      : 'bg-[#F1F5F9] text-[#526074] dark:bg-white/[0.08] dark:text-[#98A2B3]'
                  "
                >
                  {{ templates.length || 4 }} 套开箱模板
                </span>
              </div>
              <p class="m-0 text-12.5px text-[#526074] leading-relaxed dark:text-[#98A2B3]">
                直接复用内置高频接入链路（含标准码表落码、双轨归一化、异常数据双路分流与标准管理公共列），载入后进入拓扑画布。
              </p>
            </div>
          </div>
          <span
            v-if="selectedScene === 'TEMPLATE'"
            class="mt-2px inline-flex shrink-0 items-center gap-3px text-12px text-primary font-600"
          >
            <icon-carbon-checkmark-filled class="text-14px" />
            已选择
          </span>
        </button>

        <div
          v-if="selectedScene === 'TEMPLATE'"
          class="border-t border-[#E2E8F0]/80 px-14px pb-14px pt-12px dark:border-white/10"
        >
          <div class="mb-8px text-12px text-[#526074] font-600 dark:text-[#98A2B3]">选择要载入工作台的标准模板</div>
          <NSpin :show="tplLoading">
            <div class="grid grid-cols-1 gap-8px sm:grid-cols-2">
              <button
                v-for="tpl in templates"
                :key="tpl.templateCode"
                type="button"
                class="flex cursor-pointer flex-col gap-4px rd-8px border p-10px text-left transition-colors focus-visible:outline-2 focus-visible:outline-primary"
                :class="
                  selectedTplCode === tpl.templateCode
                    ? 'border-primary bg-white shadow-[0_1px_3px_rgba(15,23,42,0.06)] dark:bg-[#232327]'
                    : 'border-[#E2E8F0] bg-[#FAFBFD] hover:border-primary/45 dark:border-white/10 dark:bg-white/[0.03]'
                "
                @click="selectedTplCode = tpl.templateCode"
              >
                <div class="w-full flex items-center justify-between gap-6px">
                  <span class="truncate text-12.5px text-[#0F172A] font-600 dark:text-slate-100">{{ tpl.name }}</span>
                  <span
                    class="shrink-0 rd-full bg-[#F1F5F9] px-6px py-1px text-10.5px text-[#526074] font-500 dark:bg-white/10 dark:text-slate-300"
                  >
                    {{ JOB_MODE_LABEL[tpl.jobMode] || tpl.jobMode }}
                  </span>
                </div>
                <div class="text-11.5px text-[#526074] leading-snug dark:text-[#98A2B3]">{{ tpl.desc }}</div>
              </button>
            </div>
          </NSpin>
        </div>
      </div>

      <NFormItem label="任务名称（选填，可在工作台随时修改）" label-placement="top" :show-feedback="false">
        <NInput v-model:value="jobName" placeholder="例如：旅馆住宿记录贴源同步" clearable />
      </NFormItem>
    </div>

    <template #footer>
      <div class="flex items-center justify-end gap-8px">
        <NButton @click="emit('update:show', false)">取消</NButton>
        <NButton type="primary" @click="handleConfirm">
          进入工作台
          <template #icon>
            <icon-carbon-arrow-right />
          </template>
        </NButton>
      </div>
    </template>
  </NModal>
</template>

<style scoped>
.scene-card {
  cursor: pointer;
  background-color: #ffffff;
  border-color: rgba(15, 23, 42, 0.1);
}

.scene-card:hover:not(.is-selected) {
  border-color: rgba(var(--primary-color), 0.42);
  background-color: #fafbfd;
}

.scene-card.is-selected {
  border-color: rgb(var(--primary-color));
  background-color: rgba(var(--primary-color), 0.035);
  box-shadow: 0 0 0 1px rgba(var(--primary-color), 0.18);
}

:global(.dark) .scene-card {
  background-color: #1c1c1e;
  border-color: rgba(255, 255, 255, 0.1);
}

:global(.dark) .scene-card:hover:not(.is-selected) {
  border-color: rgba(var(--primary-color), 0.5);
  background-color: rgba(255, 255, 255, 0.04);
}

:global(.dark) .scene-card.is-selected {
  border-color: rgb(var(--primary-color));
  background-color: rgba(var(--primary-color), 0.12);
}

.scene-icon-tile {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 28px;
  height: 28px;
  border-radius: 8px;
  background-color: #f1f5f9;
  color: #475569;
  transition:
    background-color 0.16s ease,
    color 0.16s ease;
}

.scene-icon-tile.is-selected {
  background-color: rgb(var(--primary-color));
  color: #ffffff;
}

:global(.dark) .scene-icon-tile {
  background-color: rgba(255, 255, 255, 0.08);
  color: #cbd5e1;
}

:global(.dark) .scene-icon-tile.is-selected {
  background-color: rgb(var(--primary-color));
  color: #ffffff;
}
</style>
