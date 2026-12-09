import { computed, ref } from 'vue';
import { fetchGetOrgCategoryTree } from '@/service/api/metadata/category';

export interface OrgCategoryColorStyle {
  dot: string;
  bg: string;
  text: string;
  border: string;
  tagType: 'default' | 'info' | 'primary' | 'success' | 'warning' | 'error';
}

export const ORG_CATEGORY_COLOR_MAP: Record<string, OrgCategoryColorStyle> = {
  slate: {
    dot: '#64748b',
    bg: 'rgba(100, 116, 139, 0.12)',
    text: '#475569',
    border: 'rgba(100, 116, 139, 0.28)',
    tagType: 'default'
  },
  sky: {
    dot: '#0284c7',
    bg: 'rgba(2, 132, 199, 0.11)',
    text: '#0369a1',
    border: 'rgba(2, 132, 199, 0.26)',
    tagType: 'info'
  },
  blue: {
    dot: '#2563eb',
    bg: 'rgba(37, 99, 235, 0.11)',
    text: '#1d4ed8',
    border: 'rgba(37, 99, 235, 0.26)',
    tagType: 'info'
  },
  indigo: {
    dot: '#4f46e5',
    bg: 'rgba(79, 70, 229, 0.11)',
    text: '#4338ca',
    border: 'rgba(79, 70, 229, 0.26)',
    tagType: 'primary'
  },
  violet: {
    dot: '#7c3aed',
    bg: 'rgba(124, 58, 237, 0.11)',
    text: '#6d28d9',
    border: 'rgba(124, 58, 237, 0.26)',
    tagType: 'primary'
  },
  amber: {
    dot: '#d97706',
    bg: 'rgba(217, 119, 6, 0.12)',
    text: '#b45309',
    border: 'rgba(217, 119, 6, 0.28)',
    tagType: 'warning'
  },
  emerald: {
    dot: '#059669',
    bg: 'rgba(5, 150, 105, 0.11)',
    text: '#047857',
    border: 'rgba(5, 150, 105, 0.26)',
    tagType: 'success'
  },
  rose: {
    dot: '#e11d48',
    bg: 'rgba(225, 29, 72, 0.11)',
    text: '#be123c',
    border: 'rgba(225, 29, 72, 0.26)',
    tagType: 'error'
  },
  cyan: {
    dot: '#0891b2',
    bg: 'rgba(8, 145, 178, 0.11)',
    text: '#0e7490',
    border: 'rgba(8, 145, 178, 0.26)',
    tagType: 'info'
  }
};

export const DEFAULT_ORG_CATEGORY_FALLBACKS: Api.Metadata.OrgCategory[] = [
  {
    categoryId: 100001,
    parentId: 0,
    rootCode: 'SOURCE',
    levelDepth: 1,
    categoryName: '来源业务库',
    categoryCode: 'SOURCE',
    catalogL1Code: '',
    colorToken: 'slate',
    isBuiltin: '1',
    orderNum: 1,
    datasourceCount: 0,
    tableCount: 0,
    children: []
  },
  {
    categoryId: 100002,
    parentId: 0,
    rootCode: 'CONVERGE',
    levelDepth: 1,
    categoryName: '汇聚库',
    categoryCode: 'CONVERGE',
    catalogL1Code: '',
    colorToken: 'sky',
    isBuiltin: '1',
    orderNum: 2,
    datasourceCount: 0,
    tableCount: 0,
    children: []
  },
  {
    categoryId: 100003,
    parentId: 0,
    rootCode: 'ORIGINAL',
    levelDepth: 1,
    categoryName: '原始库',
    categoryCode: 'ORIGINAL',
    catalogL1Code: '01',
    colorToken: 'blue',
    isBuiltin: '1',
    orderNum: 3,
    datasourceCount: 0,
    tableCount: 0,
    children: []
  },
  {
    categoryId: 100004,
    parentId: 0,
    rootCode: 'RESOURCE',
    levelDepth: 1,
    categoryName: '资源库',
    categoryCode: 'RESOURCE',
    catalogL1Code: '02',
    colorToken: 'indigo',
    isBuiltin: '1',
    orderNum: 4,
    datasourceCount: 0,
    tableCount: 0,
    children: []
  },
  {
    categoryId: 100005,
    parentId: 0,
    rootCode: 'TOPIC',
    levelDepth: 1,
    categoryName: '主题库',
    categoryCode: 'TOPIC',
    catalogL1Code: '03',
    colorToken: 'violet',
    isBuiltin: '1',
    orderNum: 5,
    datasourceCount: 0,
    tableCount: 0,
    children: []
  },
  {
    categoryId: 100006,
    parentId: 0,
    rootCode: 'KNOWLEDGE',
    levelDepth: 1,
    categoryName: '知识库',
    categoryCode: 'KNOWLEDGE',
    catalogL1Code: '04',
    colorToken: 'amber',
    isBuiltin: '1',
    orderNum: 6,
    datasourceCount: 0,
    tableCount: 0,
    children: []
  },
  {
    categoryId: 100007,
    parentId: 0,
    rootCode: 'SPECIAL',
    levelDepth: 1,
    categoryName: '业务/专题库',
    categoryCode: 'SPECIAL',
    catalogL1Code: '05',
    colorToken: 'emerald',
    isBuiltin: '1',
    orderNum: 7,
    datasourceCount: 0,
    tableCount: 0,
    children: []
  },
  {
    categoryId: 100008,
    parentId: 0,
    rootCode: 'ELEMENT_INDEX',
    levelDepth: 1,
    categoryName: '业务要素索引库',
    categoryCode: 'ELEMENT_INDEX',
    catalogL1Code: '06',
    colorToken: 'rose',
    isBuiltin: '1',
    orderNum: 8,
    datasourceCount: 0,
    tableCount: 0,
    children: []
  }
];

const LEGACY_CODE_ALIAS: Record<string, string> = {
  ODS: 'CONVERGE',
  STG: 'CONVERGE',
  STAGE: 'CONVERGE',
  ORIGINAL_240: 'ORIGINAL',
  RAW: 'ORIGINAL',
  RESOURCE_241: 'RESOURCE',
  DWD: 'RESOURCE',
  TOPIC_242: 'TOPIC',
  THEME_240: 'TOPIC',
  THEME: 'TOPIC',
  DWS: 'TOPIC',
  KNOWLEDGE_04: 'KNOWLEDGE',
  DIM: 'KNOWLEDGE',
  BUSINESS_05: 'SPECIAL',
  BUSINESS: 'SPECIAL',
  ADS: 'SPECIAL',
  DM: 'SPECIAL',
  INDEX_243: 'ELEMENT_INDEX',
  INDEX: 'ELEMENT_INDEX'
};

export const ORG_CAT_SOURCE_LABELS: Record<string, string> = {
  TABLE_MANUAL: '表级人工覆写',
  TABLE: '表级人工覆写',
  PROC_PUBLISHED: '加工发布写入',
  SCHEMA_MANUAL: '库级显式标注',
  SCHEMA_INHERITED: '继承自所属库',
  SCHEMA: '继承自所属库',
  DS_INHERITED: '继承自数据源',
  DATASOURCE: '继承自数据源',
  RULE: '规则自动归类',
  AUTO: '默认自动归类'
};

export function normalizeOrgCategoryCode(rawCode?: string | null): string {
  if (!rawCode) return '';
  const trimmed = String(rawCode).trim();
  const upper = trimmed.toUpperCase();
  return LEGACY_CODE_ALIAS[upper] || trimmed;
}

export function getOrgCategoryColorStyle(token?: string | null): OrgCategoryColorStyle {
  if (!token) return ORG_CATEGORY_COLOR_MAP.slate;
  return ORG_CATEGORY_COLOR_MAP[token] || ORG_CATEGORY_COLOR_MAP.slate;
}

export function getOrgCategorySourceLabel(source?: string | null): string {
  if (!source) return '';
  return ORG_CAT_SOURCE_LABELS[String(source).trim().toUpperCase()] || String(source);
}

// 模块级单例缓存，避免同一会话多个组件重复请求分类树
const sharedTree = ref<Api.Metadata.OrgCategory[]>([]);
const sharedLoading = ref(false);
const sharedLoaded = ref(false);
const sharedError = ref('');
let inflightPromise: Promise<Api.Metadata.OrgCategory[]> | null = null;

function flattenTree(nodes: Api.Metadata.OrgCategory[]): Api.Metadata.OrgCategory[] {
  const result: Api.Metadata.OrgCategory[] = [];
  const walk = (list: Api.Metadata.OrgCategory[]) => {
    for (const item of list) {
      result.push(item);
      if (item.children?.length) {
        walk(item.children);
      }
    }
  };
  walk(nodes);
  return result;
}

export function useOrgCategoryTree(autoLoad = true) {
  async function loadTree(force = false): Promise<Api.Metadata.OrgCategory[]> {
    if (!force && sharedLoaded.value && sharedTree.value.length > 0) {
      return sharedTree.value;
    }
    if (!force && inflightPromise) {
      return inflightPromise;
    }
    sharedLoading.value = true;
    sharedError.value = '';
    inflightPromise = (async () => {
      try {
        const { data, error } = await fetchGetOrgCategoryTree();
        if (error) {
          sharedError.value = error.message || '加载数据组织分类失败';
          return sharedTree.value;
        }
        sharedTree.value = data || [];
        sharedLoaded.value = true;
        return sharedTree.value;
      } finally {
        sharedLoading.value = false;
        inflightPromise = null;
      }
    })();
    return inflightPromise;
  }

  if (autoLoad && !sharedLoaded.value && !sharedLoading.value) {
    loadTree(false).catch(() => {});
  }

  const effectiveTree = computed<Api.Metadata.OrgCategory[]>(() =>
    sharedTree.value.length > 0 ? sharedTree.value : DEFAULT_ORG_CATEGORY_FALLBACKS
  );

  const flatList = computed(() => flattenTree(effectiveTree.value));

  const byIdMap = computed(() => {
    const map = new Map<string, Api.Metadata.OrgCategory>();
    for (const item of flatList.value) {
      map.set(String(item.categoryId), item);
    }
    return map;
  });

  const byCodeMap = computed(() => {
    const map = new Map<string, Api.Metadata.OrgCategory>();
    for (const item of flatList.value) {
      map.set(item.categoryCode, item);
      map.set(item.categoryCode.toUpperCase(), item);
    }
    return map;
  });

  function findById(id?: CommonType.IdType | null): Api.Metadata.OrgCategory | undefined {
    if (id === null || id === undefined || id === '') return undefined;
    return byIdMap.value.get(String(id));
  }

  function findByCode(code?: string | null): Api.Metadata.OrgCategory | undefined {
    if (!code) return undefined;
    const trimmed = String(code).trim();
    const direct = byCodeMap.value.get(trimmed) || byCodeMap.value.get(trimmed.toUpperCase());
    if (direct) return direct;
    const norm = normalizeOrgCategoryCode(trimmed);
    return byCodeMap.value.get(norm) || byCodeMap.value.get(norm.toUpperCase());
  }

  function resolveName(code?: string | null, id?: CommonType.IdType | null, fallback = '-'): string {
    const found = findById(id) || findByCode(code);
    if (found) return found.categoryName;
    if (code) return normalizeOrgCategoryCode(code);
    return fallback;
  }

  function resolveColorToken(code?: string | null, id?: CommonType.IdType | null): string {
    const found = findById(id) || findByCode(code);
    return found?.colorToken || 'slate';
  }

  return {
    tree: effectiveTree,
    rawTree: sharedTree,
    flatList,
    loading: sharedLoading,
    loaded: sharedLoaded,
    loadError: sharedError,
    loadTree,
    refresh: () => loadTree(true),
    findById,
    findByCode,
    resolveName,
    resolveColorToken
  };
}
