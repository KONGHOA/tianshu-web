import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import vm from 'node:vm';
import ts from 'typescript';
import { compileTemplate, parse as parseVueSfc } from '@vue/compiler-sfc';

const rootDir = process.cwd();

function transpileAndRun(source, extraGlobals = {}) {
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022
    }
  });
  const moduleObj = { exports: {} };
  const context = vm.createContext({
    exports: moduleObj.exports,
    module: moduleObj,
    ...extraGlobals
  });
  vm.runInContext(outputText, context);
  return moduleObj.exports;
}

// ---------- 1. 统一任务运维中心：多用户视角防越权 + 跨域写权限隔离 + 纯格式化函数 ----------
{
  const opsPath = path.join(rootDir, 'src/views/ops/composables/use-ops-view-scope.ts');
  const opsSource = fs.readFileSync(opsPath, 'utf8').replace(/^import .*$/gm, '');

  const storageMap = new Map();
  let mockAuthStore = { userInfo: { user: { userId: '42' }, roles: ['operator'] } };
  let mockPerms = new Set();

  const ref = initial => ({ value: initial });
  const computed = getter => ({
    get value() {
      return getter();
    }
  });

  const ops = transpileAndRun(opsSource, {
    ref,
    computed,
    useAuthStore: () => mockAuthStore,
    useAuth: () => ({ hasAuth: code => mockPerms.has(code) }),
    window: {
      localStorage: {
        getItem: k => (storageMap.has(k) ? storageMap.get(k) : null),
        setItem: (k, v) => storageMap.set(k, String(v))
      }
    }
  });

  // 1a. 普通用户默认 MINE，最大仅 DEPT，不允许看到 ALL
  const normalScope = ops.useOpsViewScope();
  assert.equal(normalScope.viewScope.value, 'MINE');
  assert.equal(normalScope.maxAllowedScope.value, 'DEPT');
  assert.deepEqual(
    Array.from(normalScope.scopeOptions.value, o => o.value),
    ['MINE', 'DEPT']
  );

  // 1b. 若本地缓存残留 ALL，后端下发 maxAllowedScope=MINE + effectiveScope=MINE 必须强制收口防越权
  storageMap.set('tianshu_ops_view_scope_v1_42', 'ALL');
  const clampedScope = ops.useOpsViewScope();
  assert.equal(clampedScope.viewScope.value, 'ALL');
  clampedScope.syncScopeFromServer({ maxAllowedScope: 'MINE', effectiveScope: 'MINE' });
  assert.equal(clampedScope.maxAllowedScope.value, 'MINE');
  assert.equal(clampedScope.viewScope.value, 'MINE');
  assert.deepEqual(
    Array.from(clampedScope.scopeOptions.value, o => o.value),
    ['MINE']
  );

  // 1c. 超级管理员（userId=1）默认 ALL 且可见全部 3 档视角
  storageMap.clear();
  mockAuthStore = { userInfo: { user: { userId: '1' }, roles: ['superadmin'] } };
  const adminScope = ops.useOpsViewScope();
  assert.equal(adminScope.viewScope.value, 'ALL');
  assert.deepEqual(
    Array.from(adminScope.scopeOptions.value, o => o.value),
    ['MINE', 'DEPT', 'ALL']
  );

  // 1d. 严格分域写权限守卫：零横向越权
  mockPerms = new Set(['integration:ops:control', 'integration:ops:alert']);
  const intOnlyPerms = ops.useOpsPermissions();
  assert.equal(intOnlyPerms.canControlDomain('INTEGRATION'), true);
  assert.equal(intOnlyPerms.canControlDomain('PROCESSING'), false);
  assert.equal(intOnlyPerms.canToggleDomain('PROCESSING'), false);
  assert.equal(intOnlyPerms.canResetWatermarkDomain('INTEGRATION'), false);
  assert.equal(intOnlyPerms.canHandleAlertDomain('INTEGRATION'), true);
  assert.equal(intOnlyPerms.canHandleAlertDomain('PROCESSING'), false);
  assert.equal(intOnlyPerms.canHandleAlertDomain('ALL'), false);

  mockPerms = new Set(['processing:task:publish']);
  const procPublishOnly = ops.useOpsPermissions();
  assert.equal(procPublishOnly.canToggleDomain('PROCESSING'), true);
  assert.equal(procPublishOnly.canControlDomain('PROCESSING'), false);
  assert.equal(procPublishOnly.canResetWatermarkDomain('PROCESSING'), false);

  mockPerms = new Set(['integration:ops:alert', 'processing:ops:control']);
  const dualAlertPerms = ops.useOpsPermissions();
  assert.equal(dualAlertPerms.canHandleAlertDomain('ALL'), true);

  // 1e. 纯格式化与状态元信息边界
  assert.equal(ops.formatOpsDuration(null), '-');
  assert.equal(ops.formatOpsDuration(-5), '-');
  assert.equal(ops.formatOpsDuration(450), '450 ms');
  assert.equal(ops.formatOpsDuration(2500), '2.5 s');
  assert.equal(ops.formatOpsDuration(125000), '2m 5s');
  assert.equal(ops.formatOpsDuration(3660000), '1h 1m');
  assert.equal(ops.formatOpsCount(null), '0');
  assert.equal(ops.getInstanceStatusMeta('running').pulse, true);
  assert.equal(ops.getInstanceStatusMeta('FAILED').type, 'error');
  assert.equal(ops.getInstanceStatusMeta('UNKNOWN_X').label, 'UNKNOWN_X');
  assert.equal(ops.getTriggerLabel('CRON'), '定时调度');
  assert.equal(ops.getTriggerLabel('BACKFILL'), '历史补数');
  assert.equal(ops.getTriggerLabel(undefined), '手动触发');
}

// ---------- 2. 数据接入中心常量与算子库不变量 ----------
{
  const constPath = path.join(rootDir, 'src/views/integration/components/int-constants.ts');
  const constSource = fs.readFileSync(constPath, 'utf8');
  const constants = transpileAndRun(constSource);

  assert.equal(constants.SEATUNNEL_OPERATOR_GROUPS.length, 7, '算子库应固定维持 7 大分组');
  const seenTypes = new Set();
  for (const group of constants.SEATUNNEL_OPERATOR_GROUPS) {
    assert.ok(group.items.length > 0, `算子分组 ${group.key} 不能为空`);
    for (const item of group.items) {
      assert.equal(seenTypes.has(item.type), false, `算子类型重复: ${item.type}`);
      seenTypes.add(item.type);
      assert.equal(constants.getOperatorLabel(item.type), item.label);
    }
  }
  assert.equal(constants.getOperatorLabel(undefined), '算子');
  assert.equal(constants.getOperatorLabel('CustomUnknownOp'), 'CustomUnknownOp');

  assert.equal(constants.formatOrgLayerLabel(' source '), '来源业务库');
  assert.equal(constants.formatOrgLayerLabel(undefined), '资源库');
  assert.equal(constants.formatOrgLayerLabel('CUSTOM_LAYER'), 'CUSTOM_LAYER');

  for (const [key, entry] of Object.entries(constants.INT_TERM_GLOSSARY)) {
    assert.equal(
      /\bGA\/DSJ\s*\d+|\bGADSJ\s*\d+/i.test(`${entry.title} ${entry.desc}`),
      false,
      `术语 ${key} 禁止泄漏标准编号`
    );
  }
}

// ---------- 3. 同步任务 PUBLISHED 白名单运行守卫回归（列表 / 抽屉 / 画布三入口） ----------
{
  const jobsSrc = fs.readFileSync(path.join(rootDir, 'src/views/integration/jobs/index.vue'), 'utf8');
  const canvasSrc = fs.readFileSync(path.join(rootDir, 'src/views/integration/canvas/index.vue'), 'utf8');

  const fnMatch = jobsSrc.match(/function getRunDisabledReason[\s\S]*?\n\}/);
  assert.ok(fnMatch, 'jobs/index.vue 必须保留 getRunDisabledReason 函数');
  const { getRunDisabledReason } = transpileAndRun(`export ${fnMatch[0]}`);

  assert.equal(getRunDisabledReason('PUBLISHED'), undefined);
  assert.match(getRunDisabledReason('OFFLINE') || '', /已下线/);
  assert.match(getRunDisabledReason('DRAFT') || '', /草稿/);
  assert.match(getRunDisabledReason(null) || '', /草稿/);
  assert.match(getRunDisabledReason(undefined) || '', /草稿/);

  const canvasFnMatch = canvasSrc.match(/function getCanvasRunDisabledReason[\s\S]*?\n\}/);
  assert.ok(canvasFnMatch, 'canvas/index.vue 必须保留 getCanvasRunDisabledReason 函数');
  for (const [status, expectedPattern] of [
    ['PUBLISHED', null],
    ['OFFLINE', /已下线/],
    ['DRAFT', /草稿/],
    ['', /草稿/]
  ]) {
    const { getCanvasRunDisabledReason } = transpileAndRun(`export ${canvasFnMatch[0]}`, {
      form: { publishStatus: status }
    });
    const reason = getCanvasRunDisabledReason();
    if (expectedPattern === null) {
      assert.equal(reason, undefined);
    } else {
      assert.match(reason || '', expectedPattern);
    }
  }

  assert.ok(
    jobsSrc.includes("row.publishStatus !== 'PUBLISHED'"),
    'jobs/index.vue 行级运行按钮必须按 PUBLISHED 白名单控制禁用'
  );
  assert.ok(
    canvasSrc.includes('v-if="form.publishStatus === \'PUBLISHED\'"') &&
      canvasSrc.includes(':title="getCanvasRunDisabledReason()"'),
    'canvas/index.vue 顶栏运行按钮必须按 PUBLISHED 白名单控制启禁用并展示原因'
  );
  assert.ok(
    canvasSrc.includes('const blockedReason = getCanvasRunDisabledReason()'),
    'canvas/index.vue handleRunNow 必须保留前置状态拦截守卫'
  );
}

// ---------- 4. 数据服务中心面向用户文案禁露裸标准条款号（Shift Left 回归） ----------
{
  const serviceDir = path.join(rootDir, 'src/views/service');
  const walkVue = dir => {
    const out = [];
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) out.push(...walkVue(full));
      else if (entry.name.endsWith('.vue')) out.push(full);
    }
    return out;
  };
  const leaked = [];
  for (const file of walkVue(serviceDir)) {
    const lines = fs.readFileSync(file, 'utf8').split(/\r?\n/);
    lines.forEach((line, idx) => {
      const trimmed = line.trim();
      if (trimmed.startsWith('//') || trimmed.startsWith('*') || trimmed.startsWith('<!--')) return;
      if (/(?:231|251(?:\.\d)?)\s*[\u4e00-\u9fa5]|[\u4e00-\u9fa5]\s*(?:231|251(?:\.\d)?)/.test(line)) {
        leaked.push(`${path.relative(rootDir, file)}:${idx + 1} ${trimmed}`);
      }
    });
  }
  assert.deepEqual(leaked, [], `数据服务中心 UI 文案禁止暴露裸标准条款号:\n${leaked.join('\n')}`);
}

// ---------- 5. 深色模式默认品牌主色 WCAG AA 对比度回归（防深蓝字配深底） ----------
{
  const themeSharedSrc = fs.readFileSync(path.join(rootDir, 'src/store/modules/theme/shared.ts'), 'utf8');
  const themeStoreSrc = fs.readFileSync(path.join(rootDir, 'src/store/modules/theme/index.ts'), 'utf8');
  const fnMatch = themeSharedSrc.match(
    /const DARK_READABLE_PRIMARY[\s\S]*?export function resolveDarkThemeColors[\s\S]*?\n\}/
  );
  assert.ok(fnMatch, 'theme/shared.ts 必须导出 resolveDarkThemeColors');
  const { resolveDarkThemeColors } = transpileAndRun(fnMatch[0]);

  const darkColors = resolveDarkThemeColors({
    primary: '#0E42D2',
    info: '#0E42D2',
    success: '#009A29',
    warning: '#D25F00',
    error: '#CB2634'
  });
  const relLum = hex => {
    const [r, g, b] = [1, 3, 5]
      .map(i => Number.parseInt(hex.slice(i, i + 2), 16) / 255)
      .map(c => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const contrast = (a, b) => {
    const l1 = relLum(a);
    const l2 = relLum(b);
    return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
  };
  assert.ok(
    contrast(darkColors.primary, '#1C1C1C') >= 4.5,
    `深色主色 ${darkColors.primary} 在 #1C1C1C 上对比度必须达到 WCAG AA (>=4.5)`
  );
  assert.ok(
    contrast(darkColors.info, '#1C1C1C') >= 4.5,
    `深色信息色 ${darkColors.info} 在 #1C1C1C 上对比度必须达到 WCAG AA (>=4.5)`
  );
  assert.equal(
    resolveDarkThemeColors({
      primary: '#123456',
      info: '#123456',
      success: '#009A29',
      warning: '#D25F00',
      error: '#CB2634'
    }).primary,
    '#123456',
    '用户自定义主题色不应被强行改写'
  );
  assert.ok(
    themeStoreSrc.includes(
      'getNaiveTheme(themeColors.value, settings.value, naiveThemeOverrides.value, darkMode.value)'
    ),
    'theme/index.ts 必须向 getNaiveTheme 透传 darkMode.value'
  );
  const globalTabSrc = fs.readFileSync(path.join(rootDir, 'src/layouts/modules/global-tab/index.vue'), 'utf8');
  assert.ok(
    globalTabSrc.includes(':active-color="themeStore.effectivePrimaryColor"'),
    'global-tab/index.vue 必须使用 themeStore.effectivePrimaryColor 以保障深色激活标签对比度'
  );
}

// ---------- 6. 角色/用户权限政法安全不变量：脱敏展示、SoD 冲突、外协硬限与禁露框架注解文案 ----------
{
  const rbacPath = path.join(rootDir, 'src/views/system/shared/rbac-helpers.ts');
  const rbacSource = fs.readFileSync(rbacPath, 'utf8');
  const rbac = transpileAndRun(rbacSource);

  // 6a. 手机号与警号列表默认脱敏
  assert.equal(rbac.maskPhoneNumber('13812345678'), '138****5678');
  assert.equal(rbac.maskPhoneNumber('138****5678'), '138****5678');
  assert.equal(rbac.maskPhoneNumber(''), '-');
  assert.equal(rbac.maskPoliceNo('430188'), '43**88');
  assert.equal(rbac.maskPoliceNo('TS998203'), 'TS****03');
  assert.equal(rbac.maskPoliceNo(null), '-');

  // 6b. 三员互斥与动态 SoD 规则预检测
  const threeAdminConflict = rbac.detectSodConflicts(
    [
      { roleKey: 'sys_admin', roleName: '系统管理员' },
      { roleKey: 'sec_admin', roleName: '安全保密员' }
    ],
    []
  );
  assert.equal(threeAdminConflict.length, 1);
  assert.equal(threeAdminConflict[0].enforceMode, 'HARD_DENY');

  const catalogConflict = rbac.detectSodConflicts(
    [
      { roleKey: 'catalog_admin', roleName: '数据目录管理员' },
      { roleKey: 'catalog_approver', roleName: '目录与共享审批员' }
    ],
    [
      {
        ruleCode: 'SOD_CATALOG_ADMIN_APPROVE',
        ruleName: '目录治理互斥',
        roleKeyA: 'catalog_admin',
        roleKeyB: 'catalog_approver',
        enforceMode: 'HARD_DENY'
      }
    ]
  );
  assert.equal(catalogConflict.length, 1);

  // 6c. 驻场外协硬限校验（必填有效期、许可 <= L2、获取方式仅 04）
  const vendorRole = [{ roleKey: 'vendor_engineer', roleCategory: 'EXTERNAL' }];
  assert.equal(rbac.checkVendorConstraintViolations(vendorRole, 'L3', ['01', '04'], null).length, 3);
  assert.equal(rbac.checkVendorConstraintViolations(vendorRole, 'L2', ['04'], '2027-01-01 00:00:00').length, 0);

  // 6d. 账号有效期倒计时徽章
  const nowMs = Date.parse('2026-12-24T12:00:00Z');
  assert.equal(rbac.resolveValidUntilMeta(null, nowMs).label, '长期有效');
  assert.equal(rbac.resolveValidUntilMeta('2026-12-20 00:00:00', nowMs).expired, true);
  assert.equal(rbac.resolveValidUntilMeta('2026-12-28 00:00:00', nowMs).expiringSoon, true);

  // 6e. 11 域 4 档矩阵状态推断
  assert.equal(
    rbac.inferMatrixDomainTier(new Set(['1', '2']), ['1', '2'], ['1', '2', '3'], ['1', '2', '3', '4']),
    'VIEW'
  );
  assert.equal(
    rbac.inferMatrixDomainTier(new Set(['1', '2', '3']), ['1', '2'], ['1', '2', '3'], ['1', '2', '3', '4']),
    'OPERATE'
  );
  assert.equal(
    rbac.inferMatrixDomainTier(new Set(['1', '2', '3', '4']), ['1', '2'], ['1', '2', '3'], ['1', '2', '3', '4']),
    'MANAGE'
  );
  assert.equal(
    rbac.inferMatrixDomainTier(new Set(['1', '4']), ['1', '2'], ['1', '2', '3'], ['1', '2', '3', '4']),
    'CUSTOM'
  );

  // 6f. 源码红线守卫：角色/用户页严禁暴露 @SaCheckRole 裸框架注解，用户列表必须走脱敏渲染
  const walkSystemVue = dir => {
    const out = [];
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) out.push(...walkSystemVue(full));
      else if (entry.name.endsWith('.vue')) out.push(full);
    }
    return out;
  };
  for (const dir of ['src/views/system/role', 'src/views/system/user']) {
    for (const file of walkSystemVue(path.join(rootDir, dir))) {
      const src = fs.readFileSync(file, 'utf8');
      assert.equal(
        /@SaCheck(?:Role|Permission)\b/.test(src),
        false,
        `${path.relative(rootDir, file)} 禁止向用户界面暴露框架注解文案 @SaCheckRole / @SaCheckPermission`
      );
      assert.equal(
        /background(?:-color)?\s*:\s*var\(--n-color\b/.test(src),
        false,
        `${path.relative(rootDir, file)} 禁止使用 var(--n-color) 作为卡片背景（Naive UI NSpin 会覆写 --n-color 为主蓝色）`
      );
      assert.equal(
        /\bopacity-(?:45|50)\b/.test(src),
        false,
        `${path.relative(rootDir, file)} 禁止使用 opacity-45/opacity-50 造成 WCAG AA 对比度不足`
      );
      assert.equal(
        /<NDropdown\b[^>]*>\s*<ButtonIcon\b/.test(src),
        false,
        `${path.relative(rootDir, file)} 禁止 NDropdown 直接包裹 ButtonIcon（ButtonIcon 根为 NTooltip 碎片会导致下拉菜单定位偏移至 (0,0)，须包裹真实 DOM 节点）`
      );
    }
  }
  const userIndexSrc = fs.readFileSync(path.join(rootDir, 'src/views/system/user/index.vue'), 'utf8');
  const roleIndexSrc = fs.readFileSync(path.join(rootDir, 'src/views/system/role/index.vue'), 'utf8');
  const roleAuthDrawerSrc = fs.readFileSync(
    path.join(rootDir, 'src/views/system/role/modules/role-auth-user-drawer.vue'),
    'utf8'
  );
  assert.ok(userIndexSrc.includes('maskPhoneNumber(row.phonenumber)'), '用户列表必须默认脱敏展示手机号');
  assert.ok(userIndexSrc.includes('maskPoliceNo(row.policeNo)'), '用户列表必须默认脱敏展示警号');
  assert.ok(roleAuthDrawerSrc.includes('maskPhoneNumber(row.phonenumber)'), '角色分配用户抽屉必须脱敏展示手机号');
  assert.equal(
    userIndexSrc.includes('TableRowCheckAlert') || roleIndexSrc.includes('TableRowCheckAlert'),
    false,
    '用户/角色主页面必须使用按需批量条，禁止常驻空选 TableRowCheckAlert 占位'
  );
  assert.ok(
    userIndexSrc.includes('carbon:overflow-menu-horizontal'),
    '用户列表更多操作必须使用统一离线 Carbon 图标 carbon:overflow-menu-horizontal'
  );
  assert.ok(
    userIndexSrc.includes('placement="bottom-end"') && userIndexSrc.includes('#ff7b72'),
    '用户列表更多操作菜单必须使用 bottom-end 锚点对齐并在深色模式采用高对比破坏性红 #ff7b72'
  );
  const offlinePluginSrc = fs.readFileSync(path.join(rootDir, 'build/plugins/iconify-offline.ts'), 'utf8');
  assert.ok(
    offlinePluginSrc.includes('resolved.startsWith(srcRoot)') &&
      offlinePluginSrc.includes('server.config.logger.warn('),
    'iconify-offline.ts 必须监听 src 源码变更自动重载离线图标包，并在热重载回调中捕获瞬态文件异常避免切分支打崩 Vite'
  );

  // 6g. Wave 1 系统核心页（部门/菜单/岗位/字典）Shift Left 守卫
  for (const rel of [
    'src/views/system/dept/index.vue',
    'src/views/system/menu/index.vue',
    'src/views/system/post/index.vue',
    'src/views/system/dict/index.vue'
  ]) {
    const src = fs.readFileSync(path.join(rootDir, rel), 'utf8');
    assert.equal(src.includes('TableRowCheckAlert'), false, `${rel} 禁止回归常驻空选 TableRowCheckAlert`);
    assert.equal(/<NDivider\s+vertical\b/.test(src), false, `${rel} 禁止在行内操作列回归竖线 NDivider`);
    assert.equal(
      /\bicon="ic-round-/.test(src),
      false,
      `${rel} 禁止使用连字符错误图标名 ic-round-*（须使用离线 Carbon 图标避免破碎爱心）`
    );
    assert.equal(/<NDropdown\b[^>]*>\s*<ButtonIcon\b/.test(src), false, `${rel} 禁止 NDropdown 直接包裹 ButtonIcon`);
  }
  const dictIndexSrc = fs.readFileSync(path.join(rootDir, 'src/views/system/dict/index.vue'), 'utf8');
  assert.equal(
    dictIndexSrc.includes("hasAuth('system:user:"),
    false,
    'dict/index.vue 必须校验 system:dict:* 权限码，严禁错写为 system:user:*'
  );
  const menuIndexSrc = fs.readFileSync(path.join(rootDir, 'src/views/system/menu/index.vue'), 'utf8');
  assert.ok(
    menuIndexSrc.includes("hasAuth('system:menu:remove')") &&
      !menuIndexSrc.includes('codex:hidden') &&
      menuIndexSrc.includes('hasOfflineIcon('),
    'menu/index.vue 级联删除必须校验 system:menu:remove、禁用失效图标 codex:hidden 且对历史菜单图标做 hasOfflineIcon 兜底回退'
  );

  // 6h. Wave 2 监控审计页（操作日志/登录日志/在线用户）Shift Left 守卫
  for (const rel of [
    'src/views/monitor/operlog/index.vue',
    'src/views/monitor/logininfor/index.vue',
    'src/views/monitor/online/index.vue'
  ]) {
    const src = fs.readFileSync(path.join(rootDir, rel), 'utf8');
    assert.equal(src.includes('TableRowCheckAlert'), false, `${rel} 禁止回归常驻 TableRowCheckAlert`);
    assert.equal(/<NDivider\s+vertical\b/.test(src), false, `${rel} 禁止回归行内竖线 NDivider`);
    assert.equal(/\bicon="ic-round-/.test(src), false, `${rel} 禁止使用连字符错误图标名 ic-round-*`);
    assert.equal(/<NDropdown\b[^>]*>\s*<ButtonIcon\b/.test(src), false, `${rel} 禁止 NDropdown 直接包裹 ButtonIcon`);
  }
  const onlineIndexSrc = fs.readFileSync(path.join(rootDir, 'src/views/monitor/online/index.vue'), 'utf8');
  assert.ok(
    onlineIndexSrc.includes('carbon:logout'),
    'online/index.vue 强制下线按钮必须使用语义准确的 carbon:logout 图标'
  );

  // 6i. Wave 3 系统配置/存储/客户端/租户全量 Shift Left 守卫 + 密钥脱敏单测
  assert.equal(rbac.maskSecretValue('e5cd7e4891bf95d1'), 'e5cd****95d1');
  assert.equal(rbac.maskSecretValue('abc123'), '****');
  assert.equal(rbac.maskSecretValue(''), '-');

  for (const rel of [
    'src/views/system/config/index.vue',
    'src/views/system/notice/index.vue',
    'src/views/system/oss/index.vue',
    'src/views/system/oss-config/index.vue',
    'src/views/system/client/index.vue',
    'src/views/system/tenant/index.vue',
    'src/views/system/tenant-package/index.vue'
  ]) {
    const src = fs.readFileSync(path.join(rootDir, rel), 'utf8');
    assert.equal(src.includes('TableRowCheckAlert'), false, `${rel} 禁止回归常驻 TableRowCheckAlert`);
    assert.equal(/<NDivider\s+vertical\b/.test(src), false, `${rel} 禁止回归行内竖线 NDivider`);
    assert.equal(/\bicon="ic-round-/.test(src), false, `${rel} 禁止使用连字符错误图标名 ic-round-*`);
    assert.equal(/<NDropdown\b[^>]*>\s*<ButtonIcon\b/.test(src), false, `${rel} 禁止 NDropdown 直接包裹 ButtonIcon`);
  }
  const clientIndexSrc = fs.readFileSync(path.join(rootDir, 'src/views/system/client/index.vue'), 'utf8');
  assert.ok(
    clientIndexSrc.includes('maskSecretValue(row.clientSecret)'),
    'client/index.vue 必须默认脱敏展示客户端密钥'
  );
  const tenantIndexSrc = fs.readFileSync(path.join(rootDir, 'src/views/system/tenant/index.vue'), 'utf8');
  assert.ok(
    tenantIndexSrc.includes('maskPhoneNumber(row.contactPhone)'),
    'tenant/index.vue 必须默认脱敏展示租户联系电话'
  );
  const dictTagSrc = fs.readFileSync(path.join(rootDir, 'src/components/custom/dict-tag.vue'), 'utf8');
  assert.ok(
    dictTagSrc.includes("normalized === 'danger'") && dictTagSrc.includes("return 'error'"),
    'dict-tag.vue 必须将后端字典常见的 list_class=danger 归一化为 Naive UI 的 error，防止标签退化为深底遮字'
  );
  const cacheIndexSrc = fs.readFileSync(path.join(rootDir, 'src/views/monitor/cache/index.vue'), 'utf8');
  assert.ok(
    cacheIndexSrc.includes('WorkspaceShell') && !cacheIndexSrc.includes('rgba(255, 255, 255, 0.9)'),
    'monitor/cache/index.vue 必须接入 WorkspaceShell 并适配深浅色动态图表令牌'
  );
}

// ---------- 7. 数据资源目录 ABAC 许可展示、卡片权限提示与 PREVIEW 渠道中文映射 ----------
{
  const marketSrc = fs.readFileSync(path.join(rootDir, 'src/views/catalog/marketplace/index.vue'), 'utf8');
  const govSrc = fs.readFileSync(path.join(rootDir, 'src/views/catalog/governance/index.vue'), 'utf8');
  const monSrc = fs.readFileSync(path.join(rootDir, 'src/views/catalog/monitor/index.vue'), 'utf8');
  assert.ok(
    marketSrc.includes('subjectProfile') &&
      marketSrc.includes('formatSubjectProfileLabel') &&
      marketSrc.includes('accessHintMeta') &&
      marketSrc.includes("if (ch === 'PREVIEW') return '在线受控预览'"),
    'catalog/marketplace/index.vue 必须展示主体安全许可胶囊、卡片权限提示并完整映射 PREVIEW 通道'
  );
  assert.ok(
    govSrc.includes("value: 'PREVIEW'") && govSrc.includes("if (ch === 'PREVIEW') return '在线受控预览'"),
    'catalog/governance/index.vue 共享申请筛选与标签必须完整映射 PREVIEW 通道'
  );
  assert.ok(
    monSrc.includes("if (ch === 'PREVIEW') return '在线预览'"),
    'catalog/monitor/index.vue 待审队列必须完整映射 PREVIEW 通道'
  );
}

// ---------- 8. 数据服务中心 ABAC 试跑边界展示与零 :global(.dark) 守卫 ----------
{
  const studioSrc = fs.readFileSync(path.join(rootDir, 'src/views/service/studio/index.vue'), 'utf8');
  const exchangeSrc = fs.readFileSync(path.join(rootDir, 'src/views/service/exchange/index.vue'), 'utf8');
  const monitorSrc = fs.readFileSync(path.join(rootDir, 'src/views/service/monitor/index.vue'), 'utf8');
  assert.ok(
    studioSrc.includes('fetchGetServiceSubjectProfile') &&
      studioSrc.includes('formatSubjectGuardText') &&
      studioSrc.includes('tryRunSensitivityOptions'),
    'service/studio/index.vue 必须拉取并展示主体 ABAC 试跑上限胶囊并禁用越级敏感度选项'
  );
  assert.equal(
    exchangeSrc.includes(':global(.dark)') || monitorSrc.includes(':global(.dark)'),
    false,
    'service/exchange 与 service/monitor 已彻底清零 :global(.dark)，禁止回归'
  );
  const resetCssSrc = fs.readFileSync(path.join(rootDir, 'src/styles/css/reset.css'), 'utf8');
  assert.ok(
    resetCssSrc.includes(":where(button, [type='button'], [type='reset'], [type='submit'])") &&
      resetCssSrc.includes('background-color: transparent;'),
    'reset.css 必须保留零权重 :where(button, ...) 透明背景重置，防止深色模式原生按钮渗出灰底且不覆盖 Naive UI .n-button'
  );
  assert.ok(
    studioSrc.includes('min-h-full') && studioSrc.includes('lg:h-full'),
    'service/studio/index.vue 外层必须使用 min-h-full lg:h-full，防止窄视口单列堆叠时左右面板纵向重叠'
  );
}

// ---------- 9. 数据质量中心 ABAC 样本安全边界、批量派生与禁露裸标准表号/拼音缩写守卫 ----------
{
  const qualityIndexSrc = fs.readFileSync(path.join(rootDir, 'src/views/governance/quality/index.vue'), 'utf8');
  const qualityOverviewSrc = fs.readFileSync(
    path.join(rootDir, 'src/views/governance/quality/modules/quality-overview-tab.vue'),
    'utf8'
  );
  const qualityApiSrc = fs.readFileSync(path.join(rootDir, 'src/service/api/governance/quality.ts'), 'utf8');

  assert.ok(
    qualityIndexSrc.includes('fetchGetDqcSubjectProfile') && qualityIndexSrc.includes('subjectProfile'),
    'governance/quality/index.vue 必须拉取并展示主体异常样本查阅 ABAC 安全上限胶囊'
  );
  assert.ok(
    qualityApiSrc.includes('fetchGetDqcSubjectProfile') && qualityApiSrc.includes('fetchBatchCommitDeriveDqcRules'),
    'service/api/governance/quality.ts 必须导出主体样本安全上限与目录级批量派生接口'
  );
  assert.equal(
    /表(?:[2-9]|10)\s*[\u4e00-\u9fa5]|SJZYBSF|JCSJTS|CWSJTS/.test(qualityOverviewSrc),
    false,
    'governance/quality/modules/quality-overview-tab.vue 禁止暴露裸标准表号（表2~表10）或拼音缩写（SJZYBSF/JCSJTS/CWSJTS）'
  );
}

// ---------- 10. 接入 + 统一对账与运维中心 Shift-Left 守卫（暗色/v-html 清零、下钻防丢参、权限门控、文案洁净度） ----------
{
  const reconcileSrc = fs.readFileSync(path.join(rootDir, 'src/views/governance/reconcile/index.vue'), 'utf8');
  const engineSrc = fs.readFileSync(path.join(rootDir, 'src/views/monitor/engine/index.vue'), 'utf8');
  const sceneModalSrc = fs.readFileSync(
    path.join(rootDir, 'src/views/integration/components/int-create-scene-modal.vue'),
    'utf8'
  );
  const canvasSrc = fs.readFileSync(path.join(rootDir, 'src/views/integration/canvas/index.vue'), 'utf8');
  const instancesSrc = fs.readFileSync(path.join(rootDir, 'src/views/ops/instances/index.vue'), 'utf8');
  const alertsSrc = fs.readFileSync(path.join(rootDir, 'src/views/ops/alerts/index.vue'), 'utf8');
  const overviewApiSrc = fs.readFileSync(path.join(rootDir, 'src/service/api/governance/overview.ts'), 'utf8');

  assert.equal(
    reconcileSrc.includes(':global(.dark)') ||
      engineSrc.includes(':global(.dark)') ||
      sceneModalSrc.includes(':global(.dark)'),
    false,
    'reconcile / monitor/engine / int-create-scene-modal 已清零 :global(.dark)，禁止回归'
  );
  assert.equal(/\bv-html\s*=/.test(canvasSrc), false, 'integration/canvas/index.vue 已迁移至 NCode，禁止回归 v-html');
  assert.ok(
    reconcileSrc.includes('route.query.keyword') &&
      reconcileSrc.includes('route.query.billId') &&
      reconcileSrc.includes('hasAuth('),
    'governance/reconcile/index.vue 必须支持 route.query.keyword/billId 下钻定位并具备 hasAuth 按钮门控'
  );
  assert.ok(
    instancesSrc.includes('ownerId:') && instancesSrc.includes('billId:'),
    'ops/instances/index.vue 跳转对账中心必须透传 ownerId 与 billId'
  );
  assert.ok(alertsSrc.includes('quickAckEvent'), 'ops/alerts/index.vue 告警确认必须支持行内 1-Click 快捷确认');
  assert.ok(
    overviewApiSrc.includes('notifySessionExpired'),
    'service/api/governance/overview.ts 报表下载必须拦截 HTTP 401 并触发会话过期提醒'
  );
  const scorecardSrc = fs.readFileSync(
    path.join(rootDir, 'src/views/governance/overview/modules/health-scorecard-tab.vue'),
    'utf8'
  );
  assert.equal(
    scorecardSrc.includes('panorama.scoreDelta.toFixed('),
    false,
    'health-scorecard-tab.vue 禁止对 BigDecimal 字符串 panorama.scoreDelta 直接调 .toFixed()，必须用 Number(...) 强转'
  );
  assert.equal(
    reconcileSrc.includes('.rec-drawer-card {'),
    false,
    'governance/reconcile/index.vue 禁止在 <style scoped> 中用 .rec-drawer-card 覆盖 Teleport NDrawer 内的 UnoCSS dark:bg-*'
  );

  for (const [rel, forbidden] of [
    ['src/views/governance/overview/modules/ops-audit-tab.vue', /sys_oper_log/],
    ['src/views/governance/lifecycle/modules/data-contract-tab.vue', /OpenMetadata/],
    ['src/views/governance/lifecycle/modules/compliance-form-tab.vue', /DataHub/],
    ['src/views/integration/components/virtual-table-drawer.vue', /meta_datasource|ga254/],
    ['src/views/integration/components/int-constants.ts', /SCSBDH/]
  ]) {
    const content = fs.readFileSync(path.join(rootDir, rel), 'utf8');
    assert.equal(forbidden.test(content), false, `${rel} 禁止向用户界面暴露内部表名/开源工具名/协议字段`);
  }
}

// ---------- 11. 数据处理 + 元数据与血缘中心全局清零与收口守卫 ----------
{
  const step1Src = fs.readFileSync(
    path.join(rootDir, 'src/views/processing/wizard/modules/step1-source-attr.vue'),
    'utf8'
  );
  assert.ok(
    step1Src.includes("useDict('meta_ga_acquire_mode')") &&
      step1Src.includes("useDict('meta_retention_period')") &&
      step1Src.includes("useDict('meta_ga_update_cycle')"),
    'step1-source-attr.vue 必须使用真实字典 meta_ga_acquire_mode / meta_retention_period / meta_ga_update_cycle'
  );
  assert.equal(
    /ZHENKONG|GUANKONG|GUANLI|GONGKAI/.test(step1Src),
    false,
    'step1-source-attr.vue 禁止回退拼音非标字典值污染 meta_table'
  );

  const downloadSrc = fs.readFileSync(path.join(rootDir, 'src/hooks/business/download.ts'), 'utf8');
  assert.ok(
    downloadSrc.includes('notifySessionExpired'),
    'hooks/business/download.ts 原生 fetch 下载必须拦截 HTTP/业务 401 并触发 notifySessionExpired()'
  );

  const userImportSrc = fs.readFileSync(
    path.join(rootDir, 'src/views/system/user/modules/user-import-modal.vue'),
    'utf8'
  );
  assert.equal(
    /\bv-html\s*=|\binnerHTML\s*[:=]/.test(userImportSrc),
    false,
    'user-import-modal.vue 禁止回归 v-html 或 innerHTML'
  );

  const appIndexSrc = fs.readFileSync(path.join(rootDir, 'src/views/metadata/application/index.vue'), 'utf8');
  assert.equal(
    /\.dark\s+:deep\(/.test(appIndexSrc),
    false,
    'metadata/application/index.vue 禁止在 <style scoped> 中回归失效的 .dark :deep(...) 规则'
  );

  const searchIndexSrc = fs.readFileSync(path.join(rootDir, 'src/views/metadata/search/index.vue'), 'utf8');
  assert.ok(
    searchIndexSrc.includes('viewportWidth.value < 1480') && searchIndexSrc.includes('loadError'),
    'metadata/search/index.vue 须采用 1480 抽屉断点防 1366 挤压并展示检索失败错误态'
  );

  const lineageIndexSrc = fs.readFileSync(path.join(rootDir, 'src/views/governance/lineage/index.vue'), 'utf8');
  assert.ok(
    lineageIndexSrc.includes('route.query.tableId'),
    'governance/lineage/index.vue 必须支持 ?tableId= 路由深链自动打开血缘图谱抽屉'
  );

  const step5Src = fs.readFileSync(
    path.join(rootDir, 'src/views/processing/wizard/modules/step5-publish-summary.vue'),
    'utf8'
  );
  assert.ok(
    step5Src.includes("hasAuth('processing:task:publish')") && step5Src.includes("hasAuth('processing:task:run')"),
    'step5-publish-summary.vue 发布与运行按钮必须受 hasAuth 门控'
  );

  for (const [rel, forbidden] of [
    ['src/views/processing/fusion/index.vue', /231\s*密级|231\s*待检|按\s*231\s*就高/],
    ['src/views/metadata/explorer/modules/sync-schedule-drawer.vue', /SnailJob|Lock4j/],
    ['src/views/metadata/explorer/modules/profile-schedule-modal.vue', /sys_user/]
  ]) {
    const content = fs.readFileSync(path.join(rootDir, rel), 'utf8');
    assert.equal(forbidden.test(content), false, `${rel} 禁止向用户界面暴露裸标准号/底层框架名/系统表名`);
  }

  const catTreeSrc = fs.readFileSync(
    path.join(rootDir, 'src/views/metadata/datasource/modules/category-tree-panel.vue'),
    'utf8'
  );
  assert.ok(
    catTreeSrc.includes('.ds-cat-panel.is-dark') && catTreeSrc.includes('--ds-accent-soft:'),
    'category-tree-panel.vue 必须自包含暗色 CSS 令牌，防止在 NDrawer Teleport 后回退亮色泛白'
  );

  const graphCanvasSrc = fs.readFileSync(
    path.join(rootDir, 'src/views/governance/lineage/components/lineage-graph-canvas.vue'),
    'utf8'
  );
  assert.ok(
    graphCanvasSrc.includes('.lineage-canvas-shell.is-dark :deep(.vue-flow__minimap)') &&
      graphCanvasSrc.includes('.lineage-canvas-shell.is-dark :deep(.vue-flow__controls)'),
    'lineage-graph-canvas.vue 必须覆盖暗色模式下的 VueFlow MiniMap 与 Controls 背景色'
  );

  const zhCnSrc = fs.readFileSync(path.join(rootDir, 'src/locales/langs/zh-cn.ts'), 'utf8');
  assert.equal(
    zhCnSrc.includes("importTip: '请上传大小不超过'"),
    false,
    'zh-cn.ts 的 common.importTip 不得与 importSize 文案重复'
  );
}

// ---------- 12. P1 首页驾驶舱 + 治理全景 + 分类分级 + 生命周期 + 工单中心收口守卫 ----------
{
  // 12a. 首页零 404 死链、零装饰性假走势 SVG、角色化快捷工作台
  const homeIndexSrc = fs.readFileSync(path.join(rootDir, 'src/views/home/index.vue'), 'utf8');
  const homeMetricsSrc = fs.readFileSync(
    path.join(rootDir, 'src/views/home/modules/components/GlobalMetrics.vue'),
    'utf8'
  );
  const homePipeSrc = fs.readFileSync(path.join(rootDir, 'src/views/home/modules/components/DataPipeline.vue'), 'utf8');
  const homeHotSrc = fs.readFileSync(path.join(rootDir, 'src/views/home/modules/components/HotModelTags.vue'), 'utf8');
  const homeLineageSrc = fs.readFileSync(
    path.join(rootDir, 'src/views/home/modules/components/LineageExplore.vue'),
    'utf8'
  );

  for (const [label, src] of [
    ['GlobalMetrics', homeMetricsSrc],
    ['DataPipeline', homePipeSrc],
    ['HotModelTags', homeHotSrc]
  ]) {
    assert.equal(
      /\/metadata\/catalog|\/integration\/sync|\/service\/develop|\/integration\/datasource|\/governance\/standard|\/governance\/model/.test(
        src
      ),
      false,
      `home/${label}.vue 禁止回归历史 404 死链路由`
    );
  }
  assert.equal(/<svg[\s\S]*?<path\b/.test(homeMetricsSrc), false, 'GlobalMetrics.vue 禁止回归装饰性假走势 SVG 折线');
  assert.ok(
    homeIndexSrc.includes('loadError') && homeIndexSrc.includes('hasAuth('),
    'home/index.vue 必须具备错误重试态与权限门控'
  );
  assert.ok(
    homePipeSrc.includes('useId(') && homeLineageSrc.includes('useId('),
    'DataPipeline/LineageExplore 必须使用 useId 隔离 SVG 标记 ID'
  );

  // 12b. 治理全景中心：汇总中文映射完整、报表删除二次确认、八维审计导出与 1366 布局防挤压
  const opsReportSrc = fs.readFileSync(
    path.join(rootDir, 'src/views/governance/overview/modules/ops-report-tab.vue'),
    'utf8'
  );
  const opsAuditSrc = fs.readFileSync(
    path.join(rootDir, 'src/views/governance/overview/modules/ops-audit-tab.vue'),
    'utf8'
  );
  const opsMonitorSrc = fs.readFileSync(
    path.join(rootDir, 'src/views/governance/overview/modules/ops-monitor-tab.vue'),
    'utf8'
  );
  assert.ok(
    opsReportSrc.includes('datasourceCount:') &&
      opsReportSrc.includes('openDirtyQuarantine:') &&
      opsReportSrc.includes('NPopconfirm'),
    'ops-report-tab.vue 必须完整翻译 9 项汇总键并为删除操作增加 NPopconfirm 二次确认'
  );
  assert.ok(
    opsAuditSrc.includes('downloadOpsAuditFile') && opsAuditSrc.includes('businessType'),
    'ops-audit-tab.vue 必须支持八维操作类型筛选与离线导出'
  );
  assert.equal(
    opsMonitorSrc.includes('lg:grid-cols-9'),
    false,
    'ops-monitor-tab.vue 禁止回归 lg:grid-cols-9 导致 1366px 视口卡片挤压，须使用 2xl:grid-cols-9'
  );

  // 12c. 分类分级中心：例外移出权限门控与绑定表分页
  const reviewTabSrc = fs.readFileSync(
    path.join(rootDir, 'src/views/governance/classification/modules/recognition-review-tab.vue'),
    'utf8'
  );
  const catTagTabSrc = fs.readFileSync(
    path.join(rootDir, 'src/views/governance/classification/modules/category-tag-tab.vue'),
    'utf8'
  );
  assert.ok(reviewTabSrc.includes('canRemoveException'), 'recognition-review-tab.vue 移出例外按钮必须受权限门控');
  assert.ok(catTagTabSrc.includes('boundTotal'), 'category-tag-tab.vue 目录挂载资产表必须支持完整服务端分页');

  // 12d. 生命周期中心：契约断言解析结构化清单、跨页签体检 nextTick 与合规任务分页
  const lifecycleIdxSrc = fs.readFileSync(path.join(rootDir, 'src/views/governance/lifecycle/index.vue'), 'utf8');
  const contractTabSrc = fs.readFileSync(
    path.join(rootDir, 'src/views/governance/lifecycle/modules/data-contract-tab.vue'),
    'utf8'
  );
  const complianceTabSrc = fs.readFileSync(
    path.join(rootDir, 'src/views/governance/lifecycle/modules/compliance-form-tab.vue'),
    'utf8'
  );
  assert.ok(lifecycleIdxSrc.includes('nextTick'), 'lifecycle/index.vue 顶栏体检按钮须在切页后 await nextTick 再触发');
  assert.equal(
    contractTabSrc.includes('已留存四维断言明细快照'),
    false,
    'data-contract-tab.vue 必须解析 detailJson 展示四维违约清单，禁止回归裸字符长度占位文本'
  );
  assert.ok(complianceTabSrc.includes('taskTotal'), 'compliance-form-tab.vue 任务抽屉必须支持服务端分页');

  // 12e. 问题整改工单：用户选择传递 assigneeUserId、终态关闭二次确认、溯源跳转与无裸英文泄露
  const incidentSrc = fs.readFileSync(path.join(rootDir, 'src/views/governance/incident/index.vue'), 'utf8');
  assert.ok(
    incidentSrc.includes('assigneeUserId') &&
      incidentSrc.includes('NPopconfirm') &&
      incidentSrc.includes('TIMELINE_ACTION_LABEL') &&
      incidentSrc.includes('getSourceJumpMeta'),
    'governance/incident/index.vue 必须支持用户选择器透传 assigneeUserId、终态关闭 NPopconfirm、中文时间轴与溯源定位跳转'
  );
  assert.equal(
    /\(ACTIVE\)|\(MISSING_DATA\)|dwd_za_rk/.test(incidentSrc),
    false,
    'governance/incident/index.vue 禁止暴露 (ACTIVE)/(MISSING_DATA)/dwd_za_rk 等内部标识'
  );
}

// ---------- 13. Phase 1 智能数据工作台（SQL Studio + 八维审计 + 共享离线编辑器）收口守卫 ----------
{
  const editorSrc = fs.readFileSync(path.join(rootDir, 'src/components/custom/sql-code-editor.vue'), 'utf8');
  const wbSqlSrc = fs.readFileSync(path.join(rootDir, 'src/views/workbench/sql/index.vue'), 'utf8');
  const wbResultSrc = fs.readFileSync(
    path.join(rootDir, 'src/views/workbench/sql/modules/workbench-result-panel.vue'),
    'utf8'
  );
  const wbAuditSrc = fs.readFileSync(path.join(rootDir, 'src/views/workbench/audit/index.vue'), 'utf8');
  const wbApiSrc = fs.readFileSync(path.join(rootDir, 'src/service/api/workbench/index.ts'), 'utf8');
  const studioSrc = fs.readFileSync(path.join(rootDir, 'src/views/service/studio/index.vue'), 'utf8');
  const explorerSrc = fs.readFileSync(path.join(rootDir, 'src/views/metadata/explorer/index.vue'), 'utf8');

  // 13a. 共享 CodeMirror 6 SQL 编辑器零外链/零 Worker，且工作台与服务实验室双端复用
  assert.ok(
    editorSrc.includes('@codemirror/view') && editorSrc.includes('@codemirror/lang-sql'),
    'sql-code-editor.vue 必须基于离线 CodeMirror 6 构建'
  );
  assert.equal(
    /https?:\/\/|new\s+Worker\s*\(/.test(editorSrc),
    false,
    'sql-code-editor.vue 必须保持 100% 内网离线零 Worker 与零外部 CDN 链接'
  );
  assert.ok(
    wbSqlSrc.includes('SqlCodeEditor') && studioSrc.includes('SqlCodeEditor'),
    'workbench/sql 与 service/studio 必须复用共享组件 SqlCodeEditor'
  );

  // 13b. SQL 工作台核心交互、取消、安全门控、草稿持久化与元数据深链
  assert.ok(
    wbSqlSrc.includes('NSplit') &&
      wbSqlSrc.includes('handleCancelRunning') &&
      wbSqlSrc.includes('NPopconfirm') &&
      wbSqlSrc.includes("hasAuth('workbench:sql:execute')") &&
      wbSqlSrc.includes('DRAFT_STORAGE_KEY') &&
      wbSqlSrc.includes('route.query.tableName'),
    'workbench/sql/index.vue 必须具备 NSplit 布局、真实取消、删除二次确认、权限门控、本地草稿与路由深链'
  );
  assert.ok(
    wbResultSrc.includes('virtual-scroll') &&
      wbResultSrc.includes('BCP_ZIP') &&
      wbResultSrc.includes('columnAggregate'),
    'workbench-result-panel.vue 必须支持虚拟滚动、6 格式离线导出与选中列即时聚合'
  );
  assert.equal(
    /\bv-html\s*=|:global\(\.dark\)/.test(wbSqlSrc + wbResultSrc + wbAuditSrc),
    false,
    '工作台全部视图禁止使用 v-html 或失效的 :global(.dark)'
  );

  // 13c. 八维审计、401 会话过期守卫、元数据探索直达入口与文案洁净度
  assert.ok(
    wbAuditSrc.includes('downloadWorkbenchAuditFile') && wbAuditSrc.includes('sqlHash'),
    'workbench/audit/index.vue 必须支持八维 SQL 审计导出与 SHA-256 哈希展示'
  );
  assert.ok(
    wbApiSrc.includes('notifySessionExpired'),
    'service/api/workbench/index.ts 原生 fetch 导出必须拦截 401 并触发 notifySessionExpired()'
  );
  assert.ok(
    explorerSrc.includes("hasAuth('workbench:sql:query')") && explorerSrc.includes("'/workbench/sql'"),
    'metadata/explorer/index.vue 必须提供受权限门控的 SQL 查询工作台深链入口'
  );
  assert.equal(
    /GA\/T|GA\/DSJ|GADSJ/i.test(wbSqlSrc + wbResultSrc + wbAuditSrc),
    false,
    '工作台面向用户界面文案严禁暴露裸 GA/DSJ 标准编号'
  );
}

// ---------- 14. Phase 2 贯标建表比对、批量质检导入、行内受控编辑与写变更审批单守卫 ----------
{
  const designerSrc = fs.readFileSync(path.join(rootDir, 'src/views/workbench/designer/index.vue'), 'utf8');
  const changesSrc = fs.readFileSync(path.join(rootDir, 'src/views/workbench/changes/index.vue'), 'utf8');
  const wbResultSrc = fs.readFileSync(
    path.join(rootDir, 'src/views/workbench/sql/modules/workbench-result-panel.vue'),
    'utf8'
  );
  const wbApiSrc = fs.readFileSync(path.join(rootDir, 'src/service/api/workbench/index.ts'), 'utf8');

  assert.ok(
    designerSrc.includes('SqlCodeEditor') &&
      designerSrc.includes('fetchSuggestDataElements') &&
      designerSrc.includes('fetchCompareSchemas') &&
      designerSrc.includes('fetchPreviewBatchImport') &&
      designerSrc.includes('NPopconfirm') &&
      designerSrc.includes("hasAuth('workbench:ddl:submit')"),
    'workbench/designer/index.vue 必须具备数据元联想、结构比对、6 维质检导入、NPopconfirm 确认与权限门控'
  );
  assert.ok(
    changesSrc.includes('SqlCodeEditor') &&
      changesSrc.includes("hasAuth('workbench:change:approve')") &&
      changesSrc.includes("hasAuth('workbench:change:execute')") &&
      changesSrc.includes('NPopconfirm') &&
      changesSrc.includes('parsedLineageImpacts'),
    'workbench/changes/index.vue 必须具备审批与执行双权门控、原子执行 NPopconfirm 二次确认及血缘影响展示'
  );
  assert.ok(
    wbResultSrc.includes('fetchPreviewInlineDml') &&
      wbResultSrc.includes('fetchSubmitChangeTicket') &&
      wbResultSrc.includes("split('.').pop()"),
    'workbench-result-panel.vue 行内受控编辑必须按裸表名去重识别带 Schema 前缀的单表并走审批单闭环'
  );
  assert.ok(
    wbApiSrc.includes('postWorkbenchImportMultipart') && wbApiSrc.includes('notifySessionExpired'),
    'service/api/workbench/index.ts 批量导入 multipart 请求必须拦截 401 触发会话过期提醒'
  );
  assert.equal(
    /\bv-html\s*=|:global\(\.dark\)|GA\/T|GA\/DSJ|GADSJ/i.test(designerSrc + changesSrc),
    false,
    'Phase 2 工作台页面禁止使用 v-html、:global(.dark) 或暴露裸 GA/DSJ 标准编号'
  );
}

// ---------- 15. Phase 3 ER 实体关系图与观者隔离自助 BI 看板守卫 ----------
{
  const erSrc = fs.readFileSync(path.join(rootDir, 'src/views/workbench/er/index.vue'), 'utf8');
  const biSrc = fs.readFileSync(path.join(rootDir, 'src/views/workbench/bi/index.vue'), 'utf8');
  const biCardSrc = fs.readFileSync(path.join(rootDir, 'src/views/workbench/bi/components/bi-chart-card.vue'), 'utf8');

  assert.ok(
    erSrc.includes('.er-canvas-shell.is-dark :deep(.vue-flow__minimap)') &&
      erSrc.includes('.er-canvas-shell.is-dark :deep(.vue-flow__controls)') &&
      erSrc.includes('fetchExportWorkbenchErDdl') &&
      erSrc.includes('toPng') &&
      erSrc.includes('NPopconfirm'),
    'workbench/er/index.vue 必须覆盖暗色 MiniMap/Controls 样式、支持 ER DDL/PNG 导出与删除二次确认'
  );
  assert.ok(
    biCardSrc.includes('escapeHtml') &&
      biCardSrc.includes('viewerWatermark') &&
      biCardSrc.includes('fetchQueryWorkbenchBiChart'),
    'bi-chart-card.vue 必须对 ECharts Tooltip 严格 HTML 转义、展示观者防泄密水印并走实时观者隔离接口'
  );
  assert.ok(
    biSrc.includes("hasAuth('workbench:bi:manage')") &&
      biSrc.includes('SqlCodeEditor') &&
      biSrc.includes('NPopconfirm'),
    'workbench/bi/index.vue 必须受权限门控、复用共享 SqlCodeEditor 并对删除看板增加 NPopconfirm 确认'
  );
  assert.equal(
    /\bv-html\s*=|:global\(\.dark\)|GA\/T|GA\/DSJ|GADSJ/i.test(erSrc + biSrc + biCardSrc),
    false,
    'Phase 3 ER 与 BI 页面禁止使用 v-html、:global(.dark) 或暴露裸 GA/DSJ 标准编号'
  );
}

// ---------- 16. Phase 4 纯内网 AI SQL 副驾与零样本安全审计守卫 ----------
{
  const aiDrawerSrc = fs.readFileSync(
    path.join(rootDir, 'src/views/workbench/sql/modules/workbench-ai-drawer.vue'),
    'utf8'
  );
  const wbSqlSrc = fs.readFileSync(path.join(rootDir, 'src/views/workbench/sql/index.vue'), 'utf8');
  const wbAuditSrc = fs.readFileSync(path.join(rootDir, 'src/views/workbench/audit/index.vue'), 'utf8');

  assert.ok(
    aiDrawerSrc.includes("hasAuth('workbench:ai:chat')") &&
      aiDrawerSrc.includes("hasAuth('workbench:ai:model:manage')") &&
      aiDrawerSrc.includes("emit('applySql'") &&
      aiDrawerSrc.includes('sqlReadonlyPassed') &&
      aiDrawerSrc.includes('NPopconfirm'),
    'workbench-ai-drawer.vue 必须具备对话/模型管理双权门控、人工回填 apply-sql、只读 AST 状态校验与删除二次确认'
  );
  assert.ok(
    wbSqlSrc.includes('WorkbenchAiDrawer') &&
      wbSqlSrc.includes("hasAuth('workbench:ai:chat')") &&
      wbSqlSrc.includes('handleApplyAiSql'),
    'workbench/sql/index.vue 必须接入 WorkbenchAiDrawer 并仅人工回填候选 SQL（绝不自动执行）'
  );
  assert.ok(
    wbAuditSrc.includes('fetchWorkbenchAiAuditPage') && wbAuditSrc.includes("hasAuth('workbench:ai:audit:list')"),
    'workbench/audit/index.vue 必须集成受权限门控的内网 AI 副驾审计台账'
  );
  assert.equal(
    /api\.openai\.com|api\.anthropic\.com|generativelanguage\.googleapis\.com|api\.deepseek\.com|dashscope\.aliyuncs\.com/i.test(
      aiDrawerSrc
    ),
    false,
    'workbench-ai-drawer.vue 严禁内置或暗示任何公网云端大模型域名'
  );
  assert.equal(
    /\bv-html\s*=|:global\(\.dark\)|GA\/T|GA\/DSJ|GADSJ/i.test(aiDrawerSrc),
    false,
    'Phase 4 内网 AI 副驾抽屉禁止使用 v-html、:global(.dark) 或暴露裸 GA/DSJ 标准编号'
  );

  // 16b. Chat2DB 桌面级 IDE 风格与 P0 交互不变量
  const dbIconSrc = fs.readFileSync(path.join(rootDir, 'src/views/workbench/sql/components/db-brand-icon.vue'), 'utf8');
  const wbResultSrc = fs.readFileSync(
    path.join(rootDir, 'src/views/workbench/sql/modules/workbench-result-panel.vue'),
    'utf8'
  );
  const editorSrc = fs.readFileSync(path.join(rootDir, 'src/components/custom/sql-code-editor.vue'), 'utf8');

  assert.ok(
    wbSqlSrc.includes('rd-12px') &&
      wbSqlSrc.includes('~icons/lucide/') &&
      !wbSqlSrc.includes('~icons/carbon/') &&
      wbSqlSrc.includes('openTableDataTab') &&
      wbSqlSrc.includes('isSameTableDataTarget') &&
      wbSqlSrc.includes('nextConsoleTabTitle') &&
      wbSqlSrc.includes('getTabContextLabel') &&
      wbSqlSrc.includes('DbBrandIcon') &&
      wbSqlSrc.includes('resultPaneOpen') &&
      wbSqlSrc.includes('treeContextOptions') &&
      wbSqlSrc.includes('treeDisplayPrefs') &&
      wbSqlSrc.includes('showTableComment') &&
      wbSqlSrc.includes('showColumnComment'),
    'workbench/sql/index.vue 必须保持天枢统一 rd-12px 卡片外壳、Lucide 圆润矢量图标体系、DataGrip 页签命名与四元组去重、双击直开表数据 Tab、数据库品牌图标、结果自动折叠、右键菜单与对象树表/字段注释显示开关'
  );

  // 16c. DataGrip 风格页签命名、按库独立递增不重号、四元组防撞车与动态来源细化单测
  const tabNamingSrc = fs.readFileSync(path.join(rootDir, 'src/views/workbench/sql/tab-naming.ts'), 'utf8');
  const tabNaming = transpileAndRun(tabNamingSrc);
  const dsNameMap = {
    101: '警务综合业务库',
    102: '公安数仓·明细原始库'
  };
  const resolveDs = id => dsNameMap[String(id)] || '';

  // 按数据源独立生成 console / console_2 / console_3，关闭中间编号可复用且不撞号
  const sqlTabs = [
    { id: 't1', kind: 'SQL', title: 'console', dsId: '101', dbName: 'demo_zhyy', schemaName: 'public' },
    { id: 't2', kind: 'SQL', title: 'console_3', dsId: '101', dbName: 'demo_zhyy', schemaName: 'public' }
  ];
  assert.equal(tabNaming.nextConsoleTabTitle(sqlTabs, '101'), 'console_2', '同数据源缺号应优先填补 console_2 不撞号');
  assert.equal(tabNaming.nextConsoleTabTitle(sqlTabs, '102'), 'console', '另一数据源应独立从 console 开始编号');

  // 四元组去重：同数据源不同库（dbName）同名表不可误合并，完全一致时准确去重
  const tblProd = {
    id: 'tb1',
    kind: 'TABLE_DATA',
    title: 'users',
    dsId: '101',
    dbName: 'db_prod',
    schemaName: 'public',
    tableName: 'users'
  };
  assert.equal(
    tabNaming.isSameTableDataTarget(tblProd, '101', 'db_bak', 'public', 'users'),
    false,
    '同数据源不同 dbName 的同名表不可误判为同一页签'
  );
  assert.equal(
    tabNaming.isSameTableDataTarget(tblProd, '101', 'DB_PROD', 'PUBLIC', 'USERS'),
    true,
    '数据源/库/Schema/表名一致（忽略大小写）应准确去重'
  );

  // 动态来源后缀：无冲突显示 [数据源]，同数据源跨库或跨 Schema 重名自动细化
  const tblOtherDs = {
    id: 'tb2',
    kind: 'TABLE_DATA',
    title: 'users',
    dsId: '102',
    dbName: 'internal',
    schemaName: 'fl_dwd',
    tableName: 'users'
  };
  assert.equal(
    tabNaming.getTabContextLabel(tblProd, [tblProd, tblOtherDs], resolveDs),
    '警务综合业务库',
    '不同数据源同名表常规仅展示各自数据源名称'
  );
  const tblSameDsDiffSchema = {
    id: 'tb3',
    kind: 'TABLE_DATA',
    title: 'users',
    dsId: '101',
    dbName: 'db_prod',
    schemaName: 'archive',
    tableName: 'users'
  };
  assert.equal(
    tabNaming.getTabContextLabel(tblProd, [tblProd, tblSameDsDiffSchema], resolveDs),
    'public · 警务综合业务库',
    '同数据源不同 Schema 同名表应自动补齐 schema 前缀'
  );
  const tblSameDsDiffDb = {
    id: 'tb4',
    kind: 'TABLE_DATA',
    title: 'users',
    dsId: '101',
    dbName: 'db_bak',
    schemaName: 'public',
    tableName: 'users'
  };
  assert.equal(
    tabNaming.getTabContextLabel(tblProd, [tblProd, tblSameDsDiffDb], resolveDs),
    'db_prod.public · 警务综合业务库',
    '同数据源不同 dbName 同名表应自动补齐 db.schema 前缀'
  );
  assert.equal(
    tabNaming.getTabTooltip(tblProd, resolveDs),
    'users — 警务综合业务库 / db_prod / public / users',
    '页签悬浮提示必须展示完整四级对象路径'
  );

  // 置顶表作用域隔离（兼顾旧记录兼容）
  const mockPins = [
    { dsId: '101', dbName: 'db_prod', schemaName: 'public', tableName: 'users' },
    { dsId: '102', dbName: '', schemaName: '', tableName: 'legacy_tbl' }
  ];
  assert.equal(
    tabNaming.matchesPinnedTableScope(mockPins, '101', 'users', 'db_bak', 'public'),
    false,
    '同数据源不同 dbName 的同名表不可误标置顶'
  );
  assert.equal(
    tabNaming.matchesPinnedTableScope(mockPins, '101', 'users', 'db_prod', 'public'),
    true,
    '四元组一致的置顶表应命中'
  );
  assert.equal(
    tabNaming.matchesPinnedTableScope(mockPins, '102', 'legacy_tbl', 'internal', 'fl_dwd'),
    true,
    '历史未记录 dbName/schemaName 的置顶记录应向后兼容'
  );

  // 16d. 结果网格「已脱敏」文案、DataGrip 单列排序/筛选纯函数与会话级安全快照单测
  assert.ok(
    wbResultSrc.includes("'已脱敏'") &&
      !wbResultSrc.includes("'\u8131'") &&
      wbResultSrc.includes('openColumnFilterPopover') &&
      wbResultSrc.includes('handleColumnSortClick') &&
      wbResultSrc.includes('snapshotRestoredAt'),
    'workbench-result-panel.vue 必须使用「已脱敏」文案、具备 DataGrip 单列排序/筛选浮层及刷新快照状态展示'
  );
  const authStoreSrc = fs.readFileSync(path.join(rootDir, 'src/store/modules/auth/index.ts'), 'utf8');
  assert.ok(
    authStoreSrc.includes('clearWorkbenchSessionSnapshots(false)') &&
      authStoreSrc.includes('clearWorkbenchSessionSnapshots(true)'),
    'authStore 登出/401 必须清空工作台结果会话快照，切换账号时必须连同本地 SQL 草稿一并清空'
  );

  const gridOpsSrc = fs.readFileSync(path.join(rootDir, 'src/views/workbench/sql/result-grid-ops.ts'), 'utf8');
  const gridOps = transpileAndRun(gridOpsSrc);
  const plain = v => JSON.parse(JSON.stringify(v));

  // 三态排序 + Shift 多列叠加 + ORDER BY 双向解析
  let sorts = gridOps.toggleSortRules([], 'scjg', false);
  assert.deepEqual(plain(sorts), [{ col: 'scjg', dir: 'asc' }]);
  sorts = gridOps.toggleSortRules(sorts, 'scjg', false);
  assert.deepEqual(plain(sorts), [{ col: 'scjg', dir: 'desc' }]);
  sorts = gridOps.toggleSortRules(sorts, 'wfsj', true);
  assert.equal(gridOps.serializeOrderByClause(sorts, 'postgresql'), 'scjg DESC, wfsj ASC');
  assert.deepEqual(plain(gridOps.parseOrderByClause('scjg DESC, "wfsj" ASC')), [
    { col: 'scjg', dir: 'desc' },
    { col: 'wfsj', dir: 'asc' }
  ]);
  assert.deepEqual(plain(gridOps.toggleSortRules([{ col: 'scjg', dir: 'desc' }], 'scjg', false)), []);

  // 自然排序（数值按大小、NULL 永远置底）
  const rawRows = [
    { id: '10', name: '王五', score: null },
    { id: '2', name: '张三', score: 200 },
    { id: '100', name: '李四', score: 50 }
  ];
  const sortedAsc = gridOps.sortResultRows(rawRows, [{ col: 'score', dir: 'asc' }], { score: 'INTEGER' });
  assert.deepEqual(plain(sortedAsc.map(r => r.score)), [50, 200, null], 'ASC 排序数值按大小排列且 NULL 置底');
  const sortedDesc = gridOps.sortResultRows(rawRows, [{ col: 'score', dir: 'desc' }], { score: 'INTEGER' });
  assert.deepEqual(plain(sortedDesc.map(r => r.score)), [200, 50, null], 'DESC 排序数值倒序且 NULL 仍置底');

  // SQL 谓词生成（单引号转义、数值裸字面量、IN 含 NULL、复合 WHERE 括号保护）
  assert.equal(
    gridOps.buildColumnFilterSql({ col: 'qqdw', operator: 'contains', value: "O'Neil" }, 'postgresql'),
    "qqdw LIKE '%O''Neil%'"
  );
  assert.equal(
    gridOps.buildColumnFilterSql({
      col: 'scjg',
      operator: 'between',
      value: '100',
      valueTo: '500',
      dataType: 'INTEGER'
    }),
    'scjg BETWEEN 100 AND 500'
  );
  assert.equal(
    gridOps.buildColumnFilterSql({ col: 'qqlx', operator: 'in', values: ['身份核查', null] }, 'postgresql'),
    "(qqlx = '身份核查' OR qqlx IS NULL)"
  );
  assert.equal(
    gridOps.composeWhereClause('a = 1 OR b = 2', [{ col: 'scjg', operator: 'gte', value: '200', dataType: 'INTEGER' }]),
    '(a = 1 OR b = 2) AND scjg >= 200'
  );

  // 内存多列筛选
  const filteredMem = gridOps.applyColumnFilters(rawRows, [
    { col: 'score', operator: 'is_not_null' },
    { col: 'score', operator: 'gt', value: '60', dataType: 'INTEGER' }
  ]);
  assert.deepEqual(plain(filteredMem.map(r => r.name)), ['张三']);

  // 表头显示偏好：仅字段名 / 仅中文注释（无注释自动回退字段名） / 字段名+注释 + localStorage 持久化
  assert.deepEqual(
    plain(
      gridOps.resolveColumnHeaderDisplay(
        { name: 'qqlx', comment: '请求类型', dataType: 'VARCHAR' },
        { labelMode: 'comment', showType: false }
      )
    ),
    { primaryText: '请求类型', commentLine: '', typeLine: '', tooltip: '请求类型 (qqlx)' },
    '仅中文注释模式应显示中文注释并隐藏类型'
  );
  assert.deepEqual(
    plain(
      gridOps.resolveColumnHeaderDisplay(
        { name: 'qqbh', comment: '', dataType: 'VARCHAR' },
        { labelMode: 'comment', showType: true }
      )
    ),
    { primaryText: 'qqbh', commentLine: '', typeLine: 'VARCHAR', tooltip: 'qqbh' },
    '仅中文注释模式下无注释列必须自动回退物理字段名'
  );
  assert.deepEqual(
    plain(
      gridOps.resolveColumnHeaderDisplay(
        { name: 'qqlx', comment: '请求类型', dataType: 'VARCHAR' },
        { labelMode: 'both', showType: true }
      )
    ),
    { primaryText: 'qqlx', commentLine: '请求类型', typeLine: 'VARCHAR', tooltip: 'qqlx · 请求类型' },
    '字段名+注释模式应同时展示主名、注释副行与类型'
  );
  const mockPrefsMap = new Map();
  const mockPrefsStorage = {
    getItem: k => (mockPrefsMap.has(k) ? mockPrefsMap.get(k) : null),
    setItem: (k, v) => mockPrefsMap.set(k, String(v))
  };
  gridOps.saveGridHeaderPrefs({ labelMode: 'both', showType: false }, mockPrefsStorage);
  assert.deepEqual(
    plain(gridOps.loadGridHeaderPrefs(mockPrefsStorage)),
    { labelMode: 'both', showType: false },
    '表头显示偏好必须支持持久化读写'
  );
  assert.ok(
    wbResultSrc.includes('表头显示设置') && wbResultSrc.includes('updateHeaderLabelMode'),
    'workbench-result-panel.vue 必须在双模式共用工具栏提供持久化表头显示设置'
  );

  // 会话级安全快照：账号隔离、TTL 过期、L4 高敏拦截、LRU 淘汰与登出强清
  const snapSrc = fs.readFileSync(path.join(rootDir, 'src/views/workbench/sql/result-snapshot.ts'), 'utf8');
  const snapMod = transpileAndRun(snapSrc);
  const createMemStorage = () => {
    const store = new Map();
    return {
      get length() {
        return store.size;
      },
      key: idx => Array.from(store.keys())[idx] ?? null,
      getItem: k => (store.has(k) ? store.get(k) : null),
      setItem: (k, v) => store.set(k, String(v)),
      removeItem: k => store.delete(k)
    };
  };
  const mockSession = createMemStorage();
  const mockLocal = createMemStorage();
  mockLocal.setItem(snapMod.WORKBENCH_DRAFT_STORAGE_KEY, '{"tabs":[]}');

  const okStmt = [
    {
      index: 1,
      sql: 'SELECT 1',
      status: 'SUCCESS',
      durationMs: 5,
      pageNum: 1,
      pageSize: 200,
      returnedRows: 1,
      hasMore: false,
      maxSensitivityLevel: 'L1',
      columns: [{ name: 'id' }],
      rows: [{ id: 1 }]
    }
  ];
  const saved1 = snapMod.saveWorkbenchTabSnapshot('000000', '1', 'tab_a', okStmt, {
    storage: mockSession,
    now: 1000
  });
  assert.equal(saved1.stored, true);
  assert.equal(saved1.skippedHighSensitivity, false);

  // 跨账号不可见
  const otherUserSnaps = snapMod.loadWorkbenchResultSnapshots('000000', '2', { storage: mockSession, now: 2000 });
  assert.deepEqual(Object.keys(otherUserSnaps), [], '不同账号不可读取彼此会话快照');

  // L4 高敏结果禁止写入 rows，仅保留 skippedHighSensitivity 标记
  const l4Stmt = [{ ...okStmt[0], maxSensitivityLevel: 'L4', rows: [{ id: 'secret' }] }];
  const savedL4 = snapMod.saveWorkbenchTabSnapshot('000000', '1', 'tab_l4', l4Stmt, {
    storage: mockSession,
    now: 2000
  });
  assert.equal(savedL4.stored, false);
  assert.equal(savedL4.skippedHighSensitivity, true);
  const loadedAfterL4 = snapMod.loadWorkbenchResultSnapshots('000000', '1', { storage: mockSession, now: 3000 });
  assert.equal(loadedAfterL4.tab_l4.results.length, 0, 'L4 高敏结果严禁落入 sessionStorage');
  assert.equal(loadedAfterL4.tab_l4.skippedHighSensitivity, true);

  // TTL 过期自动丢弃
  const expired = snapMod.loadWorkbenchResultSnapshots('000000', '1', {
    storage: mockSession,
    now: 3000 + snapMod.WORKBENCH_SNAPSHOT_TTL_MS + 1
  });
  assert.deepEqual(Object.keys(expired), [], '超过 30 分钟 TTL 的快照必须自动失效');

  // LRU 预算淘汰最老页签并保活当前页签
  snapMod.saveWorkbenchTabSnapshot('000000', '1', 'tab_big', [{ ...okStmt[0], rows: [{ id: 'x'.repeat(200) }] }], {
    storage: mockSession,
    now: 5000,
    maxBytes: 1200
  });
  const afterLru = snapMod.loadWorkbenchResultSnapshots('000000', '1', { storage: mockSession, now: 5001 });
  assert.ok(afterLru.tab_big, 'LRU 淘汰时应保活最新写入页签');
  assert.equal(Boolean(afterLru.tab_a), false, '超预算时应优先淘汰最老页签');

  // 登出清空快照、切号连草稿一起清空
  snapMod.clearWorkbenchSessionSnapshots(false, { session: mockSession, local: mockLocal });
  assert.equal(mockSession.length, 0, '登出必须清空全部工作台结果会话快照');
  assert.ok(mockLocal.getItem(snapMod.WORKBENCH_DRAFT_STORAGE_KEY), '同账号仅登出保留本地 SQL 草稿');
  snapMod.clearWorkbenchSessionSnapshots(true, { session: mockSession, local: mockLocal });
  assert.equal(mockLocal.getItem(snapMod.WORKBENCH_DRAFT_STORAGE_KEY), null, '切换账号必须一并清空本地 SQL 草稿');
  assert.ok(
    wbResultSrc.includes('flex-height') &&
      !wbResultSrc.includes(':max-height="310"') &&
      wbResultSrc.includes('cellContextMenuOptions') &&
      wbResultSrc.includes('aiDiagnose') &&
      wbResultSrc.includes('transposeMode') &&
      wbResultSrc.includes('hiddenColumns') &&
      wbResultSrc.includes('appendWhereCondition'),
    'workbench-result-panel.vue 必须使用 flex-height 自适应高度（禁写死 max-height=310）、具备 8 格式右键复制、按此值筛选、转置视图、列显隐与报错 AI 诊断入口'
  );
  assert.ok(
    editorSrc.includes('CJK_PUNCTUATION_MAP') &&
      editorSrc.includes('toggleCase') &&
      editorSrc.includes('cursorChange') &&
      editorSrc.includes('SQL_THEME_PALETTES') &&
      editorSrc.includes('catppuccin') &&
      editorSrc.includes('t.standard(t.name)'),
    'sql-code-editor.vue 必须具备中文标点自动转半角、大小写切换、光标行列事件，以及内置 Catppuccin/Tokyo Night/One Dark 完整 SQL 词法高亮'
  );
  assert.ok(
    dbIconSrc.includes('DatasourceTypeIcon') &&
      dbIconSrc.includes('~icons/lucide/') &&
      dbIconSrc.includes('columnSemantic'),
    'db-brand-icon.vue 必须复用数据源管理统一的 DatasourceTypeIcon，并以 Lucide 圆润矢量图标按列数据类型智能区分图元'
  );
  const dsTypeIconSrc = fs.readFileSync(
    path.join(rootDir, 'src/views/metadata/components/datasource-type-icon.vue'),
    'utf8'
  );
  assert.ok(
    dsTypeIconSrc.includes('~icons/simple-icons/') &&
      dsTypeIconSrc.includes('~icons/devicon') &&
      !dsTypeIconSrc.includes('.webp'),
    'datasource-type-icon.vue 必须使用本地离线 MIT/CC0 官方矢量图标集，严禁退回模糊位图 (.webp)'
  );
  const workbenchVisualBundle = `${wbSqlSrc}\n${wbResultSrc}\n${aiDrawerSrc}\n${dbIconSrc}`;
  assert.equal(
    /[💾⚡📌✦☷⏱⌖⌕⇤⇥↻≡⚙⊞★☆⤢↗]/u.test(workbenchVisualBundle),
    false,
    'SQL 工作台各组件严禁混用 Emoji 或零散 Unicode 符号充当按钮/标题图标，须统一使用 Carbon 矢量图标'
  );
  assert.equal(
    /https?:\/\/|\bv-html\s*=|:global\(\.dark\)/.test(dbIconSrc),
    false,
    'db-brand-icon.vue 必须为 100% 离线资源，严禁外链 CDN 或 v-html'
  );
}

// 17. 全站路由视图单元素根节点守卫（防 Vue <Transition mode="out-in"> 切页永久白屏）
{
  const importsSrc = fs.readFileSync(path.join(rootDir, 'src/router/elegant/imports.ts'), 'utf8');
  const routeEntries = [
    ...importsSrc.matchAll(
      /(?:["']([^"']+)["']|([a-zA-Z0-9_]+))\s*:\s*\(\)\s*=>\s*import\(["']@\/views\/([^"']+)["']\)/g
    )
  ];
  assert.ok(routeEntries.length > 0, 'src/router/elegant/imports.ts 必须包含有效的路由视图声明');

  const multiRootViolations = [];
  for (const m of routeEntries) {
    const routeKey = m[1] || m[2];
    const relPath = m[3];
    const fullPath = path.join(rootDir, 'src/views', relPath);
    if (!fs.existsSync(fullPath)) continue;
    const sfcSrc = fs.readFileSync(fullPath, 'utf8');
    const { descriptor } = parseVueSfc(sfcSrc);
    if (!descriptor.template) continue;
    const compiled = compileTemplate({
      source: descriptor.template.content,
      filename: fullPath,
      id: `guard_${routeKey}`,
      isProd: false
    });
    const returnLine = compiled.code.split('\n').find(line => line.trim().startsWith('return ('));
    if (returnLine && (returnLine.includes('_Fragment') || returnLine.includes('_createCommentVNode'))) {
      multiRootViolations.push(`${routeKey} (src/views/${relPath})`);
    }
  }
  assert.deepEqual(
    multiRootViolations,
    [],
    `所有路由页面组件必须仅含单一元素根节点（禁止顶层注释、并列弹窗或顶层 v-if，否则会触发 <Transition mode="out-in"> 切页白屏），违规页面：${multiRootViolations.join(', ')}`
  );

  const vitePluginsSrc = fs.readFileSync(path.join(rootDir, 'build/plugins/index.ts'), 'utf8');
  assert.ok(
    /comments\s*:\s*false/.test(vitePluginsSrc),
    'build/plugins/index.ts 的 vue() 插件必须启用 compilerOptions.comments = false，防止开发期顶层注释产生 _Fragment'
  );
  const globalContentSrc = fs.readFileSync(path.join(rootDir, 'src/layouts/modules/global-content/index.vue'), 'utf8');
  assert.ok(
    /<Transition[\s\S]*?v-if="appStore\.reloadFlag"/.test(globalContentSrc),
    'GlobalContent 必须将 v-if="appStore.reloadFlag" 置于 <Transition> 外层，确保页内刷新可重建过渡状态机'
  );
}

// 18. 大字段转存对象存储（LobToOss）前端类型嗅探与算子注册守卫
{
  const intConstSrc = fs.readFileSync(path.join(rootDir, 'src/views/integration/components/int-constants.ts'), 'utf8');
  const intConst = transpileAndRun(intConstSrc);
  assert.equal(intConst.isLikelyLobType('BYTEA'), true);
  assert.equal(intConst.isLikelyLobType('LONGBLOB'), true);
  assert.equal(intConst.isLikelyLobType('CLOB'), true);
  assert.equal(intConst.isLikelyLobType('VARBINARY(4096)'), true);
  assert.equal(intConst.isLikelyLobType('LONGTEXT'), true);
  assert.equal(intConst.isLikelyLobType('VARCHAR(255)'), false);
  assert.equal(intConst.isLikelyLobType('BIGINT'), false);
  assert.equal(intConst.isLikelyLobType('TIMESTAMP'), false);

  const allOps = intConst.SEATUNNEL_OPERATOR_GROUPS.flatMap(g => g.items);
  const lobOp = allOps.find(op => op.type === 'LobToOss');
  assert.ok(lobOp, 'SEATUNNEL_OPERATOR_GROUPS 必须包含 LobToOss 算子');
  assert.equal(lobOp.defaultConfig.linkFormat, 'OSS_URI');
  assert.equal(lobOp.defaultConfig.keyStrategy, 'CAS_HASH');
  assert.equal(lobOp.defaultConfig.toastUnchangedPolicy, 'KEEP_NULL');
}

// 19. 可自定义公共管理列冲突预演引擎 + 接入中心极简重构不变量守卫
{
  const intConstSrc = fs.readFileSync(path.join(rootDir, 'src/views/integration/components/int-constants.ts'), 'utf8');
  const intConst = transpileAndRun(intConstSrc);
  const allOps = intConst.SEATUNNEL_OPERATOR_GROUPS.flatMap(g => g.items);
  const pubOp = allOps.find(op => op.type === 'PublicColumns');
  assert.ok(pubOp, 'SEATUNNEL_OPERATOR_GROUPS 必须注册 PublicColumns 算子');
  assert.equal(pubOp.defaultConfig.defaultConflictPolicy, 'RENAME_MANAGED');

  // 19a. 源表含 bz 与 ts_bz 双重碰撞：自动级联避让为 ts_bz_2（采用与后端 PublicColumnRule 一致的 columnName 字段）
  const resCascade = intConst.resolvePublicColumnConflicts(['id', 'bz', 'ts_bz'], {
    enabled: true,
    defaultConflictPolicy: 'RENAME_MANAGED',
    conflictRenamePrefix: 'ts_',
    columns: [
      { columnName: 'zjlid', dataType: 'VARCHAR(128)', valueMode: 'PK_HASH', enabled: true },
      { columnName: 'bz', dataType: 'VARCHAR(128)', valueMode: 'CONST', constValue: 'ops', enabled: true }
    ]
  });
  assert.equal(resCascade.conflictCount, 1);
  assert.equal(resCascade.errors.length, 0);
  const bzEntry = resCascade.entries.find(e => e.ruleName === 'bz');
  assert.equal(bzEntry.action, 'RENAME_MANAGED');
  assert.equal(bzEntry.finalName, 'ts_bz_2', '源表已同时存在 bz 与 ts_bz 时必须自动级联避让为 ts_bz_2');

  // 19b. 单列覆写 KEEP_SOURCE / OVERWRITE_SOURCE / FAIL_FAST 均精确生效
  const resPerCol = intConst.resolvePublicColumnConflicts(['id', 'bz', 'cjd', 'sjmgjb'], {
    enabled: true,
    defaultConflictPolicy: 'RENAME_MANAGED',
    conflictRenamePrefix: 'ts_',
    columns: [
      { columnName: 'bz', dataType: 'VARCHAR(128)', valueMode: 'CONST', conflictPolicy: 'KEEP_SOURCE', enabled: true },
      {
        columnName: 'cjd',
        dataType: 'VARCHAR(16)',
        valueMode: 'CONST',
        conflictPolicy: 'OVERWRITE_SOURCE',
        enabled: true
      },
      { columnName: 'sjmgjb', dataType: 'VARCHAR(16)', valueMode: 'CONST', conflictPolicy: 'FAIL_FAST', enabled: true }
    ]
  });
  assert.equal(resPerCol.entries.find(e => e.ruleName === 'bz').action, 'KEEP_SOURCE');
  assert.equal(resPerCol.entries.find(e => e.ruleName === 'cjd').action, 'OVERWRITE_SOURCE');
  assert.equal(resPerCol.entries.find(e => e.ruleName === 'sjmgjb').action, 'FAIL_FAST');
  assert.equal(resPerCol.errors.length, 1, 'FAIL_FAST 同名冲突必须产生 1 条阻断错误');

  // 19c. 接入列表页与工作台重构不变量（前后端契约 columnName 对齐、VueFlow 深色覆盖、公共列组件集成、零裸标准号）
  const jobsSrc = fs.readFileSync(path.join(rootDir, 'src/views/integration/jobs/index.vue'), 'utf8');
  const canvasSrc = fs.readFileSync(path.join(rootDir, 'src/views/integration/canvas/index.vue'), 'utf8');
  const pubEdSrc = fs.readFileSync(
    path.join(rootDir, 'src/views/integration/components/public-columns-editor.vue'),
    'utf8'
  );
  const pubTplSrc = fs.readFileSync(
    path.join(rootDir, 'src/views/integration/components/public-column-template-modal.vue'),
    'utf8'
  );
  assert.ok(
    pubEdSrc.includes('col.columnName') && !pubEdSrc.includes('col.name'),
    'public-columns-editor.vue 必须绑定后端规范字段 col.columnName，禁止回归 col.name 导致模板列名反显为空'
  );
  assert.ok(jobsSrc.includes('PublicColumnTemplateModal'), 'jobs/index.vue 必须集成公共管理列模板治理弹窗');
  assert.ok(
    canvasSrc.includes('PublicColumnsEditor') &&
      canvasSrc.includes('StudioFinalSchemaPreview') &&
      canvasSrc.includes('StudioScheduleCard') &&
      canvasSrc.includes('.ts-studio-shell.is-dark :deep(.vue-flow__controls)') &&
      canvasSrc.includes('.ts-studio-shell.is-dark :deep(.vue-flow__minimap)'),
    'canvas/index.vue 必须集成四步专注流核心组件并覆盖深色模式 VueFlow Controls/MiniMap 样式'
  );
  assert.equal(
    /\bv-html\s*=|:global\(\.dark\)|GA\/DSJ|GADSJ/i.test(pubEdSrc + pubTplSrc),
    false,
    '公共管理列编辑器与模板弹窗严禁使用 v-html、:global(.dark) 或暴露裸标准编号'
  );
}

// 20. 接入总览去重瘦身守卫（禁回潮 Uptime 墙与 9 宫格装饰条，验证通道折叠与同因对账告警去重）
{
  const intOverviewSrc = fs.readFileSync(path.join(rootDir, 'src/views/integration/overview/index.vue'), 'utf8');
  const intTrendSrc = fs.readFileSync(
    path.join(rootDir, 'src/views/integration/components/overview-trend-chart.vue'),
    'utf8'
  );
  assert.equal(
    fs.existsSync(path.join(rootDir, 'src/views/integration/components/overview-uptime-bars.vue')),
    false,
    '已裁撤的冗余组件 overview-uptime-bars.vue 禁止回归'
  );
  assert.equal(
    intOverviewSrc.includes('OverviewUptimeBars') || intOverviewSrc.includes('pipelineNodes'),
    false,
    '接入总览禁止回归重复的引擎/数据源通道 Uptime 墙与 9 宫格装饰条'
  );
  assert.equal(intTrendSrc.includes('探活延迟'), false, '接入总览趋势图应聚焦入库增量与积压量，不再混入通道探活延迟');

  const attentionSrc = fs.readFileSync(
    path.join(rootDir, 'src/views/integration/overview/overview-attention.ts'),
    'utf8'
  );
  const attentionMod = transpileAndRun(attentionSrc);
  const compactRes = attentionMod.compactOverviewAttentionItems(
    [
      {
        id: 'ch:1',
        severity: 'P0',
        category: 'CHANNEL_DOWN',
        badge: '通道断连',
        targetName: '执法办案系统库',
        metricFact: '连败 10 次',
        actionType: 'PROBE_NOW'
      },
      {
        id: 'ch:2',
        severity: 'P0',
        category: 'CHANNEL_DOWN',
        badge: '通道断连',
        targetName: '情报线索研判库',
        metricFact: '连败 10 次',
        actionType: 'PROBE_NOW'
      },
      {
        id: 'bill:101',
        severity: 'P1',
        category: 'RECONCILE_FAILED',
        badge: '对账差异',
        targetName: 'DZT-001',
        metricFact: 'Δ +300 条',
        actionType: 'RESEND_BILL',
        jobId: 88
      },
      {
        id: 'alert:201',
        severity: 'P1',
        category: 'ALERT_OPEN',
        badge: '运维告警',
        targetName: '数据对账失败 · sqxx接入',
        metricFact: 'CRITICAL',
        actionType: 'RESOLVE_ALERT',
        jobId: 88
      },
      {
        id: 'gate:301',
        severity: 'P0',
        category: 'SCHEMA_GATE',
        badge: '结构门禁',
        targetName: 'hcqq',
        metricFact: '已阻断',
        actionType: 'OPEN_GATE',
        jobId: 99
      }
    ],
    5
  );
  assert.equal(compactRes.collapsedChannelCount, 2, '多条通道断连必须折叠统计');
  assert.equal(compactRes.dedupedAlertCount, 1, '与对账差异同 jobId 的重复对账运维告警必须去重');
  assert.deepEqual(
    JSON.parse(JSON.stringify(compactRes.items.map(i => i.category))),
    ['SCHEMA_GATE', 'RECONCILE_FAILED', 'CHANNEL_SUMMARY'],
    '业务异常（结构门禁 > 对账差异）必须排在折叠后的源通道汇总之前'
  );
}

// 21. 数据处理中心智能标准数据项（限定词+数据元）自动决策与异常优先交互守卫
{
  const step2Src = fs.readFileSync(
    path.join(rootDir, 'src/views/processing/wizard/modules/step2-data-align.vue'),
    'utf8'
  );
  const capsulesSrc = fs.readFileSync(
    path.join(rootDir, 'src/views/processing/wizard/components/align-evidence-capsules.vue'),
    'utf8'
  );
  const composerSrc = fs.readFileSync(
    path.join(rootDir, 'src/views/processing/wizard/components/align-dataitem-composer.vue'),
    'utf8'
  );
  assert.equal(
    step2Src.includes('采纳高置信') || step2Src.includes('batchAdoptHighConfidence'),
    false,
    'step2-data-align.vue 已升级为自动成项 + 异常优先决策模式，禁止回归手工点击「采纳高置信」按钮'
  );
  assert.ok(
    step2Src.includes('AlignEvidenceCapsules') &&
      step2Src.includes('AlignDataitemComposer') &&
      step2Src.includes('fetchSubmitProcAlignFeedback') &&
      step2Src.includes('AUTO_DECIDED') &&
      step2Src.includes('SOFT_REVIEW') &&
      step2Src.includes('NEED_CONFIRM'),
    'step2-data-align.vue 必须集成证据胶囊、复合数据项组装器、三层自动决策与实时反馈回流'
  );
  assert.equal(
    /\bv-html\s*=|:global\(\.dark\)|GA\/T\s*\d+|GA\/DSJ|GADSJ/i.test(step2Src + capsulesSrc + composerSrc),
    false,
    '智能成项页面与子组件严禁使用 v-html、:global(.dark) 或暴露裸标准编号'
  );
}

// 22. 数据处理中心 Apple HIG 视觉、WCAG 对比度、双主题 SQL 与业务文案净化守卫
{
  const procRoot = path.join(rootDir, 'src/views/processing');
  const walkVueFiles = dir => {
    const out = [];
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) out.push(...walkVueFiles(full));
      else if (entry.name.endsWith('.vue')) out.push(full);
    }
    return out;
  };
  const procVueFiles = walkVueFiles(procRoot);
  assert.ok(procVueFiles.length >= 22, '数据处理中心应包含拆分后的完整工作台组件集');

  const visualBanRe =
    /text-slate-400|text-neutral-400|dark:text-neutral-500|dark:bg-neutral-950|bg-slate-900|icon-mdi-|rgb\(15 23 42\)|⚡|🛡️|⚠/;
  for (const filePath of procVueFiles) {
    const rel = path.relative(rootDir, filePath).replace(/\\/g, '/');
    const src = fs.readFileSync(filePath, 'utf8');
    assert.equal(
      visualBanRe.test(src),
      false,
      `${rel} 禁止回潮低对比度类名、暗色反转 bg-neutral-950、硬编码黑底 bg-slate-900、混系 icon-mdi 或原始 Emoji`
    );
    const tplMatch = src.match(/<template>([\s\S]*?)<\/template>/);
    if (tplMatch) {
      const tplWithoutComments = tplMatch[1].replace(/<!--[\s\S]*?-->/g, '');
      assert.equal(
        /Apache Doris|Doris\s*标准|目标\s*Doris|Doris\s*SQL|Doris\s*存储|Doris\s*类型|Doris\s*数据源|Doris\s*数据库/.test(
          tplWithoutComments
        ),
        false,
        `${rel} 界面模板禁止直接暴露底层引擎品牌词 Doris，应使用直观业务中文`
      );
    }
  }

  const fusionMain = fs.readFileSync(path.join(procRoot, 'fusion/index.vue'), 'utf8');
  assert.ok(
    fusionMain.includes('FusionHeaderBar') &&
      fusionMain.includes('FusionCanvasToolbar') &&
      fusionMain.includes('FusionMatrixGrid'),
    'fusion/index.vue 必须保持模块化拆分（HeaderBar / CanvasToolbar / MatrixGrid）'
  );
  assert.ok(
    fs.existsSync(path.join(procRoot, 'components/proc-sql-viewer.vue')) &&
      fs.existsSync(path.join(procRoot, 'styles/processing-studio.css')) &&
      fs.existsSync(path.join(procRoot, 'utils/proc-copy.ts')),
    '数据处理中心共享精炼底座文件（proc-sql-viewer / processing-studio.css / proc-copy.ts）必须齐全'
  );
}

// 23. Step 2 行内直显直搜标准库 + 双层空值率与一键不对标 + 全处理中心专业术语纯净度守卫
{
  const procRoot = path.join(rootDir, 'src/views/processing');
  const step2Src = fs.readFileSync(path.join(procRoot, 'wizard/modules/step2-data-align.vue'), 'utf8');
  const pickerPath = path.join(procRoot, 'wizard/components/std-inline-picker-popover.vue');
  const dockPath = path.join(procRoot, 'wizard/components/std-catalog-dock-panel.vue');
  const searchPath = path.join(procRoot, 'wizard/components/use-standard-catalog-search.ts');

  assert.ok(
    fs.existsSync(pickerPath) && fs.existsSync(dockPath) && fs.existsSync(searchPath),
    'Step 2 必须具备单实例共享虚拟检索浮层、右侧标准库速查栏与五维本地检索引擎'
  );
  assert.ok(
    step2Src.includes('StdInlinePickerPopover') &&
      step2Src.includes('StdCatalogDockPanel') &&
      step2Src.includes('fetchPreviewTableSample') &&
      step2Src.includes('batchExcludeByNullThreshold') &&
      step2Src.includes('batchConfirmAllSoftReview') &&
      step2Src.includes('sanitizeAlignReason'),
    'step2-data-align.vue 必须串联行内检索浮层、右侧标准库速查、实时抽样空值率兜底、高空值批量不对标与批量确认待复核'
  );

  // 校验单实例浮层与速查栏使用虚拟滚动且严禁 v-html / :global(.dark) / 裸标准号
  const pickerSrc = fs.readFileSync(pickerPath, 'utf8');
  const dockSrc = fs.readFileSync(dockPath, 'utf8');
  assert.ok(
    pickerSrc.includes('NVirtualList') && dockSrc.includes('NVirtualList'),
    '标准库选择器与速查栏必须采用 NVirtualList 虚拟滚动支撑 1,500+ 数据元零卡顿检索'
  );
  assert.equal(
    /\bv-html\s*=|:global\(\.dark\)|GA\/T\s*\d+|GA\/DSJ|GADSJ/i.test(pickerSrc + dockSrc),
    false,
    '标准库选择器与速查栏严禁使用 v-html、:global(.dark) 或暴露裸标准号'
  );

  // 全数据处理中心模板文案纯净度守卫（禁止生硬英译、算法黑话与研发迁移注记回潮）
  const walkVueFiles = dir => {
    const out = [];
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) out.push(...walkVueFiles(full));
      else if (entry.name.endsWith('.vue')) out.push(full);
    }
    return out;
  };
  const jargonBanRe =
    /智能标准成项|全部自动成项|重新智能成项|弱复核已落定|弱复核|自动落定|精炼阶段|客户源字典|字段级黄金记录|历史示范任务清洗修复|合规门禁就绪|已接入贴源表|数据采集手段|存储保存期限|预期更新频率|公共管理列|伴生列|写时合并加速|一键演进表结构|脏数据熔断|守恒平账|守恒统计|代码翻译率|行业语义词林|生效群体共识|首推采纳|上级锚点表|去防膨胀|沙盒试算|手工覆写生效中/;

  for (const filePath of walkVueFiles(procRoot)) {
    const rel = path.relative(rootDir, filePath).replace(/\\/g, '/');
    const src = fs.readFileSync(filePath, 'utf8');
    // 剥离 HTML 注释与 JS 注释后再检查用户可见文案
    const tplMatch = src.match(/<template>([\s\S]*?)<\/template>/);
    const tplClean = tplMatch ? tplMatch[1].replace(/<!--[\s\S]*?-->/g, '') : '';
    const scriptMatch = src.match(/<script[^>]*>([\s\S]*?)<\/script>/);
    const scriptClean = scriptMatch
      ? scriptMatch[1].replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1')
      : '';
    const combined = `${tplClean}\n${scriptClean}`;
    const hit = combined.match(jargonBanRe);
    assert.equal(
      hit,
      null,
      `${rel} 界面或脚本字符串中检测到禁用的生硬/机翻术语「${hit?.[0] || ''}」，请改用规范公安治理术语`
    );
  }

  // 运行时行为单测：验证五维检索引擎、双层抽样空值率计算与遗留文案清洗函数
  const { transformSync } = await import('esbuild');
  const loadTsExports = async relPath => {
    const abs = path.join(rootDir, relPath);
    const tsCode = fs.readFileSync(abs, 'utf8');
    const jsCode = transformSync(tsCode, { loader: 'ts', format: 'esm' }).code;
    const dataUrl = `data:text/javascript;base64,${Buffer.from(jsCode, 'utf8').toString('base64')}`;
    return import(dataUrl);
  };

  const searchMod = await loadTsExports('src/views/processing/wizard/components/use-standard-catalog-search.ts');
  const copyMod = await loadTsExports('src/views/processing/utils/proc-copy.ts');

  const deIdx = searchMod.buildDeIndex([
    {
      deId: '1',
      internalId: 'DE00001',
      cnName: '公民身份号码',
      cnPinyin: 'gongminshenfenhaoma',
      identifier: 'GMSFHM',
      synonyms: '身份证号,证件号',
      description: '公安机关赋予公民的唯一法定身份识别码',
      dataType: 'C',
      dataFormat: 'c18',
      refCount: 98
    },
    {
      deId: '2',
      internalId: 'DE00002',
      cnName: '住宿日期',
      cnPinyin: 'zhusuriqi',
      identifier: 'ZSRQ',
      synonyms: '入住时间',
      description: '旅客办理入住登记的日期',
      dataType: 'D',
      dataFormat: 'd8',
      refCount: 15
    }
  ]);
  assert.equal(searchMod.searchDataElements(deIdx, 'gmsfhm')[0].idStr, '1', '应支持拼音首字母标识符精确置顶');
  assert.equal(searchMod.searchDataElements(deIdx, '身份证号')[0].idStr, '1', '应支持同义词命中');
  assert.equal(searchMod.searchDataElements(deIdx, '法定身份识别码')[0].idStr, '1', '应支持业务定义全文命中');
  assert.equal(searchMod.searchDataElements(deIdx, '', 'TIME').length, 1, '分类胶囊 TIME 应精准筛出日期时间类数据元');

  const sampleStats = searchMod.computeSampleColumnStats({
    tableId: '10',
    tableName: 'ods_test',
    limit: 50,
    returnedRows: 4,
    maskedColumnCount: 1,
    durationMs: 25,
    columns: [{ columnName: 'bz_empty' }, { columnName: 'xm' }],
    rows: [
      { bz_empty: null, xm: '张*' },
      { bz_empty: '   ', xm: '李*' },
      { bz_empty: '', xm: '张*' },
      { bz_empty: null, xm: null }
    ]
  });
  assert.equal(sampleStats.bz_empty.effectiveNullRate, 100, 'NULL + 空格 + 空串合并空值率应为 100%');
  assert.equal(sampleStats.xm.effectiveNullRate, 25, '4 行中 1 行空值应算出 25% 空值率');
  assert.deepEqual(sampleStats.xm.sampleValues, ['张*', '李*'], '应按频次降序提取脱敏样例');

  const qFromSample = searchMod.resolveEffectiveColumnQuality(null, sampleStats.xm);
  assert.equal(qFromSample.source, 'SAMPLE', '无持久化探查时应自动回退到即时抽样');
  const qFromProfile = searchMod.resolveEffectiveColumnQuality(
    {
      dataDate: '2026-12-28',
      scannedRows: 1000,
      nullRate: 12.5,
      blankRate: 7.5,
      topNValues: [{ value: '王*', count: 50, ratio: 5 }]
    },
    sampleStats.xm
  );
  assert.equal(qFromProfile.source, 'PROFILE', '存在全量探查时必须优先采用全量探查口径');
  assert.equal(qFromProfile.effectiveNullRate, 20, '全量探查综合空值率应等于互斥的 nullRate + blankRate');

  assert.equal(
    copyMod.sanitizeAlignReason('历史示范任务清洗修复：lgdr_id 对齐信息主键编号'),
    '',
    'sanitizeAlignReason 必须彻底静音历史演示迁移注记与同义反复套话'
  );
  assert.equal(
    copyMod.sanitizeAlignReason('已完成标准映射（lgdr_id 对齐信息主键编号）'),
    '',
    'sanitizeAlignReason 必须静音无信息量的“已完成标准映射”套话'
  );
  assert.equal(
    copyMod.sanitizeAlignReason('警务语义词林同义/近义识别命中[SEM_MOBILE]'),
    '字段名称命中业务同义词库',
    'sanitizeAlignReason 必须清除内部语义簇编码与词林字样并保留有效业务依据'
  );
  assert.ok(
    step2Src.includes("title: '数据元'") &&
      step2Src.includes("title: '限定词'") &&
      step2Src.includes("title: '标准数据项'"),
    'Step 2 对标主表必须将「数据元」「限定词」「标准数据项」拆分为三列独立展示'
  );
}

// ---------- 24. 单表标准化与多表融合分离 + 同步联动依赖编排守卫 ----------
{
  const stdTasksSrc = fs.readFileSync(path.join(rootDir, 'src/views/processing/tasks/index.vue'), 'utf8');
  const fusionTasksSrc = fs.readFileSync(path.join(rootDir, 'src/views/processing/fusion-tasks/index.vue'), 'utf8');
  const fusionStudioSrc = fs.readFileSync(path.join(rootDir, 'src/views/processing/fusion/index.vue'), 'utf8');
  const step4Src = fs.readFileSync(
    path.join(rootDir, 'src/views/processing/wizard/modules/step4-sql-schedule.vue'),
    'utf8'
  );
  const intJobsSrc = fs.readFileSync(path.join(rootDir, 'src/views/integration/jobs/index.vue'), 'utf8');
  const opsMonSrc = fs.readFileSync(
    path.join(rootDir, 'src/views/governance/overview/modules/ops-monitor-tab.vue'),
    'utf8'
  );

  assert.ok(
    stdTasksSrc.includes("taskMode: 'SINGLE_STD'") &&
      stdTasksSrc.includes('StdMirrorTreePanel') &&
      stdTasksSrc.includes('StdUnstandardizedTab') &&
      stdTasksSrc.includes('ProcTaskInspectorDrawer') &&
      stdTasksSrc.includes('route.query.taskId'),
    '单表标准化页必须锁定 SINGLE_STD、具备同步镜像目录树、待标准化贴源表页签、1跳依赖速览抽屉与 taskId 深链支持'
  );
  assert.ok(
    fusionTasksSrc.includes("taskMode: 'FUSION_MATRIX'") &&
      fusionTasksSrc.includes('fetchGetProcFusionOrgTree') &&
      fusionTasksSrc.includes('ProcTaskInspectorDrawer'),
    '多表融合独立列表页必须锁定 FUSION_MATRIX、具备目标数据组织分层树与速览抽屉'
  );
  assert.ok(
    fusionStudioSrc.includes("'/processing/fusion-tasks'") && fusionStudioSrc.includes('useAppStore'),
    '多表融合矩阵工作台必须回退至 /processing/fusion-tasks 且挂载时自动收窄全局侧栏'
  );
  assert.ok(
    step4Src.includes('UPSTREAM_EVENT') && step4Src.includes('WATERMARK_MICRO_BATCH'),
    '标准化向导第 4 步必须支持随同步自动触发与实时水位微批触发配置'
  );
  assert.ok(
    intJobsSrc.includes('downstreamStdCount') && intJobsSrc.includes('/processing/tasks'),
    '同步任务速览抽屉必须透出下游单表标准化衔接状态与直达入口'
  );
  assert.equal(
    opsMonSrc.includes("'/processing/jobs'"),
    false,
    'governance/overview/modules/ops-monitor-tab.vue 禁止回归历史死链 /processing/jobs'
  );
}

// ---------- 25. 主题库按标准要素反查源表与大规模 DAG 编排守卫 ----------
{
  const discoverySrc = fs.readFileSync(
    path.join(rootDir, 'src/views/processing/fusion/modules/theme-element-discovery-drawer.vue'),
    'utf8'
  );
  const dagCanvasSrc = fs.readFileSync(
    path.join(rootDir, 'src/views/processing/fusion/modules/fusion-dag-canvas.vue'),
    'utf8'
  );
  const fusionIdxSrc = fs.readFileSync(path.join(rootDir, 'src/views/processing/fusion/index.vue'), 'utf8');
  const fusionTasksSrc = fs.readFileSync(path.join(rootDir, 'src/views/processing/fusion-tasks/index.vue'), 'utf8');
  const sseMsgSrc = fs.readFileSync(path.join(rootDir, 'src/utils/sse-message.ts'), 'utf8');

  assert.ok(
    discoverySrc.includes('fetchDiscoverThemeSources') &&
      discoverySrc.includes('fetchAutoGenerateThemeFusion') &&
      discoverySrc.includes('excludeInternalOfficerRoles') &&
      discoverySrc.includes('expandEquivalenceFamily'),
    'theme-element-discovery-drawer.vue 必须具备要素反查、等价展开、内部办案角色隔离与一键生成主题 DAG 能力'
  );
  assert.ok(
    dagCanvasSrc.includes('GRID_BUS') &&
      dagCanvasSrc.includes('GROUP_COLLAPSE') &&
      dagCanvasSrc.includes('RETRY_FAILED') &&
      dagCanvasSrc.includes('tianshu:theme-dag-event') &&
      dagCanvasSrc.includes('maxParallelBranches') &&
      dagCanvasSrc.includes('maxPerDatasource'),
    'fusion-dag-canvas.vue 必须具备网格总线/按域折叠排版、动态双级并发池配置、仅重跑失败与 SSE 实时节点推送'
  );
  assert.ok(
    fusionIdxSrc.includes('FusionDagCanvas') &&
      fusionIdxSrc.includes('ThemeElementDiscoveryDrawer') &&
      fusionTasksSrc.includes('ThemeElementDiscoveryDrawer'),
    '多表融合工作台与列表页必须完整挂载要素发现抽屉与大规模 DAG 画布'
  );
  assert.ok(sseMsgSrc.includes('proc_theme_dag'), 'sse-message.ts 必须注册 proc_theme_dag 遥测主题');
  assert.equal(
    /GA\/DSJ|GA\/T\s*\d+/i.test(discoverySrc + dagCanvasSrc),
    false,
    '主题要素发现与 DAG 画布界面文案严禁暴露 GA/DSJ 或 GA/T 标准编号'
  );
}

process.stdout.write(
  '天枢前端核心不变量回归测试全部通过（OPS 视角与跨域权限 + 算子词典 + 同步任务 PUBLISHED 运行白名单 + 服务页文案 + 深色对比度 + RBAC 政法安全脱敏与互斥 + 数据目录 ABAC + 数据服务 ABAC + 数据质量 ABAC 与文案合规 + 接入对账运维收口守卫 + 数据处理与元数据血缘全局清零守卫 + P1 治理全景/首页/分类分级/生命周期/工单收口守卫 + Phase 1/2/3/4 智能数据工作台守卫 + 全站路由单根节点防切页白屏守卫 + 大字段转存对象存储守卫 + 公共管理列与工作台重构守卫 + 接入总览去重瘦身守卫 + 智能标准数据项自动决策守卫 + 数据处理中心精炼工作室视觉与文案守卫 + Step2 行内直搜/空值率/全模块专业术语纯净度守卫 + 单表标准化与多表融合分离及同步依赖编排守卫 + 主题要素反查与大规模DAG编排守卫）\n'
);
