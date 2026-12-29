<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import {
  NButton,
  NCheckbox,
  NDrawer,
  NDrawerContent,
  NEmpty,
  NInput,
  NInputNumber,
  NSelect,
  NSpin,
  NSwitch,
  NTabPane,
  NTabs,
  NTag,
  NTooltip
} from 'naive-ui';
import {
  fetchAutoGenerateThemeFusion,
  fetchDiscoverThemeSources,
  fetchListApprovedDataElements,
  fetchListThemeTemplates
} from '@/service/api/processing';
import { useThemeStore } from '@/store/modules/theme';
import DatasourceTypeIcon from '@/views/metadata/components/datasource-type-icon.vue';
import {
  type IndexedDe,
  buildDeIndex,
  searchDataElements
} from '@/views/processing/wizard/components/use-standard-catalog-search';

defineOptions({ name: 'ThemeElementDiscoveryDrawer', inheritAttrs: false });

interface Props {
  show: boolean;
  /** 若不为空，则为给已有主题融合任务发现并追加新源表 */
  taskId?: CommonType.IdType | null;
  task?: Api.Processing.ProcTask | null;
  existingTargetColumns?: Api.Processing.ProcTaskColumn[];
  targetDsId?: CommonType.IdType | null;
}

const props = withDefaults(defineProps<Props>(), {
  taskId: null,
  task: null,
  existingTargetColumns: () => [],
  targetDsId: null
});

const emit = defineEmits<{
  (e: 'update:show', val: boolean): void;
  (e: 'generated', detail: Api.Processing.ProcFusionDetail): void;
}>();

const themeStore = useThemeStore();

const loadingTemplates = ref(false);
const loadingCatalog = ref(false);
const scanning = ref(false);
const generating = ref(false);

const templates = ref<Api.Processing.ThemeTemplate[]>([]);
const activeTemplateCode = ref<string>('PERSON_PHONE');
const mode = ref<'TEMPLATE' | 'CUSTOM'>('TEMPLATE');
const showAppendRuleEditor = ref(false);

// 新建主题基础信息
const draftTaskName = ref('人员联系电话主题融合');
const draftTargetTableName = ref('dws_ry_lxdh_zt');

// 本地缓存全量已审批标准数据元索引（<1ms 瞬时检索，永不覆盖已选项标签）
const deCatalogIndex = ref<IndexedDe[]>([]);
const deByIdMap = computed(() => {
  const map = new Map<string, IndexedDe>();
  for (const item of deCatalogIndex.value) {
    map.set(item.idStr, item);
  }
  return map;
});
const deByInternalMap = computed(() => {
  const map = new Map<string, IndexedDe>();
  for (const item of deCatalogIndex.value) {
    if (item.internalLower) map.set(item.internalLower.toUpperCase(), item);
  }
  return map;
});

// 2 层布尔锚点规则状态（组间 rootOp + 每组独立 groupOp 与同表多命中策略）
interface EditableAnchorGroup {
  groupId: string;
  label: string;
  groupOp: Api.Processing.ThemeAnchorLogicOp;
  deIds: string[];
  targetColName?: string;
  multiHitStrategy: Api.Processing.ThemeMultiHitStrategy;
}

let groupSeq = 1;
function nextGroupId() {
  groupSeq += 1;
  return `g_custom_${groupSeq}`;
}

const anchorRootOp = ref<Api.Processing.ThemeAnchorLogicOp>('AND');
const anchorGroups = ref<EditableAnchorGroup[]>([
  {
    groupId: 'g_init_1',
    label: '条件组 1',
    groupOp: 'OR',
    deIds: [],
    multiHitStrategy: 'COALESCE_PRIORITY'
  }
]);
const groupSearchKw = ref<Record<string, string>>({});
const optionalSearchKw = ref('');
const customOptionalDeIds = ref<string[]>([]);

// 反查选项
const allowedOrgLayers = ref<string[]>(['ORIGINAL', 'RESOURCE', 'CONVERGE', 'TOPIC']);
const excludeInternalOfficerRoles = ref(true);
const onlyNewSources = ref(false);
const tableKeyword = ref('');

// 反查结果与选中态
const discoveryResult = ref<Api.Processing.ThemeElementDiscoveryResult | null>(null);
const activeResultTab = ref<'matched' | 'isolated'>('matched');
const selectedTableIds = ref<Set<string>>(new Set());
const roleSelectionByTable = ref<Record<string, Set<string>>>({});
const authorityByTable = ref<Record<string, number>>({});

const orgLayerOptions = [
  { label: '原始标准库', value: 'ORIGINAL' },
  { label: '资源库', value: 'RESOURCE' },
  { label: '贴源汇聚库', value: 'CONVERGE' },
  { label: '主题库', value: 'TOPIC' }
];

const isAppendMode = computed(() => Boolean(props.taskId));

const activeTemplate = computed(
  () => templates.value.find(t => t.templateCode === activeTemplateCode.value) || templates.value[0] || null
);

const validAnchorGroups = computed(() => anchorGroups.value.filter(g => g.deIds.length > 0));

const matchedCandidates = computed(() =>
  (discoveryResult.value?.candidates || []).filter(
    c => c.matchCategory === 'EXACT_SINGLE_ROLE' || c.matchCategory === 'EXACT_MULTI_ROLE'
  )
);

const isolatedCandidates = computed(() =>
  (discoveryResult.value?.candidates || []).filter(
    c => c.matchCategory === 'OFFICER_ONLY' || c.matchCategory === 'CROSS_ROLE_RELATION'
  )
);

const selectableMatched = computed(() => matchedCandidates.value.filter(c => !c.alreadyInTask));

const selectedCount = computed(() => selectedTableIds.value.size);

// 实时自然语言布尔公式预览 Token（让业务人员一眼核对括号与且/或关系）
interface FormulaToken {
  kind: 'DE' | 'AND' | 'OR' | 'PAREN';
  text: string;
}

function resolveDeDisplayName(deId: string): string {
  const hit = deByIdMap.value.get(deId);
  if (hit) return hit.raw.cnName || hit.raw.identifier || deId;
  for (const tpl of templates.value) {
    const col = tpl.targetColumns.find(c => String(c.deId) === deId);
    if (col?.deCnName) return col.deCnName;
  }
  const ex = (props.existingTargetColumns || []).find(c => c.deId != null && String(c.deId) === deId);
  if (ex?.deCnName) return ex.deCnName;
  return `要素#${deId}`;
}

const formulaTokens = computed<FormulaToken[]>(() => {
  const groups = validAnchorGroups.value;
  if (groups.length === 0) return [];
  const tokens: FormulaToken[] = [];
  const multiGroup = groups.length > 1;
  groups.forEach((g, gi) => {
    if (gi > 0) {
      tokens.push({ kind: anchorRootOp.value, text: anchorRootOp.value === 'AND' ? '且' : '或' });
    }
    const needParens = multiGroup && g.deIds.length > 1;
    if (needParens) tokens.push({ kind: 'PAREN', text: '(' });
    g.deIds.forEach((id, ai) => {
      if (ai > 0) {
        tokens.push({ kind: g.groupOp, text: g.groupOp === 'AND' ? '且' : '或' });
      }
      tokens.push({ kind: 'DE', text: resolveDeDisplayName(id) });
    });
    if (needParens) tokens.push({ kind: 'PAREN', text: ')' });
  });
  return tokens;
});

function formatDeOptionLabel(item: IndexedDe): string {
  const cn = item.raw.cnName || '';
  const ident = item.raw.identifier ? ` · ${item.raw.identifier}` : '';
  const firstSyn = (item.raw.synonyms || '')
    .split(/[,，、]/)
    .map(s => s.trim())
    .find(Boolean);
  const synText = firstSyn && firstSyn !== cn ? `（${firstSyn}）` : '';
  return `${cn}${ident}${synText}`;
}

function buildSelectOptions(keyword: string, selectedIds: string[]) {
  const matched = searchDataElements(deCatalogIndex.value, keyword, 'ALL', 'FREQ').slice(0, 60);
  const seen = new Set<string>();
  const out: Array<{ label: string; value: string }> = [];
  // 先保留全部已选项，确保跨关键词连续选多个数据元时标签永不丢失
  for (const id of selectedIds) {
    if (seen.has(id)) continue;
    seen.add(id);
    const hit = deByIdMap.value.get(id);
    out.push({
      label: hit ? formatDeOptionLabel(hit) : resolveDeDisplayName(id),
      value: id
    });
  }
  for (const item of matched) {
    if (seen.has(item.idStr)) continue;
    seen.add(item.idStr);
    out.push({
      label: formatDeOptionLabel(item),
      value: item.idStr
    });
  }
  return out;
}

function getGroupSelectOptions(group: EditableAnchorGroup) {
  return buildSelectOptions(groupSearchKw.value[group.groupId] || '', group.deIds);
}

const optionalSelectOptions = computed(() => buildSelectOptions(optionalSearchKw.value, customOptionalDeIds.value));

async function ensureDeCatalogLoaded() {
  if (deCatalogIndex.value.length > 0) return;
  loadingCatalog.value = true;
  try {
    const res = await fetchListApprovedDataElements('');
    if (!res.error && res.data) {
      deCatalogIndex.value = buildDeIndex(res.data);
    }
  } finally {
    loadingCatalog.value = false;
  }
}

function initRuleFromTemplate(tpl: Api.Processing.ThemeTemplate | null) {
  if (!tpl) return;
  draftTaskName.value = `${tpl.templateName}融合`;
  draftTargetTableName.value = tpl.recommendedTableName;
  if (tpl.defaultAnchorRule?.groups?.length) {
    anchorRootOp.value = tpl.defaultAnchorRule.rootOp === 'OR' ? 'OR' : 'AND';
    anchorGroups.value = tpl.defaultAnchorRule.groups.map((g, idx) => ({
      groupId: g.groupId || `g_tpl_${idx + 1}`,
      label: g.label || `条件组 ${idx + 1}`,
      groupOp: g.groupOp === 'AND' ? 'AND' : 'OR',
      deIds: (g.deIds || []).map(String),
      targetColName: g.targetColName,
      multiHitStrategy: g.multiHitStrategy === 'UNION_ALL_EXPAND' ? 'UNION_ALL_EXPAND' : 'COALESCE_PRIORITY'
    }));
  } else if (tpl.requiredAnchorDeGroups?.length) {
    anchorRootOp.value = 'AND';
    anchorGroups.value = tpl.requiredAnchorDeGroups.map((ids, idx) => ({
      groupId: `g_tpl_${idx + 1}`,
      label: tpl.requiredAnchorLabels?.[idx] || `条件组 ${idx + 1}`,
      groupOp: 'OR',
      deIds: ids.map(String),
      multiHitStrategy: 'COALESCE_PRIORITY'
    }));
  }
}

function initRuleFromExistingTask() {
  const rule = props.task?.discoveryRuleJson;
  if (rule?.anchorRule?.groups?.length) {
    anchorRootOp.value = rule.anchorRule.rootOp === 'OR' ? 'OR' : 'AND';
    anchorGroups.value = rule.anchorRule.groups.map((g: any, idx: number) => ({
      groupId: g.groupId || `g_saved_${idx + 1}`,
      label: g.label || `条件组 ${idx + 1}`,
      groupOp: g.groupOp === 'AND' ? 'AND' : 'OR',
      deIds: Array.isArray(g.deIds) ? g.deIds.map(String) : [],
      targetColName: g.targetColName,
      multiHitStrategy: g.multiHitStrategy === 'UNION_ALL_EXPAND' ? 'UNION_ALL_EXPAND' : 'COALESCE_PRIORITY'
    }));
    return;
  }
  if (rule && Array.isArray(rule.requiredAnchorDeGroups) && rule.requiredAnchorDeGroups.length > 0) {
    anchorRootOp.value = 'AND';
    anchorGroups.value = rule.requiredAnchorDeGroups.map((ids: any[], idx: number) => ({
      groupId: `g_saved_${idx + 1}`,
      label: `条件组 ${idx + 1}`,
      groupOp: 'OR',
      deIds: Array.isArray(ids) ? ids.map(String) : [],
      multiHitStrategy: 'COALESCE_PRIORITY'
    }));
    return;
  }
  const keyCols = (props.existingTargetColumns || []).filter(c => c.isKeyCol === '1' && c.deId);
  const fallbackSrc =
    keyCols.length > 0 ? keyCols : (props.existingTargetColumns || []).filter(c => c.deId).slice(0, 2);
  anchorRootOp.value = 'AND';
  anchorGroups.value =
    fallbackSrc.length > 0
      ? fallbackSrc.map((c, idx) => ({
          groupId: `g_key_${idx + 1}`,
          label: c.targetColComment || c.deCnName || `条件组 ${idx + 1}`,
          groupOp: 'OR',
          deIds: [String(c.deId!)],
          targetColName: c.targetColName,
          multiHitStrategy: 'COALESCE_PRIORITY'
        }))
      : [
          {
            groupId: nextGroupId(),
            label: '条件组 1',
            groupOp: 'OR',
            deIds: [],
            multiHitStrategy: 'COALESCE_PRIORITY'
          }
        ];
}

async function loadTemplatesAndInit() {
  loadingTemplates.value = true;
  try {
    const [tplRes] = await Promise.all([fetchListThemeTemplates(), ensureDeCatalogLoaded()]);
    if (!tplRes.error && tplRes.data) {
      templates.value = tplRes.data;
      if (tplRes.data.length > 0 && !templates.value.some(t => t.templateCode === activeTemplateCode.value)) {
        activeTemplateCode.value = tplRes.data[0].templateCode;
      }
    }
  } finally {
    loadingTemplates.value = false;
  }

  if (isAppendMode.value && props.task) {
    onlyNewSources.value = true;
    showAppendRuleEditor.value = false;
    const rule = props.task.discoveryRuleJson;
    if (rule && Array.isArray(rule.allowedOrgLayers) && rule.allowedOrgLayers.length > 0) {
      allowedOrgLayers.value = rule.allowedOrgLayers.map(String);
    }
    if (rule && rule.excludeInternalOfficerRoles !== undefined) {
      excludeInternalOfficerRoles.value = Boolean(rule.excludeInternalOfficerRoles);
    }
    initRuleFromExistingTask();
    if (validAnchorGroups.value.length > 0) {
      await runDiscover();
    }
  } else {
    onlyNewSources.value = false;
    mode.value = 'TEMPLATE';
    initRuleFromTemplate(activeTemplate.value);
    if (activeTemplate.value) {
      await runDiscover();
    }
  }
}

function handleSelectTemplate(code: string) {
  activeTemplateCode.value = code;
  mode.value = 'TEMPLATE';
  initRuleFromTemplate(activeTemplate.value);
  runDiscover();
}

function handleSwitchCustomMode() {
  mode.value = 'CUSTOM';
  draftTaskName.value = '自定义主题多表融合';
  draftTargetTableName.value = 'dws_custom_theme';
  anchorRootOp.value = 'AND';
  anchorGroups.value = [
    {
      groupId: nextGroupId(),
      label: '条件组 1',
      groupOp: 'OR',
      deIds: [],
      multiHitStrategy: 'COALESCE_PRIORITY'
    }
  ];
  discoveryResult.value = null;
}

function addAnchorGroup() {
  anchorGroups.value.push({
    groupId: nextGroupId(),
    label: `条件组 ${anchorGroups.value.length + 1}`,
    groupOp: anchorRootOp.value === 'OR' ? 'AND' : 'OR',
    deIds: [],
    multiHitStrategy: 'COALESCE_PRIORITY'
  });
}

function removeAnchorGroup(groupId: string) {
  if (anchorGroups.value.length <= 1) return;
  anchorGroups.value = anchorGroups.value.filter(g => g.groupId !== groupId);
}

function toggleGroupOp(group: EditableAnchorGroup) {
  group.groupOp = group.groupOp === 'OR' ? 'AND' : 'OR';
}

function applyQuickPresetGroup(preset: 'PHONE' | 'PERSON_ID') {
  const targetCodes =
    preset === 'PHONE'
      ? ['DE00000215', 'DE00000216', 'DE00000214', 'DE00000908', 'DE00000909']
      : ['DE00000001', 'DE00000618'];
  const foundIds = targetCodes
    .map(code => deByInternalMap.value.get(code)?.idStr)
    .filter((id): id is string => Boolean(id));
  if (foundIds.length === 0) {
    window.$message?.warning('当前标准目录未检索到预置等价数据元，请直接输入关键字选择');
    return;
  }

  // 若已有同类组或空组则原地更新/补齐，否则新增条件组
  const existingSame = anchorGroups.value.find(
    g =>
      (preset === 'PHONE' && (g.groupId === 'g_phone' || g.targetColName === 'lxdh')) ||
      (preset === 'PERSON_ID' && (g.groupId === 'g_person_id' || g.targetColName === 'gmsfhm'))
  );
  if (existingSame) {
    existingSame.groupOp = 'OR';
    existingSame.deIds = Array.from(new Set([...existingSame.deIds, ...foundIds]));
    if (preset === 'PHONE') existingSame.multiHitStrategy = 'UNION_ALL_EXPAND';
    window.$message?.success(
      preset === 'PHONE' ? '已补齐常用电话等价组（移动/联系/固定/办公/住所电话）' : '已补齐常用人员证件组'
    );
    return;
  }

  const emptyGroup = anchorGroups.value.find(g => g.deIds.length === 0);
  if (emptyGroup) {
    emptyGroup.label = preset === 'PHONE' ? '联系电话' : '人员标识';
    emptyGroup.groupOp = 'OR';
    emptyGroup.deIds = foundIds;
    emptyGroup.targetColName = preset === 'PHONE' ? 'lxdh' : 'gmsfhm';
    emptyGroup.multiHitStrategy = preset === 'PHONE' ? 'UNION_ALL_EXPAND' : 'COALESCE_PRIORITY';
  } else {
    anchorGroups.value.push({
      groupId: preset === 'PHONE' ? 'g_phone' : 'g_person_id',
      label: preset === 'PHONE' ? '联系电话' : '人员标识',
      groupOp: 'OR',
      deIds: foundIds,
      targetColName: preset === 'PHONE' ? 'lxdh' : 'gmsfhm',
      multiHitStrategy: preset === 'PHONE' ? 'UNION_ALL_EXPAND' : 'COALESCE_PRIORITY'
    });
  }
}

function inferRoleHintByDe(item?: IndexedDe): string {
  const code = (item?.raw.internalId || '').toUpperCase();
  const cn = item?.raw.cnName || '';
  if (['DE00000214', 'DE00000215', 'DE00000216', 'DE00000908', 'DE00000909'].includes(code) || cn.includes('电话')) {
    return 'NORM_PHONE';
  }
  if (['DE00000001', 'DE00000618'].includes(code) || cn.includes('身份号码')) {
    return 'NORM_ID_CARD';
  }
  return '';
}

function sanitizeIdent(raw: string | undefined | null, fallback: string): string {
  const cleaned = String(raw || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_]/g, '_');
  if (!cleaned) return fallback;
  return /^[a-z_]/.test(cleaned) ? cleaned : `c_${cleaned}`;
}

function buildEffectiveTargetSpecsAndBindings() {
  const groups = validAnchorGroups.value;
  const groupById = new Map(groups.map(g => [g.groupId, g]));
  const targetColGroupBindings: Record<string, string> = {};

  type TargetSpec = {
    targetColName: string;
    targetColComment?: string;
    deId?: CommonType.IdType | null;
    deInternalId?: string;
    targetDataType?: string;
    roleHint?: string;
    anchorGroupId?: string;
    matchDeIds?: CommonType.IdType[];
    multiHitStrategy?: Api.Processing.ThemeMultiHitStrategy;
    isKeyCol?: '0' | '1';
    survivorshipPolicy?: Api.Processing.SurvivorshipPolicy;
    deCnName?: string;
  };

  const specs: TargetSpec[] = [];
  const usedColNames = new Set<string>();

  if (isAppendMode.value) {
    for (const c of props.existingTargetColumns || []) {
      if (c.included === '0' || c.isPublicCol === '1') continue;
      const colLower = c.targetColName.trim().toLowerCase();
      const matchedGrp = groups.find(
        g =>
          (g.targetColName && g.targetColName.toLowerCase() === colLower) ||
          (colLower.startsWith('ys_') && g.targetColName?.toLowerCase() === colLower.slice(3)) ||
          (c.deId != null && g.deIds.includes(String(c.deId)))
      );
      if (matchedGrp) targetColGroupBindings[colLower] = matchedGrp.groupId;
      specs.push({
        targetColName: c.targetColName,
        targetColComment: c.targetColComment,
        deId: c.deId,
        deInternalId: c.deInternalId,
        deCnName: c.deCnName,
        targetDataType: c.targetDataType,
        anchorGroupId: matchedGrp?.groupId,
        matchDeIds: matchedGrp ? [...matchedGrp.deIds] : undefined,
        multiHitStrategy: matchedGrp?.multiHitStrategy
      });
    }
    return { specs, targetColGroupBindings };
  }

  if (mode.value === 'TEMPLATE' && activeTemplate.value) {
    const coveredGroupIds = new Set<string>();
    for (const c of activeTemplate.value.targetColumns) {
      const boundGrp = c.anchorGroupId ? groupById.get(c.anchorGroupId) : undefined;
      if (c.anchorGroupId && !boundGrp) {
        // 用户已删除该模板锚点组，对应的模板锚点列不再强行保留
        continue;
      }
      const primaryDeId = boundGrp?.deIds[0] || String(c.deId);
      const primaryItem = deByIdMap.value.get(primaryDeId);
      if (boundGrp) {
        coveredGroupIds.add(boundGrp.groupId);
        targetColGroupBindings[c.targetColName.toLowerCase()] = boundGrp.groupId;
      }
      usedColNames.add(c.targetColName.toLowerCase());
      specs.push({
        targetColName: c.targetColName,
        targetColComment: c.targetColComment,
        deId: primaryDeId,
        deInternalId: primaryItem?.raw.internalId || c.deInternalId,
        deCnName: primaryItem?.raw.cnName || c.deCnName,
        targetDataType: c.targetDataType,
        roleHint: c.roleHint,
        anchorGroupId: boundGrp?.groupId,
        matchDeIds: boundGrp ? [...boundGrp.deIds] : c.matchDeIds,
        multiHitStrategy: boundGrp?.multiHitStrategy || c.multiHitStrategy,
        isKeyCol: c.isKeyCol,
        survivorshipPolicy: (c.survivorshipPolicy || 'SOURCE_PRIORITY') as Api.Processing.SurvivorshipPolicy
      });
    }
    // 用户在模板基础上额外新增的锚点条件组，自动补充目标列
    for (const g of groups) {
      if (coveredGroupIds.has(g.groupId)) continue;
      appendGroupTargetSpecs(g, specs, usedColNames, targetColGroupBindings);
    }
    return { specs, targetColGroupBindings };
  }

  // 自定义模式：OR 组生成 1 个合并逻辑目标列，AND 组每个数据元各生成 1 个目标列
  for (const g of groups) {
    appendGroupTargetSpecs(g, specs, usedColNames, targetColGroupBindings);
  }
  for (const optId of customOptionalDeIds.value) {
    const item = deByIdMap.value.get(optId);
    const colName = ensureUniqueColName(
      sanitizeIdent(item?.raw.identifier || item?.pinyinInitials, `opt_${specs.length + 1}`),
      usedColNames
    );
    specs.push({
      targetColName: colName,
      targetColComment: item?.raw.cnName || colName,
      deId: optId,
      deInternalId: item?.raw.internalId || '',
      deCnName: item?.raw.cnName || colName,
      targetDataType: 'VARCHAR(128)',
      roleHint: inferRoleHintByDe(item),
      isKeyCol: '0',
      survivorshipPolicy: 'LATEST_NON_NULL'
    });
  }
  return { specs, targetColGroupBindings };
}

function ensureUniqueColName(base: string, used: Set<string>): string {
  let candidate = base;
  let seq = 2;
  while (used.has(candidate)) {
    candidate = `${base}_${seq}`;
    seq += 1;
  }
  used.add(candidate);
  return candidate;
}

function appendGroupTargetSpecs(
  g: EditableAnchorGroup,
  specs: Array<{
    targetColName: string;
    targetColComment?: string;
    deId?: CommonType.IdType | null;
    deInternalId?: string;
    targetDataType?: string;
    roleHint?: string;
    anchorGroupId?: string;
    matchDeIds?: CommonType.IdType[];
    multiHitStrategy?: Api.Processing.ThemeMultiHitStrategy;
    isKeyCol?: '0' | '1';
    survivorshipPolicy?: Api.Processing.SurvivorshipPolicy;
    deCnName?: string;
  }>,
  usedColNames: Set<string>,
  targetColGroupBindings: Record<string, string>
) {
  if (g.groupOp === 'OR') {
    const primaryId = g.deIds[0];
    const primaryItem = deByIdMap.value.get(primaryId);
    const colName = ensureUniqueColName(
      sanitizeIdent(
        g.targetColName || primaryItem?.raw.identifier || primaryItem?.pinyinInitials,
        `col_${specs.length + 1}`
      ),
      usedColNames
    );
    g.targetColName = colName;
    targetColGroupBindings[colName] = g.groupId;
    specs.push({
      targetColName: colName,
      targetColComment: primaryItem?.raw.cnName || g.label || colName,
      deId: primaryId,
      deInternalId: primaryItem?.raw.internalId || '',
      deCnName: primaryItem?.raw.cnName || colName,
      targetDataType: 'VARCHAR(128)',
      roleHint: inferRoleHintByDe(primaryItem),
      anchorGroupId: g.groupId,
      matchDeIds: [...g.deIds],
      multiHitStrategy: g.multiHitStrategy,
      isKeyCol: specs.length < 2 ? '1' : '0',
      survivorshipPolicy: 'SOURCE_PRIORITY'
    });
  } else {
    for (const id of g.deIds) {
      const item = deByIdMap.value.get(id);
      const colName = ensureUniqueColName(
        sanitizeIdent(item?.raw.identifier || item?.pinyinInitials, `col_${specs.length + 1}`),
        usedColNames
      );
      specs.push({
        targetColName: colName,
        targetColComment: item?.raw.cnName || colName,
        deId: id,
        deInternalId: item?.raw.internalId || '',
        deCnName: item?.raw.cnName || colName,
        targetDataType: 'VARCHAR(128)',
        roleHint: inferRoleHintByDe(item),
        matchDeIds: [id],
        isKeyCol: specs.length < 2 ? '1' : '0',
        survivorshipPolicy: 'SOURCE_PRIORITY'
      });
    }
  }
}

function buildDiscoveryPayload() {
  const { specs, targetColGroupBindings } = buildEffectiveTargetSpecsAndBindings();
  const groups = validAnchorGroups.value;
  const anchorRule: Api.Processing.ThemeAnchorRule = {
    rootOp: anchorRootOp.value,
    groups: groups.map(g => ({
      groupId: g.groupId,
      label: g.label,
      groupOp: g.groupOp,
      deIds: [...g.deIds],
      targetColName: g.targetColName,
      multiHitStrategy: g.multiHitStrategy
    }))
  };

  // 若符合传统 CNF（组间 AND 且所有组内为 OR），同时派生兼容快照 requiredAnchorDeGroups
  const isLegacyCnf = anchorRule.rootOp === 'AND' && anchorRule.groups.every(g => g.groupOp === 'OR');
  const requiredAnchorDeGroups = isLegacyCnf ? anchorRule.groups.map(g => [...g.deIds]) : [];

  const optionalDeIds =
    mode.value === 'TEMPLATE' && activeTemplate.value && !isAppendMode.value
      ? activeTemplate.value.targetColumns.filter(c => !c.requiredAnchor && c.deId).map(c => c.deId)
      : [...customOptionalDeIds.value];

  return {
    payload: {
      taskId: props.taskId,
      targetDsId: props.targetDsId ?? props.task?.targetDsId ?? null,
      anchorRule,
      requiredAnchorDeGroups: requiredAnchorDeGroups.length ? requiredAnchorDeGroups : undefined,
      optionalDeIds,
      targetColumns: specs.map(s => ({
        targetColName: s.targetColName,
        targetColComment: s.targetColComment,
        deId: s.deId,
        deInternalId: s.deInternalId,
        targetDataType: s.targetDataType,
        roleHint: s.roleHint,
        anchorGroupId: s.anchorGroupId,
        matchDeIds: s.matchDeIds,
        multiHitStrategy: s.multiHitStrategy
      })),
      allowedOrgLayers: allowedOrgLayers.value,
      excludeInternalOfficerRoles: excludeInternalOfficerRoles.value,
      expandEquivalenceFamily: false,
      onlyNewSources: onlyNewSources.value,
      keyword: tableKeyword.value.trim() || undefined
    },
    specs,
    anchorRule,
    requiredAnchorDeGroups,
    targetColGroupBindings
  };
}

async function runDiscover() {
  if (validAnchorGroups.value.length === 0) {
    window.$message?.warning('请至少在 1 个条件组中选择 1 个标准数据元后再反查来源表');
    return;
  }
  const { payload } = buildDiscoveryPayload();
  scanning.value = true;
  try {
    const res = await fetchDiscoverThemeSources(payload);
    if (!res.error && res.data) {
      discoveryResult.value = res.data;
      const nextSelected = new Set<string>();
      const nextRoles: Record<string, Set<string>> = {};
      const nextAuth: Record<string, number> = {};
      for (const c of res.data.candidates) {
        const key = String(c.tableId);
        nextAuth[key] = c.recommendedAuthorityWeight || 65;
        const rSet = new Set<string>();
        for (const s of c.roleSlots || []) {
          if (s.enabled) rSet.add(s.slotKey);
        }
        nextRoles[key] = rSet;
        if ((c.matchCategory === 'EXACT_SINGLE_ROLE' || c.matchCategory === 'EXACT_MULTI_ROLE') && !c.alreadyInTask) {
          nextSelected.add(key);
        }
      }
      selectedTableIds.value = nextSelected;
      roleSelectionByTable.value = nextRoles;
      authorityByTable.value = nextAuth;
    }
  } finally {
    scanning.value = false;
  }
}

function toggleTableSelection(tableId: CommonType.IdType, checked: boolean) {
  const key = String(tableId);
  const next = new Set(selectedTableIds.value);
  if (checked) next.add(key);
  else next.delete(key);
  selectedTableIds.value = next;
}

function toggleSelectAllMatched() {
  const keys = selectableMatched.value.map(c => String(c.tableId));
  if (keys.every(k => selectedTableIds.value.has(k))) {
    const next = new Set(selectedTableIds.value);
    for (const k of keys) next.delete(k);
    selectedTableIds.value = next;
  } else {
    const next = new Set(selectedTableIds.value);
    for (const k of keys) next.add(k);
    selectedTableIds.value = next;
  }
}

function toggleRoleSlot(tableId: CommonType.IdType, slotKey: string) {
  const key = String(tableId);
  const cur = new Set(roleSelectionByTable.value[key] || []);
  if (cur.has(slotKey)) cur.delete(slotKey);
  else cur.add(slotKey);
  roleSelectionByTable.value = { ...roleSelectionByTable.value, [key]: cur };
  if (cur.size > 0 && !selectedTableIds.value.has(key)) {
    toggleTableSelection(tableId, true);
  }
}

async function handleGenerate() {
  if (selectedTableIds.value.size === 0) {
    window.$message?.warning('请至少勾选 1 张匹配来源表');
    return;
  }
  const candByKey = new Map<string, Api.Processing.ThemeCandidateTable>();
  for (const c of discoveryResult.value?.candidates || []) {
    candByKey.set(String(c.tableId), c);
  }

  const selectedSources = Array.from(selectedTableIds.value)
    .map(key => {
      const c = candByKey.get(key);
      if (!c) return null;
      const roleSet = roleSelectionByTable.value[key];
      const enabledRoleSlotKeys = roleSet && roleSet.size > 0 ? Array.from(roleSet) : undefined;
      return {
        tableId: c.tableId,
        branchName: c.displayName || c.tableName,
        enabledRoleSlotKeys,
        authorityWeight: authorityByTable.value[key] ?? c.recommendedAuthorityWeight,
        sourceDomainLabel: c.sourceDomainLabel,
        incrementalCol: c.recommendedIncrementalCol,
        eventTimeCol: c.recommendedEventTimeCol
      };
    })
    .filter((x): x is NonNullable<typeof x> => x !== null);

  const { specs, anchorRule, requiredAnchorDeGroups, targetColGroupBindings } = buildDiscoveryPayload();
  const discoveryRuleJson = {
    anchorRule,
    requiredAnchorDeGroups,
    targetColGroupBindings,
    allowedOrgLayers: allowedOrgLayers.value,
    excludeInternalOfficerRoles: excludeInternalOfficerRoles.value,
    expandEquivalenceFamily: false,
    templateCode: mode.value === 'TEMPLATE' ? activeTemplateCode.value : 'CUSTOM'
  };

  let targetColumns: Api.Processing.ProcTaskColumn[] | undefined;
  let draftTask: Api.Processing.ProcTask | undefined;
  let dagLayoutJson: Record<string, any> | undefined;

  if (!isAppendMode.value) {
    const tpl = mode.value === 'TEMPLATE' ? activeTemplate.value : null;
    targetColumns = specs.map((c, idx) => ({
      sourceColName: c.targetColName,
      targetColName: c.targetColName,
      targetColComment: c.targetColComment || c.targetColName,
      deId: c.deId ?? null,
      deInternalId: c.deInternalId,
      deCnName: c.deCnName,
      targetDataType: c.targetDataType || 'VARCHAR(128)',
      targetNullable: c.isKeyCol === '1' ? '0' : '1',
      isKeyCol: c.isKeyCol || (idx === 0 ? '1' : '0'),
      keyOrder: c.isKeyCol === '1' ? idx + 1 : 0,
      included: '1',
      isPublicCol: '0',
      survivorshipPolicy: (c.survivorshipPolicy || 'SOURCE_PRIORITY') as Api.Processing.SurvivorshipPolicy,
      sortOrder: idx + 1
    }));

    const keyColNames = targetColumns.filter(c => c.isKeyCol === '1').map(c => c.targetColName);
    const dedupKeyCols = keyColNames.length > 0 ? keyColNames : targetColumns.slice(0, 1).map(c => c.targetColName);

    draftTask = {
      taskName: draftTaskName.value.trim() || (tpl ? `${tpl.templateName}融合` : '自定义主题多表融合'),
      taskMode: 'FUSION_MATRIX',
      processMode: 'OFFLINE',
      engineType: 'DORIS_ELT',
      sourceTableId: null,
      targetDsId: props.targetDsId ?? null,
      targetTableName: draftTargetTableName.value.trim() || (tpl ? tpl.recommendedTableName : 'dws_custom_theme'),
      stdOrgLayerCode: 'TOPIC',
      stdDisplayName: draftTaskName.value.trim() || (tpl ? tpl.templateName : '自定义主题'),
      stdSensitivityLevel: '03',
      stdAcquireModeCode: '03',
      includePublicCols: '1',
      writeMode: 'PARTITION_OVERWRITE',
      triggerMode: 'MANUAL',
      executionMode: 'DAG_PARTITIONED',
      fusionConfigJson: {
        fusionStrategy: tpl?.recommendedFusionStrategy || 'FIELD_SURVIVORSHIP',
        dedupKeyCols,
        filterNullEntityKeys: true,
        treatBlankAsNull: true
      }
    };
    dagLayoutJson = tpl?.defaultDagLayout;
  }

  generating.value = true;
  try {
    const res = await fetchAutoGenerateThemeFusion({
      taskId: props.taskId,
      task: draftTask,
      targetColumns,
      discoveryRuleJson,
      dagLayoutJson,
      enableDagMode: true,
      selectedSources
    });
    if (!res.error && res.data) {
      window.$message?.success(
        isAppendMode.value
          ? `已追加 ${selectedSources.length} 张源表至主题 DAG，所有标准字段已完成自动映射`
          : `已一键生成主题多表融合 DAG（纳入 ${selectedSources.length} 张标准化源表）`
      );
      emit('generated', res.data);
      emit('update:show', false);
    }
  } finally {
    generating.value = false;
  }
}

watch(
  () => props.show,
  visible => {
    if (visible) {
      loadTemplatesAndInit();
    }
  }
);
</script>

<template>
  <NDrawer
    :show="show"
    width="min(1060px, 95vw)"
    placement="right"
    :mask-closable="false"
    @update:show="v => emit('update:show', v)"
  >
    <NDrawerContent
      :title="isAppendMode ? '主题雷达 · 发现并追加新匹配标准化源表' : '按标准要素智能反查源表并生成主题 DAG'"
      closable
      body-content-style="display: flex; flex-direction: column; height: 100%; padding: 14px 16px;"
    >
      <div
        class="proc-studio-scope flex min-h-0 flex-1 flex-col gap-3 overflow-hidden"
        :class="{ 'is-dark': themeStore.darkMode }"
      >
        <!-- 1. 顶部主题蓝本与 2 层「且 / 或」锚点条件构造器 -->
        <div class="proc-recessed shrink-0 space-y-2.5 p-3">
          <template v-if="!isAppendMode">
            <div class="flex flex-wrap items-center justify-between gap-2">
              <div class="flex items-center gap-2">
                <span class="text-xs font-semibold proc-ink-1">第 1 步 · 确定目标主题与源表命中条件</span>
                <span class="text-[11px] proc-ink-3">点选蓝本一键预填，下方且 / 或条件可自由增删微调</span>
              </div>
              <div class="flex items-center gap-2">
                <NInput
                  v-model:value="draftTaskName"
                  size="small"
                  placeholder="主题融合任务名称"
                  style="width: 196px"
                />
                <NInput
                  v-model:value="draftTargetTableName"
                  size="small"
                  placeholder="目标主题表名"
                  style="width: 168px"
                />
              </div>
            </div>

            <!-- 模板快捷预填条 + 自定义空白入口 -->
            <div class="grid grid-cols-2 gap-2 lg:grid-cols-4">
              <button
                v-for="tpl in templates"
                :key="tpl.templateCode"
                type="button"
                class="flex flex-col gap-0.5 rounded-lg border px-2.5 py-2 text-left transition-all"
                :class="
                  mode === 'TEMPLATE' && activeTemplateCode === tpl.templateCode
                    ? 'border-[var(--proc-accent)] bg-[var(--proc-accent-soft)]'
                    : 'border-[var(--proc-border)] bg-[var(--proc-bg-surface)] hover:border-[var(--proc-border-strong)]'
                "
                @click="handleSelectTemplate(tpl.templateCode)"
              >
                <div class="flex items-center justify-between gap-1">
                  <span class="truncate text-xs font-semibold proc-ink-1">{{ tpl.templateName }}</span>
                  <span
                    class="shrink-0 rounded bg-black/5 px-1.5 py-0.5 font-mono text-[10px] proc-ink-2 dark:bg-white/10"
                  >
                    {{ tpl.targetColumns.length }} 列
                  </span>
                </div>
                <div class="line-clamp-1 text-[11px] proc-ink-3">{{ tpl.description }}</div>
              </button>

              <button
                type="button"
                class="flex flex-col justify-center gap-0.5 rounded-lg border border-dashed px-2.5 py-2 text-left transition-all"
                :class="
                  mode === 'CUSTOM'
                    ? 'border-[var(--proc-accent)] bg-[var(--proc-accent-soft)]'
                    : 'border-[var(--proc-border-strong)] bg-[var(--proc-bg-surface)] hover:border-[var(--proc-accent)]'
                "
                @click="handleSwitchCustomMode"
              >
                <div class="flex items-center gap-1 text-xs font-semibold proc-ink-1">
                  <icon-carbon-add class="text-14px text-[var(--proc-accent)]" />
                  <span>自定义空白规则</span>
                </div>
                <div class="line-clamp-1 text-[11px] proc-ink-3">从零组合任意标准数据元的且 / 或条件</div>
              </button>
            </div>
          </template>

          <!-- 追加模式下：先以紧凑公式条展示已保存规则，按需展开微调 -->
          <div
            v-if="isAppendMode"
            class="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--proc-border)] bg-[var(--proc-bg-surface)] px-2.5 py-1.5 text-xs"
          >
            <div class="flex min-w-0 flex-wrap items-center gap-1.5">
              <span class="font-medium proc-ink-2">当前命中规则：</span>
              <template v-for="(tk, ti) in formulaTokens" :key="ti">
                <span v-if="tk.kind === 'PAREN'" class="font-mono text-xs font-semibold proc-ink-3">{{ tk.text }}</span>
                <span
                  v-else-if="tk.kind === 'AND'"
                  class="rounded bg-[var(--proc-accent-soft)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--proc-accent)]"
                >
                  {{ tk.text }}
                </span>
                <span
                  v-else-if="tk.kind === 'OR'"
                  class="rounded bg-emerald-500/12 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-700 dark:text-emerald-300"
                >
                  {{ tk.text }}
                </span>
                <span v-else class="rounded bg-black/[0.05] px-1.5 py-0.5 text-[11px] proc-ink-1 dark:bg-white/[0.08]">
                  {{ tk.text }}
                </span>
              </template>
            </div>
            <NButton size="tiny" quaternary type="primary" @click="showAppendRuleEditor = !showAppendRuleEditor">
              {{ showAppendRuleEditor ? '收起条件配置' : '微调且 / 或条件' }}
            </NButton>
          </div>

          <!-- 可视 2 层「且 / 或」锚点条件组构造器 -->
          <div
            v-if="!isAppendMode || showAppendRuleEditor"
            class="space-y-2 rounded-xl border border-[var(--proc-border)] bg-[var(--proc-bg-surface)] p-2.5"
          >
            <div class="flex flex-wrap items-center justify-between gap-2">
              <div class="flex flex-wrap items-center gap-2">
                <span class="text-[11px] font-semibold proc-ink-1">锚点条件组</span>
                <template v-if="anchorGroups.length >= 2">
                  <span class="text-[11px] proc-ink-3">组间关系</span>
                  <div class="proc-seg-track">
                    <button
                      type="button"
                      class="proc-seg-item"
                      :class="{ 'is-selected': anchorRootOp === 'AND' }"
                      @click="anchorRootOp = 'AND'"
                    >
                      全部组满足（且）
                    </button>
                    <button
                      type="button"
                      class="proc-seg-item"
                      :class="{ 'is-selected': anchorRootOp === 'OR' }"
                      @click="anchorRootOp = 'OR'"
                    >
                      任一组满足（或）
                    </button>
                  </div>
                </template>
              </div>

              <div class="flex flex-wrap items-center gap-1.5">
                <NButton size="tiny" secondary @click="applyQuickPresetGroup('PHONE')">+ 常用电话组</NButton>
                <NButton size="tiny" secondary @click="applyQuickPresetGroup('PERSON_ID')">+ 常用证件组</NButton>
                <NButton size="tiny" type="primary" secondary @click="addAnchorGroup">
                  <template #icon>
                    <icon-carbon-add />
                  </template>
                  添加条件组
                </NButton>
              </div>
            </div>

            <!-- 条件组行列表 -->
            <div class="space-y-1.5">
              <div
                v-for="(grp, gIdx) in anchorGroups"
                :key="grp.groupId"
                class="flex flex-wrap items-center gap-2 rounded-lg border border-[var(--proc-border)] bg-[var(--proc-bg-recessed)]/70 px-2.5 py-1.5"
              >
                <span class="w-9 shrink-0 font-mono text-[11px] font-semibold proc-ink-3">组 {{ gIdx + 1 }}</span>

                <!-- 组内逻辑切换胶囊（或 / 且） -->
                <NTooltip trigger="hover">
                  <template #trigger>
                    <button
                      type="button"
                      class="shrink-0 cursor-pointer rounded-md border px-2 py-0.5 text-[11px] font-semibold transition-colors"
                      :class="
                        grp.deIds.length <= 1
                          ? 'border-[var(--proc-border)] bg-[var(--proc-bg-surface)] proc-ink-3'
                          : grp.groupOp === 'OR'
                            ? 'border-emerald-500/35 bg-emerald-500/12 text-emerald-700 hover:bg-emerald-500/20 dark:text-emerald-300'
                            : 'border-[var(--proc-accent-border)] bg-[var(--proc-accent-soft)] text-[var(--proc-accent)]'
                      "
                      @click="toggleGroupOp(grp)"
                    >
                      {{ grp.groupOp === 'OR' ? '组内 · 或' : '组内 · 且' }}
                    </button>
                  </template>
                  点击切换组内逻辑：「或」= 源表包含组内任一数据元即命中；「且」= 源表须同时包含组内全部数据元
                </NTooltip>

                <!-- 本地零延迟标准数据元多选器 -->
                <div class="min-w-[260px] flex-1">
                  <NSelect
                    v-model:value="grp.deIds"
                    size="small"
                    multiple
                    filterable
                    remote
                    clearable
                    :loading="loadingCatalog"
                    :options="getGroupSelectOptions(grp)"
                    placeholder="输入中文、简称(lxdh/yddh/sjhm/gmsfhm)或同义词..."
                    @search="kw => (groupSearchKw[grp.groupId] = kw)"
                  />
                </div>

                <!-- 同角色命中同一 OR 组多列时的双模策略切换 -->
                <NTooltip v-if="grp.groupOp === 'OR' && grp.deIds.length >= 2" trigger="hover">
                  <template #trigger>
                    <div class="proc-seg-track shrink-0">
                      <button
                        type="button"
                        class="proc-seg-item"
                        :class="{ 'is-selected': grp.multiHitStrategy === 'UNION_ALL_EXPAND' }"
                        @click="grp.multiHitStrategy = 'UNION_ALL_EXPAND'"
                      >
                        拆行全收
                      </button>
                      <button
                        type="button"
                        class="proc-seg-item"
                        :class="{ 'is-selected': grp.multiHitStrategy === 'COALESCE_PRIORITY' }"
                        @click="grp.multiHitStrategy = 'COALESCE_PRIORITY'"
                      >
                        按序合并
                      </button>
                    </div>
                  </template>
                  当同一张表同时包含组内多个字段（如既有移动电话又有固定电话）：【拆行全收】全部抽入主题不漏号；【按序合并】按上方排列先后取首个非空值
                </NTooltip>

                <NButton
                  size="tiny"
                  quaternary
                  :disabled="anchorGroups.length <= 1"
                  @click="removeAnchorGroup(grp.groupId)"
                >
                  <template #icon>
                    <icon-carbon-trash-can />
                  </template>
                </NButton>
              </div>
            </div>

            <!-- 实时自然语言公式预览条 -->
            <div
              v-if="formulaTokens.length > 0"
              class="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-[var(--proc-bg-recessed)] px-2.5 py-1.5 text-[11px]"
            >
              <div class="flex flex-wrap items-center gap-1">
                <span class="mr-0.5 font-medium proc-ink-3">命中公式：</span>
                <template v-for="(tk, ti) in formulaTokens" :key="ti">
                  <span v-if="tk.kind === 'PAREN'" class="font-mono text-xs font-semibold proc-ink-3">
                    {{ tk.text }}
                  </span>
                  <span
                    v-else-if="tk.kind === 'AND'"
                    class="rounded bg-[var(--proc-accent-soft)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--proc-accent)]"
                  >
                    {{ tk.text }}
                  </span>
                  <span
                    v-else-if="tk.kind === 'OR'"
                    class="rounded bg-emerald-500/12 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-700 dark:text-emerald-300"
                  >
                    {{ tk.text }}
                  </span>
                  <span
                    v-else
                    class="rounded border border-[var(--proc-border)] bg-[var(--proc-bg-surface)] px-1.5 py-0.5 font-medium proc-ink-1"
                  >
                    {{ tk.text }}
                  </span>
                </template>
              </div>
              <span class="text-[10px] proc-ink-3">同角色槽位闭合命中；跨限定词角色自动隔离防错配</span>
            </div>

            <!-- 自定义模式下的可选补全数据元 -->
            <div v-if="!isAppendMode && mode === 'CUSTOM'" class="flex items-center gap-2 pt-0.5">
              <span class="shrink-0 text-[11px] font-medium proc-ink-2">可选补全列</span>
              <div class="flex-1">
                <NSelect
                  v-model:value="customOptionalDeIds"
                  size="small"
                  multiple
                  filterable
                  remote
                  clearable
                  :loading="loadingCatalog"
                  :options="optionalSelectOptions"
                  placeholder="可选：如姓名、采集时间、行政区划（有则自动映射，无则置空）"
                  @search="kw => (optionalSearchKw = kw)"
                />
              </div>
            </div>
          </div>

          <!-- 筛选与扫描控制条 -->
          <div class="flex flex-wrap items-center justify-between gap-2 pt-0.5">
            <div class="flex flex-wrap items-center gap-3 text-xs">
              <NSelect
                v-model:value="allowedOrgLayers"
                size="small"
                multiple
                :max-tag-count="2"
                :options="orgLayerOptions"
                placeholder="来源库层"
                style="width: 224px"
              />
              <NInput
                v-model:value="tableKeyword"
                size="small"
                clearable
                placeholder="筛选候选表名..."
                style="width: 160px"
                @keyup.enter="runDiscover"
              />
              <label class="flex cursor-pointer items-center gap-1.5 proc-ink-2">
                <NSwitch v-model:value="excludeInternalOfficerRoles" size="small" />
                <span>过滤内部办案角色</span>
              </label>
              <label v-if="isAppendMode" class="flex cursor-pointer items-center gap-1.5 proc-ink-2">
                <NSwitch v-model:value="onlyNewSources" size="small" />
                <span>仅看新表</span>
              </label>
            </div>

            <NButton size="small" type="primary" secondary :loading="scanning || loadingTemplates" @click="runDiscover">
              <template #icon>
                <icon-carbon-search />
              </template>
              全库要素反查
            </NButton>
          </div>
        </div>

        <!-- 2. 反查结果统计条 + 分组列表 -->
        <div class="flex min-h-0 flex-1 flex-col overflow-hidden rounded-xl border border-[var(--proc-border)]">
          <div
            class="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-[var(--proc-border)] px-3.5 py-2"
          >
            <div class="flex flex-wrap items-center gap-2 text-xs">
              <span class="font-semibold proc-ink-1">第 2 步 · 确认纳入源表与表内抽取槽位</span>
              <template v-if="discoveryResult">
                <span class="proc-pill proc-pill-neutral font-mono proc-tabular">
                  耗时 {{ discoveryResult.elapsedMs }}ms · 扫描 {{ discoveryResult.scannedTableCount }} 表
                </span>
                <span class="proc-pill proc-pill-ok font-mono proc-tabular">
                  命中 {{ discoveryResult.matchedTableCount }} 张（新表 +{{ discoveryResult.newMatchedTableCount }}）
                </span>
                <span
                  v-if="discoveryResult.excludedOrCrossRoleCount > 0"
                  class="proc-pill proc-pill-warn font-mono proc-tabular"
                >
                  隔离提示 {{ discoveryResult.excludedOrCrossRoleCount }} 张
                </span>
              </template>
            </div>

            <div class="flex items-center gap-2">
              <NButton
                v-if="selectableMatched.length > 0 && activeResultTab === 'matched'"
                size="tiny"
                secondary
                @click="toggleSelectAllMatched"
              >
                {{
                  selectableMatched.every(c => selectedTableIds.has(String(c.tableId)))
                    ? '取消全选'
                    : `全选可纳入 (${selectableMatched.length})`
                }}
              </NButton>
            </div>
          </div>

          <NTabs v-model:value="activeResultTab" type="line" size="small" class="px-3.5 pt-1">
            <NTabPane name="matched" :tab="`完全命中源表 (${matchedCandidates.length})`" />
            <NTabPane name="isolated" :tab="`已隔离角色 / 跨角色提示 (${isolatedCandidates.length})`" />
          </NTabs>

          <div class="min-h-0 flex-1 overflow-y-auto px-3.5 pb-3">
            <NSpin :show="scanning">
              <!-- Tab 1: 完全命中源表 -->
              <template v-if="activeResultTab === 'matched'">
                <NEmpty
                  v-if="!scanning && matchedCandidates.length === 0"
                  description="当前条件下未发现满足锚点逻辑的标准化表，可调整上方「且 / 或」条件、放宽来源库层或先在单表标准化完成字段对标"
                  class="py-12"
                />
                <div v-else class="flex flex-col gap-2 pt-1">
                  <div
                    v-for="cand in matchedCandidates"
                    :key="String(cand.tableId)"
                    class="rounded-xl border p-3 transition-colors"
                    :class="
                      selectedTableIds.has(String(cand.tableId))
                        ? 'border-[var(--proc-accent-border)] bg-[var(--proc-accent-soft)]/50'
                        : 'border-[var(--proc-border)] bg-[var(--proc-bg-surface)]'
                    "
                  >
                    <div class="flex flex-wrap items-start justify-between gap-2">
                      <div class="flex min-w-0 items-start gap-2.5">
                        <NCheckbox
                          :checked="selectedTableIds.has(String(cand.tableId))"
                          :disabled="Boolean(cand.alreadyInTask)"
                          class="mt-0.5"
                          @update:checked="v => toggleTableSelection(cand.tableId, v)"
                        />
                        <DatasourceTypeIcon :type="cand.dsType || 'doris'" :size="18" class="mt-0.5 shrink-0" />
                        <div class="min-w-0">
                          <div class="flex flex-wrap items-center gap-1.5">
                            <span class="text-xs font-semibold proc-ink-1">{{ cand.displayName }}</span>
                            <span class="font-mono text-[11px] proc-ink-3">
                              {{ cand.dbName ? `${cand.dbName}.` : '' }}{{ cand.tableName }}
                            </span>
                            <NTag v-if="cand.alreadyInTask" size="tiny" type="info" :bordered="false">已在 DAG 中</NTag>
                            <NTag v-if="cand.sameDorisAsTarget" size="tiny" type="success" :bordered="false">
                              同实例直连
                            </NTag>
                            <NTag
                              v-if="cand.matchCategory === 'EXACT_MULTI_ROLE'"
                              size="tiny"
                              type="warning"
                              :bordered="false"
                            >
                              多路裂变 · {{ cand.activeRoleCount }} 槽位
                            </NTag>
                          </div>
                          <div class="mt-1 flex flex-wrap items-center gap-2 text-[11px] proc-ink-3">
                            <span>来源域：{{ cand.sourceDomainLabel }}</span>
                            <span>·</span>
                            <span>自动映射 {{ cand.autoMappedCount }}/{{ cand.totalTargetColCount }} 列</span>
                            <span>·</span>
                            <span class="font-mono proc-tabular">{{ (cand.rowCount ?? 0).toLocaleString() }} 行</span>
                            <span v-if="cand.recommendedEventTimeCol">
                              · 时间列
                              <code class="font-mono">{{ cand.recommendedEventTimeCol }}</code>
                            </span>
                          </div>
                          <div
                            v-if="cand.roleSlots[0]?.matchedExplain"
                            class="mt-1 text-[11px] text-[var(--proc-accent)]"
                          >
                            {{ cand.roleSlots[0].matchedExplain }}
                          </div>
                        </div>
                      </div>

                      <div class="flex shrink-0 items-center gap-2 text-xs">
                        <span class="text-[11px] proc-ink-3">权威度</span>
                        <NInputNumber
                          v-model:value="authorityByTable[String(cand.tableId)]"
                          size="tiny"
                          :min="1"
                          :max="100"
                          :show-button="false"
                          style="width: 56px"
                        />
                      </div>
                    </div>

                    <!-- 角色与多列拆行槽位交互开关（1 物理表 = 1 DAG 节点，表内各槽位独立启停） -->
                    <div class="mt-2.5 flex flex-wrap items-center gap-1.5 pl-6">
                      <span class="text-[11px] proc-ink-3">表内抽取槽位：</span>
                      <NTooltip v-for="slot in cand.roleSlots" :key="slot.slotKey" trigger="hover">
                        <template #trigger>
                          <button
                            type="button"
                            class="inline-flex cursor-pointer items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] transition-colors"
                            :class="
                              roleSelectionByTable[String(cand.tableId)]?.has(slot.slotKey)
                                ? 'border-[var(--proc-accent-border)] bg-[var(--proc-accent-soft)] font-medium text-[var(--proc-accent)]'
                                : 'border-[var(--proc-border-strong)] bg-transparent proc-ink-3 line-through'
                            "
                            @click="toggleRoleSlot(cand.tableId, slot.slotKey)"
                          >
                            <icon-carbon-checkmark
                              v-if="roleSelectionByTable[String(cand.tableId)]?.has(slot.slotKey)"
                              class="text-11px"
                            />
                            <span>{{ slot.roleLabel }}</span>
                            <span class="font-mono text-[10px] opacity-75">
                              ({{ Object.keys(slot.columnMappings || {}).length }}列)
                            </span>
                          </button>
                        </template>
                        <div>
                          <div>{{ slot.matchedExplain || slot.roleLabel }}</div>
                          <div v-if="slot.nonNullFilterCols?.length" class="mt-0.5 opacity-80">
                            自动附带非空过滤：{{ slot.nonNullFilterCols.join(', ') }}
                          </div>
                        </div>
                      </NTooltip>

                      <NTooltip v-for="off in cand.excludedOfficerSlots" :key="off.slotKey" trigger="hover">
                        <template #trigger>
                          <button
                            type="button"
                            class="inline-flex cursor-pointer items-center gap-1 rounded-full border border-dashed px-2 py-0.5 text-[11px]"
                            :class="
                              roleSelectionByTable[String(cand.tableId)]?.has(off.slotKey)
                                ? 'border-amber-500/40 bg-amber-500/12 text-amber-700 dark:text-amber-300'
                                : 'border-[var(--proc-border)] proc-ink-3 opacity-70'
                            "
                            @click="toggleRoleSlot(cand.tableId, off.slotKey)"
                          >
                            <span>{{ off.roleLabel }}（办案角色）</span>
                          </button>
                        </template>
                        警务内部办案工作人员角色，默认不纳入社会主体主题；点击可显式启用
                      </NTooltip>
                    </div>
                  </div>
                </div>
              </template>

              <!-- Tab 2: 已隔离内部办案角色 / 跨角色关联提示 -->
              <template v-else>
                <NEmpty
                  v-if="!scanning && isolatedCandidates.length === 0"
                  description="暂无被隔离的异常或跨角色源表"
                  class="py-12"
                />
                <div v-else class="flex flex-col gap-2 pt-1">
                  <div
                    v-for="cand in isolatedCandidates"
                    :key="String(cand.tableId)"
                    class="rounded-xl border border-amber-500/25 bg-amber-500/[0.04] p-3 text-xs"
                  >
                    <div class="flex items-center justify-between gap-2">
                      <div class="flex items-center gap-2">
                        <span class="font-semibold proc-ink-1">{{ cand.displayName }}</span>
                        <span class="font-mono text-[11px] proc-ink-3">{{ cand.tableName }}</span>
                        <NTag size="tiny" type="warning" :bordered="false">
                          {{ cand.matchCategory === 'OFFICER_ONLY' ? '仅含内部办案角色' : '跨角色要素分离' }}
                        </NTag>
                      </div>
                      <span class="text-[11px] proc-ink-3">{{ cand.matchSummary }}</span>
                    </div>
                    <div
                      v-for="(warn, wi) in cand.crossRoleWarnings"
                      :key="wi"
                      class="mt-1.5 text-[11px] text-amber-700 dark:text-amber-300"
                    >
                      · {{ warn }}
                    </div>
                  </div>
                </div>
              </template>
            </NSpin>
          </div>
        </div>
      </div>

      <template #footer>
        <div class="flex w-full items-center justify-between gap-3">
          <span class="text-xs proc-ink-3">
            已勾选
            <strong class="font-mono font-semibold text-[var(--proc-accent)]">{{ selectedCount }}</strong>
            张标准化源表（1 物理表 = 1 DAG 节点，表内多角色 / 多电话槽位自动拆分且防跨角色混配）
          </span>
          <div class="flex items-center gap-2">
            <NButton size="small" @click="emit('update:show', false)">取消</NButton>
            <NButton
              size="small"
              type="primary"
              round
              :loading="generating"
              :disabled="selectedCount === 0"
              @click="handleGenerate"
            >
              {{
                isAppendMode ? `一键追加 ${selectedCount} 张源表至 DAG` : `一键生成主题 DAG（${selectedCount} 张源表）`
              }}
            </NButton>
          </div>
        </div>
      </template>
    </NDrawerContent>
  </NDrawer>
</template>
