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

const SCENES: Array<{
  key: CreateScenePayload['scene'];
  title: string;
  term?: IntTermKey;
  badge: string;
  tone: string;
  desc: string;
  defaultView: string;
}> = [
  {
    key: 'BATCH_SINGLE' as const,
    title: '单表离线批同步',
    term: 'watermark',
    badge: 'DS 3.4.3 + Zeta',
    tone: 'border-[#0e42d2]/25 bg-[#0e42d2]/5 text-[#0e42d2]',
    desc: '经典全量 / 增量水位定时同步，支持逻辑模型一键生成 GA/DSJ 240 目标表与 213-① 自动核账。',
    defaultView: '默认进入「表单向导」态'
  },
  {
    key: 'STREAM_CDC' as const,
    title: '变更数据捕获（CDC）实时同步',
    term: 'cdc',
    badge: 'Zeta 常驻流',
    tone: 'border-amber-500/30 bg-amber-500/8 text-amber-700',
    desc: '秒级捕获 MySQL / PG / Oracle 数据库变更日志，支持断点存档（Savepoint）暂停与恢复。',
    defaultView: '支持表单/画布双向无缝切换'
  },
  {
    key: 'MULTI_TABLE' as const,
    title: '整库多表一体化同步',
    badge: '防物理删留痕',
    tone: 'border-emerald-500/30 bg-emerald-500/8 text-emerald-700',
    desc: '单作业捕获整库多张业务表并按表名动态路由，默认拦截源端物理删除操作满足政法留痕。',
    defaultView: '默认进入「拓扑画布」态'
  },
  {
    key: 'VIRTUAL_SOURCE' as const,
    title: '非关系源接入（Kafka/SFTP/HTTP）',
    term: 'virtual_table',
    badge: '虚拟表',
    tone: 'border-indigo-500/30 bg-indigo-500/8 text-indigo-700',
    desc: '基于虚拟表字段定义接入 Kafka 消息流、SFTP/FTP 传输包（自动过滤 .tmp）及内网 REST 接口。',
    defaultView: '默认进入「表单向导」态'
  },
  {
    key: 'TEMPLATE' as const,
    title: '政法标准场景模板库',
    term: 'ga240_cols',
    badge: '4 套开箱模板',
    tone: 'border-rose-500/30 bg-rose-500/8 text-rose-700',
    desc: '直接复用内置政法高频链路（含 GA 码表落码、201 双轨归一化、232 脏数据旁路、240 六大公共列）。',
    defaultView: '载入模板进入「拓扑画布」'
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
    title="新建数据同步任务 · 选择接入场景"
    style="width: 780px"
    @update:show="val => emit('update:show', val)"
  >
    <div class="flex flex-col gap-14px">
      <div class="text-12.5px text-slate-500">
        选择同步场景后将直接进入全屏「同步任务工作台」，可在工作台顶部随时在
        <b class="text-slate-700 dark:text-slate-200">表单向导 ↔ 拓扑画布 ↔ 作业脚本（HOCON）</b>
        <IntTermHelp term="hocon" />
        之间无缝切换。
      </div>

      <div class="grid grid-cols-1 gap-10px sm:grid-cols-2">
        <div
          v-for="sc in SCENES"
          :key="sc.key"
          class="cursor-pointer rd-10px border-2 p-12px transition-all"
          :class="
            selectedScene === sc.key
              ? 'border-[#0e42d2] bg-[#0e42d2]/[0.04] shadow-sm dark:border-blue-400 dark:bg-blue-500/10'
              : 'border-slate-200/90 hover:border-[#0e42d2]/45 dark:border-white/10'
          "
          @click="selectedScene = sc.key"
        >
          <div class="flex items-center justify-between gap-6px">
            <span class="inline-flex items-center gap-4px text-13.5px text-slate-800 font-700 dark:text-slate-100">
              <span>{{ sc.title }}</span>
              <IntTermHelp v-if="sc.term" :term="sc.term" />
            </span>
            <span class="shrink-0 rd-full border px-7px py-1px text-10.5px font-600" :class="sc.tone">
              {{ sc.badge }}
            </span>
          </div>
          <p class="mt-6px text-12px text-slate-500 leading-relaxed dark:text-slate-400">{{ sc.desc }}</p>
          <div class="mt-6px text-11px text-[#0e42d2] font-500 dark:text-blue-300">{{ sc.defaultView }}</div>
        </div>
      </div>

      <!-- 若选择模板库，展示 4 套政法标准模板供挑选 -->
      <div
        v-if="selectedScene === 'TEMPLATE'"
        class="rd-10px border border-slate-200/80 bg-slate-50/70 p-12px dark:border-white/10 dark:bg-white/[0.03]"
      >
        <div class="mb-8px text-12px text-slate-600 font-600 dark:text-slate-300">选择要载入工作台的政法标准模板：</div>
        <NSpin :show="tplLoading">
          <div class="grid grid-cols-1 gap-8px sm:grid-cols-2">
            <div
              v-for="tpl in templates"
              :key="tpl.templateCode"
              class="cursor-pointer rd-8px border p-10px transition-colors"
              :class="
                selectedTplCode === tpl.templateCode
                  ? 'border-[#0e42d2] bg-white shadow-xs dark:border-blue-400 dark:bg-[#181b22]'
                  : 'border-slate-200 bg-white/60 hover:border-[#0e42d2]/40 dark:border-white/10 dark:bg-transparent'
              "
              @click="selectedTplCode = tpl.templateCode"
            >
              <div class="flex items-center justify-between gap-6px">
                <span class="text-12.5px font-600">{{ tpl.name }}</span>
                <NTag size="tiny" type="info">{{ JOB_MODE_LABEL[tpl.jobMode] || tpl.jobMode }}</NTag>
              </div>
              <div class="mt-4px text-11px text-slate-500">{{ tpl.desc }}</div>
            </div>
          </div>
        </NSpin>
      </div>

      <NFormItem label="任务名称（选填，可在工作台随时修改）" label-placement="top" :show-feedback="false">
        <NInput v-model:value="jobName" placeholder="例如：旅馆住宿记录 ODS 贴源同步" />
      </NFormItem>
    </div>

    <template #footer>
      <NSpace justify="end">
        <NButton @click="emit('update:show', false)">取消</NButton>
        <NButton type="primary" @click="handleConfirm">进入同步任务工作台 →</NButton>
      </NSpace>
    </template>
  </NModal>
</template>
