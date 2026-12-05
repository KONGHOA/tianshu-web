<script setup lang="tsx">
import { computed, ref, watch } from 'vue';
import { NTag } from 'naive-ui';
import type { DataTableColumns } from 'naive-ui';
import { fetchTestClassificationRule } from '@/service/api/governance';

defineOptions({ name: 'RuleTesterModal' });

interface Props {
  rule: Api.Metadata.ClassificationRuleOperateParams | null;
}

const props = defineProps<Props>();

const visible = defineModel<boolean>('visible', { default: false });

const testing = ref(false);
const columnName = ref('sample_col');
const columnComment = ref('');
const dataType = ref('VARCHAR');
const sampleText = ref('');
const testResult = ref<Api.Metadata.ClassificationRuleTestResult | null>(null);

const dataTypeOptions = [
  { label: 'VARCHAR', value: 'VARCHAR' },
  { label: 'TEXT', value: 'TEXT' },
  { label: 'BIGINT', value: 'BIGINT' },
  { label: 'INT', value: 'INT' }
];

const lineColumns = computed<DataTableColumns<Api.Metadata.ClassificationRuleTestLineResult>>(() => [
  {
    key: 'rawValue',
    title: '输入样本',
    minWidth: 180,
    render: row => <span class="text-12px font-mono">{row.rawValue}</span>
  },
  {
    key: 'matched',
    title: '内容命中',
    width: 90,
    align: 'center',
    render: row =>
      row.matched ? (
        <NTag size="small" bordered={false} type="success">
          命中
        </NTag>
      ) : (
        <NTag size="small" bordered={false}>
          未命中
        </NTag>
      )
  },
  {
    key: 'extractedToken',
    title: '抽取命中子串',
    width: 170,
    render: row => <span class="text-12px text-primary font-mono">{row.extractedToken || '-'}</span>
  },
  {
    key: 'maskedPreview',
    title: '联动脱敏效果预览',
    width: 170,
    render: row => <span class="text-12px text-amber-600 font-mono dark:text-amber-400">{row.maskedPreview || '-'}</span>
  }
]);

function fillExampleSamples() {
  const code = props.rule?.ruleCode || '';
  testResult.value = null;
  if (code === 'ID_CARD') {
    columnName.value = 'sfzh';
    columnComment.value = '公民身份号码';
    sampleText.value = '430102199001010016\n报案人430102199001010024现场登记\n430102199001010017';
  } else if (code === 'MOBILE_PHONE') {
    columnName.value = 'lxdh';
    columnComment.value = '联系电话';
    sampleText.value = '13800138000\n+8613912345678\n12800138000';
  } else if (code === 'VIN') {
    columnName.value = 'vin_code';
    columnComment.value = '车架号';
    sampleText.value = '1HGCM82633A004352\nLSVAA2184E2100001\n1HGCM82693A004352';
  } else if (code === 'USCC') {
    columnName.value = 'tyshxydm';
    columnComment.value = '统一社会信用代码';
    sampleText.value = '91430100MA4L12345A\n91430100MA4L12345B';
  } else if (code === 'PERSON_NAME') {
    columnName.value = 'person_name';
    columnComment.value = '当事人姓名';
    sampleText.value = '张三丰\n李四\n欧阳正阳';
  } else {
    columnName.value = 'biz_col';
    columnComment.value = props.rule?.ruleName || '';
    sampleText.value = '';
  }
}

async function handleRunTest() {
  if (!props.rule) return;
  const lines = sampleText.value
    .split(/\r?\n/)
    .map(s => s.trim())
    .filter(Boolean);
  testing.value = true;
  try {
    const { data, error } = await fetchTestClassificationRule({
      rule: props.rule,
      columnName: columnName.value.trim(),
      columnComment: columnComment.value.trim(),
      dataType: dataType.value,
      isPk: '0',
      sampleValues: lines
    });
    if (!error && data) {
      testResult.value = data;
    }
  } finally {
    testing.value = false;
  }
}

watch(visible, show => {
  if (show) {
    fillExampleSamples();
  }
});
</script>

<template>
  <NModal
    v-model:show="visible"
    preset="card"
    :title="`规则在线沙箱试算 — ${rule?.ruleName || rule?.ruleCode || ''}`"
    class="w-760px"
  >
    <div class="flex-col-stretch gap-12px">
      <div class="grid grid-cols-1 gap-10px sm:grid-cols-3">
        <div class="flex flex-col gap-4px">
          <span class="text-12px text-slate-500">模拟物理列名</span>
          <NInput v-model:value="columnName" size="small" placeholder="如 sfzh / remark" class="font-mono" />
        </div>
        <div class="flex flex-col gap-4px">
          <span class="text-12px text-slate-500">模拟列注释 / 中文名</span>
          <NInput v-model:value="columnComment" size="small" placeholder="如 公民身份号码" />
        </div>
        <div class="flex flex-col gap-4px">
          <span class="text-12px text-slate-500">模拟数据类型</span>
          <NSelect v-model:value="dataType" size="small" :options="dataTypeOptions" />
        </div>
      </div>

      <div class="flex flex-col gap-4px">
        <span class="text-12px text-slate-500">测试样本数据（每行一条，支持输入自由文本验证子串抽取与脱敏效果）</span>
        <NInput
          v-model:value="sampleText"
          type="textarea"
          :rows="4"
          placeholder="每行粘贴一条待测样本值，点击下方「立即试算」查看逐行校验与实时脱敏结果"
          class="font-mono"
        />
      </div>

      <div class="flex items-center justify-end gap-8px">
        <NButton size="small" @click="visible = false">关闭</NButton>
        <NButton size="small" type="primary" :loading="testing" @click="handleRunTest">立即试算</NButton>
      </div>

      <template v-if="testResult">
        <NAlert
          :type="
            testResult.matchLevel === 'DETECTED'
              ? 'success'
              : testResult.matchLevel === 'MIXED_RISK'
                ? 'error'
                : testResult.matchLevel === 'META_SUGGESTED'
                  ? 'warning'
                  : 'default'
          "
          size="small"
        >
          <div class="flex flex-wrap items-center gap-12px text-12px">
            <span>
              综合裁定：
              <strong>{{ testResult.matchLevel }}</strong>
            </span>
            <span>命中来源：{{ testResult.matchSource }}</span>
            <span>列名/注释命中：{{ testResult.metaMatched ? '是' : '否' }}</span>
            <span>
              内容命中率：
              <strong>{{ testResult.hitRate }}%</strong>
              ({{ testResult.hitCount }}/{{ testResult.sampleSize }})
            </span>
          </div>
        </NAlert>

        <NDataTable
          v-if="testResult.lineResults.length > 0"
          size="small"
          :columns="lineColumns"
          :data="testResult.lineResults"
          :max-height="240"
        />
      </template>
    </div>
  </NModal>
</template>
