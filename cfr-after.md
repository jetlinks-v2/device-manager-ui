# Wave 3D C/F/R 改后测量

口径与 `cfr-before.md` 相同。共享工具只增加一个纯函数阅读节点，没有改变业务组件层级或 Hook 所有权。所有本批路径均保持 C ≤ 5、常规 F ≤ 3 或有明确审查依据、R ≤ 5。

| 操作 | C | F | R | 关键变化 |
| --- | ---: | ---: | ---: | --- |
| 列表 TraceLog 解析与入队 | 2 | 2 | 5 | 解析/格式化/裁剪进入 `utils/deviceTraceLog.ts`，队列、RAF、订阅仍在列表 Hook |
| 传统详情 TraceLog 解析与入队 | 3 | 2 | 5 | 共享纯工具，详情分组、历史 append 和生命周期保持独立 |
| 资产筛选提交与路由同步 | 3 | 3 | 5 | 草稿、已应用条件、路由和宿主刷新仍由同一筛选会话拥有 |
| 新增设备抽屉提交 | 4 | 4 | 5 | 步骤状态、表单草稿、会话代次和提交锁仍由抽屉 Hook 拥有 |
| 告警编辑保存 | 4 | 3 | 5 | 页面 Hook、编辑会话和 Service 边界稳定，未引入包装层 |
| 接入调试命令与 Trace match | 4 | 3 | 5 | 设备/请求代次和 Store 当前身份校验前置，TraceLog 仅消费成功事件 |
| 子设备切换父设备并刷新 | 3 | 2 | 4 | rows/bind/products 与批量动作均加入会话代次，旧 finally 不能清新 busy |
| 远程文件切设备并读取目录 | 3 | 3 | 5 | device/session/path 代次保护目录和列表，上传/下载/预览继续平级组合 |

扫描后的 Hook 指标见 `after.json`。TraceLog 两个 Hook 的实现行数从 `665/561` 降至 `347/338`，共享工具为 `utils/deviceTraceLog.ts`，没有新增通用 TraceLog Hook。
