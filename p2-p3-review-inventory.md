# Wave 3D P2/P3 Hook 逐项复核清单

复核范围是计划第 3.2、3.3 节列出的 5 个 P2 Hook 与 10 个 P3 Hook。复核以本轮源码、直接消费者、Service/API、测试和最终架构扫描为准。职责集中且没有独立稳定契约的 Hook 保持内聚，没有按行数机械拆分。

## P2 定向收敛

| Hook | 状态所有者与写入方 | 请求与旧结果失效 | 本批处置 | 结论 |
| --- | --- | --- | --- | --- |
| `views/device/list/hooks/useIotDeviceAssetFilters.ts` | Hook 拥有筛选草稿、已应用条件、路由编码值和区域/分组/产品候选，宿主列表只消费已应用值并触发刷新 | 编辑只改草稿，显式搜索才提交、同步路由和通知宿主。项目、设备行和候选请求代次使旧项目结果失效 | 保留单一筛选会话，补 4 问职责注释，未抽出薄壳 | 保留，职责集中，F/R 未超过门禁 |
| `views/device/list/hooks/useIotAddDeviceDrawer.ts` | Hook 拥有步骤、表单草稿、远程模板分页、安装进度和提交锁 | 打开、预设模板、来源和关闭重开递增会话代次。首次校验前拒绝重复提交，旧候选和安装进度不能回填新抽屉 | 保留跨步骤内聚，补会话、重复提交和提交组装注释 | 保留，未发现需要平级拆解的稳定领域 |
| `views/device/alarm/hooks/useDeviceAlarmPage.ts` | Hook 拥有列表、筛选、分页、编辑弹窗草稿、权限和候选资源，Service 负责 API 组装 | 搜索/翻页/写后刷新触发列表读取，编辑会话独立计代。切目标、另开草稿、关闭或卸载后旧结果失效 | 保留页面级会话，补弹窗所有权与请求竞态注释 | 保留，编辑与列表边界已清楚 |
| `views/device/Instance/Detail/DeviceAccess/composables/useInstanceDeviceAccess.ts` | Hook 拥有接入能力、连接状态、历史 Trace、调试开关和面板状态，子 Hook 只接收本会话上下文 | `accessEpoch`、请求 token、停用/恢复和卸载校验设备身份，旧回执不再写入新设备 | 内聚为接入领域会话，补设备切换、停用恢复与释放注释，未拆出串行子 Hook | 保留，独立资源由本 Hook 统一回收 |
| `views/device/Instance/Detail/DeviceAccess/composables/useTraceDebugPanel.ts` | Hook 拥有命令草稿、校验结果、loading、反馈和 Trace match 事件，Store 只提供当前设备身份 | 命令开始时捕获设备身份和代次，切换、重复命令和卸载使旧响应失效 | 保留调试面板单一契约，补草稿、localStorage 和请求代次注释 | 保留，TraceLog 仅消费成功匹配事件 |

## P3 审查池

| Hook | 真实职责与状态所有者 | 异步与生命周期核查 | 结论 |
| --- | --- | --- | --- |
| `useIotDeviceConnectionHealth.ts` | 当前设备时间窗口、趋势数据、loading 和降级洞察 | 设备/窗口快照请求，活动请求集合避免旧 finally 清掉新 loading。无 WS/timer，卸载由 Vue 丢弃迟到结果 | 修复设备切换迟到响应，保留原样 |
| `useIotDeviceChildren.ts` | 父设备子列表、筛选、批量选择、绑定弹窗和子产品候选 | rows/bind/products 请求代次，设备身份校验，批量绑定/解绑/启停动作会话校验。切父设备清空 busy，旧回执不能清新会话 | 补真实竞态红测并修复，保留内聚 |
| `useFileManagerPanel.ts` | 工作目录、当前路径、搜索、选择、上传下载、预览和文件变更协调 | device/session/path 代次保护工作目录和列表，子会话负责上传、下载、预览、菜单资源释放。测试 renderer 外的既有 Vue warning 不构成失败 | 修复主列表竞态，保留平级子会话组合 |
| `useCodecSimulator.ts` | 编解码输入、执行日志、能力探测、WS/timeout 订阅 | 设备 session version、订阅取消和超时释放。当前消费树未包 KeepAlive，因此只记录未来停用恢复边界 | 修复旧设备 debug 回执，保留单一模拟器会话 |
| `useIotDeviceCreationDialog.ts` | 新增/编辑抽屉入口、表单 expose、扩展注册和关闭资源 | 由抽屉 Hook 的 openSequence 管请求，`onScopeDispose` 销毁扩展实例。无独立 WS/Observer | 保留，职责是宿主编排而非重复业务会话 |
| `useRemoteDesktopPanel.ts` | 远程桌面目标、RFB 实例、连接锁、视口停靠 | 目标变化使旧回调失效，RFB、超时和监听器在断开/卸载释放。当前消费树未包 KeepAlive | 保留，资源边界集中且安全 |
| `useIotDeviceAssetListView.ts` | 资产列表页面组合、筛选、批量动作、分组、区域、表格和注册能力 | 并列领域 Hook 由页面一次性组合，列表请求和动作代次在子会话处理。未发现串行嵌套或反向依赖 | 保留页面协调 Hook，未做机械拆分 |
| `useIotDeviceScriptTransparentCodec.ts` | 编辑草稿、只读/脏状态、主题选项、提示、调试结果、保存/恢复 | device/product/protocol/transport 会话快照保护 topic、tips、save、restore。卸载使 debug/session 失效，编辑器与离开守卫由 scope 释放 | 补 3 条红测并修复，保留脚本编辑器领域内聚 |
| `usePropertyRuleEditor.ts` | 规则草稿、章节、校验、资源加载、保存/恢复和离开确认 | watch、timer、route guard 和 scope 资源均在本 Hook 内拥有，Service 负责跨接口编排 | 保留，真实契约稳定，未拆薄层 |
| `useBrowserPanel.ts` | 代理 key、标签页、地址历史、iframe 引用和远程轮询子会话 | 设备/标签页/URL 变化使旧代理与轮询结果失效，关闭和卸载释放 iframe 与轮询。当前消费树未包 KeepAlive | 保留，API 请求已经下沉到 API/子会话 |

## 缺陷闭环

- 首轮独立复核发现连接健康、子设备列表、文件列表、编解码模拟器和脚本透传编解码的旧回执风险。
- 新增 `deviceConnectionHealthLifecycle.test.mjs` 覆盖设备切换、迟到响应、绑定 busy 状态和模拟器回执，共 `5/5` 通过。
- `codecEditingWorkflow.test.mjs` 新增 topic、tips、save、restore 跨设备迟到响应用例，最终 `27/27` 通过。
- 最终只读复核前已补齐 restore 会话保护，未留下 P0/P1 阻塞项。任何未来 KeepAlive 包装 Browser/RemoteDesktop/CodecSimulator 都必须增加 activated/deactivated 会话边界。
