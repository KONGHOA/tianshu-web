export type RoleCategoryKey = 'THREE_ADMIN' | 'APPROVAL' | 'ENGINEERING' | 'EXTERNAL' | 'BUSINESS';
export type ClearanceLevelKey = 'L1' | 'L2' | 'L3' | 'L4' | 'L5';
export type TagTone = 'default' | 'primary' | 'info' | 'success' | 'warning' | 'error';

export const ROLE_CATEGORY_META: Record<RoleCategoryKey, { label: string; tagType: TagTone; desc: string }> = {
  THREE_ADMIN: {
    label: '三员分立',
    tagType: 'error',
    desc: '系统管理、安全保密与安全审计三权分立互斥岗位'
  },
  APPROVAL: {
    label: '治理审批',
    tagType: 'warning',
    desc: '标准评审、终审与目录共享审核裁决岗位'
  },
  ENGINEERING: {
    label: '工程实施',
    tagType: 'primary',
    desc: '数据接入、治理加工、目录编目与服务开发岗位'
  },
  EXTERNAL: {
    label: '外协受限',
    tagType: 'info',
    desc: '驻场外协与第三方受限实施岗位（强制有效期与低敏感上限）'
  },
  BUSINESS: {
    label: '一线业务',
    tagType: 'success',
    desc: '单位数据联络员与一线普通警务使用岗位'
  }
};

export const ROLE_CATEGORY_OPTIONS = (Object.keys(ROLE_CATEGORY_META) as RoleCategoryKey[]).map(key => ({
  label: ROLE_CATEGORY_META[key].label,
  value: key
}));

export const CLEARANCE_LEVEL_META: Record<
  ClearanceLevelKey,
  { label: string; shortLabel: string; rank: number; tagType: TagTone }
> = {
  L1: { label: 'L1 · 公开数据', shortLabel: 'L1 公开', rank: 1, tagType: 'default' },
  L2: { label: 'L2 · 内部一般', shortLabel: 'L2 内部一般', rank: 2, tagType: 'info' },
  L3: { label: 'L3 · 内部敏感', shortLabel: 'L3 内部敏感', rank: 3, tagType: 'primary' },
  L4: { label: 'L4 · 重要数据', shortLabel: 'L4 重要数据', rank: 4, tagType: 'warning' },
  L5: { label: 'L5 · 核心数据', shortLabel: 'L5 核心数据', rank: 5, tagType: 'error' }
};

export const CLEARANCE_LEVEL_OPTIONS = (Object.keys(CLEARANCE_LEVEL_META) as ClearanceLevelKey[]).map(key => ({
  label: CLEARANCE_LEVEL_META[key].label,
  value: key
}));

export const ACQUIRE_MODE_OPTIONS = [
  { label: '公开 (04)', value: '04' },
  { label: '管理 (03)', value: '03' },
  { label: '管控 (02)', value: '02' },
  { label: '侦控 (01)', value: '01' }
] as const;

export const ACQUIRE_MODE_LABELS: Record<string, string> = {
  '01': '侦控',
  '02': '管控',
  '03': '管理',
  '04': '公开'
};

export const THREE_ADMIN_ROLE_KEYS = new Set(['sys_admin', 'sec_admin', 'audit_admin']);

/** 手机号列表默认脱敏（138****5678），兼容已脱敏与短号码 */
export function maskPhoneNumber(raw?: string | null): string {
  const val = (raw ?? '').trim();
  if (!val) return '-';
  if (val.includes('*')) return val;
  if (val.length >= 7) {
    return `${val.slice(0, 3)}****${val.slice(-4)}`;
  }
  if (val.length >= 3) {
    return `${val.slice(0, 1)}***${val.slice(-1)}`;
  }
  return '***';
}

/** 警号列表默认脱敏（前2后2可见，中间星号遮蔽） */
export function maskPoliceNo(raw?: string | null): string {
  const val = (raw ?? '').trim();
  if (!val) return '-';
  if (val.includes('*')) return val;
  if (val.length <= 2) return '*'.repeat(val.length);
  if (val.length <= 4) return `${val.slice(0, 1)}${'*'.repeat(val.length - 2)}${val.slice(-1)}`;
  return `${val.slice(0, 2)}${'*'.repeat(Math.max(2, val.length - 4))}${val.slice(-2)}`;
}

export function parseAcquireModesCsv(raw?: string | null): string[] {
  if (!raw) return ['04'];
  const modes = raw
    .split(/[,，;；\s]+/)
    .map(s => s.trim())
    .filter(s => Boolean(ACQUIRE_MODE_LABELS[s]));
  return modes.length > 0 ? Array.from(new Set(modes)) : ['04'];
}

export function formatAcquireModesCsv(modes?: string[] | null): string {
  if (!modes || modes.length === 0) return '04';
  const valid = Array.from(new Set(modes.map(s => s.trim()).filter(s => Boolean(ACQUIRE_MODE_LABELS[s]))));
  return valid.length > 0 ? valid.join(',') : '04';
}

export interface SodConflictHint {
  ruleCode: string;
  ruleName: string;
  enforceMode: 'HARD_DENY' | 'WARN_AUDIT';
  roleKeyA: string;
  roleKeyB: string;
  message: string;
}

/** 前端即时职责互斥（SoD）预检测：同时覆盖不可旁路三员互斥与后端下发规则 */
export function detectSodConflicts(
  selectedRoles: Array<{ roleKey?: string; roleName?: string }>,
  rules: Array<{
    ruleCode: string;
    ruleName: string;
    roleKeyA: string;
    roleKeyB: string;
    enforceMode: 'HARD_DENY' | 'WARN_AUDIT';
  }> = []
): SodConflictHint[] {
  const keyMap = new Map<string, string>();
  for (const r of selectedRoles) {
    const key = (r.roleKey ?? '').trim().toLowerCase();
    if (key) keyMap.set(key, r.roleName || key);
  }
  const conflicts: SodConflictHint[] = [];
  const seenPairs = new Set<string>();

  const hitThreeAdmins = Array.from(THREE_ADMIN_ROLE_KEYS).filter(k => keyMap.has(k));
  if (hitThreeAdmins.length >= 2) {
    const names = hitThreeAdmins.map(k => keyMap.get(k) || k).join('、');
    conflicts.push({
      ruleCode: 'BUILTIN_THREE_ADMIN_SOD',
      ruleName: '三员分立强互斥',
      enforceMode: 'HARD_DENY',
      roleKeyA: hitThreeAdmins[0],
      roleKeyB: hitThreeAdmins[1],
      message: `同一账号严禁同时持有多个三员角色（${names}）`
    });
    for (let i = 0; i < hitThreeAdmins.length; i++) {
      for (let j = i + 1; j < hitThreeAdmins.length; j++) {
        seenPairs.add([hitThreeAdmins[i], hitThreeAdmins[j]].sort().join('|'));
      }
    }
  }

  for (const rule of rules) {
    const a = (rule.roleKeyA ?? '').trim().toLowerCase();
    const b = (rule.roleKeyB ?? '').trim().toLowerCase();
    if (!a || !b) continue;
    if (keyMap.has(a) && keyMap.has(b)) {
      const pairKey = [a, b].sort().join('|');
      if (seenPairs.has(pairKey)) continue;
      seenPairs.add(pairKey);
      conflicts.push({
        ruleCode: rule.ruleCode,
        ruleName: rule.ruleName,
        enforceMode: rule.enforceMode,
        roleKeyA: a,
        roleKeyB: b,
        message: `触发互斥规则「${rule.ruleName}」：${keyMap.get(a)} 与 ${keyMap.get(b)} 禁止同时授予同一账号`
      });
    }
  }

  return conflicts;
}

/** 密钥/凭据默认列表脱敏（仅保留首尾少量字符，防止截屏或旁窥泄露） */
export function maskSecretValue(secret?: string | null): string {
  const raw = (secret ?? '').trim();
  if (!raw) return '-';
  if (raw.length <= 6) return '****';
  if (raw.length <= 10) return `${raw.slice(0, 2)}****${raw.slice(-2)}`;
  return `${raw.slice(0, 4)}****${raw.slice(-4)}`;
}

/** 校验驻场外协角色硬性安全边界 */
export function checkVendorConstraintViolations(
  selectedRoles: Array<{ roleKey?: string; roleCategory?: string }>,
  clearanceLevel?: string | null,
  acquireModes?: string[] | null,
  validUntil?: string | number | null
): string[] {
  const isVendor = selectedRoles.some(
    r =>
      (r.roleKey ?? '').trim().toLowerCase() === 'vendor_engineer' ||
      (r.roleCategory ?? '').trim().toUpperCase() === 'EXTERNAL'
  );
  if (!isVendor) return [];

  const issues: string[] = [];
  if (!validUntil) {
    issues.push('驻场外协账号必须设置明确的账号有效期截止时间');
  }
  const lv = ((clearanceLevel ?? 'L1').trim().toUpperCase() as ClearanceLevelKey) || 'L1';
  const rank = CLEARANCE_LEVEL_META[lv]?.rank ?? 1;
  if (rank > 2) {
    issues.push('驻场外协账号的数据安全许可级别不得超过 L2（内部一般）');
  }
  const modes = acquireModes && acquireModes.length > 0 ? acquireModes : ['04'];
  if (modes.some(m => m !== '04')) {
    issues.push('驻场外协账号仅允许访问公开获取方式（04）的数据资产');
  }
  return issues;
}

/** 账号有效期倒计时徽章 */
export function resolveValidUntilMeta(
  validUntil?: string | null,
  nowMs: number = Date.now()
): { label: string; tagType: TagTone; expired: boolean; expiringSoon: boolean } {
  if (!validUntil) {
    return { label: '长期有效', tagType: 'default', expired: false, expiringSoon: false };
  }
  const targetMs = Date.parse(validUntil.replace(' ', 'T'));
  if (Number.isNaN(targetMs)) {
    return { label: validUntil, tagType: 'default', expired: false, expiringSoon: false };
  }
  const diffMs = targetMs - nowMs;
  if (diffMs <= 0) {
    return { label: '已过期', tagType: 'error', expired: true, expiringSoon: false };
  }
  const days = Math.ceil(diffMs / 86_400_000);
  if (days <= 7) {
    return { label: `剩 ${days} 天`, tagType: 'warning', expired: false, expiringSoon: true };
  }
  if (days <= 30) {
    return { label: `剩 ${days} 天`, tagType: 'info', expired: false, expiringSoon: false };
  }
  return { label: validUntil.slice(0, 10), tagType: 'success', expired: false, expiringSoon: false };
}

/** 计算业务域当前 4 档快捷状态 */
export function inferMatrixDomainTier(
  checkedSet: Set<string>,
  viewIds: Array<string | number>,
  operateIds: Array<string | number>,
  manageIds: Array<string | number>
): 'NONE' | 'VIEW' | 'OPERATE' | 'MANAGE' | 'CUSTOM' {
  const norm = (arr: Array<string | number>) => new Set(arr.map(String));
  const mSet = norm(manageIds);
  if (mSet.size === 0) return 'NONE';
  const hit = new Set<string>();
  for (const id of mSet) {
    if (checkedSet.has(id)) hit.add(id);
  }
  if (hit.size === 0) return 'NONE';
  const same = (a: Set<string>, b: Set<string>) => a.size === b.size && Array.from(a).every(x => b.has(x));
  if (same(hit, mSet)) return 'MANAGE';
  const oSet = norm(operateIds);
  if (oSet.size > 0 && same(hit, oSet)) return 'OPERATE';
  const vSet = norm(viewIds);
  if (vSet.size > 0 && same(hit, vSet)) return 'VIEW';
  return 'CUSTOM';
}
