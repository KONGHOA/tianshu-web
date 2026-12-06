<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import {
  fetchAutoFillDq,
  fetchFormalCheckDq,
  fetchSaveStdQualifier,
  fetchStdDocuments
} from '@/service/api/governance';
import { useAuthStore } from '@/store/modules/auth';
import { DQ_CATEGORY_OPTIONS, STD_STATUS_TAG_MAP } from './std-constants';
import StdFieldLabel from './std-field-label.vue';

defineOptions({ name: 'StdDqFormDrawer' });

interface Props {
  qualifier?: Api.GovernanceStandard.StdQualifier | null;
  resubmitOrder?: Api.GovernanceStandard.StdChangeOrder | null;
}

const props = withDefaults(defineProps<Props>(), {
  qualifier: null,
  resubmitOrder: null
});

const show = defineModel<boolean>('show', { default: false });
const emit = defineEmits<{ (e: 'saved', payload?: Record<string, any>): void }>();

const authStore = useAuthStore();

const activeTab = ref<'basic' | 'manage'>('basic');
const loading = ref(false);
const saving = ref(false);
const form = ref<Record<string, any>>({});
const charOptions = ref<Api.GovernanceStandard.PinyinCharOption[]>([]);
const disambigTrace = ref('');
const formalReport = ref<Api.GovernanceStandard.FormalCheckReport | null>(null);
const docs = ref<Api.GovernanceStandard.StdDocument[]>([]);
const isStandardStatus = ref(false);

const docOptions = computed(() =>
  docs.value.map(d => ({
    label: `${d.docCode} · ${d.docName}`,
    value: d.docId
  }))
);

function createEmpty() {
  const user = authStore.userInfo.user;
  return {
    dqId: null as CommonType.IdType | null,
    internalId: '',
    cnName: '',
    cnPinyin: '',
    identifier: '',
    category: '角色',
    synonyms: '',
    description: '',
    disambigNote: '',
    majorVer: 1,
    minorVer: 0,
    status: '原始',
    submitOrg: user?.deptName || '湖南省公安厅',
    registerOrg: '湖南省公安厅数据标准注册中心',
    drafter: user?.nickName || user?.userName || '',
    approveDate: '',
    docId: null as CommonType.IdType | null,
    remark: '',
    changeReason: ''
  };
}

async function runFormalCheck() {
  if (!form.value.cnName && !form.value.identifier) {
    formalReport.value = null;
    return;
  }
  const { data, error } = await fetchFormalCheckDq(form.value);
  if (!error && data) {
    formalReport.value = data;
  }
}

async function initForm() {
  activeTab.value = 'basic';
  loading.value = true;
  charOptions.value = [];
  disambigTrace.value = '';
  try {
    const dRes = await fetchStdDocuments();
    if (!dRes.error && dRes.data) docs.value = dRes.data;

    if (props.resubmitOrder?.snapshotAfter) {
      const ent = props.resubmitOrder.snapshotAfter.entity || props.resubmitOrder.snapshotAfter;
      form.value = { ...createEmpty(), ...ent, changeReason: props.resubmitOrder.changeReason || '' };
      isStandardStatus.value = props.resubmitOrder.actionType === 'CHANGE';
    } else if (props.qualifier) {
      form.value = { ...createEmpty(), ...props.qualifier, changeReason: '' };
      disambigTrace.value = props.qualifier.disambigNote || '';
      isStandardStatus.value = props.qualifier.status === '标准';
    } else {
      form.value = createEmpty();
      isStandardStatus.value = false;
    }
    await runFormalCheck();
  } finally {
    loading.value = false;
  }
}

async function handleAutoFill(selectedSyllables?: string[]) {
  const cn = (form.value.cnName || '').trim();
  if (!cn) return;
  const { data, error } = await fetchAutoFillDq({
    cnName: cn,
    selectedSyllables,
    excludeId: form.value.dqId
  });
  if (!error && data) {
    charOptions.value = data.charOptions || [];
    form.value.cnPinyin = data.cnPinyin;
    form.value.identifier = data.identifier;
    form.value.disambigNote = data.trace;
    disambigTrace.value = data.trace;
    await runFormalCheck();
  }
}

function handlePickPolyphone(idx: number, syl: string) {
  if (!charOptions.value[idx]) return;
  charOptions.value[idx].selected = syl;
  handleAutoFill(charOptions.value.map(o => o.selected));
}

async function handleSubmit(submitForApproval: boolean) {
  if (!form.value.cnName?.trim() || !form.value.description?.trim()) {
    activeTab.value = 'basic';
    window.$message?.warning('请填写中文名称与业务说明');
    return;
  }
  saving.value = true;
  try {
    const { data, error } = await fetchSaveStdQualifier({
      ...form.value,
      submitForApproval,
      resubmitOrderId: props.resubmitOrder?.orderId || null
    });
    if (!error) {
      if (data?.mode === 'STAGING_CHANGE_ORDER') {
        window.$message?.success('已提交限定词变更审批单，审批期间原标准不受影响');
      } else if (data?.mode === 'SUBMITTED') {
        window.$message?.success('限定词已保存并提交审批');
      } else {
        window.$message?.success('限定词草稿已保存');
      }
      show.value = false;
      emit('saved', { ...data, cnName: form.value.cnName });
    }
  } finally {
    saving.value = false;
  }
}

watch(show, val => {
  if (val) initForm();
});
</script>

<template>
  <NDrawer v-model:show="show" :width="760" placement="right" :mask-closable="false">
    <NDrawerContent closable :native-scrollbar="false">
      <template #header>
        <div class="flex flex-wrap items-center gap-8px">
          <span class="font-semibold text-16px">{{ qualifier ? '编辑限定词' : '注册限定词' }}</span>
          <StdFieldLabel
            label=""
            tip="遵循 16 项限定词标准属性规范及拼音首字母最短不重自动消歧算法；日常注册填完「基础属性」即可提交"
          />
          <template v-if="form.internalId">
            <NTag size="small" type="primary" :bordered="false" class="font-mono">
              {{ form.internalId }} · V{{ form.majorVer ?? 1 }}.{{ form.minorVer ?? 0 }}
            </NTag>
            <NTag size="small" :bordered="false" :type="STD_STATUS_TAG_MAP[form.status] || 'default'">
              {{ form.status || '原始' }}
            </NTag>
          </template>
        </div>
      </template>

      <NSpin :show="loading">
        <div class="flex flex-col gap-16px pb-12px">
          <!-- 标准态变更 / 退回重提提示条 -->
          <div v-if="isStandardStatus || resubmitOrder" class="flex flex-col gap-12px">
            <NAlert
              v-if="isStandardStatus"
              type="warning"
              :bordered="false"
              :title="`限定词标准变更（现行版本 V${form.majorVer ?? 1}.${form.minorVer ?? 0}）`"
            >
              <span class="text-12px">审批通过前原已发布限定词不受影响，批准后自动升级版本并留存历史快照。</span>
            </NAlert>
            <NFormItem required :show-feedback="false">
              <template #label>
                <StdFieldLabel label="变更原因" tip="说明本次修订或退回重提的具体依据，将记入审批记录与历史归档" />
              </template>
              <NInput v-model:value="form.changeReason" placeholder="请输入变更或修改原因..." />
            </NFormItem>
          </div>

          <!-- 清爽双页签分层填写 -->
          <NTabs v-model:value="activeTab" type="line" animated>
            <!-- 页签一：基础属性（标识与消歧 · 定义说明） -->
            <NTabPane name="basic" tab="基础属性">
              <div class="flex flex-col gap-24px pt-6px">
                <!-- 分组 1：基础标识与消歧 -->
                <section>
                  <div class="mb-14px flex items-center gap-8px border-b border-slate-100 pb-8px dark:border-slate-800">
                    <span class="h-14px w-3px rounded-full bg-primary" />
                    <span class="font-semibold text-14px text-slate-800 dark:text-slate-100">基础标识与消歧</span>
                  </div>

                  <div class="grid grid-cols-1 items-start gap-x-18px gap-y-14px md:grid-cols-2">
                    <NFormItem required :show-feedback="false">
                      <template #label>
                        <StdFieldLabel
                          label="中文名称"
                          tip="第 3 项：全库唯一，输入失焦后自动生成各字拼音并执行最短不重消歧"
                        />
                      </template>
                      <NInput v-model:value="form.cnName" placeholder="如：承租人" @blur="handleAutoFill()" />
                    </NFormItem>

                    <NFormItem required :show-feedback="false">
                      <template #label>
                        <StdFieldLabel
                          label="限定词标识符"
                          tip="第 5 项：纯小写字母，遵循最短不重算法逐字扩展，禁止补数字"
                        />
                      </template>
                      <NInputGroup>
                        <NInput
                          v-model:value="form.identifier"
                          placeholder="如：czr / chzr / czur"
                          class="font-mono font-semibold text-primary"
                          @blur="runFormalCheck"
                        />
                        <NButton secondary @click="handleAutoFill()">消歧生成</NButton>
                      </NInputGroup>
                    </NFormItem>

                    <NFormItem :show-feedback="false">
                      <template #label>
                        <StdFieldLabel
                          label="各字拼音"
                          tip="第 4 项：各汉字拼音以空格分隔，作为最短不重消歧算法的输入基准"
                        />
                      </template>
                      <NInput v-model:value="form.cnPinyin" placeholder="如：cheng zu ren" class="font-mono" />
                    </NFormItem>

                    <NFormItem :show-feedback="false">
                      <template #label>
                        <StdFieldLabel label="语义分类" tip="第 2 项：按限定词语义类别划分" />
                      </template>
                      <NSelect v-model:value="form.category" :options="DQ_CATEGORY_OPTIONS" clearable />
                    </NFormItem>

                    <!-- 多音字校正条（仅存在多音字时浮现） -->
                    <div
                      v-if="charOptions.some(c => c.options.length > 1)"
                      class="flex flex-wrap items-center gap-8px rounded-6px bg-amber-50/70 px-12px py-8px text-12px md:col-span-2 dark:bg-amber-950/30"
                    >
                      <span class="font-medium text-amber-700 dark:text-amber-300">多音字校正：</span>
                      <template v-for="(opt, idx) in charOptions" :key="`${opt.ch}-${idx}`">
                        <span
                          v-if="opt.options.length > 1"
                          class="inline-flex items-center gap-4px rounded border border-amber-300/60 bg-white/70 px-6px py-2px dark:bg-slate-900/50"
                        >
                          <b>{{ opt.ch }}</b>
                          <NTag
                            v-for="syl in opt.options"
                            :key="syl"
                            size="tiny"
                            class="cursor-pointer"
                            :type="opt.selected === syl ? 'primary' : 'default'"
                            @click="handlePickPolyphone(idx, syl)"
                          >
                            {{ syl }}
                          </NTag>
                        </span>
                      </template>
                    </div>

                    <!-- 消歧演算轨迹条（仅存在演算轨迹时轻柔展示） -->
                    <div
                      v-if="disambigTrace"
                      class="rounded-6px bg-emerald-50/70 px-12px py-8px font-mono text-12px text-emerald-800 md:col-span-2 dark:bg-emerald-950/30 dark:text-emerald-200"
                    >
                      消歧演算轨迹：{{ disambigTrace }}
                    </div>

                    <NFormItem :show-feedback="false">
                      <template #label>
                        <StdFieldLabel label="同义词" tip="第 6 项：多个业务别名用英文逗号分隔，参与全库查重" />
                      </template>
                      <NInput v-model:value="form.synonyms" placeholder="如：房东,出租方" />
                    </NFormItem>

                    <NFormItem :show-feedback="false">
                      <template #label>
                        <StdFieldLabel
                          label="内部标识符"
                          tip="第 1 项：保存/提交时系统自动生成 DQ+5位 唯一编号（永不复用）"
                        />
                      </template>
                      <NInput :value="form.internalId" disabled placeholder="保存后自动发号" class="font-mono" />
                    </NFormItem>
                  </div>
                </section>

                <!-- 分组 2：定义与说明 -->
                <section>
                  <div class="mb-14px flex items-center gap-8px border-b border-slate-100 pb-8px dark:border-slate-800">
                    <span class="h-14px w-3px rounded-full bg-primary" />
                    <span class="font-semibold text-14px text-slate-800 dark:text-slate-100">定义与说明</span>
                  </div>

                  <div class="grid grid-cols-1 gap-y-14px">
                    <NFormItem required :show-feedback="false">
                      <template #label>
                        <StdFieldLabel label="业务说明" tip="第 7 项：精确界定该限定词对数据元对象类词的业务限定语义" />
                      </template>
                      <NInput
                        v-model:value="form.description"
                        type="textarea"
                        :rows="2"
                        placeholder="如：限定数据元对象类词为业务中的承租方主体"
                        @blur="runFormalCheck"
                      />
                    </NFormItem>

                    <NFormItem :show-feedback="false">
                      <template #label>
                        <StdFieldLabel
                          label="消歧说明"
                          tip="第 8 项：系统自动记录重名冲突与逐字扩展结论，可按需手动补充"
                        />
                      </template>
                      <NInput v-model:value="form.disambigNote" placeholder="自动记录重名冲突与逐字扩展说明" />
                    </NFormItem>
                  </div>
                </section>
              </div>
            </NTabPane>

            <!-- 页签二：管理信息 -->
            <NTabPane name="manage" tab="管理信息">
              <div class="flex flex-col gap-24px pt-6px">
                <section>
                  <div class="mb-14px flex items-center gap-8px border-b border-slate-100 pb-8px dark:border-slate-800">
                    <span class="h-14px w-3px rounded-full bg-primary" />
                    <span class="font-semibold text-14px text-slate-800 dark:text-slate-100">登记与版本</span>
                  </div>

                  <div class="grid grid-cols-1 items-start gap-x-18px gap-y-14px md:grid-cols-2">
                    <NFormItem required :show-feedback="false">
                      <template #label>
                        <StdFieldLabel label="提交机构" tip="第 11 项：默认自动带出当前登录人所属部门" />
                      </template>
                      <NInput v-model:value="form.submitOrg" placeholder="默认当前所属部门" @blur="runFormalCheck" />
                    </NFormItem>

                    <NFormItem :show-feedback="false">
                      <template #label>
                        <StdFieldLabel label="注册机构" tip="第 12 项：负责形式审查与标准登记的注册管理机构" />
                      </template>
                      <NInput v-model:value="form.registerOrg" />
                    </NFormItem>

                    <NFormItem :show-feedback="false">
                      <template #label>
                        <StdFieldLabel label="主要起草人" tip="第 13 项：默认自动带出当前登录人姓名" />
                      </template>
                      <NInput v-model:value="form.drafter" placeholder="默认当前登录人" />
                    </NFormItem>

                    <NFormItem :show-feedback="false">
                      <template #label>
                        <StdFieldLabel
                          label="标准依据文档"
                          tip="第 15 项：关联引用的国家标准、行业标准或地方规范文件"
                        />
                      </template>
                      <NSelect
                        v-model:value="form.docId"
                        :options="docOptions"
                        filterable
                        clearable
                        placeholder="选择引用的标准依据文档"
                      />
                    </NFormItem>

                    <NFormItem :show-feedback="false">
                      <template #label>
                        <StdFieldLabel label="版本号" tip="第 9 项：遵循标准生命周期版本管控，审批变更后自动升版" />
                      </template>
                      <NInput :value="`V${form.majorVer ?? 1}.${form.minorVer ?? 0}`" disabled class="font-mono" />
                    </NFormItem>

                    <NFormItem :show-feedback="false">
                      <template #label>
                        <StdFieldLabel label="当前状态" tip="第 10 项：遵循标准变更审批生命周期自动流转" />
                      </template>
                      <NTag :type="STD_STATUS_TAG_MAP[form.status] || 'default'" :bordered="false" size="medium">
                        {{ form.status || '原始' }}
                      </NTag>
                    </NFormItem>

                    <NFormItem :show-feedback="false">
                      <template #label>
                        <StdFieldLabel label="批准日期" tip="第 14 项：终审批准生效后由系统自动写入 YYYYMMDD" />
                      </template>
                      <NInput
                        v-model:value="form.approveDate"
                        :disabled="!qualifier"
                        placeholder="终审通过后自动写入"
                        class="font-mono"
                      />
                    </NFormItem>

                    <NFormItem class="md:col-span-2" :show-feedback="false">
                      <template #label>
                        <StdFieldLabel label="备注" tip="第 16 项：补充填写使用说明、版本变更注意事项等附加信息" />
                      </template>
                      <NInput v-model:value="form.remark" type="textarea" :rows="2" placeholder="可选填写补充备注..." />
                    </NFormItem>
                  </div>
                </section>
              </div>
            </NTabPane>
          </NTabs>
        </div>
      </NSpin>

      <template #footer>
        <div class="flex w-full flex-wrap items-center justify-between gap-10px">
          <!-- 左侧：紧凑的形式校验弹窗胶囊 -->
          <NPopover trigger="click" placement="top-start" :width="440">
            <template #trigger>
              <NButton size="small" quaternary @click="!formalReport && runFormalCheck()">
                <span class="inline-flex items-center gap-6px text-12px">
                  <span
                    class="inline-block h-7px w-7px rounded-full"
                    :class="
                      !formalReport
                        ? 'bg-slate-400'
                        : formalReport.passed
                          ? formalReport.warningCount > 0
                            ? 'bg-amber-500'
                            : 'bg-emerald-500'
                          : 'bg-rose-500'
                    "
                  />
                  <span v-if="!formalReport">形式校验</span>
                  <span v-else-if="formalReport.passed">
                    形式校验通过{{ formalReport.warningCount > 0 ? `（${formalReport.warningCount} 项提醒）` : '' }}
                  </span>
                  <span v-else class="text-rose-600 dark:text-rose-400">
                    形式校验：{{ formalReport.errorCount }} 项待修正
                  </span>
                </span>
              </NButton>
            </template>

            <div class="flex flex-col gap-10px">
              <div class="flex items-center justify-between">
                <span class="font-semibold text-13px">限定词前置形式校验（4 项）</span>
                <NButton size="tiny" secondary type="primary" @click="runFormalCheck">重新校验</NButton>
              </div>
              <div v-if="!formalReport" class="py-8px text-12px text-slate-400">
                请先填写中文名称或标识符后点击「重新校验」
              </div>
              <div v-else class="flex flex-col gap-6px">
                <div
                  v-for="item in formalReport.items"
                  :key="item.code"
                  class="flex items-start gap-8px text-12px leading-relaxed"
                >
                  <NTag
                    size="tiny"
                    :bordered="false"
                    :type="item.level === 'PASS' ? 'success' : item.level === 'WARN' ? 'warning' : 'error'"
                    class="mt-2px shrink-0"
                  >
                    {{ item.level === 'PASS' ? '通过' : item.level === 'WARN' ? '提醒' : '错误' }}
                  </NTag>
                  <div class="min-w-0">
                    <span class="font-medium text-slate-700 dark:text-slate-200">{{ item.label }}：</span>
                    <span class="text-slate-500 dark:text-slate-400">{{ item.message }}</span>
                  </div>
                </div>
              </div>
            </div>
          </NPopover>

          <NSpace size="small">
            <NButton size="small" @click="show = false">取消</NButton>
            <NButton
              v-if="!isStandardStatus && !resubmitOrder"
              size="small"
              :loading="saving"
              @click="handleSubmit(false)"
            >
              暂存草稿
            </NButton>
            <NButton size="small" type="primary" :loading="saving" @click="handleSubmit(true)">
              {{ isStandardStatus ? '提交变更审批' : resubmitOrder ? '重新提交审批' : '提交审批' }}
            </NButton>
          </NSpace>
        </div>
      </template>
    </NDrawerContent>
  </NDrawer>
</template>
