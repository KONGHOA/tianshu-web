# AGENTS.md — 天枢 (TianShu) 前端开发与 UI/UX 规约

> 适用于 `tianshu-web` 前端仓库。工作区公共契约、Git 协作与合规红线见上级 `../AGENTS.md`。
> 严格类型标志、31 项 `oxlint` 规则、`PascalCase` 组件标签、格式化、`scoped` 下 `:global(.dark)`、`v-html`、UI 标准编号泄漏、雪花 ID 与死权限码均已下沉为机器门禁，以命令行校验为准。

## 1. 技术栈与目录边界

- **核心栈**：Vue `3.5.34` · TypeScript `6.0.3`（`strict` + `noUnusedParameters` + `noImplicitReturns` + `noFallthroughCasesInSwitch` + `noImplicitOverride`）· Vite `8.0.12` · Naive UI `2.44.1` · Pinia `3.0.4` · Vue Router `5.0.7`（`@elegant-router/vue`）· UnoCSS `66.6.8`（`presetWind3({ dark: 'class' })`）· ECharts `6.0.0` · `@sa/axios` · dayjs `1.11.20`。
- **环境要求**：Node `>= 20.19.0`，pnpm `>= 10.5.0`。

```text
src/
  ├── views/<module>/<resource>/  → 业务页面 (index.vue + modules/*-search.vue + modules/*-operate-drawer.vue)
  ├── service/api/<module>/       → 按模块拆分的接口请求函数 (fetchGet*/fetchCreate*/fetchUpdate*/fetchBatchDelete*)
  ├── service/request/            → createFlatRequest 封装（Token/Clientid/加解密/防重/过期弹窗）
  ├── typings/api/                → 环境声明 *.api.d.ts（declare namespace Api.<Module>）
  ├── components/                 → common/ | custom/ | advanced/
  ├── hooks/                      → common/ (table, echarts, form, router) | business/ (auth, dict, download)
  ├── store/modules/              → Pinia 状态（auth, app, theme, route, tab, dict）
  └── theme/                      → 设计令牌（settings.ts, vars.ts）
```

> **禁止手改自动生成文件**：`src/router/elegant/`、`src/typings/elegant-router.d.ts`、`src/typings/components.d.ts`；新增路由页面后执行 `pnpm gen-route`。

## 2. 自动化门禁与常用命令

```bash
pnpm dev          # 本地开发服务器（--mode dev，端口 9527）
pnpm typecheck    # vue-tsc 严格类型检查（零报错）
pnpm lint:check   # 只读校验：oxlint --deny-warnings && eslint --max-warnings=0 .（CI 阻断口径）
pnpm fmt:check    # 只读格式检查：oxfmt --check
pnpm guard        # 确定性业务守卫：scoped dark / GA标准号 / v-html / 雪花ID / 跨仓死权限码
pnpm lint         # 自动修复：oxlint --fix && eslint --fix .
pnpm fmt          # 自动格式化：oxfmt
pnpm build        # 生产构建（vite build --mode prod）
pnpm gen-route    # 刷新 @elegant-router/vue 路由声明
```

- 提交前至少确保 `pnpm typecheck`、`pnpm lint:check`、`pnpm fmt:check`、`pnpm guard` 与 `pnpm build` 退出码均为 `0`。

## 3. 核心编码与组件范式

- **文件与组件**：目录/文件 `kebab-case`，Composables `useXxx`；统一 `<script setup lang="ts">`（TSX 列渲染用 `lang="tsx"`）；页面组件写 `defineOptions({ name: 'PascalCaseName' })` 支持 KeepAlive；**每个路由页面 `.vue` 仅允许单根节点**（`vite-plugin-vue-transition-root-validator` 强制检查）。
- **API 消费**：`request` 返回扁平 `{ data, error }` 元组，调用后须判 `if (!error)` 再消费 `data`（勿重复弹错误 toast，也勿丢弃后端业务执行结果中的 `data.status`）。
- **标准 CRUD 页**：优先复用 `useNaivePaginatedTable` + `defaultTransform` + `useTableOperate` + `useAuth()` + `useDict()` + `<DictTag>` + `useDownload()`。
- **ECharts 图表**：通过 `useEcharts` 挂载，Option 构造函数显式标注返回类型 `: ECOption` 并响应 `useThemeStore().darkMode`；tooltip 自定义渲染必须对动态库值做 HTML 转义（防存储型 DOM XSS，D-23 教训）。

## 4. UI / UX 设计与视觉契约

- **Design Tokens**（`src/theme/settings.ts`）：主色 `#0E42D2`、成功 `#009A29`、警告 `#D25F00`、错误 `#CB2634`、基准圆角 `6px`。
  - 浅色：画布 `rgb(247, 250, 252)` / 卡片 `rgb(255, 255, 255)` / 正文 `rgb(31, 31, 31)`；
  - 深色：画布 `rgb(18, 18, 18)` / 卡片 `rgb(28, 28, 28)` / 正文 `rgb(224, 224, 224)`。
- **排版与布局**：`4px / 8px` 间距网格；指标卡、表格数字、时间戳加 `tabular-nums`；操作列主按钮 ≤ 3 个，超出收入下拉菜单；长表格页面须核验 1366×768 视口下末行与分页栏滚动可达（防 `overflow-hidden` 截断死区，D-30 教训）。
- **双主题一致性**：所有新页面/弹窗/SVG/图表须同时适配浅色与深色模式，对比度遵循 WCAG AA（`≥ 4.5:1`），勿写死 `#ffffff`/`#333333` 背景与文字色；深色样式使用 `:class="{ 'is-dark': themeStore.darkMode }"` 或 UnoCSS `dark:*`（禁止 `<style scoped>` 内写 `:global(.dark)`，已由 `pnpm guard` 卡死）。
- **交互四态与防错**：补齐 Loading / Empty / Error / Success 四态；高危操作配二次确认（`NPopconfirm` / `$dialog.warning`）；提交按钮绑定异步 `loading` 状态。
- **矢量资产**：Logo/插画/态势图优先纯代码 SVG，内联 `<defs>` ID 须使用 Vue 3.5 `useId()` 隔离。
