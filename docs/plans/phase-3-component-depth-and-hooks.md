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

> 注：经实测核对，[common/ModbusMapping.vue](../../views/device/list/components/common/ModbusMapping.vue) 已是 5 行直接转出（不创建额外 Vue 实例）；告警 11 层链末端的 `DeviceAlarmSelectionSummary` 在默认 `compact` 模式下静态不可达。因此后续治理均以**实际组件组合深度 + 真实操作跳数**为准。

### 3.3 优先修复的 7 项 P0 运行时隐患（Wave 1 必做）

以下 7 项已从源码定位出明确异步竞态、无效预载或共享状态隐患，**优先级高于一切文件拆分与样式/行数清理**，每项均须先补失败复现测试再修复：

| 编号 | 位置 | 隐患事实 | 修复与验收目标 |
| --- | --- | --- | --- |
| **P0-1** | [IotDeviceDefaultDetailContent.vue](../../views/device/list/components/IotDeviceDefaultDetailContent.vue) + [IotDeviceAccessGuidePane.vue](../../views/device/list/components/device-detail/IotDeviceAccessGuidePane.vue) | 非 `access` 页签下隐藏挂载完整 `IotDeviceAccessDetailTab`，触发 `immediate` watch 发起接入配置与凭证读取；而父 Hook 试图读取的 `accessDetailRef` 并未 `defineExpose`，且 `overviewAccessSummary` 无 UI 消费 | 真实挂载核验非接入页、首次切入、切出切回请求次数；确认无其他消费者后移除隐藏挂载，消除无效预载与多余敏感凭证请求 |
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
  - 组件反碎片化：挂载测试确认后移除不可达的 `DeviceAlarmSelectionSummary` 分支；评估将 `DeviceAlarmNotificationBlocks` 回并 `DeviceAlarmNotificationConfig`（保留关闭释放、草稿与焦点恢复）；消除 [IotDeviceAlarmConfigTab.vue](../../views/device/list/components/device-detail/IotDeviceAlarmConfigTab.vue)（12L）与 [IotDeviceAlarmTab.vue](../../views/device/list/components/device-detail/IotDeviceAlarmTab.vue)（8L）纯壳包装；保留 `PropertyRulesPanel` 与 `DeviceAlarmNotificationConfig` 跨页复用。
- **批次 2B · 统一详情、接入解析与 Modbus 映射/调试**
  - Modbus 选择性反碎片化：`MappingPoints` 回并 `ModbusMapping`、`CodecFields` 回并 `MappingPointCard`、`DecodedPayload` 回并 `DecodePanel`；内部直引真实 [ModbusMapping.vue](../../views/device/Instance/Detail/Parsing/ModbusMapping.vue)（兼容路径按外部消费者决定去留）；保留有真实复用的 `MappingCell`（2 处）、`MappedPayload`、`ByteCell`（2 处）。
  - **收口副作用违规**：消除 `MappingCell` 与 `CodecFields` 直接修改传入 `record` 字段的写法，统一向编辑 Hook 提交明确修改意图。
  - 重组 `IotDeviceDetailView` / `IotDeviceDefaultDetailContent`（消除整包 91 字段 `state` 透传，注意保护 `embedded` 与独立模式共用逻辑、路由离开守卫，以及 `edge-master-ui` 通过 [register.ts](../../register.ts) 消费 `IotDeviceDetailView` 与 `IotDeviceAccessDetailTab` 的公开契约）。
- **批次 2C · Agent、元数据引用与属性聚合**
  - 将 [useDeviceMetadataReferences.ts](../../views/device/Instance/Detail/useDeviceMetadataReferences.ts) 从 2,167 行 [clientTools.ts](../../views/device/Instance/Detail/clientTools.ts) 解耦，抽出纯元数据工具；
  - 内部直接引用领域 Service，绕过 8 行 [Instance/Detail/propertyAggregateTool.ts](../../views/device/Instance/Detail/propertyAggregateTool.ts) 兼容转出；保留确有消费者的聚合入口与 Agent 权限/分页/结果完整性契约。
- **批次 2D · 导入导出、产品选择、Inkling 与历史详情弹窗**
  - 将 [Import/product.vue](../../views/device/Instance/Import/product.vue)（60L）适配逻辑收编进已有 Picker Hook，导入/导出共用会话直接使用 `IotAddDeviceProductStep`，保留 [ProductCategoryTree.vue](../../views/device/Product/components/ProductCategoryTree.vue)（2 处运行时复用）与 [IotTreeNodeRow.vue](../../components/IotTreeNodeRow.vue)（3 处复用）；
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
- [ ] **Wave 2A** 告警、属性规则、通知与单位资源分层修复与反碎片化合并。
- [ ] **Wave 2B** 统一详情、接入解析、Modbus 映射/调试反碎片化合并与副作用收口。
- [ ] **Wave 2C** Agent、元数据引用与属性聚合拆解无意义文件依赖。
- [ ] **Wave 2D** 导入导出、产品选择、Inkling 与历史详情弹窗链路压平，通过 Wave 2 验收。
- [ ] **Wave 3A–3D** 统一详情、传统详情、工作台、两套 TraceLog 及长尾审查池职责理顺与注释补齐。
- [ ] **Wave 3 终验** 全量回归、全量 TS 对比、core 门禁、浏览器验收、三种生产构建与文档/样板交付。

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
