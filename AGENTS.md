# AGENTS.md — 天枢 (TianShu) 前端开发与 UI/UX 规约

> 适用于 `tianshu-web` 前端仓库。工作区公共接口契约、多人 Git 协作与安全品牌红线见上级 `../AGENTS.md`。

## 1. 技术栈与目录边界

- **核心栈**：Vue `3.5.34` · TypeScript `6.0.3`（`strict: true`）· Vite `8.0.12` · Naive UI `2.44.1` · Pinia `3.0.4` · Vue Router `5.0.7`（`@elegant-router/vue`）· UnoCSS `66.6.8`（`presetWind3({ dark: 'class' })`）· ECharts `6.0.0` · `@sa/axios` · dayjs `1.11.20`。
- **环境要求**：Node `>= 20.19.0`，pnpm `>= 10.5.0`。

```text
src/
  ├── views/<module>/<resource>/  → 业务页面 (index.vue + modules/*-search.vue + modules/*-operate-drawer.vue)
  ├── service/api/<module>/       → 按模块拆分的接口请求函数
  ├── service/request/            → createFlatRequest 封装（Token/Clientid/加解密/防重/过期弹窗）
  ├── typings/api/                → 环境声明 *.api.d.ts（declare namespace Api.<Module>）
  ├── components/                 → common/ (全局通用), custom/ (业务自定义), advanced/ (高阶表格等)
  ├── hooks/                      → common/ (table, echarts, form, router), business/ (auth, dict, download)
  ├── store/modules/              → Pinia 状态（auth, app, theme, route, tab, dict）
  ├── theme/                      → 设计令牌（settings.ts, vars.ts）
  └── assets/svg-icon/            → 纯矢量 SVG 图标与视觉资源
```

> **禁止手改自动生成文件**：`src/router/elegant/`、`src/typings/elegant-router.d.ts`、`src/typings/components.d.ts`。新增静态路由页面后执行 `pnpm gen-route` 自动刷新。

## 2. 自动化门禁与常用命令

```bash
pnpm dev          # 本地开发服务器（默认 --mode dev，端口 9527）
pnpm typecheck    # vue-tsc 全量类型检查（零报错要求）
pnpm lint         # oxlint --fix && eslint --fix .
pnpm fmt          # oxfmt 格式化（行宽 120 / 单引号 / 无尾逗号 / 单参箭头省括号）
pnpm build        # 生产构建（vite build --mode prod）
pnpm gen-route    # 刷新 @elegant-router/vue 路由声明
```

- **Git 提交钩子（`simple-git-hooks`）**：
  - `pre-commit`：`pnpm typecheck && pnpm lint && pnpm fmt && git diff --exit-code`（**务必先跑 `pnpm lint && pnpm fmt` 再 `git add`**，否则自动格式化导致 `git diff --exit-code` 失败）；
  - `commit-msg`：`pnpm sa git-commit-verify`（强校验 Conventional Commits）。

## 3. 前端编码规范与标准范式

### 3.1 命名与语法铁律

- **文件命名**：组件/模块/目录统一 `kebab-case`（如 `post-operate-drawer.vue`）；模板中使用组件标签统一 `PascalCase`（`icon-*` 图标除外，由 ESLint 检查）；Composables 统一 `useXxx`。
- **组件声明**：统一 `<script setup lang="ts">`（表格 TSX 列渲染使用 `lang="tsx"`）；页面组件必须写 `defineOptions({ name: 'PascalCaseName' })` 以支持 KeepAlive。
- **单根节点强制**：仓库启用 `vite-plugin-vue-transition-root-validator`，**每个路由页面 `.vue` 必须仅有一个根节点**，禁止多根节点 Fragment（否则路由过渡动画失效）。
- **TypeScript 严苛模式**：禁止随意使用 `any` 或 `@ts-ignore`；Props/Emits 使用纯类型声明 `defineProps<{ ... }>()`；主键/外键 ID 一律用 `CommonType.IdType`（防后端雪花 ID 精度丢失）。

### 3.2 API 与类型层范式

```ts
// src/typings/api/<module>.api.d.ts
declare namespace Api {
  namespace System {
    type Post = Common.CommonRecord<{ postId: CommonType.IdType; postCode: string; status: Common.EnableStatus }>;
    type PostList = Common.PaginatingQueryRecord<Post>;
  }
}

// src/service/api/<module>/<resource>.ts：命名 fetchGet*/fetchCreate*/fetchUpdate*/fetchBatchDelete*
export function fetchGetPostList(params?: Api.System.PostSearchParams) {
  return request<Api.System.PostList>({ url: '/system/post/list', method: 'get', params });
}
```

- `request` 为 `@sa/axios` `createFlatRequest` 实例，返回 `{ data, error }` 扁平对象；调用后始终判断 `if (!error)` 再消费 `data`，禁止忽略错误或重复弹出错误提示（拦截器已统一提示）。

### 3.3 标准 CRUD 页面与 ECharts 范式

- **列表页**：优先复用 `useNaivePaginatedTable` + `defaultTransform` + `useTableOperate` + `useAuth()`（`hasAuth('module:res:action')`）+ `useDict('dict_type')` + `<DictTag>` + `useDownload()`；查询条件放 `modules/*-search.vue`，新增/编辑抽屉放 `modules/*-operate-drawer.vue`。
- **ECharts 图表**：通过 `@/hooks/common/echarts` 的 `useEcharts` 挂载，**Option 构造函数必须显式声明返回类型 `: ECOption`**（防止字面量联合类型被拓宽触发 TS2322）；禁止引入未安装的 `echarts-wordcloud` 等重型插件。

## 4. UI / UX 设计与视觉规约

### 4.1 Design Tokens（设计令牌）

- **主题色系**（见 `src/theme/settings.ts`）：主色 `#0E42D2`（天枢蓝）、信息 `#0E42D2`、成功 `#009A29`、警告 `#D25F00`、错误 `#CB2634`、基准圆角 `6px`。
- **表面层级**：
  - 浅色模式：画布 `rgb(247, 250, 252)`、卡片 `rgb(255, 255, 255)`、正文 `rgb(31, 31, 31)`；
  - 深色模式：画布 `rgb(18, 18, 18)`、卡片 `rgb(28, 28, 28)`、正文 `rgb(224, 224, 224)`。
- **排版与布局**：间距遵循 `4px / 8px` 网格；所有统计指标、表格数字、时间戳**必须**添加 `tabular-nums`（等宽数字防刷新抖动）；列表操作列按钮不超过 3 个主动作，超出收纳进下拉菜单。

### 4.2 双主题一致性（Light + Dark 必验）

- 所有新页面、弹窗、自定义 SVG 与 ECharts 图表**必须同时适配浅色与深色模式**，正文与背景对比度遵循 WCAG AA（`≥ 4.5:1`）。
- **禁止**写死 `#ffffff` / `#333333` / `#f5f5f5` 作为容器背景或正文色；优先使用 UnoCSS 语义类（`bg-container`、`dark:*`）或响应 `useThemeStore().darkMode`。

### 4.3 中后台交互四态与防错规范

- **四态完备**：每个异步页面/卡片须处理 **Loading（加载/骨架屏）**、**Empty（空数据占位）**、**Error（异常提示与可重试）**、**Success（清晰反馈）**。
- **高危操作防误触**：删除、批量删除、停用、重置密码、下线等操作必须有二次确认（`NPopconfirm` 或 `$dialog.warning`）。
- **防重复提交**：提交按钮绑定异步 `loading` 状态，与后端 `@RepeatSubmit` 形成双重保护。

### 4.4 品牌与矢量视觉资产规范

- Logo、登录页插画与态势图优先使用**纯数学/代码矢量 SVG**，禁止使用 AI 生成位图；组件内联 SVG 存在 `<defs>` 渐变/滤镜 ID 时，**必须用 Vue 3.5 `useId()` 生成唯一前缀**防多实例 DOM ID 冲突。
- 首页态势看板**不得**出现 `GA/DSJ 200` 字样；登录页与个人中心保持禁用自助注册与第三方社交登录/绑定。

## 5. 前端高频避坑清单（实测沉淀）

1. **`<style scoped>` 深色模式致命坑**：**严禁**在 `<style scoped>` 中写 `:global(.dark) .foo`（`@vue/compiler-sfc` 会编译为裸 `.dark { ... }` 污染 `<html class="dark">` 根元素）；请改用 `:class="{ 'is-dark': themeStore.darkMode }"` 配合 `.root.is-dark .foo`，或直接使用 UnoCSS `dark:*` 工具类。
2. **ECharts 类型报错**：`buildOption(): ECOption` 显式标明返回类型并监听 `themeStore.darkMode` 切换图表配色。
3. **提交前格式化**：修改代码后执行 `pnpm typecheck && pnpm lint && pnpm fmt` 再提交，避免被 `pre-commit` 的 `git diff --exit-code` 拦截。
4. **验证底线**：前端改动完成后至少验证 `pnpm typecheck` 与 `pnpm build` 退出码为 `0`；涉及页面视觉改造须在浅色与深色模式下分别目视核验。

## 6. 技术方案调研【强制】

- **先检索对比，再动手实现**：遇到不熟悉的功能时，**不要立即从零开始实现**；必须先检索 GitHub 上同类开源项目，比较实现思路，借鉴经过验证的设计后再结合天枢前端技术栈与规范落地。
