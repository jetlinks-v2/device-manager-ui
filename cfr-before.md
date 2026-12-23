# Wave 3D C/F/R 改前测量

口径：C 是一次业务操作经过的业务组件层数，F 是从事件入口到实际写入/提交的常规函数调用跳数，R 是从页面入口定位到状态所有者所需阅读的源码文件数。只统计本批影响的路径，公共库内部实现不展开。基线来自 `before.json` 与 2026-12-22 本轮静态链路核验。

| 操作 | C | F | R | 主要链路 |
| --- | ---: | ---: | ---: | --- |
| 列表 TraceLog 解析与入队 | 2 | 2 | 4 | 列表详情 SFC → `useIotDeviceTraceLog` → 本地解析/分组 |
| 传统详情 TraceLog 解析与入队 | 3 | 2 | 4 | DeviceAccess SFC → `useInstanceDeviceAccess` → `useDeviceTraceLog` → 本地解析 |
| 资产筛选提交与路由同步 | 3 | 3 | 5 | 列表页 → 资产列表会话 → `useIotDeviceAssetFilters` → 路由编码/宿主刷新 |
| 新增设备抽屉提交 | 4 | 4 | 5 | 列表页 → 创建对话框 → 抽屉 Hook → 来源/模板提交组装 → API |
| 告警编辑保存 | 4 | 3 | 5 | 告警页 → `useDeviceAlarmPage` → 编辑资源/Service → API |
| 接入调试命令与 Trace match | 4 | 3 | 5 | DeviceAccess → `useInstanceDeviceAccess` → `useTraceDebugPanel` → API/Trace 事件 |
| 子设备切换父设备并刷新 | 3 | 2 | 4 | 详情页 → `useIotDeviceChildren` → rows 请求/代次校验 |
| 远程文件切设备并读取目录 | 3 | 3 | 5 | Terminal → `useFileManagerPanel` → 文件上下文子会话 → API |

改前存在两套 TraceLog 的解析、格式化和裁剪重复，P3 竞态主要依赖设备身份比较或无代次 finally。
