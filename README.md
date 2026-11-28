# 天枢大数据治理平台前端（tianshu-web）

天枢（TianShu）政法大数据治理平台前端应用，基于 Vue 3、TypeScript、Vite、Naive UI 与 UnoCSS 构建，与 `tianshu-server` 后端服务配套使用。

## 环境要求

- Node.js `>= 20.19.0`
- pnpm `>= 10.5.0`

## 快速开始

```bash
# 安装依赖
pnpm install

# 启动本地开发服务器
pnpm dev

# 类型检查
pnpm typecheck

# 生产环境构建
pnpm build
```

## 目录结构

```text
tianshu-web/
├── build/          # Vite 插件与构建配置
├── docs/           # 前端适配 SQL 等文档
├── packages/       # Monorepo 内部基础包
├── public/         # 静态资源
└── src/
    ├── assets/     # 图标与样式资源
    ├── components/ # 公共业务与基础组件
    ├── layouts/    # 全局布局模块
    ├── locales/    # 国际化文案
    ├── router/     # 动态路由与权限守卫
    ├── service/    # HTTP 请求与业务 API
    ├── store/      # Pinia 状态管理
    └── views/      # 页面视图
```

## 常用脚本

| 命令             | 说明                                     |
| ---------------- | ---------------------------------------- |
| `pnpm dev`       | 启动本地开发模式                         |
| `pnpm build`     | 执行生产构建（`vite build --mode prod`） |
| `pnpm typecheck` | 执行 `vue-tsc` 全量类型检查              |
| `pnpm lint`      | 执行代码静态检查                         |
| `pnpm fmt`       | 格式化代码                               |
