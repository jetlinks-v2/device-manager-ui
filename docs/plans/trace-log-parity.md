# Wave 3D TraceLog 共享边界与语义对照

本记录对应 Wave 3D 3.1。两套 Hook 仍是独立的响应式会话，只有确认同语义且无副作用的解析、时间轴和容量处理进入共享工具 [deviceTraceLog.ts](../../utils/deviceTraceLog.ts)。

## 改前对照

| 语义 | 设备列表 `useIotDeviceTraceLog` | 传统详情 `useDeviceTraceLog` | 处置 |
| --- | --- | --- | --- |
| `attrs`/`attributes` 载荷读取、message/response/request 回退 | 本地实现 | 本地实现 | 共用 `normalizeTraceDetail`，保留空值和异常字符串回退 |
| 异常事件文本提取 | 本地实现 | 本地实现 | 共用 `extractErrorText` 内部逻辑，未知结构返回空 |
| messageId 直接字段、headers、message、response 兼容 | 本地实现 | 本地实现 | 共用 `extractTraceMessageId`，统一小写规范化 |
| logLevel / log_level / level 识别 | 本地实现 | 依赖详情目录工具 | 共用 `resolveTraceLogLevel` |
| span/毫秒排序、纳秒解析、耗时格式化、最近活动时间 | 本地实现 | 依赖详情目录工具 | 共用纯时间轴工具，页面各自保留时间文案差异 |
| 事件指纹、去重、span 关系、traceId 归并 | 本地实现 | 本地实现 | 共用无状态指纹/关系/ID 收集函数，分组写入仍在各自 Hook |
| 事件 300 条、分组 200 条裁剪 | 本地实现 | `traceListUtils` 实现 | 共用返回新数组的裁剪工具，Hook 决定何时写入响应式状态 |
| WebSocket 主题与订阅 ID | `iot-device-debug-{deviceId}` / `/debug/device/{id}/trace` | `device-debug-{deviceId}` / `/debug/device/{id}/trace` | 保持差异，不抽订阅 Hook |
| 实时帧类型处理 | `log` 强制归一后入队 | `log` 强制归一后入队 | 保持两套入口代码独立 |
| 历史 append | 设备列表返回 `appendTracePayload` 并复用分组流程 | 传统详情返回 `appendTracePayload` 并复用分组流程 | 保持独立队列和分组数组 |
| 清空、退订、帧调度 | `unsubscribe` 先取消 RAF、冲刷、退订，`onScopeDispose` 释放并清空 | `unsubscribe` 先取消 RAF、冲刷、退订，调用方负责生命周期 | 保持产品生命周期差异 |

## 改后边界

- [deviceTraceLog.ts](../../utils/deviceTraceLog.ts) 不导入 Vue、Hook、Store、组件、DOM 或 Locale 单例，也不创建订阅或共享可变状态。
- `normalizeTraceEventFields` 只返回解析字段。事件 `key` 仍由各 Hook 生成，避免工具承担随机源与会话状态。
- 分组归并、`version` 增长、待处理队列、RAF、WebSocket 订阅、设备身份和释放责任仍由对应 Hook 拥有。
- 列表界面的 `-` 时间空态和传统详情已有 `—` 文案、dayjs 展示仍分别保留。共享工具只负责数值排序和耗时字符串。

## 验证

- `node --test modules/device-manager-ui/tests/deviceTraceObservation.test.mjs modules/device-manager-ui/tests/iotDeviceTraceMessageParsing.test.mjs modules/device-manager-ui/tests/traceLogSharedTools.test.mjs modules/device-manager-ui/tests/traceLogHookIsolation.test.mjs`
- 结果为 `17/17` 通过。
- 覆盖空值、零值、异常载荷、messageId 回退、日志级别、纳秒/毫秒边界、300/200 裁剪、多实例隔离、两个主题参数、退订次数和 `onScopeDispose` 释放。
- `traceLogSharedTools.test.mjs` 在无 Vue、DOM、Locale 环境中直接执行工具，并断言源码无相关运行时依赖。

## 保留风险

- 两个 Hook 的分组归并仍各自维护，因为它们的设备列表历史和传统详情会话生命周期不同。继续抽成通用 Hook 会引入跨实例可变状态和反向依赖风险。
- 传统详情目录下的 `traceOperationLabels.ts`、`traceListUtils.ts` 仍服务其他展示消费者，公开函数和导入路径保持不变，但其排序、耗时和裁剪实现已委托共享工具。本批没有删除兼容入口。
