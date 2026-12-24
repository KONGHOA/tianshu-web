import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import vm from 'node:vm';
import ts from 'typescript';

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

process.stdout.write(
  '天枢前端核心不变量回归测试全部通过（OPS 视角与跨域权限 + 算子词典 + 同步任务 PUBLISHED 运行白名单 + 服务页文案守卫）\n'
);
