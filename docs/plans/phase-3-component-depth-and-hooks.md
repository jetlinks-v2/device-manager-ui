# JetLinks 第三阶段补充治理计划 · 业务职责、扁平组合与可维护性

**状态为待分期实施（Wave 1 → Wave 2 → Wave 3）。** 本方案替代此前“按文件行数硬拆分”的初稿，按 **Wave 分波交付、每波独立验收**，严禁在单个对话中跨波一把梭。上一轮的生产代码、文档、测试与当前三仓未提交修改均属于本轮起点。完成各波后再勾选进度并记录实测证据，本文中的历史数字仅作参考对照，不能替代本轮实测验收。

> **核心度量原则**：不再以“文件是否超过 300 行”或“Hook 是否压进 250 行”衡量治理成败，而是衡量 **完成一次真实业务修改，需要理解多少个组件、跨越多少个文件、找到多少个状态写入点**。

---

## 1. 任务边界与核心工程原则

宿主工作区为 `/Volumes/SSD/work/jetlinks/原型/saas-runtime-ui`。重点治理 `modules/device-manager-ui` 中的产品管理、设备管理、物模型、告警规则及实际依赖闭包。公共能力优先复用 `jetlinks-web-core`，仅在同步解除行数门禁或确认通用组件存在真实缺口时修改 `core`，并同步文档、测试与消费者验证。不进入第四阶段提示词建设，不批量治理无关模块。

### 五项核心工程原则

1. **取消文件行数硬限制，回归职责内聚**
   - 不对 Vue、JSX、TSX、Hook、Service、Utils 设置 300 行或 100～250 行硬上限；**严禁为满足行数指标拆分无独立职责的微组件、包装函数或薄壳文件**。
   - **反碎片化铁律**：如果两段代码总是一起修改、一起初始化、一起销毁，且没有独立消费者或独立对外契约，优先保留在同一个内聚文件中，通过清晰的分段注释组织，而不是强拆成多文件。
2. **做好三类正道抽离，拒绝无意义转调**
   - **公共组件**：仅当存在 ≥2 处真实同语义复用、独立复杂编辑器、或独立生命周期与稳定契约时抽离；单消费者布局碎片、纯转发壳应合并回内聚父组件。
   - **业务逻辑（Hook / Service）**：响应式状态、异步竞态与资源生命周期归 Hook；无 UI 的跨接口编排、批量操作与提交组装归 Service；单次简单请求允许 Hook 直接调 API，严禁“改名透传式”多层包装。
   - **纯函数工具（Utils）**：无副作用的数据转换、解析、格式化、校验、协议编解码、常量元数据字典全部抽离为纯工具；Utils 与 API 严禁运行时依赖 Vue 状态、组件、Hook 或 Store。
3. **扁平组合（Flat Composition），同时压平组件层级与调用跳数**
   - 以**一次真实用户操作**为单位同时监控三个维度：
     - **C · 业务组件层数**：从真实业务入口到操作组件（扣除纯默认转出与不可达分支）控制在 **≤ 5 层**。
     - **F · 业务调用跳数**：从事件处理函数到目标 API、状态写入或业务结果的真实函数调用边，**常规 ≤ 3 跳，超过 4 跳须审查**。
     - **R · 跨文件阅读跳数**：从入口定位目标逻辑实际需打开的文件跳转次数（兼容转出单列），**常规 ≤ 5 跳，达到 8 跳必须逐条处置**。
   - 页面组合 Hook 最多 **1 层扇出**到并列领域会话，禁止 `Hook A → Hook B → Hook C → Hook D` 串行套娃、禁止子 Hook 反向依赖父 Hook、禁止整包巨型 `state` 跨多层透传。
4. **加大高信号中文注释，让代码一眼可读**
   - 不卡机械注释率、不写废话注释；按文件角色强制写清**模块职责导览、状态归属、数据流、“为什么这么做（竞态/边界/兼容原因）”与资源释放责任**（细则见第 4.4 节）。
5. **P0 运行时缺陷优先于结构调整，明确测试迁移与契约边界**
   - 先补真实 Vue 挂载/异步竞态复现测试，优先修复已确认的无效预载、乱序写回、锁阻塞与共享 Store 串写，再做组件合并与会话理顺。
   - **允许保语义迁移测试**：针对直接用正则截取原 TS 源码的脆弱测试（如 [deviceDetailContent.test.mjs](../../tests/deviceDetailContent.test.mjs)、[devicePropertySubscriptionLifecycle.test.mjs](../../tests/devicePropertySubscriptionLifecycle.test.mjs)、[deviceDetailTabs.test.mjs](../../tests/deviceDetailTabs.test.mjs)、[deviceTagEditorTime.test.mjs](../../tests/deviceTagEditorTime.test.mjs)），先建立真实行为覆盖，再迁向公开 Hook/组件契约，保持断言业务意图不变，禁止删减业务断言换取通过。
   - **明确契约与优化边界**：区分“必须保持的可见行为、请求参数、权限与写入契约”和“经真实挂载验证可消除的无效预载与重复订阅”。

---

## 2. 开工前保护与必读索引

1. **三仓未提交保护**：分别记录宿主、`jetlinks-web-core`、`modules/device-manager-ui` 及其他涉及仓库的分支、HEAD、修改/删除/未跟踪清单（`git status --short -uall`）。保存包含当前全部未提交改动的独立源码副本作为本轮改前基线 `BASELINE_WORKSPACE`，并核验副本中 `vue`、`vue-tsc`、`vite` 及 workspace 包的实际依赖解析路径。**不得用 Git HEAD 替代当前工作区，不得覆盖、清理或回滚他人修改。**
2. **保护原始基线**：保留第三阶段原始 [architecture-baseline.json](../architecture-baseline.json) 与当前 [architecture-report.json](../architecture-report.json) 副本。注意现行 [audit-management.mjs](../../scripts/audit-management.mjs) 同时传入 `--baseline` 和 `--write-doc` 会覆写 `architecture-baseline.json`，生成本轮报告前必须分离输出路径，禁止覆写第三阶段原始基线。
3. **只读与安全红线**：外部 `/Volumes/SSD/work/jetlinks/jetlinks-project-ui-cli` 保持只读；未经明确授权不提交、推送或创建 PR；不对真实生产环境执行破坏性操作；生产构建必须在独立源码副本执行，避免模块插件写入当前工作区 `dist`。
4. **开工必读**：
   - 规则与指南：[AGENTS.md](../../../../AGENTS.md)、[DESIGN.md](../../../../DESIGN.md)、[宿主 README](../../../../README.md)、[core 源码指南](../../../../jetlinks-web-core/src/README.md)、[模块 README](../../README.md)。
   - 第三阶段既有交付：[治理清单](../产品与设备组件治理清单.md)、[业务模块架构规范](../业务模块架构规范.md)、[标准业务开发样板](../标准业务开发样板.md)、[物模型与历史设备入口](../物模型与历史设备入口.md)、[历史兼容与剩余问题](../历史兼容与剩余问题.md)、[第三阶段验证记录](../第三阶段验证记录.md)。
   - 门禁与扫描实现：[audit-management.mjs](../../scripts/audit-management.mjs)、[graph.mjs](../../scripts/architecture/graph.mjs)、[source.mjs](../../scripts/architecture/source.mjs)、[rules.mjs](../../scripts/architecture/rules.mjs)、[report.mjs](../../scripts/architecture/report.mjs)、[managementArchitecture.test.mjs](../../tests/managementArchitecture.test.mjs)、[test-management-regression.mjs](../../scripts/test-management-regression.mjs)、[core boundaries.mjs](../../../../jetlinks-web-core/scripts/components/boundaries.mjs)。
   - core 公共能力按需查阅：[公共能力迁移清单](../../../../jetlinks-web-core/docs/公共能力迁移清单.md)、[组件治理清单](../../../../jetlinks-web-core/docs/组件治理清单.md)、[组件](../../../../jetlinks-web-core/src/components/README.md)、[基础组件](../../../../jetlinks-web-core/src/components/base/README.md)、[业务组件](../../../../jetlinks-web-core/src/components/business/README.md)、[hooks](../../../../jetlinks-web-core/src/hooks/README.md)、[utils](../../../../jetlinks-web-core/src/utils/README.md)、[store](../../../../jetlinks-web-core/src/store/README.md)。

---

## 3. 真实起点、基线盲区与 P0 隐患清单

### 3.1 现状快照（作为对照，实测以本轮扫描为准）

上一轮治理闭包覆盖 **1,234** 个源码文件（组件 **473** 个：Vue 457 / TSX 16 / JSX 0），确定性违规 0、显式 `any` 1,176、同步循环 0、人工审查候选 262。但结合最新源码复核，存在三类长期被旧门禁掩盖的真实问题：

- **碎片化严重**：473 个组件中，**338 个（71.5%）小于 120 行**；其中 **183 个（38.7%）** 仅有唯一一条非类型消费记录（扣除涉及动态入口/懒加载/TSX/跨模块的 57 个后，仍有 **126 个**高置信度反碎片化审查候选）。
- **分层识别缺口**：[graph.mjs](../../scripts/architecture/graph.mjs) 与 [source.mjs](../../scripts/architecture/source.mjs) 仅按目录名判断 `api/` 与 `services/`，导致 `views/device/alarm/api.ts`、`PropertyRules/statistics/api.ts`、`PropertyRules/service.ts` 等文件被误标为 `support`/`component`，漏报了 `alarm/api.ts → PropertyRules/codec.ts → alarm/utils.ts → usePropertyUnits.ts` 的 API 逆向依赖。
- **高信号注释严重不足**：576 个 ≥80 行的源码文件中，**81%（464 个）** 顶部缺少职责导览注释，**83%（476 个）** 注释率低于 3%。

### 3.2 入口深度基线修正（保留旧七入口对照 + 补齐真实入口与动态映射）

原七入口口径漏掉了真实路由外壳、公开注册入口与动态 Tab，新方案实行 **4 类入口清单** 并与旧口径并行记录：

| 类别 | 入口文件 | 同步路径 | 超过 5 层 | 最大深度 | 说明 |
| --- | --- | ---: | ---: | ---: | --- |
| 历史对照（7 入口） | [Product/index.vue](../../views/device/Product/index.vue) | 7 | 0 | 3 | 保留历史对照 |
| 历史对照（7 入口） | [Product/Detail/index.vue](../../views/device/Product/Detail/index.vue) | 3 | 0 | 3 | 动态挂 Tab，见下方异步表 |
| 历史对照（7 入口） | [Instance/index.vue](../../views/device/Instance/index.vue) | 13 | 2 | 6 | 经 `Import/Export → product.vue` |
| 历史对照（7 入口） | [Instance/Detail/index.vue](../../views/device/Instance/Detail/index.vue) | 6 | 0 | 4 | 动态挂 Tab，见下方异步表 |
| 历史对照（7 入口） | [list/unified/index.vue](../../views/device/list/unified/index.vue) | 29 | 2 | 6 | 路由实际外壳为 `unified/Page.vue` |
| 历史对照 / 公开注册 | [IotDeviceDetailView.vue](../../views/device/list/components/IotDeviceDetailView.vue) | 111 | 64 | 10 | 同时被 `edge-master-ui` 通过 `register.ts` 消费 |
| 历史对照（7 入口） | [Metadata/index.vue](../../views/device/components/Metadata/index.vue) | 4 | 0 | 3 | 保留历史对照 |
| **旧七入口合计** | — | **173** | **68** | **10** | 仅作历史对照，不得冒充全模块结论 |
| 真实路由入口（补） | [list/Detail/index.vue](../../views/device/list/Detail/index.vue) | 111 | **83** | **11** | 含懒加载 116 条 / 85 超深；3 条 11 层含纯转出与不可达分支 |
| 真实路由入口（补） | [list/unified/Page.vue](../../views/device/list/unified/Page.vue) | 29 | **7** | **7** | 统一列表真实路由父壳 |
| 真实路由入口（补） | [overview/index.vue](../../views/device/overview/index.vue) | 8 | 0 | 5 | 承载工作台 `useIotDeviceWorkbench` |
| 动态注册入口（补） | [list/unified/BatchPage.vue](../../views/device/list/unified/BatchPage.vue) | 1 | 0 | 1 | 通过 `device-list-batch:tabs` 动态挂载跨模块插件 |
| 已知动态 Tab（补） | [Instance/Detail/asyncComponent.ts](../../views/device/Instance/Detail/asyncComponent.ts) / [Product/Detail/asyncComponent.ts](../../views/device/Product/Detail/asyncComponent.ts) | — | — | — | `AlarmConfig` 自身深度 8，`Parsing`/`Running`/`DataAnalysis` 自身深度 6（`Firmware` 在详情下新增不可达） |

> 注：经实测核对，原 `common/ModbusMapping.vue` 为 5 行直接转出（不创建额外 Vue 实例），Wave 2B 已直引[真实工作区](../../views/device/Instance/Detail/Parsing/ModbusMapping.vue)；告警 11 层链末端的 `DeviceAlarmSelectionSummary` 在默认 `compact` 模式下静态不可达。因此后续治理均以**实际组件组合深度 + 真实操作跳数**为准。

### 3.3 优先修复的 7 项 P0 运行时隐患（Wave 1 必做）

以下 7 项已从源码定位出明确异步竞态、无效预载或共享状态隐患，**优先级高于一切文件拆分与样式/行数清理**，每项均须先补失败复现测试再修复：

| 编号 | 位置 | 隐患事实 | 修复与验收目标 |
| --- | --- | --- | --- |
| **P0-1** | 原 `IotDeviceDefaultDetailContent.vue`（Wave 2B 并入 [IotDeviceDetailView.vue](../../views/device/list/components/IotDeviceDetailView.vue)） + [IotDeviceAccessGuidePane.vue](../../views/device/list/components/device-detail/IotDeviceAccessGuidePane.vue) | 非 `access` 页签下隐藏挂载完整 `IotDeviceAccessDetailTab`，触发 `immediate` watch 发起接入配置与凭证读取；而父 Hook 试图读取的 `accessDetailRef` 并未 `defineExpose`，且 `overviewAccessSummary` 无 UI 消费 | 真实挂载核验非接入页、首次切入、切出切回请求次数；确认无其他消费者后移除隐藏挂载，消除无效预载与多余敏感凭证请求 |
| **P0-2** | [useIotDeviceAccessDetail.ts](../../views/device/list/hooks/useIotDeviceAccessDetail.ts) | 多路异步加载接入详情、设备配置、凭证支持与凭证值后直接写回响应式状态，缺少设备身份与请求代次校验 | 引入会话代次/Abort 校验，快切设备或重复刷新时旧响应不得回写，也不得清除新 loading |
| **P0-3** | [useIotDeviceAccessSessions.ts](../../views/device/list/components/device-detail/useIotDeviceAccessSessions.ts) | 全局单个 `requesting` 标志阻止并发，切设备时旧请求锁可能阻塞新设备加载，且旧结果仍可写入 | 按设备身份 + 请求代次失效，旧请求不阻塞新设备也不回写 |
| **P0-4** | [useIotDeviceDetailView.ts](../../views/device/list/hooks/useIotDeviceDetailView.ts) | `onCompleteTodo`、`onSnoozeTodo`、`onExecuteDeviceCommand` 缺少设备身份/代次保护与 `try/finally`；第 1694/1696 行重复展开 `...parentDeviceLink`；91 个返回字段中约 18 个无 UI 消费 | 补全操作锁、`try/finally` 与切换设备保护；清理重复展开；按“保留内部用仅收窄返回 / 核查孤立链 / 确认移除”三类清理冗余返回 |
| **P0-5** | [views/device/list/services/iotDevice.service.ts](../../views/device/list/services/iotDevice.service.ts) | Service 在页面校验请求身份之前直接写入模块级单例状态 | 核实全部订阅消费者，消除重复单例状态或改为会话作用域隔离 |
| **P0-6** | [useIotDeviceWorkbench.ts](../../components/useIotDeviceWorkbench.ts) + [useIotDeviceAlarmOverview.ts](../../components/useIotDeviceAlarmOverview.ts) | `loadWorkbench` 无请求代次保护且用 `Promise.all` 耦合 Mock 数据；告警概览趋势/排行/分页切换缺请求代次保护 | 分资源保护请求代次与筛选快照，消除快切范围/页码乱序覆盖；核实 Mock 等待边界且不擅自改业务表现 |
| **P0-7** | [useDeviceInstanceDetail.ts](../../views/device/Instance/Detail/useDeviceInstanceDetail.ts) | 实时订阅主要依赖切换与卸载清理，卸载时无条件清空共享 `instanceStore.current`（未像统一详情那样校验最后写入者所有权） | 补齐 KeepAlive 停用/恢复及实例交替卸载测试，仅释放自身持有的 Store 与订阅，补回调代次校验 |

### 3.4 原 23 个大型 Hook 重点审查索引（改为按职责与风险分级，不再按行数强拆）

| 级别 | 判定标准 | 涉及原索引对象与处置策略 |
| --- | --- | --- |
| **P1 · 核心职责理顺** | >1,000 行且混杂多类独立业务会话与状态写入方 | [useIotDeviceDetailView.ts](../../views/device/list/hooks/useIotDeviceDetailView.ts)（1,750L，Wave 1 修 P0+瘦身，Wave 3 拆平级领域模块）；[useDeviceInstanceDetail.ts](../../views/device/Instance/Detail/useDeviceInstanceDetail.ts)（1,381L，Wave 3 优先分离占比近半的 AI 助手配置与会话） |
| **P2 · 定向收敛与消重** | >500 行多职责，或存在真实跨入口重复逻辑 | [useIotDeviceWorkbench.ts](../../components/useIotDeviceWorkbench.ts)（958L，厘清真实/Mock/占位清单，收窄 14 个未消费返回）；[useIotDeviceTraceLog.ts](../../views/device/list/components/device-detail/useIotDeviceTraceLog.ts)（665L，主体仅 236L）与 [useDeviceTraceLog.ts](../../views/device/Instance/Detail/DeviceAccess/composables/useDeviceTraceLog.ts)（561L，主体仅 248L）抽取共享事件解析/格式化/裁剪模块，保留各自退订边界；[useIotDeviceAssetFilters.ts](../../views/device/list/hooks/useIotDeviceAssetFilters.ts)（575L）、[useIotAddDeviceDrawer.ts](../../views/device/list/hooks/useIotAddDeviceDrawer.ts)（561L）、[useDeviceAlarmPage.ts](../../views/device/alarm/hooks/useDeviceAlarmPage.ts)（545L）、[useInstanceDeviceAccess.ts](../../views/device/Instance/Detail/DeviceAccess/composables/useInstanceDeviceAccess.ts)（513L）、[useTraceDebugPanel.ts](../../views/device/Instance/Detail/DeviceAccess/composables/useTraceDebugPanel.ts)（502L）按职责边界收敛 |
| **P3 · 审查留存（禁机械拆）** | 301～500 行但职责集中内聚 | [useIotDeviceConnectionHealth.ts](../../views/device/list/components/device-detail/useIotDeviceConnectionHealth.ts)（436L）、[useIotDeviceChildren.ts](../../views/device/list/hooks/useIotDeviceChildren.ts)（432L）、[useFileManagerPanel.ts](../../views/device/Instance/Detail/Terminal/components/useFileManagerPanel.ts)（399L）、[useCodecSimulator.ts](../../views/device/Instance/Detail/DeviceAccess/composables/useCodecSimulator.ts)（365L）、[useIotDeviceCreationDialog.ts](../../views/device/list/components/useIotDeviceCreationDialog.ts)（351L）、[useRemoteDesktopPanel.ts](../../views/device/Instance/Detail/Terminal/components/useRemoteDesktopPanel.ts)（350L）、[useIotDeviceAssetListView.ts](../../views/device/list/components/useIotDeviceAssetListView.ts)（344L）、[useIotDeviceScriptTransparentCodec.ts](../../views/device/list/hooks/useIotDeviceScriptTransparentCodec.ts)（316L）、[usePropertyRuleEditor.ts](../../views/device/components/PropertyRules/usePropertyRuleEditor.ts)（315L）、[useBrowserPanel.ts](../../views/device/Instance/Detail/Terminal/components/useBrowserPanel.ts)（313L）— 重点审查异步竞态、资源释放与注释，确认健康后允许保留 |
| **非 Hook / 孤立核查** | 纯配置字典、纯计算展示模型、或无直接上游消费者 | [useIot2DeviceTypeMeta.ts](../../views/device/shared/device-library/composables/useIot2DeviceTypeMeta.ts)（317L，无 Vue 依赖，归类为 i18n 元数据配置字典）；[useIotDeviceConnectionTab.ts](../../views/device/list/components/device-detail/useIotDeviceConnectionTab.ts)（363L，0 ref/watch，纯展示模型）与 [useIotDevicePropertyCards.ts](../../views/device/list/hooks/useIotDevicePropertyCards.ts)（315L）先核实其组件是否存在外部动态消费再决定处置 |

---

## 4. 规则修订、扫描器最小增量与注释规范

### 4.1 规则与既有门禁联动调整（Wave 1 执行）

取消 300 行限制必须同步调整以下 5 处，避免合并碎组件或补足注释被旧门禁误杀：

1. **[AGENTS.md](../../../../AGENTS.md)**：修订第 1、2、4、6 条并补充第 12 条（取消文件行数硬上限，明确三类抽离、扁平组合控制跳转成本、高信号中文注释要求）。
2. **[rules.mjs](../../scripts/architecture/rules.mjs)**：移除 `component-lines > 300` 的 `error` 级报错，并同步调整 `compareArchitecture` 的基线比较逻辑，**防止把规则退役计入“已解决架构违规”**。
3. **[report.mjs](../../scripts/architecture/report.mjs)**：保留行数指标为 `Info` 观察字段供历史对比，取消“达标红线”含义。
4. **[managementArchitecture.test.mjs](../../tests/managementArchitecture.test.mjs)**：更新依赖 300 行报错的旧夹具，新增新门禁夹具。
5. **[jetlinks-web-core/scripts/components/boundaries.mjs](../../../../jetlinks-web-core/scripts/components/boundaries.mjs)** 及对应 core 测试：同步移除公共组件 300 行硬报错，与宿主规则保持一致，并同步更新 [业务模块架构规范.md](../业务模块架构规范.md)。

### 4.2 组件层级三口径与纯展示叶子边界

| 口径 | 计算方式 | 治理角色 |
| --- | --- | --- |
| **静态引用深度** | 从入口沿 `!typeOnly && !lazy` 组件文件边展开 | 历史对照、发现候选 |
| **实际组件组合深度** | 排除纯默认转出壳与已验证不可达分支后的真实 Vue 实例链 | 识别真实嵌套复杂度 |
| **业务架构深度（目标 ≤ 5 层）** | L1 页面路由入口 → L2 工作区/会话 → L3 独立业务面板/Tab/流程 → L4 子业务区/表单分区 → L5 业务交互单元 | 架构评审与压平目标 |

- **纯展示叶子单独统计（绝不隐瞒）**：同时满足“无请求/Store/路由/订阅/业务生命周期、不拥有业务草稿或提交权、纯 Props/Emits/Slots、不继续编排其他业务面板、不承担权限或跨区协调”时标注为纯展示叶子（如 `RuleNotice`、`RuleMenuOption`、`IotTreeNodeRow`）。弹窗、抽屉、Tab、插槽与 Teleport **不能自动重置深度**；独立子业务可附局部分析，仍保留端到端路径与如实登记的剩余项。

### 4.3 扫描器最小高价值增量（禁止造编译器级分析平台）

基于现有 `scripts/architecture/{source,graph,rules,report}.mjs` 只补**确定性、低维护成本**的能力：

- **三级分级**：
  - **Error（阻断）**：组件直接请求/导入 API、API 或 Utils 逆向依赖组件/Hook（补齐 `api.ts`、`*.service.ts` 识别）、同步循环、跨模块私有引用、公开导出/注册契约破坏、已知入口缺失。
  - **Review（审查线索）**：连续无职责透传壳、单消费者短组件（反碎片化线索）、巨型返回对象（>25 字段或整包 `state` 透传）、Hook 内部函数跨度过大、多类异步资源混杂、高频操作跨文件阅读跳数 ≥ 8、相似实现候选。
  - **Info（观察）**：文件行数、注释行、函数数、消费者数、依赖分布、动态边覆盖率（已解析 / 人工确认 / 待核实分开输出）。
- **必须新增的 5 项确定性扫描能力**：
  1. 收编旧 7 入口同步深度 + 新增 4 类业务入口清单与已知动态 Tab 映射；
  2. 识别纯默认转出组件（校正实际组件组合深度）；
  3. 在序列化裁剪前完成“导入局部名 ↔ 模板标签”匹配，区分“仅导入”与“实际渲染”；
  4. 补齐 `api.ts` / `*.service.ts` 分层归类，封堵 `alarm/api.ts` 类逆向依赖漏报；
  5. 输出 Hook 文件与函数级结构指标（最大函数跨度、返回成员与展开数、资源调用统计、Hook 同步循环）及 6～8 个核心夹具测试。
- **明确不做**：通用跨文件控制流与条件互斥求解、任意 `h()`/TSX 完整推导、响应式对象所有间接读写静态证明、静态证明订阅重复或请求泄漏（上述均由真实 Vue 行为测试与人工审查承担）。

### 4.4 高信号中文注释规范

| 源码角色 | 必须写清的内容 |
| --- | --- |
| **复杂页面 / 入口** | 文件头**导览注释**：页面职责、主要交互区域、数据来源、核心状态归属、跨区域协调方式 |
| **业务组件 / 公共组件** | Props/Emits/Slots 契约语义、草稿归属与提交时机、特殊焦点/布局/插槽约束 |
| **业务 Hook** | 顶部 + 关键分段必须回答 **4 个问题**：① 谁拥有并写入状态？② 哪些条件触发请求？③ 哪些条件使旧结果失效？④ 谁负责释放资源（停用/恢复/卸载）？ |
| **Service** | 前置条件、授权主体、多接口调用顺序、部分成功与失败回滚语义、幂等性 |
| **Utils** | 输入输出单位、`0`/`false`/空值边界、未知扩展字段保留、精度与协议兼容语义 |
| **兼容壳 / 公开注册入口** | 真实实现位置、保留原因、已知消费者（如 `edge-master-ui`）、移除前置条件 |

- 内聚长文件使用统一分段注释（如 `// === 1. 设备身份与加载 ===`），普通变量声明和自解释代码严禁写废话注释。

---

## 5. 三波分期实施路线图

### Wave 1：规则解绑、可信基线、最小扫描器与 7 项 P0 修复（可独立开新对话执行）

**范围严格锁定在本波，不进入 Wave 2 的大面积组件合并与 Wave 3 的全量 Hook 治理。**

1. **三仓保护与快照**：记录三仓状态，保存改前源码副本 `BASELINE_WORKSPACE` 并验证依赖解析，备份原始 `architecture-baseline.json` 与 `architecture-report.json`。
2. **规则与门禁解绑**：同步更新 [AGENTS.md](../../../../AGENTS.md)、[业务模块架构规范.md](../业务模块架构规范.md)、[rules.mjs](../../scripts/architecture/rules.mjs)、[report.mjs](../../scripts/architecture/report.mjs)、[managementArchitecture.test.mjs](../../tests/managementArchitecture.test.mjs) 与 [core boundaries.mjs](../../../../jetlinks-web-core/scripts/components/boundaries.mjs)（及 core 测试）。
3. **扫描器最小增量 + 本轮改前报告**：落地第 4.3 节 5 项确定性扫描能力与夹具测试，用同一版扫描器扫描 `BASELINE_WORKSPACE` 生成本轮改前报告。
4. **7 项 P0 行为复现与修复**：逐项为第 3.3 节 **P0-1 至 P0-7** 编写真实 Vue 挂载/异步竞态失败用例 → 实施最小修复 → 验证请求次数、订阅退订次数、状态写入与异常恢复；同步清理 `useIotDeviceDetailView` 重复 `...parentDeviceLink`、按三类核实收窄冗余返回字段，并完成涉及源码正则截取测试的保语义迁移。
5. **补齐触及文件的高信号中文注释**：本波实质修改的组件、Hook、Service 全部补齐第 4.4 节要求注释并过“状态与生命周期 4 问”审查。

**Wave 1 完成条件**：
- 规则修订与扫描器新夹具全部通过，原有确定性门禁保持有效（不把移除 300 行错误伪记为源码改善）；
- 7 项 P0 均有“改前可复现 / 改后通过”的真实行为测试证据，其中 `dd-hidden-access` 有明确的前后请求次数对照；
- 架构 `--check` 与 `--check-diff` 通过、触及范围与全量 TS 对比新增 0 诊断、模块全量回归新增 0 失败、`core` 公共组件门禁通过、受影响浏览器回归通过、设备模块独立副本构建通过。

---

### Wave 2：反碎片化合并与业务/函数链路压平（4 个独立小批次）

按收益和风险顺序分批执行，每批均输出改前/改后 **C（组件层数）/ F（调用跳数）/ R（阅读跳数）** 对照、补高信号中文注释与行为回归：

- **批次 2A · 告警、属性规则与单位资源（最高收益）**
  - 修复分层倒挂：告警 HTTP 契约归模块 API 层，规则加载/继承/保存/恢复/通知资源组装归领域 Service，编解码与条件转换归纯 Utils；将单位字典加载缓存与纯格式化解耦（纯函数显式接收字典，Hook 管响应式刷新）；保留 `alarmRecipientCache` 请求合并与作用域清理。
  - 组件反碎片化：挂载测试确认后移除不可达的 `DeviceAlarmSelectionSummary` 分支；评估将 `DeviceAlarmNotificationBlocks` 回并 `DeviceAlarmNotificationConfig`（保留关闭释放、草稿与焦点恢复）；消除 `IotDeviceAlarmConfigTab.vue`（12L）与 `IotDeviceAlarmTab.vue`（8L）纯壳包装，由 [统一详情宿主](../../views/device/list/components/IotDeviceDetailView.vue) 直接组合；保留 `PropertyRulesPanel` 与 `DeviceAlarmNotificationConfig` 跨页复用。
- **批次 2B · 统一详情、接入解析与 Modbus 映射/调试**
  - Modbus 选择性反碎片化：`MappingPoints` 回并 `ModbusMapping`、`CodecFields` 回并 `MappingPointCard`、`DecodedPayload` 回并 `DecodePanel`；内部直引真实 [ModbusMapping.vue](../../views/device/Instance/Detail/Parsing/ModbusMapping.vue)（兼容路径按外部消费者决定去留）；保留有真实复用的 `MappingCell`（2 处）、`MappedPayload`、`ByteCell`（2 处）。
  - **收口副作用违规**：消除 `MappingCell` 与 `CodecFields` 直接修改传入 `record` 字段的写法，统一向编辑 Hook 提交明确修改意图。
  - 重组 `IotDeviceDetailView` / `IotDeviceDefaultDetailContent`（消除整包 91 字段 `state` 透传，注意保护 `embedded` 与独立模式共用逻辑、路由离开守卫，以及 `edge-master-ui` 通过 [register.ts](../../register.ts) 消费 `IotDeviceDetailView` 与 `IotDeviceAccessDetailTab` 的公开契约）。
- **批次 2C · Agent、元数据引用与属性聚合**
  - 将 [useDeviceMetadataReferences.ts](../../views/device/Instance/Detail/useDeviceMetadataReferences.ts) 从 2,167 行 [clientTools.ts](../../views/device/Instance/Detail/clientTools.ts) 解耦，抽出纯元数据工具；
  - 内部直接引用 [agentTools/propertyAggregateTool.ts](../../views/device/agentTools/propertyAggregateTool.ts) 的领域实现，移除传统详情的 8 行兼容转出；保留确有消费者的聚合入口与 Agent 权限/分页/结果完整性契约。
- **批次 2D · 导入导出、产品选择、Inkling 与历史详情弹窗**
  - 将 `Import/product.vue`（60L，Wave 2D 已删除）适配逻辑收编进已有 Picker Hook（[useIotDeviceProductPicker.ts](../../views/device/list/hooks/useIotDeviceProductPicker.ts)），导入/导出共用会话直接使用 [IotAddDeviceProductStep.vue](../../views/device/list/components/IotAddDeviceProductStep.vue)，保留 [ProductCategoryTree.vue](../../views/device/Product/components/ProductCategoryTree.vue)（2 处运行时复用）与 [IotTreeNodeRow.vue](../../components/IotTreeNodeRow.vue)（3 处复用）；
  - 压平 `IotDevicePropertyDetailModal` → `IotDevicePropertyHistoryDetailModal` 弹窗套弹窗，保留共享只读值渲染与切设备/改时间范围关闭旧详情；
  - **保留 `InklingModal` 与 `InklingDevice` 各自职责边界**（`InklingDevice` 被 [Import/plugin.vue](../../views/device/Instance/Import/plugin.vue) 多选复用），内部绕过 2～3 行 `index.ts` 转出文件并将组合查询迁入 Service。

**Wave 2 完成条件**：原 68 条超深静态路径与新增真实/动态入口路径逐条有明确处置或留存依据；重点高频操作无未解释的 ≥8 跳跨文件链路；每批行为回归、架构检查与触及范围类型检查通过。

---

### Wave 3：大型业务会话职责理顺、共享抽离与全面验收

不再以“消灭全部千行 Hook / 压进 250 行”为验收条件，按职责清晰度与状态所有权分 4 组推进：

- **3A · 统一详情会话（`useIotDeviceDetailView`）**：在 Wave 1 瘦身与 P0 修复基础上，按“身份与主加载 / 实时快照与订阅 / Tab 导航与扩展 / 启停删除命令待办动作 / 标签草稿 / 旧 Metadata Store 兼容”拆出**平级**领域模块，配完整分段导览与 4 问注释；主 Hook 只做平级协调与 `ready` 编排。
- **3B · 传统详情会话（`useDeviceInstanceDetail`）**：先分离占比近半的 AI 助手工作流配置工厂（`DEVICE_DETAIL_AGENT_WORKFLOW_GUIDES` 等，Lines 266–875）与助手会话，再理顺 Tab、加载与状态订阅，严守旧菜单/私有化/公开 ref 兼容。
- **3C · 设备工作台（`useIotDeviceWorkbench`）**：先建立真实指标、Mock 适配器（根 `services/iotDevice.service.ts`）与占位值清单，收窄 14 个未消费返回字段，确认 `loadWorkbench` 是否可消除无用 Mock 等待，不擅自替换 Mock 为真实接口或扩写未启用功能。
- **3D · 两套 TraceLog 与其余审查池**：两套 TraceLog 抽取共享解析/格式化/裁剪纯工具并保留各自生命周期；`useIotDeviceAssetFilters` / `useIotAddDeviceDrawer` / `useDeviceAlarmPage` 厘清草稿、提交条件与步骤状态归属；核实 `IotDeviceConnectionTab.vue` / `IotDevicePropertyCardsTab.vue` 是否孤立；其余 P3（301～500 行内聚 Hook）逐项核查异步安全与注释后登记保留结论；`useIot2DeviceTypeMeta` 归类为配置常量。

**Wave 3 完成条件**：完成全量回归、全量类型诊断对比、core 公共组件门禁、全套浏览器回归、独立副本三种生产构建、文档与样板更新、前后量化与跳数对比交付。

---

## 6. 执行进度与跨对话恢复清单

每波或每小批完成后记录改动范围、实测命令与结果、未解决项和下一步。上下文压缩或跨对话交接时必须保留：`BASELINE_WORKSPACE` 路径、当前扫描器版本、已完成批次、测试迁移记录、失败日志位置与待决边界。

- [x] **Wave 1.1** 三仓状态归档、保存 `BASELINE_WORKSPACE` 与原始基线副本，核验依赖解析路径。
- [x] **Wave 1.2** 同步解除 `AGENTS.md` / `rules.mjs` / `boundaries.mjs` / 规范文档 / 测试夹具的 300 行硬限制。
- [x] **Wave 1.3** 落地扫描器最小 5 项增量与夹具测试，生成本轮改前报告（含 4 类入口与分层修正）。
- [x] **Wave 1.4** 完成 7 项 P0 行为复现测试、最小修复、保语义测试迁移与高信号中文注释，通过 Wave 1 验收。

> **Wave 1 完成记录（2026-12-18）**：
> - 证据目录：`VALIDATION_OUTPUT=/Volumes/SSD/work/jetlinks/.validation/phase3-wave1-20261218`；改前冻结副本：`BASELINE_WORKSPACE=$VALIDATION_OUTPUT/BASELINE_WORKSPACE`；构建冻结副本：`BUILD_WORKSPACE=$VALIDATION_OUTPUT/BUILD_WORKSPACE`。
> - 扫描器与基线：`before.json`（SHA-256 `a74e2a00...`）→ `after.json`，覆盖 `1,235` 源码 / `474` 组件，显式 `any` 由 `1,176 → 1,154`（-22），`--check-diff` `regressions: 0`、`resolved: 0`，如实暴露 5 条待 Wave 2A/后续治理的存量分层错误（2 条 `api-upward-import` + 3 条 `utils-upward-import`），原 `architecture-baseline.json` 与 `architecture-report.json` 保持原 SHA-256 未覆写。
> - 行为与全量验收：Wave 1 扫描器/P0/迁移测试 `124/124` 全过（其中 `dd-hidden-access` 真实挂载请求由 `20 → 10`，非接入页与切回概览均 `5 → 0`）；同口径全量回归 `246` 文件 `2,194` 项中 `2,175` 通过、`19` 失败（新增失败 `0`）；全量 `vue-tsc`（`NODE_OPTIONS="--max-old-space-size=8192"`）设备 `967 → 964`（-3）、core `329 → 329`（新增诊断 `0`）；`core` 公共组件 `check:components` / `typecheck:components`（938 文件 0 诊断）/ `test:components`（255/255）全过；浏览器回归（`management` 9 组、`eventHistoryDetail` 3 组、`metadataPopover` 7 项、`runtimePaginationSurfaces` 4 项）全过；`BUILD_WORKSPACE` 设备模块生产构建通过（`34.53s`）；三仓 `git diff --check` 通过。
> - Wave 2 衔接待决项：5 条存量分层错误（`alarm/api.ts`、`alarm/utils.ts`、`Metadata/Base/utils.ts`）进入 Wave 2A；同期工作区已存在外部并行引入的六组详情导航与概览属性预览改动（已完整保留且兼容，Wave 2B 合并详情内容时需基于最新 `IotDeviceDefaultDetailContent.vue` / `useIotDeviceDetailView.ts` 推进）；3 项既有测试（`functionSignature.test.mjs`、`pluginSave.test.mjs`、`propertyConditionValues.test.mjs`）存在非 ASCII 目录路径编码问题，后续可统一改用 `fileURLToPath`。
- [x] **Wave 2A** 告警、属性规则、通知与单位资源分层修复与反碎片化合并。
- [x] **Wave 2B** 统一详情、接入解析、Modbus 映射/调试反碎片化合并与副作用收口。
- [x] **Wave 2C** Agent、元数据引用与属性聚合拆解无意义文件依赖。
- [x] **Wave 2D** 导入导出、产品选择、Inkling 与历史详情弹窗链路压平，通过 Wave 2 验收。
- [x] **Wave 3A–3D** 统一详情、传统详情、工作台、两套 TraceLog 及长尾审查池职责理顺与注释补齐。
- [x] **Wave 3 终验** 全量回归、全量 TS 对比、core 门禁、浏览器验收、三种生产构建与文档/样板交付。

### Wave 2A 完成记录（2026-12-21）

**起点与保护**

- 本批证据目录为 `VALIDATION_OUTPUT=/Volumes/SSD/work/jetlinks/.validation/phase3-wave2a-20261221`。`BASELINE_WORKSPACE=$VALIDATION_OUTPUT/BASELINE_WORKSPACE` 从包含未提交文件的宿主工作区冻结，依赖解析见 `baseline-resolution.json`。`AFTER_WORKSPACE` 用于同口径回归，`BUILD_WORKSPACE` 仅在副本内执行设备模块构建。以下证据文件均相对于本批目录。
- 三仓均在 `2.21`。宿主 `dbc2431f` 保留 14 项子模块状态，设备模块 `6bc3449d` 改前干净，core `4e2ae3cb` 保留 8 个未跟踪文件。清单见 `git-status/`。未改 core、扫描器、Wave 1 证据及原始两份架构 JSON，校验见 `hashes-before.txt`、`original-docs/`。本批未提交、推送或创建 PR。

**分层与兼容**

- [设备告警 API](../../api/deviceAlarm.ts)、[指标告警 API](../../api/metricAlarm.ts) 和 [属性统计 API](../../api/propertyRuleStatistics.ts) 管 HTTP 契约。[告警 Service](../../views/device/alarm/service.ts) 组装可见通知资源和设备库还原，[属性规则 Service](../../views/device/components/PropertyRules/service.ts) 管查重、有效快照、局部写入和恢复。设备空链仍覆盖产品，确认恢复才删除设备覆盖。条件、编解码和单位格式化保持纯函数，单位加载合并请求，刷新用请求身份隔离旧结果。
- `consumers-before.txt` 和 `before.json` 核实 `Metadata/Base/utils.ts` 的两个内部消费者只取 `sourceType`，SaaS 只取 `getMetadataItemByType`、`limitsMap`。四个存储策略调用方均已直引 `hooks/useStorageType`，移除无注册、无调用方的废弃 `useStoreType` 转出。保留历史 `updata` 键和现有跨模块入口。
- 合并前挂载确认行内只显示人数，表单使用 core 的 `SelectionSummary`。删除未挂载的旧摘要和专用测量 Hook，旧宽度算法保留纯函数契约测试。渠道和接收类型两段单消费者布局并入 [通知配置](../../views/device/alarm/components/DeviceAlarmNotificationConfig.vue)，人员选择器仍拥有独立分页、重试与焦点。轮换作用域时 `alarmRecipientCache` 以代次和 Promise 身份防止旧回调写入或清除新请求。两个详情 Tab 无外部或动态消费，保留 `PropertyRulesPanel` 和通知配置跨页复用。

**逐操作跳数**

沿用 `routes-before.md` 的 C/F/R 口径。C 从实际路由计业务组件，F 从操作处理函数计到目标写入或 API，R 从入口计跨文件的边。弹窗不重置深度，事件在绑定宿主定位，纯插槽排版另列。完整路径和旁支审查见 `routes-after.md`。

| 用户操作 | 改前 C/F/R | 改后 C/F/R | 保留的边界 |
| --- | --- | --- | --- |
| 设备详情进入属性规则 | 5/3/7 | 4/3/6 | 宿主授权、真实产品 ID、设备覆盖 |
| 设备详情进入告警记录并读取规则 | 5/3/7 | 4/3/6 | 保留设备 key，切设备重建会话 |
| 卡片保存 / 确认恢复继承 | 6/2/8 | 5/2/7 | 编辑器保管草稿，Service 区分 PUT 和 DELETE |
| 全局卡片编辑到草稿 | 3/4/3 | 3/2/3 | 复用工作区互斥，去掉两次回调包裹 |
| 全局编辑保存 | 3/4/5 | 3/4/4 | 读链与写入同一 Service，写前复核授权 |
| 行内切换渠道 | 8/2/8 | 6/2/6 | 属性表单与通知编辑器各有复用者 |
| 行内人员远程搜索 | 10/2/11 | 7/2/9 | 每渠道独立搜索，关闭作废候选页 |
| 行内已选 ID 回填 | 10/3/12 | 7/3/10 | 共享请求合并与授权失效 |
| 全局表单切换渠道 | 5/2/5 | 4/2/4 | 空渠道与行内开关含义不同 |
| 全局表单人员搜索 | 7/2/8 | 5/2/7 | 同一选择器，表单复用公共姓名摘要 |
| 全局表单已选 ID 回填 | 7/3/9 | 5/3/8 | 多处回显共用授权范围内的缓存 |

- 超目标项已逐条复核。行内渠道和选人仍为 C6、C7，两层纯排版 `PropertyRuleStage`、`PropertyRuleLine` 另计。卡片初始化含动作回溯 R8，行内部门和角色 R9，分组摘要回填行内 R11、全局 R8。保留按可见卡片创建的编辑器、按需目录、独立选择器和跨页共享的摘要。全局编辑的通知与物模型读取分支 F5，包含互斥、草稿初始化和资源装配。设备库恢复从独立按钮 Hook 计 F2/R2，回填前重查可见行的分支 F5，无主路由消费。
- `list/Detail/index.vue` 整体静态路径 118 条，超过五层的路径 91→86，最大静态深度 11→11，扣除纯转出后 11→10。该入口包含后续批次场景。

**实测验收与测试迁移**

| 验收 | 结果与证据 |
| --- | --- |
| 架构 | `audit-management.mjs` 的 SHA-256 前缀 `a42c69d2`。同版扫描冻结副本得到 `before.json`（`17da28f4`），`--check` 由 5 条错误变为通过，API 逆向 2→0、Utils 逆向 3→0。`--baseline …/before.json --json …/after.json --check-diff` 新增 0、解决 5。源码 1,271→1,268、组件 489→484、显式 `any` 1,157→1,147、审查候选 634→626，外部消费 115 不变。见 `audit-before.txt`、`audit-check.txt`、`audit-diff.txt` |
| 行为 | `node modules/device-manager-ui/scripts/test-alarm-workspace.mjs` 270/270。入口、菜单、筛选、详情和概览等定向测试 63/63，设备分析属性规则 18/18。各组有重叠，不累加。见 `alarm-after.log`、`targeted-after.log`、`agent-final.log` |
| 类型 | `NODE_OPTIONS="--max-old-space-size=8192"`，`vue-tsc 3.1.5 --noEmit --pretty false`。全量设备 956→955、core 271→271，新增均 0。定向生产文件 52→48，直接诊断 1→0，依赖诊断 328→328。一条 TS2367 仅字符串联合展示顺序变化，源码、行列相同。四个触及的 TS 测试文件仍有 17 条原诊断。见 `tsc-diff-summary.json`、`tsc-diff-raw.json`、`tsc-*.txt`，全量仍非零退出 |
| 模块回归 | `test-management-regression.mjs` 覆盖 267 个文件。含中文路径的改前副本 2,274 项通过 2,253、失败 21，宿主改后 2,293 项通过 2,274、失败 19。纯英文路径 2,283 项失败 18→2,302 项失败 16。按用例名和出现次数比较，两组新增失败均为 0。三项路径相关差异在改前改后均存在。失败明细见 `test-diff-summary.json` 和 `tests-{before,before-hostpath,after,after-ascii}.log` |
| 浏览器与构建 | 隔离 Chrome 的通知交互 4/4、历史详情 3 组、物模型弹层 7 项、宿主分页 4 项通过。管理页脚本改前改后都在第 60 行等待产品卡片超时，实测视口 852px 呈现表格。仅在证据目录临时改用 562px 视口，两边均复现一项 KeepAlive 虚拟列表高度差异（11,136px 与预期 5,568px）。原脚本未修改。见 `browser/`。使用模拟传输，未验证登录宿主与真实后端投递。独立设备生产构建通过（12.82s，保留 Vite 警告），见 `build-device.log`。设备模块 `git diff --check` 通过 |

- **测试迁移**　先在 `mounted-pre-merge.log` 保留新旧并行的 15 项通过证据，再将 `alarmWorkspaceView`、`alarmButtonMenuPermissions`、`deviceAlarmLayout` 的标签和调用源码匹配改为真实 SFC 挂载、事件、授权和请求参数断言。保留 CSS 与发布禁用项检查。`alarmRecordFilterTerms` 用真实挂载验证卸载，概览和看板替身改为 Service 入口。`mounted-before.log` 记录了未传 Boolean 导致全局卡片无法下钻，现仅全局显式开通该入口，设备内保持关闭。`new-save-before.log`、`units-before.log`、`view-lifecycle-red.log` 记录查重互斥、字典竞态、切库和人员浮层释放的改前失败。新增 KeepAlive、失败重试、权限切换及模拟启用指标源的共享草稿回归，生产指标开关不变。
- **Wave 2B 衔接**　重新冻结届时的三仓工作区。合并详情内容时保留现有六组导航、概览属性预览、嵌入与独立模式、扩展表单路由离开守卫和 `edge-master-ui` 注册契约。配置页用 `device.productId` 与宿主 `canUpdate`，记录页按 `device.id` 重建，不能恢复旧壳或隐藏挂载接入内容。管理夹具的产品断点和高度差异单独跟踪。本批未改接入解析、Modbus 或详情整包状态。

### Wave 2B 完成记录（2026-12-21）

**工作区与证据**

- 证据目录为 `VALIDATION_OUTPUT=/Volumes/SSD/work/jetlinks/.validation/phase3-wave2b-20261221-172517-mWQrzX`。改前从宿主连同未提交文件冻结 `BASELINE_WORKSPACE`，另保留含中文路径的等价副本。依赖实际解析见 `*-resolution.json`。以下证据名均相对于该目录。
- 开始时三仓均为 `2.21`，宿主 `dbc2431f` 有 14 项子模块状态，设备仓 `3ec81ecd` 干净，core `154c4001` 有 8 个未跟踪文件。网关仓 `aaadce80` 只读。期间外部菜单提交使设备仓前进至 `03339b01`，仅涉及 `baseMenu.json`，其他子模块也有并行变化。保留这些变化，未暂存、提交、推送或创建 PR。三仓和子模块记录见 `git-status/`，原始两份架构 JSON、扫描器及 core 未跟踪文件的摘要不变。
- `AFTER_WORKSPACE` 和 `BUILD_WORKSPACE` 从改前副本仅叠加本批文件，清单见 `frozen-changes.json`。另从含并行菜单提交的宿主冻结 `LATEST_WORKSPACE` 复核设备构建。未改 core、网关、外部 CLI 或既往证据。

**合并及边界**

- [统一详情](../../views/device/list/components/IotDeviceDetailView.vue) 直接承载默认正文、待办、标签与规则弹层。当前详情 Hook 展开后为 72 项，包含 `ready`、翻译及父设备字段。改前正文、头部和弹层都能读整包状态。改后正文和弹层直接使用宿主引用，头部只收 22 项摘要，标签插槽只收 12 项编辑契约。字段名静态交叉核对见 `fields-{before,after}.json`，类型声明及 CSS 同名词不作为运行时消费证明。未清理大型 Hook 的其他返回项。
- 独立页保留六组导航、概览属性预览、扩展表单离开和路由更新守卫、自定义详情、连接观察及异步等待前的助手注册。嵌入页沿用外层导航、授权和助手，保留 `metadata-changed`。[注册入口](../../register.ts) 的 `IotDeviceDetailView` 及 `IotDeviceAccessDetailTab` 均保留。只在接入页挂载配置和凭证，告警规则用真实 `productId`、宿主更新权限，记录页按设备 ID 重建。
- `MappingPoints` 并入 [ModbusMapping](../../views/device/Instance/Detail/Parsing/ModbusMapping.vue)，`CodecFields` 并入 [MappingPointCard](../../views/device/Instance/Detail/Parsing/modbus/mapping/MappingPointCard.vue)，`DecodedPayload` 并入 [DecodePanel](../../views/device/Instance/Detail/Parsing/modbus/debug/DecodePanel.vue)。专用样式随实现迁移。全仓检索和注册核对后移除 5 行默认转出，内部运行时和类型直引。保留属性、寄存器和编码三处共用的 `MappingCell`、独立映射网格 `MappedPayload` 及字区和位区共用的 `ByteCell`。
- [编辑会话](../../views/device/Instance/Detail/Parsing/modbus/mapping/useMappingEditor.ts) 按当前行身份处理字段意图，旧行事件失效，组件只读。地址、编码、掩码、布局、缩放、精度和读写权限保持原有联动。[解析会话](../../views/device/list/components/device-detail/useIotDeviceParsingTab.ts) 首次进入及重载各读取一次设备配置，同一目标的点位复用本次响应，手动切回重新读取。产品和传统入口保留原有请求和离开确认归属。
- 配置会话管理保存锁及已提交快照，保存中重载不能解除锁，后续编辑仍属草稿。身份变化、停用和销毁分别处理旧读取、调试结果与本地草稿。停用取消未完成的读取和解码，恢复只补未完成的工作，不自动重发编码。已发出的保存仍按原目标和代次确认。分栏释放监听并恢复原光标和选区。职责、触发、失效、释放复核见 `hook-review.md`。

**操作路径**

C 计真实业务组件，F 计事件或异步回调到目标的调用边，R 从入口计跨文件阅读边。改前纯转出只计 R。表中保存和离开采用包含解析 Hook 的完整 R，和改前初记的编辑器分支相差一跳，前后使用相同修正。分支和逐文件依据见 `routes-before.md`、`routes-after.md`。

| 操作与终点 | 改前 C/F/R | 改后 C/F/R | 保留理由或变化 |
| --- | --- | --- | --- |
| 概览页签接收预览 | 4/3/4 | 3/3/4 | 原详情会话取数 |
| 进入接入并查询配置或凭证 | 5/3/7 | 4/3/6 | 各请求累计次数为 0、1、1、2 |
| 解析器首次读取设备配置 | 5/2/7 | 4/2/5 | 直接定位模块 API |
| 初始化设备点位 | 6/2/9 | 5/1/6 | 复用同次配置，消除第二次 GET |
| 新增点位 | 7/0/9 | 5/0/6 | 列表直接调用编辑会话 |
| 复制或删除 | 8/1/10 | 6/1/7 | 保留独立卡片和按行操作 |
| 更新属性 | 9/1/11 | 7/1/8 | 共享控件，属性及元数据同次更新 |
| 写入寄存器地址 | 9/0/9 | 7/1/8 | 收口写入，含布局联动为 7/2/9 |
| 写入编码类型 | 10/0/10 | 7/1/8 | 编码复用行内控件，含联动为 7/2/9 |
| 字节序、缩放与小数位 | 9/0/9、9/1/11 | 6/1/7、6/2/7 | 保留空值、零值和数值边界 |
| 设备顶部保存 | 5/2/10 | 4/2/8 | 复用设备与产品的配置快照契约 |
| 离开解析并放弃草稿 | 4/3/10 | 3/3/8 | 打开确认 F2，放弃回调 F1 |
| 离开弹窗选择保存 | 4/2/11 | 3/2/9 | 共用守卫负责互斥、失败留窗与保存后复核 |
| 输入与自动解码 | 8/2/11 | 7/2/8 | 独立输入、模拟基址及防抖会话 |
| 解码映射与字节展示 | 10/1/10 | 8/1/7 | 字区与位区共用字节格，普通回退在面板内完成 |
| 报文回填 | 7/0/9 | 6/0/7 | 保留独立确认、批量拆分和预览 |
| 读写编码调试 | 7/1/10 | 6/1/7 | 输入隔离与分帧展示 |
| 传统实例或产品编辑编码 | 7/0/6 | 5/1/6 | 含动态注册与协议联动的 R10→8 |
| 网关内嵌规则 | 5/0/5 | 4/0/4 | 保留跨仓注册入口 |
| 详情告警配置和记录 | 4/3/6 | 3/3/5 | 延续 Wave 2A 的权限与作用域 |

- 统一详情路由同步路径 118→117，超过五层 86→62，最大静态深度 11→8，扣除纯转出后 10→8。公开详情入口最大实际深度 9→7，公开接入入口 7→6。两个动态页签 `Parsing`、`DataAnalysis` 分别由 6→5，超过五层各由 2→0。32 个已知动态页签全部解析。
- 剩余 62 条逐路径列入 `residual-depth.md`，其中 Modbus 9、脚本调试 1、子设备 10、概览 8、属性规则 32、数据历史 2。保留独立编辑器、公共控件和注册边界。C、R 仍有超目标路径，主操作无 F 超过 4。完整树见 `paths-before.json`、`paths-after.json`。

**验收与测试迁移**

| 验收 | 实测与证据 |
| --- | --- |
| 架构 | `before.json` 摘要前缀 `fc07df59`。同版扫描器 `--check` 通过，确定性错误、API 逆向、Utils 逆向、同步循环及 `--check-diff` 新增回归均为 0。源码 1,268→1,262，组件 484→478，单消费者短组件候选 138→135，显式 `any` 1,147→1,146。审查候选 626→628，新增项集中在 Hook 生命周期和独立组件边界，见 `architecture-review.json` 及 `hook-review.md` |
| 行为 | `targeted-final.log` 278/278，`alarm-final.log` 270/270，架构夹具 15/15，各组不累加。另跑助手、订阅和标签时间共 27 项通过 26 项。网关助手既有断言要求传入 `tabs`，改前改后单跑均为 7/8，保留该断言和网关现有代码，见 `agent-{before,after}.log` |
| 类型 | Node 22.23.3，pnpm 12.11.2，TypeScript 5.8.3，vue-tsc 3.1.5，`NODE_OPTIONS="--max-old-space-size=8192"`，实际堆上限 8,240 MiB。触及生产文件 22→16，直接诊断 0→0，依赖 374→374。全量设备 945→945、core 266→266。归一路径与行列后无新增诊断，三个类型项目仍因存量诊断非零退出。见 `tsc-diff-summary.json` |
| 模块回归 | 267→269 个文件。中文路径 2,293 项通过 2,274、失败 19 → 2,309 项通过 2,290、失败 19。英文路径 2,302 项通过 2,286、失败 16 → 2,318 项通过 2,302、失败 16。文件、用例、错误首行及次数同口径一致，新增失败 0。三项路径差异仍在。见 `test-diff-summary.json`、`test-failure-identities.json` |
| 浏览器 | 本地真实 SFC 夹具 15 个检查点，覆盖导航、单次读取、保存零值和 false、解码、回填、写属性编码、离开关闭或放弃、拖拽释放、切设备、嵌入和产品工具栏，见 `browser/verification.json`。历史详情 3 组、元数据弹层 7 项、宿主分页 4 项通过。管理脚本改前改后均等待产品卡片 60 秒超时。诊断副本将产品视口从 852px 收窄至 562px，设备表格、卡片、权限和失败重试均通过，产品 KeepAlive 列表高度仍为 11,136px，期望 5,568px。原断言未改。未覆盖登录宿主、真实后端及实体设备 |
| 构建与保护 | 两份独立副本设备模块生产构建均通过，耗时 16.16s 和 13.46s，保留 Vite 警告。见 `build-device.log`、`build-latest.log`。宿主、设备、core 的 `git diff --check` 均通过。未执行 SaaS 和私有化整站构建 |

- **先测后改**　`mounted-pre-merge-green.log` 保留合并前 98 项通过证据。`red-before.log` 锁定只读行写入、旧锁、草稿串设备、过期配置及拖拽泄漏。随后 `suspend-red.log`、`encode-red.log`、`duplicate-red.log` 分别复现重载解锁、停用后读写回流和重复 GET。新增 [详情挂载](../../tests/deviceDetailHost.test.mjs) 及 [映射工作区](../../tests/modbusWorkspace.test.mjs)。原头部、设备 ID 映射、助手归属的源码正则转为组件事件与 Hook 行为断言，接入和告警改挂真实异步详情宿主，映射规则通过编辑意图验证。保留独立路由注册、权限、失败及样式契约。
- **Wave 2C 衔接**　基于届时最新工作区重新冻结，先核对网关助手 `tabs` 的存量测试和实际注册契约。仅推进 Agent、元数据引用和属性聚合，保留权限、分页、结果完整性、嵌入模式和独立详情各自的助手归属。产品断点、列表高度、历史路径编码和全量类型债务分开追踪。本批未改 Agent 生产实现、元数据工具或聚合入口。

### Wave 2C 完成记录（2026-12-21）

**工作区和基线**

- 本批以 `VALIDATION_OUTPUT=/Volumes/SSD/work/jetlinks/.validation/phase3-wave2c-20261221-194940-I4JhZL` 保存证据。以下文件及副本目录均相对于该目录。`BASELINE_WORKSPACE` 和 `原型/saas-runtime-ui` 分别冻结英文、中文路径的完整改前源码，含已有未提交文件。`AFTER_WORKSPACE` 用于英文改后对照，中文改后直接在宿主验收。生产构建只用 `BUILD_BEFORE_WORKSPACE` 和 `BUILD_WORKSPACE`。绝对路径、版本、实际命令及退出码见 `env.txt`、`resolve-*.log`、`commands.txt` 和同名 `.exit`。
- 宿主、设备、core、网关、AI 前端均在 `2.21`，依次为 `dbc2431f`、`597f3a16`、`154c4001`、`aaadce80`、`e741c5c4`。设备仓开始干净，领先远端 3 个提交。保留宿主 21 项子模块状态、core 8 个未跟踪文件及外部 CLI 的 12 项既有状态。网关、core、AI 前端和 CLI 只读。32 仓分支、HEAD、最近提交、未提交状态及变更文件摘要见 `status-{before,after}.json`、`workspace-verification.json`。未暂存、提交、推送或创建 PR。
- 两份冻结清单均为 21,631 个文件，比较时剔除 Git 指针、依赖和根构建目录。改后清单为 21,633 个文件。副本各自解析 Vue 3.5.25、esbuild 0.27.7、Vite 8.4.4、TypeScript 5.8.3、vue-tsc 3.1.5、workspace 包和可用源码别名，未回指宿主。Node 22.23.3，pnpm 12.11.2。生产代码和测试与验收及构建输入逐文件一致，计划记录在验收后追加。
- 扫描器前后均为 schema 1，`audit-management.mjs` SHA-256 为 `a42c69d270fb4ddf4b529257909416e95bb59ea7472665ce8036ec01994d045f`。本轮 `before.json` 为 `83ed6334cd951ac7bc63fdfd32e0ecad5a67ae6e16cd67c336f157a3771d9154`，`after.json` 为 `67e16d9ae7beed9a5235c71582a2edfb70cb2242e8486227e0a13c0c971c0f63`。原始基线和报告 SHA-256 分别仍为 `b024d0ff85dab265a65427115de70199b0b32f23cccbaf327ea6045b1cc89212`、`b4f3c29c80d8a57f3461637d7b46cd78343f030971b01f53e3fc2391539d4bd9`。各扫描脚本清单见 `hashes-before.txt` 和 `hashes-final.log`。

**实施与消费边界**

- [纯元数据工具](../../views/device/agentTools/deviceMetadata.ts) 由 [引用 Hook](../../views/device/Instance/Detail/useDeviceMetadataReferences.ts)、[传统详情运行时](../../views/device/Instance/Detail/clientTools.ts) 和 [Domain 工具](../../views/device/Domain/agentDeviceDomainTools.ts) 直接消费。共享解析、四区筛选、计数、按区采样、类型与访问方式展示、先匹配后限制的搜索和 Markdown 表格转义。非对象占位不进入候选，JSON 保留原序、零值、空值和扩展字段。Domain 保留设备与产品菜单、显式主体、派生模型、分隔符及旧事件回退。传统运行时按实例绑定翻译函数，移除共享 `currentT`，保留会话 `upload` 和历史 `writeText`。模型内联每区默认 40、最多 120，指定路径才从原快照写出完整选区。未授权、拒写、无效回执和缺少文件服务均有独立验证。
- 引用 Hook 从运行时导入 5 项改为直读纯工具。按 esbuild 去类型后递归解析本地静态导入和转出，含入口的文件 157→2，API 18→0，core 124→0。第三方包和未解析资源分列，改前有一个图标资源别名，改后仅外部 Vue，纯工具零导入。此数不等于整页打包体积。[传统详情会话](../../views/device/Instance/Detail/useDeviceInstanceDetail.ts) 仍创建真实 Agent，模型替换、语言变化和恢复时按所有者刷新参数快照。保留先取 120 条再去重、输入框筛选与插入。见 `closure-{before,after}.log` 和 [真实引用及输入框测试](../../tests/deviceMetadataReferences.test.mjs)。
- 宿主、其他模块、外部 CLI、注册表、别名、动态路径、类型、测试及文档核查结果见 `consumers-{before,after}.log`、`remaining-final.log`。传统详情的 8 行聚合转出仅被同目录运行时引用，已删除并修正第 5 节链接。5 项旧纯函数及常量导出也无剩余消费。传统与 Domain 直引 [共享聚合工厂](../../views/device/agentTools/propertyAggregateTool.ts)，保留 `createDevicePropertyAggregateTool`、输出声明和时间范围类型。统一详情与通用分析保留 [多指标领域服务](../../agentCapabilities/deviceAnalysis/deviceProperty.service.ts)，前者绑定页面设备，后者仅传业务参数，避免将项目执行上下文误作模型解析器。
- 四个入口共用[历史分页和回执检查](../../agentCapabilities/deviceAnalysis/devicePropertyAggregate.support.ts)。各自保留授权、时间解析、时区、点数限制、别名、单位、坐标及接口条件。轨迹从第 0 页按时间升序读，每页最多 1,000 条，多个复杂属性共享 10,000 条原始记录预算。空白总数按未知处理，缺页或未知总数撞限保留部分状态，异常及明确拒绝不得伪装为空页。传统与 Domain 先校验动态字段再生成记录流，避免流描述符被当作数据行而丢失绑定。非空桶无有效绑定时标记为部分结果。验证了 500 条流式记录完整消费、3,800 行超预算自动交付完整 JSON，以及拒写和缺回执降为部分结果。仅工厂已配置的路径解析器可指定聚合流路径，未给页面新增输入。
- [统一助手会话](../../views/device/list/agent/useDeviceDetailAgent.ts) 在异步等待前准备，按项目、设备、页签和本实例占位或链接处理器判断归属。停用暂停发布，恢复复核主体，切换、清空、卸载和迟到应答不影响接管者。页面模型优先，同一作用域缺失模型合并在途请求，失败可重试，换设备、换会话隔离。嵌入视图不重复注册，网关由页面级 [DeviceDetailAgentHost](../../views/device/list/agent/DeviceDetailAgentHost.vue) 持有。传统详情保留独立会话，未拆工作流配置工厂。
- [工具行为测试](../../tests/deviceMetadataAgent.test.mjs) 用现有 Agent 加载器执行真实生产工厂、编译器和交付逻辑。[生命周期测试](../../tests/deviceDetailAgentLifecycle.test.mjs) 的模型源码截取与 VM 片段已迁到真实工具，保留单一模型入口、文件输出声明、URI、完整内容及失败语义。补充真实 Vue、Pinia、KeepAlive、网关同树挂载、设备交接和旧回调隔离。改前复现及分步失败见 `vue-pre-refresh.log`、`lifecycle-owner-red.log`、`agent-stream-red.log`、`general-red2.log`、`fields-red.log`、`binding-red.log`、`paging-red.log`。四组工具 ID 和顺序保持 39、6、28、13 项。相关声明仅补齐 Domain 的 `timeRange` 说明及其 schema 投影，见 `contracts-diff-summary.json`。

**操作跳数**

C 从真实业务组件入口计层数，纯工具记 —。F 从指定业务回调计至写入、返回或 API，R 从页面或工具适配器计另需打开的文件，纯转出只计 R。`routes-before.md` 为开工记录，`routes-after.md` 对改前和改后统一补计错误回调、API 转出和注册表，列出逐文件、逐函数依据和完整长路径审查。

| 操作 | 改前 C/F/R | 改后 C/F/R |
| --- | --- | --- |
| 传统详情注册、释放 | 1/2/2、1/1/2 | 1/2/2、1/1/2 |
| 初始化引用、切换或刷新模型 | 1/1/3 | 1/1/3，补齐只换模型时的发布 |
| 生成四区候选、输入框插入 | 1/3/3、1/1/0 | 1/3/3、1/1/0 |
| 模型 JSON、Markdown、指定路径写入 | —/2/0、—/2/0、—/2/0 | —/2/1、—/3/1、—/2/0 |
| 传统及 Domain 搜索类型展示 | —/3/0 | —/2/1 |
| 传统标量、Domain 标量到 API | —/1/3、—/1/2 | —/1/2、—/1/2 |
| 传统与 Domain 轨迹读取 | —/2/4、—/2/3 | —/3/4、—/3/4 |
| 传统聚合生成记录流 | —/1/4 | —/1/3 |
| 统一详情标量、轨迹，含领域错误处理 | —/5/6、—/7/7 | —/5/6、—/7/7 |
| 通用分析标量、轨迹 | —/4/3，解析器处中止 | —/5/5、—/7/6 |
| 统一详情读页面模型、缺失补查 | —/2/4、—/4/6 | —/2/4、—/4/6 |
| 独立详情注册、释放 | 2/3/3、2/2/3 | 2/3/3、2/2/3 |
| 网关嵌入禁用、页面注册、页面释放 | 3/2/4、2/3/4、2/2/4 | 3/2/4、2/3/4、2/2/4 |

- 较长支线已逐项复核。嵌套类型展示 F5 后按数据递归。包含工具编译调度时，传统标量 F3→4、轨迹 F4→6。统一与通用的领域错误捕获、分页和缺模型加载保留，完整补查最长 F8。跨模块发布到输入框 R10，含纯计算 R12，分别归详情、Store 与 AI 会话。完整聚合声明、校验和交付 R8，统一详情组装至轨迹查询 R9。保留跨仓注册、主体授权、生命周期、分页和证据校验，移除无消费转出。未把这些路径计成短链或据此提前完成整个 Wave 2。

**验收与保留问题**

| 验收 | 改前 | 改后 | 增量和证据 |
| --- | --- | --- | --- |
| 扫描 | 1,262 文件、478 组件、135 单消费者短组件、628 审查、1,146 个显式 any | 1,262、478、135、627、1,118 | 确定性错误、API/Utils 逆向、同步循环、回归及新增候选均 0。原有两个大型 Hook 候选仍在。`architecture-diff-summary.json` |
| Agent、引用、架构用例 | Agent 204/204 | Agent 224/224，引用 6/6，架构 15/15 | 新增工具 20/20，13 组单跑均通过。`targeted-results.json` |
| 五文件定向、生命周期单跑 | 48/49、7/8 | 53/54、11/12 | 两者均仅存同一网关失败，退出 1。`directed-*.log`、`agent-*.log` |
| vue-tsc 设备、core、触及范围含依赖 | 945、266、538，直接 10 | 935、266、528，直接 0 | 堆参数 8,192 MiB，实际上限 8,240 MiB。均退出 2。归一化根路径和行列后比对文件、错误码、原因及次数，新增 0。`tsc-diff-summary.json` |
| 完整回归，中文路径 | 2,290/2,309，失败 19 | 2,341/2,360，失败 19 | 新增 0，退出 1。`tests-before-zh/`、`tests-after/` |
| 完整回归，英文路径 | 2,302/2,318，失败 16 | 2,353/2,369，失败 16 | 新增 0，退出 1。`tests-before/`、`tests-after-ascii/` |
| 独立设备模块构建 | 11,550 个模块，退出 0 | 11,550 个模块，退出 0 | 两次均有模块插件加载、动态导入和分块提示，见 `build-before.log`、`build-device.log` |

- 完整回归发现 269→271 个文件，无移除或跳过。增量 51 项含 Agent 聚合入口和按文件入口的重复执行。按文件、用例、错误首行和次数比对，未消除或新增失败。中文路径的编码差异涉及 `functionSignature`、`pluginSave` 和 `propertyConditionValues`，其余存量及完整报错见 `test-diff-summary.json` 和逐命令日志。传统运行时加载时出现的两条旧日志输出声明提示，改前改后均定位到 `deviceLogToolContract.ts` 第 45、62 行，见 `stack-{before,after}.log`，未触及日志工具。
- **网关独立存量缺陷**　页面默认 `runtime`，实测动态范围含 `thing-model`、`messages` 等。网关仅传设备 ID 及详情，助手回退统一详情 `overview`、`logs` 等，拒绝实际页签且可能接受无效链接。[公开约定](../设备助手工具契约.md) 要求嵌入方传自身范围。`gateway-history.log` 和 `device-history.log` 分别记录网关 `8367e66`、设备 `2b74c510` 的历史。独立挂载 `gateway-{before,after}.log` 均复现，原 tabs 断言保留。按用户确认，网关只读，此项独立跟踪，允许其余验收通过后完成 2C。后续跨仓由网关传实际可用的动态 `tabs` 和 `defaultTab`，验证授权变化、链接和工具导航后再迁移该断言。
- 交互覆盖真实 Vue 生产组件、Hook、输入框和工具运行时，使用本地渲染器与受控网络、会话文件等外部边界。未验证真实登录路由、浏览器布局或生产后端，未执行设备写入、控制或告警处置。未处理上批管理浏览器夹具、历史类型债务或其他模块存量错误。
- **Wave 2D 衔接**　下批基于届时实际工作区重新冻结，保留中英文路径对照和网关独立缺陷。仅在下一批进入导入导出、产品选择、Inkling 和历史详情弹窗。传统详情工作流与整个助手会话的分离仍归 Wave 3B。

#### Wave 2C 独立复核与补修补充记录（2026-12-22）

- **起点与证据目录**：针对已提交并推送的 `985ff54d`，在独立证据目录 `/Volumes/SSD/work/jetlinks/.validation/phase3-wave2c-audit-20261222-101349-86042` 下由多个限定范围 Codex 子代理独立完成代码复核、问题补修与终验复跑。当前宿主 `dbc2431f`（保留 21 项既有子模块状态）、设备仓 `985ff54d`（本轮补修以未提交修改交付）、core `d238fa44`（保留 8 个既有未跟踪文件，只读未改）、网关 `aaadce80`（只读未改）。原始 `architecture-baseline.json`、`architecture-report.json` 及 `audit-management.mjs` 摘要均保持原值不变。
- **独立复核检出与闭环处置（原始 2 P0 + 15 P1：设备侧完全闭环 2 P0 + 12 P1，设备侧已修/Core 只读保留 2 P1 [`A1`、`B08`]，跨仓只读网关存量独立跟踪 1 P1 [`C1-4`]）**：
  - **元数据、导出回执与 Domain 主体（`review-a-metadata` 0 P0 / 4 P1：`A1–A4`，其中 `A2–A4` 完全闭环，`A1` 设备侧已修、Core 原始值回执只读保留）**：[clientTools.ts](../../views/device/Instance/Detail/clientTools.ts) 拒绝非对象/数组/`success:false`/空白定位的模型文件回执并保留旧协议兼容；[deviceMetadata.ts](../../views/device/agentTools/deviceMetadata.ts) 与 [useDeviceMetadataReferences.ts](../../views/device/Instance/Detail/useDeviceMetadataReferences.ts) 统一 `id`/`key` 与 `valueType`/`dataType` 兼容、保留数值 `0`、搜索先过滤无标识项再限量；[agentDeviceDomainTools.ts](../../views/device/Domain/agentDeviceDomainTools.ts) 禁止显式 `subjectType: 'device'` 缺 `deviceId` 时静默改查产品。
  - **助手生命周期与缺失模型解析（`review-c-lifecycle` 1 P0 [`C0-1`] / 4 P1 [`C1-1–C1-4`]，其中 `C0-1`、`C1-1–C1-3` 完全闭环，`C1-4` 跨仓只读网关 `tabs` 独立保留；另含 `review-b` 的 `B07` 闭环）**：[useDeviceDetailAgent.ts](../../views/device/list/agent/useDeviceDetailAgent.ts) 修复旧宿主失主后因页面对象刷新抢回共享 AI Store 的回归（C0-1）、阻止跨项目切换混绑旧设备（C1-1）、并在 KeepAlive 停用时取消本实例在途 `queryAgent` 查询（C1-2）；[iotDeviceApiAdapter.ts](../../views/device/list/services/adapters/iotDeviceApiAdapter.ts) 保留 UI 四区空数组并通过来源标记区分缺失/非法模型与合法空模型，同时统一对象与 JSON 分区补全（C1-3）；[deviceAnalysis.shared.ts](../../agentCapabilities/deviceAnalysis/deviceAnalysis.shared.ts) 先校验外层拒绝回执及返回设备 ID 匹配再解包缓存（B07）。
  - **属性聚合契约、分页与绑定交付（`review-b-aggregate` 1 P0 [`B01`] / 7 P1 [`B02–B08`]，其中 `B01`、`B02–B07` 完全闭环，`B08` 设备侧已修、Core `model-evidence` 落盘只读保留）**：[propertyAggregateTool.ts](../../views/device/agentTools/propertyAggregateTool.ts) 与 [propertyAggregateSupport.ts](../../views/device/agentTools/propertyAggregateSupport.ts) 复用正式时间解析修复带 `environment.turnStartedAt` 时拒绝全部声明时间选项的问题（B01）、统一标量与 GeoPoint 同桶时间键合并（B05）、拒绝显式未知 `agg` 与无有效指标的空桶（B06）；[devicePropertyAggregate.support.ts](../../agentCapabilities/deviceAnalysis/devicePropertyAggregate.support.ts)、[deviceProperty.service.ts](../../agentCapabilities/deviceAnalysis/deviceProperty.service.ts)、[agentCapabilities/deviceAnalysis/tools.ts](../../agentCapabilities/deviceAnalysis/tools.ts) 与 [deviceDetailAgent.tools.ts](../../views/device/list/agent/deviceDetailAgent.tools.ts) 固定分页宽度本地裁剪尾页（B02）、拒绝非法/缺页回执与倒退 `total` 声明完整（B03）、整数 `AVG` 输出使用小数类型且统一对稀疏/非法指标失去动态绑定降级为 `partial`（B04）、并收敛设备侧 2,040 行自动转存阈值与中文注释（B08 设备侧）。
- **终验实测结果（全部归档于 `final/`）**：
  - 定向测试：Agent 工具全集 `281/281`（较 `985ff54d` 增 `+57`）、五文件合跑 `60/61`（较前增 `+7`，唯一失败仍为既有网关 `tabs` 断言）、元数据引用 `7/7`、架构夹具 `15/15`。
  - 完整回归（271 文件，中文路径）：`2,482` 用例（较前净增 `+122`），`2,463` 通过，`19` 项既有失败按文件、用例、错误首行及次数逐项一致，新增失败 `0`。
  - 全量 `vue-tsc`（`NODE_OPTIONS="--max-old-space-size=8192"`，最新 core `d238fa44`）：设备 `923 → 923`（新增 `0`，修正中间检出的 `deviceDetailMetadata.test.ts` 6 条测试类型报错后复验归零）、core `263 → 263`（新增 `0`），原提交 21 个路径及全部修改生产文件直接诊断均为 `0`（注：core `83922e2e` 在 Wave 2C 范围外对 `ObjectMemberViewProps.context` 引入的 2 条报错单独记录于 `verify-e-tsc-regression.md`）。
  - 架构门禁与依赖闭包：`audit-management.mjs --check` 与相对 `before.json` / `985ff54d` 两次 `--check-diff` 均为确定性错误 `0`、回归 `0`、显式 `any` `1,118`、审查候选 `627`；`useDeviceMetadataReferences.ts` 运行时闭包仍仅 `2` 个本地文件（`clientTools` / API / `jetlinks-web-core` 均为 `0`）。
  - 独立副本生产构建：`final/BUILD_WORKSPACE` 下设备模块生产构建通过（`11.82s`，11,337 模块，1,170 产物文件），真实工作区无新增 `dist` 或未跟踪文件。
- **未修改只读边界说明**：网关 `tabs` 存量缺陷（`edge-master-ui` 只读）仍按既有决策独立保留；Core 侧 `clientToolResultDelivery.ts` 对原始值回执（`false`/`0`/`""`）与 `model-evidence` 文件落盘策略未触碰 `jetlinks-web-core`，后续涉及 Core 公共交付治理时统一跟进。

### Wave 2D 完成记录（2026-12-22）

**起点、冻结副本与保护**

- 证据目录：`VALIDATION_OUTPUT=/Volumes/SSD/work/jetlinks/.validation/phase3-wave2d-20261222-113746-B0K4pl`（以下相对文件名均位于该目录）。改前基于当前完整工作区（含未提交文件）以 APFS 克隆冻结纯英文副本 `BASELINE_WORKSPACE` 与中文路径等价副本 `原型/saas-runtime-ui`；改后冻结 `AFTER_WORKSPACE` 与独立构建副本 `BUILD_WORKSPACE`。依赖解析校验 `resolve-before.json` / `resolve-after.json` 均为 `bad: 0`（`vue`、`esbuild`、`vite`、`typescript`、`vue-tsc`、`@jetlinks-web/core` 全部落在各自副本内，未回指宿主）。
- 四仓均位于 `2.21`：宿主 `dbc2431`（保留 21 项既有子模块指针状态）、设备仓 `6f12d8b4`（改前干净，本批修改以未提交状态交付）、core `d238fa44`（保留 8 个既有未跟踪 `.cjs`/`.cjs.map` 文件，只读未改）、网关 `aaadce8`（干净，只读未改）。原始 `architecture-baseline.json`（`b024d0ff...`）、`architecture-report.json`（`b4f3c29c...`）、`audit-management.mjs`（`a42c69d2...`）与 core 8 个未跟踪文件前后 SHA-256 逐字节一致（`hashes-diff.exit = 0`）。未执行 `git commit`、`push`、PR、`reset`、`clean`、`stash`，未在真实工作区运行 `vite build`。
- 扫描基线：`before.json`（SHA-256 `f6cb554f...`）→ 终验 `after.json`（SHA-256 `4a49f9a4...`）。工具链：Node `v22.23.3`、pnpm `12.11.2`、TypeScript / vue-tsc `5.8.3`（`NODE_OPTIONS="--max-old-space-size=8192"`，实际堆上限 `8,240 MiB`）、Vite `8.4.4`。

**三条主链路重构与兼容边界**

- **导入导出与产品选择**：删除 `views/device/Instance/Import/product.vue`（60L），将查询绑定与 ID → 整行解析收编进 [useIotDeviceProductPicker.ts](../../views/device/list/hooks/useIotDeviceProductPicker.ts) 并输出浅层 13 字段 `pickerProps`；[Import/modal.vue](../../views/device/Instance/Import/modal.vue)（`enabledOnly: true`）与 [Export/index.vue](../../views/device/Instance/Export/index.vue)（`enabledOnly: false`）直接复用 [IotAddDeviceProductStep.vue](../../views/device/list/components/IotAddDeviceProductStep.vue)，不透传整包会话也不为共享步骤增加模式分支。保留 [ProductCategoryTree.vue](../../views/device/Product/components/ProductCategoryTree.vue)（2 处运行时复用）、[IotTreeNodeRow.vue](../../components/IotTreeNodeRow.vue)（3 处复用）、路由候选 `Import/index.vue` 与 `Export/index.vue`、以及 `IotAddDeviceDrawer` / 注册 `DeviceProductPicker` 契约。同步修复 [useDeviceImportWizard.ts](../../views/device/Instance/Import/useDeviceImportWizard.ts)、[useInitialDeviceImportProduct.ts](../../views/device/Instance/Import/hooks/useInitialDeviceImportProduct.ts)、[useDeviceFileImport.ts](../../views/device/Instance/Import/useDeviceFileImport.ts) 与 [useDeviceExport.ts](../../views/device/Instance/Export/useDeviceExport.ts) 中的跨产品/退回残留插件行、自动引导手动前进越界至第 3 步、KeepAlive 停用后弹窗/遮罩残留与迟到上传/下载回写缺陷。
- **属性历史详情弹窗压平**：将 [IotDevicePropertyDetailModal.vue](../../views/device/list/components/device-detail/IotDevicePropertyDetailModal.vue) → 原 `IotDevicePropertyHistoryDetailModal.vue`（77L）的弹窗套弹窗压平为**单窗单行展开**，直接复用共享只读组件 [IotDeviceHistoryValue.vue](../../views/device/list/components/device-detail/IotDeviceHistoryValue.vue) 与抽离至 [iotDevicePropertyDisplay.ts](../../views/device/list/components/device-detail/iotDevicePropertyDisplay.ts) 的纯候选值选择函数（保持 `raw.formatValue → raw.value → row.value`、保留 `0`/`false`/`''`、结构化解析与坏 JSON 回退）；[IotDevicePropertyValuePreview.vue](../../views/device/list/components/device-detail/IotDevicePropertyValuePreview.vue) 增加可选 `inlineStructuredPreview` 消除外窗内对象预览二次叠窗（卡片独立使用契约不变）；同步迁移旧卡片抽屉 [IotDevicePropertyCardsTab.vue](../../views/device/list/components/device-detail/IotDevicePropertyCardsTab.vue) / [useIotDevicePropertyCards.ts](../../views/device/list/hooks/useIotDevicePropertyCards.ts) 与浏览器夹具 [eventHistoryDetail.browser.mjs](../../tests/eventHistoryDetail.browser.mjs) 后删除 `IotDevicePropertyHistoryDetailModal.vue`。[useIotDevicePropertyDetailModal.ts](../../views/device/list/components/device-detail/useIotDevicePropertyDetailModal.ts) 改为单一选中源，切设备/属性/时间/模式/筛选/分页/关闭/停用/卸载同步收起旧详情，实时值更新不清行不重查，并直引 [api/deviceDetail.ts](../../api/deviceDetail.ts)；[useIotDevicePropertyHistoryChart.ts](../../views/device/list/components/device-detail/useIotDevicePropertyHistoryChart.ts) 补齐 `deviceId` 监听；[useIotDevicePropertyTrajectory.ts](../../views/device/list/components/device-detail/useIotDevicePropertyTrajectory.ts) 接入请求会话、严格坐标解析并消除 [IotDevicePropertyTrajectory.vue](../../views/device/list/components/device-detail/IotDevicePropertyTrajectory.vue) 原有 `TS2352`。
- **Inkling 链路与领域 Service 分层**：**严格保留** [InklingModal/index.vue](../../views/device/Instance/Detail/Info/components/InklingModal/index.vue)、[InklingDevice/index.vue](../../views/device/components/InklingDevice/index.vue) 与 [DeviceIdMapping.vue](../../views/device/Instance/Detail/components/DeviceIdMapping.vue) 各自职责边界（`InklingDevice` 由 [Import/plugin.vue](../../views/device/Instance/Import/plugin.vue) 多选复用）；3 处内部导入改为显式 `.vue` 后删除 2 行纯转出 `InklingModal/index.ts` 与 `InklingDevice/index.ts`，将 17 行单消费者碎片 `InklingDeviceItem.vue` 回并进 `InklingDevice/index.vue`（保留 `disabledKeys` 与 `item.disabled` 渲染差异及 `inkling-device.less` 选择器）。新增领域服务 [services/inklingDevice.ts](../../services/inklingDevice.ts)（承载分页+绑定顺序组合查询与接入详情+映射双查，零 Vue/DOM/Store/Hook/组件运行时依赖）与纯解包工具 [utils/inklingDevice.ts](../../utils/inklingDevice.ts)，[api/inklingDevice.ts](../../api/inklingDevice.ts) 仅留命令单查与传输类型。修复 [useInklingDevice.ts](../../views/device/components/InklingDevice/useInklingDevice.ts)、[useDeviceIdMapping.ts](../../views/device/Instance/Detail/components/useDeviceIdMapping.ts) 与 [useDeviceIdMappingModal.ts](../../views/device/Instance/Detail/Info/components/InklingModal/useDeviceIdMappingModal.ts) 的跨页重试缓存失配、刷新同 ID 未同步最新行、`{ status: 200, success: false }` 显式失败被覆盖、KeepAlive 停用保存回执泄漏、旧详情 Store 写入前代次校验及同设备快速重开吞通知问题。同步更新 [治理清单](../产品与设备组件治理清单.md) 失效链接，全仓非历史代码/测试残留引用均为 `0`。

**高频操作 C / F / R 对照**

| 高频操作 | 改前 C/F/R | 改后 C/F/R | 边界与说明 |
| --- | --- | --- | --- |
| 1. 传统列表打开导入 → 分类树筛选 / 搜索 / 选产品 → 进入文件或插件 | 树 5/5/7、未分类 5/6/7、搜索 5/3/7、选卡 4+叶1/3/5 | 树 4/5/6、未分类 4/5/6、搜索 4/3/6、选卡 3+叶1/3/5 | 去 `Import/product.vue`，保留 `ProductCategoryTree` 与 `IotTreeNodeRow`（+叶1）；含后代工具 R7 |
| 2. 传统列表打开导出 → 选产品 → 发起导出 | 树 5/5/7、选卡 4+叶1/3/4、导出 2/2/2 | 树 4/5/6、选卡 3+叶1/3/4、导出 2/2/2 | 直接组合 `IotAddDeviceProductStep`，保留同步 `window.open` 与 `encodeQuery` |
| 3. 统一路由（`Page`）批量选产品与初始引导 | 树 6/5/8、引导详情 3/2/5 | 树 5/5/7、引导详情 3/1/5 | 含后代工具 R8；新增抽屉沿用独立 4 条分页与表单会话 |
| 4. 插件导入多选 `InklingDevice`（分页、搜索、状态与勾选回传） | 勾选 5/1/6、列表 4/6/8（合读 R9） | 勾选 4/1/4、列表 4/6/7（合读 R8） | 去 `index.ts` 与 `InklingDeviceItem`，组合查询入 `services/inklingDevice.ts`；统一入口 C/R 各 +1 |
| 5. 设备详情打开 `InklingModal`（单选回显、保存与清理，以 `Info` 入口计） | 单选 5/0/7、保存 3/1/5、旧刷新 3/2/6 | 单选 4/0/4、保存 3/1/4、旧刷新 3/1/4（含 Store R5） | 传统页头 C/R 各 +1，统一详情页头 C/R 各 +2（完整链 C6 保留多入口复用与独立保存边界） |
| 6. 统一详情（`list/Detail` 起）属性历史详情查看与自动关闭 | 查看值 5+叶1/1/6、重查 4/4/7、图表 5/5/8 | 查看值 4+叶1/1/5、重查 4/3/6、图表 5/4/7 | 去内层历史弹窗与 `Bridge` 转出；从 `IotDeviceDetailView` 计 C/R 各减 1；筛选含 core `cloneTerms` R9 已复核 |

**独立复核与实测验收**

- **独立复核与补修**：由只读复核子代理对全部三域改动与 12 个业务 Hook 四问注释复核，并通过独立 HeadlessChrome 夹具（`browser-import-inkling/`，编译 18 个真实 SFC）检出 `0` 项 P0、`4` 项 P1（KeepAlive 停用弹窗遮罩残留、插件保存期间勾选未冻结致重试提交旧行、刷新同 ID 未同步完整行、`{ status: 200, success: false }` 显式失败被覆盖）及 `4` 项 P2；已闭环补修全部 4 项 P1 及 3 项指定 P2（P2-1/P2-3/P2-4），补修后重跑 14 个核心 Node 文件 `186/186` 通过、修正绑定失败等待条件后的独立浏览器夹具 `37/37` 通过且零浏览器异常。

| 验收项 | 改前 | 改后 | 实测结论与证据 |
| --- | --- | --- | --- |
| 定向行为测试（22 文件） | — | `229/229` 通过 | 新增 `deviceBatchProductDialogs`、`devicePropertyDetailModal`、`deviceInklingMount` 并保语义迁移既有测试，`final-targeted.log` |
| 架构门禁（`audit-management.mjs`） | 源码 1,262 / 组件 478 / 短组件 135 / any 1,118 / 审查 627 / 错误 0 | 源码 1,259 / 组件 475 / 短组件 135 / any 1,114 / 审查 632 / 错误 0 | `--check` 与 `--check-diff` 均退出 `0`（`regressions: 0`、API/Utils 逆向 `0`、同步循环 `0`）；审查候选净增 5 项均已逐项说明（`+5 mixed-async-resources`、`+1 large-hook-return`、`-1 large-prop-surface`），见 `final-audit-{check,diff}.log`、`wave2-closure-summary.md` |
| 全量 `vue-tsc`（`8,240 MiB`） | 设备 `923` / core `263` / 触及 47 文件直接 `1` | 设备 `922` / core `263` / 触及 47 文件直接 `0` | 同口径归一对比新增诊断 `0`、消除 `IotDevicePropertyTrajectory.vue:57` `TS2352` 1 条，见 `tsc-diff-summary.json` |
| 模块完整回归（中文路径） | 271 文件，`2,482` 项（`2,463` 通过 / `19` 失败） | 274 文件，`2,583` 项（`2,564` 通过 / `19` 失败） | 净增 `+101` 通过，按文件/用例/错误首行/次数逐项比对新增失败 `0`，见 `tests-diff-summary.json` |
| 模块完整回归（英文路径） | 271 文件，`2,491` 项（`2,475` 通过 / `16` 失败） | 274 文件，`2,592` 项（`2,576` 通过 / `16` 失败） | 净增 `+101` 通过，新增失败 `0`，见 `tests-diff-summary.json` |
| 浏览器交互验证 | — | 全部通过（零异常） | `eventHistoryDetail.browser.mjs`（1280×900 & 390×844）、`metadataPopover.browser.mjs`（7/7）、`runtimePaginationSurfaces.test.mjs`（4/4）及 `browser-import-inkling/`（37/37，模拟 HTTP/权限/外部边界，非真实后端）全部通过 |
| 独立副本生产构建 | — | 通过（`11.14s`） | 仅在 `BUILD_WORKSPACE/jetlinks-web-core` 构建设备模块（`11,329` 模块、`1,169` 产物文件输出至 `module-dist`），真实工作区零新增产物，见 `build-device.log` |
| 四仓保护与哈希核对 | — | 全部通过 | 四仓 `git diff --check` 退出 `0`，原始架构基线/报告/扫描器与 core 8 个未跟踪文件 SHA-256 零差异，见 `git-diff-check.log`、`hashes-diff.txt` |

### Wave 2 收口汇总（2026-12-22）

基于终验 `after.json` 与第三阶段原始基线逐条核对（明细见 `wave2-deep-paths-after.json` 与 `wave2-closure-summary.md`）：

- **四类入口与历史七入口实测收口**（每格为 `路径数 / 静态最大 / 折叠后最大 / 静态超深 / 折叠后超深`，组间存在重叠不相加）：
  - **旧七入口（`legacySeven`）**：原始 `171 / 10 / 10 / 68 / 68`（旧报告 173 含 2 条浅链）→ 2D 前 `179 / 7 / 7 / 34 / 34` → 2D 后 **`179 / 7 / 7 / 30 / 30`**。其中 `Instance/index.vue` 与 `list/unified/index.vue` 超深均由 `2 → 0`（最大 `6 → 5`），`IotDeviceDetailView.vue` 由原始 `64 → 30`（最大 `10 → 7`）。
  - **真实路由入口（`routeEntries`）**：2D 前 `183 / 8 / 8 / 71 / 71` → 2D 后 **`183 / 8 / 8 / 65 / 65`**。其中 `list/unified/Page.vue` 超深由 `7 → 3`（最大 `7 → 6`，仅留路由分派 + 共享分类树/树行 3 条），`list/Detail/index.vue` 维持 **`62`**（压平属性历史详情内窗 `6 → 5` 减少 1 条，直引 `InklingModal`/`InklingDevice` 显露既有 6 层映射链增加 1 条），`overview/index.vue` 为 `0`。
  - **动态注册（`dynamicRegistrations` / `BatchPage.vue`）**：`1 / 1 / 1 / 0 / 0`；**公开注册（`publicRegistrations` 38 项）**：超深 `36 → 32`；**动态 Tab（32 键全解析）**：超深 `29 → 29`（`Instance/Product.AlarmConfig` 各 12、`Instance/Product.Firmware` 各 2 静态不可达、`Instance.Running` 1，其余 27 键均为 `0`）。
- **原 68 条超深静态路径最终处置**：Wave 2A 首次压至 ≤5 层 **9** 条、Wave 2B **30** 条、Wave 2C **0** 条、Wave 2D **4** 条（`L01–L04` 导入/导出分类树链），合计 **43** 条达标；剩余 **25** 个原始编号（`L21`/`L22` 在 2B 合流，去重后 **24** 条，叠加工况概览既有 6 条得旧七剩余 30 条）及 `list/Detail/index.vue` 剩余 62 条（属性规则 32、子设备新增 10、协议解析 10、概览 8、事件详情 1、Inkling 映射 1）均已逐类记录跨入口复用、独立编辑器/会话与权限边界留存依据；重点高频操作无未解释的 ≥8 跳跨文件链路。
- **Wave 3A 衔接事项**：Wave 2（2A–2D）至此完整收口；后续进入 Wave 3A（`useIotDeviceDetailView` 平级领域模块拆解）前，基于最新工作区重新冻结基线，继续保留网关 `tabs`（`edge-master-ui` 只读）及 core `ObjectMemberViewProps.context` 等范围外既有限制，以及独立的 3 项中文路径编码历史失败与管理页浏览器夹具既有问题。

### Wave 3A 完成记录（2026-12-22）

**起点、冻结副本与保护**

- 证据目录：`VALIDATION_OUTPUT=/Volumes/SSD/work/jetlinks/.validation/phase3-wave3a-20261222-133952-k2eNV8`（以下相对文件名均位于该目录）。改前基于最新完整工作区冻结纯英文副本 `BASELINE_WORKSPACE` 与中文路径等价副本 `原型/saas-runtime-ui`；改后冻结 `AFTER_WORKSPACE` 与独立构建副本 `BUILD_WORKSPACE`。依赖解析校验 `resolve-before.json` / `resolve-after.json` 均为 `bad: 0`（`vue`、`esbuild`、`vite`、`typescript`、`vue-tsc`、`@jetlinks-web/core` 全部落在副本内，未回指宿主）。
- 四仓均位于 `2.21`：宿主 `dbc2431`（保留 21 项既有子模块指针状态）、设备仓 `71f5535f`（改前干净，本批修改以未提交状态交付）、core `d238fa44`（保留 8 个既有未跟踪 `.cjs`/`.cjs.map` 文件，只读未改）、网关 `aaadce8`（干净，只读未改）。15 项保护文件（原始 `architecture-baseline.json`、`architecture-report.json`、`audit-management.mjs`、`scripts/architecture/*` 及 core 8 个未跟踪产物）前后 SHA-256 逐字节一致（`hashes-diff.exit = 0`）。未执行 `git commit`、`push`、PR、`reset`、`clean`、`stash`，未在真实工作区运行 `vite build`。
- 扫描基线：`before.json`（SHA-256 `63f0e845...`）→ 终验 `after.json`（SHA-256 `51dc50fb...`）。工具链：Node `v22.23.3`、pnpm `12.11.2`、TypeScript / vue-tsc `5.8.3`（`NODE_OPTIONS="--max-old-space-size=8192"`，实际堆上限 `8,240 MiB`）、Vite `8.4.4`。

**平级领域拆解与职责边界**

将原 `1,272` 行（单函数 `1,156` 行、`69` 显式字段 + `parentDeviceLink`、`7` 处显式 `any`、5 类异步资源混杂）的 [useIotDeviceDetailView.ts](../../views/device/list/hooks/useIotDeviceDetailView.ts) 按真实状态所有权、请求代次与资源生命周期拆解为 **6 个平级领域 Hook + 1 个纯 Utils + 1 个无 UI 批量标签 Service**；主协调 Hook 缩减至 `159` 行（主函数 `128` 行），严格**单层扇出**，零子模块互调、零反向依赖、零同步循环、全部触及文件显式 `any` 为 `0`：

| 模块 | 文件行数 / 函数行数 | 状态所有权与边界 |
| --- | ---: | --- |
| [useIotDeviceDetailView.ts](../../views/device/list/hooks/useIotDeviceDetailView.ts) | 159 / 128 | 主协调 Hook：单层扇出组合 6 个新平级模块与 6 个既有平级 Hook，协调 KeepAlive 停用/恢复、身份/成员切换、父设备活跃门控与 `ready`；保留原有 68 项双向兼容契约（收窄零消费的 `thingModelDefinition`、`deviceTodos`、`healthConnectionRules`、`healthDeviationProperties`）并增量暴露独立页 `initializing` / `loadError` / `retryLoad` |
| [useIotDeviceDetailSession.ts](../../views/device/list/hooks/useIotDeviceDetailSession.ts) | 263 / 150 | 领域 1 · 身份与主加载：独占 `projectId`/`deviceId`/`device` 主字段/`initializing`/`loadError`/`workbench`/`healthDiagnosis`/`deviceCommands`/`childDeviceCount`/`detailContentRef`；分离 `loadVersion` 与 `deviceLoadVersion`，支持局部回读接管唤醒、停用中止后续阶段、失败不缓存验收与跨项目嵌入旧定义拒收 |
| [useIotDeviceDetailRealtime.ts](../../views/device/list/hooks/useIotDeviceDetailRealtime.ts) | 247 / 150 | 领域 2 · 实时快照与订阅：独占 `realtimeActive`、属性快照值、属性页可见键与状态/属性双通道 WebSocket 订阅及独立代次；快照按有效时间戳优先合并（同时间保留推送、缺时间用在途序号保护），快照失败或非数组响应均安全降级并恢复双通道，换产品清空旧值，首次 `ready` 末补偿选择变更 |
| [useIotDeviceDetailNavigation.ts](../../views/device/list/hooks/useIotDeviceDetailNavigation.ts) | 82 / 66 | 领域 3 · Tab 导航与扩展：派生 6 组主导航、一级入口、`dataInnerTab`、扩展页签与历史深链，嵌入态严格禁止改写宿主路由 |
| [useIotDeviceDetailActions.ts](../../views/device/list/hooks/useIotDeviceDetailActions.ts) | 190 / 148 | 领域 4 · 启停删除/命令/待办/规则动作：独占头部互斥锁（与读取版本分离，同设备刷新不吞启停/删除写结果，写后核验失败冻结旧状态操作，旧成员迟到写静默重核）、单槽命令锁、逐条待办锁与抽屉目标，停用态禁止后台提示与误跳 |
| [useIotDeviceDetailTags.ts](../../views/device/list/hooks/useIotDeviceDetailTags.ts) | 120 / 96 | 领域 5 · 标签保存锁与溢出测量：独占 `savingTags`/`tagEditorOpen`/`tagsListRef`/`tagsExpanded`/`tagsOverflow` 与 `tagSaveVersion`；DOM `resize` 于作用域释放；落库成功但回读失败仅标记补读不误导重复提交；配合 [DeviceDetailTags.vue](../../views/device/list/components/device-detail/tags/DeviceDetailTags.vue) / [useTagEditor.ts](../../views/device/list/components/device-detail/tags/useTagEditor.ts) 在 KeepAlive 停用时关闭行内 Teleport 浮层与草稿 |
| [useIotDeviceLegacyMetadataBridge.ts](../../views/device/list/hooks/useIotDeviceLegacyMetadataBridge.ts) | 68 / 47 | 领域 6 · 旧 Metadata Store 兼容与事件桥接：持有 Pinia 写入代理凭据、`MetadataChanged` 订阅与停用期嵌入通知合并；联动 [store/instance.ts](../../store/instance.ts)（按 Pinia 实例 WeakMap 代次防迟到 `refresh` 覆盖，并保留单参数兼容重载）、[useMetadataNavigation.ts](../../views/device/components/Metadata/useMetadataNavigation.ts) 与 [useModelEditor.ts](../../views/device/components/Metadata/Base/hooks/useModelEditor.ts) 注入宿主期望设备 ID 双重校验 |
| [iotDeviceDetailPresentation.ts](../../views/device/list/hooks/iotDeviceDetailPresentation.ts) | 278 / — | 纯 Utils：摘要、单位、访问模式、属性/事件行、状态载荷、同设备同产品实时保新合并、旧 Store 映射与子设备总数；仅依赖 `utils/deviceThingModel.ts`，脱离 Vue/Locale/浏览器可独立加载 |
| [iotDeviceDetailTags.service.ts](../../views/device/list/services/iotDeviceDetailTags.service.ts) | 30 / — | 领域 Service：无 UI 批量标签写入 + `Promise.allSettled` 删除编排与写后删前活跃/身份复核，零 Vue/DOM/Store 依赖 |

- 同步更新 [IotDeviceDetailView.vue](../../views/device/list/components/IotDeviceDetailView.vue)（为 `LegacyMetadata` 传入 `:device-id="device.id"`、标签区按 `${projectId}:${device.id}` 建键、独立页加载/恢复失败保留 `<PageBack>` 返回与错误重试）、[业务模块架构规范.md](../业务模块架构规范.md) 与 [标准业务开发样板.md](../标准业务开发样板.md)。保护 `IotDeviceDetailHeader.vue`、`register.ts` 与 `edge-master-ui` 嵌入消费零破坏；存量既有共享 Hook（`useIotDeviceParentLink` / `useDeviceDetailPermissions` 内调 `useDeviceListProvider`、`useDeviceDetailTabs` 内调 `useMetricSupport`）维持独立消费契约未改动。

**高频操作 C / F / R 对照**（详表见 `cfr-before.md` / `cfr-after.md`，主 Hook 单层扇出各域 +1 文件跳，全部操作 R ≤ 6）

| 高频操作 | 改前 C/F/R | 改后 C/F/R | 关键加固 |
| --- | --- | --- | --- |
| 1. 详情首屏加载与切设备/切项目重载 | 2/3/3 | 2/3/4 | 局部回读接管唤醒、停用中止后续阶段、独立页失败返回与重试 |
| 2. 实时快照、属性键更新与 KeepAlive 停用恢复 | 2/3/3 | 2/3/4 | 快照失败降级保双通道、时间戳优先防覆盖、首载选择补偿、同设备回读保新 |
| 3. 6 组 Tab 与扩展/嵌入面板切换 | 2/2/3 | 2/2/4 | 嵌入态严禁改写宿主路由 |
| 4. 启停、删除、命令执行与待办/规则动作 | 头 4/2/4；命令 3/2/3；待办 3/3/3 | 头 4/2/5；命令 3/2/4；待办 3/3/4 | 头部动作独立代次与防重入、写后核验失败冻结删除、停用禁提示/误跳 |
| 5. 标签编辑、保存、删除与溢出展开 | 4/3/5 | 4/3/6 | `tagSaveVersion`、`allSettled` 锁保护、Service 编排、停用关浮层与中止删步 |
| 6. 旧 `instanceStore.current` 写入、所有权校验与释放 | 2/2/3 | 2/2/4 | Store 实例 WeakMap 代次 + 编辑器目标 ID 双校验、停用合并嵌入通知 |

**独立复核闭环与全量实测验收**

- **三轮独立只读复核闭环**：首轮复核检出 `3 P0 + 10 P1 + 3 P2`（`independent-review.md`）并完成 26 项红测→闭环补修；二轮复验进一步检出 `R0（P0：B 迟到 instanceStore.refresh 覆盖已激活 A 致保存错写到 B）+ R1–R7（7 项 P1）`（`independent-recheck.md`）并完成 25 项红测→二轮补修；最终独立只读复核（`independent-final-review.md`）裁决 **通过验收（0 P0 / 0 P1 残留）**。新增 [deviceDetailPeerModules.test.mjs](../../tests/deviceDetailPeerModules.test.mjs)（`86` 项真实 Vue + KeepAlive + Pinia 回归用例），原有 `iotDeviceDetailP0.test.mjs` 断言零弱化。

| 验收项 | 改前 | 改后 | 实测结论与证据 |
| --- | --- | --- | --- |
| 定向行为测试 | — | 核心 17 文件 `247/247`、元数据 6 文件 `36/36` | 全过；单跑 `deviceDetailAgentLifecycle` 为 `18/19`（唯一失败仍为既有只读网关 `tabs` 单项），见 `final-targeted.log`、`final-metadata-targeted.log`、`final-agent-lifecycle.log` |
| 架构门禁（`audit-management.mjs`） | 源码 1,259 / 组件 475 / any 1,114 / 审查 632 / 错误 0 | 源码 1,267 / 组件 475 / any 1,106 / 审查 626 / 错误 0 | `--check` 与 `--check-diff` 均退出 `0`（`regressions: 0`、API/Utils 逆向 `0`、同步循环 `0`）；显式 `any` 净降 `-8`、审查候选净降 `-6`（清旧 8 项，仅留 Realtime/Tags 2 条作用域内自释放的 `mixed-async-resources`），见 `final-audit-{check,diff}.log` |
| 全量 `vue-tsc`（`8,240 MiB`） | 设备 `922` / core `263` / 触及 17 文件直接 `0` | 设备 `922` / core `263` / 触及 17 文件直接 `0` | 同口径归一对比设备与 core 新增诊断均为 `0`，见 `tsc-diff-summary.json` |
| 模块完整回归（中文路径） | 274 文件，`2,583` 项（`2,564` 通过 / `19` 失败） | 275 文件，`2,669` 项（`2,650` 通过 / `19` 失败） | 净增 `+86` 通过，按文件/用例/错误首行/次数逐项比对新增失败 `0`，见 `tests-diff-summary.json` |
| 模块完整回归（英文路径） | 274 文件，`2,592` 项（`2,576` 通过 / `16` 失败） | 275 文件，`2,678` 项（`2,662` 通过 / `16` 失败） | 净增 `+86` 通过，新增失败 `0`，见 `tests-diff-summary.json` |
| 浏览器交互验证 | — | 全部通过（零异常） | `eventHistoryDetail.browser.mjs`、`metadataPopover.browser.mjs`（7/7）、`runtimePaginationSurfaces.test.mjs`（4/4）与本地真实 SFC 详情夹具 `browser-detail/verify.mjs`（`8/8`，模拟 HTTP/WS/权限/子 Tab 面板，非真实后端与实体设备）均通过 |
| 独立副本生产构建 | — | 通过（`11.41s`） | 仅在 `BUILD_WORKSPACE/jetlinks-web-core` 构建设备模块（`11,335` 模块、`1,169` 产物文件输出至 `module-dist`），真实工作区零新增产物，见 `build-device.log` |
| 四仓保护与哈希核对 | — | 全部通过 | 四仓 `git diff --check` 退出 `0`，15 项保护文件 SHA-256 零差异，见 `git-diff-check.log`、`hashes-diff.txt` |

- **Wave 3B 衔接事项**：Wave 3A 至此完整收口，保持 `Wave 3A–3D` 整体复选框未勾选。下一批进入 Wave 3B（传统详情 `useDeviceInstanceDetail` 工作流配置工厂与助手会话分离）前，基于届时工作区重新冻结基线；继续保留范围外既有限制（只读网关 `tabs` 单项、core `ObjectMemberViewProps.context` 既有报错、3 项中文路径历史失败及管理页浏览器夹具既有问题）。

### Wave 3B 完成记录（2026-12-22）

**起点、冻结副本与保护**

- 证据目录：`VALIDATION_OUTPUT=/Volumes/SSD/work/jetlinks/.validation/phase3-wave3b-20261222-153700-DsUEIm`（以下相对文件名均位于该目录）。改前基于最新完整工作区以 APFS 克隆冻结纯英文副本 `BASELINE_WORKSPACE` 与中文路径等价副本 `原型/saas-runtime-ui`；改后冻结 `AFTER_WORKSPACE` 与独立构建副本 `BUILD_WORKSPACE`。依赖解析校验 `resolve-before.json` / `resolve-after.json` 均为 `bad: 0`（`vue`、`esbuild`、`vite`、`typescript`、`vue-tsc`、`@jetlinks-web/core` 全部落在副本内，未回指宿主）。
- 四仓均位于 `2.21`：开工起点宿主 `dbc2431`（保留 21 项既有子模块指针状态）、设备仓 `aa56df69`（干净）、core `d238fa44`（保留 8 个既有未跟踪 `.cjs`/`.cjs.map` 文件，只读未改）、网关 `aaadce8`（干净，只读未改）。期间外部并行合并推进设备仓至 `08e8fc92`（`4b05adfe` 国标网关来源校验模式 + `b4276a84` 视频工具栏顺序）及 core 至 `44700976`（`f3d78e11` 登录路由），均与本批无冲突并完整保留，本批修改以未提交状态交付。15 项保护文件（原始 `architecture-baseline.json`、`architecture-report.json`、`audit-management.mjs`、`scripts/architecture/*` 及 core 8 个未跟踪产物）前后 SHA-256 逐字节一致（`hashes-diff.exit = 0`）。未执行 `git commit`、`push`、PR、`reset`、`clean`、`stash`，未在真实工作区运行 `vite build`。
- 扫描基线：`before.json`（SHA-256 `bdc64eb8...`）→ 终验 `after.json`（SHA-256 `bc2fb395...`）。工具链：Node `v22.23.3`、pnpm `12.11.2`、TypeScript / vue-tsc `5.8.3`（`NODE_OPTIONS="--max-old-space-size=8192"`，实际堆上限 `8,240 MiB`）、Vite `8.4.4`。

**平级领域拆解与职责边界**

将原 `1,461` 行（单函数 `1,414` 行、注释 `8` 行、显式 `any` `39`、`50` 显式返回字段、4 类异步资源混杂、4 条审查线索）的 [useDeviceInstanceDetail.ts](../../views/device/Instance/Detail/useDeviceInstanceDetail.ts) 按真实状态所有权、请求代次与资源生命周期拆解为 **4 个新平级领域 Hook + 2 个纯配置/展示工厂 + [store/instance.ts](../../store/instance.ts) 宿主所有权协同**；主协调 Hook 收敛至 `160` 行（主函数 `121` 行），严格**单层扇出**，零子模块互调、零反向依赖、零同步循环、全部 8 个生产文件显式 `any` 与审查候选均为 `0`：

| 模块 | 文件行数 / 最大函数行数 | 状态所有权与边界 |
| --- | ---: | --- |
| [useDeviceInstanceDetail.ts](../../views/device/Instance/Detail/useDeviceInstanceDetail.ts) | 160 / 121 | 主协调 Hook：单层扇出组合 4 个新平级模块与 3 个既有协作者（`useDeviceMetadataReferences`、`useDeviceDetailTabs`、`useRegistryOptions`），协调 KeepAlive 停用恢复、设备身份与 `contentOnly` 模式切换；顶层 8 显式 + 3 展开完整保留全部 50 个消费字段（移除确认死代码 `deviceStateList` 导入与内部未读 `hiddenTagCount`） |
| [useDeviceInstanceDetailSession.ts](../../views/device/Instance/Detail/useDeviceInstanceDetailSession.ts) | 323 / 59 | 领域 1 · 详情主加载、状态订阅与 Store 所有权：独占 `resolvedDeviceId`/`detailPageLoading`/`detailError`/`isRefresh`/`componentRef`/`statusRef`、`deviceSessionEpoch`/`activationEpoch` 双代次、`pendingChanged` 写后通知合并与 Pinia WeakMap 宿主 `owner`；仅本页已验收就绪宿主可更新状态、刷新或释放 `current` 与 `detail`，拦截响应 ID 错配、空 ID、加载占位及同引用迟到重发 |
| [useDeviceInstanceDetailAgent.ts](../../views/device/Instance/Detail/useDeviceInstanceDetailAgent.ts) | 327 / 106 | 领域 2 · 传统详情 AI 助手会话：独占惰性客户端工具运行时、显式 4 阶段状态机（`idle/preparing/querying/ready`）与按 `(deviceId, sessionEpoch)` 绑定的 `getGuardedDevice`/`markdownLinkHandler`；`contentOnly: true` 严禁实例化工具运行时或接触 `aiStore`；停用取消准备/查询期在途会话、失权/切换/停用后旧工具抛出 `AbortError` 严禁串读他机模型、`hideAiButton()` 后恢复重查 |
| [useDeviceInstanceDetailNavigation.ts](../../views/device/Instance/Detail/useDeviceInstanceDetailNavigation.ts) | 169 / 130 | 领域 3 · Tab 导航、权限与扩展合并：管理 `builtinTabList` 重建与 `AlarmConfig` + `metrics` → `data-processing` 聚合入口、布局样式与可见页签；全入口受 `isReadyHost` 门控（停用态拦截 `AlarmConfig` 旁路、失权首查不改新页签）、`AlarmConfig` 维持路由守卫提交前不卸载、`Metadata`/`Child` 离开确认采用一次性票据与 `activationEpoch` 防跨期误切、KeepAlive 恢复补同步路由 |
| [useDeviceInstanceDetailHeader.ts](../../views/device/Instance/Detail/useDeviceInstanceDetailHeader.ts) | 353 / 87 | 领域 4 · 头部内联编辑、头像/标签与启停断连动作：独占名称编辑与 `savingName` 锁、照片/标签面板归属、共享启停断连并发锁；全部公开方法先验 `getReadyDevice()` 封堵旧 ref 越权写他机，写请求以 `deviceSessionEpoch` 验收避免同设备手动刷新吞写结果，失权自动关弹层，淘汰异步失败静默，复制降级 `try/finally` 清理节点 |
| [deviceInstanceDetailAgentConfig.ts](../../views/device/Instance/Detail/deviceInstanceDetailAgentConfig.ts) | 450 / 40 | 纯配置/工具工厂：6 项基础工作流 + 边端诊断扩展、系统提示、40+ 页签别名、`filterDeviceDetailClientTools`（恒剔 `edge_remote_file_*` + 边端门控）、7 态开场/示例、Markdown 链接解析与 `DEVICE_DETAIL_AGENT_BUILTIN_PARAMETERS` 快照装配；零 Vue/Hook/Store/Locale/`window` 副作用 |
| [deviceInstanceDetailPresentation.ts](../../views/device/Instance/Detail/deviceInstanceDetailPresentation.ts) | 288 / 57 | 纯展示/格式化工厂：静态骨架/状态/边端白名单常量、标签格式化（保留 `0`/`false`，修补缺省布尔值误匹配）、头像解析、内置页签条件生成、两段式排序、默认页签推导与布局样式；零运行时框架/DOM 副作用 |
| [store/instance.ts](../../store/instance.ts) | 72 / 9 | 共享详情 Store 增量协同：在完整保留原 state/actions 与单/双参 `refresh` 契约基础上，增加按 Pinia 实例隔离的 WeakMap `owners` 与辅助导出，区分合法子页回写与跨宿主交接 |

- 严格保护 [Instance/Detail/index.vue](../../views/device/Instance/Detail/index.vue)（含公开 `defineExpose`、`contentOnly`、`deviceId`、`changed`）、[DeviceInstanceDetailHeader.vue](../../views/device/Instance/Detail/DeviceInstanceDetailHeader.vue)、[DeviceInstanceDetailContent.vue](../../views/device/Instance/Detail/DeviceInstanceDetailContent.vue)、[DeviceInstanceDetailOverlays.vue](../../views/device/Instance/Detail/DeviceInstanceDetailOverlays.vue)、[register.ts](../../register.ts) 中 `InstanceDetailPage` 与 [asyncComponent.ts](../../views/device/Instance/Detail/asyncComponent.ts) 零改动零破坏。

**高频操作 C / F / R 对照**（详表见 `cfr-before.md` / `cfr-after.md`，主 Hook 单层扇出各域 +1 文件跳，全部操作 R ≤ 5）

| 高频操作 | 改前 C/F/R | 改后 C/F/R | 关键加固 |
| --- | --- | --- | --- |
| 1. 传统详情首屏加载、`deviceId` 切换与 `contentOnly` 加载 | 独立 1/3/3；嵌入 2/3/3 | 独立 1/3/4；嵌入 2/3/4 | `contentOnly` 彻底隔离 AI 助手与工具运行时、空 ID/占位/失败态隔离与响应 ID 核对 |
| 2. AI 助手参数构建、工作流与工具注册、切换释放与 KeepAlive 恢复 | 1/3/4 | 1/3/5 | 工具与链接绑定宿主所有权与 `sessionEpoch`（封堵跨宿主串读）、4 阶段状态机与 `hideAiButton()` 恢复 |
| 3. 实时状态订阅、KeepAlive 停用恢复与卸载安全释放 `instanceStore` | 1/2/3 | 1/2/4 | WeakMap `owners` + `generations` 区分合法子页回写与跨宿主交接，卸载清空 `current` 与 `detail` |
| 4. 路由 Tab 切换（`AlarmConfig`+`metrics` 合并与守卫）及扩展渲染 | 独立 2/2/4；嵌入 2/2/4 | 独立 2/2/5；嵌入 2/2/5 | `isReadyHost` 门控、离开确认一次性票据与 `activationEpoch`、KeepAlive 恢复补同步路由 |
| 5. 头部名称编辑、头像/标签保存、启停、断连与刷新动作锁 | 头 2/2/3；弹层 2/2/3 | 头 2/2/4；弹层 2/2/4 | `getReadyDevice()` 入口护栏、并发锁 + `try/finally` + `deviceSessionEpoch` 验收与 `pendingChanged` 合并 |

**独立复核闭环与全量实测验收**

- **两轮独立只读复核闭环**：首轮独立只读复核（`independent-review.md`）检出 `2 P0（失权旧 ref 越权写他机、A 的 AI 工具经共享 Store 串读嵌入页 B 模型）+ 6 P1（子页回写丢 WS、同 ID 抢占与迟到首查改页签、同设备刷新吞写结果、空 ID/占位/失败态未隔离、`hideAiButton`/准备期 AI 状态、离开确认缺一次性代次与停用恢复路由漏同步）+ 6 P2`；完成 42 项新增红测反例（`patch1-red.log`）→ 闭环补修全部 2 P0 + 6 P1 + 5 P2（P2-2～P2-6）；二轮独立只读复验（`independent-recheck.md`）裁决 **通过验收（0 P0 / 0 P1 残留）**（同时披露两项非阻塞存量边界：首查期外部普通 `instanceStore.refresh` 抢先完成及单参数 `refresh` 声明 `Promise<void>` 兼容，未造成本波阻塞；P2-1 存量配置热更新保留既有触发口径）。
- **测试保语义迁移与扩充**：新增 [deviceInstanceDetailPeerModules.test.mjs](../../tests/deviceInstanceDetailPeerModules.test.mjs)（`75` 项真实 Vue + KeepAlive + Pinia + 真实 `clientTools.ts` + 真实双模式 SFC 挂载回归用例）；将 [deviceDetailTabs.test.mjs](../../tests/deviceDetailTabs.test.mjs)、[deviceDetailAgentLifecycle.test.mjs](../../tests/deviceDetailAgentLifecycle.test.mjs) 与 [deviceDetailEdgeTools.test.mjs](../../tests/deviceDetailEdgeTools.test.mjs) 对 `useDeviceInstanceDetail.ts` 的 AST/正则源码读取保语义迁向真实模块契约与运行断言，原有 [deviceInstanceDetailP0.test.mjs](../../tests/deviceInstanceDetailP0.test.mjs) 断言零改动、零弱化。

| 验收项 | 改前 | 改后 | 实测结论与证据 |
| --- | --- | --- | --- |
| 定向行为测试 | — | 核心 9 文件 `249/249`、Agent 工具全集 `281/281` | 全过；单跑 `deviceDetailAgentLifecycle` 为 `18/19`（唯一失败仍为既有只读网关 `tabs` 单项），见 `final-targeted.log`、`final-agent-tools.log`、`final-agent-lifecycle.log` |
| 架构门禁（`audit-management.mjs`） | 源码 1,267 / 组件 475 / any 1,106 / 审查 626 / 错误 0 | 源码 1,273 / 组件 475 / any 1,067 / 审查 622 / 错误 0 | `--check` 与 `--check-diff` 均退出 `0`（`regressions: 0`、API/Utils 逆向 `0`、同步循环 `0`）；显式 `any` 净降 `-39`、审查候选净降 `-4`（触及全部 8 个生产文件 0 `any`、0 审查候选），见 `final-audit-{check,diff}.log` |
| 全量 `vue-tsc`（`8,240 MiB`） | 设备 `922` / core `263` / 触及 12 文件直接 `0` | 设备 `922` / core `263` / 触及 12 文件直接 `0` | 归一路径对比 core 增减均为 `0`；设备仅 4 条既有 `propertyRules.test.ts` `TS2352` 随外部提交 `4b05adfe` 新增语言键更新了类型展开文案，**新增诊断 `0`**，触及 12 文件与 4 个 SFC 直接诊断均为 `0`，见 `tsc-diff-summary.json` |
| 模块完整回归（中文路径） | 275 文件，`2,669` 项（`2,650` 通过 / `19` 失败） | 277 文件，`2,764` 项（`2,745` 通过 / `19` 失败） | 净增 `+95` 通过（含本批 +75 及外部合并用例），按文件/用例/错误首行/次数逐项比对新增失败 `0`，见 `tests-diff-summary.json` |
| 模块完整回归（英文路径） | 275 文件，`2,678` 项（`2,662` 通过 / `16` 失败） | 277 文件，`2,773` 项（`2,757` 通过 / `16` 失败） | 净增 `+95` 通过，新增失败 `0`，见 `tests-diff-summary.json` |
| 浏览器交互验证 | — | 全部通过（零异常） | `eventHistoryDetail.browser.mjs`、`metadataPopover.browser.mjs`（7/7）、`runtimePaginationSurfaces.test.mjs`（4/4）与本地真实 SFC 传统详情夹具 `browser-detail/verify.mjs`（`6/6`，覆盖首屏/标签/AI 同步、Tab 切换与 `AlarmConfig`/`Metadata` 守卫、名称内联编辑/启停/刷新/实时 WS 推送、KeepAlive 停用恢复与路由补同步、`contentOnly` 嵌入保外层 AI 与 `changed`；模拟 HTTP/WS/AI 列表/子 Tab 面板与保存弹窗，非真实后端与实体设备）均通过 |
| 独立副本生产构建 | — | 通过（`15.51s`） | 仅在 `BUILD_WORKSPACE/jetlinks-web-core` 构建设备模块（`11,344` 模块、`1,171` 产物文件输出至 `module-dist`），真实工作区零新增产物，见 `build-device.log` |
| 四仓保护与哈希核对 | — | 全部通过 | 四仓 `git diff --check` 退出 `0`，15 项保护文件 SHA-256 零差异，见 `git-diff-check.log`、`hashes-diff.txt` |

- **Wave 3C 衔接事项**：Wave 3B 至此完整收口，保持 `Wave 3A–3D` 整体复选框未勾选。下一批进入 Wave 3C（设备工作台 `useIotDeviceWorkbench` 真实/Mock 清单梳理与 14 个未消费返回字段收敛）前，基于届时工作区重新冻结基线；继续保留范围外既有限制（只读网关 `tabs` 单项、core `ObjectMemberViewProps.context` 既有报错、3 项中文路径历史失败及管理页浏览器夹具既有问题）。

### Wave 3C 完成记录（2026-12-22）

**实际起点与证据**

- 证据目录为 `VALIDATION_OUTPUT=/Volumes/SSD/work/jetlinks/.validation/phase3-wave3c-20261222-201748-BUBNTL`。以下证据文件名均相对此目录。以完整工作区冻结 `BASELINE_WORKSPACE` 和 `原型/saas-runtime-ui`，改后冻结 `AFTER_WORKSPACE` 和 `after/原型/saas-runtime-ui`，另设 `BUILD_WORKSPACE`。五份副本各核验六项依赖，均在副本内解析，未回指宿主。
- 开工时四仓均在 `2.21`。宿主 `dbc2431` 有 21 项子模块指针变更，设备 `58d6a438` 已合并且干净，无未合并文件。core `44700976` 有 8 个既有未跟踪文件，网关 `aaadce8` 干净。期间外部新增设备 [baseMenu.json](../../baseMenu.json) 的两处告警菜单归属修改，以及宿主菜单和 5 个子模块的工作区变更。全部保留，四仓 HEAD 未变。
- 使用 Node `22.23.3`、pnpm `12.11.2`、TypeScript `5.8.3`、vue-tsc `3.1.5` 和 Vite `8.4.4`。扫描器入口 SHA-256 前缀 `a42c69d2`，`before.json` 为 `77d9f684`，`after.json` 为 `24324b9c`。完整哈希、命令、原始输出和退出码见 `hashes-*.txt`、`env.txt`、`run-baseline.sh`、`accept.sh`、`pair.sh`、`accept-remaining.sh` 与同目录日志。

**数据来源与消费边界**

- `workbench-data-inventory.md` 逐项列出卡片、列表、图表、控件及 14 个删除键。全仓核对注册、动态加载、网关、测试和真实 [View](../../components/IotDeviceWorkbenchView.vue) 后确认，工作台只展示设备计数、摘要、消息与在线率趋势，以及告警配置、活跃统计、趋势、排行和最新记录。移除工作台的 `getWorkbench` 调用、等待、筛选副本、待办与快捷操作派生。主 Hook 实际返回 **85 → 71**，18 个显式键、35 个布局键、16 个告警键和 2 个刷新动作与 View 解构逐项相等。项目 ID 留在内部用于导航。
- [根服务](../../services/iotDevice.service.ts)及适配器未改。三个只读订阅无已知消费者，保留工厂和单例兼容性及原 `service-vue-state` 审查项。[健康页](../../views/device/health/hooks/useIotDeviceHealthPage.ts)继续按项目读取并回退到 `doraemon`，仅将告警和事件两处不存在的 `timestamp` 改读种子及类型契约中的 `occurredAt`，消除两条既有 TS2339。
- 健康分、指令成功率及连接指标保留零值，区域为空数组。`showFloatTools=false`，抽屉只改本地草稿和反馈。[IotTodoPanel.vue](../../components/workbench/IotTodoPanel.vue)无运行时消费者，保留文件且不挂载。[入口](../../views/device/overview/index.vue)、`iot-user/device/overview` 路由、注册、工作台 SFC、CSS 及扫描入口追踪均未改。

**单层扇出与状态归属**

| 模块 | 文件行数 / 最大函数行数 | 职责与审查 |
| --- | ---: | --- |
| [useIotDeviceWorkbench.ts](../../components/useIotDeviceWorkbench.ts) | 982 / 820 → 162 / 135 | 单层并列创建以下三个会话，协调项目、激活、刷新和跨域展示。setup 获取菜单，拦截空白 ID，设备 ID 编码一次，保留当前项目与告警页签。大返回和大函数审查 2 → 0 |
| [useIotDeviceOverviewMetrics.ts](../../components/useIotDeviceOverviewMetrics.ts) | 127 / 110 | 独占真实摘要、两路趋势和范围，17 键。同范围合并传输，局部与整批共用分资源代次，切范围只撤下对应旧曲线，作用域释放后拒绝迟到写入。审查 0 |
| [useIotDeviceAlarmOverview.ts](../../components/useIotDeviceAlarmOverview.ts) | 311 / 180 | 独占告警资源与分页，31 → 23 键。删除 9 项冗余暴露，增加失效入口，保留测试直接观测的行、总数和加载状态。审查 5 → 3，保留共用代次和分页快照的大函数，以及复用既有告警配置查询和行解析的两个页面依赖 |
| [useIotDeviceWorkbenchLayout.ts](../../components/useIotDeviceWorkbenchLayout.ts) | 130 / 117 | 独占视图、抽屉、增删改选、设置和反馈。实例隔离，停用保留草稿，卸载释放，无定时器及持久化。审查 0 |
| [iotDeviceWorkbench.ts](../../utils/iotDeviceWorkbench.ts) 与 [iotDeviceWorkbenchMetrics.ts](../../utils/iotDeviceWorkbenchMetrics.ts) | 256 / 101 和 236 / 72 | 纯类型、模板与选项工厂，卡片、分布、活跃指标、占位和坐标组装。保留七点空态与零值，无框架或语言包运行时依赖。主 Hook 兼容再导出类型，两文件审查 0 |
| [告警概览服务](../../services/iotDeviceAlarmOverview.service.ts) | 351 / 39 | 收紧响应类型，保留 HTTP 参数、解包、排序及拒绝降级。显式 `any` 9 → 0，审查 1 → 0。告警 Hook 另减少 3 个 `any` |

**高频操作 C / F / R 对照**

入口共 8 条路径，静态与实际最大深度均为 5。R 从路由经 View 绑定定位到处理文件，另查组件事件发起处最多增加 3 跳。详见 `cfr-before.md` 和 `cfr-after.md`。

| 操作 | 改前 C/F/R | 改后 C/F/R | 结果 |
| --- | --- | --- | --- |
| 首屏及并发刷新 | 2/3–4/4 | 2/3–4/4 | 只调度两个真实数据域，部分失败独立降级 |
| 消息、在线率各三档切换 | 3/2/4 | 3/2/4 | 同范围共享传输，另一条曲线可独立更新 |
| 告警趋势、排行各三档切换 | 4/2/4 | 4/3/4 | 整批和局部共用相应读取逻辑，旧结果失效 |
| 排行本地翻页、最新远程翻页 | 5/0/3、5/1/4 | 5/1/3、5/3/4 | 增加停用保护，连翻从待请求页累加，拒绝后从展示页重试 |
| 两列表跳设备告警 | 5/1/3 | 5/1/3 | 保留 `iot-user/device/list`、`params.id`、`query.projectId` 和 `tab=alarm` |
| ops/realtime、抽屉、页面设置与保存反馈 | 3/0–1/2 | 3/0–1/3 | 布局域直接写入，追模板工厂另加 1 个文件跳转 |
| 指标目标与区域刷新 | 4/3–4/4 | 4/2–3/4 | 直接绑定刷新，不把原 Mock 筛选传入真实接口 |
| 项目、停用恢复与卸载 | 2/0/2–3 | 2/0–1/2–3 | 项目变化同步清空两域，停用作废在途读取，闲置恢复不重载，中断或切项目才按首屏路径补载 |

**独立复核与验收**

- [P0 测试](../../tests/iotDeviceWorkbenchP0.test.mjs)原告警八例及辅助函数逐字节保留，原工作台八例改用真实面板观测快照、乱序、项目切换、失败隔离和卸载，增加零 Mock 调用断言。[平级模块测试](../../tests/iotDeviceWorkbenchPeers.test.mjs)覆盖真实 View、纯工具、指标、编辑、健康页回退与告警传输。首轮只读复核为 0 P0、0 P1、2 P2。用 3 项红测复现并修复恢复后最新页越界及新范围短暂配旧曲线。独立复验 31/31 和额外异步探针通过，两个 P2 均关闭。末页最多补取一次，若再次越界或补取直接拒绝则保留上次完整快照到下次读取。见 `independent-review.md` 和 `independent-recheck.md`。
- 完整回归按文件、用例、错误首行和次数核对，归一副本路径及其 URL 编码。开工与终验原始结果各多 1 项失败，来自外部告警菜单归属由 `app` 改为 `iot` 后 [权限断言](../../tests/alarmButtonMenuPermissions.test.mjs)收到两个 `iot`。另建两组独立副本，仅交换本批 10 个源码和测试文件，固定任一菜单版本后中英文均净增 15 项通过、**本批新增失败 0**。原始及交叉明细见 `tests-paired-diff.json`，未修改菜单或权限测试。

| 验收项 | 改前 | 改后 | 结论 |
| --- | --- | --- | --- |
| 定向行为与架构测试 | 工作台原 16/16 | 工作台 31/31，定向合计 118/118 | 全部通过 |
| 架构扫描 | 源码 1,273，组件 475，显式 any 1,066，审查 622 | 源码 1,276，组件 475，显式 any 1,054，审查 617 | `--check`、`--check-diff` 通过，确定性错误、回归、API/Utils 逆向、模块与 Hook 同步循环均为 0 |
| 全量 vue-tsc，堆参数 8192 MiB | 设备 922，core 263 | 设备 920，core 263 | 新增 0，本批直接诊断 0，见 `tsc-diff-summary.json` |
| 中文完整回归，280 → 283 文件 | 2,790 项，2,770 通过，20 失败 | 2,806 项，2,786 通过，20 失败 | 固定开工菜单 19 → 19，固定终验菜单 20 → 20 |
| 英文完整回归，280 → 283 文件 | 2,799 项，2,782 通过，17 失败 | 2,815 项，2,798 通过，17 失败 | 固定开工菜单 16 → 16，固定终验菜单 17 → 17 |
| 浏览器与宿主分页 | 工作台夹具 21/23，4 次挂载和 1 次刷新共调用 Mock 5 次 | 工作台 23/23，调用 0 次。事件详情通过，物模型弹层 7/7，宿主分页 4/4 | 使用真实 SFC、Vue、KeepAlive、Teleport、Ant Design Vue 和本地 ECharts。模拟接口、菜单和路由，图标与空态用替身，隐藏入口通过原绑定或组件事件触达，未联调登录宿主或真实后端 |
| 独立生产构建 | — | 设备模块 16.47 秒，11,347 模块，1,171 个输出文件 | 仅在 `BUILD_WORKSPACE/jetlinks-web-core` 执行，输出至 `module-dist`。真实工作区 5,534 个既有构建文件无增删或内容变化 |
| 保护检查 | 四仓状态和 15 项 SHA-256 已归档 | 四仓 `git diff --check` 通过，15 项哈希一致 | 原始架构报告、基线、扫描器、core 未跟踪文件均未改，未暂存、提交、推送或创建 PR |

**Wave 3D 完成记录（2026-12-22）**

**起点、冻结副本与保护**

- 证据目录：`VALIDATION_OUTPUT=/Volumes/SSD/work/jetlinks/.validation/phase3-wave3d-20261222-200825-OOK7RV`。改前/改后中英文副本和独立 `BUILD_WORKSPACE` 均已冻结，依赖解析与构建日志均落在证据目录内。
- 开工重新核对四仓均为 `2.21`。证据冻结时宿主为 `dbc2431`、设备仓为 `f9fd3fd6`，Core 为 `44700976`（保留 8 个既有未跟踪文件），Edge 为 `aaadce8`。执行期间外部同步将同一 `baseMenu.json` owner 变更提交为设备 `ba2056f2`、宿主 `846c4d4`，内容完整保留，未由本批修改。没有执行提交、推送、PR、reset、clean 或 stash。
- 15 项保护文件 SHA-256 前后一致。原始架构基线、报告、扫描器及 Core 既有未跟踪产物均未改。

**TraceLog 共享边界**

- 新增 [utils/deviceTraceLog.ts](../../utils/deviceTraceLog.ts)，仅抽取两套 Hook 确认同语义的载荷/异常解析、messageId 与 logLevel 规范化、纳秒/毫秒排序、耗时格式化、事件去重、span 关系和事件/分组容量裁剪。翻译和环境值由调用方注入。
- [列表详情 TraceLog](../../views/device/list/components/device-detail/useIotDeviceTraceLog.ts) 与 [传统详情 TraceLog](../../views/device/Instance/Detail/DeviceAccess/composables/useDeviceTraceLog.ts) 继续各自拥有设备上下文、队列、分组、订阅主题、暂停/恢复、清空、迟到事件失效和卸载退订，没有共享可变状态或巨型通用 Hook。`trace-log-parity.md` 登记改前逐项语义对照。

**P2/P3 与配置处置**

- P2 五项保留真实内聚职责。筛选 Hook 拥有草稿/已应用条件/路由同步，新增抽屉拥有步骤/草稿/提交锁，告警页面拥有列表/编辑/权限/分页/批量动作，接入 Hook 拥有设备会话/调试资源/停用恢复，调试面板拥有命令草稿/结果/loading/Trace 匹配。
- P3 十项逐项登记。连接健康、子设备绑定和脚本透传配置请求补会话快照与迟到回执保护，其余职责集中且资源边界安全的 Hook 原样保留。`p2-p3-review-inventory.md` 记录状态所有者、触发条件、失效条件、资源释放和保留依据。
- `useIot2DeviceTypeMeta.ts` 保留为无 Vue 状态的 i18n 元数据配置字典，并保留 `hooks/` 深导入转出。`IotDeviceConnectionTab.vue`、`IotDevicePropertyCardsTab.vue` 及对应 Hook 完成静态 import、动态 import、glob、register、路由、字符串名、宿主/Core/Edge、测试和深导入核验，两个入口均保留。

**原 23 个重点文件最终分类**

| 分类 | 文件范围 | 最终状态 |
| --- | --- | --- |
| P1 核心会话 | `useIotDeviceDetailView.ts`、`useDeviceInstanceDetail.ts` | Wave 3A/3B 已拆为平级领域会话，保留公开契约 |
| P2 工作台 | `useIotDeviceWorkbench.ts` | Wave 3C 已完成真实/Mock 边界和返回字段收窄 |
| P2 共享重复 | 两套 TraceLog Hook | Wave 3D 共享纯工具，生命周期和产品差异保留 |
| P2 定向收敛 | `useIotDeviceAssetFilters.ts`、`useIotAddDeviceDrawer.ts`、`useDeviceAlarmPage.ts`、`useInstanceDeviceAccess.ts`、`useTraceDebugPanel.ts` | Wave 3D 保留内聚实现并补齐会话注释与竞态边界 |
| P3 审查池 | `useIotDeviceConnectionHealth.ts`、`useIotDeviceChildren.ts`、`useFileManagerPanel.ts`、`useCodecSimulator.ts`、`useIotDeviceCreationDialog.ts`、`useRemoteDesktopPanel.ts`、`useIotDeviceAssetListView.ts`、`useIotDeviceScriptTransparentCodec.ts`、`usePropertyRuleEditor.ts`、`useBrowserPanel.ts` | 逐项核验。真实迟到回执缺陷已修复，其余职责集中安全保留 |
| 非 Hook/孤立核验 | `useIot2DeviceTypeMeta.ts`、`IotDeviceConnectionTab.vue`、`IotDevicePropertyCardsTab.vue` | 配置字典归类，两个公开入口保留，不因静态零引用删除 |

**独立复核与验收**

- 定向行为测试最终 `64/64` 通过。架构 `--check` 和 `--check-diff` 退出 0，确定性错误、regressions、API/Utils 逆向依赖和同步循环为 0，显式 `any` 未增加，审查候选增量已在 `after.json`、`p2-p3-review-inventory.md` 与 `cfr-after.md` 交叉说明。
- 全量 `vue-tsc` 使用 `NODE_OPTIONS=--max-old-space-size=8192`。按唯一“文件+诊断码”去重键归一后设备 `920 → 912`、Core `263 → 265`，新增去重键为 `0`（按完整次数统计，较 Wave 3D 前设备 `+3/-11`、Core `+3/-1`，触及文件新增诊断为 `0`）。中文回归 `2,790 → 2,806` 项且失败 `20 → 20`，英文 `2,799 → 2,815` 项且失败 `17 → 17`，新增通过各 `16`，新增失败为 0。
- Event History、Metadata Popover、Runtime Pagination 浏览器夹具通过。Management 夹具仍在 `.product-directory-card` 等待处超时，保持原始日志，不过滤失败。独立设备模块生产构建退出 0（11,345 个模块，1,171 个输出文件），真实工作区未新增构建产物。
- 独立只读复核结论为 0 个 P0/P1 阻塞项，`independent-review.md` 与 `independent-recheck.md` 均归档。

**剩余限制与下一轮门禁**

- 外部 `baseMenu.json` 的两个告警 owner 变更保持原样，相关既有权限断言失败不得通过改菜单或弱化测试处理。
- Wave 3A–3D 复选框现已勾选，**Wave 3 终验**复选框现已按 Tier 3 门禁与第 8 节终版交付实测完成并勾选。

### Wave 3 终验摘要（2026-12-23）

- **证据目录**：`/Volumes/SSD/work/jetlinks/.validation/phase3-wave3-final-20261223-010706`（含 `ASCII_WORKSPACE` / `BUILD_WORKSPACE` 依赖解析 `bad: 0`、15 项保护文件前后 SHA-256 一致、全量日志、差异 JSON 与三种构建产物）。
- **全阶段量化总览（Wave 1 起点 → Wave 3 终验）**：覆盖源码 `1,235 → 1,277`、组件 `474 → 475`（超 300 行 3 个内聚组件，短组件 `<120L` `339 → 335`）、确定性违规 `5 → 0`（API/Utils 逆向 `2/3 → 0/0`、同步循环 `0`）、显式 `any` `1,176 → 1,054`（-122；较原始 `2,041` 降 `-987`）、旧七入口超深 `68 → 30`（最大 `10 → 7` 层）、真实路由入口超深 `92 → 65`（最大 `11 → 8` 层）、32 项动态 Tab 全解析超深 `39 → 29`（最大 `8 → 7` 层）。
- **Tier 3 门禁实测**：
  - 架构：`--check` 与相对 Wave 1 / Wave 3D 两次 `--check-diff` 全部退出 `0`（`regressions: 0`）；
  - 双路径完整回归（283 文件 / 23 命令）：中文 `2,806`（`2,786` 通过 / `20` 失败）、英文 `2,815`（`2,798` 通过 / `17` 失败），相对 Wave 3D 严格指纹新增/消失均为 `0`（同语言相对 Wave 1 改后均净增 `+621` 项、失败各净减 `2`）；双路径严格交集为 **共同 16 + 中文独有 4 + 英文独有 1**（`functionSignature` 在英文路径仍报既有 ESM/CJS 失败）；
  - 全量 `vue-tsc`（`8,240 MiB`）：设备 `912`、Core `265`，相对 Wave 3D 新增/消失均为 `0`（原始输出逐字节一致）；设备较 Wave 1 改前 `967` 跨期净减 `55`（按文件+错误码实为 `+9/-64`），Wave 3D 触及 25 文件与专项 23 文件直接诊断均为 `0`；Core 较 3C `263` 按次数 `Login.vue` `+3`、`WechatScanLogin.vue` `-1` 归属外部登录改动；
  - `jetlinks-web-core` 公共组件：`typecheck:components` 通过（`strict 943 files, 0 diagnostics`）、`test:components` 通过（`258/258`）、`check:components` 退出 `1`（仅 5 个外部提交新增组件缺文档说明：`5db966c5`/`83922e2e`/`faf8f49c`，Core 保持严格只读）；
  - 浏览器套件：`eventHistoryDetail`（0 异常）、`metadataPopover`（7/7）、`runtimePaginationSurfaces`（4/4）全部通过，`management.browser.mjs` 保持既有 `.product-directory-card` 首屏超时原始日志；
  - 三种独立副本生产构建全部退出 `0`：设备模块 `11,347` 模块 / Vite `20.23s`（总 `24s`） / `1,171` 文件、SaaS 宿主 `32,910` 模块 / Vite `37.50s`（总 `53s`） / `5,229` 文件（独立播放器 `769` 文件、`768/768` SHA-256 匹配）、私有化宿主 `32,756` 模块 / Vite `31.38s`（总 `45s`） / `5,191` 文件（独立播放器 `769` 文件、`768/768` SHA-256 匹配）。
- **第 8 节交付与仓根清理**：新建 [组件层级与 Hook 专项治理清单](../组件层级与Hook专项治理清单.md)，同步更新 [README](../../README.md)、[治理清单](../产品与设备组件治理清单.md)、[业务模块架构规范](../业务模块架构规范.md)、[标准业务开发样板](../标准业务开发样板.md)、[历史兼容与剩余问题](../历史兼容与剩余问题.md) 与 [第三阶段验证记录](../第三阶段验证记录.md)；核对 Wave 3D 证据归档后移除模块仓根 4 份重复草稿，保留 `trace-log-parity.md`、`Wave治理复盘与协作规范.md` 与 `phase-4-prompt-and-multi-agent-template.md`；模块 `README.md` 与 `docs/**/*.md` 共 23 份文档本地相对链接校验 `0` 失效（注：仓内未改动的历史交接稿 `DEVICE_DETAIL_HANDOFF.md` 另存 6 处既有失效路径，不在本轮交付范围）。
- **保留限制**：跨仓只读 `edge-master-ui` 动态 `tabs` 缺失、外部 `baseMenu.json` 告警菜单 owner 变更、中文路径 4 项编码失败与英文路径 `functionSignature` 1 项既有 ESM 失败、`management.browser.mjs` 视口超时、Wave 2D `P2-2`（`useIotDevicePropertyCards` 设置弹窗保留风险）与 Wave 3B `P2-1`、Core 外部 5 组件文档缺口/历史类型债务与 Wave 2C Core 只读交付边界、以及本地模拟传输与真实后端边界均如实归档于 [历史兼容与剩余问题](../历史兼容与剩余问题.md)。执行期间外部并行活动推进设备仓至 `d90ebd84`、Core 至 `88aa36b9`（后续于 `01:19:50` 合并为 `8fbfee99`）、宿主至 `2ebaf7f` 并刷新了真实工作区 `./dist`（`modules/*/dist` 与 `jetlinks-web-core/dist` 零变化），均完整保留未干预；本终验冻结副本对应 `88aa36b9`，不外推至合并后 Core。

---

## 7. 验收分层矩阵与可复现命令附录

### 7.1 验收分层矩阵

| 验收项 | 每个小批次 | 每个 Wave 结束 | 最终交付 |
| --- | --- | --- | --- |
| 定向 Vue/Hook 行为测试（挂载/竞态/KeepAlive/退订） | 必须 | 必须 | 必须 |
| `audit-management.mjs` 全量与 `--check-diff` | 必须 | 必须 | 必须 |
| 触及范围 TypeScript 检查 | 必须 | 必须 | 必须 |
| 模块全量回归（`test-management-regression.mjs`） | 按影响范围 | 必须 | 必须 |
| 全量类型诊断对比（显式设 `NODE_OPTIONS` 堆上限） | 按影响范围 | 必须 | 必须 |
| 浏览器交互回归（管理/详情/物模型/宿主分页） | 相关场景 | 本 Wave 场景 | 汇总全场景 |
| `jetlinks-web-core` 公共组件门禁 | 改动 core 时 | 改动 core 时 | 完整执行 |
| 独立副本生产构建（设备模块 / SaaS / 私有化） | 按需 | 模块构建（建议） | 三种全跑 |
| 高信号中文注释审查（4 问核验）与文档/跳数对比 | 记录本批 | 更新对应规范 | 完整交付 |

### 7.2 标准验证命令（从宿主根目录执行）

先准备独立证据目录 `VALIDATION_OUTPUT`，并确认 `BASELINE_WORKSPACE`（含修改前未提交源码且能正确解析 pnpm 依赖）与按需创建的 `BUILD_WORKSPACE`（最终冻结源码副本）均已就绪。记录当前 `node --version`、`pnpm --version`、`vue-tsc` 版本及类型检查实际堆上限（默认 `8192`，如 OOM 按机器内存上调并记录）。

```sh
D=modules/device-manager-ui
VALIDATION_OUTPUT="$(mktemp -d)"
printf '%s\n' "$VALIDATION_OUTPUT"

# 1. 架构扫描（改前副本 vs 当前工作区；禁止同时对原始基线使用 --write-doc）
node "$D/scripts/audit-management.mjs" --root "${BASELINE_WORKSPACE:?}" \
  --json "$VALIDATION_OUTPUT/before.json"
node "$D/scripts/audit-management.mjs" --check
node "$D/scripts/audit-management.mjs" --baseline "$VALIDATION_OUTPUT/before.json" \
  --json "$VALIDATION_OUTPUT/after.json" --check-diff

# 2. 模块全量回归（改前 vs 改后）
node "$D/scripts/test-management-regression.mjs" \
  --module-root "${BASELINE_WORKSPACE:?}/$D" --output "$VALIDATION_OUTPUT/tests-before"
node "$D/scripts/test-management-regression.mjs" \
  --output "$VALIDATION_OUTPUT/tests-after"

# 3. 完整 TypeScript 诊断（显式设置大堆内存；同口径与改前副本归一路径对比，忽略纯行列漂移）
NODE_OPTIONS="--max-old-space-size=8192" node node_modules/vue-tsc/bin/vue-tsc.js \
  -p modules/device-manager-ui/tsconfig.json --noEmit --pretty false
NODE_OPTIONS="--max-old-space-size=8192" node node_modules/vue-tsc/bin/vue-tsc.js \
  -p jetlinks-web-core/tsconfig.json --noEmit --pretty false

# 4. core 公共组件门禁（若修改 core 公共组件/文档，先执行 docs:components）
pnpm --config.verify-deps-before-run=false -F jetlinks-web-core check:components
pnpm --config.verify-deps-before-run=false -F jetlinks-web-core typecheck:components
pnpm --config.verify-deps-before-run=false -F jetlinks-web-core test:components

# 5. 格式空白检查
git diff --check
git -C jetlinks-web-core diff --check
git -C modules/device-manager-ui diff --check
```

### 7.3 浏览器交互验证

```sh
node modules/device-manager-ui/tests/management.browser.mjs
node modules/device-manager-ui/tests/eventHistoryDetail.browser.mjs
node modules/device-manager-ui/tests/metadataPopover.browser.mjs
node --test tests/runtimePaginationSurfaces.test.mjs
```

按 [管理页面浏览器回归说明](../../tests/management/README.md) 和 [第三阶段验证记录](../第三阶段验证记录.md) 配置浏览器与输出目录；分别报告本地夹具、真实宿主路由和真实后端的覆盖边界，未验证项如实列明。

### 7.4 三种生产构建（仅在独立冻结副本 `BUILD_WORKSPACE` 执行）

```sh
(
  cd "${BUILD_WORKSPACE:?}/jetlinks-web-core" || exit 1
  node --max_old_space_size=18000 --max-semi-space-size=64 \
    ../node_modules/vite/bin/vite.js build \
    --outDir "${VALIDATION_OUTPUT:?}/module-dist" -- --module-name device-manager-ui
)
(
  cd "${BUILD_WORKSPACE:?}/jetlinks-web-core" || exit 1
  node --max_old_space_size=18000 --max-semi-space-size=64 \
    ../node_modules/vite/bin/vite.js build --outDir "${VALIDATION_OUTPUT:?}/host-dist"
)
(
  cd "${BUILD_WORKSPACE:?}/jetlinks-web-core" || exit 1
  node --max_old_space_size=18000 --max-semi-space-size=64 \
    ../node_modules/vite/bin/vite.js build --outDir "${VALIDATION_OUTPUT:?}/standalone-dist" \
    -- --exclude-modules saas-runtime-ui --VITE_APP_ENVIRONMENT=
)
```

### 7.5 上一轮验证参考（仅作对照，以本轮实测为准）

| 项目 | 上一轮结果（2026-12-18） |
| --- | --- |
| 模块完整回归 | 242 个文件，2,122 项中通过 2,103，失败 19，跳过和取消均为 0 |
| 全量 TypeScript | 设备配置 967 条，core 329 条，上轮迁移范围 0 条 |
| core 公共组件 | 严格检查 938 个文件、0 诊断，组件 239 项和共享 UI 16 项通过 |
| 浏览器和宿主分页 | 管理 9 组、详情 3 组、物模型弹层 7 项、宿主分页 4 项通过 |
| 构建与播放器 | 三种生产构建通过，两套播放器各 762 个文件，清单 761 项摘要匹配 |

---

## 8. 文档与最终交付

- **专项清单**：在 `modules/device-manager-ui/docs/组件层级与Hook专项治理清单.md` 记录 4 类入口依赖基线、原 68 条与新增超深路径处置、高频操作改前/改后 C/F/R 跳数对照、7 项 P0 修复证据、23 个大型文件审查结论与例外清单（必要时配 Mermaid 图）。
- **规范与样板同步**：更新模块 README、治理清单、架构规范、标准业务开发样板、历史兼容和验证记录；补充“扁平组合、反碎片化内聚、高信号中文注释、平级领域 Hook、状态与资源生命周期”真实生产样板，校验全部本地链接有效。
- **量化对照**：对比组件与单消费者微组件数量、三口径深度分布、重点操作 C/F/R 跳数、API/Utils 逆向依赖、显式 `any`、全量与迁移类型诊断、测试总数及失败、浏览器和三种生产构建结果，如实报告未达标项与环境限制。
- **决策与升级边界**：常规技术实现与重构自主推进；仅当涉及业务契约变更、用户交互改版、后端数据/权限模型变更、跨模块公开契约取舍或无法安全解决的工作区冲突时暂停询问用户。
