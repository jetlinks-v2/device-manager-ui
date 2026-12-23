# 设备管理模块约束（device-manager-ui）

继承宿主根 [AGENTS.md](../../AGENTS.md) 与整体视觉语言 [DESIGN.md](../../DESIGN.md)。在 `modules/device-manager-ui` 内进行原型设计、UI/UE 优化、功能开发或重构时，按场景直接查阅以下事实源：

## 按场景查阅入口

- **原型 / UI 优化 / 新建页面**：先读 [DESIGN.md](../../DESIGN.md) 与 [core 公共组件 32 类选型矩阵](../../jetlinks-web-core/src/components/README.md)，再照 [标准业务开发样板](docs/标准业务开发样板.md)（28 类真实生产接线）和 [业务模块架构规范](docs/业务模块架构规范.md) 落地。
- **修改存量详情、工作台、告警、Modbus 或大型 Hook**：先读 [组件层级与 Hook 专项治理清单](docs/组件层级与Hook专项治理清单.md)（入口深度、C/F/R 基线、3A/3B/3C 单层扇出结构与原 23 个大型 Hook 归属）与 [历史兼容与剩余问题](docs/历史兼容与剩余问题.md)（跨仓注册、`Instance/Detail` 兼容、保留入口 `useIotDevicePropertyCards` 重新启用前提等）。
- **物模型与历史入口改动**：先读 [物模型与历史设备入口](docs/物模型与历史设备入口.md)。
- **多 Agent 协作与重构验收**：遵循 [Wave 治理复盘与协作规范](docs/Wave治理复盘与协作规范.md)（Tier 1–3 分层门禁、6 类高危运行时缺陷对抗清单与冷启动独立只读复核）。

## 模块验收与只读红线

1. **权限按钮与交互红线**：普通操作按钮必须用 `PermissionButton` + 显式 `has-permission`（禁止用 `v-if` 隐藏）；分页无跳页；状态与枚举遵守 `text` 展示 / `value` 比较；三语（`zh`/`en`/`ja`）同步。
2. **文件放置与命名红线**：新建或实质重构时单目录直接源码常规 ≤12 个（≥15 个按业务子域拆目录），`hooks/` 仅放 `use*.ts`（禁再建 `composables/`），类型统一 `types.ts`、样式统一 `.less`；存量旧目录不盲目批量搬迁以免破坏路由与 `register.ts`。代码提交前主动走项目技能 [jetlinks-code-review](../../.agents/skills/jetlinks-code-review/SKILL.md)。
3. **只读架构扫描（禁止 `--write-doc`）**：验收使用 `node modules/device-manager-ui/scripts/audit-management.mjs --check` 与 `--baseline <基线JSON> --json "$VALIDATION_OUTPUT/..." --check-diff`；**严禁在真实仓传 `--write-doc`**，避免覆写受保护的 `docs/architecture-baseline.json` 与 `docs/architecture-report.json`。
4. **测试与独立副本构建**：完整模块回归入口为 `node modules/device-manager-ui/scripts/test-management-regression.mjs`，验证基线与全套命令见 [第三阶段验证记录](docs/第三阶段验证记录.md)。生产构建必须在独立冻结副本执行，严禁在真实工作区运行 `vite build` 污染 `dist`，验证日志与产物一律写入外部 `$VALIDATION_OUTPUT`，不得留在模块仓根。
