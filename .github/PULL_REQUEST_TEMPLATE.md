## 变更概述

- **变更类型**：`feat` / `fix` / `refactor` / `style` / `docs` / `chore`
- **背景与目标**：
- **关联后端 PR**（如有）：`KONGHOA/tianshu-server#`

## UI / UX 与双主题验收

- [ ] 浅色模式（Light）与深色模式（Dark）均已目视检查，无对比度或样式错位问题
- [ ] 列表/表单/图表具备加载态、空态、错误态与高危操作二次确认
- [ ] 未使用 `<style scoped>` 内的 `:global(.dark)`、未引入外部 CDN/外链

## 编码与门禁自检（对照 `AGENTS.md`）

- [ ] 接口类型收口在 `src/typings/api/`，主键 ID 使用 `CommonType.IdType`
- [ ] 新增静态页面已运行 `pnpm gen-route`，路由页面保持单根节点
- [ ] 已通过 `pnpm typecheck`、`pnpm lint`、`pnpm fmt` 与 `pnpm build`
