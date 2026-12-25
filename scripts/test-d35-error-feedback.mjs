import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import vm from 'node:vm';
import ts from 'typescript';
import { AxiosError } from 'axios';

const rootDir = process.cwd();
const sharedPath = path.join(rootDir, 'src/service/request/shared.ts');
const sharedSource = fs.readFileSync(sharedPath, 'utf8');

// 将真实 shared.ts 剥离业务 store/storage 依赖后转译执行，直接测真实导出函数
const strippedSource = sharedSource
  .replace(/^import .*$/gm, '')
  .replace(/export function getAuthorization[\s\S]*?^}\s*$/m, '')
  .replace(/\/\*\* refresh token \*\/[\s\S]*?^export async function handleExpiredRequest[\s\S]*?^}\s*$/m, '');

const transpiled = ts.transpileModule(strippedSource, {
  compilerOptions: {
    module: ts.ModuleKind.CommonJS,
    target: ts.ScriptTarget.ES2022
  }
}).outputText;

const toastCalls = [];
const sandboxWindow = {
  $message: {
    error(msg, options) {
      toastCalls.push({ msg, options });
    }
  }
};

const moduleObj = { exports: {} };
const context = vm.createContext({
  exports: moduleObj.exports,
  module: moduleObj,
  window: sandboxWindow,
  setTimeout,
  clearTimeout
});
vm.runInContext(transpiled, context);

const { extractRequestErrorMessage, isRequestErrorNotified, markRequestErrorNotified, showErrorMsg } =
  moduleObj.exports;

// 1. 后端返回 HTTP 200 + code=500/400 的 AxiosError，必须提取精确后端 msg，而非通用 the backend request error
const dagErr = new AxiosError(
  'the backend request error',
  'BACKEND_ERROR',
  {},
  {},
  {
    status: 200,
    data: {
      code: 400,
      msg: 'DAG 校验未通过，禁止发布：画布中至少需要配置一个 Source 和一个 Sink 节点',
      data: null
    }
  }
);
assert.equal(
  extractRequestErrorMessage(dagErr, '默认兜底文案'),
  'DAG 校验未通过，禁止发布：画布中至少需要配置一个 Source 和一个 Sink 节点'
);

// 2. response.data 为 JSON 字符串时同样可解析出 msg
const stringBodyErr = new AxiosError(
  'the backend request error',
  'BACKEND_ERROR',
  {},
  {},
  {
    status: 200,
    data: JSON.stringify({ code: 500, msg: '定时调度引擎不可达', data: null })
  }
);
assert.equal(extractRequestErrorMessage(stringBodyErr, '默认兜底文案'), '定时调度引擎不可达');

// 3. 仅有 generic AxiosError('the backend request error') 且无 response.data.msg 时必须回落业务兜底文案
const genericErr = new AxiosError('the backend request error', 'BACKEND_ERROR', {}, {}, { status: 200, data: {} });
assert.equal(extractRequestErrorMessage(genericErr, '同步任务发布失败，请检查配置'), '同步任务发布失败，请检查配置');

// 4. showErrorMsg + markRequestErrorNotified 闭环：正常弹出返回 true 并防重复 toast
const state = { errMsgStack: [], refreshTokenPromise: null };
assert.equal(isRequestErrorNotified(dagErr), false);
const shown1 = showErrorMsg(state, extractRequestErrorMessage(dagErr), { duration: 5000, closable: true });
assert.equal(shown1, true);
assert.equal(toastCalls.length, 1);
assert.equal(toastCalls[0].msg, 'DAG 校验未通过，禁止发布：画布中至少需要配置一个 Source 和一个 Sink 节点');
markRequestErrorNotified(dagErr);
assert.equal(isRequestErrorNotified(dagErr), true);

// 5. 当全局 window.$message 缺失时，showErrorMsg 返回 false，调用方可感知并走弹窗内联提示 + 兜底
sandboxWindow.$message = undefined;
const unnotifiedErr = new AxiosError(
  'the backend request error',
  'BACKEND_ERROR',
  {},
  {},
  { status: 200, data: { code: 500, msg: '测试离线错误' } }
);
const shownWithoutProvider = showErrorMsg(state, '测试离线错误');
assert.equal(shownWithoutProvider, false);
assert.equal(isRequestErrorNotified(unnotifiedErr), false);

// 6. 契约回归检查：列表页与工作台发布弹窗均具备持久内联 NAlert 与兜底错误分支
for (const rel of ['src/views/integration/jobs/index.vue', 'src/views/integration/canvas/index.vue']) {
  const vueSrc = fs.readFileSync(path.join(rootDir, rel), 'utf8');
  assert.ok(vueSrc.includes('publishErrorMsg'), `${rel} 必须维护 publishErrorMsg 状态`);
  assert.ok(vueSrc.includes('extractRequestErrorMessage'), `${rel} 必须使用 extractRequestErrorMessage 提取失败原因`);
  assert.ok(vueSrc.includes('isRequestErrorNotified'), `${rel} 必须校验全局提示状态防止静默失败或重复 toast`);
  assert.ok(vueSrc.includes('<NAlert') && vueSrc.includes('type="error"'), `${rel} 发布弹窗必须渲染持久内联错误告警`);
}

process.stdout.write('D-35 发布失败错误提取、防重标记与双弹窗内联告警回归校验全部通过（6/6 断言）\n');
