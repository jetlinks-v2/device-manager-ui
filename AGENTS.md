# 设备管理模块约束（device-manager-ui）

继承宿主根 [AGENTS.md](../../AGENTS.md)。本文件仅补充设备管理模块特有事实、兼容边界与本地验收入口。

## 按任务读取

- **模块分层与生产样板**：[业务模块架构规范](docs/业务模块架构规范.md) · [标准业务开发样板](docs/标准业务开发样板.md)
- **存量详情、工作台、告警、Modbus 与大型 Hook**：[组件层级与 Hook 专项治理清单](docs/组件层级与Hook专项治理清单.md) · [历史兼容与剩余问题](docs/历史兼容与剩余问题.md)
- **物模型、历史入口与协作门禁**：[物模型与历史设备入口](docs/物模型与历史设备入口.md) · [Wave 治理复盘与协作规范](docs/Wave治理复盘与协作规范.md)

## 模块红线与验收入口

- **兼容边界**：未经专项审查不得移动或改名 `views/`、`register.ts`、跨仓注册与 `Instance/Detail` 兼容入口；涉及 `useIotDevicePropertyCards` 先读 [历史兼容与剩余问题](docs/历史兼容与剩余问题.md)。
- **只读架构审计（禁 `--write-doc`）**：从宿主根执行 `node modules/device-manager-ui/scripts/audit-management.mjs --check`，差异检查配合现有基线与 `--check-diff` 并将输出写仓外目录；严禁传 `--write-doc` 覆写 `docs/architecture-baseline.json` 与 `docs/architecture-report.json`。
- **回归与独立构建**：从宿主根执行 `node modules/device-manager-ui/scripts/test-management-regression.mjs`（完整基线与命令见 [第三阶段验证记录](docs/第三阶段验证记录.md)）；生产验证构建只在独立冻结副本执行，产物与日志一律写仓外目录。
