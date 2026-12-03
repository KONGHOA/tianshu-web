<script setup lang="ts">
import { reactive, ref, watch } from 'vue';
import { fetchGetDatasourceList } from '@/service/api/metadata';
import {
  fetchDeleteIntVirtualTable,
  fetchIntVirtualTablePage,
  fetchSaveIntVirtualTable
} from '@/service/api/integration';
import { CONNECTOR_TYPE_OPTIONS, FORMAT_TYPE_OPTIONS } from './int-constants';
import IntTermHelp from './int-term-help.vue';

defineOptions({ name: 'IntVirtualTableDrawer' });

const show = defineModel<boolean>('show', { required: true });
const emit = defineEmits<{ (e: 'changed'): void }>();

const loading = ref(false);
const keyword = ref('');
const connectorFilter = ref<string | null>(null);
const pageNum = ref(1);
const pageSize = ref(10);
const total = ref(0);
const list = ref<Api.Integration.VirtualTable[]>([]);
const datasourceOptions = ref<Array<{ label: string; value: CommonType.IdType }>>([]);

const formModal = ref(false);
const saving = ref(false);
const form = reactive<{
  vtableId: CommonType.IdType | null;
  dsId: CommonType.IdType | null;
  connectorType: string;
  virtualDb: string;
  virtualTableName: string;
  displayName: string;
  formatType: string;
  fieldsJson: Api.Integration.VirtualTableField[];
  structuredProps: Record<string, any>;
  extraJsonText: string;
  remark: string;
}>({
  vtableId: null,
  dsId: null,
  connectorType: 'KAFKA',
  virtualDb: 'default',
  virtualTableName: '',
  displayName: '',
  formatType: 'json',
  fieldsJson: [
    { name: 'id', type: 'bigint', comment: '记录主键', nullable: false },
    { name: 'payload', type: 'string', comment: '消息体', nullable: true }
  ],
  structuredProps: {},
  extraJsonText: '{}',
  remark: ''
});

function defaultPropsForConnector(connectorType: string): Record<string, any> {
  switch (connectorType) {
    case 'FTP':
      return {
        host: '127.0.0.1',
        port: 21,
        user: 'ftpuser',
        password: '',
        path: '/data/inbound',
        fieldDelimiter: ',',
        encoding: 'UTF-8',
        skipHeaderRowNumber: 0,
        connectionMode: 'passive_local',
        fileFilterPattern: '^(?!.*\\.tmp$).*$'
      };
    case 'SFTP':
      return {
        host: '127.0.0.1',
        port: 22,
        user: 'sftpuser',
        password: '',
        path: '/data/ga254/inbound',
        fieldDelimiter: ',',
        encoding: 'UTF-8',
        skipHeaderRowNumber: 0,
        keyfile: '',
        fileFilterPattern: '^(?!.*\\.tmp$).*$'
      };
    case 'HTTP':
      return {
        url: 'http://127.0.0.1/api/v1/records',
        method: 'GET',
        contentField: '$.data.rows',
        pollIntervalMs: 60000,
        retry: 3,
        headersText: '{"Authorization": ""}',
        paramsText: '{}',
        body: ''
      };
    case 'S3':
      return {
        bucket: 's3a://tianshu-inbound',
        path: '/landing',
        encoding: 'UTF-8'
      };
    default:
      return {
        bootstrapServers: '127.0.0.1:9092',
        topic: 'tianshu_ga_topic',
        consumerGroup: 'tianshu_cg_default',
        startMode: 'group_offsets',
        fieldDelimiter: ',',
        pattern: false
      };
  }
}

function handleConnectorTypeChange(val: string) {
  form.connectorType = val;
  if (!form.vtableId) {
    form.structuredProps = defaultPropsForConnector(val);
    form.formatType = val === 'FTP' || val === 'SFTP' ? 'csv' : 'json';
  }
}

async function loadDatasources() {
  const { data, error } = await fetchGetDatasourceList({ pageNum: 1, pageSize: 100 });
  if (!error && data) {
    datasourceOptions.value = (data.rows || []).map(d => ({
      label: `${d.dsName} (${d.dsType})`,
      value: d.dsId
    }));
  }
}

async function loadList() {
  loading.value = true;
  try {
    const { data, error } = await fetchIntVirtualTablePage({
      keyword: keyword.value.trim() || undefined,
      connectorType: connectorFilter.value || undefined,
      pageNum: pageNum.value,
      pageSize: pageSize.value
    });
    if (!error && data) {
      list.value = data.rows || [];
      total.value = Number(data.total || 0);
    }
  } finally {
    loading.value = false;
  }
}

function openCreate() {
  form.vtableId = null;
  form.dsId = null;
  form.connectorType = 'KAFKA';
  form.virtualDb = 'default';
  form.virtualTableName = '';
  form.displayName = '';
  form.formatType = 'json';
  form.fieldsJson = [
    { name: 'record_id', type: 'string', comment: '业务主键', nullable: false },
    { name: 'event_time', type: 'timestamp', comment: '业务时间', nullable: false }
  ];
  form.structuredProps = defaultPropsForConnector('KAFKA');
  form.extraJsonText = '{}';
  form.remark = '';
  formModal.value = true;
}

function openEdit(row: Api.Integration.VirtualTable) {
  form.vtableId = row.vtableId;
  form.dsId = row.dsId ?? null;
  form.connectorType = row.connectorType;
  form.virtualDb = row.virtualDb || 'default';
  form.virtualTableName = row.virtualTableName;
  form.displayName = row.displayName || '';
  form.formatType = row.formatType || 'json';
  form.fieldsJson = (row.fieldsJson || []).map(f => ({ ...f }));
  const rawProps = { ...defaultPropsForConnector(row.connectorType), ...row.connectorPropsJson };
  if (row.connectorType === 'HTTP') {
    rawProps.headersText = JSON.stringify(rawProps.headers || {}, null, 2);
    rawProps.paramsText = JSON.stringify(rawProps.params || {}, null, 2);
  }
  form.structuredProps = rawProps;
  form.extraJsonText = JSON.stringify(row.connectorPropsJson?.kafkaConfig || {}, null, 2);
  form.remark = row.remark || '';
  formModal.value = true;
}

function addField() {
  form.fieldsJson.push({ name: '', type: 'string', comment: '', nullable: true });
}

function removeField(idx: number) {
  form.fieldsJson.splice(idx, 1);
}

async function handleSave() {
  if (!form.virtualTableName.trim()) {
    window.$message?.warning('请填写虚拟表名');
    return;
  }
  const validFields = form.fieldsJson.filter(f => f.name.trim());
  if (validFields.length === 0) {
    window.$message?.warning('请至少配置 1 个有效字段');
    return;
  }

  const propsObj: Record<string, any> = { ...form.structuredProps };
  if (form.connectorType === 'HTTP') {
    try {
      propsObj.headers = propsObj.headersText ? JSON.parse(propsObj.headersText) : {};
      propsObj.params = propsObj.paramsText ? JSON.parse(propsObj.paramsText) : {};
    } catch {
      window.$message?.error('HTTP Headers 或 Params 需为合法 JSON');
      return;
    }
    delete propsObj.headersText;
    delete propsObj.paramsText;
  }
  if (form.connectorType === 'KAFKA' && form.extraJsonText.trim() && form.extraJsonText.trim() !== '{}') {
    try {
      propsObj.kafkaConfig = JSON.parse(form.extraJsonText);
    } catch {
      window.$message?.error('Kafka SASL/SSL 扩展配置需为合法 JSON');
      return;
    }
  }

  saving.value = true;
  try {
    const { error } = await fetchSaveIntVirtualTable({
      vtableId: form.vtableId || undefined,
      dsId: form.dsId || undefined,
      connectorType: form.connectorType,
      virtualDb: form.virtualDb.trim() || 'default',
      virtualTableName: form.virtualTableName.trim(),
      displayName: form.displayName.trim(),
      formatType: form.formatType,
      fieldsJson: validFields,
      connectorPropsJson: propsObj,
      remark: form.remark
    });
    if (!error) {
      window.$message?.success('虚拟表 Schema 已保存（敏感凭据自动国密 SM4 加密）');
      formModal.value = false;
      await loadList();
      emit('changed');
    }
  } finally {
    saving.value = false;
  }
}

async function handleDelete(vtableId: CommonType.IdType) {
  const { error } = await fetchDeleteIntVirtualTable(vtableId);
  if (!error) {
    window.$message?.success('虚拟表已删除');
    await loadList();
    emit('changed');
  }
}

watch(show, val => {
  if (val) {
    loadList();
    if (!datasourceOptions.value.length) loadDatasources();
  }
});
</script>

<template>
  <NDrawer v-model:show="show" width="min(780px, 92vw)">
    <NDrawerContent closable>
      <template #header>
        <div class="inline-flex items-center gap-6px">
          <span>非关系型数据源虚拟表管理（Kafka / FTP / SFTP / HTTP / S3）</span>
          <IntTermHelp term="virtual_table" />
        </div>
      </template>
      <div class="flex flex-col gap-12px">
        <div class="flex flex-wrap items-center justify-between gap-8px">
          <div class="flex flex-wrap items-center gap-8px">
            <NInput
              v-model:value="keyword"
              size="small"
              clearable
              placeholder="搜索虚拟表名 / 显示名..."
              class="!w-210px"
              @keyup.enter="loadList"
              @clear="loadList"
            />
            <NSelect
              v-model:value="connectorFilter"
              size="small"
              clearable
              :options="CONNECTOR_TYPE_OPTIONS"
              placeholder="连接器类型"
              class="!w-150px"
              @update:value="loadList"
            />
          </div>
          <NButton size="small" type="primary" @click="openCreate">+ 新建虚拟表</NButton>
        </div>

        <NSpin :show="loading">
          <div class="overflow-x-auto rounded-8px border border-slate-200 dark:border-slate-700">
            <NTable size="small" :bordered="false" :single-line="false">
              <thead>
                <tr>
                  <th class="w-46px text-center">序</th>
                  <th class="w-86px">连接器</th>
                  <th>虚拟库 / 表名</th>
                  <th class="w-72px">格式</th>
                  <th class="w-64px text-center">列数</th>
                  <th class="w-116px">操作</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="(row, idx) in list" :key="String(row.vtableId)">
                  <td class="text-center font-mono text-12px text-slate-400">
                    {{ (pageNum - 1) * pageSize + idx + 1 }}
                  </td>
                  <td>
                    <NTag size="tiny" type="info" :bordered="false">{{ row.connectorType }}</NTag>
                  </td>
                  <td>
                    <div class="font-mono text-13px font-semibold">{{ row.virtualDb }}.{{ row.virtualTableName }}</div>
                    <div v-if="row.displayName" class="text-11px text-slate-400">{{ row.displayName }}</div>
                  </td>
                  <td class="font-mono text-12px">{{ row.formatType }}</td>
                  <td class="text-center font-mono text-12px">{{ row.fieldsJson?.length || 0 }}</td>
                  <td>
                    <NSpace size="small">
                      <NButton size="tiny" quaternary type="primary" @click="openEdit(row)">编辑</NButton>
                      <NPopconfirm @positive-click="handleDelete(row.vtableId)">
                        <template #trigger>
                          <NButton size="tiny" quaternary type="error">删除</NButton>
                        </template>
                        确认删除虚拟表 {{ row.virtualTableName }}？
                      </NPopconfirm>
                    </NSpace>
                  </td>
                </tr>
              </tbody>
            </NTable>
            <NEmpty v-if="!loading && list.length === 0" description="暂无虚拟表定义" class="py-24px" />
          </div>
          <div v-if="total > pageSize" class="mt-10px flex justify-end">
            <NPagination
              v-model:page="pageNum"
              :page-size="pageSize"
              :item-count="total"
              size="small"
              @update:page="loadList"
            />
          </div>
        </NSpin>
      </div>

      <NModal
        v-model:show="formModal"
        preset="card"
        :title="form.vtableId ? '编辑虚拟表' : '新建虚拟表'"
        style="width: min(720px, 94vw)"
      >
        <div class="flex flex-col gap-10px">
          <div class="grid grid-cols-2 gap-10px">
            <NFormItem label="连接器类型" required :show-feedback="false">
              <NSelect
                :value="form.connectorType"
                size="small"
                :options="CONNECTOR_TYPE_OPTIONS"
                @update:value="handleConnectorTypeChange"
              />
            </NFormItem>
            <NFormItem label="数据格式" required :show-feedback="false">
              <NSelect v-model:value="form.formatType" size="small" :options="FORMAT_TYPE_OPTIONS" />
            </NFormItem>
            <NFormItem label="关联元数据数据源（可选）" :show-feedback="false">
              <NSelect
                v-model:value="form.dsId"
                size="small"
                clearable
                filterable
                :options="datasourceOptions"
                placeholder="可选关联 meta_datasource"
              />
            </NFormItem>
            <NFormItem label="虚拟库/分组" :show-feedback="false">
              <NInput v-model:value="form.virtualDb" size="small" placeholder="default" />
            </NFormItem>
            <NFormItem label="虚拟表名" required :show-feedback="false">
              <NInput v-model:value="form.virtualTableName" size="small" placeholder="如 kafka_hotel_checkin" />
            </NFormItem>
            <NFormItem label="中文显示名" :show-feedback="false">
              <NInput v-model:value="form.displayName" size="small" placeholder="如 旅馆业实时上传消息主题" />
            </NFormItem>
          </div>

          <!-- 结构化连接器专有参数表单（按连接器类型自动切换） -->
          <div
            class="rounded-6px border border-slate-200 bg-slate-50/60 p-10px dark:border-slate-700 dark:bg-white/[0.02]"
          >
            <div class="mb-8px text-12px font-semibold text-slate-700 dark:text-slate-200">
              {{ form.connectorType }} 连接器专有参数（密码 / Authorization 等敏感键自动国密 SM4 加密落库）
            </div>

            <div v-if="form.connectorType === 'KAFKA'" class="grid grid-cols-2 gap-8px">
              <NFormItem label="Kafka 服务地址" :show-feedback="false">
                <NInput
                  v-model:value="form.structuredProps.bootstrapServers"
                  size="small"
                  placeholder="127.0.0.1:9092"
                />
              </NFormItem>
              <NFormItem label="消息主题（Topic）" :show-feedback="false">
                <NInput v-model:value="form.structuredProps.topic" size="small" placeholder="tianshu_ga_topic" />
              </NFormItem>
              <NFormItem label="消费组（Consumer Group）" :show-feedback="false">
                <NInput v-model:value="form.structuredProps.consumerGroup" size="small" />
              </NFormItem>
              <NFormItem label="起始消费位点" :show-feedback="false">
                <NSelect
                  v-model:value="form.structuredProps.startMode"
                  size="small"
                  :options="[
                    { label: '接续已消费位点（group_offsets）', value: 'group_offsets' },
                    { label: '从最早消息开始（earliest）', value: 'earliest' },
                    { label: '仅消费最新消息（latest）', value: 'latest' },
                    { label: '按指定时间戳（timestamp）', value: 'timestamp' }
                  ]"
                />
              </NFormItem>
              <NFormItem label="SASL / SSL 扩展参数（JSON）" class="col-span-2" :show-feedback="false">
                <NInput v-model:value="form.extraJsonText" type="textarea" :rows="2" class="font-mono text-11.5px" />
              </NFormItem>
            </div>

            <div
              v-else-if="form.connectorType === 'FTP' || form.connectorType === 'SFTP'"
              class="grid grid-cols-2 gap-8px"
            >
              <NFormItem label="服务器地址" :show-feedback="false">
                <NInput v-model:value="form.structuredProps.host" size="small" />
              </NFormItem>
              <NFormItem label="端口" :show-feedback="false">
                <NInputNumber v-model:value="form.structuredProps.port" size="small" class="w-full" />
              </NFormItem>
              <NFormItem label="用户名" :show-feedback="false">
                <NInput v-model:value="form.structuredProps.user" size="small" />
              </NFormItem>
              <NFormItem label="密码（SM4 密文存储）" :show-feedback="false">
                <NInput
                  v-model:value="form.structuredProps.password"
                  type="password"
                  show-password-on="click"
                  size="small"
                  placeholder="留空或 ****** 保持原值"
                />
              </NFormItem>
              <NFormItem label="远端目录路径" :show-feedback="false">
                <NInput v-model:value="form.structuredProps.path" size="small" />
              </NFormItem>
              <NFormItem label="字段分隔符 / 字符集" :show-feedback="false">
                <div class="grid grid-cols-2 gap-6px">
                  <NInput v-model:value="form.structuredProps.fieldDelimiter" size="small" placeholder="," />
                  <NInput v-model:value="form.structuredProps.encoding" size="small" placeholder="UTF-8" />
                </div>
              </NFormItem>
              <NFormItem label="跳过表头行数" :show-feedback="false">
                <NInputNumber
                  v-model:value="form.structuredProps.skipHeaderRowNumber"
                  size="small"
                  :min="0"
                  class="w-full"
                />
              </NFormItem>
              <NFormItem label="GA/DSJ 212 文件过滤正则" :show-feedback="false">
                <NInput v-model:value="form.structuredProps.fileFilterPattern" size="small" />
              </NFormItem>
            </div>

            <div v-else-if="form.connectorType === 'HTTP'" class="grid grid-cols-2 gap-8px">
              <NFormItem label="接口地址（URL）" class="col-span-2" :show-feedback="false">
                <NInput v-model:value="form.structuredProps.url" size="small" />
              </NFormItem>
              <NFormItem label="请求方法" :show-feedback="false">
                <NSelect
                  v-model:value="form.structuredProps.method"
                  size="small"
                  :options="[
                    { label: 'GET', value: 'GET' },
                    { label: 'POST', value: 'POST' }
                  ]"
                />
              </NFormItem>
              <NFormItem label="JSON 数据根路径" :show-feedback="false">
                <NInput v-model:value="form.structuredProps.contentField" size="small" placeholder="$.data.rows" />
              </NFormItem>
              <NFormItem label="轮询间隔（ms）" :show-feedback="false">
                <NInputNumber
                  v-model:value="form.structuredProps.pollIntervalMs"
                  size="small"
                  :min="0"
                  class="w-full"
                />
              </NFormItem>
              <NFormItem label="重试次数" :show-feedback="false">
                <NInputNumber
                  v-model:value="form.structuredProps.retry"
                  size="small"
                  :min="0"
                  :max="10"
                  class="w-full"
                />
              </NFormItem>
              <NFormItem label="请求头 JSON（敏感头自动 SM4 加密）" :show-feedback="false">
                <NInput
                  v-model:value="form.structuredProps.headersText"
                  type="textarea"
                  :rows="2"
                  class="font-mono text-11.5px"
                />
              </NFormItem>
              <NFormItem label="查询参数 JSON" :show-feedback="false">
                <NInput
                  v-model:value="form.structuredProps.paramsText"
                  type="textarea"
                  :rows="2"
                  class="font-mono text-11.5px"
                />
              </NFormItem>
            </div>

            <div v-else class="grid grid-cols-2 gap-8px">
              <NFormItem label="存储桶（Bucket）" :show-feedback="false">
                <NInput v-model:value="form.structuredProps.bucket" size="small" />
              </NFormItem>
              <NFormItem label="目录路径（Path）" :show-feedback="false">
                <NInput v-model:value="form.structuredProps.path" size="small" />
              </NFormItem>
            </div>
          </div>

          <div class="rounded-6px border border-slate-200 p-10px dark:border-slate-700">
            <div class="mb-8px flex items-center justify-between">
              <span class="text-12px font-semibold">虚拟表字段定义（用于后续字段映射与结构推演）</span>
              <NButton size="tiny" type="primary" secondary @click="addField">+ 添加字段</NButton>
            </div>
            <div class="flex flex-col gap-6px">
              <div v-for="(f, idx) in form.fieldsJson" :key="idx" class="grid grid-cols-12 items-center gap-6px">
                <NInput v-model:value="f.name" size="tiny" placeholder="字段名" class="col-span-4 font-mono" />
                <NSelect
                  v-model:value="f.type"
                  size="tiny"
                  class="col-span-3"
                  :options="[
                    { label: 'string', value: 'string' },
                    { label: 'bigint', value: 'bigint' },
                    { label: 'int', value: 'int' },
                    { label: 'double', value: 'double' },
                    { label: 'timestamp', value: 'timestamp' },
                    { label: 'boolean', value: 'boolean' }
                  ]"
                />
                <NInput v-model:value="f.comment" size="tiny" placeholder="业务注释" class="col-span-4" />
                <NButton size="tiny" quaternary type="error" class="col-span-1" @click="removeField(idx)">删</NButton>
              </div>
            </div>
          </div>
        </div>
        <template #footer>
          <NSpace justify="end">
            <NButton size="small" @click="formModal = false">取消</NButton>
            <NButton size="small" type="primary" :loading="saving" @click="handleSave">保存虚拟表</NButton>
          </NSpace>
        </template>
      </NModal>
    </NDrawerContent>
  </NDrawer>
</template>
