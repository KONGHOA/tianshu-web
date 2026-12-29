export type DeFacetKey = 'ALL' | 'PERSON' | 'CASE' | 'ADDRESS' | 'TIME' | 'OBJECT' | 'ORG' | 'CODE';
export type DqFacetKey = 'ALL' | 'ROLE' | 'ORG' | 'PLACE' | 'TIME' | 'ACTION' | 'OBJECT' | 'OTHER';
export type CatalogSortBy = 'FREQ' | 'CODE';

export interface FacetOption<T extends string = string> {
  key: T;
  label: string;
}

export const DE_FACETS: FacetOption<DeFacetKey>[] = [
  { key: 'ALL', label: '全部' },
  { key: 'PERSON', label: '人员' },
  { key: 'CASE', label: '案件警情' },
  { key: 'ADDRESS', label: '地址场所' },
  { key: 'TIME', label: '时间日期' },
  { key: 'OBJECT', label: '物品车辆' },
  { key: 'ORG', label: '机构单位' },
  { key: 'CODE', label: '代码类' }
];

export const DQ_FACETS: FacetOption<DqFacetKey>[] = [
  { key: 'ALL', label: '全部' },
  { key: 'ROLE', label: '人员角色' },
  { key: 'ORG', label: '机构单位' },
  { key: 'PLACE', label: '地址场所' },
  { key: 'TIME', label: '时间状态' },
  { key: 'ACTION', label: '业务行为' },
  { key: 'OBJECT', label: '物品证件' }
];

export interface IndexedDe {
  raw: Api.GovernanceStandard.StdDataElement;
  idStr: string;
  cnLower: string;
  identLower: string;
  internalLower: string;
  pinyinLower: string;
  pinyinInitials: string;
  synonymsLower: string;
  descLower: string;
  metaLower: string;
  facets: Set<DeFacetKey>;
  refCount: number;
}

export interface IndexedDq {
  raw: Api.GovernanceStandard.StdQualifier;
  idStr: string;
  cnLower: string;
  identLower: string;
  internalLower: string;
  pinyinLower: string;
  synonymsLower: string;
  descLower: string;
  categoryLabel: string;
  facet: DqFacetKey;
  refCount: number;
}

export interface IndexedCodeSet {
  raw: Api.GovernanceStandard.StdCodeSet;
  idStr: string;
  nameLower: string;
  codeLower: string;
  descLower: string;
  refCount: number;
}

export interface ColumnSampleStat {
  columnName: string;
  totalRows: number;
  nullCount: number;
  blankCount: number;
  nullRate: number;
  blankRate: number;
  effectiveNullRate: number;
  distinctCount: number;
  maxLen: number;
  sampleValues: string[];
  topValues: Array<{ value: string; count: number; ratio: number }>;
}

export interface EffectiveColumnQuality {
  source: 'PROFILE' | 'SAMPLE' | 'NONE';
  scannedRows: number;
  nullRate: number | null;
  blankRate: number | null;
  effectiveNullRate: number | null;
  distinctCount: number | null;
  maxLen: number | null;
  sampleValues: string[];
  topValues: Array<{ value: string; count: number; ratio: number }>;
  dataDate?: string;
}

function norm(s?: string | null): string {
  return (s || '').trim().toLowerCase();
}

function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

export function classifyDeFacets(de: Api.GovernanceStandard.StdDataElement): Set<DeFacetKey> {
  const facets = new Set<DeFacetKey>(['ALL']);
  const text = `${de.cnName || ''} ${de.objectClass || ''} ${de.classValue || ''} ${de.propertyTerm || ''} ${de.repTerm || ''}`;
  const dt = (de.dataType || '').toUpperCase();

  if (de.codeSetId != null || de.repTerm === '代码' || (de.cnName || '').endsWith('代码')) {
    facets.add('CODE');
  }
  if (
    /(人员|姓名|身份|户籍|民族|性别|婚姻|学历|文化程度|职业|政治面貌|出生|籍贯|公民|指纹|人像|身高|血型|暂住|常住|旅客)/.test(
      text
    )
  ) {
    facets.add('PERSON');
  }
  if (
    /(案件|警情|违法|犯罪|嫌疑|报案|受案|立案|破案|撤案|处罚|执法|审讯|笔录|线索|涉案|办案|案由|接警|处警)/.test(text)
  ) {
    facets.add('CASE');
  }
  if (
    /(地址|住址|区划|省市|街道|门楼|房间|场所|旅馆|地点|位置|经度|纬度|坐标|辖区|派出所|社区|街路巷|详址)/.test(text)
  ) {
    facets.add('ADDRESS');
  }
  if (
    dt === 'D' ||
    dt === 'DT' ||
    dt === 'DATE' ||
    dt === 'DATETIME' ||
    /(时间|日期|年份|月份|期限|周期|时长)/.test(text)
  ) {
    facets.add('TIME');
  }
  if (
    /(车辆|机动车|号牌|船|物品|器械|枪|毒|银行卡|账户|手机|电话|设备|终端|网络|mac|ip|金额|资金|费用|发票|货物|证件)/.test(
      text
    )
  ) {
    facets.add('OBJECT');
  }
  if (/(单位|机构|机关|部门|组织|企业|法人|学校|公司|警种|公安机关)/.test(text)) {
    facets.add('ORG');
  }
  return facets;
}

export function classifyDqFacet(dq: Api.GovernanceStandard.StdQualifier): { facet: DqFacetKey; label: string } {
  const cat = (dq.category || '').trim();
  const text = `${cat} ${dq.cnName || ''} ${dq.description || ''}`;
  if (
    /(角色|人员|主体|当事人|嫌疑|报警|受害|法定代表|联系人|承办|受理|登记人|录入人|审核人|驾驶人|旅客|户主)/.test(text)
  ) {
    return { facet: 'ROLE', label: cat || '人员角色' };
  }
  if (/(机构|单位|机关|部门|组织|企业|管辖|办案|立案|采集|登记单位|移送|所属)/.test(text)) {
    return { facet: 'ORG', label: cat || '机构单位' };
  }
  if (/(地址|地点|场所|住址|户籍|居住|发案|出发|到达|入境|出境|所在|籍贯|暂住|寄递|案发)/.test(text)) {
    return { facet: 'PLACE', label: cat || '地址场所' };
  }
  if (/(时间|日期|开始|结束|最新|最近|首次|拟|实际|预计|有效|历史|当前|原|现)/.test(text)) {
    return { facet: 'TIME', label: cat || '时间状态' };
  }
  if (/(登记|采集|更新|入住|离开|受理|立案|破案|抓获|检查|核查|审批|发布|处罚|罚款|交易|订购|寄递|通行)/.test(text)) {
    return { facet: 'ACTION', label: cat || '业务行为' };
  }
  if (/(证|照|车|船|物|卡|号|机|网|财|款|案|票|单|包)/.test(text)) {
    return { facet: 'OBJECT', label: cat || '物品证件' };
  }
  return { facet: 'OTHER', label: cat || '通用限定' };
}

function extractPinyinInitials(pinyin?: string | null): string {
  const cleaned = norm(pinyin);
  if (!cleaned) return '';
  return cleaned
    .split(/[\s\-_]+/)
    .filter(Boolean)
    .map(part => part[0])
    .join('');
}

const COMMON_SHORTHAND_TO_SYNONYM: Record<string, string[]> = {
  sjhm: ['手机号码', '移动电话'],
  sjh: ['手机号码', '移动电话'],
  sfzh: ['身份证号', '公民身份号码'],
  sfz: ['身份证号', '公民身份号码'],
  dh: ['电话', '联系电话'],
  cph: ['车牌号', '号牌号码']
};

export function buildDeIndex(list: Api.GovernanceStandard.StdDataElement[]): IndexedDe[] {
  return list.map(raw => ({
    raw,
    idStr: String(raw.deId),
    cnLower: norm(raw.cnName),
    identLower: norm(raw.identifier),
    internalLower: norm(raw.internalId),
    pinyinLower: norm(raw.cnPinyin).replace(/[\s-]+/g, ''),
    pinyinInitials: extractPinyinInitials(raw.cnPinyin),
    synonymsLower: norm(raw.synonyms),
    descLower: norm(raw.description),
    metaLower: norm(
      `${raw.objectClass || ''} ${raw.propertyTerm || ''} ${raw.classValue || ''} ${raw.valueDomainDesc || ''} ${raw.dataFormat || ''}`
    ),
    facets: classifyDeFacets(raw),
    refCount: Number(raw.refCount || 0)
  }));
}

export function buildDqIndex(list: Api.GovernanceStandard.StdQualifier[]): IndexedDq[] {
  return list.map(raw => {
    const { facet, label } = classifyDqFacet(raw);
    return {
      raw,
      idStr: String(raw.dqId),
      cnLower: norm(raw.cnName),
      identLower: norm(raw.identifier),
      internalLower: norm(raw.internalId),
      pinyinLower: norm(raw.cnPinyin).replace(/\s+/g, ''),
      synonymsLower: norm(raw.synonyms),
      descLower: norm(`${raw.description || ''} ${raw.disambigNote || ''} ${raw.category || ''}`),
      categoryLabel: label,
      facet,
      refCount: Number(raw.refCount || 0)
    };
  });
}

export function buildCodeSetIndex(list: Api.GovernanceStandard.StdCodeSet[]): IndexedCodeSet[] {
  return list.map(raw => ({
    raw,
    idStr: String(raw.codeSetId),
    nameLower: norm(raw.codeSetName),
    codeLower: norm(raw.codeSetCode),
    descLower: norm(`${raw.description || ''} ${raw.remark || ''}`),
    refCount: Number(raw.refCount || 0)
  }));
}

function scoreSingleTokenDe(item: IndexedDe, token: string): number {
  if (
    item.cnLower === token ||
    item.identLower === token ||
    item.internalLower === token ||
    item.pinyinInitials === token
  ) {
    return 1000;
  }
  if (
    item.cnLower.startsWith(token) ||
    item.identLower.startsWith(token) ||
    item.internalLower.startsWith(token) ||
    (item.pinyinInitials && item.pinyinInitials.startsWith(token))
  ) {
    return 760;
  }
  if (item.pinyinLower && item.pinyinLower.startsWith(token)) return 680;
  if (item.cnLower.includes(token)) return 560;
  if (item.identLower.includes(token) || item.internalLower.includes(token)) return 520;
  if (item.pinyinInitials && item.pinyinInitials.includes(token)) return 490;
  if (item.pinyinLower && item.pinyinLower.includes(token)) return 460;
  if (item.synonymsLower && item.synonymsLower.includes(token)) return 420;
  const aliasTerms = COMMON_SHORTHAND_TO_SYNONYM[token];
  if (aliasTerms?.some(term => item.cnLower.includes(term) || item.synonymsLower.includes(term))) {
    return 440;
  }
  if (item.descLower && item.descLower.includes(token)) return 260;
  if (item.metaLower && item.metaLower.includes(token)) return 180;
  return 0;
}

export function searchDataElements(
  index: IndexedDe[],
  query: string,
  facet: DeFacetKey = 'ALL',
  sortBy: CatalogSortBy = 'FREQ'
): IndexedDe[] {
  const tokens = norm(query)
    .split(/[\s,，/]+/)
    .filter(Boolean);

  if (!tokens.length) {
    const filtered = facet === 'ALL' ? [...index] : index.filter(it => it.facets.has(facet));
    filtered.sort((a, b) => {
      if (sortBy === 'FREQ' && b.refCount !== a.refCount) return b.refCount - a.refCount;
      return a.internalLower.localeCompare(b.internalLower);
    });
    return filtered;
  }

  const scored: Array<{ item: IndexedDe; score: number }> = [];
  for (const item of index) {
    if (facet !== 'ALL' && !item.facets.has(facet)) continue;
    let totalScore = 0;
    let matchedAll = true;
    for (const tk of tokens) {
      const s = scoreSingleTokenDe(item, tk);
      if (s === 0) {
        matchedAll = false;
        break;
      }
      totalScore += s;
    }
    if (matchedAll) {
      // 短名称略微加权，避免长复合名盖过核心基础数据元
      const lenBonus = Math.max(0, 20 - item.cnLower.length);
      scored.push({ item, score: totalScore + lenBonus });
    }
  }

  scored.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    if (sortBy === 'FREQ' && b.item.refCount !== a.item.refCount) return b.item.refCount - a.item.refCount;
    return a.item.internalLower.localeCompare(b.item.internalLower);
  });
  return scored.map(x => x.item);
}

function scoreSingleTokenDq(item: IndexedDq, token: string): number {
  if (item.cnLower === token || item.identLower === token || item.internalLower === token) return 1000;
  if (item.cnLower.startsWith(token) || item.identLower.startsWith(token) || item.internalLower.startsWith(token))
    return 760;
  if (item.pinyinLower && item.pinyinLower.startsWith(token)) return 680;
  if (item.cnLower.includes(token)) return 560;
  if (item.identLower.includes(token) || item.internalLower.includes(token)) return 520;
  if (item.pinyinLower && item.pinyinLower.includes(token)) return 460;
  if (item.synonymsLower && item.synonymsLower.includes(token)) return 420;
  if (item.descLower && item.descLower.includes(token)) return 240;
  return 0;
}

export function searchQualifiers(
  index: IndexedDq[],
  query: string,
  facet: DqFacetKey = 'ALL',
  sortBy: CatalogSortBy = 'FREQ'
): IndexedDq[] {
  const tokens = norm(query)
    .split(/[\s,，/]+/)
    .filter(Boolean);

  if (!tokens.length) {
    const filtered = facet === 'ALL' ? [...index] : index.filter(it => it.facet === facet);
    filtered.sort((a, b) => {
      if (sortBy === 'FREQ' && b.refCount !== a.refCount) return b.refCount - a.refCount;
      return a.internalLower.localeCompare(b.internalLower);
    });
    return filtered;
  }

  const scored: Array<{ item: IndexedDq; score: number }> = [];
  for (const item of index) {
    if (facet !== 'ALL' && item.facet !== facet) continue;
    let totalScore = 0;
    let matchedAll = true;
    for (const tk of tokens) {
      const s = scoreSingleTokenDq(item, tk);
      if (s === 0) {
        matchedAll = false;
        break;
      }
      totalScore += s;
    }
    if (matchedAll) {
      const lenBonus = Math.max(0, 16 - item.cnLower.length);
      scored.push({ item, score: totalScore + lenBonus });
    }
  }

  scored.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    if (sortBy === 'FREQ' && b.item.refCount !== a.item.refCount) return b.item.refCount - a.item.refCount;
    return a.item.internalLower.localeCompare(b.item.internalLower);
  });
  return scored.map(x => x.item);
}

export function searchCodeSets(
  index: IndexedCodeSet[],
  query: string,
  sortBy: CatalogSortBy = 'FREQ'
): IndexedCodeSet[] {
  const tokens = norm(query)
    .split(/[\s,，/]+/)
    .filter(Boolean);

  if (!tokens.length) {
    const copy = [...index];
    copy.sort((a, b) => {
      if (sortBy === 'FREQ' && b.refCount !== a.refCount) return b.refCount - a.refCount;
      return a.codeLower.localeCompare(b.codeLower);
    });
    return copy;
  }

  const scored: Array<{ item: IndexedCodeSet; score: number }> = [];
  for (const item of index) {
    let totalScore = 0;
    let matchedAll = true;
    for (const tk of tokens) {
      let s = 0;
      if (item.nameLower === tk || item.codeLower === tk) s = 1000;
      else if (item.nameLower.startsWith(tk) || item.codeLower.startsWith(tk)) s = 720;
      else if (item.nameLower.includes(tk) || item.codeLower.includes(tk)) s = 520;
      else if (item.descLower.includes(tk)) s = 260;
      if (s === 0) {
        matchedAll = false;
        break;
      }
      totalScore += s;
    }
    if (matchedAll) {
      scored.push({ item, score: totalScore });
    }
  }

  scored.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    if (sortBy === 'FREQ' && b.item.refCount !== a.item.refCount) return b.item.refCount - a.item.refCount;
    return a.item.codeLower.localeCompare(b.item.codeLower);
  });
  return scored.map(x => x.item);
}

/**
 * 从实时动态脱敏抽样结果计算每列抽样空值率（NULL + 纯空串）与 Top 高频脱敏样例值
 */
export function computeSampleColumnStats(
  sample?: Api.Metadata.SamplePreviewResult | null
): Record<string, ColumnSampleStat> {
  const result: Record<string, ColumnSampleStat> = {};
  if (!sample?.rows?.length) return result;

  const rows = sample.rows;
  const totalRows = rows.length;
  // 按小写列名去重，避免数据库方言大小写不一致导致覆盖真实统计
  const canonicalColNames = new Map<string, string>();
  for (const meta of sample.columns || []) {
    if (meta.columnName) {
      canonicalColNames.set(meta.columnName.toLowerCase(), meta.columnName);
    }
  }
  for (const key of Object.keys(rows[0] || {})) {
    const low = key.toLowerCase();
    if (!canonicalColNames.has(low)) {
      canonicalColNames.set(low, key);
    }
  }

  const lowerRows = rows.map(r => {
    const m: Record<string, any> = {};
    for (const [k, v] of Object.entries(r || {})) {
      m[k.toLowerCase()] = v;
    }
    return m;
  });

  for (const [lowKey, colName] of canonicalColNames.entries()) {
    let nullCount = 0;
    let blankCount = 0;
    let maxLen = 0;
    const freqMap = new Map<string, number>();

    for (const row of lowerRows) {
      const val = row[lowKey];
      if (val === null || val === undefined) {
        nullCount++;
        continue;
      }
      const str = typeof val === 'string' ? val : String(val);
      const trimmed = str.trim();
      if (trimmed.length === 0) {
        blankCount++;
        continue;
      }
      if (str.length > maxLen) maxLen = str.length;
      const display = trimmed.length > 28 ? `${trimmed.slice(0, 28)}…` : trimmed;
      freqMap.set(display, (freqMap.get(display) || 0) + 1);
    }

    const sortedTop = Array.from(freqMap.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 8)
      .map(([value, count]) => ({
        value,
        count,
        ratio: round1((count / totalRows) * 100)
      }));

    const nullRate = round1((nullCount / totalRows) * 100);
    const blankRate = round1((blankCount / totalRows) * 100);
    const effectiveNullRate = Math.min(100, round1(((nullCount + blankCount) / totalRows) * 100));

    result[lowKey] = {
      columnName: colName,
      totalRows,
      nullCount,
      blankCount,
      nullRate,
      blankRate,
      effectiveNullRate,
      distinctCount: freqMap.size,
      maxLen,
      sampleValues: sortedTop.slice(0, 3).map(v => v.value),
      topValues: sortedTop
    };
  }

  return result;
}

/**
 * 合并全量探查结果与即时抽样结果（全量探查优先；未探查时自动降级到即时抽样，绝不留空）
 */
export function resolveEffectiveColumnQuality(
  profile: Api.Metadata.ColumnProfile | null | undefined,
  sampleStat: ColumnSampleStat | null | undefined
): EffectiveColumnQuality {
  if (profile?.dataDate) {
    const nullRate = round1(Number(profile.nullRate ?? 0));
    const blankRate = round1(Number(profile.blankRate ?? 0));
    // MetaProfileServiceImpl 已确保 nullCount 与 blankCount 严格互斥
    const effectiveNullRate = Math.min(100, round1(nullRate + blankRate));
    const topValues = (profile.topNValues || [])
      .filter(it => it && it.value !== null && it.value !== undefined && String(it.value).trim() !== '')
      .slice(0, 8)
      .map(it => {
        const raw = String(it.value).trim();
        return {
          value: raw.length > 28 ? `${raw.slice(0, 28)}…` : raw,
          count: Number(it.count || 0),
          ratio: round1(Number(it.ratio || 0))
        };
      });
    return {
      source: 'PROFILE',
      scannedRows: Number(profile.scannedRows || 0),
      nullRate,
      blankRate,
      effectiveNullRate,
      distinctCount: profile.distinctCount ?? null,
      maxLen: profile.maxLen ?? null,
      sampleValues: topValues.slice(0, 3).map(v => v.value),
      topValues,
      dataDate: profile.dataDate
    };
  }

  if (sampleStat && sampleStat.totalRows > 0) {
    return {
      source: 'SAMPLE',
      scannedRows: sampleStat.totalRows,
      nullRate: sampleStat.nullRate,
      blankRate: sampleStat.blankRate,
      effectiveNullRate: sampleStat.effectiveNullRate,
      distinctCount: sampleStat.distinctCount,
      maxLen: sampleStat.maxLen || null,
      sampleValues: sampleStat.sampleValues,
      topValues: sampleStat.topValues
    };
  }

  return {
    source: 'NONE',
    scannedRows: 0,
    nullRate: null,
    blankRate: null,
    effectiveNullRate: null,
    distinctCount: null,
    maxLen: null,
    sampleValues: [],
    topValues: []
  };
}

export function isLikelyKeyColumn(col: Api.Processing.ProcTaskColumn): boolean {
  if (col.isKeyCol === '1' || col.targetNullable === '0') return true;
  const n = (col.sourceColName || '').toLowerCase();
  if (/^(id|.*_id|xxzjbh|zjlid|gmsfhm|sfzh|zjhm|ajbh|jqbh)$/.test(n)) return true;
  const cn = col.deCnName || col.sourceColComment || '';
  return /(主键|公民身份号码|案件编号|警情编号)/.test(cn);
}
